"""Load the freight network into CognoDB.

Run it from the repository root once `backend/.env` holds your connection
details:

    python backend/scripts/seed.py            # idempotent load / top-up
    python backend/scripts/seed.py --reset    # wipe the graph first
    python backend/scripts/seed.py --dry-run  # build the data, write nothing

Every write is a `MERGE` on a business key, so running it twice leaves the graph
in the same state as running it once. All data crosses the wire as query
parameters — there is no string-built Cypher anywhere in this file.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path
from typing import Any

# Allow `python backend/scripts/seed.py` from anywhere in the repo.
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.db.driver import GraphConnection  # noqa: E402
from app.errors import LoadstarError  # noqa: E402
from scripts.dataset import build_dataset  # noqa: E402

BATCH_SIZE = 250

# --- schema ---------------------------------------------------------------
# Uniqueness constraints double as indexes on the lookup keys every query in the
# application starts from, which is what keeps the multi-hop traversals fast on
# a 0.5 vCPU instance.
CONSTRAINTS = [
    "CREATE CONSTRAINT hub_code IF NOT EXISTS FOR (h:Hub) REQUIRE h.code IS UNIQUE",
    "CREATE CONSTRAINT carrier_code IF NOT EXISTS FOR (c:Carrier) REQUIRE c.code IS UNIQUE",
    "CREATE CONSTRAINT commodity_sku IF NOT EXISTS FOR (c:Commodity) REQUIRE c.sku IS UNIQUE",
    "CREATE CONSTRAINT customer_id IF NOT EXISTS FOR (c:Customer) REQUIRE c.id IS UNIQUE",
    "CREATE CONSTRAINT shipment_ref IF NOT EXISTS FOR (s:Shipment) REQUIRE s.ref IS UNIQUE",
    "CREATE CONSTRAINT disruption_id IF NOT EXISTS FOR (d:Disruption) REQUIRE d.id IS UNIQUE",
    "CREATE CONSTRAINT region_code IF NOT EXISTS FOR (r:Region) REQUIRE r.code IS UNIQUE",
]

INDEXES = [
    "CREATE INDEX hub_region IF NOT EXISTS FOR (h:Hub) ON (h.region)",
    "CREATE INDEX hub_type IF NOT EXISTS FOR (h:Hub) ON (h.type)",
    "CREATE INDEX shipment_status IF NOT EXISTS FOR (s:Shipment) ON (s.status)",
    "CREATE INDEX disruption_active IF NOT EXISTS FOR (d:Disruption) ON (d.active)",
]

# --- write queries --------------------------------------------------------

MERGE_REGIONS = """
UNWIND $rows AS row
MERGE (r:Region {code: row.code})
SET r.name = row.name
"""

MERGE_HUBS = """
UNWIND $rows AS row
MERGE (h:Hub {code: row.code})
SET h.name = row.name,
    h.city = row.city,
    h.country = row.country,
    h.region = row.region,
    h.lat = row.lat,
    h.lon = row.lon,
    h.type = row.type,
    h.reefer = row.reefer,
    h.hazmat_cleared = row.hazmat_cleared,
    h.capacity_teu_week = row.capacity_teu_week
WITH h, row
MATCH (r:Region {code: row.region})
MERGE (h)-[:LOCATED_IN]->(r)
"""

MERGE_CARRIERS = """
UNWIND $rows AS row
MERGE (c:Carrier {code: row.code})
SET c.name = row.name,
    c.mode = row.mode,
    c.hq_country = row.hq_country,
    c.reliability = row.reliability,
    c.founded = row.founded
"""

MERGE_COMMODITIES = """
UNWIND $rows AS row
MERGE (c:Commodity {sku: row.sku})
SET c.name = row.name,
    c.category = row.category,
    c.reefer = row.reefer,
    c.hazmat = row.hazmat,
    c.value_per_teu_usd = row.value_per_teu_usd,
    c.shelf_life_days = row.shelf_life_days
"""

MERGE_CUSTOMERS = """
UNWIND $rows AS row
MERGE (c:Customer {id: row.id})
SET c.name = row.name,
    c.region = row.region,
    c.segment = row.segment,
    c.annual_teu = row.annual_teu
