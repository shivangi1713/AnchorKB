from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from secrets import token_hex
from uuid import UUID, uuid4

import pytest
from psycopg.errors import ForeignKeyViolation
from sqlalchemy import delete, event, insert, select, text, update
from sqlalchemy.exc import IntegrityError
from workspace_test_support import (
    account,
    assert_status,
    audit_rows,
    create_workspace,
    fail_audit,
    hold_workspace,
    wait_for_lock,
)

from app.auth.security import SESSION_COOKIE, token_digest
from app.models import Document, KnowledgeBase, Membership, Session

pytestmark = pytest.mark.migration_db
DOCUMENT_STATES = ("queued", "processing", "ready", "failed", "deleting")


def endpoint(workspace, kb_id=None):
    root = f"/api/v1/workspaces/{workspace}/kbs"
    return f"{root}/{kb_id}" if kb_id is not None else root


def create_kb(client, workspace, actor, name):
    response = client.post(
        endpoint(workspace), headers=actor.headers, json={"name": name}
    )
    assert_status(response, 201)
    return response.json()["data"]


def assign(client, workspace, actor, role):
    with client.app.state.engine.begin() as connection:
        connection.execute(
            insert(Membership).values(
                workspace_id=workspace, user_id=actor.user_id, role=role
            )
        )


def check_mutations(client, workspace, kb_id, headers, status):
    responses = (
        client.post(endpoint(workspace), headers=headers, json={"name": "New base"}),
        client.patch(
            endpoint(workspace, kb_id), headers=headers, json={"name": "Changed base"}
        ),
        client.delete(endpoint(workspace, kb_id), headers=headers),
    )
    for response in responses:
        assert_status(response, status)
    return responses


@pytest.mark.parametrize("role", ["admin", "manager", "member"])
def test_list_rows_and_total_are_workspace_scoped_and_stable(client, role):
    owner, actor, outsider = (account(client) for _ in range(3))
    workspace = create_workspace(client, owner)
    foreign = create_workspace(client, outsider)
    assign(client, workspace, actor, role)
    empty = client.get(endpoint(workspace), headers=actor.headers)
    assert_status(empty, 200)
    assert empty.json()["data"] == []
    assert empty.json()["page"] == {"offset": 0, "limit": 25, "total": 0}
    older = create_kb(client, workspace, owner, "Old notes")
    tied = [create_kb(client, workspace, owner, name) for name in ("One", "Two")]
    private = create_kb(client, foreign, outsider, "Foreign KB")
    with client.app.state.engine.begin() as connection:
        connection.execute(
            update(KnowledgeBase)
            .where(KnowledgeBase.id.in_([UUID(kb["id"]) for kb in tied]))
            .values(created_at=datetime.now(UTC))
        )
    found = []
    for offset in range(4):
        response = client.get(
            endpoint(workspace),
            headers=actor.headers,
            params={"offset": offset, "limit": 1},
        )
        assert_status(response, 200)
        assert response.json()["page"] == {"offset": offset, "limit": 1, "total": 3}
        found.extend(row["id"] for row in response.json()["data"])
        assert (
            private["name"] not in response.text and private["id"] not in response.text
        )
    assert found == sorted(kb["id"] for kb in tied) + [older["id"]]


def test_list_keeps_authorization_rows_and_total_in_one_snapshot(client):
    admin, member = account(client), account(client)
    workspace = create_workspace(client, admin)
    assign(client, workspace, member, "member")
    existing = create_kb(client, workspace, admin, "Previously visible")
    engine = client.app.state.engine
    changed = False

    def change_scope_before_page(_connection, _cursor, statement, *_args):
        nonlocal changed
        if "ORDER BY knowledge_bases.created_at DESC" in statement and not changed:
            with engine.begin() as writer:
                hold_workspace(writer, workspace)
                writer.execute(
                    delete(Membership).where(
                        Membership.workspace_id == workspace,
                        Membership.user_id == member.user_id,
                    )
                )
                writer.execute(
                    insert(KnowledgeBase).values(
                        workspace_id=workspace, name="Created after removal"
                    )
                )
            changed = True

    event.listen(engine, "before_cursor_execute", change_scope_before_page)
    try:
        response = client.get(endpoint(workspace), headers=member.headers)
    finally:
        event.remove(engine, "before_cursor_execute", change_scope_before_page)
    assert changed
    assert_status(response, 200)
    assert response.json()["page"]["total"] == 1
    assert response.json()["data"] == [existing]
    assert_status(client.get(endpoint(workspace), headers=member.headers), 404)


