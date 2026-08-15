"""The generated dataset: determinism, referential integrity and plausibility."""

from __future__ import annotations

import math

import pytest

from scripts.dataset import (
    MODE_PROFILE,
    build_dataset,
    haversine_km,
    load_reference,
)


@pytest.fixture(scope="module")
def data():
    return build_dataset()


def test_generation_is_deterministic():
    """Same seed, same graph — otherwise re-seeding silently rewrites history."""
    first, second = build_dataset(), build_dataset()
    assert [leg["cost_usd_per_teu"] for leg in first["legs"]] == [
        leg["cost_usd_per_teu"] for leg in second["legs"]
    ]
    assert [s["ref"] for s in first["shipments"]] == [s["ref"] for s in second["shipments"]]
    assert first["customers"][7]["name"] == second["customers"][7]["name"]


def test_every_lane_references_a_real_hub(data):
    codes = {hub["code"] for hub in data["hubs"]}
    for lane in load_reference("lanes"):
        assert lane["from"] in codes, lane
        assert lane["to"] in codes, lane
        for waypoint in lane.get("via", []):
            assert waypoint in codes, lane


def test_legs_exist_in_both_directions(data):
    pairs = {(leg["from"], leg["to"], leg["mode"], leg["corridor"]) for leg in data["legs"]}
    for origin, destination, mode, corridor in pairs:
        assert (destination, origin, mode, corridor) in pairs, (
            f"{origin}->{destination} on {corridor} is one-way"
        )


def test_service_codes_are_unique(data):
    """The loader MERGEs legs on the service code, so a collision loses a leg.

    This is load-bearing rather than cosmetic: two services can connect the
    same pair of hubs by different water, and the service code is the only
    thing that keeps them apart in the graph.
    """
    codes = [leg["service"] for leg in data["legs"]]
    assert len(set(codes)) == len(codes), "duplicate service codes would overwrite each other"


def test_suez_and_cape_services_coexist(data):
    """The flagship comparison depends on both existing on the same pair.

    If the Cape service is ever lost, closing the canal would report the lane
    as cut rather than rerouted, and the demo's headline number disappears.
    """
    lane = [leg for leg in data["legs"] if leg["from"] == "INNSA" and leg["to"] == "NLRTM"]
    corridors = {leg["corridor"] for leg in lane}
    assert "India-Europe mainline" in corridors
    assert "Cape routing" in corridors

    suez = next(leg for leg in lane if "EGSUZ" in leg["via"])
    cape = next(leg for leg in lane if "ZACPT" in leg["via"])
    # Going the long way round must actually cost more and take longer.
    assert cape["distance_km"] > suez["distance_km"] * 1.4
    assert cape["transit_hours"] > suez["transit_hours"]
    assert cape["cost_usd_per_teu"] > suez["cost_usd_per_teu"]
    assert "EGSUZ" not in cape["via"], "the Cape service must not transit the canal"


def test_leg_economics_are_plausible(data):
    for leg in data["legs"]:
        profile = MODE_PROFILE[leg["mode"]]
        assert leg["distance_km"] > 0
        assert leg["cost_usd_per_teu"] > 0
        assert leg["transit_hours"] > profile["dwell_hours"] * 0.9
        assert 0.55 <= leg["reliability"] <= 0.985
        assert leg["capacity_teu"] > 0
        # Emissions follow distance exactly; nothing should drift off the model.
        # The stored value is rounded to one decimal, hence the absolute floor.
        expected = leg["distance_km"] * profile["co2_kg_per_km"]
        assert leg["co2_kg_per_teu"] == pytest.approx(expected, rel=0.01, abs=0.06)


def test_air_is_dearer_and_dirtier_than_sea(data):
    """Compared per tonne-kilometre across the whole mode, not per leg.

    A per-leg average would be dominated by short feeders, where the fixed
    handling charge swamps the distance term and makes a 155 km hop look
    astronomically expensive per kilometre.
    """
    by_mode: dict[str, list[dict]] = {}
    for leg in data["legs"]:
        by_mode.setdefault(leg["mode"], []).append(leg)

    def per_km(mode: str, field: str) -> float:
        legs = by_mode[mode]
        return sum(leg[field] for leg in legs) / sum(leg["distance_km"] for leg in legs)

    assert per_km("AIR", "cost_usd_per_teu") > per_km("SEA", "cost_usd_per_teu") * 5
    assert per_km("AIR", "co2_kg_per_teu") > per_km("SEA", "co2_kg_per_teu") * 10


