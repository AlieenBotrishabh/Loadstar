"""Builds the seedable dataset from curated reference data.

The reference files under `data/` hold the things that are *facts* — real ports
and airports with real coordinates, the corridors that connect them, carriers,
commodities and a set of disruption scenarios. Everything else (leg economics,
customers, shipments) is derived here.

Leg cost, transit time and emissions are not invented per row: they are computed
from the leg's geography using a documented per-mode model. A sailing from
Nhava Sheva to Rotterdam costs what it costs because of how far it is and how
containers move, which means the numbers stay internally consistent and the
route rankings mean something.

Long-haul services carry an explicit `via` waypoint chain. That chain does two
jobs: it makes the distance honest (a great-circle line from Shanghai to
Rotterdam runs across Siberia, which no ship has ever managed), and it records
which chokepoints the service transits, so closing the Suez Canal correctly
breaks a direct sailing that never calls at an Egyptian port.

Everything here is deterministic: the same seed produces the same graph.
"""

from __future__ import annotations

import hashlib
import json
import math
import random
from datetime import date, timedelta
from heapq import heappop, heappush
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parent / "data"

# The dataset is generated as of this date; disruption windows and shipment
# bookings are positioned around it so the demo always has live activity.
REFERENCE_DATE = date(2026, 8, 15)

RANDOM_SEED = 20260815
SHIPMENT_COUNT = 600
CUSTOMER_COUNT = 150

EARTH_RADIUS_KM = 6371.0088


# --- per-mode economics ---------------------------------------------------
# speed_kmh        average door-to-door speed in motion
# dwell_hours      terminal/handling time charged to each leg
# usd_per_km       variable cost per TEU-kilometre
# handling_usd     fixed cost per TEU for lifting on and off
# co2_kg_per_km    emissions per TEU-kilometre
# capacity_teu     capacity of a single departure
# reliability      baseline on-time probability before carrier adjustment
# departures_week  sailings/flights/services per week
MODE_PROFILE: dict[str, dict[str, float]] = {
    "SEA": {
        "speed_kmh": 33.0,
        "dwell_hours": 36.0,
        "usd_per_km": 0.105,
        "handling_usd": 340.0,
        "co2_kg_per_km": 0.16,
        "capacity_teu": 4200.0,
        "reliability": 0.88,
        "departures_week": 3.0,
    },
    "AIR": {
        "speed_kmh": 780.0,
        "dwell_hours": 14.0,
        "usd_per_km": 2.30,
        "handling_usd": 1750.0,
        "co2_kg_per_km": 5.10,
        "capacity_teu": 55.0,
        "reliability": 0.96,
        "departures_week": 12.0,
    },
    "RAIL": {
        "speed_kmh": 42.0,
        "dwell_hours": 26.0,
        "usd_per_km": 0.36,
        "handling_usd": 480.0,
        "co2_kg_per_km": 0.31,
        "capacity_teu": 96.0,
        "reliability": 0.90,
        "departures_week": 4.0,
    },
    "INLAND": {
        "speed_kmh": 55.0,
        "dwell_hours": 8.0,
        "usd_per_km": 1.05,
        "handling_usd": 165.0,
        "co2_kg_per_km": 0.72,
        "capacity_teu": 180.0,
        "reliability": 0.96,
        "departures_week": 20.0,
    },
}

COMPANY_PREFIXES = [
    "Northwind", "Kestrel", "Aurora", "Ironbark", "Bluewater", "Vantage",
    "Meridian", "Solstice", "Harborview", "Copperleaf", "Stonebridge",
    "Fairwind", "Lantern", "Redcliff", "Silverpine", "Hanwei", "Sunbelt",
    "Aster", "Baltic", "Cascade", "Driftwood", "Everline", "Foxglove",
    "Granite", "Highfield", "Juniper", "Kalpana", "Larkspur", "Monsoon",
    "Nightjar", "Orchard", "Peregrine", "Quarry", "Rosewood", "Saffron",
    "Tidewater", "Umbra", "Verdant", "Westgate", "Yarrow",
]
COMPANY_SUFFIXES = [
    "Industries", "Trading Co", "Logistics", "Retail Group", "Foods",
    "Pharma", "Motors", "Electronics", "Textiles", "Chemicals",
    "Distribution", "Holdings", "Manufacturing", "Imports", "Supply",
]
CUSTOMER_SEGMENTS = ["Enterprise", "Mid-market", "SME", "Public sector"]

SHIPMENT_PRIORITIES = ["STANDARD", "STANDARD", "STANDARD", "EXPRESS", "EXPRESS", "CRITICAL"]


