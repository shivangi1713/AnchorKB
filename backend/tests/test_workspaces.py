from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from pathlib import Path
from secrets import token_hex
from time import monotonic, sleep
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from migration_database import disposable_database
from sqlalchemy import delete, event, func, insert, select, text, update
from sqlalchemy.sql.dml import Insert

from app.auth.security import SESSION_COOKIE
from app.config import MigrationSettings, Settings
from app.main import create_app
from app.models import AuditLog, Membership, Session, Workspace
from app.workspaces.scope import WorkspaceAccess

pytestmark = pytest.mark.migration_db
PATH = "/api/v1/workspaces"
ORIGIN = "http://localhost:5173"


@pytest.fixture(scope="module")
def database_name():
    with disposable_database() as name:
        ini = Path(__file__).resolve().parents[1] / "alembic.ini"
        config = Config(str(ini))
        config.attributes["migration_settings"] = MigrationSettings(db_name=name)
        command.upgrade(config, "head")
        yield name


@pytest.fixture
def app(database_name):
    app = create_app(
        Settings(db_name=database_name, csrf_secret=token_hex(32), public_origin=ORIGIN)
    )

    @app.get("/test/workspaces/{workspace_id}")
    def scoped(scope: WorkspaceAccess) -> dict:
        return {"role": scope.role}

    return app


@pytest.fixture
def client(app):
    with TestClient(app, base_url=ORIGIN) as client:
        yield client


def sign_in(client):
    # Each synthetic account represents a separate browser session.
    client.cookies.clear()
    account = {
        "email": f"{token_hex(8)}@northstar.example",
        "password": "Synthetic-" + token_hex(10),
    }
    headers = {"Origin": ORIGIN}
    assert (
        client.post("/api/v1/auth/register", json=account, headers=headers).status_code
        == 201
    )
    response = client.post("/api/v1/auth/login", json=account, headers=headers)
    assert response.status_code == 200
    data = response.json()["data"]
    token = response.cookies[SESSION_COOKIE]
    return UUID(data["user"]["id"]), headers | {
        "X-CSRF-Token": data["csrf_token"],
        "Cookie": f"{SESSION_COOKIE}={token}",
    }


def assert_status(response, expected):
    assert response.status_code == expected
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json()["request_id"] == response.headers["X-Request-ID"]
    UUID(response.json()["request_id"])


def create(client, headers, name):
    response = client.post(PATH, headers=headers, json={"name": name})
    assert_status(response, 201)
    return response.json()["data"]


def test_list_scopes_rows_and_counts_with_stable_pagination(client):
    owner_id, owner = sign_in(client)
    outsider_id, outsider = sign_in(client)
    assert client.get(PATH, headers=owner).json()["page"] == {
        "limit": 25,
        "offset": 0,
        "total": 0,
    }
    older = create(client, owner, "Older")
    tied = create(client, owner, "Tied admin")
    shared = create(client, outsider, "Shared workspace")
    private = create(client, outsider, "Outsider private workspace")
    with client.app.state.engine.begin() as connection:
        # Force a timestamp tie and verify the secondary UUID ordering.
        connection.execute(
            update(Workspace)
            .where(Workspace.id.in_([UUID(tied["id"]), UUID(shared["id"])]))
            .values(created_at=datetime.now(UTC))
        )
        connection.execute(
            insert(Membership).values(
                workspace_id=UUID(shared["id"]), user_id=owner_id, role="member"
            )
        )
        assert owner_id != outsider_id
    expected_ids = sorted([tied["id"], shared["id"]]) + [older["id"]]
    seen = []
    for offset in range(4):
        response = client.get(
            PATH, params={"offset": offset, "limit": 1}, headers=owner
        )
        assert_status(response, 200)
        assert response.json()["page"] == {"limit": 1, "offset": offset, "total": 3}
        seen.extend(response.json()["data"])
        assert (
            private["id"] not in response.text and private["name"] not in response.text
        )
    assert [row["id"] for row in seen] == expected_ids
    assert {row["id"]: row["role"] for row in seen} == {
        tied["id"]: "admin",
        older["id"]: "admin",
        shared["id"]: "member",
    }


def test_create_assigns_creator_as_first_admin(client):
    user_id, headers = sign_in(client)
    workspace = create(client, headers, "  New workspace  ")
    assert set(workspace) == {"id", "name", "role", "created_at"}
    assert workspace["name"] == "New workspace"
    assert workspace["role"] == "admin"
    assert datetime.fromisoformat(workspace["created_at"]).utcoffset() == timedelta(0)
    with client.app.state.engine.connect() as connection:
        roles = connection.execute(
            select(Membership.user_id, Membership.role).where(
                Membership.workspace_id == UUID(workspace["id"])
            )
        ).all()
    assert roles == [(user_id, "admin")]


