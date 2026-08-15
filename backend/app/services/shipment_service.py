"""The shipment book: listing, filtering and single-shipment detail."""

from __future__ import annotations

from typing import Any

from app.cypher import shipments as q
from app.db.driver import GraphConnection
from app.errors import ResourceNotFound
from app.models.shipments import ShipmentDetail, ShipmentPage, ShipmentSummary


def list_shipments(
    graph: GraphConnection,
    *,
    status: str | None = None,
    priority: str | None = None,
    origin: str | None = None,
    destination: str | None = None,
    at_risk: bool | None = None,
    search: str | None = None,
    skip: int = 0,
    limit: int = 30,
) -> ShipmentPage:
    filters: dict[str, Any] = {
        "status": status,
        "priority": priority,
        "origin": origin.upper() if origin else None,
        "destination": destination.upper() if destination else None,
        "at_risk": at_risk,
        "search": search or None,
    }
    total_rows = graph.read(q.COUNT_SHIPMENTS, filters)
    rows = graph.read(q.LIST_SHIPMENTS, {**filters, "skip": skip, "limit": limit})
    return ShipmentPage(
        total=total_rows[0]["total"] if total_rows else 0,
        skip=skip,
        limit=limit,
        items=[ShipmentSummary(**row) for row in rows],
    )


def get_shipment(graph: GraphConnection, ref: str) -> ShipmentDetail:
    rows = graph.read(q.GET_SHIPMENT, {"ref": ref.upper()})
    if not rows:
        raise ResourceNotFound(f"No shipment with reference '{ref}'.", context={"ref": ref})

    row = dict(rows[0])
    # OPTIONAL MATCH leaves an all-null entry when nothing matched; drop those
    # and put the itinerary back in sailing order.
    row["itinerary"] = sorted(
        (stop for stop in row.get("itinerary") or [] if stop.get("code")),
        key=lambda stop: stop["sequence"],
    )
    row["transits"] = [point for point in row.get("transits") or [] if point.get("code")]
    row["disruptions"] = [item for item in row.get("disruptions") or [] if item.get("id")]
    return ShipmentDetail(**row)
