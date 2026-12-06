from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from ..auth.router import AuthenticatedSession, CurrentSession, require_csrf
from ..errors import error_responses
from . import service
from .schemas import (
    WorkspaceInput,
    WorkspaceListResponse,
    WorkspacePage,
    WorkspaceResponse,
)

router = APIRouter(prefix="/api/v1/workspaces", tags=["workspaces"])
WorkspaceMutationSession = Annotated[CurrentSession, Depends(require_csrf)]


@router.get(
    "", operation_id="workspaceList", responses=error_responses(401, 422, 429, 503)
)
def list_workspaces(
    request: Request,
    session: AuthenticatedSession,
    offset: Annotated[int, Query(ge=0, le=9223372036854775807)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
) -> WorkspaceListResponse:
    data, total = service.list_workspaces(
        request.app.state.engine, session.user.id, offset=offset, limit=limit
    )
    return WorkspaceListResponse(
        data=data,
        page=WorkspacePage(limit=limit, offset=offset, total=total),
        request_id=request.state.request_id,
    )


@router.post(
    "",
    status_code=201,
    operation_id="workspaceCreate",
    responses=error_responses(401, 403, 422, 429, 503),
)
def create_workspace(
    request: Request,
    body: WorkspaceInput,
    session: WorkspaceMutationSession,
) -> WorkspaceResponse:
    workspace = service.create_workspace(
        request.app.state.engine, session.user.id, body.name
    )
    return WorkspaceResponse(data=workspace, request_id=request.state.request_id)


@router.patch(
    "/{workspace_id}",
    operation_id="workspaceRename",
    responses=error_responses(401, 403, 404, 422, 429, 503),
)
def rename_workspace(
    request: Request,
    workspace_id: UUID,
    body: WorkspaceInput,
    session: WorkspaceMutationSession,
) -> WorkspaceResponse:
    workspace = service.rename_workspace(
        request.app.state.engine, workspace_id, session.user.id, body.name
    )
    return WorkspaceResponse(data=workspace, request_id=request.state.request_id)
