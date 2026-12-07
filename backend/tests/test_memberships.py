from concurrent.futures import ThreadPoolExecutor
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
from sqlalchemy import delete, event, insert, select, text, update
from sqlalchemy.sql.dml import Insert

from app.auth.security import SESSION_COOKIE, csrf_token, token_digest
from app.config import MigrationSettings, Settings
from app.main import create_app
from app.models import (
    AuditLog,
    Chunk,
    Citation,
    Conversation,
    Document,
    Feedback,
    KnowledgeBase,
    Membership,
    Message,
    Session,
    User,
    Workspace,
)

pytestmark = pytest.mark.migration_db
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


def members_url(workspace_id):
    return f"{WORKSPACES}/{workspace_id}/members"


def enroll(client, workspace, admin, target, role):
    response = client.post(
        members_url(workspace),
        headers=admin.headers,
        json={"email": target.email, "role": role},
    )
    assert_status(response, 201)
    return response.json()["data"]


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


def membership_role(client, workspace, target):
    with client.app.state.engine.connect() as connection:
        return connection.scalar(
            select(Membership.role).where(
                Membership.workspace_id == workspace,
                Membership.user_id == target.user_id,
            )
        )


def test_listing_scopes_rows_and_total_with_stable_pagination(client):
    admin, manager, member, outsider = (account(client) for _ in range(4))
    workspace = create_workspace(client, admin)
    foreign = create_workspace(client, outsider)
    enroll(client, workspace, admin, manager, "manager")
    enroll(client, workspace, admin, member, "member")
    enroll(client, foreign, outsider, member, "member")
    with client.app.state.engine.begin() as connection:
        connection.execute(
            update(Membership)
            .where(
                Membership.workspace_id == workspace,
                Membership.user_id.in_([manager.user_id, member.user_id]),
            )
            .values(created_at=datetime.now(UTC))
        )

    url = members_url(workspace)
    default = client.get(url, headers=admin.headers)
    assert_status(default, 200)
    assert default.json()["page"] == {"limit": 25, "offset": 0, "total": 3}
    seen = []
    for offset in range(4):
        response = client.get(
            url, headers=admin.headers, params={"offset": offset, "limit": 1}
        )
        assert_status(response, 200)
        assert response.json()["page"] == {"limit": 1, "offset": offset, "total": 3}
        seen.extend(response.json()["data"])
        assert (
            outsider.email not in response.text
            and str(outsider.user_id) not in response.text
        )
    expected = sorted([str(manager.user_id), str(member.user_id)]) + [
        str(admin.user_id)
    ]
    assert [member["user_id"] for member in seen] == expected
    assert {row["email"]: row["role"] for row in seen} == {
        admin.email: "admin",
        manager.email: "manager",
        member.email: "member",
    }


def test_listing_uses_one_snapshot_during_concurrent_demotion(client):
    admin, second = account(client), account(client)
    workspace = create_workspace(client, admin)
    enroll(client, workspace, admin, second, "admin")
    engine = client.app.state.engine
    changed = False

    def demote_before_page(_connection, _cursor, statement, *_args):
        nonlocal changed
        if "ORDER BY memberships.created_at DESC" in statement and not changed:
            with engine.begin() as writer:
                hold_workspace(writer, workspace)
                writer.execute(
                    update(Membership)
                    .where(
                        Membership.workspace_id == workspace,
                        Membership.user_id == admin.user_id,
                    )
                    .values(role="manager")
                )
            changed = True

    event.listen(engine, "before_cursor_execute", demote_before_page)
    try:
        response = client.get(members_url(workspace), headers=admin.headers)
    finally:
        event.remove(engine, "before_cursor_execute", demote_before_page)
    assert changed
    assert_status(response, 200)
    assert response.json()["page"]["total"] == 2
    assert {row["role"] for row in response.json()["data"]} == {"admin"}
    assert_status(client.get(members_url(workspace), headers=admin.headers), 403)


