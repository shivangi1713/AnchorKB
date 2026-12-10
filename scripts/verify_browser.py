"""Run browser acceptance against an isolated, marked PostgreSQL database."""

import json
import os
import re
import signal
import socket
import subprocess
import sys
from collections import Counter
from contextlib import ExitStack, asynccontextmanager, contextmanager
from contextvars import ContextVar
from pathlib import Path
from secrets import token_hex
from tempfile import TemporaryDirectory
from threading import Lock
from time import monotonic, sleep
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

import psycopg
from alembic import command
from alembic.config import Config
from fastapi import HTTPException, Request

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
SPECS = ("auth.spec.ts", "auth-cancellation.spec.ts", "workspace.spec.ts")
WORKSPACE_CASES = ("E05–E07", "E08–E11", "E12–E15", "E05 E08 E12")
sys.path[:0] = [str(BACKEND), str(BACKEND / "tests")]

from app.auth.security import Passwords
from app.config import MigrationSettings, Settings
from app.main import create_app
from migration_database import (
    DATABASE_MARKER,
    TestDatabaseSettings,
    disposable_database,
)


def browser_cache() -> Path:
    path = os.environ.get("PLAYWRIGHT_BROWSERS_PATH")
    if not path:
        raise RuntimeError("Set PLAYWRIGHT_BROWSERS_PATH to the external cache.")
    cache = Path(path).resolve()
    if not cache.is_dir() or cache.is_relative_to(ROOT):
        raise RuntimeError("Expected an existing browser cache outside the repository.")
    return cache


@contextmanager
def runtime_database():
    name = os.environ.get("ANCHORKB_BROWSER_DATABASE", "")
    if not re.fullmatch(r"anchorkb_migration_test_[a-f0-9]{32}", name):
        raise RuntimeError("A disposable browser database name is required.")
    settings = Settings()
    if (settings.db_name, settings.db_host, settings.db_port) != (
        name,
        "127.0.0.1",
        5432,
    ):
        raise RuntimeError(
            "Browser database settings do not match the disposable target."
        )
    with psycopg.connect(
        host=settings.db_host,
        port=settings.db_port,
        dbname=name,
        user=settings.db_runtime_user,
        password=settings.db_runtime_password.get_secret_value(),
        connect_timeout=2,
    ) as connection:
        actual = connection.execute(
            "SELECT current_database(), current_user, "
            "shobj_description(oid, 'pg_database'), "
            "(SELECT extversion FROM pg_extension WHERE extname = 'vector') "
            "FROM pg_database WHERE datname = current_database()"
        ).fetchone()
        if not actual or actual[:3] != (
            name,
            settings.db_runtime_user,
            DATABASE_MARKER,
        ):
            raise RuntimeError(
                "Browser database ownership marker or runtime role mismatch."
            )
        if actual[3] != "0.8.7":
            raise RuntimeError("Expected pgvector 0.8.7 in the browser database.")
        yield connection


def browser_application():
    try:
        with runtime_database():
            app = create_app(Settings())
    except (RuntimeError, ValueError, psycopg.Error):
        raise RuntimeError(
            "Disposable browser API database validation failed."
        ) from None
    counts: Counter[str] = Counter()
    scope_for_check: ContextVar[dict | None] = ContextVar(
        "browser_request_scope", default=None
    )
    actors: dict[tuple[str, str], str] = {}
    budgets: dict[str, Counter[str]] = {}
    budget_lock = Lock()
    lifespan = app.router.lifespan_context

    @app.middleware("http")
    async def count_requests(request: Request, call_next):
        scope_token = scope_for_check.set(request.scope)
        try:
            response = await call_next(request)
        finally:
            scope_for_check.reset(scope_token)
        route = getattr(request.scope.get("route"), "path_format", "")
        if route.startswith(("/api/v1/auth/", "/api/v1/workspaces")):
            # Route templates contain placeholders, never actual IDs or query values.
            family = f"{request.method} {route}"
            counts[family] += 1
        return response

    @asynccontextmanager
    async def report_request_counts(application):
        try:
            async with lifespan(application):
                limiter = application.state.auth.rate
                check = limiter.check

                def record_check(bucket: str, identity: str, limit: int) -> None:
                    outcome = "admitted"
                    try:
                        check(bucket, identity, limit)
                    except HTTPException as error:
                        outcome = "429" if error.status_code == 429 else "error"
                        raise
                    finally:
                        scope = scope_for_check.get()
                        if scope is not None:
                            route = getattr(
                                scope.get("route"), "path_format", "unknown"
                            )
                            family = f"{scope['method']} {route}"
                            with budget_lock:
                                key = (bucket, identity)
                                if key not in actors:
                                    actors[key] = f"{bucket}-{len(actors) + 1}"
                                actor = actors[key]
                                tally = budgets.setdefault(actor, Counter())
                                if outcome == "429" and not tally["429 total"]:
                                    print(
                                        f"Browser API first HTTP 429: {actor} {family}",
                                        flush=True,
                                    )
                                tally[f"{outcome} total"] += 1
                                tally[f"{outcome} {family}"] += 1

                limiter.check = record_check
                yield
        finally:
            print(
                f"Browser API request counts: {json.dumps(counts, sort_keys=True)}",
                flush=True,
            )
            print(
                f"Browser API actor budgets: {json.dumps(budgets, sort_keys=True)}",
                flush=True,
            )

    app.router.lifespan_context = report_request_counts
    return app


