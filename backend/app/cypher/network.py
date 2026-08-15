"""Queries that describe the network itself: hubs, legs, carriers, regions."""

from __future__ import annotations

# Every hub, with its live disruption exposure and how connected it is. This
# feeds both the globe and the explorer list, so it carries enough to render a
# card without a follow-up request per hub.
LIST_HUBS = """
MATCH (hub:Hub)
WHERE ($region IS NULL OR hub.region = $region)
  AND ($type IS NULL OR hub.type = $type)
  AND ($search IS NULL OR
       toLower(hub.name) CONTAINS toLower($search) OR
       toLower(hub.city) CONTAINS toLower($search) OR
       toLower(hub.code) CONTAINS toLower($search))
OPTIONAL MATCH (hub)-[out:LEG]->()
WITH hub, count(out) AS outbound_legs
OPTIONAL MATCH ()-[incoming:LEG]->(hub)
WITH hub, outbound_legs, count(incoming) AS inbound_legs
OPTIONAL MATCH (disruption:Disruption)-[affects:AFFECTS]->(hub)
WHERE disruption.active
WITH hub, outbound_legs, inbound_legs,
     collect({id: disruption.id, name: disruption.name, type: disruption.type,
              severity: disruption.severity, impact_pct: affects.impact_pct}) AS disruptions
RETURN hub.code AS code, hub.name AS name, hub.city AS city, hub.country AS country,
       hub.region AS region, hub.type AS type, hub.lat AS lat, hub.lon AS lon,
       hub.reefer AS reefer, hub.hazmat_cleared AS hazmat_cleared,
       hub.capacity_teu_week AS capacity_teu_week,
       outbound_legs, inbound_legs, disruptions
ORDER BY hub.capacity_teu_week DESC, hub.name ASC
"""

# One hub in full: its services in both directions, the carriers calling there,
# what is currently disrupting it, and the live cargo standing on it.
GET_HUB = """
MATCH (hub:Hub {code: $code})
OPTIONAL MATCH (hub)-[out:LEG]->(onward:Hub)
WITH hub, collect({
       direction: 'outbound', mode: out.mode, carrier: out.carrier, service: out.service,
       corridor: out.corridor, hub_code: onward.code, hub_name: onward.name,
       hub_country: onward.country, lat: onward.lat, lon: onward.lon,
       distance_km: out.distance_km, transit_hours: out.transit_hours,
       cost_usd_per_teu: out.cost_usd_per_teu, co2_kg_per_teu: out.co2_kg_per_teu,
       capacity_teu: out.capacity_teu, departures_per_week: out.departures_per_week,
       reliability: out.reliability, via: out.via
     }) AS outbound
OPTIONAL MATCH (upstream:Hub)-[incoming:LEG]->(hub)
WITH hub, outbound, collect({
       direction: 'inbound', mode: incoming.mode, carrier: incoming.carrier,
       service: incoming.service, corridor: incoming.corridor, hub_code: upstream.code,
       hub_name: upstream.name, hub_country: upstream.country,
       lat: upstream.lat, lon: upstream.lon,
       distance_km: incoming.distance_km, transit_hours: incoming.transit_hours,
       cost_usd_per_teu: incoming.cost_usd_per_teu, co2_kg_per_teu: incoming.co2_kg_per_teu,
       capacity_teu: incoming.capacity_teu, departures_per_week: incoming.departures_per_week,
       reliability: incoming.reliability, via: incoming.via
     }) AS inbound
OPTIONAL MATCH (carrier:Carrier)-[:SERVES]->(hub)
WITH hub, outbound, inbound,
     collect({code: carrier.code, name: carrier.name, mode: carrier.mode,
              reliability: carrier.reliability}) AS carriers
OPTIONAL MATCH (disruption:Disruption)-[affects:AFFECTS]->(hub)
WITH hub, outbound, inbound, carriers,
     collect({id: disruption.id, name: disruption.name, type: disruption.type,
              severity: disruption.severity, status: disruption.status,
              active: disruption.active, headline: disruption.headline,
              starts_on: disruption.starts_on, ends_on: disruption.ends_on,
              impact_pct: affects.impact_pct}) AS disruptions
OPTIONAL MATCH (shipment:Shipment)-[:ROUTED_VIA]->(hub)
WHERE shipment.status <> 'DELIVERED'
WITH hub, outbound, inbound, carriers, disruptions,
     count(shipment) AS live_shipments,
     sum(shipment.teu) AS live_teu,
     sum(shipment.cargo_value_usd) AS live_cargo_value_usd
RETURN hub.code AS code, hub.name AS name, hub.city AS city, hub.country AS country,
       hub.region AS region, hub.type AS type, hub.lat AS lat, hub.lon AS lon,
       hub.reefer AS reefer, hub.hazmat_cleared AS hazmat_cleared,
       hub.capacity_teu_week AS capacity_teu_week,
       outbound, inbound, carriers, disruptions,
       live_shipments, coalesce(live_teu, 0) AS live_teu,
       coalesce(live_cargo_value_usd, 0) AS live_cargo_value_usd
"""