def load_reference(name: str) -> Any:
    """Read one of the curated JSON files under scripts/data/."""
    with (DATA_DIR / f"{name}.json").open(encoding="utf-8") as handle:
        return json.load(handle)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points, in kilometres."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = phi2 - phi1
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def waypoint_distance_km(hubs: dict[str, dict], chain: list[str]) -> float:
    """Distance along a chain of hub codes, summed segment by segment."""
    total = 0.0
    for first, second in zip(chain, chain[1:]):
        a, b = hubs[first], hubs[second]
        total += haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
    return total


def _slug(value: str) -> str:
    """A short, stable tag for a corridor name, used in service codes."""
    return "".join(word[0] for word in value.replace("-", " ").split()).upper()[:4]


def _stable_rng(*parts: str) -> random.Random:
    """A generator seeded by content, so output never depends on iteration order.

    Uses a content hash rather than the builtin `hash()`, which is salted per
    process and would make the "same seed, same graph" promise a lie.
    """
    digest = hashlib.sha256("|".join(("loadstar", *parts)).encode("utf-8")).digest()
    return random.Random(int.from_bytes(digest[:8], "big"))


def build_legs(
    hubs: dict[str, dict],
    lanes: list[dict],
    carriers: list[dict],
) -> list[dict]:
    """Expand each curated lane into a directed leg in both directions."""
    by_mode: dict[str, list[dict]] = {}
    for carrier in carriers:
        by_mode.setdefault(carrier["mode"], []).append(carrier)
    for mode_carriers in by_mode.values():
        mode_carriers.sort(key=lambda c: c["code"])

    legs: list[dict] = []
    seen: set[tuple[str, str, str, str]] = set()

    for lane in lanes:
        mode = lane["mode"]
        profile = MODE_PROFILE[mode]
        via = lane.get("via", [])
        service_kind = lane.get("service", "feeder")
        corridor = lane.get("corridor", "Other")

        for origin, destination, waypoints in (
            (lane["from"], lane["to"], via),
            (lane["to"], lane["from"], list(reversed(via))),
        ):
            # The corridor is part of the identity, so two services between the
            # same pair coexist when they take genuinely different water. A
            # carrier really does sell both a Suez-routed and a Cape-routed
            # Nhava Sheva to Rotterdam sailing; they differ in distance, price,
            # transit time and — the whole point — in which chokepoints they
            # transit, so closing the canal kills one and leaves the other.
            key = (origin, destination, mode, corridor)
            if key in seen:
                continue
            if origin not in hubs or destination not in hubs:
                raise KeyError(f"Lane references an unknown hub: {origin} -> {destination}")
            seen.add(key)

            chain = [origin, *waypoints, destination]
            distance = waypoint_distance_km(hubs, chain)

            rng = _stable_rng(origin, destination, mode, corridor)
            mode_carriers = by_mode.get(mode) or by_mode["SEA"]
            carrier = mode_carriers[rng.randrange(len(mode_carriers))]

            # Jitter keeps identical-distance lanes from looking synthetic,
            # while staying tight enough that distance still dominates.
            cost_jitter = rng.uniform(0.88, 1.14)
            time_jitter = rng.uniform(0.94, 1.10)

            transit_hours = (distance / profile["speed_kmh"] + profile["dwell_hours"]) * time_jitter
            cost = (distance * profile["usd_per_km"] + profile["handling_usd"]) * cost_jitter
            co2 = distance * profile["co2_kg_per_km"]

            # Longer legs accumulate more chances to fall out of schedule.
            distance_penalty = min(0.12, distance / 180_000)
            reliability = profile["reliability"] * carrier["reliability"] / 0.9 - distance_penalty
            reliability = round(min(0.985, max(0.55, reliability)), 3)

            departures = profile["departures_week"] * rng.uniform(0.6, 1.8)
            if service_kind == "mainline":
                departures = max(departures, 2.0)

            legs.append(
                {
                    "from": origin,
                    "to": destination,
                    "mode": mode,
                    "carrier": carrier["code"],
                    # Unique per leg, and the key the loader MERGEs on — which is
                    # what lets parallel services share a hub pair.
                    "service": f"{carrier['code']}-{origin}-{destination}-{_slug(corridor)}",
                    "service_kind": service_kind,
                    "corridor": corridor,
                    "via": waypoints,
                    "distance_km": round(distance, 1),
                    "transit_hours": round(transit_hours, 1),
                    "cost_usd_per_teu": round(cost, 2),
                    "co2_kg_per_teu": round(co2, 1),
                    "capacity_teu": int(profile["capacity_teu"] * rng.uniform(0.6, 1.35)),
                    "departures_per_week": round(departures, 1),
                    "reliability": reliability,
                }
            )

    return legs