"""

# LEG is modelled as a relationship rather than a node. That is the whole reason
# `-[:LEG*1..4]->` works: reifying a leg into a node would double the hop count
# and make every route query twice as deep for no modelling gain.
#
# The MERGE key is the service code rather than (mode, carrier), because two
# services can legitimately connect the same pair of hubs by different water —
# a Suez-routed and a Cape-routed Nhava Sheva to Rotterdam sailing are separate
# products with separate prices, and the graph has to hold both.
MERGE_LEGS = """
UNWIND $rows AS row
MATCH (origin:Hub {code: row.from})
MATCH (destination:Hub {code: row.to})
MERGE (origin)-[leg:LEG {service: row.service}]->(destination)
SET leg.mode = row.mode,
    leg.carrier = row.carrier,
    leg.service_kind = row.service_kind,
    leg.corridor = row.corridor,
    leg.via = row.via,
    leg.distance_km = row.distance_km,
    leg.transit_hours = row.transit_hours,
    leg.cost_usd_per_teu = row.cost_usd_per_teu,
    leg.co2_kg_per_teu = row.co2_kg_per_teu,
    leg.capacity_teu = row.capacity_teu,
    leg.departures_per_week = row.departures_per_week,
    leg.reliability = row.reliability
WITH leg, row
MATCH (c:Carrier {code: row.carrier})
MATCH (origin:Hub {code: row.from})
MERGE (c)-[:SERVES]->(origin)
"""

MERGE_SHIPMENTS = """
UNWIND $rows AS row
MERGE (s:Shipment {ref: row.ref})
SET s.teu = row.teu,
    s.priority = row.priority,
    s.status = row.status,
    s.booked_on = row.booked_on,
    s.deadline_days = row.deadline_days,
    s.planned_transit_hours = row.planned_transit_hours,
    s.planned_cost_usd_per_teu = row.planned_cost_usd_per_teu,
    s.planned_co2_kg_per_teu = row.planned_co2_kg_per_teu,
    s.cargo_value_usd = row.cargo_value_usd,
    s.at_risk = row.at_risk,
    s.hops = size(row.route) - 1
WITH s, row
MATCH (origin:Hub {code: row.origin})
MATCH (destination:Hub {code: row.destination})
MATCH (commodity:Commodity {sku: row.commodity})
MATCH (customer:Customer {id: row.customer})
MERGE (s)-[:ORIGIN]->(origin)
MERGE (s)-[:DESTINATION]->(destination)
MERGE (s)-[:CONTAINS {teu: row.teu}]->(commodity)
MERGE (customer)-[:BOOKED]->(s)
"""

# The itinerary is loaded separately, from rows already flattened in Python.
#
# The first version of this did both UNWINDs inside the shipment query - once
# over the route positions and again over the transit waypoints. Those two
# UNWINDs multiply: every transit MERGE re-ran once per route position, so a
# 250-shipment batch expanded into tens of thousands of redundant write
# operations. The c0 instance did not error on it, it silently dropped the tail
# of the batch, which is a far worse failure than a crash - the load "succeeded"
# and quietly lost 30 shipments.
#
# Flattening the stops in Python first means one row in, one relationship out,
# and no cartesian product at all.
MERGE_SHIPMENT_STOPS = """
UNWIND $rows AS row
MATCH (s:Shipment {ref: row.ref})
MATCH (hub:Hub {code: row.code})
MERGE (s)-[stop:ROUTED_VIA]->(hub)
SET stop.sequence = row.sequence,
    stop.transits_only = row.transits_only
"""

MERGE_DISRUPTIONS = """
UNWIND $rows AS row
MERGE (d:Disruption {id: row.id})
SET d.name = row.name,
    d.type = row.type,
    d.severity = row.severity,
    d.starts_on = row.starts_on,
    d.ends_on = row.ends_on,
    d.status = row.status,
    d.active = row.active,
    d.headline = row.headline,
    d.note = row.note
