"""Application entry point.

    uvicorn app.main:app --reload --app-dir backend
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.config import get_settings
from app.db.driver import graph
from app.errors import register_exception_handlers
from app.routers import disruptions, health, insights, meta, network, routes, shipments

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
)
logger = logging.getLogger("loadstar")

DESCRIPTION = """
A planner's view of a global freight network, backed by a graph database.

Routes are variable-length traversals, disruptions propagate along relationships,
and chokepoints are an intersection across every viable path. The data lives in
**CognoDB**, reached over Bolt with the official Neo4j driver.
"""


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Open the driver once at startup and close it once at shutdown.

    A failed connection is logged, not raised. The service starts either way:
    /health reports the database as unreachable, data endpoints return a typed
    503, and the connection is retried on a cooldown. A deployment whose
    database is briefly unavailable should come up and recover, not crash-loop.
    """
    settings = get_settings()
    logger.info("Starting Loadstar %s (%s)", __version__, settings.environment)

    if not settings.is_configured:
        logger.warning(
            "CognoDB is not configured. Copy backend/.env.example to backend/.env "
            "and fill in COGNODB_URI and COGNODB_PASSWORD."
        )
    elif graph.connect():
        logger.info("CognoDB reachable at %s", settings.safe_summary()["uri_host"])
    else:
        logger.warning("CognoDB is not reachable yet; the API will retry on demand.")

    try:
        yield
    finally:
        graph.close()
        logger.info("Shut down cleanly")


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="Loadstar API",
        description=DESCRIPTION,
        version=__version__,
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    for router in (
        health.router,
        network.router,
        routes.router,
        disruptions.router,
        shipments.router,
        insights.router,
        meta.router,
    ):
        app.include_router(router, prefix="/api")

    @app.get("/", include_in_schema=False)
    def root() -> dict[str, str]:
        return {
            "service": "Loadstar API",
            "version": __version__,
            "docs": "/docs",
            "health": "/api/health",
        }

    return app


app = create_app()
