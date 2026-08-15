"""FastAPI dependency wiring for database access.

Routers depend on `GraphDep` rather than importing the module-level singleton
directly, so tests can override the dependency with a stub connection and
exercise the whole request path without a live instance.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import Depends

from app.db.driver import GraphConnection, graph


def get_graph() -> GraphConnection:
    return graph


GraphDep = Annotated[GraphConnection, Depends(get_graph)]
