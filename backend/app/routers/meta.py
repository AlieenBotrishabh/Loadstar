"""The query catalogue behind the /model page in the UI.

The Cypher served here is pulled off the query modules by attribute at request
time, not copied into a fixture. Whatever the application actually runs is what
the documentation page shows — the two cannot drift apart.
"""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from app.cypher import analytics, disruptions, network, routing, shipments

router = APIRouter(prefix="/meta", tags=["meta"])


class CatalogueEntry(BaseModel):
    key: str
    title: str
    group: str
    summary: str
    why_graph: str | None = None
    hops: str
    cypher: str


# (module, constant, title, group, summary, why_graph, hops)
_CATALOGUE: list[tuple] = [
    (
        routing,
        "SEARCH_ROUTES",
        "Multi-hop route search",
        "Routing",
        "Finds every way to move a container between two hubs in up to four legs, "
        "accumulates cost, transit time, emissions and compounded reliability along "
        "each path, and ranks them by what the shipper is optimising for.",
        "The filters apply to the path as a whole, not to any single leg: every leg "
        "must have capacity, every port of call must handle the cargo type, and the "
        "cost is a running total over an unknown number of joins. In SQL this is a "
        "recursive CTE that re-joins the legs table once per hop and still cannot "
        "easily reject a path on a property of the whole path.",
        "1-4 hops",
    ),
    (
        routing,
        "FIND_CHOKEPOINTS",
        "Chokepoint detection",
        "Routing",
        "Returns the hubs that appear on every single viable route between an origin "
        "and a destination. Those are genuine single points of failure: no rerouting "
        "avoids them.",
        "This is not a filter over paths, it is an intersection across the set of all "
        "paths. You have to enumerate every route first, then ask which hubs are "
        "common to all of them. There is no comfortable relational shape for that.",
        "1-4 hops",
    ),
    (
        disruptions,
        "BLAST_RADIUS",
        "Disruption blast radius",
        "Disruptions",
        "Starts from one disruption and fans out to every container currently standing "
        "on it, with volume, value and how much of it is time-critical.",
        "ROUTED_VIA records the chokepoints a service transits without calling, so a "
        "Suez closure correctly catches a direct Nhava Sheva to Rotterdam sailing that "
        "never touches an Egyptian port. A legs table with origin and destination "
        "columns cannot express that relationship at all.",
        "2 hops",
    ),
    (
        disruptions,
        "EXPOSED_SHIPMENTS",
        "Exposed shipments",
        "Disruptions",
        "The affected bookings themselves, worst first, with the customer to call and "
        "the commodity at stake.",
        None,
        "4 hops",
    ),
    (
        disruptions,
        "EXPOSURE_BY_REGION",
        "Exposure by destination market",
        "Disruptions",
        "Rolls the affected cargo up by the region it was heading for.",
        None,
        "4 hops",
    ),
    (
        analytics,
        "FRAGILE_HUBS",
        "Fragile hubs",
        "Insights",
        "Ranks hubs by how much live cargo depends on them relative to how many onward "
        "services exist from them.",
        "Concentration of dependency is a property of the edges around a node. You can "
        "only see it by counting relationships, which is exactly what a graph makes "
        "cheap and a join table makes expensive.",
        "1-2 hops",
    ),
    (
        analytics,
        "COLOAD_CANDIDATES",
        "Consolidation candidates",
        "Insights",
        "Pairs of live bookings heading for the same port that already share most of "
        "their route and would still fit in one slot together.",
        "The 'already share most of their route' test is a count of the intersection "
        "of two paths — a self-join on a route table with a threshold on the overlap.",
        "2-3 hops",
    ),
    (
        analytics,
        "TRADE_FLOWS",
        "Trade flows by region",
        "Insights",
        "Volume and value moving between world regions, two hops out from each shipment "
        "to the regions its endpoints sit in.",
        None,
        "2 hops",
    ),
    (
        network,
        "GET_HUB",
        "Hub detail",
        "Network",
        "One hub with its services in both directions, the carriers calling there, live "
        "disruptions and the cargo currently standing on it.",
        None,
        "1 hop",
    ),
    (
        network,
        "NETWORK_STATS",
        "Network counters",
        "Network",
        "The headline numbers, written as a chain of aggregations rather than several "
        "MATCH clauses in one scope — which would build a cartesian product of hubs by "
        "legs by shipments and take the free tier down with it.",
        None,
        "0 hops",
    ),
    (
        shipments,
        "GET_SHIPMENT",
        "Shipment detail",
        "Shipments",
        "A booking with its itinerary in sailing order, the chokepoints it transits "
        "without calling, and any live disruption sitting on that route.",
        None,
        "2-3 hops",
    ),
]


@router.get("/queries", response_model=list[CatalogueEntry])
def queries() -> list[CatalogueEntry]:
    """Every headline query, with the Cypher read live off the query modules."""
    return [
        CatalogueEntry(
            key=constant,
            title=title,
            group=group,
            summary=summary,
            why_graph=why_graph,
            hops=hops,
            cypher=getattr(module, constant).strip(),
        )
        for module, constant, title, group, summary, why_graph, hops in _CATALOGUE
    ]
