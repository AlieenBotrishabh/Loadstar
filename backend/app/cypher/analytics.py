"""Network-wide analytics for the insights page."""

from __future__ import annotations

# ---------------------------------------------------------------------------
# Fragile hubs
#
# Ranks hubs by how much live cargo depends on them relative to how many onward
# options exist from them. A hub carrying a lot of value with only two onward
# services is a far worse place for something to go wrong than a busier hub with
# twenty. Concentration of dependency is a shape you can only see by looking at
# the edges, which is the whole argument for storing this as a graph.
# ---------------------------------------------------------------------------
FRAGILE_HUBS = """
MATCH (shipment:Shipment)-[:ROUTED_VIA]->(hub:Hub)
WHERE shipment.status <> 'DELIVERED'
WITH hub,
     count(shipment) AS live_shipments,
     sum(shipment.teu) AS live_teu,
     sum(shipment.cargo_value_usd) AS cargo_value_usd
OPTIONAL MATCH (hub)-[onward:LEG]->(next:Hub)
WITH hub, live_shipments, live_teu, cargo_value_usd,
     count(onward) AS onward_legs,
     count(DISTINCT next) AS onward_hubs
OPTIONAL MATCH (disruption:Disruption)-[:AFFECTS]->(hub)
WHERE disruption.active = true
WITH hub, live_shipments, live_teu, cargo_value_usd, onward_legs, onward_hubs,
     count(disruption) AS active_disruptions
RETURN hub.code AS code, hub.name AS name, hub.city AS city, hub.country AS country,
       hub.region AS region, hub.type AS type, hub.lat AS lat, hub.lon AS lon,
       live_shipments, live_teu, cargo_value_usd, onward_legs, onward_hubs,
       active_disruptions,
       round(toFloat(cargo_value_usd) / (onward_hubs + 1)) AS fragility_score
ORDER BY fragility_score DESC
LIMIT $limit
"""

# ---------------------------------------------------------------------------
# Consolidation candidates
#
# Two live bookings heading for the same port that already share most of their
# route, with a combined volume that still fits one slot. Merging them saves a
# lifting and a booking fee.
#
# The pattern reads as one sentence — two shipments meeting at a destination,
# then meeting again at hubs along the way — and the "already share most of
# their route" part is the bit a relational schema makes painful: it is a count
# of the intersection of two variable-length paths.
# ---------------------------------------------------------------------------
COLOAD_CANDIDATES = """
MATCH (first:Shipment)-[:DESTINATION]->(destination:Hub)<-[:DESTINATION]-(second:Shipment)
WHERE first.ref < second.ref
  AND first.status IN ['PLANNED', 'IN_TRANSIT', 'AT_RISK']
  AND second.status IN ['PLANNED', 'IN_TRANSIT', 'AT_RISK']
  AND first.teu + second.teu <= $max_combined_teu
MATCH (first)-[:ROUTED_VIA]->(shared:Hub)<-[:ROUTED_VIA]-(second)
WITH first, second, destination,
     count(DISTINCT shared) AS shared_hubs,
     collect(DISTINCT shared.code) AS shared_hub_codes
WHERE shared_hubs >= $min_shared_hubs
MATCH (first)-[:ORIGIN]->(first_origin:Hub)
MATCH (second)-[:ORIGIN]->(second_origin:Hub)
RETURN first.ref AS first_ref, first.teu AS first_teu, first.priority AS first_priority,
       first_origin.code AS first_origin, first.cargo_value_usd AS first_value,
       second.ref AS second_ref, second.teu AS second_teu, second.priority AS second_priority,
       second_origin.code AS second_origin, second.cargo_value_usd AS second_value,
       destination.code AS destination_code, destination.name AS destination_name,
       first.teu + second.teu AS combined_teu,
       shared_hubs, shared_hub_codes
ORDER BY shared_hubs DESC, combined_teu DESC
LIMIT $limit
"""

CARRIER_PERFORMANCE = """
MATCH (carrier:Carrier)
OPTIONAL MATCH (carrier)-[:SERVES]->(hub:Hub)
WITH carrier, count(DISTINCT hub) AS hubs_served
OPTIONAL MATCH ()-[leg:LEG]->()
WHERE leg.carrier = carrier.code
WITH carrier, hubs_served,
     count(leg) AS legs,
     avg(leg.reliability) AS avg_leg_reliability,
     avg(leg.cost_usd_per_teu) AS avg_cost_usd_per_teu,
     sum(leg.distance_km) AS network_km,
     collect(DISTINCT leg.corridor) AS corridors
RETURN carrier.code AS code, carrier.name AS name, carrier.mode AS mode,
       carrier.hq_country AS hq_country, carrier.reliability AS stated_reliability,
       carrier.founded AS founded,
       hubs_served, legs,
       round(coalesce(avg_leg_reliability, 0) * 1000) / 1000 AS avg_leg_reliability,
       round(coalesce(avg_cost_usd_per_teu, 0)) AS avg_cost_usd_per_teu,
       round(coalesce(network_km, 0)) AS network_km,
       corridors[0..6] AS corridors
ORDER BY legs DESC
"""

# Where the volume actually flows, region to region. Two hops out from every
# shipment to the regions its endpoints sit in.
TRADE_FLOWS = """
MATCH (shipment:Shipment)-[:ORIGIN]->(:Hub)-[:LOCATED_IN]->(source:Region)
MATCH (shipment)-[:DESTINATION]->(:Hub)-[:LOCATED_IN]->(target:Region)
WHERE source.code <> target.code
RETURN source.code AS from_code, source.name AS from_name,
       target.code AS to_code, target.name AS to_name,
       count(shipment) AS shipments,
       sum(shipment.teu) AS teu,
       sum(shipment.cargo_value_usd) AS cargo_value_usd
ORDER BY teu DESC
LIMIT $limit
"""

MODE_SPLIT = """
MATCH ()-[leg:LEG]->()
RETURN leg.mode AS mode,
       count(*) AS legs,
       round(avg(leg.cost_usd_per_teu)) AS avg_cost_usd_per_teu,
       round(avg(leg.transit_hours) * 10) / 10 AS avg_transit_hours,
       round(avg(leg.co2_kg_per_teu)) AS avg_co2_kg_per_teu,
       round(avg(leg.reliability) * 1000) / 1000 AS avg_reliability,
       round(avg(leg.distance_km)) AS avg_distance_km
ORDER BY legs DESC
"""