@pytest.mark.parametrize("role", ["admin", "manager", "member"])
def test_enrollment_normalizes_email_and_rejects_duplicate_and_missing_accounts(
    client, role
):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    url = members_url(workspace)
    response = client.post(
        url,
        headers=admin.headers,
        json={"email": f" {target.email.upper()} ", "role": role},
    )
    assert_status(response, 201)
    member = response.json()["data"]
    assert set(member) == {"user_id", "email", "role", "created_at"}
    assert (member["user_id"], member["email"], member["role"]) == (
        str(target.user_id),
        target.email,
        role,
    )
    assert datetime.fromisoformat(member["created_at"]).utcoffset() == timedelta(0)
    assert_status(
        client.post(
            url, headers=admin.headers, json={"email": target.email, "role": role}
        ),
        409,
    )
    missing = client.post(
        url,
        headers=admin.headers,
        json={"email": "missing@northstar.example", "role": role},
    )
    assert_status(missing, 404)
    assert "missing@northstar.example" not in missing.text
    assert audit_rows(client, workspace) == [
        (admin.user_id, "membership.add", target.user_id, "success")
    ]


def test_role_updates_and_last_admin_guard(client):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    url = members_url(workspace)
    own = f"{url}/{admin.user_id}"
    assert_status(
        client.patch(own, headers=admin.headers, json={"role": "manager"}), 409
    )
    assert_status(client.delete(own, headers=admin.headers), 409)
    assert membership_role(client, workspace, admin) == "admin"
    assert audit_rows(client, workspace) == []

    original = enroll(client, workspace, admin, target, "member")
    promoted = client.patch(
        f"{url}/{target.user_id}", headers=admin.headers, json={"role": "admin"}
    )
    assert_status(promoted, 200)
    assert promoted.json()["data"] == original | {"role": "admin"}
    assert_status(
        client.patch(own, headers=admin.headers, json={"role": "manager"}), 200
    )
    assert_status(client.get(url, headers=admin.headers), 403)
    assert_status(client.get(url, headers=target.headers), 200)
    assert set(audit_rows(client, workspace)) == {
        (admin.user_id, "membership.add", target.user_id, "success"),
        (admin.user_id, "membership.update_role", target.user_id, "success"),
        (admin.user_id, "membership.update_role", admin.user_id, "success"),
    }


def test_admin_can_remove_self_when_another_admin_remains(client):
    admin, second = account(client), account(client)
    workspace = create_workspace(client, admin)
    enroll(client, workspace, admin, second, "admin")
    response = client.delete(
        f"{members_url(workspace)}/{admin.user_id}", headers=admin.headers
    )
    assert_status(response, 204)
    assert membership_role(client, workspace, admin) is None
    assert membership_role(client, workspace, second) == "admin"
    assert_status(client.get(members_url(workspace), headers=admin.headers), 404)
    assert (admin.user_id, "membership.remove", admin.user_id, "success") in audit_rows(
        client, workspace
    )


def member_requests(client, workspace, headers, target):
    url = members_url(workspace)
    return [
        client.get(url, headers=headers),
        client.post(
            url, headers=headers, json={"email": target.email, "role": "member"}
        ),
        client.patch(
            f"{url}/{target.user_id}", headers=headers, json={"role": "manager"}
        ),
        client.delete(f"{url}/{target.user_id}", headers=headers),
    ]


@pytest.mark.parametrize("state", ["missing", "invalid", "expired", "revoked"])
def test_all_member_routes_require_valid_session(client, state):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    headers = admin.headers.copy()
    token = headers["Cookie"].split("=", 1)[1]
    if state in {"missing", "invalid"}:
        headers["Cookie"] = "" if state == "missing" else f"{SESSION_COOKIE}=invalid"
    else:
        digest_filter = Session.token_hash == token_digest(token)
        with client.app.state.engine.begin() as connection:
            if state == "expired":
                connection.execute(
                    update(Session)
                    .where(digest_filter)
                    .values(expires_at=datetime.now(UTC))
                )
            else:
                connection.execute(delete(Session).where(digest_filter))
    for response in member_requests(client, workspace, headers, target):
        assert_status(response, 401)
    assert audit_rows(client, workspace) == []


