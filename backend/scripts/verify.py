"""Run every headline query against the live instance and report what came back.

    python backend/scripts/verify.py

This is the script to run after seeding, and the one to run first when
something looks wrong. It exercises each query the application depends on,
prints a real result from each, and exits non-zero if any of them fails or
returns nothing — which turns "the app looks empty" into a specific answer
about which query is not finding data.
"""

from __future__ import annotations

import sys
import time
from pathlib import Path
from typing import Callable

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.db.driver import GraphConnection  # noqa: E402
from app.models.routing import RouteRequest  # noqa: E402
from app.services import (  # noqa: E402
    disruption_service,
    insight_service,
    network_service,
    route_service,
    shipment_service,
)

# The lane the whole demo is built around: a direct mainline that transits Suez
# without calling in Egypt, so it exercises the via-waypoint rule too.
LANE = ("INNSA", "NLRTM")
DISRUPTION = "DSR-SUEZ-BLOCK"

PASS = "  [ok]  "
FAIL = "  [FAIL]"


class Check:
    def __init__(self, name: str, run: Callable[[GraphConnection], str]) -> None:
        self.name = name
        self.run = run


def _stats(graph: GraphConnection) -> str:
    stats = network_service.get_stats(graph)
    if stats.hubs == 0:
        raise AssertionError("the graph is empty; run seed.py first")
    return (
        f"{stats.hubs} hubs, {stats.legs} services, {stats.shipments} shipments, "
        f"{stats.active_disruptions} live disruptions"
    )


def _hub_detail(graph: GraphConnection) -> str:
    hub = network_service.get_hub(graph, "SGSIN")
    assert hub.outbound, "Singapore has no outbound services"
    return f"{hub.name}: {len(hub.outbound)} out, {len(hub.inbound)} in, {hub.live_shipments} live boxes"


def _route_search(graph: GraphConnection) -> str:
    origin, destination = LANE
    result = route_service.search_routes(
        graph, RouteRequest(origin=origin, destination=destination, teu=12, max_hops=4)
    )
    assert result.options, f"no route found for {origin}->{destination}: {result.suggestion}"
    best = result.options[0]
    assert best.hops >= 1
    assert best.cost_usd_per_teu > 0
    return (
        f"{len(result.options)} routes; best {' -> '.join(h.code for h in best.hubs)} "
        f"at ${best.cost_usd_per_teu:,.0f}/TEU in {best.transit_days:.1f}d"
    )


def _multi_hop_route(graph: GraphConnection) -> str:
    """The assignment asks for a traversal of two hops or more, explicitly."""
    result = route_service.search_routes(
        graph,
        RouteRequest(
            origin="VNSGN",
            destination="RLDUI",
            teu=1,
            max_hops=4,
            limit=10,
            # This check is about traversal depth, not disruption handling.
            avoid_disrupted=False,
        ),
    )
    assert result.options, f"no multi-hop route found: {result.suggestion}"
    deepest = max(result.options, key=lambda option: option.hops)
    assert deepest.hops >= 2, "expected a route of at least two legs"
    return f"{deepest.hops} legs: {' -> '.join(h.code for h in deepest.hubs)}"


def _chokepoints(graph: GraphConnection) -> str:
    origin, destination = LANE
    result = route_service.find_chokepoints(graph, origin, destination, max_hops=4)
    assert result.total_routes > 0, "no routes at all on the flagship lane"
    names = ", ".join(hub.code for hub in result.chokepoints) or "none"
    return f"{result.total_routes} routes; hubs on every one: {names}"


def _blast_radius(graph: GraphConnection) -> str:
    blast = disruption_service.get_blast_radius(graph, DISRUPTION)
    assert blast.affected_hubs, "the disruption affects no hubs"
    return (
        f"{blast.name}: {blast.exposed_shipments} boxes, {blast.exposed_teu} TEU, "
        f"${blast.exposed_cargo_value_usd:,.0f} across {len(blast.by_region)} regions"
    )


def _reroute_delta(graph: GraphConnection) -> str:
    origin, destination = LANE
    result = route_service.compare_with_disruption(
        graph, RouteRequest(origin=origin, destination=destination, teu=12), [DISRUPTION]
    )
    assert result.baseline, "no baseline route with the network healthy"
    if not result.delta:
        return f"lane is cut by {DISRUPTION} (no alternative within 4 legs)"
    return (
        f"{result.delta.transit_days:+.1f}d, ${result.delta.cost_usd_per_teu:+,.0f}/TEU, "
        f"{result.delta.hops:+d} legs"
    )


