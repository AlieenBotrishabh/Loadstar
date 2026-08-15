"""Route planning endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Body, Query

from app.db.session import GraphDep
from app.models.routing import (
    ChokepointResponse,
    ReachableHub,
    RouteComparison,
    RouteRequest,
    RouteSearchResponse,
)
from app.services import route_service

router = APIRouter(prefix="/routes", tags=["routes"])


@router.post("/search", response_model=RouteSearchResponse)
def search(graph: GraphDep, request: RouteRequest) -> RouteSearchResponse:
    """Rank every way to move a container from one hub to another.

    POST rather than GET because the request is a structured object with lists
    in it (modes, hubs to avoid), and cramming that into a query string would
    make both sides worse.
    """
    return route_service.search_routes(graph, request)


@router.post("/compare", response_model=RouteComparison)
def compare(
    graph: GraphDep,
    request: RouteRequest,
    disruption_ids: list[str] = Body(
        ...,
        embed=True,
        description="Disruptions to simulate; their affected hubs become blocked",
        examples=[["DSR-SUEZ-BLOCK"]],
    ),
) -> RouteComparison:
    """Price a disruption: the best route with the network healthy, versus broken."""
    return route_service.compare_with_disruption(graph, request, disruption_ids)


@router.get("/chokepoints", response_model=ChokepointResponse)
def chokepoints(
    graph: GraphDep,
    origin: str = Query(..., description="Origin hub code"),
    destination: str = Query(..., description="Destination hub code"),
    max_hops: int = Query(default=4, ge=2, le=4),
) -> ChokepointResponse:
    """Hubs that appear on *every* route between a pair — the true single points of failure."""
    return route_service.find_chokepoints(
        graph, origin, destination, max_hops=max_hops
    )


@router.get("/reachable/{code}", response_model=list[ReachableHub])
def reachable(
    graph: GraphDep,
    code: str,
    max_hops: int = Query(default=2, ge=1, le=3),
    limit: int = Query(default=120, ge=1, le=400),
) -> list[ReachableHub]:
    """Everywhere reachable from a hub within N legs, with the fewest legs needed."""
    return route_service.reachable_from(graph, code, max_hops=max_hops, limit=limit)