def test_waypoints_make_long_sea_legs_realistic(data):
    """A great-circle line from Shanghai to Rotterdam crosses Siberia.

    Routing the distance through the service's waypoint chain is what stops the
    mainline being priced as if ships sailed over land.
    """
    mainline = next(
        leg for leg in data["legs"] if leg["from"] == "CNSHA" and leg["to"] == "NLRTM"
    )
    hubs = {hub["code"]: hub for hub in data["hubs"]}
    direct = haversine_km(
        hubs["CNSHA"]["lat"], hubs["CNSHA"]["lon"], hubs["NLRTM"]["lat"], hubs["NLRTM"]["lon"]
    )

    assert mainline["via"], "the Asia-Europe mainline must record its waypoints"
    assert mainline["distance_km"] > direct * 1.8
    # The real sea distance via Suez is about 19,500 km.
    assert 16_000 < mainline["distance_km"] < 22_000


def test_shipment_routes_are_contiguous_and_real(data):
    legs = {(leg["from"], leg["to"]) for leg in data["legs"]}
    codes = {hub["code"] for hub in data["hubs"]}

    for shipment in data["shipments"]:
        assert shipment["route"][0] == shipment["origin"]
        assert shipment["route"][-1] == shipment["destination"]
        assert len(shipment["route"]) >= 2
        for stop in shipment["route"]:
            assert stop in codes
        for first, second in zip(shipment["route"], shipment["route"][1:]):
            assert (first, second) in legs, f"{first}->{second} is not a real service"


def test_reefer_cargo_only_calls_at_reefer_capable_hubs(data):
    hubs = {hub["code"]: hub for hub in data["hubs"]}
    commodities = {item["sku"]: item for item in data["commodities"]}

    for shipment in data["shipments"]:
        if not commodities[shipment["commodity"]]["reefer"]:
            continue
        for stop in shipment["route"]:
            hub = hubs[stop]
            # Canals are transits, not calls — they lift nothing.
            assert hub["reefer"] or hub["type"] == "CANAL", (
                f"{shipment['ref']} carries reefer cargo through {stop}"
            )


def test_the_book_is_mostly_still_moving(data):
    """A demo where everything has already been delivered has nothing to show."""
    live = [s for s in data["shipments"] if s["status"] != "DELIVERED"]
    assert len(live) > len(data["shipments"]) * 0.4


def test_disruption_status_matches_its_window(data):
    for disruption in data["disruptions"]:
        assert disruption["status"] in {"ACTIVE", "FORECAST", "RESOLVED"}
        assert disruption["active"] == (disruption["status"] == "ACTIVE")
        assert disruption["starts_on"] <= disruption["ends_on"]
    assert any(item["active"] for item in data["disruptions"]), "the demo needs live disruptions"


def test_at_risk_cargo_exists_and_is_explained(data):
    disrupted = {
        affected["hub"]
        for disruption in data["disruptions"]
        if disruption["active"]
        for affected in disruption["affects"]
        if affected["impact_pct"] >= 50
    }
    at_risk = [s for s in data["shipments"] if s["at_risk"]]
    assert at_risk, "nothing is exposed; the disruption pages would be empty"

    for shipment in at_risk:
        touched = set(shipment["route"]) | set(shipment["transits"])
        assert touched & disrupted, f"{shipment['ref']} is flagged at risk for no reason"


def test_haversine_matches_a_known_distance():
    # Nhava Sheva to Jebel Ali is roughly 1,900 km great-circle.
    assert haversine_km(18.95, 72.95, 25.01, 55.06) == pytest.approx(1900, rel=0.05)
    assert haversine_km(0, 0, 0, 180) == pytest.approx(math.pi * 6371, rel=0.01)


def test_dataset_fits_the_free_tier(data):
    """The c0 instance has 256 MB of RAM; this must stay a small graph."""
    nodes = sum(
        len(data[key])
        for key in ("hubs", "carriers", "commodities", "customers", "shipments", "disruptions", "regions")
    )
    relationships = (
        len(data["legs"])
        + sum(4 + len(s["route"]) + len(s["transits"]) for s in data["shipments"])
        + sum(len(d["affects"]) for d in data["disruptions"])
        + len(data["hubs"])
    )
    assert nodes < 5_000
    assert relationships < 30_000