def build_customers(rng: random.Random, hubs: dict[str, dict]) -> list[dict]:
    """Synthesise the shippers who book cargo."""
    regions = sorted({hub["region"] for hub in hubs.values()})
    customers: list[dict] = []
    used: set[str] = set()

    while len(customers) < CUSTOMER_COUNT:
        name = f"{rng.choice(COMPANY_PREFIXES)} {rng.choice(COMPANY_SUFFIXES)}"
        if name in used:
            continue
        used.add(name)
        customers.append(
            {
                "id": f"CUS-{len(customers) + 1:04d}",
                "name": name,
                "region": rng.choice(regions),
                "segment": rng.choice(CUSTOMER_SEGMENTS),
                "annual_teu": rng.choice([220, 480, 950, 1800, 3400, 7200, 15000]),
            }
        )
    return customers


class Network:
    """An adjacency view of the legs, used to plan each shipment's route.

    This mirrors in Python what the application later asks CognoDB to do in
    Cypher — which is the point: routing over a network is a graph traversal
    wherever you run it, and the database is the right place to keep it.
    """

    def __init__(self, legs: list[dict], hubs: dict[str, dict]) -> None:
        self.hubs = hubs
        self.adjacency: dict[str, list[dict]] = {}
        for leg in legs:
            self.adjacency.setdefault(leg["from"], []).append(leg)

    def cheapest_route(
        self,
        origin: str,
        destination: str,
        *,
        weight: str = "cost_usd_per_teu",
        allowed_modes: set[str] | None = None,
        require_reefer: bool = False,
        require_hazmat: bool = False,
        max_hops: int = 6,
    ) -> list[dict] | None:
        """Dijkstra over the leg network. Returns the winning legs, or None."""
        if origin == destination:
            return None

        queue: list[tuple[float, int, str, list[dict]]] = [(0.0, 0, origin, [])]
        best: dict[str, float] = {origin: 0.0}

        while queue:
            score, hops, node, path = heappop(queue)
            if node == destination:
                return path
            if hops >= max_hops:
                continue

            for leg in self.adjacency.get(node, []):
                if allowed_modes is not None and leg["mode"] not in allowed_modes:
                    continue
                nxt = leg["to"]
                # Capability is only required where the box is actually handled.
                # A canal transit lifts nothing, and `via` waypoints are sailed
                # past rather than called at, so neither needs reefer plugs or
                # hazmat clearance. This mirrors the predicate in the Cypher
                # route search, so planned routes agree with what the app finds.
                handled = self.hubs[nxt]
                if handled["type"] == "CANAL":
                    pass
                elif require_reefer and not handled["reefer"]:
                    continue
                elif require_hazmat and not handled["hazmat_cleared"]:
                    continue

                candidate = score + leg[weight]
                if candidate < best.get(nxt, math.inf):
                    best[nxt] = candidate
                    heappush(queue, (candidate, hops + 1, nxt, [*path, leg]))

        return None


