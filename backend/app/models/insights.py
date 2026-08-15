"""Schemas for the network insights page."""

from __future__ import annotations

from pydantic import BaseModel, Field


class FragileHub(BaseModel):
    """A hub carrying more dependency than it has alternatives to absorb."""

    code: str
    name: str
    city: str
    country: str
    region: str
    type: str
    lat: float
    lon: float
    live_shipments: int
    live_teu: int
    cargo_value_usd: int
    onward_legs: int
    onward_hubs: int
    active_disruptions: int
    fragility_score: float


class CoLoadCandidate(BaseModel):
    first_ref: str
    first_teu: int
    first_priority: str
    first_origin: str
    first_value: int
    second_ref: str
    second_teu: int
    second_priority: str
    second_origin: str
    second_value: int
    destination_code: str
    destination_name: str
    combined_teu: int
    shared_hubs: int
    shared_hub_codes: list[str] = Field(default_factory=list)


class CarrierPerformance(BaseModel):
    code: str
    name: str
    mode: str
    hq_country: str
    stated_reliability: float
    founded: int
    hubs_served: int
    legs: int
    avg_leg_reliability: float
    avg_cost_usd_per_teu: float
    network_km: float
    corridors: list[str] = Field(default_factory=list)


class TradeFlow(BaseModel):
    from_code: str
    from_name: str
    to_code: str
    to_name: str
    shipments: int
    teu: int
    cargo_value_usd: int


class ModeSplit(BaseModel):
    mode: str
    legs: int
    avg_cost_usd_per_teu: float
    avg_transit_hours: float
    avg_co2_kg_per_teu: float
    avg_reliability: float
    avg_distance_km: float
