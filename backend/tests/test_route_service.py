"""Route search: parameter handling, response shaping and empty diagnosis."""

from __future__ import annotations

import pytest

from app.errors import DatabaseUnavailable, InvalidRequest, ResourceNotFound
from app.models.routing import RouteRequest
from app.services import route_service
from fakes import FakeGraph


def make_graph(route_row, *, found_codes=("INNSA", "NLRTM"), blocked=("EGSUZ",)):
    return FakeGraph(
        {
            "collect(hub.code) AS found": [{"found": list(found_codes)}],
            "collect(DISTINCT hub.code) AS codes": [{"codes": list(blocked)}],
            "reduce(total = 0.0": [route_row],
        }
    )


def test_search_passes_every_value_as_a_parameter(route_row):
    graph = make_graph(route_row)
    request = RouteRequest(
        origin="innsa",
        destination="nlrtm",
        teu=12,
        max_hops=3,
        priority="cost",
        needs_reefer=True,
    )

    route_service.search_routes(graph, request)

    params = graph.params_for("reduce(total = 0.0")
    assert params["origin"] == "INNSA"  # validator upper-cased it
    assert params["destination"] == "NLRTM"
    assert params["max_hops"] == 3
    assert params["teu"] == 12
    assert params["needs_reefer"] is True
    assert params["modes"] == ["SEA", "AIR", "RAIL", "INLAND"]
    # "cheapest" must actually weight cost above the rest.
    assert params["weight_cost"] > params["weight_time"]


def test_live_disruptions_become_blocked_hubs_by_default(route_row):
    graph = make_graph(route_row, blocked=("EGSUZ", "PACOL"))
    route_service.search_routes(graph, RouteRequest(origin="INNSA", destination="NLRTM"))

    assert graph.params_for("reduce(total = 0.0")["blocked_hubs"] == ["EGSUZ", "PACOL"]


def test_disruptions_are_ignored_when_the_planner_says_so(route_row):
    graph = make_graph(route_row)
    route_service.search_routes(
        graph, RouteRequest(origin="INNSA", destination="NLRTM", avoid_disrupted=False)
    )

    assert graph.params_for("reduce(total = 0.0")["blocked_hubs"] == []


def test_endpoints_are_never_blocked(route_row):
    """Shipping out of a disrupted port is the problem to solve, not a refusal."""
    graph = make_graph(route_row, found_codes=("EGSUZ", "NLRTM"), blocked=("EGSUZ", "PACOL"))
    route_service.search_routes(graph, RouteRequest(origin="EGSUZ", destination="NLRTM"))

    assert graph.params_for("reduce(total = 0.0")["blocked_hubs"] == ["PACOL"]


def test_response_adds_derived_totals(route_row):
    graph = make_graph(route_row)
    response = route_service.search_routes(
        graph, RouteRequest(origin="INNSA", destination="NLRTM", teu=10)
    )

    option = response.options[0]
    assert option.transit_days == pytest.approx(389.2 / 24, abs=0.05)
    assert option.total_cost_usd == pytest.approx(14677.3, abs=0.01)
    assert option.legs[0].from_ == "INNSA"
    assert option.legs[0].via == ["DJJIB", "EGSUZ", "EGPSD", "MAPTM"]


def test_unknown_hub_is_a_404_naming_the_code(route_row):
    graph = make_graph(route_row, found_codes=("NLRTM",))

    with pytest.raises(ResourceNotFound) as caught:
        route_service.search_routes(graph, RouteRequest(origin="XXXXX", destination="NLRTM"))

    assert "XXXXX" in caught.value.detail


def test_same_origin_and_destination_is_rejected():
    with pytest.raises(InvalidRequest):
        route_service.search_routes(
            FakeGraph(), RouteRequest(origin="INNSA", destination="INNSA")
        )


def test_database_failure_propagates_as_503(route_row, unreachable_graph):
    with pytest.raises(DatabaseUnavailable):
        route_service.search_routes(
            unreachable_graph, RouteRequest(origin="INNSA", destination="NLRTM")
        )


