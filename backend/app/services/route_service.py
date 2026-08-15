"""Route planning: search, compare and chokepoint analysis."""

from __future__ import annotations

from typing import Any

from app.cypher import disruptions as disruption_q
from app.cypher import routing as q
from app.db.driver import GraphConnection
from app.errors import InvalidRequest, ResourceNotFound
from app.models.network import ALL_MODES
from app.models.routing import (
    PRIORITY_WEIGHTS,
    Chokepoint,
    ChokepointResponse,
    ReachableHub,
    RouteComparison,
    RouteDelta,
    RouteOption,
    RouteRequest,
    RouteSearchResponse,
)
from app.services import network_service

# A hub is treated as blocked when a live disruption is doing at least this much
# damage. Below it, cargo still moves — slower and more expensively, which the
# leg reliability already reflects.
DEFAULT_BLOCK_THRESHOLD = 50


def blocked_hub_codes(graph: GraphConnection, min_impact: int = DEFAULT_BLOCK_THRESHOLD) -> list[str]:
    rows = graph.read(disruption_q.BLOCKED_HUB_CODES, {"min_impact": min_impact})
    return sorted(rows[0]["codes"]) if rows else []


def search_routes(
    graph: GraphConnection,
    request: RouteRequest,
    *,
    diagnose_empty: bool = True,
) -> RouteSearchResponse:
    """Rank the ways to move a container from one hub to another.

    `diagnose_empty` guards the self-call. When a search finds nothing, this
    re-runs itself with constraints relaxed to work out which one is binding —
    and those probe runs must not diagnose their own emptiness, or a genuinely
    unconnected pair would recurse until the stack gave out.
    """
    if request.origin == request.destination:
        raise InvalidRequest("Origin and destination are the same hub.")

    missing = network_service.missing_hub_codes(graph, [request.origin, request.destination])
    if missing:
        raise ResourceNotFound(
            f"Unknown hub code: {', '.join(missing)}.",
            context={"unknown_codes": missing},
        )

    blocked = _resolve_blocked(graph, request)
    weights = PRIORITY_WEIGHTS[request.priority]

    rows = graph.read(
        q.SEARCH_ROUTES,
        {
            "origin": request.origin,
            "destination": request.destination,
            "max_hops": request.max_hops,
            "blocked_hubs": blocked,
            "modes": list(request.modes),
            "teu": request.teu,
            "needs_reefer": request.needs_reefer,
            "needs_hazmat": request.needs_hazmat,
            "weight_cost": weights["cost"],
            "weight_time": weights["time"],
            "weight_co2": weights["co2"],
            "weight_reliability": weights["reliability"],
            "limit": request.limit,
        },
    )

    options = [_to_option(row, request.teu) for row in rows]
    return RouteSearchResponse(
        origin=request.origin,
        destination=request.destination,
        teu=request.teu,
        priority=request.priority,
        max_hops=request.max_hops,
        blocked_hubs=blocked,
        options=options,
        suggestion=(
            None if options or not diagnose_empty else _diagnose_empty(graph, request, blocked)
        ),
    )


