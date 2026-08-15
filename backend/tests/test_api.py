"""End-to-end request handling, including the degraded paths.

The failure behaviour is the point of most of these: an unreachable database
must produce a typed 503 that the UI can branch on, and /health must keep
answering 200 so a platform health check does not restart a process whose only
problem is somewhere else.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.db.session import get_graph
from app.main import create_app
from fakes import FakeGraph


@pytest.fixture
def client_and_graph(route_row):
    graph = FakeGraph(
        {
            "collect(hub.code) AS found": [{"found": ["INNSA", "NLRTM"]}],
            "collect(DISTINCT hub.code) AS codes": [{"codes": []}],
            "reduce(total = 0.0": [route_row],
            "count(disruption) AS disruptions": [
                {
                    "hubs": 85,
                    "legs": 428,
                    "network_km": 2_400_000,
                    "carriers": 15,
                    "shipments": 600,
                    "teu": 8000,
                    "cargo_value_usd": 900_000_000,
                    "live_shipments": 354,
                    "at_risk": 125,
                    "disruptions": 10,
                    "active_disruptions": 7,
                }
            ],
        }
    )
    app = create_app()
    app.dependency_overrides[get_graph] = lambda: graph
    with TestClient(app) as client:
        yield client, graph


def test_health_reports_the_database_state(client_and_graph):
    client, _ = client_and_graph
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["database"]["status"] == "connected"


def test_health_stays_200_when_the_graph_is_down():
    """The service is up; it is the database that is not."""
    graph = FakeGraph()
    graph.health = lambda: {"status": "unreachable", "detail": "Connection refused"}  # type: ignore[method-assign]

    app = create_app()
    app.dependency_overrides[get_graph] = lambda: graph
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["database"]["status"] == "unreachable"


def test_stats_endpoint_returns_the_counters(client_and_graph):
    client, _ = client_and_graph
    response = client.get("/api/network/stats")

    assert response.status_code == 200
    assert response.json()["hubs"] == 85


def test_route_search_round_trip(client_and_graph):
    client, graph = client_and_graph
    response = client.post(
        "/api/routes/search",
        json={"origin": "innsa", "destination": "nlrtm", "teu": 5, "max_hops": 2},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["origin"] == "INNSA"
    assert payload["options"][0]["legs"][0]["from"] == "INNSA"
    assert graph.params_for("reduce(total = 0.0")["max_hops"] == 2


def test_compare_accepts_a_flat_body(route_row):
    """The comparison body is flat, not {request: ..., disruption_ids: ...}.

    This is here because the endpoint originally used FastAPI's `embed`, which
    nests every body parameter under its own name. The service-level tests all
    passed and the live query checks all passed, because neither went over HTTP
    — the only thing that caught it was calling the real endpoint.
    """
    graph = FakeGraph(
        {
            "collect(hub.code) AS found": [{"found": ["INNSA", "NLRTM"]}],
            "affected_hubs, codes AS affected_hub_codes": [
                {"affected_hub_codes": ["EGSUZ", "EGPSD"]}
            ],
            "collect(DISTINCT hub.code) AS codes": [{"codes": []}],
            "reduce(total = 0.0": [route_row],
        }
    )
    app = create_app()
    app.dependency_overrides[get_graph] = lambda: graph
    with TestClient(app) as client:
        response = client.post(
            "/api/routes/compare",
            json={
                "origin": "INNSA",
                "destination": "NLRTM",
                "teu": 12,
                "disruption_ids": ["DSR-SUEZ-BLOCK"],
            },
        )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["origin"] == "INNSA"
    assert body["disruption_ids"] == ["DSR-SUEZ-BLOCK"]
    assert body["baseline"] is not None


def test_compare_requires_at_least_one_disruption(client_and_graph):
    client, _ = client_and_graph
    response = client.post(
        "/api/routes/compare",
        json={"origin": "INNSA", "destination": "NLRTM", "disruption_ids": []},
    )

    assert response.status_code == 422


def test_unreachable_database_returns_a_typed_503(unreachable_graph):
    app = create_app()
    app.dependency_overrides[get_graph] = lambda: unreachable_graph
    with TestClient(app) as client:
        response = client.get("/api/network/stats")

    assert response.status_code == 503
    body = response.json()
    assert body["error"] == "database_unavailable"
    assert body["retryable"] is True
    assert "detail" in body


def test_bad_request_is_rejected_before_it_reaches_the_database(client_and_graph):
    client, graph = client_and_graph
    response = client.post(
        "/api/routes/search",
        # max_hops above 4 exceeds the bound compiled into the Cypher pattern.
        json={"origin": "INNSA", "destination": "NLRTM", "max_hops": 9},
    )

    assert response.status_code == 422
    assert not graph.ran("reduce(total = 0.0")


def test_unknown_hub_is_a_404(route_row):
    graph = FakeGraph(
        {
            "collect(hub.code) AS found": [{"found": ["NLRTM"]}],
            "collect(DISTINCT hub.code) AS codes": [{"codes": []}],
        }
    )
    app = create_app()
    app.dependency_overrides[get_graph] = lambda: graph
    with TestClient(app) as client:
        response = client.post(
            "/api/routes/search", json={"origin": "ZZZZZ", "destination": "NLRTM"}
        )

    assert response.status_code == 404
    assert response.json()["retryable"] is False


def test_query_catalogue_serves_the_real_cypher():
    """The /model page must show what the service runs, not a copy of it."""
    from app.cypher import routing

    app = create_app()
    with TestClient(app) as client:
        response = client.get("/api/meta/queries")

    assert response.status_code == 200
    entries = {entry["key"]: entry for entry in response.json()}
    assert entries["SEARCH_ROUTES"]["cypher"] == routing.SEARCH_ROUTES.strip()


def test_docs_are_served():
    app = create_app()
    with TestClient(app) as client:
        assert client.get("/openapi.json").status_code == 200
