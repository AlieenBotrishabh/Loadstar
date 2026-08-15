"""Disruption endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.db.session import GraphDep
from app.models.disruptions import BlastRadius, Disruption
from app.services import disruption_service

router = APIRouter(prefix="/disruptions", tags=["disruptions"])


@router.get("", response_model=list[Disruption])
def list_all(
    graph: GraphDep,
    status: str | None = Query(default=None, description="ACTIVE, FORECAST or RESOLVED"),
) -> list[Disruption]:
    return disruption_service.list_disruptions(graph, status=status)


@router.get("/{disruption_id}/blast-radius", response_model=BlastRadius)
def blast_radius(
    graph: GraphDep,
    disruption_id: str,
    shipment_limit: int = Query(default=25, ge=1, le=100),
) -> BlastRadius:
    """Everything standing behind one disruption, rolled up four ways."""
    return disruption_service.get_blast_radius(
        graph, disruption_id, shipment_limit=shipment_limit
    )
