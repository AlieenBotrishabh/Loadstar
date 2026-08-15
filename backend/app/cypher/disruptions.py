"""Disruption queries: what is broken, and what that breaks downstream."""

from __future__ import annotations

LIST_DISRUPTIONS = """
MATCH (disruption:Disruption)
WHERE ($status IS NULL OR disruption.status = $status)
OPTIONAL MATCH (disruption)-[affects:AFFECTS]->(hub:Hub)
WITH disruption, collect({
       code: hub.code, name: hub.name, city: hub.city, country: hub.country,
       region: hub.region, type: hub.type, lat: hub.lat, lon: hub.lon,
       impact_pct: affects.impact_pct
     }) AS affected_hubs
RETURN disruption.id AS id, disruption.name AS name, disruption.type AS type,
       disruption.severity AS severity, disruption.status AS status,
       disruption.active AS active, disruption.headline AS headline,
       disruption.note AS note, disruption.starts_on AS starts_on,
       disruption.ends_on AS ends_on, affected_hubs
ORDER BY disruption.active DESC, disruption.severity DESC, disruption.name ASC
"""

# ---------------------------------------------------------------------------
# Blast radius
#
# Start from one disruption and fan out to every container standing on it. The
# traversal is Disruption -> Hub <- Shipment, and the shipments it catches are
# not only the ones calling at the hub: `ROUTED_VIA` also records chokepoints a
# service transits without calling, so a Suez closure correctly catches a direct
# Nhava Sheva to Rotterdam sailing.
#
# This is the query a planner opens on a bad morning, and it is the one that
# makes the case for the graph most plainly: the same question against a
# relational schema means joining shipments to their route rows to hubs to the
# disruption's affected-hub rows, deduplicating shipments that touch several
# affected hubs at once, and doing it again for every rollup below.
# ---------------------------------------------------------------------------
BLAST_RADIUS = """
MATCH (disruption:Disruption {id: $id})-[affects:AFFECTS]->(hub:Hub)
WITH disruption,
     collect({
       code: hub.code, name: hub.name, city: hub.city, country: hub.country,
       region: hub.region, type: hub.type, lat: hub.lat, lon: hub.lon,
       impact_pct: affects.impact_pct
     }) AS affected_hubs,
     collect(hub.code) AS codes
OPTIONAL MATCH (shipment:Shipment)-[:ROUTED_VIA]->(touched:Hub)
WHERE touched.code IN codes AND shipment.status <> 'DELIVERED'
WITH disruption, affected_hubs, codes, collect(DISTINCT shipment) AS exposed
RETURN disruption.id AS id, disruption.name AS name, disruption.type AS type,
       disruption.severity AS severity, disruption.status AS status,
       disruption.active AS active, disruption.headline AS headline,
       disruption.note AS note, disruption.starts_on AS starts_on,
       disruption.ends_on AS ends_on,
       affected_hubs, codes AS affected_hub_codes,
       size(exposed) AS exposed_shipments,
       reduce(total = 0, s IN exposed | total + s.teu) AS exposed_teu,
       reduce(total = 0, s IN exposed | total + s.cargo_value_usd) AS exposed_cargo_value_usd,
       size([s IN exposed WHERE s.priority = 'CRITICAL']) AS exposed_critical
"""

