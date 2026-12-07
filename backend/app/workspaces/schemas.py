from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

from ..auth.schemas import AccountEmail

WorkspaceRole = Literal["admin", "manager", "member"]


class WorkspaceInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=2, max_length=100, pattern=r"^[^\x00]+$"
        ),
    ]


class WorkspaceData(BaseModel):
    id: UUID
    name: str
    role: WorkspaceRole
    created_at: datetime


class WorkspaceResponse(BaseModel):
    data: WorkspaceData
    request_id: UUID


class WorkspacePage(BaseModel):
    limit: int
    offset: int
    total: int


class WorkspaceListResponse(BaseModel):
    data: list[WorkspaceData]
    page: WorkspacePage
    request_id: UUID


class MemberRoleInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, hide_input_in_errors=True)

    role: WorkspaceRole


class MemberEnrollment(MemberRoleInput):
    email: AccountEmail


class MemberData(BaseModel):
    user_id: UUID
    email: str
    role: WorkspaceRole
    created_at: datetime


class MemberResponse(BaseModel):
    data: MemberData
    request_id: UUID


class MemberListResponse(BaseModel):
    data: list[MemberData]
    page: WorkspacePage
    request_id: UUID


class KnowledgeBaseData(BaseModel):
    id: UUID
    workspace_id: UUID
    name: str
    created_at: datetime


class KnowledgeBaseResponse(BaseModel):
    data: KnowledgeBaseData
    request_id: UUID


class KnowledgeBaseListResponse(BaseModel):
    data: list[KnowledgeBaseData]
    page: WorkspacePage
    request_id: UUID