def _shipments(graph: GraphConnection) -> str:
    page = shipment_service.list_shipments(graph, limit=5)
    assert page.total > 0, "no shipments in the graph"
    detail = shipment_service.get_shipment(graph, page.items[0].ref)
    assert detail.itinerary, f"{detail.ref} has no itinerary"
    transits = f", transits {len(detail.transits)}" if detail.transits else ""
    return f"{page.total} shipments; {detail.ref} has {len(detail.itinerary)} stops{transits}"


def _at_risk(graph: GraphConnection) -> str:
    page = shipment_service.list_shipments(graph, at_risk=True, limit=1)
    return f"{page.total} shipments exposed to a live disruption"


def _fragile_hubs(graph: GraphConnection) -> str:
    hubs = insight_service.fragile_hubs(graph, limit=3)
    assert hubs, "no fragile hubs computed"
    return ", ".join(f"{hub.code} ({hub.onward_hubs} ways out)" for hub in hubs)


def _coload(graph: GraphConnection) -> str:
    pairs = insight_service.coload_candidates(graph, limit=3)
    if not pairs:
        return "no consolidation candidates (a well-consolidated book)"
    first = pairs[0]
    return f"{len(pairs)}+ pairs; {first.first_ref}+{first.second_ref} share {first.shared_hubs} hubs"


def _carriers(graph: GraphConnection) -> str:
    carriers = insight_service.carrier_performance(graph)
    assert carriers, "no carriers"
    return f"{len(carriers)} carriers, busiest {carriers[0].code} with {carriers[0].legs} services"


def _trade_flows(graph: GraphConnection) -> str:
    flows = insight_service.trade_flows(graph, limit=3)
    assert flows, "no trade flows"
    top = flows[0]
    return f"{top.from_name} -> {top.to_name}: {top.teu} TEU"


CHECKS = [
    Check("network counters", _stats),
    Check("hub detail (Singapore)", _hub_detail),
    Check("route search (Nhava Sheva -> Rotterdam)", _route_search),
    Check("multi-hop traversal (2+ legs)", _multi_hop_route),
    Check("chokepoint detection", _chokepoints),
    Check("disruption blast radius", _blast_radius),
    Check("reroute delta (Suez closed)", _reroute_delta),
    Check("shipment list and detail", _shipments),
    Check("at-risk cargo", _at_risk),
    Check("fragile hubs", _fragile_hubs),
    Check("consolidation candidates", _coload),
    Check("carrier performance", _carriers),
    Check("trade flows", _trade_flows),
]


def main() -> int:
    settings = get_settings()
    if not settings.is_configured:
        print(
            "Cannot connect: COGNODB_URI and COGNODB_PASSWORD are not set.\n"
            "Copy backend/.env.example to backend/.env and fill them in.",
            file=sys.stderr,
        )
        return 2

    graph = GraphConnection(settings)
    print(f"Connecting to {settings.safe_summary()['uri_host']} ...")
    if not graph.connect(force=True):
        print(f"  connection failed: {graph.health().get('detail')}", file=sys.stderr)
        return 3
    print("  connected\n")

    failures: list[tuple[str, str]] = []
    total_ms = 0.0

    try:
        for check in CHECKS:
            started = time.perf_counter()
            try:
                summary = check.run(graph)
                elapsed = (time.perf_counter() - started) * 1000
                total_ms += elapsed
                print(f"{PASS} {check.name:<42} {elapsed:7.0f}ms  {summary}")
            except Exception as exc:  # noqa: BLE001 - one bad query must not stop the rest
                elapsed = (time.perf_counter() - started) * 1000
                total_ms += elapsed
                detail = getattr(exc, "detail", None) or str(exc)
                print(f"{FAIL} {check.name:<42} {elapsed:7.0f}ms  {detail}")
                failures.append((check.name, detail))
    finally:
        graph.close()

    print(f"\n{len(CHECKS) - len(failures)}/{len(CHECKS)} checks passed in {total_ms:.0f}ms total")

    if failures:
        print("\nFailed:", file=sys.stderr)
        for name, detail in failures:
            print(f"  - {name}: {detail}", file=sys.stderr)
        return 1

    print("The graph is serving every query the application needs.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