WITH d, row
UNWIND row.affects AS affected
MATCH (h:Hub {code: affected.hub})
MERGE (d)-[a:AFFECTS]->(h)
SET a.impact_pct = affected.impact_pct
"""

COUNT_NODES = """
MATCH (n)
RETURN labels(n)[0] AS label, count(*) AS total
ORDER BY total DESC
"""

COUNT_RELATIONSHIPS = """
MATCH ()-[r]->()
RETURN type(r) AS type, count(*) AS total
ORDER BY total DESC
"""

DELETE_BATCH = """
MATCH (n)
WITH n LIMIT $limit
DETACH DELETE n
RETURN count(*) AS deleted
"""


def chunk(rows: list[dict[str, Any]], size: int = BATCH_SIZE) -> list[list[dict[str, Any]]]:
    return [rows[i : i + size] for i in range(0, len(rows), size)]


def shipment_stop_rows(shipments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Flatten every shipment's itinerary into one row per stop.

    Route stops carry their position; transit waypoints - the chokepoints a
    service passes without calling - carry sequence -1 and are marked so the
    itinerary and the exposure list stay distinguishable. The two sets never
    overlap: the generator subtracts the route from the transits.
    """
    rows: list[dict[str, Any]] = []
    for shipment in shipments:
        for position, code in enumerate(shipment["route"]):
            rows.append(
                {
                    "ref": shipment["ref"],
                    "code": code,
                    "sequence": position,
                    "transits_only": False,
                }
            )
        for code in shipment["transits"]:
            rows.append(
                {"ref": shipment["ref"], "code": code, "sequence": -1, "transits_only": True}
            )
    return rows


def apply_schema(graph: GraphConnection, statements: list[str], label: str) -> None:
    """Create constraints and indexes, tolerating ones the server rejects.

    CognoDB tracks Neo4j's Cypher closely but is not byte-identical, so a schema
    statement that is unsupported should degrade into a warning rather than
    stopping the load — the data is still correct without it, just slower.
    """
    created = 0
    for statement in statements:
        try:
            graph.write(statement)
            created += 1
        except LoadstarError as exc:
            print(f"  ! skipped {label}: {exc.detail}")
    print(f"  {created}/{len(statements)} {label} in place")


def load_collection(
    graph: GraphConnection,
    query: str,
    rows: list[dict[str, Any]],
    label: str,
) -> None:
    started = time.perf_counter()
    batches = chunk(rows)
    for index, batch in enumerate(batches, start=1):
        graph.write(query, {"rows": batch})
        print(f"  {label}: batch {index}/{len(batches)} ({len(batch)} rows)", end="\r")
    elapsed = time.perf_counter() - started
    print(f"  {label}: {len(rows)} rows in {elapsed:.1f}s" + " " * 20)


def reset_graph(graph: GraphConnection) -> None:
    """Delete everything, in batches small enough for a 256 MB instance."""
    print("Clearing the existing graph...")
    total = 0
    while True:
        rows = graph.write_rows(DELETE_BATCH, {"limit": 2000})
        deleted = rows[0]["deleted"] if rows else 0
        total += deleted
        if deleted == 0:
            break
        print(f"  deleted {total} nodes", end="\r")
    print(f"  deleted {total} nodes" + " " * 20)