@pytest.mark.parametrize("guard", ["no_csrf", "bad_csrf", "no_origin", "bad_origin"])
def test_only_writes_require_origin_and_csrf(client, guard):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    headers = admin.headers.copy()
    key = "X-CSRF-Token" if guard.endswith("csrf") else "Origin"
    if guard.startswith("no_"):
        del headers[key]
    else:
        headers[key] = (
            token_hex(32) if key == "X-CSRF-Token" else "https://foreign.example"
        )
    listing, *writes = member_requests(client, workspace, headers, target)
    assert_status(listing, 200)
    for response in writes:
        assert_status(response, 403)
    assert membership_role(client, workspace, target) is None
    assert audit_rows(client, workspace) == []


def test_member_and_foreign_admin_denials_and_foreign_target_isolation(client):
    admin, manager, member, outsider = (account(client) for _ in range(4))
    first, second = create_workspace(client, admin), create_workspace(client, outsider)
    enroll(client, first, admin, manager, "manager")
    enroll(client, first, admin, member, "member")
    baseline = audit_rows(client, first)
    for actor in (manager, member):
        for response in member_requests(client, first, actor.headers, outsider):
            assert_status(response, 403)
            assert outsider.email not in response.text
    foreign = member_requests(client, first, outsider.headers, admin)
    missing = member_requests(client, uuid4(), outsider.headers, admin)
    for denied, unknown in zip(foreign, missing, strict=True):
        assert_status(denied, 404)
        assert_status(unknown, 404)
        assert denied.json()["error"] == unknown.json()["error"]
    foreign_target = f"{members_url(first)}/{outsider.user_id}"
    assert_status(
        client.patch(foreign_target, headers=admin.headers, json={"role": "member"}),
        404,
    )
    assert_status(client.delete(foreign_target, headers=admin.headers), 404)
    assert membership_role(client, second, outsider) == "admin"
    assert audit_rows(client, first) == baseline
    assert audit_rows(client, second) == []


def test_member_input_validation(client):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    url = members_url(workspace)
    for fields in (
        {"email": "not-an-email", "role": "member"},
        {"email": target.email, "role": "owner"},
        {"email": target.email, "role": "MEMBER"},
        {"email": target.email, "role": None},
        {"email": 123, "role": "manager"},
        {"email": target.email, "role": "member", "workspace_id": str(uuid4())},
    ):
        assert_status(client.post(url, headers=admin.headers, json=fields), 422)
    for fields in ({"role": "owner"}, {"role": "member", "email": target.email}, {}):
        assert_status(
            client.patch(f"{url}/{target.user_id}", headers=admin.headers, json=fields),
            422,
        )
    for params in ({"offset": -1}, {"offset": 2**63}, {"limit": 0}, {"limit": 101}):
        assert_status(client.get(url, headers=admin.headers, params=params), 422)
    assert_status(client.get(members_url("not-a-uuid"), headers=admin.headers), 422)
    assert_status(client.delete(f"{url}/not-a-uuid", headers=admin.headers), 422)
    assert audit_rows(client, workspace) == []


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


