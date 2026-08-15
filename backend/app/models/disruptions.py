"""Schemas for disruptions and their downstream effects."""

from __future__ import annotations

from pydantic import BaseModel, Field


class AffectedHub(BaseModel):
    code: str
    name: str
    city: str
    country: str
    region: str
    type: str
    lat: float
    lon: float
    impact_pct: int


class Disruption(BaseModel):
    id: str
    name: str
    type: str
    severity: int
    status: str
    active: bool
    headline: str
    note: str
    starts_on: str
    ends_on: str
    affected_hubs: list[AffectedHub] = Field(default_factory=list)


class ExposedShipment(BaseModel):
    ref: str
    teu: int
    priority: str
    status: str
    cargo_value_usd: int
    deadline_days: int
    planned_transit_hours: float
    booked_on: str
    blocked_at: list[str]
    customer_id: str
    customer_name: str
    customer_segment: str
    commodity_sku: str
    commodity_name: str
    commodity_category: str
    commodity_reefer: bool
    shelf_life_days: int | None = None
    origin_code: str
    origin_name: str
    destination_code: str
    destination_name: str


class RegionExposure(BaseModel):
    code: str
    name: str
    shipments: int
    teu: int
    cargo_value_usd: int


class CommodityExposure(BaseModel):
    sku: str
    name: str
    category: str
    reefer: bool
    shelf_life_days: int | None = None
    shipments: int
    teu: int
    cargo_value_usd: int


class CustomerExposure(BaseModel):
    id: str
    name: str
    segment: str
    region: str
    shipments: int
    teu: int
    cargo_value_usd: int


class BlastRadius(Disruption):
    """A disruption plus everything standing downstream of it."""

    affected_hub_codes: list[str] = Field(default_factory=list)
    exposed_shipments: int = 0
    exposed_teu: int = 0
    exposed_cargo_value_usd: int = 0
    exposed_critical: int = 0
    shipments: list[ExposedShipment] = Field(default_factory=list)
    by_region: list[RegionExposure] = Field(default_factory=list)
    by_commodity: list[CommodityExposure] = Field(default_factory=list)
    by_customer: list[CustomerExposure] = Field(default_factory=list)
