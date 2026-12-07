from uuid import UUID

from sqlalchemy import Connection, Engine, func, insert, select, true, update

from ..models import AuditLog
from .schemas import WorkspaceData
from .scope import WorkspaceScope, memberships, resolve_scope, workspaces


def record_audit(
    connection: Connection, scope: WorkspaceScope, action: str, resource_id: UUID
) -> None:
    connection.execute(
        insert(AuditLog.__table__).values(
            workspace_id=scope.workspace_id,
            actor_id=scope.user_id,
            action=action,
            resource_id=resource_id,
            outcome="success",
        )
    )


def list_workspaces(
    engine: Engine, user_id: UUID, *, offset: int, limit: int
) -> tuple[list[WorkspaceData], int]:
    scoped = (
        select(*workspaces.c, memberships.c.role)
        .join(memberships, memberships.c.workspace_id == workspaces.c.id)
        .where(memberships.c.user_id == user_id)
        .cte()
    )
    total = select(func.count().label("total")).select_from(scoped).subquery()
    page = (
        select(scoped)
        .order_by(scoped.c.created_at.desc(), scoped.c.id)
        .offset(offset)
        .limit(limit)
        .subquery()
    )
    # One statement gives the count and page the same PostgreSQL snapshot. The
    # outer join preserves the total when the requested page has no rows.
    query = (
        select(page, total.c.total)
        .select_from(total.outerjoin(page, true()))
        .order_by(page.c.created_at.desc(), page.c.id)
    )
    with engine.connect() as connection:
        rows = connection.execute(query).mappings().all()
    return [
        WorkspaceData.model_validate(row) for row in rows if row["id"] is not None
    ], rows[0]["total"]


def create_workspace(engine: Engine, user_id: UUID, name: str) -> WorkspaceData:
    with engine.begin() as connection:
        workspace = (
            connection.execute(
                insert(workspaces).values(name=name).returning(*workspaces.c)
            )
            .mappings()
            .one()
        )
        connection.execute(
            insert(memberships).values(
                workspace_id=workspace["id"], user_id=user_id, role="admin"
            )
        )
        return WorkspaceData(**workspace, role="admin")


def rename_workspace(
    engine: Engine, workspace_id: UUID, user_id: UUID, name: str
) -> WorkspaceData:
    with engine.begin() as connection:
        scope = resolve_scope(connection, workspace_id, user_id, for_update=True)
        scope.require_role("admin")
        workspace = (
            connection.execute(
                update(workspaces)
                .where(workspaces.c.id == scope.workspace_id)
                .values(name=name)
                .returning(*workspaces.c)
            )
            .mappings()
            .one()
        )
        record_audit(connection, scope, "workspace.rename", scope.workspace_id)
        return WorkspaceData(**workspace, role=scope.role)