def seed_chat(connection, workspace, owner):
    kb = connection.scalar(
        insert(KnowledgeBase)
        .values(workspace_id=workspace, name=f"KB {uuid4()}")
        .returning(KnowledgeBase.id)
    )
    doc = connection.scalar(
        insert(Document)
        .values(
            workspace_id=workspace,
            kb_id=kb,
            title="Synthetic source",
            filename="source.txt",
            storage_key=str(uuid4()),
            sha256="a" * 64,
            size_bytes=2,
            state="ready",
            embedding_revision="fixture",
            uploaded_by=owner.user_id,
        )
        .returning(Document.id)
    )
    chunk_id = uuid4()
    connection.execute(
        insert(Chunk).values(
            id=chunk_id,
            workspace_id=workspace,
            document_id=doc,
            ordinal=0,
            text="Hi",
            page=1,
            start_offset=0,
            end_offset=2,
            token_count=1,
            text_hash="b" * 64,
            embedding=[1.0] + [0.0] * 383,
        )
    )
    chat = connection.scalar(
        insert(Conversation)
        .values(
            workspace_id=workspace,
            owner_id=owner.user_id,
            title="Private fixture",
            initial_request_id=uuid4(),
        )
        .returning(Conversation.id)
    )
    message = connection.scalar(
        insert(Message)
        .values(
            workspace_id=workspace,
            conversation_id=chat,
            role="assistant",
            body={"fixture": "text"},
            client_request_id=uuid4(),
        )
        .returning(Message.id)
    )
    citation = connection.scalar(
        insert(Citation)
        .values(
            workspace_id=workspace, message_id=message, chunk_id=chunk_id, handle="S1"
        )
        .returning(Citation.id)
    )
    feedback = connection.scalar(
        insert(Feedback)
        .values(
            workspace_id=workspace, message_id=message, user_id=owner.user_id, rating=1
        )
        .returning(Feedback.id)
    )
    return [
        (Conversation, chat),
        (Message, message),
        (Citation, citation),
        (Feedback, feedback),
    ], [(KnowledgeBase, kb), (Document, doc), (Chunk, chunk_id)]


def assert_rows(connection, records, *, present):
    for model, identifier in records:
        found = connection.scalar(select(model.id).where(model.id == identifier))
        assert (found is not None) is present, model.__tablename__


def test_removal_cascades_scoped_conversations_and_preserves_sessions(client, caplog):
    admin, target = account(client), account(client)
    first, second = create_workspace(client, admin), create_workspace(client, target)
    enroll(client, first, admin, target, "member")
    engine = client.app.state.engine
    with engine.begin() as connection:
        target_chat, target_sources = seed_chat(connection, first, target)
        other_chat, other_sources = seed_chat(connection, second, target)
        peer_chat, peer_sources = seed_chat(connection, first, admin)
    url = f"{members_url(first)}/{target.user_id}"
    baseline = audit_rows(client, first)
    with fail_audit(engine):
        rejected = client.delete(url, headers=admin.headers)
    assert_status(rejected, 500)
    with engine.connect() as connection:
        assert_rows(connection, target_chat, present=True)
    assert membership_role(client, first, target) == "member"
    assert audit_rows(client, first) == baseline

    assert_status(client.delete(url, headers=admin.headers), 204)
    with engine.connect() as connection:
        assert_rows(connection, target_chat, present=False)
        assert_rows(
            connection,
            other_chat + peer_chat + target_sources + other_sources + peer_sources,
            present=True,
        )
        assert (
            connection.scalar(select(User.id).where(User.id == target.user_id))
            == target.user_id
        )
    assert membership_role(client, first, target) is None
    assert membership_role(client, second, target) == "admin"
    assert client.get("/api/v1/auth/me", headers=target.headers).status_code == 200
    listing = client.get(WORKSPACES, headers=target.headers).json()
    assert [row["id"] for row in listing["data"]] == [str(second)]
    assert_status(client.get(members_url(first), headers=target.headers), 404)
    assert_status(client.get(members_url(second), headers=target.headers), 200)
    assert set(audit_rows(client, first)) == set(baseline) | {
        (admin.user_id, "membership.remove", target.user_id, "success")
    }
    assert audit_rows(client, second) == []
    for value in (
        admin.headers["X-CSRF-Token"],
        target.headers["X-CSRF-Token"],
        "Private fixture",
        target.email,
    ):
        assert value not in caplog.text and value not in rejected.text
    for identity in (admin, target):
        assert identity.headers["Cookie"] not in caplog.text


def test_audit_failure_rolls_back_enrollment_and_role_change(client):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    engine = client.app.state.engine
    url = members_url(workspace)
    with fail_audit(engine):
        assert_status(
            client.post(
                url,
                headers=admin.headers,
                json={"email": target.email, "role": "member"},
            ),
            500,
        )
    assert membership_role(client, workspace, target) is None
    assert audit_rows(client, workspace) == []
    enroll(client, workspace, admin, target, "member")
    before = audit_rows(client, workspace)
    with fail_audit(engine):
        assert_status(
            client.patch(
                f"{url}/{target.user_id}",
                headers=admin.headers,
                json={"role": "manager"},
            ),
            500,
        )
    assert membership_role(client, workspace, target) == "member"
    assert audit_rows(client, workspace) == before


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