@contextmanager
def fail_insert(engine, table, **invalid_values):
    def replace(_conn, clause, multiparams, params, _options):
        if isinstance(clause, Insert) and clause.table.name == table:
            clause = clause.values(**invalid_values)
        return clause, multiparams, params

    event.listen(engine, "before_execute", replace, retval=True)
    try:
        yield
    finally:
        event.remove(engine, "before_execute", replace)


def test_membership_failure_rolls_back_creation(client):
    user_id, headers = sign_in(client)
    engine = client.app.state.engine
    name = f"Rollback {token_hex(8)}"
    with fail_insert(engine, "memberships", role="invalid"):
        response = client.post(PATH, headers=headers, json={"name": name})
    assert_status(response, 500)
    assert response.json()["error"]["code"] == "INTERNAL_SERVER_ERROR"
    with engine.connect() as connection:
        assert (
            connection.scalar(select(Workspace.id).where(Workspace.name == name))
            is None
        )
        assert (
            connection.scalar(
                select(Membership.workspace_id).where(Membership.user_id == user_id)
            )
            is None
        )


def test_admin_rename_is_audited_and_denials_hide_foreign_workspaces(client):
    owner_id, owner = sign_in(client)
    manager_id, manager = sign_in(client)
    # Use a second client identity for registration rate-limit isolation.
    other = TestClient(client.app, base_url=ORIGIN, client=("127.0.0.2", 5000))
    try:
        _, outsider = sign_in(other)
    finally:
        other.close()
    first = create(client, owner, "Original name")
    second = create(client, outsider, "Independent workspace")
    workspace_id = UUID(first["id"])
    rename_url = f"{PATH}/{workspace_id}"
    with client.app.state.engine.begin() as connection:
        connection.execute(
            insert(Membership).values(
                workspace_id=workspace_id, user_id=manager_id, role="manager"
            )
        )
    denied = client.patch(rename_url, headers=manager, json={"name": "Denied change"})
    assert_status(denied, 403)
    denied = client.patch(rename_url, headers=outsider, json={"name": "Foreign change"})
    missing = client.patch(
        f"{PATH}/{uuid4()}", headers=outsider, json={"name": "Foreign change"}
    )
    assert_status(denied, 404)
    assert_status(missing, 404)
    assert denied.json()["error"] == missing.json()["error"]
    assert first["name"] not in denied.text
    assert client.get(f"/test/workspaces/{workspace_id}", headers=manager).json() == {
        "role": "manager"
    }
    assert (
        client.get(f"/test/workspaces/{workspace_id}", headers=outsider).status_code
        == 404
    )
    response = client.patch(
        rename_url, headers=owner, json={"name": "Renamed workspace"}
    )
    assert_status(response, 200)
    assert response.json()["data"] == first | {"name": "Renamed workspace"}
    assert client.get(PATH, headers=outsider).json()["data"] == [second]
    with client.app.state.engine.connect() as connection:
        audit = connection.execute(
            select(
                AuditLog.actor_id,
                AuditLog.action,
                AuditLog.resource_id,
                AuditLog.outcome,
            ).where(AuditLog.workspace_id == workspace_id)
        ).one()
    assert audit == (owner_id, "workspace.rename", workspace_id, "success")


def test_audit_failure_rolls_back_rename(client):
    _, headers = sign_in(client)
    workspace = create(client, headers, "Before audit failure")
    workspace_id = UUID(workspace["id"])
    engine = client.app.state.engine
    with fail_insert(engine, "audit_logs", outcome=None):
        response = client.patch(
            f"{PATH}/{workspace_id}",
            headers=headers,
            json={"name": "After audit failure"},
        )
    assert_status(response, 500)
    with engine.connect() as connection:
        assert (
            connection.scalar(
                select(Workspace.name).where(Workspace.id == workspace_id)
            )
            == workspace["name"]
        )
        assert (
            connection.scalar(
                select(func.count())
                .select_from(AuditLog)
                .where(AuditLog.workspace_id == workspace_id)
            )
            == 0
        )


