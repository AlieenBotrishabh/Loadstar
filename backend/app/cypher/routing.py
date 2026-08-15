"""Route planning queries — the multi-hop traversals at the heart of the app."""

from __future__ import annotations

# The hop ceiling baked into the pattern. Callers ask for fewer via $max_hops;
# they cannot ask for more, which is deliberate — this is the guard rail that
# stops a request from asking a 0.5 vCPU instance to enumerate the network.
MAX_SUPPORTED_HOPS = 4

# ---------------------------------------------------------------------------
# A portability note that shapes every query in this file.
#
# Neo4j lets you bind a variable directly to a variable-length pattern and treat
# it as a list of relationships:
#
#     MATCH path = (a)-[legs:LEG*1..4]->(b)  WHERE all(leg IN legs WHERE ...)
#
# CognoDB does not. There, `legs` binds to a Path, and every list function
# applied to it fails with "requires list, got *types.Path". The portable form
# is to bind only the path and take the lists from it explicitly:
#
#     MATCH path = (a)-[:LEG*1..4]->(b)
#     WITH path, nodes(path) AS route_hubs, relationships(path) AS legs
#     WHERE all(leg IN legs WHERE ...)
#
# `nodes()` and `relationships()` both return real lists on both engines, so
# this shape works everywhere and costs nothing. It also reads better: the
# expensive path filter (`length(path) <= $max_hops`) now runs before the list
# predicates rather than alongside them.
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# 1. Route search
#
# Find every way to get a container from A to B in at most four legs, cost the
# whole journey up, and rank the options by what this shipper actually cares
# about. This is the query the relational version of this app would have hated:
# the filters apply to the *path* (does every leg have capacity, does every port
# of call handle reefer cargo), not to any individual row, and the cost is an
# accumulation along an unknown number of joins.
#
# Note the second predicate. A mainline sailing from Nhava Sheva to Rotterdam is
# a single LEG that never calls in Egypt, but it transits Suez, recorded in
# `leg.via`. Blocking the canal has to break that leg even though the canal is
# not on the path — which is exactly the kind of relationship a table of legs
# with an origin and destination column cannot express.
# ---------------------------------------------------------------------------
SEARCH_ROUTES = """
MATCH path = (origin:Hub {code: $origin})-[:LEG*1..4]->(destination:Hub {code: $destination})
WHERE length(path) <= $max_hops
WITH path, nodes(path) AS route_hubs, relationships(path) AS legs
WHERE none(hub IN route_hubs WHERE hub.code IN $blocked_hubs)
  AND none(leg IN legs WHERE any(waypoint IN leg.via WHERE waypoint IN $blocked_hubs))
  AND all(leg IN legs WHERE leg.mode IN $modes AND leg.capacity_teu >= $teu)
  AND ($needs_reefer = false OR
       all(hub IN route_hubs WHERE hub.type = 'CANAL' OR hub.reefer))
  AND ($needs_hazmat = false OR
       all(hub IN route_hubs WHERE hub.type = 'CANAL' OR hub.hazmat_cleared))
WITH route_hubs, legs,
     reduce(total = 0.0, leg IN legs | total + leg.cost_usd_per_teu) AS cost_usd_per_teu,
     reduce(total = 0.0, leg IN legs | total + leg.transit_hours) AS transit_hours,
     reduce(total = 0.0, leg IN legs | total + leg.co2_kg_per_teu) AS co2_kg_per_teu,
     reduce(total = 0.0, leg IN legs | total + leg.distance_km) AS distance_km,
     reduce(total = 1.0, leg IN legs | total * leg.reliability) AS reliability
WITH route_hubs, legs, cost_usd_per_teu, transit_hours, co2_kg_per_teu, distance_km, reliability,
       $weight_cost * (cost_usd_per_teu / 1000.0)
     + $weight_time * (transit_hours / 240.0)
     + $weight_co2 * (co2_kg_per_teu / 2000.0)
     + $weight_reliability * (1.0 - reliability) AS score
RETURN
  [hub IN route_hubs | {
     code: hub.code, name: hub.name, city: hub.city, country: hub.country,
     region: hub.region, type: hub.type, lat: hub.lat, lon: hub.lon
  }] AS hubs,
  [index IN range(0, size(legs) - 1) | {
     sequence: index,
     from: startNode(legs[index]).code,
     to: endNode(legs[index]).code,
     mode: legs[index].mode,
     carrier: legs[index].carrier,
     service: legs[index].service,
     corridor: legs[index].corridor,
     via: legs[index].via,
     distance_km: legs[index].distance_km,
     transit_hours: legs[index].transit_hours,
     cost_usd_per_teu: legs[index].cost_usd_per_teu,
     co2_kg_per_teu: legs[index].co2_kg_per_teu,
     capacity_teu: legs[index].capacity_teu,
     departures_per_week: legs[index].departures_per_week,
     reliability: legs[index].reliability
  }] AS legs,
  size(legs) AS hops,
  round(cost_usd_per_teu * 100) / 100 AS cost_usd_per_teu,
  round(transit_hours * 10) / 10 AS transit_hours,
  round(co2_kg_per_teu * 10) / 10 AS co2_kg_per_teu,
  round(distance_km) AS distance_km,
  round(reliability * 1000) / 1000 AS reliability,
  round(score * 10000) / 10000 AS score
ORDER BY score ASC
LIMIT $limit
"""