def fixture() -> None:
    request = json.load(sys.stdin)
    with runtime_database() as connection:
        if request["operation"] == "seed-accounts":
            password_hash = Passwords().hash(request["password"])
            for email in request["emails"]:
                connection.execute(
                    "INSERT INTO users (email, password_hash) VALUES (%s, %s)",
                    (email, password_hash),
                )
            result = True
        elif request["operation"] == "membership-scopes":
            result = {}
            for key in ("primary", "secondary"):
                workspace = connection.execute(
                    "INSERT INTO workspaces (name) VALUES (%s) RETURNING id::text",
                    (request[key],),
                ).fetchone()[0]
                result[key] = workspace
                result["adminId"] = connection.execute(
                    "INSERT INTO memberships (workspace_id, user_id, role) "
                    "SELECT %s, id, 'admin' FROM users WHERE email = %s RETURNING user_id::text",
                    (workspace, request["admin"]),
                ).fetchone()[0]
            added = connection.execute(
                "INSERT INTO memberships (workspace_id, user_id, role) "
                "SELECT %s, id, 'member' FROM users WHERE email = %s",
                (result["secondary"], request["member"]),
            )
            if added.rowcount != 1:
                raise RuntimeError("Expected one disposable secondary member.")
        elif request["operation"] == "expire":
            result = connection.execute(
                "UPDATE sessions SET expires_at = now() - interval '1 minute' "
                "WHERE user_id = (SELECT id FROM users WHERE email = %s)",
                (request["email"],),
            ).rowcount
        elif request["operation"] == "seed-document":
            result = connection.execute(
                "INSERT INTO documents (workspace_id, kb_id, title, filename, "
                "storage_key, sha256, size_bytes, state, embedding_revision, uploaded_by) "
                "SELECT %s, %s, 'Synthetic browser fixture', 'fixture.txt', "
                "gen_random_uuid()::text, repeat('a', 64), 1, 'queued', 'fixture', id "
                "FROM users WHERE email = %s RETURNING id::text",
                (request["workspace"], request["kb"], request["email"]),
            ).fetchone()[0]
        elif request["operation"] == "document-exists":
            result = connection.execute(
                "SELECT EXISTS (SELECT 1 FROM documents WHERE id = %s AND kb_id = %s)",
                (request["document"], request["kb"]),
            ).fetchone()[0]
        elif request["operation"] == "seed-conversations":
            rows = connection.execute(
                "INSERT INTO conversations (workspace_id, owner_id, title, initial_request_id) "
                "SELECT scope.id, users.id, 'Synthetic browser conversation', gen_random_uuid() "
                "FROM users CROSS JOIN unnest(%s::uuid[]) AS scope(id) WHERE email = %s "
                "RETURNING workspace_id::text, id::text",
                (request["workspaces"], request["email"]),
            ).fetchall()
            result = dict(rows)
        elif request["operation"] == "conversation-exists":
            result = connection.execute(
                "SELECT EXISTS (SELECT 1 FROM conversations WHERE id = %s)",
                (request["conversation"],),
            ).fetchone()[0]
        elif request["operation"] == "page-data":
            workspace = request["workspace"]
            email = request["email"]
            connection.execute(
                "WITH created AS (INSERT INTO workspaces (name) "
                "SELECT 'Paging workspace ' || n FROM generate_series(1, 26) AS n "
                "RETURNING id) INSERT INTO memberships (workspace_id, user_id, role) "
                "SELECT created.id, users.id, 'admin' FROM created CROSS JOIN users "
                "WHERE users.email = %s",
                (email,),
            )
            connection.execute(
                "INSERT INTO knowledge_bases (workspace_id, name) "
                "SELECT %s, 'Paging knowledge base ' || n FROM generate_series(1, 26) AS n",
                (workspace,),
            )
            connection.execute(
                "WITH foreign_workspace AS (INSERT INTO workspaces (name) "
                "VALUES ('Separate paging workspace') RETURNING id) "
                "INSERT INTO memberships (workspace_id, user_id, role) "
                "SELECT foreign_workspace.id, users.id, 'admin' "
                "FROM foreign_workspace CROSS JOIN users WHERE users.email = %s",
                (request["other_email"],),
            )
            connection.execute(
                "INSERT INTO knowledge_bases (workspace_id, name) "
                "VALUES (%s, 'Separate paging catalog')",
                (request["other_workspace"],),
            )
            connection.execute(
                "WITH created AS (INSERT INTO users (email, password_hash) "
                "SELECT 'paging-' || n || '-' || %s || '@example.test', 'unusable-fixture' "
                "FROM generate_series(1, 26) AS n RETURNING id) "
                "INSERT INTO memberships (workspace_id, user_id, role) "
                "SELECT %s, id, 'member' FROM created",
                (workspace, workspace),
            )
            result = True
        else:
            raise ValueError("Unknown browser fixture operation.")
    print(json.dumps(result))


