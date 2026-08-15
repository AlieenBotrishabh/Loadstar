"""Shipment queries: the book of cargo currently moving across the network."""

from __future__ import annotations

LIST_SHIPMENTS = """
MATCH (customer:Customer)-[:BOOKED]->(shipment:Shipment)-[:CONTAINS]->(commodity:Commodity)
MATCH (shipment)-[:ORIGIN]->(origin:Hub)
MATCH (shipment)-[:DESTINATION]->(destination:Hub)
WHERE ($status IS NULL OR shipment.status = $status)
  AND ($priority IS NULL OR shipment.priority = $priority)
  AND ($origin IS NULL OR origin.code = $origin)
  AND ($destination IS NULL OR destination.code = $destination)
  AND ($at_risk IS NULL OR shipment.at_risk = $at_risk)
  AND ($search IS NULL OR
       toLower(shipment.ref) CONTAINS toLower($search) OR
       toLower(customer.name) CONTAINS toLower($search) OR
       toLower(commodity.name) CONTAINS toLower($search))
RETURN shipment.ref AS ref, shipment.teu AS teu, shipment.priority AS priority,
       shipment.status AS status, shipment.at_risk AS at_risk,
       shipment.booked_on AS booked_on, shipment.deadline_days AS deadline_days,
       shipment.hops AS hops,
       shipment.planned_transit_hours AS planned_transit_hours,
       shipment.planned_cost_usd_per_teu AS planned_cost_usd_per_teu,
       shipment.planned_co2_kg_per_teu AS planned_co2_kg_per_teu,
       shipment.cargo_value_usd AS cargo_value_usd,
       customer.id AS customer_id, customer.name AS customer_name,
       commodity.sku AS commodity_sku, commodity.name AS commodity_name,
       commodity.category AS commodity_category,
       origin.code AS origin_code, origin.name AS origin_name, origin.country AS origin_country,
       destination.code AS destination_code, destination.name AS destination_name,
       destination.country AS destination_country
ORDER BY shipment.at_risk DESC, shipment.cargo_value_usd DESC
SKIP $skip
LIMIT $limit
"""

COUNT_SHIPMENTS = """
MATCH (customer:Customer)-[:BOOKED]->(shipment:Shipment)-[:CONTAINS]->(commodity:Commodity)
MATCH (shipment)-[:ORIGIN]->(origin:Hub)
MATCH (shipment)-[:DESTINATION]->(destination:Hub)
WHERE ($status IS NULL OR shipment.status = $status)
  AND ($priority IS NULL OR shipment.priority = $priority)
  AND ($origin IS NULL OR origin.code = $origin)
  AND ($destination IS NULL OR destination.code = $destination)
  AND ($at_risk IS NULL OR shipment.at_risk = $at_risk)
  AND ($search IS NULL OR
       toLower(shipment.ref) CONTAINS toLower($search) OR
       toLower(customer.name) CONTAINS toLower($search) OR
       toLower(commodity.name) CONTAINS toLower($search))
RETURN count(shipment) AS total
"""

# One shipment in full, including its planned route in order and any live
# disruption sitting on that route. `ROUTED_VIA` rows with sequence -1 are the
# chokepoints the service transits without calling, so they are reported
# separately rather than inserted into the itinerary.
GET_SHIPMENT = """
MATCH (customer:Customer)-[:BOOKED]->(shipment:Shipment {ref: $ref})
MATCH (shipment)-[:CONTAINS]->(commodity:Commodity)
MATCH (shipment)-[:ORIGIN]->(origin:Hub)
MATCH (shipment)-[:DESTINATION]->(destination:Hub)
OPTIONAL MATCH (shipment)-[hop:ROUTED_VIA]->(stop:Hub)
WHERE hop.transits_only = false
WITH shipment, customer, commodity, origin, destination,
     collect({
       sequence: hop.sequence, code: stop.code, name: stop.name, city: stop.city,
       country: stop.country, region: stop.region, type: stop.type,
       lat: stop.lat, lon: stop.lon
     }) AS itinerary
OPTIONAL MATCH (shipment)-[transit:ROUTED_VIA]->(chokepoint:Hub)
WHERE transit.transits_only = true
WITH shipment, customer, commodity, origin, destination, itinerary,
     collect({code: chokepoint.code, name: chokepoint.name, type: chokepoint.type,
              lat: chokepoint.lat, lon: chokepoint.lon}) AS transits
OPTIONAL MATCH (shipment)-[:ROUTED_VIA]->(exposed:Hub)<-[affects:AFFECTS]-(disruption:Disruption)
WHERE disruption.active = true
WITH shipment, customer, commodity, origin, destination, itinerary, transits,
     collect(DISTINCT {
       id: disruption.id, name: disruption.name, type: disruption.type,
       severity: disruption.severity, headline: disruption.headline,
       hub_code: exposed.code, hub_name: exposed.name, impact_pct: affects.impact_pct
     }) AS disruptions
RETURN shipment.ref AS ref, shipment.teu AS teu, shipment.priority AS priority,
       shipment.status AS status, shipment.at_risk AS at_risk,
       shipment.booked_on AS booked_on, shipment.deadline_days AS deadline_days,
       shipment.hops AS hops,
       shipment.planned_transit_hours AS planned_transit_hours,
       shipment.planned_cost_usd_per_teu AS planned_cost_usd_per_teu,
       shipment.planned_co2_kg_per_teu AS planned_co2_kg_per_teu,
       shipment.cargo_value_usd AS cargo_value_usd,
       customer.id AS customer_id, customer.name AS customer_name,
       customer.segment AS customer_segment, customer.region AS customer_region,
       commodity.sku AS commodity_sku, commodity.name AS commodity_name,
       commodity.category AS commodity_category, commodity.reefer AS commodity_reefer,
       commodity.hazmat AS commodity_hazmat, commodity.shelf_life_days AS shelf_life_days,
       origin.code AS origin_code, origin.name AS origin_name,
       destination.code AS destination_code, destination.name AS destination_name,
       itinerary, transits, disruptions
"""

SHIPMENT_FACETS = """
MATCH (shipment:Shipment)
RETURN collect(DISTINCT shipment.status) AS statuses,
       collect(DISTINCT shipment.priority) AS priorities,
       count(shipment) AS total
"""