def build_shipments(
    rng: random.Random,
    hubs: dict[str, dict],
    network: Network,
    commodities: list[dict],
    customers: list[dict],
    disrupted_hubs: set[str],
) -> list[dict]:
    """Book shipments across the network and plan each one's route."""
    # Weight endpoint selection by throughput so trade flows look plausible.
    bookable = [h for h in hubs.values() if h["type"] in {"SEAPORT", "AIRPORT"}]
    weights = [h["capacity_teu_week"] for h in bookable]

    shipments: list[dict] = []
    attempts = 0

    while len(shipments) < SHIPMENT_COUNT and attempts < SHIPMENT_COUNT * 40:
        attempts += 1
        origin = rng.choices(bookable, weights=weights, k=1)[0]
        destination = rng.choices(bookable, weights=weights, k=1)[0]
        if origin["code"] == destination["code"] or origin["region"] == destination["region"]:
            continue

        commodity = rng.choice(commodities)
        priority = rng.choice(SHIPMENT_PRIORITIES)

        # The route search checks capability at every hub it *moves to*, which
        # never includes the origin. Reject an impossible booking here instead:
        # nobody plugs a reefer box in at a terminal with no reefer plugs.
        if commodity["reefer"] and not origin["reefer"]:
            continue
        if commodity["hazmat"] and not origin["hazmat_cleared"]:
            continue

        # Only time-critical cargo justifies air freight's cost and emissions.
        allowed_modes = {"SEA", "RAIL", "INLAND"}
        if priority == "CRITICAL":
            allowed_modes.add("AIR")

        weight_field = "cost_usd_per_teu" if priority == "STANDARD" else "transit_hours"
        legs = network.cheapest_route(
            origin["code"],
            destination["code"],
            weight=weight_field,
            allowed_modes=allowed_modes,
            require_reefer=commodity["reefer"],
            require_hazmat=commodity["hazmat"],
        )
        if not legs:
            continue

        teu = rng.choice([1, 1, 2, 2, 4, 8, 12, 20, 40, 65])
        route = [origin["code"], *(leg["to"] for leg in legs)]
        transit_hours = sum(leg["transit_hours"] for leg in legs)
        cost = sum(leg["cost_usd_per_teu"] for leg in legs)
        co2 = sum(leg["co2_kg_per_teu"] for leg in legs)

        planned_days = transit_hours / 24
        # Most of the book is still moving, with a tail of completed history.
        # Without this bias almost everything would already have been delivered
        # by the reference date and the demo would have nothing live to show.
        if rng.random() < 0.62:
            age = rng.uniform(0, planned_days * 0.95)
        else:
            age = rng.uniform(planned_days, planned_days + 55)
        booked_on = REFERENCE_DATE - timedelta(days=int(age))
        deadline_days = int(planned_days * rng.uniform(1.02, 1.55)) + 2

        # Exposure covers the hubs the route calls at *and* the chokepoints its
        # legs transit without calling — the Suez case.
        touched = set(route)
        for leg in legs:
            touched.update(leg["via"])
        at_risk = bool(touched & disrupted_hubs)

        elapsed = (REFERENCE_DATE - booked_on).days
        if elapsed > planned_days:
            status = "DELIVERED"
        elif elapsed > 1:
            status = "AT_RISK" if at_risk else "IN_TRANSIT"
        else:
            status = "PLANNED"

        customer = rng.choice(customers)
        shipments.append(
            {
                "ref": f"SHP-2026-{len(shipments) + 1:05d}",
                "teu": teu,
                "priority": priority,
                "status": status,
                "booked_on": booked_on.isoformat(),
                "deadline_days": deadline_days,
                "planned_transit_hours": round(transit_hours, 1),
                "planned_cost_usd_per_teu": round(cost, 2),
                "planned_co2_kg_per_teu": round(co2, 1),
                "cargo_value_usd": int(commodity["value_per_teu_usd"] * teu),
                "at_risk": at_risk,
                "origin": origin["code"],
                "destination": destination["code"],
                "commodity": commodity["sku"],
                "customer": customer["id"],
                "route": route,
                "transits": sorted(touched - set(route)),
            }
        )

    return shipments


def annotate_disruptions(disruptions: list[dict]) -> list[dict]:
    """Mark which scenarios are live as of the reference date.

    Precomputed rather than evaluated in Cypher so the application never depends
    on temporal function support in the database — dates are stored as ISO
    strings and the seed script owns the interpretation.
    """
    annotated = []
    for disruption in disruptions:
        starts = date.fromisoformat(disruption["starts_on"])
        ends = date.fromisoformat(disruption["ends_on"])
        if ends < REFERENCE_DATE:
            status = "RESOLVED"
        elif starts > REFERENCE_DATE:
            status = "FORECAST"
        else:
            status = "ACTIVE"
        annotated.append({**disruption, "status": status, "active": status == "ACTIVE"})
    return annotated


def build_dataset() -> dict[str, Any]:
    """Assemble everything the seed script needs to write to the graph."""
    hub_list = load_reference("hubs")
    hubs = {hub["code"]: hub for hub in hub_list}
    lanes = load_reference("lanes")
    carriers = load_reference("carriers")
    commodities = load_reference("commodities")
    disruptions = annotate_disruptions(load_reference("disruptions"))

    legs = build_legs(hubs, lanes, carriers)

    # A hub counts as disrupted for risk purposes only when the impact is
    # material. A 20% slowdown is a schedule annoyance; at 50% or more the
    # cargo genuinely may not move, and that is what "at risk" should mean.
    disrupted_hubs = {
        affected["hub"]
        for disruption in disruptions
        if disruption["active"]
        for affected in disruption["affects"]
        if affected["impact_pct"] >= 50
    }

    rng = random.Random(RANDOM_SEED)
    customers = build_customers(rng, hubs)
    network = Network(legs, hubs)
    shipments = build_shipments(rng, hubs, network, commodities, customers, disrupted_hubs)

    regions = sorted({hub["region"] for hub in hub_list})
    region_names = {
        "EAS": "East Asia",
        "SEA": "Southeast Asia",
        "SAS": "South Asia",
        "MEA": "Middle East",
        "MED": "Mediterranean",
        "EUR": "Europe",
        "NAM": "North America",
        "LAM": "Latin America",
        "AFR": "Africa",
        "OCE": "Oceania",
        "CAS": "Central Asia",
    }

    return {
        "reference_date": REFERENCE_DATE.isoformat(),
        "regions": [{"code": code, "name": region_names.get(code, code)} for code in regions],
        "hubs": hub_list,
        "carriers": carriers,
        "commodities": commodities,
        "legs": legs,
        "customers": customers,
        "shipments": shipments,
        "disruptions": disruptions,
    }
