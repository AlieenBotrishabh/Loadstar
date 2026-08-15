# Loadstar

**Disruption-aware freight routing on a graph database.**

Ports and terminals are nodes; sailings, flights and rail services are relationships. Plan a
container across the network, close a chokepoint, and watch the reroute price itself.

Built for the Wexa AI take-home assignment on **CognoDB** — openCypher over Bolt, reached with the
official Neo4j Python driver.

| | |
|---|---|
| **Live demo** | https://loadstar-nine.vercel.app/ |
| **API docs** | https://loadstar-inza.onrender.com/docs |
| **Screen recording** | https://drive.google.com/file/d/1nYCOtmzfylu_CIulLWKuZKfK4kcsmTop/view?usp=sharing |
| **Stack** | React + TypeScript · FastAPI + Python 3.12 · CognoDB (Bolt 5.x) |

---

## The problem

A logistics planner's worst morning starts with a message like *"the Suez is closed."* The questions
that follow are all the same shape:

- What is the best way to move this container from Nhava Sheva to Rotterdam — cheapest, fastest,
  greenest, or most likely to actually arrive?
- The canal just shut. **Which of my containers are standing behind it, whose are they, and what is
  in them?**
- If I reroute, what does it cost? How many extra days, dollars per TEU, tonnes of CO₂?
- And the question nobody asks until it is too late: **where is the network fragile?** Which hubs
  sit on *every* route between two points, so that no amount of rerouting avoids them?

Loadstar answers all four, against a network of 85 real ports, airports, rail and inland terminals
connected by 448 real services.

## Why a graph database?

Every question above is a question about **connections**, not rows. Three of them have no
comfortable relational shape at all.

**1. Routing is a traversal, not a join.**

> *"Cheapest route with at most four transhipments, avoiding these three ports, where every leg has
> capacity for 12 TEU and every port of call can plug in a reefer container."*

In Cypher that is one `MATCH` with a `reduce`:

```cypher
MATCH path = (origin:Hub {code: $origin})-[:LEG*1..4]->(destination:Hub {code: $destination})
WHERE length(path) <= $max_hops
WITH path, nodes(path) AS route_hubs, relationships(path) AS legs
WHERE none(hub IN route_hubs WHERE hub.code IN $blocked_hubs)
  AND all(leg IN legs WHERE leg.capacity_teu >= $teu)
WITH route_hubs, reduce(total = 0.0, leg IN legs | total + leg.cost_usd_per_teu) AS cost
RETURN [hub IN route_hubs | hub.code] AS route, cost ORDER BY cost LIMIT 10
```

In SQL it is a recursive CTE that re-joins the legs table once per hop, materialises every partial
path as a row, and *still* cannot easily reject a candidate on a property of the whole path — "every
port of call handles reefer" is a predicate over a variable-length set, not over a row.

**2. Chokepoint detection is an intersection across all paths.**

Asking *which hubs appear on **every** viable route between A and B* means enumerating all routes
first, then intersecting them. There is no join that does this gracefully. In Cypher it is
`collect()` the paths, `UNWIND` them with an index, and keep the hubs whose distinct-route count
equals the total. That query is the difference between "this lane has three options" and "this lane
has three options that all die at the same port."

**3. Exposure follows relationships a table cannot express.**

A mainline sailing from Nhava Sheva to Rotterdam is a *single* service. It never calls at an
Egyptian port — but it transits Suez. Loadstar records that on the relationship:

```cypher
(:Hub)-[:LEG {via: ['DJJIB', 'EGSUZ', 'EGPSD', 'MAPTM'], ...}]->(:Hub)
```

Closing the canal therefore breaks that sailing, even though the canal is not on the path. A legs
table with `origin_id` and `destination_id` columns has nowhere to put that fact. This one property
does double duty: it also makes the leg's **distance** honest, because a great-circle line from
Shanghai to Rotterdam runs across Siberia, which no ship has ever managed.

**4. And the ordinary things stay ordinary.** Simulating a closure costs one changed *parameter* —
`$blocked_hubs` — not a schema migration or a second copy of the data. The before/after comparison
in the simulator is literally the same query run twice.

> Honest counterpoint: a well-tuned relational schema could answer question 1 with enough effort,
> and the dataset here is small enough that raw performance is not the argument. The argument is
> that these queries are *readable* as graph traversals and *unmaintainable* as recursive SQL — and
> that questions 2 and 3 barely translate at all.