def available_port() -> int:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def check_windows_memory() -> None:
    if os.name != "nt":
        return
    free_kib = int(
        subprocess.check_output(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                "(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory",
            ],
            text=True,
            timeout=15,
        ).strip()
    )
    print(
        f"Available physical memory before browser verification: {free_kib // 1024} MiB.",
        flush=True,
    )
    if free_kib < 2 * 1024 * 1024:
        raise RuntimeError(
            "Browser verification needs at least 2 GiB of available physical RAM."
        )


@contextmanager
def process(directory, environment, *args):
    windows = os.name == "nt"
    with subprocess.Popen(
        args,
        cwd=directory,
        env=environment,
        start_new_session=not windows,
        creationflags=subprocess.CREATE_NEW_PROCESS_GROUP if windows else 0,
    ) as child:
        try:
            yield child
        finally:
            if child.poll() is None:
                if windows:
                    subprocess.run(
                        ["taskkill", "/pid", str(child.pid), "/t", "/f"],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        check=False,
                    )
                else:
                    os.killpg(child.pid, signal.SIGTERM)
                try:
                    child.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    if windows:
                        child.kill()
                    else:
                        os.killpg(child.pid, signal.SIGKILL)
                    child.wait(timeout=5)


def wait_for(url, child, expected):
    opener = build_opener(ProxyHandler({}))
    deadline = monotonic() + 45
    while monotonic() < deadline:
        if child.poll() is not None:
            raise RuntimeError("A browser test service exited during startup.")
        try:
            with opener.open(url, timeout=2) as response:
                if response.status == 200 and expected in response.read():
                    return
        except (URLError, TimeoutError):
            pass
        sleep(0.2)
    raise RuntimeError("Browser test service readiness timed out.")


def confirm_cleanup(name: str, artifacts: str, children) -> None:
    if any(child.poll() is None for child in children):
        raise RuntimeError("A tracked browser batch process is still running.")
    if Path(artifacts).exists():
        raise RuntimeError("The temporary browser-run directory still exists.")
    settings = TestDatabaseSettings()
    with psycopg.connect(
        host=settings.db_host,
        port=settings.db_port,
        dbname="postgres",
        user=settings.db_bootstrap_user,
        password=settings.db_bootstrap_password.get_secret_value(),
        connect_timeout=2,
    ) as connection:
        remains = connection.execute(
            "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = %s)", (name,)
        ).fetchone()
    if remains != (False,):
        raise RuntimeError("The disposable browser database still exists.")
    print(
        "Cleanup verified: tracked processes exited, temporary browser data and disposable database removed.",
        flush=True,
    )