def compare_with_disruption(
    graph: GraphConnection,
    request: RouteRequest,
    disruption_ids: list[str],
) -> RouteComparison:
    """Price a disruption: best route with the network healthy, versus with it broken.

    Both sides run the same query with a different `blocked_hubs` parameter,
    which is the cleanest possible demonstration of why this belongs in a graph.
    Simulating a closure costs one changed parameter, not a schema migration or
    a second copy of the data.
    """
    healthy = request.model_copy(update={"avoid_disrupted": False, "avoid_hubs": [], "limit": 1})
    baseline_rows = search_routes(graph, healthy).options

    blocked = _hubs_affected_by(graph, disruption_ids)
    blocked = [code for code in blocked if code not in {request.origin, request.destination}]
    disrupted = request.model_copy(
        update={"avoid_disrupted": False, "avoid_hubs": blocked, "limit": 1}
    )
    alternative_rows = search_routes(graph, disrupted).options

    baseline = baseline_rows[0] if baseline_rows else None
    alternative = alternative_rows[0] if alternative_rows else None

    delta = None
    if baseline and alternative:
        delta = RouteDelta(
            cost_usd_per_teu=round(alternative.cost_usd_per_teu - baseline.cost_usd_per_teu, 2),
            transit_hours=round(alternative.transit_hours - baseline.transit_hours, 1),
            transit_days=round(alternative.transit_days - baseline.transit_days, 1),
            co2_kg_per_teu=round(alternative.co2_kg_per_teu - baseline.co2_kg_per_teu, 1),
            hops=alternative.hops - baseline.hops,
            reliability=round(alternative.reliability - baseline.reliability, 3),
            total_cost_usd=round(alternative.total_cost_usd - baseline.total_cost_usd, 2),
        )

    return RouteComparison(
        origin=request.origin,
        destination=request.destination,
        teu=request.teu,
        blocked_hubs=blocked,
        disruption_ids=disruption_ids,
        baseline=baseline,
        alternative=alternative,
        delta=delta,
        still_routable=alternative is not None,
        headline=_comparison_headline(baseline, alternative, delta, request),
    )


def find_chokepoints(
    graph: GraphConnection,
    origin: str,
    destination: str,
    *,
    max_hops: int = 4,
    modes: list[str] | None = None,
) -> ChokepointResponse:
    origin, destination = origin.upper(), destination.upper()
    if origin == destination:
        raise InvalidRequest("Origin and destination are the same hub.")

    missing = network_service.missing_hub_codes(graph, [origin, destination])
    if missing:
        raise ResourceNotFound(f"Unknown hub code: {', '.join(missing)}.")

    params: dict[str, Any] = {
        "origin": origin,
        "destination": destination,
        "max_hops": max_hops,
        "modes": modes or list(ALL_MODES),
    }
    totals = graph.read(q.COUNT_ROUTES, params)
    total_routes = totals[0]["total_routes"] if totals else 0
    fewest_hops = totals[0]["fewest_hops"] if totals else None

    chokepoints: list[Chokepoint] = []
    if total_routes > 1:
        chokepoints = [Chokepoint(**row) for row in graph.read(q.FIND_CHOKEPOINTS, params)]

    return ChokepointResponse(
        origin=origin,
        destination=destination,
        max_hops=max_hops,
        total_routes=total_routes,
        fewest_hops=fewest_hops,
        chokepoints=chokepoints,
    )


def reachable_from(
    graph: GraphConnection,
    origin: str,
    *,
    max_hops: int = 2,
    modes: list[str] | None = None,
    limit: int = 120,
) -> list[ReachableHub]:
    rows = graph.read(
        q.REACHABLE_FROM,
        {
            "origin": origin.upper(),
            "max_hops": max_hops,
            "modes": modes or list(ALL_MODES),
            "limit": limit,
        },
    )
    return [ReachableHub(**row) for row in rows]


# --- internals ------------------------------------------------------------


def _resolve_blocked(graph: GraphConnection, request: RouteRequest) -> list[str]:
    blocked = set(request.avoid_hubs)
    if request.avoid_disrupted:
        blocked.update(blocked_hub_codes(graph))
    # Never block the endpoints. Shipping out of a disrupted port is the
    # situation the planner is trying to solve, not a reason to refuse to answer.
    blocked.discard(request.origin)
    blocked.discard(request.destination)
    return sorted(blocked)


def _hubs_affected_by(graph: GraphConnection, disruption_ids: list[str]) -> list[str]:
    codes: set[str] = set()
    for disruption_id in disruption_ids:
        rows = graph.read(disruption_q.BLAST_RADIUS, {"id": disruption_id})
        if not rows:
            raise ResourceNotFound(f"No disruption with id '{disruption_id}'.")
        codes.update(rows[0]["affected_hub_codes"])
    return sorted(codes)


