"""Network-wide analytics for the insights page."""

from __future__ import annotations

from app.cypher import analytics as q
from app.db.driver import GraphConnection
from app.models.insights import (
    CarrierPerformance,
    CoLoadCandidate,
    FragileHub,
    ModeSplit,
    TradeFlow,
)


def fragile_hubs(graph: GraphConnection, *, limit: int = 12) -> list[FragileHub]:
    return [FragileHub(**row) for row in graph.read(q.FRAGILE_HUBS, {"limit": limit})]


def coload_candidates(
    graph: GraphConnection,
    *,
    min_shared_hubs: int = 2,
    max_combined_teu: int = 40,
    limit: int = 20,
) -> list[CoLoadCandidate]:
    rows = graph.read(
        q.COLOAD_CANDIDATES,
        {
            "min_shared_hubs": min_shared_hubs,
            "max_combined_teu": max_combined_teu,
            "limit": limit,
        },
    )
    return [CoLoadCandidate(**row) for row in rows]


def carrier_performance(graph: GraphConnection) -> list[CarrierPerformance]:
    return [CarrierPerformance(**row) for row in graph.read(q.CARRIER_PERFORMANCE)]


def trade_flows(graph: GraphConnection, *, limit: int = 14) -> list[TradeFlow]:
    return [TradeFlow(**row) for row in graph.read(q.TRADE_FLOWS, {"limit": limit})]


def mode_split(graph: GraphConnection) -> list[ModeSplit]:
    return [ModeSplit(**row) for row in graph.read(q.MODE_SPLIT)]
