"""Schemas for route search, comparison and chokepoint analysis."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.models.network import ALL_MODES, HubType, TransportMode

# What the shipper is optimising for. The service turns this into the weight
# parameters the ranking expression in SEARCH_ROUTES uses; keeping it an enum
# rather than four free-floating floats means the UI offers a choice a planner
# recognises instead of a set of sliders nobody knows how to set.
RoutePriority = Literal["balanced", "cost", "time", "co2", "reliability"]

PRIORITY_WEIGHTS: dict[RoutePriority, dict[str, float]] = {
    "balanced": {"cost": 1.0, "time": 1.0, "co2": 0.5, "reliability": 1.0},
    "cost": {"cost": 3.0, "time": 0.4, "co2": 0.2, "reliability": 0.4},
    "time": {"cost": 0.3, "time": 3.0, "co2": 0.1, "reliability": 0.8},
    "co2": {"cost": 0.4, "time": 0.4, "co2": 3.0, "reliability": 0.4},
    "reliability": {"cost": 0.5, "time": 0.8, "co2": 0.2, "reliability": 3.0},
}


class RouteRequest(BaseModel):
    origin: str = Field(min_length=3, max_length=8, examples=["INNSA"])
    destination: str = Field(min_length=3, max_length=8, examples=["NLRTM"])
    teu: int = Field(default=1, ge=1, le=500, description="Container volume to move")
    # Capped at 4 because that is the bound compiled into the Cypher pattern.
    max_hops: int = Field(default=3, ge=1, le=4)
    modes: list[TransportMode] = Field(default_factory=lambda: list(ALL_MODES))
    needs_reefer: bool = False
    needs_hazmat: bool = False
    avoid_hubs: list[str] = Field(default_factory=list)
    avoid_disrupted: bool = Field(
        default=True,
        description="Exclude hubs where a live disruption is doing material damage",
    )
    priority: RoutePriority = "balanced"
    limit: int = Field(default=8, ge=1, le=25)

    @field_validator("origin", "destination")
    @classmethod
    def _upper(cls, value: str) -> str:
        return value.strip().upper()

    @field_validator("avoid_hubs")
    @classmethod
    def _upper_list(cls, values: list[str]) -> list[str]:
        return [value.strip().upper() for value in values if value.strip()]

    @field_validator("modes")
    @classmethod
    def _at_least_one_mode(cls, values: list[TransportMode]) -> list[TransportMode]:
        if not values:
            raise ValueError("Select at least one transport mode.")
        return values


class RouteComparisonRequest(RouteRequest):
    """A route request plus the disruptions to simulate against it.

    Kept as one flat body rather than two embedded objects. FastAPI's `embed`
    would have nested this as {"request": {...}, "disruption_ids": [...]}, which
    is a shape nobody guesses correctly from the outside — and did not match
    what the client sent.
    """

    disruption_ids: list[str] = Field(
        min_length=1,
        description="Disruptions to simulate; their affected hubs become blocked",
        examples=[["DSR-SUEZ-BLOCK"]],
    )


class RouteLeg(BaseModel):
    sequence: int
    from_: str = Field(alias="from")
    to: str
    mode: TransportMode
    carrier: str
    service: str
    corridor: str
    via: list[str] = Field(default_factory=list)
    distance_km: float
    transit_hours: float
    cost_usd_per_teu: float
    co2_kg_per_teu: float
    capacity_teu: int
    departures_per_week: float
    reliability: float

    model_config = {"populate_by_name": True}


class RouteHub(BaseModel):
    """A waypoint on a route.

    Deliberately narrower than HubSummary: a route search returns up to eight
    options of up to five hubs each, and repeating every port's capacity,
    equipment and live disruption list forty times would bloat the payload for
    fields the itinerary never shows. Ask /network/hubs/{code} for the rest.
    """

    code: str
    name: str
    city: str
    country: str
    region: str
    type: HubType
    lat: float
    lon: float


class RouteOption(BaseModel):
    hubs: list[RouteHub]
    legs: list[RouteLeg]
    hops: int
    cost_usd_per_teu: float
    transit_hours: float
    transit_days: float
    co2_kg_per_teu: float
    distance_km: float
    reliability: float
    score: float
    total_cost_usd: float = Field(description="Cost for the whole booking, not per TEU")


class RouteSearchResponse(BaseModel):
    origin: str
    destination: str
    teu: int
    priority: str
    max_hops: int
    blocked_hubs: list[str] = Field(default_factory=list)
    options: list[RouteOption] = Field(default_factory=list)
    # Populated when nothing was found, so the empty state can say something
    # more useful than "no results".
    suggestion: str | None = None


class RouteDelta(BaseModel):
    """What a disruption costs, as a difference between two best routes."""

    cost_usd_per_teu: float
    transit_hours: float
    transit_days: float
    co2_kg_per_teu: float
    hops: int
    reliability: float
    total_cost_usd: float


class RouteComparison(BaseModel):
    origin: str
    destination: str
    teu: int
    blocked_hubs: list[str]
    disruption_ids: list[str] = Field(default_factory=list)
    baseline: RouteOption | None = None
    alternative: RouteOption | None = None
    delta: RouteDelta | None = None
    still_routable: bool
    headline: str


class Chokepoint(BaseModel):
    code: str
    name: str
    city: str
    country: str
    type: str
    region: str
    lat: float
    lon: float
    total_routes: int
    routes_using: int


class ChokepointResponse(BaseModel):
    origin: str
    destination: str
    max_hops: int
    total_routes: int
    fewest_hops: int | None = None
    chokepoints: list[Chokepoint] = Field(default_factory=list)


class ReachableHub(BaseModel):
    code: str
    name: str
    city: str
    country: str
    region: str
    type: str
    lat: float
    lon: float
    hops: int