# The shipments themselves, worst first. Four node labels in one pattern —
# disruption, hub, shipment, customer — plus the commodity and both endpoints.
EXPOSED_SHIPMENTS = """
MATCH (disruption:Disruption {id: $id})-[:AFFECTS]->(hub:Hub)<-[:ROUTED_VIA]-(shipment:Shipment)
WHERE shipment.status <> 'DELIVERED'
WITH shipment, collect(DISTINCT hub.code) AS blocked_at
MATCH (customer:Customer)-[:BOOKED]->(shipment)
MATCH (shipment)-[:CONTAINS]->(commodity:Commodity)
MATCH (shipment)-[:ORIGIN]->(origin:Hub)
MATCH (shipment)-[:DESTINATION]->(destination:Hub)
RETURN shipment.ref AS ref, shipment.teu AS teu, shipment.priority AS priority,
       shipment.status AS status, shipment.cargo_value_usd AS cargo_value_usd,
       shipment.deadline_days AS deadline_days,
       shipment.planned_transit_hours AS planned_transit_hours,
       shipment.booked_on AS booked_on,
       blocked_at,
       customer.id AS customer_id, customer.name AS customer_name,
       customer.segment AS customer_segment,
       commodity.sku AS commodity_sku, commodity.name AS commodity_name,
       commodity.category AS commodity_category, commodity.reefer AS commodity_reefer,
       commodity.shelf_life_days AS shelf_life_days,
       origin.code AS origin_code, origin.name AS origin_name,
       destination.code AS destination_code, destination.name AS destination_name
ORDER BY shipment.cargo_value_usd DESC
LIMIT $limit
"""

# Where the pain lands, by destination market.
EXPOSURE_BY_REGION = """
MATCH (disruption:Disruption {id: $id})-[:AFFECTS]->(:Hub)<-[:ROUTED_VIA]-(shipment:Shipment)
WHERE shipment.status <> 'DELIVERED'
WITH DISTINCT shipment
MATCH (shipment)-[:DESTINATION]->(:Hub)-[:LOCATED_IN]->(region:Region)
RETURN region.code AS code, region.name AS name,
       count(shipment) AS shipments,
       sum(shipment.teu) AS teu,
       sum(shipment.cargo_value_usd) AS cargo_value_usd
ORDER BY cargo_value_usd DESC
"""

# Which cargo types are caught, with perishables surfaced first — a week's delay
# means something very different to cut flowers than to machine tools.
EXPOSURE_BY_COMMODITY = """
MATCH (disruption:Disruption {id: $id})-[:AFFECTS]->(:Hub)<-[:ROUTED_VIA]-(shipment:Shipment)
WHERE shipment.status <> 'DELIVERED'
WITH DISTINCT shipment
MATCH (shipment)-[:CONTAINS]->(commodity:Commodity)
RETURN commodity.sku AS sku, commodity.name AS name, commodity.category AS category,
       commodity.reefer AS reefer, commodity.shelf_life_days AS shelf_life_days,
       count(shipment) AS shipments,
       sum(shipment.teu) AS teu,
       sum(shipment.cargo_value_usd) AS cargo_value_usd
ORDER BY (CASE WHEN commodity.shelf_life_days IS NULL THEN 1 ELSE 0 END) ASC,
         commodity.shelf_life_days ASC,
         cargo_value_usd DESC
"""

# Who to call, ordered by how much of their cargo is stuck.
EXPOSURE_BY_CUSTOMER = """
MATCH (disruption:Disruption {id: $id})-[:AFFECTS]->(:Hub)<-[:ROUTED_VIA]-(shipment:Shipment)
WHERE shipment.status <> 'DELIVERED'
WITH DISTINCT shipment
MATCH (customer:Customer)-[:BOOKED]->(shipment)
RETURN customer.id AS id, customer.name AS name, customer.segment AS segment,
       customer.region AS region,
       count(shipment) AS shipments,
       sum(shipment.teu) AS teu,
       sum(shipment.cargo_value_usd) AS cargo_value_usd
ORDER BY cargo_value_usd DESC
LIMIT $limit
"""

# The hubs a route search should avoid by default: everywhere a live disruption
# is doing material damage. `min_impact` is the dial — a 20% slowdown is a
# nuisance, at 50% or more the cargo genuinely may not move.
BLOCKED_HUB_CODES = """
MATCH (disruption:Disruption)-[affects:AFFECTS]->(hub:Hub)
WHERE disruption.active = true AND affects.impact_pct >= $min_impact
RETURN collect(DISTINCT hub.code) AS codes
"""
