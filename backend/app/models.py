"""Relational mappings for the schema in blueprint §8."""

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    Computed,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    MetaData,
    Numeric,
    SmallInteger,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import CHAR, JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "pk": "pk_%(table_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s_%(referred_table_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
        }
    )


def primary_id(*, generated: bool = True) -> Column:
    return Column(
        Uuid,
        primary_key=True,
        server_default=text("gen_random_uuid()") if generated else None,
    )


def timestamp(*, default_now: bool = True) -> Column:
    return Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now() if default_now else None,
    )


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint("email = lower(email)", name="email_lower"),)

    id = primary_id()
    email = Column(Text, nullable=False, unique=True)
    password_hash = Column(Text, nullable=False)
    created_at = timestamp()


class Session(Base):
    __tablename__ = "sessions"
    __table_args__ = (Index("sessions_exp", "expires_at"),)

    token_hash = Column(Text, primary_key=True)
    user_id = Column(Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    csrf_hash = Column(Text, nullable=False)
    expires_at = timestamp(default_now=False)
    created_at = timestamp()


class Workspace(Base):
    __tablename__ = "workspaces"
    __table_args__ = (
        CheckConstraint(
            "char_length(btrim(name)) BETWEEN 2 AND 100", name="name_length"
        ),
    )

    id = primary_id()
    name = Column(Text, nullable=False)
    created_at = timestamp()


class Membership(Base):
    __tablename__ = "memberships"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'manager', 'member')", name="role"),
        Index("memberships_user", "user_id"),
    )

    workspace_id = Column(Uuid, ForeignKey("workspaces.id"), primary_key=True)
    user_id = Column(Uuid, ForeignKey("users.id"), primary_key=True)
    role = Column(Text, nullable=False)
    created_at = timestamp()


