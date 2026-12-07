from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import Connection, Engine, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert

from ..models import Conversation, User
from .schemas import MemberData, WorkspaceRole
from .scope import WorkspaceScope, memberships, resolve_scope
from .service import record_audit

users = User.__table__
conversations = Conversation.__table__


def member_rows(workspace_id: UUID):
    return (
        select(
            memberships.c.user_id,
            users.c.email,
            memberships.c.role,
            memberships.c.created_at,
        )
        .join(users, users.c.id == memberships.c.user_id)
        .where(memberships.c.workspace_id == workspace_id)
    )


def list_members(
    engine: Engine, workspace_id: UUID, actor_id: UUID, *, offset: int, limit: int
) -> tuple[list[MemberData], int]:
    rows = member_rows(workspace_id)
    # Authorize and read the count and page from one snapshot, even if a role
    # change commits between these queries.
    with engine.connect().execution_options(
        isolation_level="REPEATABLE READ"
    ) as connection:
        resolve_scope(connection, workspace_id, actor_id).require_role("admin")
        total = connection.execute(
            select(func.count()).select_from(rows.subquery())
        ).scalar_one()
        page = (
            connection.execute(
                rows.order_by(memberships.c.created_at.desc(), memberships.c.user_id)
                .offset(offset)
                .limit(limit)
            )
            .mappings()
            .all()
        )
    return [MemberData.model_validate(row) for row in page], total


@contextmanager
def admin_transaction(
    engine: Engine, workspace_id: UUID, actor_id: UUID
) -> Iterator[tuple[Connection, WorkspaceScope]]:
    # Each statement after the workspace lock must see commits by the previous holder.
    with (
        engine.connect().execution_options(
            isolation_level="READ COMMITTED"
        ) as connection,
        connection.begin(),
    ):
        scope = resolve_scope(connection, workspace_id, actor_id, for_update=True)
        scope.require_role("admin")
        yield connection, scope


def add_member(
    engine: Engine, workspace_id: UUID, actor_id: UUID, email: str, role: WorkspaceRole
) -> MemberData:
    with admin_transaction(engine, workspace_id, actor_id) as (connection, scope):
        user_id = connection.scalar(select(users.c.id).where(users.c.email == email))
        if user_id is None:
            raise HTTPException(404)
        membership = connection.execute(
            insert(memberships)
            .values(workspace_id=scope.workspace_id, user_id=user_id, role=role)
            .on_conflict_do_nothing(
                index_elements=[memberships.c.workspace_id, memberships.c.user_id]
            )
            .returning(memberships.c.created_at)
        ).scalar_one_or_none()
        if membership is None:
            raise HTTPException(409)
        record_audit(connection, scope, "membership.add", user_id)
        return MemberData(
            user_id=user_id, email=email, role=role, created_at=membership
        )


def lock_target(
    connection: Connection, scope: WorkspaceScope, user_id: UUID
) -> MemberData:
    row = (
        connection.execute(
            member_rows(scope.workspace_id)
            .where(memberships.c.user_id == user_id)
            .with_for_update(of=memberships)
        )
        .mappings()
        .one_or_none()
    )
    if row is None:
        raise HTTPException(404)
    return MemberData.model_validate(row)


def require_other_admin(
    connection: Connection, workspace_id: UUID, user_id: UUID
) -> None:
    other_admin = select(memberships.c.user_id).where(
        memberships.c.workspace_id == workspace_id,
        memberships.c.user_id != user_id,
        memberships.c.role == "admin",
    )
    if not connection.scalar(select(other_admin.exists())):
        raise HTTPException(409)


def update_role(
    engine: Engine,
    workspace_id: UUID,
    actor_id: UUID,
    user_id: UUID,
    role: WorkspaceRole,
) -> MemberData:
    with admin_transaction(engine, workspace_id, actor_id) as (connection, scope):
        member = lock_target(connection, scope, user_id)
        if member.role == "admin" and role != "admin":
            require_other_admin(connection, scope.workspace_id, user_id)
        connection.execute(
            update(memberships)
            .where(
                memberships.c.workspace_id == scope.workspace_id,
                memberships.c.user_id == user_id,
            )
            .values(role=role)
        )
        record_audit(connection, scope, "membership.update_role", user_id)
        return member.model_copy(update={"role": role})


def remove_member(
    engine: Engine, workspace_id: UUID, actor_id: UUID, user_id: UUID
) -> None:
    with admin_transaction(engine, workspace_id, actor_id) as (connection, scope):
        member = lock_target(connection, scope, user_id)
        if member.role == "admin":
            require_other_admin(connection, scope.workspace_id, user_id)
        connection.execute(
            delete(conversations).where(
                conversations.c.workspace_id == scope.workspace_id,
                conversations.c.owner_id == user_id,
            )
        )
        connection.execute(
            delete(memberships).where(
                memberships.c.workspace_id == scope.workspace_id,
                memberships.c.user_id == user_id,
            )
        )
        record_audit(connection, scope, "membership.remove", user_id)