@pytest.mark.parametrize("role", ["admin", "manager"])
def test_mutation_lifecycle_keeps_uuid_and_records_audits(client, role):
    owner, actor = account(client), account(client)
    workspace = create_workspace(client, owner)
    assign(client, workspace, actor, role)
    created = create_kb(client, workspace, actor, "  Platform guides  ")
    kb_id = UUID(created["id"])
    assert created["workspace_id"] == str(workspace)
    assert set(created) == {"id", "workspace_id", "name", "created_at"}
    assert created["name"] == "Platform guides"
    assert (
        datetime.fromisoformat(created["created_at"]).utcoffset().total_seconds() == 0
    )
    url = endpoint(workspace, kb_id)
    response = client.patch(
        url, headers=actor.headers, json={"name": " platform Guides "}
    )
    assert_status(response, 200)
    assert response.json()["data"] == created | {"name": "platform Guides"}
    assert_status(client.delete(url, headers=actor.headers), 204)
    assert_status(client.delete(url, headers=actor.headers), 404)
    assert client.get(endpoint(workspace), headers=actor.headers).json()["data"] == []
    assert set(audit_rows(client, workspace)) == {
        (actor.user_id, f"knowledge_base.{action}", kb_id, "success")
        for action in ("create", "rename", "delete")
    }


def test_duplicate_names_conflict_only_within_workspace(client):
    admin, outsider = account(client), account(client)
    first = create_workspace(client, admin)
    second = create_workspace(client, outsider)
    existing = create_kb(client, first, admin, "Policy library")
    target = create_kb(client, first, admin, "General")
    unrelated = create_kb(client, second, outsider, "POLICY LIBRARY")
    prior = audit_rows(client, first)
    assert_status(
        client.post(
            endpoint(first), headers=admin.headers, json={"name": "  POLICY library "}
        ),
        409,
    )
    assert_status(
        client.patch(
            endpoint(first, target["id"]),
            headers=admin.headers,
            json={"name": "policy Library"},
        ),
        409,
    )
    assert audit_rows(client, first) == prior
    assert client.get(endpoint(first), headers=admin.headers).json()["data"] == [
        target,
        existing,
    ]
    assert client.get(endpoint(second), headers=outsider.headers).json()["data"] == [
        unrelated
    ]


def test_input_and_pagination_validation(client):
    admin = account(client)
    workspace = create_workspace(client, admin)
    root = endpoint(workspace)
    existing = create_kb(client, workspace, admin, "Valid")
    target = endpoint(workspace, existing["id"])
    for body in (
        {"name": " "},
        {"name": "x"},
        {"name": "x" * 101},
        {"name": 42},
        {"name": "Valid\x00"},
        {"name": "Valid", "workspace_id": str(uuid4())},
        {},
    ):
        assert_status(client.post(root, headers=admin.headers, json=body), 422)
        assert_status(client.patch(target, headers=admin.headers, json=body), 422)
    for params in ({"offset": -1}, {"offset": 2**63}, {"limit": 0}, {"limit": 101}):
        assert_status(client.get(root, headers=admin.headers, params=params), 422)
    assert_status(client.get(endpoint("invalid"), headers=admin.headers), 422)
    assert_status(
        client.delete(endpoint(workspace, "invalid"), headers=admin.headers), 422
    )
    assert create_kb(client, workspace, admin, "x" * 100)["name"] == "x" * 100


def test_member_denials_and_cross_workspace_isolation(client):
    admin, member, outsider = (account(client) for _ in range(3))
    first = create_workspace(client, admin)
    second = create_workspace(client, outsider)
    assign(client, first, member, "member")
    local = create_kb(client, first, admin, "First KB")
    foreign = create_kb(client, second, outsider, "Private KB")
    before = audit_rows(client, first), audit_rows(client, second)
    check_mutations(client, first, local["id"], member.headers, 403)
    for workspace in (first, uuid4()):
        listing = client.get(endpoint(workspace), headers=outsider.headers)
        assert_status(listing, 404)
        assert local["name"] not in listing.text
        responses = check_mutations(
            client, workspace, local["id"], outsider.headers, 404
        )
        assert all(
            response.json()["error"] == listing.json()["error"]
            for response in responses
        )
    for kb_id in (foreign["id"], uuid4()):
        url = endpoint(first, kb_id)
        for response in (
            client.patch(url, headers=admin.headers, json={"name": "Denied"}),
            client.delete(url, headers=admin.headers),
        ):
            assert_status(response, 404)
            assert foreign["name"] not in response.text
    assert (audit_rows(client, first), audit_rows(client, second)) == before
    assert client.get(endpoint(first), headers=admin.headers).json()["data"] == [local]
    assert client.get(endpoint(second), headers=outsider.headers).json()["data"] == [
        foreign
    ]