def request_admin_loss(client, url, admin, action):
    target = f"{url}/{admin.user_id}"
    if action == "demote":
        return client.patch(target, headers=admin.headers, json={"role": "member"})
    return client.delete(target, headers=admin.headers)


@pytest.mark.parametrize(
    "actions", [("demote", "demote"), ("remove", "remove"), ("demote", "remove")]
)
def test_concurrent_admin_losses_preserve_an_admin(client, actions):
    first, second = account(client), account(client)
    workspace = create_workspace(client, first)
    enroll(client, workspace, first, second, "admin")
    engine = client.app.state.engine
    url = members_url(workspace)
    with ThreadPoolExecutor(max_workers=2) as pool:
        with engine.begin() as leader:
            pid = hold_workspace(leader, workspace)
            jobs = [
                pool.submit(request_admin_loss, client, url, admin, action)
                for admin, action in zip((first, second), actions, strict=True)
            ]
            wait_for_lock(engine, pid, number=2)
        responses = [job.result(timeout=5) for job in jobs]
    assert sorted(response.status_code for response in responses) in (
        [200, 409],
        [204, 409],
    )
    assert (
        sum(
            membership_role(client, workspace, admin) == "admin"
            for admin in (first, second)
        )
        == 1
    )
    assert len(audit_rows(client, workspace)) == 2


def test_concurrent_duplicate_enrollment_creates_one_membership(client):
    admin, target = account(client), account(client)
    workspace = create_workspace(client, admin)
    engine = client.app.state.engine
    with ThreadPoolExecutor(max_workers=2) as pool:
        with engine.begin() as leader:
            pid = hold_workspace(leader, workspace)
            jobs = [
                pool.submit(
                    client.post,
                    members_url(workspace),
                    headers=admin.headers,
                    json={"email": target.email, "role": role},
                )
                for role in ("manager", "member")
            ]
            wait_for_lock(engine, pid, number=2)
        responses = [job.result(timeout=5) for job in jobs]
    assert sorted(response.status_code for response in responses) == [201, 409]
    accepted = next(
        response.json()["data"] for response in responses if response.status_code == 201
    )
    assert membership_role(client, workspace, target) == accepted["role"]
    assert audit_rows(client, workspace) == [
        (admin.user_id, "membership.add", target.user_id, "success")
    ]


@pytest.mark.parametrize("change", ["demote", "remove"])
@pytest.mark.parametrize("operation", ["add", "update", "delete"])
def test_waiting_membership_mutation_rechecks_actor_after_workspace_lock(
    client, change, operation
):
    admin, second, target = (account(client) for _ in range(3))
    workspace = create_workspace(client, admin)
    enroll(client, workspace, admin, second, "admin")
    baseline = audit_rows(client, workspace)
    url = members_url(workspace)
    engine = client.app.state.engine
    request = {
        "add": (client.post, url, {"json": {"email": target.email, "role": "member"}}),
        "update": (
            client.patch,
            f"{url}/{second.user_id}",
            {"json": {"role": "manager"}},
        ),
        "delete": (client.delete, f"{url}/{second.user_id}", {}),
    }[operation]
    with ThreadPoolExecutor(max_workers=1) as pool:
        with engine.begin() as leader:
            pid = hold_workspace(leader, workspace)
            change_actor = (
                delete(Membership)
                if change == "remove"
                else update(Membership).values(role="manager")
            )
            leader.execute(
                change_actor.where(
                    Membership.workspace_id == workspace,
                    Membership.user_id == admin.user_id,
                )
            )
            method, path, params = request
            waiting = pool.submit(method, path, headers=admin.headers, **params)
            wait_for_lock(engine, pid)
        response = waiting.result(timeout=5)
    assert_status(response, 404 if change == "remove" else 403)
    assert membership_role(client, workspace, target) is None
    assert membership_role(client, workspace, second) == "admin"
    assert audit_rows(client, workspace) == baseline