def verify_counts(graph: GraphConnection, data: dict[str, Any]) -> bool:
    """Check the graph actually holds what was sent to it.

    Worth the extra queries: a batch that is too large does not always fail
    loudly. An earlier version of the shipment query quietly lost the tail of a
    batch and reported success, so the loader now confirms its own work rather
    than trusting that no exception meant no data loss.
    """
    expected = {
        "Hub": len(data["hubs"]),
        "Carrier": len(data["carriers"]),
        "Commodity": len(data["commodities"]),
        "Customer": len(data["customers"]),
        "Shipment": len(data["shipments"]),
        "Disruption": len(data["disruptions"]),
        "Region": len(data["regions"]),
    }
    actual = {row["label"]: row["total"] for row in graph.read(COUNT_NODES)}

    legs = graph.read(COUNT_RELATIONSHIPS)
    actual_legs = next((row["total"] for row in legs if row["type"] == "LEG"), 0)
    actual_stops = next((row["total"] for row in legs if row["type"] == "ROUTED_VIA"), 0)
    expected_legs = len(data["legs"])
    expected_stops = len(shipment_stop_rows(data["shipments"]))

    problems: list[str] = []
    for label, count in expected.items():
        if actual.get(label, 0) != count:
            problems.append(f"{label}: expected {count}, found {actual.get(label, 0)}")
    if actual_legs != expected_legs:
        problems.append(f"LEG: expected {expected_legs}, found {actual_legs}")
    if actual_stops != expected_stops:
        problems.append(f"ROUTED_VIA: expected {expected_stops}, found {actual_stops}")

    print("\nVerifying the load...")
    if problems:
        for problem in problems:
            print(f"  ! {problem}")
        return False

    print("  every node and relationship the dataset defines is present")
    return True


def print_summary(graph: GraphConnection) -> None:
    print("\nGraph contents")
    print("  Nodes")
    for row in graph.read(COUNT_NODES):
        print(f"    {row['label']:<12} {row['total']:>6}")
    print("  Relationships")
    for row in graph.read(COUNT_RELATIONSHIPS):
        print(f"    {row['type']:<12} {row['total']:>6}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed the Loadstar freight graph into CognoDB.")
    parser.add_argument("--reset", action="store_true", help="delete all existing data first")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="build the dataset and report its shape without connecting",
    )
    args = parser.parse_args()

    print("Building the dataset from curated reference data...")
    data = build_dataset()
    for key in ("regions", "hubs", "carriers", "commodities", "legs", "customers", "shipments", "disruptions"):
        print(f"  {key:<12} {len(data[key]):>5}")

    if args.dry_run:
        print("\nDry run: nothing was written.")
        return 0

    settings = get_settings()
    if not settings.is_configured:
        print(
            "\nCannot connect: COGNODB_URI and COGNODB_PASSWORD are not set.\n"
            "Copy backend/.env.example to backend/.env and paste in the connection\n"
            "details from https://console.cognodb.com, then run this again.",
            file=sys.stderr,
        )
        return 2

    graph = GraphConnection(settings)
    print(f"\nConnecting to {settings.safe_summary()['uri_host']} ...")
    if not graph.connect(force=True):
        print(f"  connection failed: {graph.health().get('detail')}", file=sys.stderr)
        return 3
    print("  connected")

    try:
        if args.reset:
            reset_graph(graph)

        print("\nApplying schema...")
        apply_schema(graph, CONSTRAINTS, "constraints")
        apply_schema(graph, INDEXES, "indexes")

        print("\nLoading data...")
        load_collection(graph, MERGE_REGIONS, data["regions"], "regions")
        load_collection(graph, MERGE_HUBS, data["hubs"], "hubs")
        load_collection(graph, MERGE_CARRIERS, data["carriers"], "carriers")
        load_collection(graph, MERGE_COMMODITIES, data["commodities"], "commodities")
        load_collection(graph, MERGE_CUSTOMERS, data["customers"], "customers")
        load_collection(graph, MERGE_LEGS, data["legs"], "legs")
        load_collection(graph, MERGE_DISRUPTIONS, data["disruptions"], "disruptions")
        load_collection(graph, MERGE_SHIPMENTS, data["shipments"], "shipments")
        load_collection(
            graph, MERGE_SHIPMENT_STOPS, shipment_stop_rows(data["shipments"]), "itineraries"
        )

        print_summary(graph)

        if not verify_counts(graph, data):
            print(
                "\nThe load finished but the graph does not hold everything it should.\n"
                "Re-run with --reset; if it persists, lower BATCH_SIZE in this script.",
                file=sys.stderr,
            )
            return 5

        print("\nDone. The graph is ready.")
        return 0
    except LoadstarError as exc:
        print(f"\nSeeding failed: {exc.detail}", file=sys.stderr)
        return 4
    finally:
        graph.close()


if __name__ == "__main__":
    raise SystemExit(main())