---

## The data model

```mermaid
graph LR
  CUS[Customer<br/>id · name · segment]
  SHP[Shipment<br/>ref · teu · priority · status]
  CMD[Commodity<br/>sku · reefer · hazmat]
  HUB[Hub<br/>code · lat/lon · type · reefer]
  REG[Region<br/>code · name]
  CAR[Carrier<br/>code · mode · reliability]
  DSR[Disruption<br/>id · type · severity · active]

  CUS -->|BOOKED| SHP
  SHP -->|CONTAINS teu| CMD
  SHP -->|ORIGIN| HUB
  SHP -->|DESTINATION| HUB
  SHP -->|ROUTED_VIA sequence| HUB
  HUB -->|LOCATED_IN| REG
  CAR -->|SERVES| HUB
  DSR -->|AFFECTS impact_pct| HUB
  HUB -->|"LEG · mode, carrier, transit_hours,<br/>cost_usd_per_teu, co2_kg_per_teu,<br/>capacity_teu, reliability, via[]"| HUB
```

**Nodes** — `Hub` (85), `Carrier` (15), `Commodity` (20), `Customer` (150), `Shipment` (600),
`Disruption` (10), `Region` (11) — 891 in total.
**Relationships** — `LEG` (448), `ROUTED_VIA` (3,031), `ORIGIN` (600), `DESTINATION` (600),
`CONTAINS` (600), `BOOKED` (600), `SERVES` (399), `LOCATED_IN` (85), `AFFECTS` (25) — 6,388 in
total. Sized deliberately for the free c0 tier (0.5 vCPU, 256 MB RAM).

### Four modelling decisions worth defending

**`LEG` is a relationship, not a node.** That is the entire reason `-[:LEG*1..4]->` works. Reifying
a leg into its own node would double every hop — a four-leg route would need an eight-hop pattern —
and buy nothing.

**Carrier is denormalised onto the leg.** Cypher cannot attach a relationship to a relationship, and
per-leg carrier filtering has to live inside the traversal predicate. `Carrier-[:SERVES]->Hub` is
kept alongside for carrier-level questions.

**`ROUTED_VIA` carries a `sequence`.** Each shipment's planned path is stored in order, which turns
"who is affected by this disruption" into a two-hop pattern instead of recomputing 600 routes.
Chokepoints a service transits without calling are stored on the same relationship with
`sequence: -1` and `transits_only: true`, so the itinerary stays clean while exposure stays correct.

**Capability is checked where cargo is handled.** A reefer container needs plugs at every port of
call — but a canal lifts nothing, so `CANAL` hubs are exempt:
`all(hub IN nodes(path) WHERE hub.type = 'CANAL' OR hub.reefer)`.

---

## The queries

All eleven headline queries are browsable in the app at **`/model`**, served live from
`/api/meta/queries` — the page reads the Cypher off the query modules at request time, so what it
shows is what the service runs. They live in [`backend/app/cypher/`](backend/app/cypher/).

| Query | Hops | What it does |
|---|---|---|
| `SEARCH_ROUTES` | 1–4 | Ranks every route by cost, time, CO₂ or reliability, accumulated with `reduce` |
| `COUNT_ROUTES` | 1–4 | How many distinct routes a lane has at all |
| `FIND_CHOKEPOINTS` | 1–4 | Hubs present on *every* viable route between a pair |
| `BLAST_RADIUS` | 2 | Every container standing behind one disruption |
| `EXPOSED_SHIPMENTS` | 4 | Those bookings with their customer and commodity |
| `EXPOSURE_BY_REGION` | 4 | Where the stranded cargo was heading |
| `FRAGILE_HUBS` | 1–2 | Cargo value at stake ÷ onward options |
| `COLOAD_CANDIDATES` | 2–3 | Live bookings that could travel as one |
| `TRADE_FLOWS` | 2 | Volume between world regions |

**Parameterisation.** There is not one f-string, `.format()` or `+` in a query anywhere in this
codebase. Every value crosses the wire as a driver parameter — the only safe way to accept user
input, and what lets the database cache one execution plan per statement instead of recompiling for
every origin/destination pair. This is [enforced by tests](backend/tests/test_cypher_safety.py)
rather than promised in prose.