@pytest.mark.parametrize("state", ["missing", "invalid", "expired", "revoked"])
def test_requires_valid_session(client, state):
    admin = account(client)
    workspace = create_workspace(client, admin)
    existing = create_kb(client, workspace, admin, "Protected")
    headers = admin.headers.copy()
    if state in {"missing", "invalid"}:
        headers["Cookie"] = "" if state == "missing" else f"{SESSION_COOKIE}=invalid"
    else:
        digest = token_digest(headers["Cookie"].split("=", 1)[1])
        statement = (
            delete(Session)
            if state == "revoked"
            else update(Session).values(expires_at=datetime.now(UTC))
        )
        with client.app.state.engine.begin() as connection:
            connection.execute(statement.where(Session.token_hash == digest))
    assert_status(client.get(endpoint(workspace), headers=headers), 401)
    check_mutations(client, workspace, existing["id"], headers, 401)
    assert len(audit_rows(client, workspace)) == 1


@pytest.mark.parametrize(
    ("name", "value"),
    [
        ("Origin", None),
        ("Origin", "https://foreign.example"),
        ("X-CSRF-Token", None),
        ("X-CSRF-Token", "bad"),
    ],
)
def test_mutations_require_origin_and_csrf(client, name, value):
    admin = account(client)
    workspace = create_workspace(client, admin)
    existing = create_kb(client, workspace, admin, "Protected")
    headers = admin.headers.copy()
    if value is None:
        del headers[name]
    else:
        headers[name] = value
    assert_status(client.get(endpoint(workspace), headers=headers), 200)
    check_mutations(client, workspace, existing["id"], headers, 403)
    assert client.get(endpoint(workspace), headers=admin.headers).json()["data"] == [
        existing
    ]
    assert len(audit_rows(client, workspace)) == 1


def add_document(connection, workspace, kb, owner, state):
    return connection.scalar(
        insert(Document)
        .values(
            workspace_id=workspace,
            kb_id=kb,
            title="Synthetic fixture",
            filename="notes.txt",
            storage_key=str(uuid4()),
            sha256=token_hex(32),
            size_bytes=12,
            state=state,
            embedding_revision="fixture",
            uploaded_by=owner.user_id,
        )
        .returning(Document.id)
    )


@pytest.mark.parametrize("state", DOCUMENT_STATES)
def test_cannot_delete_kb_containing_any_document_state(client, state):
    admin = account(client)
    workspace = create_workspace(client, admin)
    kb = UUID(create_kb(client, workspace, admin, "Occupied KB")["id"])
    engine = client.app.state.engine
    with engine.begin() as connection:
        document = add_document(connection, workspace, kb, admin, state)
    assert_status(client.delete(endpoint(workspace, kb), headers=admin.headers), 409)
    with engine.connect() as connection:
        assert (
            connection.scalar(select(KnowledgeBase.id).where(KnowledgeBase.id == kb))
            == kb
        )
        assert (
            connection.scalar(select(Document.state).where(Document.id == document))
            == state
        )
    assert len(audit_rows(client, workspace)) == 1


def test_audit_failure_rolls_back_all_mutations(client, caplog):
    admin = account(client)
    workspace = create_workspace(client, admin)
    original = create_kb(client, workspace, admin, "Original KB")
    with fail_audit(client.app.state.engine):
        responses = check_mutations(
            client, workspace, original["id"], admin.headers, 500
        )
    assert client.get(endpoint(workspace), headers=admin.headers).json()["data"] == [
        original
    ]
    assert audit_rows(client, workspace) == [
        (admin.user_id, "knowledge_base.create", UUID(original["id"]), "success"),
    ]
    for key in ("Cookie", "X-CSRF-Token"):
        assert admin.headers[key] not in caplog.text
        assert all(admin.headers[key] not in response.text for response in responses)


@pytest.mark.parametrize(
    "rename", [False, True], ids=["create-create", "create-rename"]
)
def test_concurrent_case_insensitive_name_conflict(client, rename):
    admin = account(client)
    workspace = create_workspace(client, admin)
    target = create_kb(client, workspace, admin, "Original") if rename else None
    second_call, second_url = (
        (client.patch, endpoint(workspace, target["id"]))
        if rename
        else (client.post, endpoint(workspace))
    )
    engine = client.app.state.engine
    with ThreadPoolExecutor(max_workers=2) as pool:
        with engine.begin() as leader:
            pid = hold_workspace(leader, workspace)
            first = pool.submit(
                client.post,
                endpoint(workspace),
                headers=admin.headers,
                json={"name": "Conflict"},
            )
            second = pool.submit(
                second_call,
                second_url,
                headers=admin.headers,
                json={"name": "CONFLICT"},
            )
            wait_for_lock(engine, pid, number=2)
        responses = first.result(timeout=5), second.result(timeout=5)
    assert sorted(result.status_code for result in responses) in (
        [200, 409],
        [201, 409],
    )
    rows = client.get(endpoint(workspace), headers=admin.headers).json()["data"]
    assert sum(row["name"].lower() == "conflict" for row in rows) == 1
    assert len(audit_rows(client, workspace)) == (2 if rename else 1)
    if target:
        target_row = next(row for row in rows if row["id"] == target["id"])
        assert target_row["name"] == (
            "CONFLICT" if responses[1].status_code == 200 else "Original"
        )


