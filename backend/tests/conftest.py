"""Shared fixtures. The whole suite runs without a database."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.errors import DatabaseUnavailable  # noqa: E402
from fakes import FakeGraph  # noqa: E402


@pytest.fixture
def graph() -> FakeGraph:
    return FakeGraph()


@pytest.fixture
def unreachable_graph() -> FakeGraph:
    fake = FakeGraph()
    fake.fail_with = DatabaseUnavailable("CognoDB is not reachable.")
    return fake


@pytest.fixture
def route_row() -> dict[str, Any]:
    """One row shaped exactly as SEARCH_ROUTES returns it."""
    return {
        "hubs": [
            {
                "code": "INNSA",
                "name": "Jawaharlal Nehru (Nhava Sheva)",
                "city": "Navi Mumbai",
                "country": "India",
                "region": "SAS",
                "type": "SEAPORT",
                "lat": 18.95,
                "lon": 72.95,
                "reefer": True,
                "hazmat_cleared": True,
                "capacity_teu_week": 125000,
            },
            {
                "code": "NLRTM",
                "name": "Port of Rotterdam",
                "city": "Rotterdam",
                "country": "Netherlands",
                "region": "EUR",
                "type": "SEAPORT",
                "lat": 51.95,
                "lon": 4.14,
                "reefer": True,
                "hazmat_cleared": True,
                "capacity_teu_week": 290000,
            },
        ],
        "legs": [
            {
                "sequence": 0,
                "from": "INNSA",
                "to": "NLRTM",
                "mode": "SEA",
                "carrier": "NDL",
                "service": "NDL-NSARTM",
                "corridor": "India-Europe mainline",
                "via": ["DJJIB", "EGSUZ", "EGPSD", "MAPTM"],
                "distance_km": 11218.1,
                "transit_hours": 389.2,
                "cost_usd_per_teu": 1467.73,
                "co2_kg_per_teu": 1794.9,
                "capacity_teu": 4400,
                "departures_per_week": 3.2,
                "reliability": 0.83,
            }
        ],
        "hops": 1,
        "cost_usd_per_teu": 1467.73,
        "transit_hours": 389.2,
        "co2_kg_per_teu": 1794.9,
        "distance_km": 11218.0,
        "reliability": 0.83,
        "score": 3.1,
    }