def _to_option(row: dict[str, Any], teu: int) -> RouteOption:
    row = dict(row)
    row["transit_days"] = round(row["transit_hours"] / 24, 1)
    row["total_cost_usd"] = round(row["cost_usd_per_teu"] * teu, 2)
    return RouteOption(**row)


def _diagnose_empty(graph: GraphConnection, request: RouteRequest, blocked: list[str]) -> str:
    """Explain *why* there is no route, so the empty state can suggest a fix.

    Re-runs the search with the constraints relaxed one at a time. Three cheap
    queries buy an answer far more useful than "no results found".
    """
    unconstrained = request.model_copy(
        update={
            "max_hops": 4,
            "modes": list(ALL_MODES),
            "avoid_hubs": [],
            "avoid_disrupted": False,
            "needs_reefer": False,
            "needs_hazmat": False,
            "teu": 1,
            "limit": 1,
        }
    )
    if not search_routes(graph, unconstrained, diagnose_empty=False).options:
        return (
            f"No route exists between {request.origin} and {request.destination} "
            f"within four legs, whatever the constraints. These hubs are not connected "
            f"in this network."
        )

    if blocked:
        without_blocks = request.model_copy(
            update={"avoid_hubs": [], "avoid_disrupted": False, "limit": 1}
        )
        if search_routes(graph, without_blocks, diagnose_empty=False).options:
            return (
                f"Every route passes through a hub that is currently blocked "
                f"({', '.join(blocked[:4])}{'...' if len(blocked) > 4 else ''}). "
                f"Turn off 'avoid disrupted hubs' to see the route anyway."
            )

    if request.max_hops < 4:
        deeper = request.model_copy(update={"max_hops": 4, "limit": 1})
        if search_routes(graph, deeper, diagnose_empty=False).options:
            return (
                f"No route within {request.max_hops} "
                f"{'leg' if request.max_hops == 1 else 'legs'}. Raising the limit to 4 finds one."
            )

    if set(request.modes) != set(ALL_MODES):
        all_modes = request.model_copy(update={"modes": list(ALL_MODES), "limit": 1})
        if search_routes(graph, all_modes, diagnose_empty=False).options:
            return "No route using only the selected modes. Allowing air or rail opens one up."

    if request.teu > 1:
        return (
            f"No service on this lane has {request.teu} TEU of capacity on a single "
            f"departure. Splitting the booking would route."
        )

    if request.needs_reefer or request.needs_hazmat:
        requirement = "reefer plugs" if request.needs_reefer else "hazmat clearance"
        return f"No route where every port of call offers {requirement}."

    return "No route matches these constraints. Try relaxing one of them."


def _comparison_headline(
    baseline: RouteOption | None,
    alternative: RouteOption | None,
    delta: RouteDelta | None,
    request: RouteRequest,
) -> str:
    lane = f"{request.origin} to {request.destination}"
    if baseline is None:
        return f"No route exists on {lane} even with the network healthy."
    if alternative is None:
        return f"{lane} is cut. No alternative route exists within {request.max_hops} legs."
    if delta is None:  # pragma: no cover - unreachable while both routes exist
        return f"{lane} is still routable."
    if delta.transit_hours <= 0 and delta.cost_usd_per_teu <= 0:
        return f"{lane} is unaffected. The best route does not touch the disruption."

    # Read as prose rather than as a diff: "adds 8.8 days and $610 per TEU",
    # not "adds +8.8 days and $+610 per TEU".
    parts: list[str] = []
    if delta.transit_days:
        verb = "adds" if delta.transit_days > 0 else "saves"
        parts.append(f"{verb} {abs(delta.transit_days):.1f} days")
    if delta.cost_usd_per_teu:
        verb = "costs" if delta.cost_usd_per_teu > 0 else "saves"
        parts.append(f"{verb} ${abs(delta.cost_usd_per_teu):,.0f} per TEU")

    return f"{lane} still moves, but the reroute {' and '.join(parts)}."
