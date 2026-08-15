"""Endpoints describing the network itself."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.db.session import GraphDep
from app.models.network import (
    Corridor,
    HubDetail,
    HubSummary,
    NetworkLeg,
    NetworkStats,
    Region,
)
from app.services import network_service

router = APIRouter(prefix="/network", tags=["network"])


@router.get("/stats", response_model=NetworkStats)
def stats(graph: GraphDep) -> NetworkStats:
    """Headline counters for the landing page."""
    return network_service.get_stats(graph)


@router.get("/hubs", response_model=list[HubSummary])
def hubs(
    graph: GraphDep,
    region: str | None = Query(default=None, description="Filter by region code, e.g. EUR"),
    type: str | None = Query(default=None, description="SEAPORT, AIRPORT, RAIL, INLAND or CANAL"),
    search: str | None = Query(default=None, description="Match on name, city or code"),
) -> list[HubSummary]:
    return network_service.list_hubs(graph, region=region, hub_type=type, search=search)


@router.get("/hubs/{code}", response_model=HubDetail)
def hub(graph: GraphDep, code: str) -> HubDetail:
    """One hub with its services, carriers, disruptions and live cargo."""
    return network_service.get_hub(graph, code)


@router.get("/legs", response_model=list[NetworkLeg])
def legs(
    graph: GraphDep,
    mode: str | None = Query(default=None),
    corridor: str | None = Query(default=None),
    limit: int = Query(default=600, ge=1, le=2000),
) -> list[NetworkLeg]:
    """The edge list the globe draws. Capped so a bad request cannot page in the world."""
    return network_service.list_legs(graph, mode=mode, corridor=corridor, limit=limit)


@router.get("/regions", response_model=list[Region])
def regions(graph: GraphDep) -> list[Region]:
    return network_service.list_regions(graph)


@router.get("/corridors", response_model=list[Corridor])
def corridors(graph: GraphDep) -> list[Corridor]:
    return network_service.list_corridors(graph)