One consequence worth flagging: **Cypher does not accept a parameter as a variable-length upper
bound.** `*1..$max_hops` is a syntax error, and the easy fix — building the string — is exactly what
must not happen. So the pattern keeps a literal `*1..4` ceiling and the caller's hop limit is
applied by a parameterised predicate:

```cypher
MATCH path = (origin:Hub {code: $origin})-[:LEG*1..4]->(destination:Hub {code: $destination})
WHERE length(path) <= $max_hops   -- the user's limit, as a parameter
```

### Two things CognoDB does differently from Neo4j

Both were found by running against a live instance, not by reading docs, and both are worth knowing
before you write a traversal against it.

**1. You cannot bind a variable to a variable-length pattern.** This is the spelling every Neo4j
example uses:

```cypher
MATCH path = (a)-[legs:LEG*1..4]->(b)
WHERE all(leg IN legs WHERE leg.capacity_teu >= $teu)   -- fails on CognoDB
```

There, `legs` binds to a **Path**, not a list of relationships, and every list function applied to
it fails at runtime with `all() requires list, got *types.Path`. The portable form binds only the
path and takes its lists explicitly — `nodes()` and `relationships()` both return real lists on both
engines:

```cypher
MATCH path = (a)-[:LEG*1..4]->(b)
WHERE length(path) <= $max_hops
WITH path, nodes(path) AS route_hubs, relationships(path) AS legs
WHERE all(leg IN legs WHERE leg.capacity_teu >= $teu)   -- works on both
```

This costs nothing and arguably reads better, since the cheap path filter now runs before the list
predicates. A [test](backend/tests/test_cypher_safety.py) asserts the Neo4j spelling never comes
back, because it fails only against a live instance.

**2. An oversized write batch can be dropped silently.** The first version of the shipment loader
put two `UNWIND`s in one query — over route positions and again over transit waypoints — which
multiply. The c0 instance did not error; it wrote 570 of 600 shipments and reported success. That is
a worse failure than a crash, so the loader now flattens the itinerary in Python (one row in, one
relationship out) and **verifies its own counts** before declaring success.

Everything else the app uses behaved exactly as Neo4j does: `reduce`, `all`/`none`/`any`, nested
list predicates, list slicing, map projections, `count(DISTINCT …)`, `startNode`/`endNode`, and
uniqueness constraints.

---

## Setting up

### 1. Create a CognoDB instance