# ---------------------------------------------------------------------------
# 2. Chokepoint detection
#
# Of all the ways to get from A to B, which hubs does *every single one* pass
# through? Those are the single points of failure: no amount of rerouting avoids
# them, so a closure there strands the lane outright.
#
# This is the query that has no comfortable relational shape. It is not a filter
# over paths, it is an intersection across the set of all paths — you have to
# enumerate every route first, then ask which members are common to all of them.
# In SQL that means materialising a recursive CTE of every route as a row set and
# then doing a group-by with a count matched against the total route count, which
# is both awkward to write and punishing to run.
#
# `count(DISTINCT idx)` counts *routes* containing the hub, not appearances, so a
# hub listed twice on one route still counts once.
# ---------------------------------------------------------------------------
FIND_CHOKEPOINTS = """
MATCH path = (origin:Hub {code: $origin})-[:LEG*1..4]->(destination:Hub {code: $destination})
WHERE length(path) <= $max_hops
WITH nodes(path) AS route_hubs, relationships(path) AS legs
WHERE all(leg IN legs WHERE leg.mode IN $modes)
WITH [hub IN route_hubs[1..-1] | hub.code] AS calls,
     reduce(waypoints = [], leg IN legs | waypoints + leg.via) AS transits
WITH [code IN calls + transits WHERE NOT code IN [$origin, $destination]] AS touched
WITH collect(touched) AS routes
WITH routes, size(routes) AS route_count
UNWIND range(0, route_count - 1) AS idx
UNWIND routes[idx] AS hub_code
WITH route_count, hub_code, count(DISTINCT idx) AS routes_using
WHERE routes_using = route_count AND route_count > 1
MATCH (hub:Hub {code: hub_code})
RETURN hub.code AS code, hub.name AS name, hub.city AS city, hub.country AS country,
       hub.type AS type, hub.region AS region, hub.lat AS lat, hub.lon AS lon,
       route_count AS total_routes, routes_using AS routes_using
ORDER BY hub.name
"""

# How many distinct routes exist at all — the denominator the UI shows beside
# the chokepoint list, and the way it distinguishes "one fragile lane" from
# "no route exists".
COUNT_ROUTES = """
MATCH path = (origin:Hub {code: $origin})-[:LEG*1..4]->(destination:Hub {code: $destination})
WHERE length(path) <= $max_hops
WITH path, relationships(path) AS legs
WHERE all(leg IN legs WHERE leg.mode IN $modes)
RETURN count(path) AS total_routes, min(length(path)) AS fewest_hops
"""

# ---------------------------------------------------------------------------
# 3. Reachability frontier
#
# Everything within N legs of a hub, with the fewest legs needed to get there.
# Drives the globe's arc animation when a hub is selected, and answers "what can
# I actually serve out of this port" without a route search per destination.
# ---------------------------------------------------------------------------
REACHABLE_FROM = """
MATCH path = (origin:Hub {code: $origin})-[:LEG*1..3]->(reached:Hub)
WHERE length(path) <= $max_hops AND reached.code <> $origin
WITH path, reached, relationships(path) AS legs
WHERE all(leg IN legs WHERE leg.mode IN $modes)
WITH reached, min(length(path)) AS hops
RETURN reached.code AS code, reached.name AS name, reached.city AS city,
       reached.country AS country, reached.region AS region, reached.type AS type,
       reached.lat AS lat, reached.lon AS lon, hops
ORDER BY hops ASC, reached.name ASC
LIMIT $limit
"""
