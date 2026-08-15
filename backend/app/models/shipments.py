"""Schemas for the shipment book."""

from __future__ import annotations

from pydantic import BaseModel, Field


class ShipmentSummary(BaseModel):
    ref: str
    teu: int
    priority: str
    status: str
    at_risk: bool
    booked_on: str
    deadline_days: int
    hops: int
    planned_transit_hours: float
    planned_cost_usd_per_teu: float
    planned_co2_kg_per_teu: float
    cargo_value_usd: int
    customer_id: str
    customer_name: str
    commodity_sku: str
    commodity_name: str
    commodity_category: str
    origin_code: str
    origin_name: str
    origin_country: str
    destination_code: str
    destination_name: str
    destination_country: str


class ShipmentPage(BaseModel):
    total: int
    skip: int
    limit: int
    items: list[ShipmentSummary] = Field(default_factory=list)


class ItineraryStop(BaseModel):
    sequence: int
    code: str
    name: str
    city: str
    country: str
    region: str
    type: str
    lat: float
    lon: float


class TransitPoint(BaseModel):
    """A chokepoint the service passes through without calling at it."""

    code: str
    name: str
    type: str
    lat: float
    lon: float


class ShipmentDisruption(BaseModel):
    id: str
    name: str
    type: str
    severity: int
    headline: str
    hub_code: str
    hub_name: str
    impact_pct: int


class ShipmentDetail(BaseModel):
    ref: str
    teu: int
    priority: str
    status: str
    at_risk: bool
    booked_on: str
    deadline_days: int
    hops: int
    planned_transit_hours: float
    planned_cost_usd_per_teu: float
    planned_co2_kg_per_teu: float
    cargo_value_usd: int
    customer_id: str
    customer_name: str
    customer_segment: str
    customer_region: str
    commodity_sku: str
    commodity_name: str
    commodity_category: str
    commodity_reefer: bool
    commodity_hazmat: bool
    shelf_life_days: int | None = None
    origin_code: str
    origin_name: str
    destination_code: str
    destination_name: str
    itinerary: list[ItineraryStop] = Field(default_factory=list)
    transits: list[TransitPoint] = Field(default_factory=list)
    disruptions: list[ShipmentDisruption] = Field(default_factory=list)
