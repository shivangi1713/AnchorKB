from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response

from ..auth.router import AuthenticatedSession, CurrentSession, require_csrf
from ..errors import error_responses
from . import knowledge_bases, members, service
from .schemas import (
    KnowledgeBaseListResponse,
    KnowledgeBaseResponse,
    MemberEnrollment,
    MemberListResponse,
    MemberResponse,
    MemberRoleInput,
    WorkspaceInput,
    WorkspaceListResponse,
    WorkspacePage,
    WorkspaceResponse,
)

router = APIRouter(prefix="/api/v1/workspaces", tags=["workspaces"])
WorkspaceMutationSession = Annotated[CurrentSession, Depends(require_csrf)]
PageOffset = Annotated[int, Query(ge=0, le=9223372036854775807)]
PageLimit = Annotated[int, Query(ge=1, le=100)]


@router.get(
    "", operation_id="workspaceList", responses=error_responses(401, 422, 429, 503)
)
def list_workspaces(
    request: Request,
    session: AuthenticatedSession,
    offset: PageOffset = 0,
    limit: PageLimit = 25,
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


@router.get(
    "/{workspace_id}/members",
    operation_id="workspaceMemberList",
    responses=error_responses(401, 403, 404, 422, 429, 503),
)
def list_members(
    request: Request,
    workspace_id: UUID,
    session: AuthenticatedSession,
    offset: PageOffset = 0,
    limit: PageLimit = 25,
) -> MemberListResponse:
    data, total = members.list_members(
        request.app.state.engine,
        workspace_id,
        session.user.id,
        offset=offset,
        limit=limit,
    )
    return MemberListResponse(
        data=data,
        page=WorkspacePage(limit=limit, offset=offset, total=total),
        request_id=request.state.request_id,
    )


@router.post(
    "/{workspace_id}/members",
    status_code=201,
    operation_id="workspaceMemberAdd",
    responses=error_responses(401, 403, 404, 409, 422, 429, 503),
)
def add_member(
    request: Request,
    workspace_id: UUID,
    body: MemberEnrollment,
    session: WorkspaceMutationSession,
) -> MemberResponse:
    data = members.add_member(
        request.app.state.engine, workspace_id, session.user.id, body.email, body.role
    )
    return MemberResponse(data=data, request_id=request.state.request_id)


@router.patch(
    "/{workspace_id}/members/{user_id}",
    operation_id="workspaceMemberUpdateRole",
    responses=error_responses(401, 403, 404, 409, 422, 429, 503),
)
def update_member_role(
    request: Request,
    workspace_id: UUID,
    user_id: UUID,
    body: MemberRoleInput,
    session: WorkspaceMutationSession,
) -> MemberResponse:
    data = members.update_role(
        request.app.state.engine, workspace_id, session.user.id, user_id, body.role
    )
    return MemberResponse(data=data, request_id=request.state.request_id)


@router.delete(
    "/{workspace_id}/members/{user_id}",
    status_code=204,
    operation_id="workspaceMemberRemove",
    responses=error_responses(401, 403, 404, 409, 422, 429, 503),
)
def remove_member(
    request: Request,
    workspace_id: UUID,
    user_id: UUID,
    session: WorkspaceMutationSession,
) -> Response:
    members.remove_member(
        request.app.state.engine, workspace_id, session.user.id, user_id
    )
    return Response(status_code=204)


@router.get(
    "/{workspace_id}/kbs",
    operation_id="knowledgeBaseList",
    responses=error_responses(401, 404, 422, 429, 503),
)
def list_knowledge_bases(
    request: Request,
    workspace_id: UUID,
    session: AuthenticatedSession,
    offset: PageOffset = 0,
    limit: PageLimit = 25,
) -> KnowledgeBaseListResponse:
    data, total = knowledge_bases.list_knowledge_bases(
        request.app.state.engine,
        workspace_id,
        session.user.id,
        offset=offset,
        limit=limit,
    )
    return KnowledgeBaseListResponse(
        data=data,
        page=WorkspacePage(limit=limit, offset=offset, total=total),
        request_id=request.state.request_id,
    )


@router.post(
    "/{workspace_id}/kbs",
    status_code=201,
    operation_id="knowledgeBaseCreate",
    responses=error_responses(401, 403, 404, 409, 422, 429, 503),
)
def create_knowledge_base(
    request: Request,
    workspace_id: UUID,
    body: WorkspaceInput,
    session: WorkspaceMutationSession,
) -> KnowledgeBaseResponse:
    data = knowledge_bases.create_knowledge_base(
        request.app.state.engine, workspace_id, session.user.id, body.name
    )
    return KnowledgeBaseResponse(data=data, request_id=request.state.request_id)


@router.patch(
    "/{workspace_id}/kbs/{kb_id}",
    operation_id="knowledgeBaseRename",
    responses=error_responses(401, 403, 404, 409, 422, 429, 503),
)
def rename_knowledge_base(
    request: Request,
    workspace_id: UUID,
    kb_id: UUID,
    body: WorkspaceInput,
    session: WorkspaceMutationSession,
) -> KnowledgeBaseResponse:
    data = knowledge_bases.rename_knowledge_base(
        request.app.state.engine, workspace_id, session.user.id, kb_id, body.name
    )
    return KnowledgeBaseResponse(data=data, request_id=request.state.request_id)


@router.delete(
    "/{workspace_id}/kbs/{kb_id}",
    status_code=204,
    operation_id="knowledgeBaseDelete",
    responses=error_responses(401, 403, 404, 409, 422, 429, 503),
)
def delete_knowledge_base(
    request: Request,
    workspace_id: UUID,
    kb_id: UUID,
    session: WorkspaceMutationSession,
) -> Response:
    knowledge_bases.delete_knowledge_base(
        request.app.state.engine, workspace_id, session.user.id, kb_id
    )
    return Response(status_code=204)
