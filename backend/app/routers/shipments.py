"""Shipment endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Query

from app.db.session import GraphDep
from app.models.shipments import ShipmentDetail, ShipmentPage
from app.services import shipment_service

router = APIRouter(prefix="/shipments", tags=["shipments"])


@router.get("", response_model=ShipmentPage)
def list_all(
    graph: GraphDep,
    status: str | None = Query(default=None, description="PLANNED, IN_TRANSIT, AT_RISK, DELIVERED"),
    priority: str | None = Query(default=None, description="STANDARD, EXPRESS or CRITICAL"),
    origin: str | None = Query(default=None),
    destination: str | None = Query(default=None),
    at_risk: bool | None = Query(default=None),
    search: str | None = Query(default=None, description="Match on ref, customer or commodity"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=30, ge=1, le=100),
) -> ShipmentPage:
    return shipment_service.list_shipments(
        graph,
        status=status,
        priority=priority,
        origin=origin,
        destination=destination,
        at_risk=at_risk,
        search=search,
        skip=skip,
        limit=limit,
    )


@router.get("/{ref}", response_model=ShipmentDetail)
def get(graph: GraphDep, ref: str) -> ShipmentDetail:
    """One shipment with its itinerary, transits and live disruption exposure."""
    return shipment_service.get_shipment(graph, ref)
