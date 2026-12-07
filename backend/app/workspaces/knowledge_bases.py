from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from fastapi import HTTPException
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from sqlalchemy import Connection, Engine, delete, func, insert, select, update
from sqlalchemy.exc import IntegrityError

from ..models import Document, KnowledgeBase
from .schemas import KnowledgeBaseData
from .scope import WorkspaceScope, resolve_scope
from .service import record_audit

knowledge_bases = KnowledgeBase.__table__
documents = Document.__table__


def list_knowledge_bases(
    engine: Engine, workspace_id: UUID, actor_id: UUID, *, offset: int, limit: int
) -> tuple[list[KnowledgeBaseData], int]:
    # Keep authorization, count and rows on the same database snapshot.
    with engine.connect().execution_options(
        isolation_level="REPEATABLE READ"
    ) as connection:
        scope = resolve_scope(connection, workspace_id, actor_id)
        scoped = knowledge_bases.c.workspace_id == scope.workspace_id
        total = connection.execute(
            select(func.count()).select_from(knowledge_bases).where(scoped)
        ).scalar_one()
        page = (
            connection.execute(
                select(knowledge_bases)
                .where(scoped)
                .order_by(knowledge_bases.c.created_at.desc(), knowledge_bases.c.id)
                .offset(offset)
                .limit(limit)
            )
            .mappings()
            .all()
        )
    return [KnowledgeBaseData.model_validate(row) for row in page], total


@contextmanager
def mutation(
    engine: Engine, workspace_id: UUID, actor_id: UUID
) -> Iterator[tuple[Connection, WorkspaceScope]]:
    try:
        with (
            engine.connect().execution_options(
                isolation_level="READ COMMITTED"
            ) as connection,
            connection.begin(),
        ):
            scope = resolve_scope(connection, workspace_id, actor_id, for_update=True)
            scope.require_role("admin", "manager")
            yield connection, scope
    except IntegrityError as exc:
        violation = exc.orig
        if (
            isinstance(violation, UniqueViolation)
            and violation.diag.constraint_name == "kb_name"
        ) or (
            isinstance(violation, ForeignKeyViolation)
            and violation.diag.constraint_name
            == "fk_documents_workspace_id_kb_id_knowledge_bases"
        ):
            raise HTTPException(409) from None
        raise


def lock_knowledge_base(connection: Connection, scope: WorkspaceScope, kb_id: UUID):
    target = (
        knowledge_bases.c.workspace_id == scope.workspace_id,
        knowledge_bases.c.id == kb_id,
    )
    if (
        connection.scalar(select(knowledge_bases.c.id).where(*target).with_for_update())
        is None
    ):
        raise HTTPException(404)
    return target


def create_knowledge_base(
    engine: Engine, workspace_id: UUID, actor_id: UUID, name: str
) -> KnowledgeBaseData:
    with mutation(engine, workspace_id, actor_id) as (connection, scope):
        row = (
            connection.execute(
                insert(knowledge_bases)
                .values(workspace_id=scope.workspace_id, name=name)
                .returning(*knowledge_bases.c)
            )
            .mappings()
            .one()
        )
        record_audit(connection, scope, "knowledge_base.create", row["id"])
        return KnowledgeBaseData.model_validate(row)


def rename_knowledge_base(
    engine: Engine, workspace_id: UUID, actor_id: UUID, kb_id: UUID, name: str
) -> KnowledgeBaseData:
    with mutation(engine, workspace_id, actor_id) as (connection, scope):
        target = lock_knowledge_base(connection, scope, kb_id)
        row = (
            connection.execute(
                update(knowledge_bases)
                .where(*target)
                .values(name=name)
                .returning(*knowledge_bases.c)
            )
            .mappings()
            .one()
        )
        record_audit(connection, scope, "knowledge_base.rename", kb_id)
        return KnowledgeBaseData.model_validate(row)


def delete_knowledge_base(
    engine: Engine, workspace_id: UUID, actor_id: UUID, kb_id: UUID
) -> None:
    with mutation(engine, workspace_id, actor_id) as (connection, scope):
        target = lock_knowledge_base(connection, scope, kb_id)
        # This lock conflicts with the parent-key lock taken by a document insert.
        # Check with a fresh snapshot after acquiring it, including every document state.
        references = select(documents.c.id).where(
            documents.c.workspace_id == scope.workspace_id, documents.c.kb_id == kb_id
        )
        if connection.scalar(select(references.exists())):
            raise HTTPException(409)
        connection.execute(delete(knowledge_bases).where(*target))
        record_audit(connection, scope, "knowledge_base.delete", kb_id)