class KnowledgeBase(Base):
    __tablename__ = "knowledge_bases"

    id = primary_id()
    workspace_id = Column(Uuid, ForeignKey("workspaces.id"), nullable=False)
    name = Column(Text, nullable=False)
    created_at = timestamp()

    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        CheckConstraint(
            "char_length(btrim(name)) BETWEEN 2 AND 100", name="name_length"
        ),
        Index("kb_name", workspace_id, func.lower(name), unique=True),
    )


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        UniqueConstraint("workspace_id", "kb_id", "sha256"),
        ForeignKeyConstraint(
            ["workspace_id", "kb_id"],
            ["knowledge_bases.workspace_id", "knowledge_bases.id"],
        ),
        CheckConstraint("size_bytes BETWEEN 1 AND 20971520", name="size"),
        CheckConstraint(
            "state IN ('queued', 'processing', 'ready', 'failed', 'deleting')",
            name="state",
        ),
        Index("docs_scope", "workspace_id", "kb_id", "state"),
    )

    id = primary_id()
    workspace_id = Column(Uuid, nullable=False)
    kb_id = Column(Uuid, nullable=False)
    title = Column(Text, nullable=False)
    category = Column(Text, server_default=text("''"), nullable=False)
    filename = Column(Text, nullable=False)
    storage_key = Column(Text, unique=True, nullable=False)
    sha256 = Column(CHAR(64), nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    state = Column(Text, nullable=False)
    embedding_revision = Column(Text, nullable=False)
    error_code = Column(Text)
    created_at = timestamp()
    updated_at = timestamp()
    uploaded_by = Column(Uuid, ForeignKey("users.id"), nullable=False)


class Chunk(Base):
    __tablename__ = "chunks"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        UniqueConstraint("document_id", "ordinal"),
        ForeignKeyConstraint(
            ["workspace_id", "document_id"],
            ["documents.workspace_id", "documents.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("ordinal >= 0", name="ordinal"),
        CheckConstraint("page > 0", name="page"),
        CheckConstraint("page IS NOT NULL OR section IS NOT NULL", name="locator"),
        CheckConstraint(
            "start_offset >= 0 AND end_offset > start_offset", name="offsets"
        ),
        CheckConstraint("token_count BETWEEN 1 AND 200", name="token_count"),
        Index("chunks_scope", "workspace_id", "document_id"),
        Index("chunks_fts", "fts", postgresql_using="gin"),
    )

    id = primary_id(generated=False)
    workspace_id = Column(Uuid, nullable=False)
    document_id = Column(Uuid, nullable=False)
    ordinal = Column(Integer, nullable=False)
    text = Column(Text, nullable=False)
    page = Column(Integer)
    section = Column(Text)
    start_offset = Column(Integer, nullable=False)
    end_offset = Column(Integer, nullable=False)
    token_count = Column(Integer, nullable=False)
    text_hash = Column(CHAR(64), nullable=False)
    embedding = Column(Vector(384), nullable=False)
    fts = Column(
        TSVECTOR, Computed("to_tsvector('english'::regconfig, text)", persisted=True)
    )


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        ForeignKeyConstraint(
            ["workspace_id", "document_id"],
            ["documents.workspace_id", "documents.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("kind IN ('ingest', 'delete')", name="kind"),
        CheckConstraint(
            "state IN ('queued', 'running', 'succeeded', 'failed', 'canceled')",
            name="state",
        ),
        CheckConstraint("attempts >= 0", name="attempts"),
        CheckConstraint(
            "(state = 'running' AND lease_token IS NOT NULL AND lease_until IS NOT NULL) "
            "OR (state <> 'running' AND lease_token IS NULL AND lease_until IS NULL)",
            name="lease",
        ),
        Index("jobs_poll", "state", "run_after", "id"),
        Index(
            "jobs_active",
            "document_id",
            unique=True,
            postgresql_where=text("state IN ('queued', 'running')"),
        ),
    )

    id = primary_id()
    workspace_id = Column(Uuid, nullable=False)
    document_id = Column(Uuid, nullable=False)
    kind = Column(Text, nullable=False)
    state = Column(Text, nullable=False)
    attempts = Column(Integer, nullable=False, server_default=text("0"))
    run_after = timestamp()
    lease_token = Column(Uuid)
    lease_until = Column(DateTime(timezone=True))
    error_code = Column(Text)
    created_at = timestamp()
    updated_at = timestamp()


class Conversation(Base):
    __tablename__ = "conversations"

    id = primary_id()
    workspace_id = Column(Uuid, ForeignKey("workspaces.id"), nullable=False)
    owner_id = Column(Uuid, ForeignKey("users.id"), nullable=False)
    title = Column(Text, nullable=False)
    initial_request_id = Column(Uuid, nullable=False)
    created_at = timestamp()
    updated_at = timestamp()

    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        UniqueConstraint("workspace_id", "owner_id", "initial_request_id"),
        Index("conversations_owner", workspace_id, owner_id, updated_at.desc()),
    )


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        UniqueConstraint("conversation_id", "client_request_id", "role"),
        ForeignKeyConstraint(
            ["workspace_id", "conversation_id"],
            ["conversations.workspace_id", "conversations.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("role IN ('user', 'assistant')", name="role"),
        Index("messages_order", "conversation_id", "created_at", "id"),
    )

    id = primary_id()
    workspace_id = Column(Uuid, nullable=False)
    conversation_id = Column(Uuid, nullable=False)
    role = Column(Text, nullable=False)
    body = Column(JSONB, nullable=False)
    client_request_id = Column(Uuid, nullable=False)
    created_at = timestamp()


class Citation(Base):
    __tablename__ = "citations"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        UniqueConstraint("message_id", "handle"),
        ForeignKeyConstraint(
            ["workspace_id", "message_id"],
            ["messages.workspace_id", "messages.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["workspace_id", "chunk_id"], ["chunks.workspace_id", "chunks.id"]
        ),
        Index("citations_chunk", "workspace_id", "chunk_id"),
    )

    id = primary_id()
    workspace_id = Column(Uuid, nullable=False)
    message_id = Column(Uuid, nullable=False)
    chunk_id = Column(Uuid, nullable=False)
    handle = Column(Text, nullable=False)


class Feedback(Base):
    __tablename__ = "feedback"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        UniqueConstraint("message_id", "user_id"),
        ForeignKeyConstraint(
            ["workspace_id", "message_id"],
            ["messages.workspace_id", "messages.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("rating IN (-1, 1)", name="rating"),
        CheckConstraint("char_length(comment) <= 500", name="comment_length"),
    )

    id = primary_id()
    workspace_id = Column(Uuid, nullable=False)
    message_id = Column(Uuid, nullable=False)
    user_id = Column(Uuid, ForeignKey("users.id"), nullable=False)
    rating = Column(SmallInteger, nullable=False)
    comment = Column(Text)
    created_at = timestamp()


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = primary_id()
    workspace_id = Column(Uuid, ForeignKey("workspaces.id"), nullable=False)
    actor_id = Column(Uuid, ForeignKey("users.id"))
    action = Column(Text, nullable=False)
    resource_id = Column(Uuid)
    outcome = Column(Text, nullable=False)
    created_at = timestamp()

    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        Index("audit_scope", workspace_id, created_at.desc()),
    )


class UsageRecord(Base):
    __tablename__ = "usage_records"
    __table_args__ = (
        UniqueConstraint("workspace_id", "id"),
        CheckConstraint("input_tokens >= 0", name="input_tokens"),
        CheckConstraint("output_tokens >= 0", name="output_tokens"),
        CheckConstraint("cost_usd >= 0", name="cost"),
        Index("usage_scope", "workspace_id", "created_at"),
    )

    id = primary_id()
    workspace_id = Column(Uuid, ForeignKey("workspaces.id"), nullable=False)
    actor_id = Column(Uuid, ForeignKey("users.id"), nullable=False)
    model = Column(Text, nullable=False)
    input_tokens = Column(Integer, nullable=False)
    output_tokens = Column(Integer, nullable=False)
    cost_usd = Column(Numeric(12, 6), nullable=False)
    outcome = Column(Text, nullable=False)
    created_at = timestamp()
