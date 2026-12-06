import asyncio
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import Engine
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException

from .auth.router import Auth
from .auth.router import router as auth_router
from .config import Settings
from .database import create_runtime_engine, database_ready
from .errors import error_response, http_error, validation_error
from .workspaces.router import router as workspace_router

logger = logging.getLogger("uvicorn.error")
health = APIRouter(prefix="/api/v1/health", tags=["health"])


async def prune_sessions_daily(auth: Auth, engine: Engine) -> None:
    while True:
        await asyncio.sleep(24 * 60 * 60)
        try:
            await run_in_threadpool(auth.prune_expired, engine, datetime.now(UTC))
        except SQLAlchemyError:
            logger.warning("event=session_prune_failed")


class LiveStatus(BaseModel):
    status: Literal["ok"]


class UnavailableStatus(BaseModel):
    status: Literal["unavailable"]


@health.get("/live", operation_id="healthLive", summary="Check API liveness")
def liveness() -> LiveStatus:
    return LiveStatus(status="ok")


@health.get(
    "/ready",
    operation_id="healthReady",
    summary="Check API readiness",
    response_model=LiveStatus,
    responses={
        503: {"model": UnavailableStatus, "description": "Dependency unavailable"}
    },
)
def readiness(request: Request) -> LiveStatus | JSONResponse:
    try:
        if database_ready(request.app.state.engine):
            return LiveStatus(status="ok")
        logger.warning(
            "event=readiness_missing_vector request_id=%s", request.state.request_id
        )
    except SQLAlchemyError:
        logger.warning(
            "event=readiness_database_unavailable request_id=%s",
            request.state.request_id,
        )
    return JSONResponse(
        UnavailableStatus(status="unavailable").model_dump(), status_code=503
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_runtime_engine(settings)
        app.state.engine = engine
        pruner = None
        try:
            auth = Auth(settings) if settings.csrf_secret is not None else None
            app.state.auth = auth
            if auth is not None:
                pruner = asyncio.create_task(prune_sessions_daily(auth, engine))
            yield
        finally:
            if pruner is not None:
                pruner.cancel()
                with suppress(asyncio.CancelledError):
                    await pruner
            engine.dispose()

    development = settings.api_environment == "development"
    app = FastAPI(
        title="AnchorKB API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if development else None,
        redoc_url=None,
        openapi_url="/openapi.json" if development else None,
    )
    app.add_exception_handler(HTTPException, http_error)
    app.add_exception_handler(RequestValidationError, validation_error)

    @app.middleware("http")
    async def request_context(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request.state.request_id = str(uuid4())
        try:
            response = await call_next(request)
        except OperationalError:
            logger.warning(
                "event=database_unavailable request_id=%s", request.state.request_id
            )
            response = error_response(
                request, 503, "SERVICE_UNAVAILABLE", "Service Unavailable"
            )
        except Exception:
            logger.error("event=request_failed request_id=%s", request.state.request_id)
            response = error_response(
                request, 500, "INTERNAL_SERVER_ERROR", "An internal error occurred."
            )
        response.headers["X-Request-ID"] = request.state.request_id
        path = request.url.path
        if path == "/api/v1/workspaces" or path.startswith(
            ("/api/v1/health/", "/api/v1/auth/", "/api/v1/workspaces/")
        ):
            response.headers["Cache-Control"] = "no-store"
        return response

    if development:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173"],
            allow_methods=["GET"],
            expose_headers=["X-Request-ID"],
        )

    app.include_router(health)
    app.include_router(auth_router)
    app.include_router(workspace_router)
    return app
