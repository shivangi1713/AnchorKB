from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from secrets import token_hex, token_urlsafe
from time import monotonic, sleep
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from migration_database import disposable_database
from sqlalchemy import event, insert, select, text
from sqlalchemy.sql.dml import Insert

from app.auth.security import SESSION_COOKIE, csrf_token, token_digest
from app.config import MigrationSettings, Settings
from app.main import create_app
from app.models import AuditLog, Session, User, Workspace

ORIGIN = "http://localhost:5173"
WORKSPACES = "/api/v1/workspaces"


@pytest.fixture(scope="module")
def database_name():
    with disposable_database() as name:
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.attributes["migration_settings"] = MigrationSettings(db_name=name)
        command.upgrade(config, "head")
        yield name


@pytest.fixture
def client(database_name):
    settings = Settings(
        db_name=database_name, csrf_secret=token_hex(32), public_origin=ORIGIN
    )
    with TestClient(create_app(settings), base_url=ORIGIN) as client:
        yield client


@dataclass(frozen=True)
class Account:
    user_id: UUID
    email: str
    headers: dict[str, str] = field(repr=False)


def account(client):
    user_id = uuid4()
    email = f"{user_id.hex}@northstar.example"
    token = token_urlsafe(32)
    csrf = csrf_token(client.app.state.auth.key, token)
    # Seed a valid synthetic session. The auth regression suite and native smoke
    # exercise password hashing and real registration and login.
    with client.app.state.engine.begin() as connection:
        connection.execute(
            insert(User).values(
                id=user_id, email=email, password_hash="unused-test-fixture"
            )
        )
        connection.execute(
            insert(Session).values(
                token_hash=token_digest(token),
                csrf_hash=token_digest(csrf),
                user_id=user_id,
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
    return Account(
        user_id,
        email,
        {"Cookie": f"{SESSION_COOKIE}={token}", "Origin": ORIGIN, "X-CSRF-Token": csrf},
    )


def assert_status(response, code):
    assert response.status_code == code
    assert response.headers["Cache-Control"] == "no-store"
    request_id = response.headers["X-Request-ID"]
    UUID(request_id)
    if code == 204:
        assert response.content == b""
    else:
        assert response.json()["request_id"] == request_id


def create_workspace(client, admin):
    response = client.post(
        WORKSPACES, headers=admin.headers, json={"name": "Membership tests"}
    )
    assert_status(response, 201)
    return UUID(response.json()["data"]["id"])


def audit_rows(client, workspace):
    with client.app.state.engine.connect() as connection:
        return connection.execute(
            select(
                AuditLog.actor_id,
                AuditLog.action,
                AuditLog.resource_id,
                AuditLog.outcome,
            ).where(AuditLog.workspace_id == workspace)
        ).all()


@contextmanager
def fail_audit(engine):
    def replace(_conn, clause, multiparams, params, _options):
        if isinstance(clause, Insert) and clause.table.name == "audit_logs":
            clause = clause.values(outcome=None)
        return clause, multiparams, params

    event.listen(engine, "before_execute", replace, retval=True)
    try:
        yield
    finally:
        event.remove(engine, "before_execute", replace)


def hold_workspace(connection, workspace):
    connection.execute(
        select(Workspace.id).where(Workspace.id == workspace).with_for_update()
    )
    return connection.scalar(text("SELECT pg_backend_pid()"))


def wait_for_lock(engine, leader_pid, number=1):
    # Statistics reads inside one transaction can reuse a stale activity snapshot.
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as observer:
        deadline = monotonic() + 1.5
        while monotonic() < deadline:
            waiters = observer.scalar(
                text(
                    "WITH RECURSIVE blocked(pid) AS (VALUES (CAST(:leader AS integer)) "
                    "UNION SELECT activity.pid FROM pg_stat_activity AS activity "
                    "JOIN blocked ON blocked.pid = ANY(pg_blocking_pids(activity.pid)) "
                    "WHERE activity.datname = current_database()) "
                    "SELECT count(*) - 1 FROM blocked"
                ),
                {"leader": leader_pid},
            )
            if waiters >= number:
                return
            sleep(0.02)
    pytest.fail(f"Expected {number} request(s) waiting for the workspace lock")
