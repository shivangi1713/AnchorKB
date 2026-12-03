from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from alembic.util import CommandError
from migration_database import disposable_database
from sqlalchemy import Connection, inspect, text
from sqlalchemy.exc import DBAPIError

from app.config import MigrationSettings, Settings
from app.database import create_migration_engine, create_runtime_engine
from app.models import Base, Chunk

pytestmark = pytest.mark.migration_db
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
TABLES = set(
    (
        "users sessions workspaces memberships knowledge_bases documents chunks jobs "
        "conversations messages citations feedback audit_logs usage_records"
    ).split()
)
INDEXES = set(
    (
        "sessions_exp memberships_user kb_name docs_scope chunks_scope chunks_fts "
        "jobs_poll jobs_active conversations_owner messages_order citations_chunk audit_scope "
        "usage_scope"
    ).split()
)
EMBEDDING = [1.0, *([0.0] * 383)]


def migration_config(name: str) -> Config:
    config = Config(str(ALEMBIC_INI))
    config.attributes["migration_settings"] = MigrationSettings(db_name=name)
    return config


def assert_upgraded(connection: Connection) -> None:
    catalog = inspect(connection)
    assert set(catalog.get_table_names()) == TABLES | {"alembic_version"}
    assert (
        connection.scalar(text("SELECT version_num FROM alembic_version"))
        == "001_initial"
    )
    indexes = set(
        connection.scalars(
            text("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'")
        )
    )
    assert INDEXES <= indexes
    assert set(Base.metadata.tables) == TABLES
    for table in Base.metadata.tables.values():
        assert catalog.get_pk_constraint(table.name)["constrained_columns"] == [
            column.name for column in table.primary_key.columns
        ]
    installed_constraints = set(
        connection.scalars(
            text(
                "SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace "
                "AND contype IN ('c', 'f', 'p', 'u') AND conrelid <> 'alembic_version'::regclass"
            )
        )
    )
    assert installed_constraints == {
        constraint.name
        for table in Base.metadata.tables.values()
        for constraint in table.constraints
    }