1. Sign up at **[console.cognodb.com/signup](https://console.cognodb.com/signup)** — the free tier
   needs no credit card.
2. Create a free **c0** instance and pick a region close to you.
3. Copy the connection URI (`bolt+s://<instance-id>.databases.cognodb.cloud`) and the generated
   password for the user `cognodb`. **The password is shown exactly once** — save it immediately.

### 2. Configure and seed

```bash
cp backend/.env.example backend/.env
```

Paste your URI and password into `backend/.env`. It is gitignored and must never be committed.

```bash
pip install -r backend/requirements.txt
python backend/scripts/seed.py --reset
```

The loader creates constraints and indexes, then batches every write through `UNWIND` with the rows
passed as parameters. It merges on business keys, so running it twice leaves the graph exactly as
running it once. Add `--dry-run` to build the dataset and print its shape without connecting.

```bash
python backend/scripts/verify.py
```

Runs all thirteen headline queries against the live instance and prints a real result from each.
This is the fastest way to confirm the graph is serving what the app needs. Against a free c0
instance it looks like this:

```
  [ok]   network counters                     829ms  85 hubs, 448 services, 600 shipments, 8 live disruptions
  [ok]   route search (Nhava Sheva -> Rotterdam)  3210ms  8 routes; best INNSA -> NLRTM at $2,199/TEU in 23.9d
  [ok]   multi-hop traversal (2+ legs)       2181ms  4 legs: VNSGN -> SGSIN -> NLRTM -> RLVEN -> RLDUI
  [ok]   chokepoint detection                3744ms  159 routes; hubs on every one: none
  [ok]   disruption blast radius             4267ms  Suez Canal transit halt: 101 boxes, 1885 TEU, $426,502,000
  [ok]   reroute delta (Suez closed)         5115ms  +8.8d, $+610/TEU, +0 legs
  ...
13/13 checks passed
```

### 3. Run it

```bash
uvicorn app.main:app --reload --app-dir backend
```

```bash
cd frontend && npm install && npm run dev
```

The app is at **http://localhost:5173**, the API docs at **http://localhost:8000/docs**. In
development Vite proxies `/api` to the backend, so the browser stays on one origin and CORS never
comes into it.

### Tests

```bash
cd backend && python -m pytest
```

119 tests, none of which need a database. A `FakeGraph` records the query text and parameters it was
handed, which is what lets the assertions check that values reach the driver *as parameters* and
that the service passes the right ones.

---

## How the data was built

The reference files under [`backend/scripts/data/`](backend/scripts/data/) hold the facts: real
ports and airports with real coordinates, the corridors that connect them, carriers, commodities and
ten disruption scenarios. Everything else is derived by
[`dataset.py`](backend/scripts/dataset.py).

**Leg economics are computed from geography, not invented per row.** Each mode has a documented
profile — speed, terminal dwell, cost per TEU-kilometre, emissions per TEU-kilometre — and every
leg's cost, transit time and CO₂ fall out of its distance. A Nhava Sheva to Rotterdam sailing costs
what it costs *because of how far it is*, which means the route rankings mean something and the
numbers stay internally consistent. Per kilometre, air comes out at roughly 15× the cost and 32× the
emissions of sea, which is why the planner only reaches for it on critical cargo.

**Long-haul services carry a waypoint chain**, and distance is summed along it. This is what stops
the Shanghai–Rotterdam mainline being priced as if ships sailed over Siberia (great-circle 8,900 km;
via the waypoint chain 18,600 km; the real sea route about 19,500 km).

Generation is deterministic — same seed, same graph — and
[asserted as such](backend/tests/test_dataset.py), along with referential integrity, bidirectional
legs, and the rule that reefer cargo never calls anywhere without reefer plugs.

---

## Architecture

```
backend/
  app/
    config.py          Environment-driven settings, validated once
    db/driver.py       Shared Neo4j driver, connectivity checks, retry on a cooldown
    errors.py          Typed errors → a single {error, detail, retryable} envelope
    cypher/            Every query, as parameterised module-level constants
    models/            Pydantic request/response schemas (and the OpenAPI docs)
    services/          Everything between "a request arrived" and "a typed answer"
    routers/           Thin HTTP layer
  scripts/             seed.py, verify.py, dataset.py, data/
  tests/               119 tests, no database required

frontend/src/
  components/globe/    React Three Fiber globe + a static SVG fallback
  components/ui/       Cards, states, controls, scroll-reveal primitives
  lib/                 API client, typed contract, React Query hooks, formatting
  pages/               One per route
```

**Routes:** `/` landing · `/network` explorer · `/route` planner · `/disruptions` simulator ·
`/shipments` and `/shipments/:ref` · `/insights` · `/model` · 404.

### Lanes worth trying

The route planner offers these as presets, because the interesting ones are not guessable from a
list of 85 ports:

| Lane | What it shows |
|---|---|
| **Nhava Sheva → Rotterdam** | The Suez story. One direct mainline at $1,589 in 15.1 days; close the canal and the Cape-routed service takes over at $2,199 in 23.9 days. |
| **Haiphong → Gdansk** | Only five routes exist, and **every one** passes through Hamburg, Singapore and Tanger Med. Three genuine single points of failure. |
| **Shanghai → Duisburg** | Sea, China–Europe rail and air all compete — flip the priority control and the winner changes. |
| **Santos → Busan** | No direct service at all: four legs either around the Cape or across a US rail landbridge. |

### When the database is unreachable

Handled deliberately, because the assignment asks for it and because a demo on a free tier *will*
hit it:

- The driver is opened **once** in the FastAPI lifespan and pooled. Creating one per request would
  exhaust the free tier's 200-connection budget immediately.
- A failed connection at startup is **logged, not raised**. The service comes up, retries on a
  cooldown, and recovers on its own.
- `/api/health` returns **200** with the database state in the body. Returning 503 there would make
  a platform health check restart a process that has nothing wrong with it.
- Data endpoints return a typed **503** with `retryable: true`, and the UI renders a
  "cannot reach the graph" screen with a working retry — distinct from "that hub does not exist",
  where retrying would never help.
- Cold starts are named honestly: after three seconds the UI says *"waking the demo server"* rather
  than spinning silently.

### Design notes

The interface is dark because it is mostly a lit globe. Each transport mode has a fixed hue — sea
cyan, air amber, rail violet, inland emerald — so a colour means the same thing on the globe, on a
chart and in a table.

The globe draws true great-circle arcs: slerped along the sphere rather than lerped through it, then
lifted by a sine bump that scales with distance, so a transpacific sailing arches higher than a
feeder hop. Motion carries information rather than decorating — only **disrupted** hubs pulse, and
travellers run only along a **highlighted** route. Animating all 428 arcs would read as static and
cost the frame rate.

Two fallbacks show the same data with the same click targets: `prefers-reduced-motion` and missing
WebGL both get a still equirectangular map, which splits arcs at the antimeridian so a Shanghai to
Los Angeles sailing does not draw backwards across the whole world.

Loading states are skeletons shaped like the cards they replace, so the layout does not jump. Empty
states name the binding constraint: a route search that finds nothing re-runs itself with each
constraint relaxed in turn and reports which one is the problem — *"every route passes through a
blocked hub (EGSUZ); turn off 'avoid disrupted hubs' to see it anyway."*

---

## Screenshots


<img width="959" height="439" alt="Screenshot 2026-08-15 201859" src="https://github.com/user-attachments/assets/bac55c31-a704-4d97-b386-713b789de6cd" />
<img width="976" height="851" alt="Screenshot 2026-08-15 202741" src="https://github.com/user-attachments/assets/783971cd-c8f2-45c3-bf44-52aed8a860a8" />
<img width="959" height="439" alt="Screenshot 2026-08-15 202940" src="https://github.com/user-attachments/assets/1b32c4bb-6ca6-4696-89da-315cf5b5b2bb" />
<img width="959" height="436" alt="Screenshot 2026-08-15 202859" src="https://github.com/user-attachments/assets/06e83221-b1cb-4932-ae58-398f10c22f88" />
<img width="959" height="438" alt="Screenshot 2026-08-15 201751" src="https://github.com/user-attachments/assets/2e643671-0b5e-470f-902b-4f2fa00c9ef2" />
<img width="959" height="437" alt="Screenshot 2026-08-15 202652" src="https://github.com/user-attachments/assets/89ce08de-2bf4-4e66-b0b5-932529b0c449" />
<img width="959" height="436" alt="Screenshot 2026-08-15 202833" src="https://github.com/user-attachments/assets/59f9d7db-1aea-42d3-947c-ec4fc7941855" />




---

## Deploying

**Backend → Render.** [`render.yaml`](render.yaml) is a ready blueprint. The three CognoDB values
are marked `sync: false`, so Render prompts for them in its dashboard and stores them as secrets
rather than reading them from the repo. Set `CORS_ORIGINS` to the deployed frontend origin.

**Frontend → Vercel.** Root directory `frontend`, with `VITE_API_URL` set to the Render URL (no
trailing slash). Deployed at https://loadstar-nine.vercel.app. [`vercel.json`](frontend/vercel.json) rewrites unknown paths to the app shell so a
deep link like `/shipments/SHP-2026-00042` survives a refresh.

A [`Dockerfile`](backend/Dockerfile) is included for anywhere else; it runs as a non-root user and
binds `$PORT`.

---

## Notes and limitations

- **Seed data is synthetic where it has to be.** Hubs, coordinates and corridors are real. Carriers,
  customers and shipments are invented — carrier names deliberately so, rather than attaching made-up
  reliability figures to real companies. Cost and transit figures are modelled from distance and are
  plausible, not quoted.
- **Disruption windows are precomputed against a reference date** (2026-08-15) at seed time rather
  than evaluated in Cypher, so the app never depends on temporal-function support in the database.
  Re-run the seed to move the window.
- **Route search is capped at four legs.** That bound is compiled into the Cypher pattern on purpose:
  it is the guard rail that stops a request asking a 0.5 vCPU instance to enumerate the network.
- **AI assistance:** this project was built with Claude Code, as the brief permits. Every design
  decision here — the graph model, the waypoint mechanism, the parameterisation constraint and its
  workaround, the degradation strategy — is one I can walk through and defend line by line.