@pytest.mark.parametrize("invalid", ["a", "  ", "x" * 101, 123, "Name\u0000"])
def test_invalid_names(client, invalid):
    _, headers = sign_in(client)
    workspace = create(client, headers, "Valid name")
    for response in (
        client.post(PATH, headers=headers, json={"name": invalid}),
        client.patch(
            f"{PATH}/{workspace['id']}", headers=headers, json={"name": invalid}
        ),
    ):
        assert_status(response, 422)
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_pagination_and_extra_fields_are_validated(client):
    _, headers = sign_in(client)
    for params in ({"limit": 0}, {"limit": 101}, {"offset": -1}, {"offset": 2**63}):
        assert_status(client.get(PATH, params=params, headers=headers), 422)
    assert_status(
        client.post(
            PATH, headers=headers, json={"name": "Valid name", "role": "member"}
        ),
        422,
    )
    assert_status(
        client.patch(f"{PATH}/invalid", headers=headers, json={"name": "Valid name"}),
        422,
    )
    assert create(client, headers, "x" * 100)["name"] == "x" * 100


@pytest.mark.parametrize("state", ["missing", "invalid", "expired", "revoked"])
def test_session_required_for_all_workspace_routes(client, state):
    _, headers = sign_in(client)
    workspace = create(client, headers, "Protected workspace")
    token = headers["Cookie"].split("=", 1)[1]
    token_hash = sha256(token.encode()).hexdigest()
    if state == "missing":
        headers = headers | {"Cookie": ""}
    elif state == "invalid":
        headers = headers | {"Cookie": f"{SESSION_COOKIE}=invalid"}
    else:
        with client.app.state.engine.begin() as connection:
            if state == "expired":
                connection.execute(
                    update(Session)
                    .where(Session.token_hash == token_hash)
                    .values(expires_at=datetime.now(UTC))
                )
            else:
                connection.execute(
                    delete(Session).where(Session.token_hash == token_hash)
                )
    for response in (
        client.get(PATH, headers=headers),
        client.post(PATH, headers=headers, json={"name": "Denied"}),
        client.patch(
            f"{PATH}/{workspace['id']}", headers=headers, json={"name": "Denied"}
        ),
    ):
        assert_status(response, 401)


@pytest.mark.parametrize(
    "bad",
    [
        {"X-CSRF-Token": ""},
        {"X-CSRF-Token": "invalid"},
        {"Origin": "https://foreign.example"},
    ],
)
def test_workspace_mutations_reject_bad_csrf_or_origin(client, bad):
    _, headers = sign_in(client)
    workspace = create(client, headers, "Protected mutation")
    denied = headers | bad
    if bad == {"X-CSRF-Token": ""}:
        del denied["X-CSRF-Token"]
    assert_status(client.post(PATH, headers=denied, json={"name": "Denied"}), 403)
    assert_status(
        client.patch(
            f"{PATH}/{workspace['id']}", headers=denied, json={"name": "Denied"}
        ),
        403,
    )
    assert client.get(PATH, headers=headers).json()["data"] == [workspace]


@pytest.mark.parametrize("remove", [False, True], ids=["demotion", "removal"])
def test_waiting_rename_rechecks_membership_after_lock(client, remove):
    user_id, headers = sign_in(client)
    workspace = create(client, headers, "Keep original name")
    workspace_id = UUID(workspace["id"])
    engine = client.app.state.engine
    with ThreadPoolExecutor(max_workers=1) as pool:
        with engine.begin() as leader:
            pid = leader.scalar(text("SELECT pg_backend_pid()"))
            leader.execute(
                select(Workspace.id)
                .where(Workspace.id == workspace_id)
                .with_for_update()
            )
            membership = (
                delete(Membership)
                if remove
                else update(Membership).values(role="member")
            ).where(
                Membership.workspace_id == workspace_id, Membership.user_id == user_id
            )
            leader.execute(membership)
            waiting = pool.submit(
                client.patch,
                f"{PATH}/{workspace_id}",
                headers=headers,
                json={"name": "Concurrent rename"},
            )
            # Poll a fresh PostgreSQL activity snapshot on each iteration.
            with engine.connect().execution_options(
                isolation_level="AUTOCOMMIT"
            ) as observer:
                deadline = monotonic() + 1.5
                while monotonic() < deadline:
                    if observer.scalar(
                        text(
                            "SELECT EXISTS (SELECT FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid)))"
                        ),
                        {"pid": pid},
                    ):
                        break
                    sleep(0.02)
                else:
                    pytest.fail("The rename never waited for the workspace lock")
        assert_status(waiting.result(timeout=5), 404 if remove else 403)
    with engine.connect() as connection:
        assert (
            connection.scalar(
                select(Workspace.name).where(Workspace.id == workspace_id)
            )
            == workspace["name"]
        )
        assert (
            connection.scalar(
                select(func.count())
                .select_from(AuditLog)
                .where(AuditLog.workspace_id == workspace_id)
            )
            == 0
        )