def test_migration_lifecycle():
    with disposable_database() as name:
        config = migration_config(name)
        engine = create_migration_engine(config.attributes["migration_settings"])
        try:
            with engine.connect() as connection:
                assert not inspect(connection).get_table_names()
            command.upgrade(config, "head")
            command.check(config)
            command.upgrade(config, "head")
            with engine.connect() as connection:
                assert_upgraded(connection)
                marker = connection.scalar(text("SELECT gen_random_uuid()"))
                connection.execute(
                    text(
                        "INSERT INTO workspaces (id, name) VALUES (:id, 'Lifecycle fixture')"
                    ),
                    {"id": marker},
                )
                connection.commit()
            command.upgrade(config, "head")
            with engine.connect() as connection:
                assert connection.scalar(text("SELECT id FROM workspaces")) == marker
            command.downgrade(config, "base")
            with engine.connect() as connection:
                assert inspect(connection).get_table_names() == ["alembic_version"]
                assert (
                    connection.scalar(text("SELECT count(*) FROM alembic_version")) == 0
                )
                assert connection.scalar(
                    text("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
                )
            command.upgrade(config, "head")
            command.check(config)
            with engine.connect() as connection:
                assert_upgraded(connection)
                assert connection.scalar(text("SELECT count(*) FROM workspaces")) == 0
        finally:
            engine.dispose()


def test_unmarked_target_refuses_destructive_downgrade():
    with disposable_database(mark_for_downgrade=False) as name:
        config = migration_config(name)
        command.upgrade(config, "head")
        with pytest.raises(CommandError, match="only in a disposable"):
            command.downgrade(config, "base")
        engine = create_migration_engine(config.attributes["migration_settings"])
        try:
            with engine.connect() as connection:
                assert_upgraded(connection)
        finally:
            engine.dispose()


@pytest.fixture(scope="module")
def migrated_name() -> Iterator[str]:
    with disposable_database() as name:
        command.upgrade(migration_config(name), "head")
        yield name


@pytest.fixture
def runtime(migrated_name: str) -> Iterator[Connection]:
    engine = create_runtime_engine(Settings(db_name=migrated_name))
    try:
        with engine.connect() as connection:
            # Closing rolls back synthetic DML between tests.
            yield connection
    finally:
        engine.dispose()


def insert(connection: Connection, table_name: str, **values):
    table = Base.metadata.tables[table_name]
    return connection.execute(
        table.insert().values(**values).returning(*table.primary_key)
    ).one()[0]


@contextmanager
def rejected(connection: Connection, state: str, constraint: str | None = None):
    with pytest.raises(DBAPIError) as error, connection.begin_nested():
        yield
    assert error.value.orig.sqlstate == state
    if constraint is not None:
        assert error.value.orig.diag.constraint_name == constraint


@pytest.fixture
def workspace_data(runtime: Connection):
    user = insert(
        runtime, "users", email="reader@northstar.example", password_hash="synthetic"
    )
    first = insert(runtime, "workspaces", name="Northstar")
    second = insert(runtime, "workspaces", name="Other workspace")
    kb = insert(runtime, "knowledge_bases", workspace_id=first, name="HR Policies")
    other_kb = insert(
        runtime, "knowledge_bases", workspace_id=second, name="HR Policies"
    )
    return user, first, second, kb, other_kb


def document_values(user, workspace, kb):
    return {
        "workspace_id": workspace,
        "kb_id": kb,
        "uploaded_by": user,
        "title": "Leave policy",
        "filename": "leave.txt",
        "storage_key": uuid4().hex,
        "sha256": "a" * 64,
        "size_bytes": 100,
        "state": "ready",
        "embedding_revision": "fixture",
    }


def chunk_values(workspace, document):
    return {
        "id": uuid4(),
        "workspace_id": workspace,
        "document_id": document,
        "ordinal": 0,
        "text": "Workspace cats followed the travel policy.",
        "page": 1,
        "start_offset": 0,
        "end_offset": 42,
        "token_count": 8,
        "text_hash": "b" * 64,
        "embedding": EMBEDDING,
    }


def test_runtime_permissions_and_migration_ownership(runtime, migrated_name):
    settings = Settings(db_name=migrated_name)
    assert runtime.scalar(text("SELECT current_user")) == settings.db_runtime_user
    permissions = runtime.execute(
        text(
            """
            SELECT relname, pg_get_userbyid(relowner),
                has_table_privilege(oid, 'SELECT'), has_table_privilege(oid, 'INSERT'),
                has_table_privilege(oid, 'UPDATE'), has_table_privilege(oid, 'DELETE'),
                has_table_privilege(oid, 'TRUNCATE')
            FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace
            """
        )
    ).all()
    assert {row[0] for row in permissions} == TABLES | {"alembic_version"}
    migration_user = MigrationSettings(db_name=migrated_name).db_migration_user
    for table, owner, *rights in permissions:
        assert owner == migration_user
        assert rights == (
            [False] * 5 if table == "alembic_version" else [True] * 4 + [False]
        )

    for statement in (
        "CREATE TABLE public.prohibited (id integer)",
        "ALTER TABLE public.workspaces ADD COLUMN prohibited text",
        "TRUNCATE public.workspaces",
        "UPDATE public.alembic_version SET version_num = 'prohibited'",
    ):
        with rejected(runtime, "42501"):
            runtime.execute(text(statement))

    with pytest.raises(CommandError, match="distinct database roles"):
        config = migration_config(migrated_name)
        config.attributes["migration_settings"] = MigrationSettings(
            db_name=migrated_name,
            db_migration_user=settings.db_runtime_user,
            db_migration_password=settings.db_runtime_password,
        )
        command.upgrade(config, "head")


def test_cross_workspace_references_are_rejected(runtime, workspace_data):
    user, first, second, kb, other_kb = workspace_data
    document = insert(runtime, "documents", **document_values(user, first, kb))
    chunk = insert(runtime, "chunks", **chunk_values(first, document))
    conversation = insert(
        runtime,
        "conversations",
        workspace_id=first,
        owner_id=user,
        title="Travel",
        initial_request_id=uuid4(),
    )
    message = insert(
        runtime,
        "messages",
        workspace_id=first,
        conversation_id=conversation,
        role="assistant",
        body={"status": "answered"},
        client_request_id=uuid4(),
    )
    second_document = insert(
        runtime, "documents", **document_values(user, second, other_kb)
    )
    second_chunk = insert(runtime, "chunks", **chunk_values(second, second_document))

    invalid = [
        ("documents", document_values(user, first, other_kb)),
        ("chunks", chunk_values(second, document) | {"ordinal": 1}),
        (
            "jobs",
            {
                "workspace_id": second,
                "document_id": document,
                "kind": "ingest",
                "state": "queued",
            },
        ),
        (
            "messages",
            {
                "workspace_id": second,
                "conversation_id": conversation,
                "role": "user",
                "body": {"question": "Travel?"},
                "client_request_id": uuid4(),
            },
        ),
        (
            "citations",
            {
                "workspace_id": first,
                "message_id": message,
                "chunk_id": second_chunk,
                "handle": "S1",
            },
        ),
        (
            "citations",
            {
                "workspace_id": second,
                "message_id": message,
                "chunk_id": second_chunk,
                "handle": "S1",
            },
        ),
        (
            "feedback",
            {
                "workspace_id": second,
                "message_id": message,
                "user_id": user,
                "rating": 1,
            },
        ),
    ]
    for table, values in invalid:
        with rejected(runtime, "23503"):
            insert(runtime, table, **values)

    insert(
        runtime,
        "citations",
        workspace_id=first,
        message_id=message,
        chunk_id=chunk,
        handle="S1",
    )
    insert(
        runtime,
        "feedback",
        workspace_id=first,
        message_id=message,
        user_id=user,
        rating=1,
    )
    with rejected(runtime, "23503"):
        runtime.execute(text("DELETE FROM chunks WHERE id = :id"), {"id": chunk})
    runtime.execute(
        text("DELETE FROM conversations WHERE id = :id"), {"id": conversation}
    )
    for table in ("messages", "citations", "feedback"):
        assert runtime.scalar(text(f"SELECT count(*) FROM {table}")) == 0
    runtime.execute(text("DELETE FROM documents WHERE id = :id"), {"id": document})
    assert (
        runtime.scalar(
            text("SELECT count(*) FROM chunks WHERE id = :id"), {"id": chunk}
        )
        == 0
    )


def test_checks_and_unique_indexes(runtime, workspace_data):
    user, first, _, kb, _ = workspace_data
    values = document_values(user, first, kb)
    document = insert(runtime, "documents", **values)
    chunk = chunk_values(first, document)
    insert(runtime, "chunks", **chunk)
    lease_until = datetime.now(UTC) + timedelta(seconds=60)
    job = {"workspace_id": first, "document_id": document, "kind": "ingest"}
    insert(runtime, "jobs", **job, state="failed")
    insert(
        runtime,
        "jobs",
        **job,
        state="running",
        lease_token=uuid4(),
        lease_until=lease_until,
    )
    request_id = uuid4()
    conversation_data = {
        "workspace_id": first,
        "owner_id": user,
        "title": "Travel",
        "initial_request_id": request_id,
    }
    conversation = insert(runtime, "conversations", **conversation_data)
    message_data = {
        "workspace_id": first,
        "conversation_id": conversation,
        "role": "assistant",
        "body": {"status": "answered"},
        "client_request_id": request_id,
    }
    message = insert(runtime, "messages", **message_data)
    feedback_data = {
        "workspace_id": first,
        "message_id": message,
        "user_id": user,
        "rating": 1,
    }
    for state, table, kwargs, constraint in [
        (
            "23505",
            "conversations",
            conversation_data,
            "uq_conversations_workspace_id_owner_id_initial_request_id",
        ),
        (
            "23505",
            "messages",
            message_data,
            "uq_messages_conversation_id_client_request_id_role",
        ),
        (
            "23514",
            "feedback",
            feedback_data | {"comment": "x" * 501},
            "ck_feedback_comment_length",
        ),
        ("23514", "feedback", feedback_data | {"rating": 2}, "ck_feedback_rating"),
        (
            "23514",
            "users",
            {"email": "Upper@example.test", "password_hash": "synthetic"},
            "ck_users_email_lower",
        ),
        ("23514", "workspaces", {"name": " "}, "ck_workspaces_name_length"),
        (
            "23514",
            "memberships",
            {"workspace_id": first, "user_id": user, "role": "other"},
            "ck_memberships_role",
        ),
        (
            "23505",
            "knowledge_bases",
            {"workspace_id": first, "name": "hr POLICIES"},
            "kb_name",
        ),
        (
            "23505",
            "documents",
            values | {"storage_key": uuid4().hex},
            "uq_documents_workspace_id_kb_id_sha256",
        ),
        ("23514", "documents", values | {"size_bytes": 20971521}, "ck_documents_size"),
        (
            "23514",
            "chunks",
            chunk | {"id": uuid4(), "ordinal": 1, "page": None},
            "ck_chunks_locator",
        ),
        (
            "23514",
            "chunks",
            chunk | {"id": uuid4(), "ordinal": 1, "token_count": 201},
            "ck_chunks_token_count",
        ),
        ("23505", "chunks", chunk | {"id": uuid4()}, "uq_chunks_document_id_ordinal"),
        (
            "23514",
            "jobs",
            job | {"state": "failed", "lease_token": uuid4()},
            "ck_jobs_lease",
        ),
        (
            "23514",
            "jobs",
            job | {"state": "running", "lease_until": lease_until},
            "ck_jobs_lease",
        ),
        ("23505", "jobs", job | {"state": "queued"}, "jobs_active"),
        (
            "23514",
            "usage_records",
            {
                "workspace_id": first,
                "actor_id": user,
                "model": "fixture",
                "outcome": "ok",
                "input_tokens": 1,
                "output_tokens": -1,
                "cost_usd": 0,
            },
            "ck_usage_records_output_tokens",
        ),
    ]:
        with rejected(runtime, state, constraint):
            insert(runtime, table, **kwargs)


def test_vector_and_generated_english_fts(runtime, workspace_data):
    user, workspace, _, kb, _ = workspace_data
    document = insert(runtime, "documents", **document_values(user, workspace, kb))
    chunk = chunk_values(workspace, document)
    nearest = insert(runtime, "chunks", **chunk)
    insert(
        runtime,
        "chunks",
        **(
            chunk
            | {
                "id": uuid4(),
                "ordinal": 1,
                "text": "Baking bread",
                "embedding": [0.0, 1.0, *([0.0] * 382)],
            }
        ),
    )
    with rejected(runtime, "22000"):
        runtime.execute(
            text("UPDATE chunks SET embedding = '[1,2,3]'::vector WHERE id = :id"),
            {"id": nearest},
        )
    assert runtime.execute(
        text(
            "SELECT vector_dims(embedding), fts @@ websearch_to_tsquery('english', 'cat') FROM chunks WHERE id = :id"
        ),
        {"id": nearest},
    ).one() == (384, True)
    assert (
        runtime.scalar(
            text(
                "SELECT id FROM chunks ORDER BY embedding <=> (SELECT embedding FROM chunks WHERE id = :id) LIMIT 1"
            ),
            {"id": nearest},
        )
        == nearest
    )
    assert "USING gin (fts)" in runtime.scalar(
        text(
            "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'chunks_fts'"
        )
    )
    runtime.execute(
        Chunk.__table__.update()
        .where(Chunk.id == nearest)
        .values(text="Workspaces and dogs")
    )
    assert runtime.scalar(
        text(
            "SELECT fts @@ websearch_to_tsquery('english', 'dog') FROM chunks WHERE id = :id"
        ),
        {"id": nearest},
    )