@pytest.mark.parametrize("change", ["demote", "remove"])
@pytest.mark.parametrize("action", ["create", "rename", "delete"])
def test_mutations_recheck_manager_after_workspace_lock(client, change, action):
    admin, manager = account(client), account(client)
    workspace = create_workspace(client, admin)
    assign(client, workspace, manager, "manager")
    kb = create_kb(client, workspace, admin, "Original")
    old_audit = audit_rows(client, workspace)
    method, url, options = {
        "create": (client.post, endpoint(workspace), {"json": {"name": "Other"}}),
        "rename": (
            client.patch,
            endpoint(workspace, kb["id"]),
            {"json": {"name": "Other"}},
        ),
        "delete": (client.delete, endpoint(workspace, kb["id"]), {}),
    }[action]
    engine = client.app.state.engine
    with ThreadPoolExecutor(max_workers=1) as pool:
        with engine.begin() as leader:
            pid = hold_workspace(leader, workspace)
            mutate = (
                delete(Membership)
                if change == "remove"
                else update(Membership).values(role="member")
            )
            leader.execute(
                mutate.where(
                    Membership.workspace_id == workspace,
                    Membership.user_id == manager.user_id,
                )
            )
            pending = pool.submit(method, url, headers=manager.headers, **options)
            wait_for_lock(engine, pid)
        response = pending.result(timeout=5)
    assert_status(response, 404 if change == "remove" else 403)
    assert client.get(endpoint(workspace), headers=admin.headers).json()["data"] == [kb]
    assert audit_rows(client, workspace) == old_audit


def test_document_insert_wins_before_delete_checks_emptiness(client):
    admin = account(client)
    workspace = create_workspace(client, admin)
    kb = UUID(create_kb(client, workspace, admin, "Insertion wins")["id"])
    engine = client.app.state.engine
    with ThreadPoolExecutor(max_workers=1) as pool:
        with engine.begin() as insertion:
            document = add_document(insertion, workspace, kb, admin, "queued")
            pid = insertion.scalar(text("SELECT pg_backend_pid()"))
            pending = pool.submit(
                client.delete, endpoint(workspace, kb), headers=admin.headers
            )
            wait_for_lock(engine, pid)
        assert_status(pending.result(timeout=5), 409)
    with engine.connect() as connection:
        assert (
            connection.scalar(select(Document.kb_id).where(Document.id == document))
            == kb
        )
    assert len(audit_rows(client, workspace)) == 1


def test_delete_wins_and_concurrent_insert_fails_fk(client, monkeypatch):
    from app.workspaces import knowledge_bases

    admin = account(client)
    workspace = create_workspace(client, admin)
    kb = UUID(create_kb(client, workspace, admin, "Deletion wins")["id"])
    engine = client.app.state.engine
    record_audit = knowledge_bases.record_audit

    def try_insert():
        with engine.begin() as connection:
            return add_document(connection, workspace, kb, admin, "queued")

    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = None

        def audit_while_insert_waits(connection, scope, action, resource_id):
            nonlocal pending
            pid = connection.scalar(text("SELECT pg_backend_pid()"))
            pending = pool.submit(try_insert)
            wait_for_lock(engine, pid)
            record_audit(connection, scope, action, resource_id)

        monkeypatch.setattr(knowledge_bases, "record_audit", audit_while_insert_waits)
        assert_status(
            client.delete(endpoint(workspace, kb), headers=admin.headers), 204
        )
        assert pending is not None
        with pytest.raises(IntegrityError) as exc:
            pending.result(timeout=5)
    assert isinstance(exc.value.orig, ForeignKeyViolation)
    assert (
        exc.value.orig.diag.constraint_name
        == "fk_documents_workspace_id_kb_id_knowledge_bases"
    )
    with engine.connect() as connection:
        assert (
            connection.scalar(select(KnowledgeBase.id).where(KnowledgeBase.id == kb))
            is None
        )
        assert (
            connection.scalar(select(Document.id).where(Document.kb_id == kb)) is None
        )
    assert (admin.user_id, "knowledge_base.delete", kb, "success") in audit_rows(
        client, workspace
    )