# The full edge list for the globe. Capped, and ordered so that if the cap bites
# it drops the least significant services rather than an arbitrary slice.
LIST_LEGS = """
MATCH (origin:Hub)-[leg:LEG]->(destination:Hub)
WHERE ($mode IS NULL OR leg.mode = $mode)
  AND ($corridor IS NULL OR leg.corridor = $corridor)
RETURN origin.code AS from_code, origin.lat AS from_lat, origin.lon AS from_lon,
       destination.code AS to_code, destination.lat AS to_lat, destination.lon AS to_lon,
       leg.mode AS mode, leg.carrier AS carrier, leg.service AS service,
       leg.corridor AS corridor, leg.service_kind AS service_kind, leg.via AS via,
       leg.distance_km AS distance_km, leg.transit_hours AS transit_hours,
       leg.cost_usd_per_teu AS cost_usd_per_teu, leg.co2_kg_per_teu AS co2_kg_per_teu,
       leg.capacity_teu AS capacity_teu, leg.reliability AS reliability
ORDER BY leg.capacity_teu DESC
LIMIT $limit
"""

# Cheap existence check, so a typo in a hub code produces a 404 that names the
# offending code rather than an empty route list the user has to interpret.
HUBS_EXIST = """
UNWIND $codes AS code
MATCH (hub:Hub {code: code})
RETURN collect(hub.code) AS found
"""

LIST_REGIONS = """
MATCH (region:Region)<-[:LOCATED_IN]-(hub:Hub)
RETURN region.code AS code, region.name AS name, count(hub) AS hubs
ORDER BY region.name
"""

LIST_CORRIDORS = """
MATCH ()-[leg:LEG]->()
RETURN leg.corridor AS corridor, count(*) AS legs, avg(leg.distance_km) AS avg_distance_km
ORDER BY legs DESC
"""

# The counters on the landing page. Written as a chain of aggregations rather
# than several MATCHes in one scope, which would build a cartesian product of
# hubs by legs by shipments and take the free tier down with it.
NETWORK_STATS = """
MATCH (hub:Hub)
WITH count(hub) AS hubs
MATCH ()-[leg:LEG]->()
WITH hubs, count(leg) AS legs, sum(leg.distance_km) AS network_km
MATCH (carrier:Carrier)
WITH hubs, legs, network_km, count(carrier) AS carriers
MATCH (shipment:Shipment)
WITH hubs, legs, network_km, carriers,
     count(shipment) AS shipments,
     sum(shipment.teu) AS teu,
     sum(shipment.cargo_value_usd) AS cargo_value_usd,
     sum(CASE WHEN shipment.status <> 'DELIVERED' THEN 1 ELSE 0 END) AS live_shipments,
     sum(CASE WHEN shipment.at_risk AND shipment.status <> 'DELIVERED' THEN 1 ELSE 0 END) AS at_risk
MATCH (disruption:Disruption)
RETURN hubs, legs, round(network_km) AS network_km, carriers, shipments, teu,
       cargo_value_usd, live_shipments, at_risk,
       count(disruption) AS disruptions,
       sum(CASE WHEN disruption.active THEN 1 ELSE 0 END) AS active_disruptions
"""
