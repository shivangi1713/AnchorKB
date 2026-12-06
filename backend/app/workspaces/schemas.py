from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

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