class TestEmptyDiagnosis:
    """An empty result should say which constraint is binding, not just 'none'."""

    def test_unconnected_hubs_say_so(self):
        graph = FakeGraph(
            {
                "collect(hub.code) AS found": [{"found": ["INNSA", "NLRTM"]}],
                "collect(DISTINCT hub.code) AS codes": [{"codes": []}],
            }
        )
        response = route_service.search_routes(
            graph, RouteRequest(origin="INNSA", destination="NLRTM")
        )

        assert response.options == []
        assert "not connected" in (response.suggestion or "")

    def test_blocked_hubs_are_named_with_the_way_out(self, route_row):
        """No route with disruptions avoided, but one exists without."""
        calls = {"count": 0}

        class Selective(FakeGraph):
            def read(self, query, parameters=None):
                self.calls.append((query, dict(parameters or {})))
                if "collect(hub.code) AS found" in query:
                    return [{"found": ["INNSA", "NLRTM"]}]
                if "collect(DISTINCT hub.code) AS codes" in query:
                    return [{"codes": ["EGSUZ"]}]
                # First search (with blocks) is empty; later relaxed ones find a route.
                calls["count"] += 1
                return [] if calls["count"] == 1 else [route_row]

        response = route_service.search_routes(
            Selective(), RouteRequest(origin="INNSA", destination="NLRTM")
        )

        assert response.options == []
        assert "EGSUZ" in (response.suggestion or "")
        assert "avoid disrupted" in (response.suggestion or "")


class TestComparison:
    def test_delta_is_alternative_minus_baseline(self, route_row):
        slower = {
            **route_row,
            "cost_usd_per_teu": 3300.0,
            "transit_hours": 389.2 + 24 * 6,
            "co2_kg_per_teu": 2400.0,
            "hops": 4,
            "reliability": 0.61,
        }
        calls = {"count": 0}

        class TwoAnswers(FakeGraph):
            def read(self, query, parameters=None):
                self.calls.append((query, dict(parameters or {})))
                if "collect(hub.code) AS found" in query:
                    return [{"found": ["INNSA", "NLRTM"]}]
                if "affected_hubs, codes AS affected_hub_codes" in query:
                    return [{"affected_hub_codes": ["EGSUZ", "EGPSD"]}]
                if "collect(DISTINCT hub.code) AS codes" in query:
                    return [{"codes": []}]
                calls["count"] += 1
                return [route_row] if calls["count"] == 1 else [slower]

        result = route_service.compare_with_disruption(
            TwoAnswers(),
            RouteRequest(origin="INNSA", destination="NLRTM", teu=10),
            ["DSR-SUEZ-BLOCK"],
        )

        assert result.still_routable is True
        assert result.delta is not None
        assert result.delta.transit_days == pytest.approx(6.0, abs=0.1)
        assert result.delta.cost_usd_per_teu == pytest.approx(1832.27, abs=0.01)
        assert result.delta.hops == 3
        assert "adds 6.0 days" in result.headline
        assert "costs $1,832 per TEU" in result.headline

    def test_a_cut_lane_says_so(self, route_row):
        calls = {"count": 0}

        class OnlyBaseline(FakeGraph):
            def read(self, query, parameters=None):
                self.calls.append((query, dict(parameters or {})))
                if "collect(hub.code) AS found" in query:
                    return [{"found": ["INNSA", "NLRTM"]}]
                if "affected_hubs, codes AS affected_hub_codes" in query:
                    return [{"affected_hub_codes": ["EGSUZ"]}]
                if "collect(DISTINCT hub.code) AS codes" in query:
                    return [{"codes": []}]
                calls["count"] += 1
                return [route_row] if calls["count"] == 1 else []

        result = route_service.compare_with_disruption(
            OnlyBaseline(),
            RouteRequest(origin="INNSA", destination="NLRTM"),
            ["DSR-SUEZ-BLOCK"],
        )

        assert result.still_routable is False
        assert result.delta is None
        assert "cut" in result.headline
