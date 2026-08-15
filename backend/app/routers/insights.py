"""Network analytics endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.db.session import GraphDep
from app.models.insights import (
    CarrierPerformance,
    CoLoadCandidate,
    FragileHub,
    ModeSplit,
    TradeFlow,
)
from app.services import insight_service

router = APIRouter(prefix="/insights", tags=["insights"])


@router.get("/fragile-hubs", response_model=list[FragileHub])
def fragile_hubs(graph: GraphDep, limit: int = Query(default=12, ge=1, le=50)) -> list[FragileHub]:
    """Hubs carrying more dependency than they have alternatives to absorb."""
    return insight_service.fragile_hubs(graph, limit=limit)


@router.get("/coload", response_model=list[CoLoadCandidate])
def coload(
    graph: GraphDep,
    min_shared_hubs: int = Query(default=2, ge=1, le=6),
    max_combined_teu: int = Query(default=40, ge=2, le=200),
    limit: int = Query(default=20, ge=1, le=100),
) -> list[CoLoadCandidate]:
    """Pairs of live bookings that could travel as one."""
    return insight_service.coload_candidates(
        graph,
        min_shared_hubs=min_shared_hubs,
        max_combined_teu=max_combined_teu,
        limit=limit,
    )


@router.get("/carriers", response_model=list[CarrierPerformance])
def carriers(graph: GraphDep) -> list[CarrierPerformance]:
    return insight_service.carrier_performance(graph)


@router.get("/trade-flows", response_model=list[TradeFlow])
def trade_flows(graph: GraphDep, limit: int = Query(default=14, ge=1, le=60)) -> list[TradeFlow]:
    return insight_service.trade_flows(graph, limit=limit)


@router.get("/mode-split", response_model=list[ModeSplit])
def mode_split(graph: GraphDep) -> list[ModeSplit]:
    return insight_service.mode_split(graph)
