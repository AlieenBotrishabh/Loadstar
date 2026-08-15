"""Guards on the query modules themselves.

The assignment asks for parameterised queries and no string-concatenated
Cypher. That is easy to promise in a README and easy to break six commits
later, so it is asserted here instead: every query constant is checked for the
shapes that interpolation leaves behind.
"""

from __future__ import annotations

import re

import pytest

from app.cypher import analytics, disruptions, network, routing, shipments

MODULES = [routing, network, disruptions, shipments, analytics]


def query_constants():
    for module in MODULES:
        for name in dir(module):
            if name.isupper() and isinstance(getattr(module, name), str):
                yield module.__name__, name, getattr(module, name)


ALL_QUERIES = list(query_constants())


def test_there_are_queries_to_check():
    assert len(ALL_QUERIES) >= 20


@pytest.mark.parametrize("module_name,name,query", ALL_QUERIES)
def test_no_interpolation_placeholders(module_name: str, name: str, query: str):
    """No %s, no {}, no f-string leftovers — Cypher uses $parameters only."""
    assert "%s" not in query, f"{module_name}.{name} looks like printf interpolation"
    assert not re.search(r"\{[a-z_]+\}", query), (
        f"{module_name}.{name} contains a format placeholder; use a $parameter"
    )


@pytest.mark.parametrize("module_name,name,query", ALL_QUERIES)
def test_variable_length_bounds_are_literal(module_name: str, name: str, query: str):
    """A parameter must never be spliced into a variable-length bound.

    Cypher rejects `*1..$max_hops` outright, so the only way to make it work is
    to build the string — which is exactly what must not happen. The hop limit
    is applied by a parameterised `length(path)` predicate instead.
    """
    for match in re.finditer(r"\*(\d+)\.\.(\d+)", query):
        assert match.group(1).isdigit() and match.group(2).isdigit()

    assert "*1..$" not in query, f"{module_name}.{name} interpolates a hop bound"
    if re.search(r"\[\w*:LEG\*", query):
        assert re.search(r"\[:LEG\*\d+\.\.\d+\]", query), (
            f"{module_name}.{name} has a variable-length LEG pattern without literal bounds"
        )


@pytest.mark.parametrize("module_name,name,query", ALL_QUERIES)
def test_variable_length_patterns_bind_no_relationship_variable(
    module_name: str, name: str, query: str
):
    """`-[legs:LEG*1..4]->` is a Neo4j-ism that CognoDB rejects.

    Binding a variable to a variable-length pattern gives you a Path there, not
    a list, and every list function applied to it fails at runtime with
    "requires list, got *types.Path". The portable form takes the lists off the
    path explicitly with nodes() and relationships(), which works on both.

    This is asserted rather than remembered because the Neo4j spelling is the
    one every example online uses, and it fails only against a live instance.
    """
    offenders = re.findall(r"\[(\w+):LEG\*\d+\.\.\d+\]", query)
    assert not offenders, (
        f"{module_name}.{name} binds {offenders} to a variable-length pattern; "
        f"use relationships(path) instead"
    )


def test_route_search_takes_its_lists_off_the_path():
    assert "relationships(path) AS legs" in routing.SEARCH_ROUTES
    assert "nodes(path) AS route_hubs" in routing.SEARCH_ROUTES


def test_route_search_applies_the_hop_limit_as_a_parameter():
    """The literal bound is the ceiling; $max_hops does the real filtering."""
    assert "*1..4" in routing.SEARCH_ROUTES
    assert "length(path) <= $max_hops" in routing.SEARCH_ROUTES


@pytest.mark.parametrize("module_name,name,query", ALL_QUERIES)
def test_queries_are_stripped_and_non_trivial(module_name: str, name: str, query: str):
    assert query.strip(), f"{module_name}.{name} is empty"
    assert len(query.strip()) > 20, f"{module_name}.{name} is suspiciously short"


def test_search_routes_filters_on_leg_via_waypoints():
    """The chokepoint-transit rule is the crux of the disruption story.

    A mainline from Nhava Sheva to Rotterdam never calls in Egypt but transits
    Suez. If this predicate is ever dropped, closing the canal would silently
    stop breaking that sailing and the whole simulator would start lying.
    """
    assert "any(waypoint IN leg.via WHERE waypoint IN $blocked_hubs)" in routing.SEARCH_ROUTES


def test_capability_checks_exempt_canal_transits():
    """A canal lifts no boxes, so it needs no reefer plugs."""
    assert "hub.type = 'CANAL' OR hub.reefer" in routing.SEARCH_ROUTES
    assert "hub.type = 'CANAL' OR hub.hazmat_cleared" in routing.SEARCH_ROUTES
