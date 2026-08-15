"""Reading the network: hubs, legs, regions, corridors and headline counters."""

from __future__ import annotations

from typing import Any

from app.cypher import network as q
from app.db.driver import GraphConnection
from app.errors import ResourceNotFound
from app.models.network import (
    Corridor,
    HubDetail,
    HubSummary,
    NetworkLeg,
    NetworkStats,
    Region,
)


def list_hubs(
    graph: GraphConnection,
    *,
    region: str | None = None,
    hub_type: str | None = None,
    search: str | None = None,
) -> list[HubSummary]:
    rows = graph.read(
        q.LIST_HUBS,
        {"region": region, "type": hub_type, "search": search},
    )
    return [HubSummary(**_clean_disruptions(row)) for row in rows]


def get_hub(graph: GraphConnection, code: str) -> HubDetail:
    rows = graph.read(q.GET_HUB, {"code": code.upper()})
    if not rows:
        raise ResourceNotFound(f"No hub with code '{code.upper()}'.", context={"code": code})
    row = _clean_disruptions(rows[0])
    # OPTIONAL MATCH yields a single all-null entry when nothing matched;
    # strip those so the UI can trust `len(list) == 0` to mean empty.
    for key in ("outbound", "inbound", "carriers"):
        row[key] = [item for item in row.get(key) or [] if item.get("mode") or item.get("code")]
    return HubDetail(**row)


def list_legs(
    graph: GraphConnection,
    *,
    mode: str | None = None,
    corridor: str | None = None,
    limit: int = 600,
) -> list[NetworkLeg]:
    rows = graph.read(q.LIST_LEGS, {"mode": mode, "corridor": corridor, "limit": limit})
    return [NetworkLeg(**row) for row in rows]


def list_regions(graph: GraphConnection) -> list[Region]:
    return [Region(**row) for row in graph.read(q.LIST_REGIONS)]


def list_corridors(graph: GraphConnection) -> list[Corridor]:
    return [Corridor(**row) for row in graph.read(q.LIST_CORRIDORS)]


def get_stats(graph: GraphConnection) -> NetworkStats:
    rows = graph.read(q.NETWORK_STATS)
    if not rows:
        raise ResourceNotFound("The graph is empty. Run backend/scripts/seed.py first.")
    return NetworkStats(**rows[0])


def missing_hub_codes(graph: GraphConnection, codes: list[str]) -> list[str]:
    """Return whichever of `codes` do not exist, preserving the caller's order."""
    wanted = [code.upper() for code in codes]
    rows = graph.read(q.HUBS_EXIST, {"codes": wanted})
    found = set(rows[0]["found"]) if rows else set()
    return [code for code in wanted if code not in found]


def _clean_disruptions(row: dict[str, Any]) -> dict[str, Any]:
    """Drop the null placeholder rows that OPTIONAL MATCH leaves in collect()."""
    row = dict(row)
    row["disruptions"] = [item for item in row.get("disruptions") or [] if item.get("id")]
    return row
