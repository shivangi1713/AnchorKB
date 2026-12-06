from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, Request
from sqlalchemy import Connection, select

from ..auth.router import AuthenticatedSession
from ..models import Membership, Workspace
from .schemas import WorkspaceRole

memberships = Membership.__table__
workspaces = Workspace.__table__


@dataclass(frozen=True)
class WorkspaceScope:
    workspace_id: UUID
    user_id: UUID
    role: WorkspaceRole

    def require_role(self, *roles: WorkspaceRole) -> None:
        if self.role not in roles:
            raise HTTPException(403)


def resolve_scope(
    connection: Connection,
    workspace_id: UUID,
    user_id: UUID,
    *,
    for_update: bool = False,
) -> WorkspaceScope:
    membership = select(memberships.c.role).where(
        memberships.c.workspace_id == workspace_id, memberships.c.user_id == user_id
    )
    if for_update:
        # Lock the workspace before any membership row. Only attempt the lock for a
        # current member, then read the role again after acquiring it.
        locked_workspace = connection.scalar(
            select(workspaces.c.id)
            .where(workspaces.c.id == workspace_id, membership.exists())
            .with_for_update()
        )
        if locked_workspace is None:
            raise HTTPException(404)
        membership = membership.with_for_update(read=True)

    role = connection.scalar(membership)
    if role is None:
        raise HTTPException(404)
    return WorkspaceScope(workspace_id=workspace_id, user_id=user_id, role=role)


def get_workspace_scope(
    request: Request, workspace_id: UUID, session: AuthenticatedSession
) -> WorkspaceScope:
    with request.app.state.engine.connect() as connection:
        return resolve_scope(connection, workspace_id, session.user.id)


# Read dependencies resolve scope once. Write services must resolve it again under lock.
WorkspaceAccess = Annotated[WorkspaceScope, Depends(get_workspace_scope)]
