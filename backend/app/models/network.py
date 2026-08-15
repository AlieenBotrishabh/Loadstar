"""Schemas describing the network: hubs, legs, carriers, regions."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

HubType = Literal["SEAPORT", "AIRPORT", "RAIL", "INLAND", "CANAL"]
TransportMode = Literal["SEA", "AIR", "RAIL", "INLAND"]

ALL_MODES: list[TransportMode] = ["SEA", "AIR", "RAIL", "INLAND"]


class DisruptionBadge(BaseModel):
    """The compact disruption reference embedded in hub responses."""

    id: str
    name: str
    type: str
    severity: int
    impact_pct: int | None = None


class HubSummary(BaseModel):
    code: str
    name: str
    city: str
    country: str
    region: str
    type: HubType
    lat: float
    lon: float
    reefer: bool
    hazmat_cleared: bool
    capacity_teu_week: int
    outbound_legs: int = 0
    inbound_legs: int = 0
    disruptions: list[DisruptionBadge] = Field(default_factory=list)


class HubService(BaseModel):
    """One leg in or out of a hub, as shown on the hub detail panel."""

    direction: Literal["inbound", "outbound"]
    mode: TransportMode
    carrier: str
    service: str
    corridor: str
    hub_code: str
    hub_name: str
    hub_country: str
    lat: float
    lon: float
    distance_km: float
    transit_hours: float
    cost_usd_per_teu: float
    co2_kg_per_teu: float
    capacity_teu: int
    departures_per_week: float
    reliability: float
    via: list[str] = Field(default_factory=list)


class CarrierBadge(BaseModel):
    code: str
    name: str
    mode: TransportMode
    reliability: float


class HubDisruption(DisruptionBadge):
    status: str
    active: bool
    headline: str
    starts_on: str
    ends_on: str


class HubDetail(BaseModel):
    code: str
    name: str
    city: str
    country: str
    region: str
    type: HubType
    lat: float
    lon: float
    reefer: bool
    hazmat_cleared: bool
    capacity_teu_week: int
    outbound: list[HubService] = Field(default_factory=list)
    inbound: list[HubService] = Field(default_factory=list)
    carriers: list[CarrierBadge] = Field(default_factory=list)
    disruptions: list[HubDisruption] = Field(default_factory=list)
    live_shipments: int = 0
    live_teu: int = 0
    live_cargo_value_usd: int = 0


class NetworkLeg(BaseModel):
    """An edge as the globe needs it — endpoints, coordinates and economics."""

    from_code: str
    from_lat: float
    from_lon: float
    to_code: str
    to_lat: float
    to_lon: float
    mode: TransportMode
    carrier: str
    service: str
    corridor: str
    service_kind: str
    via: list[str] = Field(default_factory=list)
    distance_km: float
    transit_hours: float
    cost_usd_per_teu: float
    co2_kg_per_teu: float
    capacity_teu: int
    reliability: float


class Region(BaseModel):
    code: str
    name: str
    hubs: int


class Corridor(BaseModel):
    corridor: str
    legs: int
    avg_distance_km: float


class NetworkStats(BaseModel):
    """The counters on the landing page."""

    hubs: int
    legs: int
    network_km: float
    carriers: int
    shipments: int
    teu: int
    cargo_value_usd: int
    live_shipments: int
    at_risk: int
    disruptions: int
    active_disruptions: int
