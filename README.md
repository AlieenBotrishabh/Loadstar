# Loadstar — disruption-aware freight routing on a graph

> Built for the Wexa AI take-home assignment, on **CognoDB** (openCypher over Bolt, via the official Neo4j Python driver).

A planner's tool for moving containers across a global freight network — and for answering the
question that actually ruins a logistics team's week: *this hub just went down, what breaks and what
does the reroute cost?*

**Status:** in development. Full documentation, data model diagram, screenshots and the hosted demo
link land in this README before submission.

## Repository layout

```
backend/    FastAPI service, Cypher query modules, seed + verification scripts
frontend/   React + TypeScript single-page app with a 3D network globe
```

## Quick start

Detailed setup instructions — including how to provision a free CognoDB instance — are written up
below as the project comes together. In short:

```bash
cp backend/.env.example backend/.env   # then paste in your CognoDB URI and password
pip install -r backend/requirements.txt
python backend/scripts/seed.py --reset
uvicorn app.main:app --reload --app-dir backend
```

```bash
cd frontend && npm install && npm run dev
```
