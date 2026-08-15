"""Disruptions and their downstream blast radius."""

from __future__ import annotations

from app.cypher import disruptions as q
from app.db.driver import GraphConnection
from app.errors import ResourceNotFound
from app.models.disruptions import (
    BlastRadius,
    CommodityExposure,
    CustomerExposure,
    Disruption,
    ExposedShipment,
    RegionExposure,
)


def list_disruptions(graph: GraphConnection, *, status: str | None = None) -> list[Disruption]:
    rows = graph.read(q.LIST_DISRUPTIONS, {"status": status})
    return [Disruption(**_clean(row)) for row in rows]


def get_blast_radius(
    graph: GraphConnection,
    disruption_id: str,
    *,
    shipment_limit: int = 25,
    customer_limit: int = 12,
) -> BlastRadius:
    """One disruption, fanned out across everything standing behind it.

    Five queries rather than one giant statement: the rollups by region,
    commodity and customer each aggregate over a different traversal, and
    combining them would mean either a cartesian product or a pile of
    nested collect() calls that nobody could read in six months.
    """
    rows = graph.read(q.BLAST_RADIUS, {"id": disruption_id})
    if not rows:
        raise ResourceNotFound(
            f"No disruption with id '{disruption_id}'.", context={"id": disruption_id}
        )
    payload = _clean(rows[0])

    payload["shipments"] = [
        ExposedShipment(**row)
        for row in graph.read(q.EXPOSED_SHIPMENTS, {"id": disruption_id, "limit": shipment_limit})
    ]
    payload["by_region"] = [
        RegionExposure(**row) for row in graph.read(q.EXPOSURE_BY_REGION, {"id": disruption_id})
    ]
    payload["by_commodity"] = [
        CommodityExposure(**row)
        for row in graph.read(q.EXPOSURE_BY_COMMODITY, {"id": disruption_id})
    ]
    payload["by_customer"] = [
        CustomerExposure(**row)
        for row in graph.read(q.EXPOSURE_BY_CUSTOMER, {"id": disruption_id, "limit": customer_limit})
    ]
    return BlastRadius(**payload)


def _clean(row: dict) -> dict:
    """Strip the null placeholder OPTIONAL MATCH leaves behind in collect()."""
    row = dict(row)
    row["affected_hubs"] = [hub for hub in row.get("affected_hubs") or [] if hub.get("code")]
    return row
