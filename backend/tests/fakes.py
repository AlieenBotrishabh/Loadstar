"""A stand-in for GraphConnection that never opens a socket.

It records the query text and parameters it was handed and replays canned rows,
which is what makes it possible to assert the thing that actually matters about
these queries: that values reach the driver as *parameters*, and that the
service passes the right ones.

Lives in its own module rather than in conftest so the test files can import it
by name — importing `tests.conftest` would collide with any unrelated top-level
`tests` package that happens to be installed in the environment.
"""

from __future__ import annotations

from typing import Any


class FakeGraph:
    def __init__(self, responses: dict[str, list[dict[str, Any]]] | None = None) -> None:
        # Keyed by a distinctive fragment of the query text.
        self.responses = responses or {}
        self.calls: list[tuple[str, dict[str, Any]]] = []
        self.fail_with: Exception | None = None

    def read(self, query: str, parameters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        self.calls.append((query, dict(parameters or {})))
        if self.fail_with:
            raise self.fail_with
        for fragment, rows in self.responses.items():
            if fragment in query:
                return rows
        return []

    def write(self, query: str, parameters: dict[str, Any] | None = None) -> dict[str, Any]:
        self.calls.append((query, dict(parameters or {})))
        return {"nodes_created": 0}

    def health(self) -> dict[str, Any]:
        return {"status": "connected", "detail": None, "latency_ms": 1.0}

    # -- assertion helpers -------------------------------------------------

    def params_for(self, fragment: str) -> dict[str, Any]:
        for query, params in self.calls:
            if fragment in query:
                return params
        raise AssertionError(f"No query containing {fragment!r} was run")

    def ran(self, fragment: str) -> bool:
        return any(fragment in query for query, _ in self.calls)