def verify_suite(spec: str | None, *options: str, manual: bool = False) -> None:
    development = MigrationSettings().db_name
    browser_root = browser_cache() if spec else None
    code = 0
    with (
        disposable_database() as name,
        TemporaryDirectory(
            prefix="anchorkb-browser-",
            dir=browser_root.parent if browser_root else None,
        ) as artifacts,
    ):
        if name == development:
            raise RuntimeError("Refusing to use the development database.")
        config = Config(str(BACKEND / "alembic.ini"))
        migration = MigrationSettings(db_name=name)
        config.attributes["migration_settings"] = migration
        command.upgrade(config, "head")
        with psycopg.connect(
            host=migration.db_host,
            port=migration.db_port,
            dbname=name,
            user=migration.db_migration_user,
            password=migration.db_migration_password.get_secret_value(),
        ) as connection:
            if connection.execute(
                "SELECT version_num FROM alembic_version"
            ).fetchall() != [("001_initial",)]:
                raise RuntimeError("Unexpected disposable Alembic revision.")

        api_port, web_port = available_port(), available_port()
        while api_port == web_port:
            web_port = available_port()
        api = f"http://127.0.0.1:{api_port}"
        web = f"http://127.0.0.1:{web_port}"
        server_env = os.environ | {
            "PYTHONPATH": os.pathsep.join((str(ROOT / "scripts"), str(BACKEND))),
            "ANCHORKB_BROWSER_DATABASE": name,
            "ANCHORKB_DB_NAME": name,
            "ANCHORKB_API_ENVIRONMENT": "development",
            "ANCHORKB_REGISTRATION_ENABLED": "true",
            "ANCHORKB_PUBLIC_ORIGIN": web,
            "ANCHORKB_CSRF_SECRET": token_hex(32),
        }
        browser_env = {
            key: value
            for key, value in os.environ.items()
            if key.upper()
            in {
                "APPDATA",
                "CI",
                "COMSPEC",
                "HOME",
                "LANG",
                "LOCALAPPDATA",
                "PATH",
                "PATHEXT",
                "SYSTEMDRIVE",
                "SYSTEMROOT",
                "USERPROFILE",
                "WINDIR",
            }
        } | {
            "ANCHORKB_API_PROXY_TARGET": api,
            "ANCHORKB_BROWSER_URL": web,
            "ANCHORKB_BROWSER_DATABASE": name,
            "ANCHORKB_DB_NAME": name,
            "ANCHORKB_BROWSER_PYTHON": sys.executable,
            "ANCHORKB_BROWSER_OUTPUT": str(Path(artifacts) / "results"),
            "PYTHONPATH": server_env["PYTHONPATH"],
            "TMPDIR": artifacts,
            "TEMP": artifacts,
            "TMP": artifacts,
        }
        if browser_root is not None:
            browser_env["PLAYWRIGHT_BROWSERS_PATH"] = str(browser_root)
        # The fixed-operation fixture helper reads the same repository dotenv as the
        # other local database tests. Vite and Chromium receive no inherited secrets.
        with ExitStack() as services:
            backend = services.enter_context(
                process(
                    BACKEND,
                    server_env,
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "verify_browser:browser_application",
                    "--factory",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(api_port),
                    "--no-access-log",
                    "--no-proxy-headers",
                )
            )
            wait_for(api + "/api/v1/health/live", backend, b'"status":"ok"')
            wait_for(api + "/api/v1/health/ready", backend, b'"status":"ok"')
            frontend = services.enter_context(
                process(
                    FRONTEND,
                    browser_env,
                    "node",
                    "node_modules/vite/bin/vite.js",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(web_port),
                    "--strictPort",
                )
            )
            children = [backend, frontend]
            wait_for(web + "/", frontend, b'id="root"')
            wait_for(web + "/api/v1/health/ready", frontend, b'"status":"ok"')
            print(
                "Disposable revision 001_initial, pgvector, API and Vite are ready.",
                flush=True,
            )
            if manual:
                print(f"Open {web} in native Edge with synthetic accounts only.")
                input("Press Enter after the manual checks to clean up the fixture. ")
            elif spec:
                browser = services.enter_context(
                    process(
                        FRONTEND,
                        browser_env,
                        "node",
                        "node_modules/playwright/cli.js",
                        "test",
                        spec,
                        *options,
                    )
                )
                children.append(browser)
                code = browser.wait()
    confirm_cleanup(name, artifacts, children)
    if code:
        raise subprocess.CalledProcessError(code, "Playwright browser verification")


def verify_browser(specs: tuple[str, ...]) -> None:
    failures = []
    for spec in specs:
        # Separate workspace scenarios retain independent auth limits and fixture data.
        titles = WORKSPACE_CASES if spec == "workspace.spec.ts" else (None,)
        for title in titles:
            label = f"{spec}: {title}" if title else spec
            print(f"Playwright batch: {label}", flush=True)
            options = ("--grep", title) if title else ()
            try:
                verify_suite(spec, *options)
            except subprocess.CalledProcessError:
                failures.append(label)
                print(f"Playwright batch failed: {label}", file=sys.stderr, flush=True)
    if failures:
        sys.exit(f"Failed Playwright batches: {', '.join(failures)}")


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--fixture"]:
            fixture()
        elif sys.argv[1:] == ["--services-only"]:
            verify_suite(None)
        elif sys.argv[1:] == ["--manual"]:
            check_windows_memory()
            verify_suite(None, manual=True)
        elif len(sys.argv) == 2 and sys.argv[1] in SPECS:
            check_windows_memory()
            verify_browser((sys.argv[1],))
        elif sys.argv[1:]:
            sys.exit("Use a browser spec filename, --services-only or --manual.")
        else:
            check_windows_memory()
            verify_browser(SPECS)
    except psycopg.Error:
        sys.exit("Could not access the isolated browser PostgreSQL fixture.")
    except (KeyError, OSError, RuntimeError, ValueError):
        if sys.argv[1:] == ["--fixture"]:
            sys.exit("Disposable browser fixture failed.")
        raise
