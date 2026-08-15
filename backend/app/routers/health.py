"""Liveness and database reachability."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Response

from app import __version__
from app.db.session import GraphDep

router = APIRouter(tags=["health"])


@router.get("/health")
def health(graph: GraphDep, response: Response) -> dict[str, Any]:
    """Report whether the service can currently reach CognoDB.

    Deliberately returns 200 even when the database is down, with the state in
    the body. This endpoint answers "is the service up", and the service *is*
    up — it is the graph that is not. Returning 503 here would make a platform
    health check restart a process that has nothing wrong with it.

    The frontend also uses this to warm a cold-started free-tier dyno, which is
    another reason it must stay cheap and must not fail.
    """
    database = graph.health()
    response.headers["Cache-Control"] = "no-store"
    return {
        "status": "ok",
        "version": __version__,
        "database": database,
    }
