"""CognoDB connection management.

CognoDB speaks openCypher over Bolt, so this is the *official* Neo4j Python
driver pointed at a `bolt+s://` URI — no custom SDK, no vendor shim.

Two things this module is careful about:

1. **The driver is created once and shared.** A `neo4j.Driver` is a thread-safe
   connection pool; creating one per request would exhaust the free tier's
   connection budget almost immediately.
2. **An unreachable database is a state, not a crash.** The app starts even when
   the graph is down, reports it honestly on /health, retries on a cooldown, and
   raises `DatabaseUnavailable` (503) for data requests in the meantime.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from neo4j import Driver, GraphDatabase, Session
from neo4j.exceptions import (
    AuthError,
    ConfigurationError,
    Neo4jError,
    ServiceUnavailable,
    SessionExpired,
    TransientError,
)

from app.config import Settings, get_settings
from app.errors import DatabaseNotConfigured, DatabaseUnavailable

logger = logging.getLogger("loadstar.db")

# Don't hammer a dead instance on every request; wait this long between attempts.
RECONNECT_COOLDOWN_SECONDS = 10.0

# Driver-level failures worth translating into a clean 503.
CONNECTION_FAILURES = (ServiceUnavailable, SessionExpired, TransientError, OSError)


class GraphConnection:
    """Owns the lifetime of the shared Neo4j driver."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._driver: Driver | None = None
        self._last_error: str | None = None
        self._last_attempt: float = 0.0
        self._connected_at: float | None = None

    # -- lifecycle ---------------------------------------------------------

    def connect(self, *, force: bool = False) -> bool:
        """Open the driver and verify it can reach the instance.

        Returns True on success. Never raises — callers decide whether a failure
        is fatal (the seed script) or merely degraded (the API server).
        """
        if not self._settings.is_configured:
            self._last_error = (
                "COGNODB_URI and COGNODB_PASSWORD are not set. "
                "Copy backend/.env.example to backend/.env and fill them in."
            )
            return False

        if self._driver is not None and not force:
            return True

        now = time.monotonic()
        if not force and self._driver is None and now - self._last_attempt < RECONNECT_COOLDOWN_SECONDS:
            # Still inside the cooldown from a recent failure.
            return False
        self._last_attempt = now

        self.close()
        try:
            driver = GraphDatabase.driver(
                self._settings.cognodb_uri,
                auth=(self._settings.cognodb_user, self._settings.cognodb_password),
                connection_timeout=self._settings.cognodb_timeout_seconds,
                max_connection_pool_size=self._settings.cognodb_max_pool_size,
                connection_acquisition_timeout=self._settings.cognodb_timeout_seconds,
                # Recycle connections well before any idle timeout on the far side.
                max_connection_lifetime=600,
            )
            driver.verify_connectivity()
        except AuthError as exc:
            self._last_error = f"CognoDB rejected the credentials: {exc}"
            logger.error(self._last_error)
            return False
        except ConfigurationError as exc:
            self._last_error = f"Invalid CognoDB configuration: {exc}"
            logger.error(self._last_error)
            return False
        except CONNECTION_FAILURES as exc:
            self._last_error = f"Could not reach CognoDB at {self._host()}: {exc}"
            logger.warning(self._last_error)
            return False
        except Neo4jError as exc:  # pragma: no cover - defensive
            self._last_error = f"CognoDB returned an error while connecting: {exc}"
            logger.error(self._last_error)
            return False

        self._driver = driver
        self._last_error = None
        self._connected_at = time.time()
        logger.info("Connected to CognoDB at %s", self._host())
        return True

    def close(self) -> None:
        if self._driver is not None:
            try:
                self._driver.close()
            except Exception:  # pragma: no cover - closing must never raise
                logger.debug("Ignoring error while closing driver", exc_info=True)
            finally:
                self._driver = None
                self._connected_at = None

    # -- health ------------------------------------------------------------

    def health(self) -> dict[str, Any]:
        """A live reachability probe, used by /api/health."""
        if not self._settings.is_configured:
            return {
                "status": "not_configured",
                "detail": (
                    "COGNODB_URI and COGNODB_PASSWORD are not set. "
                    "Copy backend/.env.example to backend/.env and fill them in."
                ),
                **self._settings.safe_summary(),
            }

        started = time.perf_counter()
        try:
            driver = self._require_driver()
            with driver.session(database=self._settings.cognodb_database) as session:
                session.run("RETURN 1 AS ok").consume()
        except (DatabaseUnavailable, DatabaseNotConfigured) as exc:
            return {
                "status": "unreachable",
                "detail": exc.detail,
                **self._settings.safe_summary(),
            }

        return {
            "status": "connected",
            "detail": None,
            "latency_ms": round((time.perf_counter() - started) * 1000, 1),
            "connected_since": self._connected_at,
            **self._settings.safe_summary(),
        }

    # -- query execution ---------------------------------------------------

    def _host(self) -> str:
        return self._settings.cognodb_uri.split("://")[-1] or "<unset>"

    def _require_driver(self) -> Driver:
        if self._driver is None and not self.connect():
            if not self._settings.is_configured:
                raise DatabaseNotConfigured(
                    self._last_error or "CognoDB connection details are missing."
                )
            raise DatabaseUnavailable(
                self._last_error or f"CognoDB at {self._host()} is not reachable.",
                context={"host": self._host()},
            )
        assert self._driver is not None  # narrowed by the guard above
        return self._driver

    @contextmanager
    def session(self, *, readonly: bool = True) -> Iterator[Session]:
        """Yield a session, translating driver failures into API errors."""
        driver = self._require_driver()
        session: Session | None = None
        try:
            session = driver.session(
                database=self._settings.cognodb_database,
                default_access_mode="READ" if readonly else "WRITE",
            )
            yield session
        except CONNECTION_FAILURES as exc:
            # The instance went away mid-request; drop the pool so the next call
            # rebuilds it rather than reusing dead sockets.
            self.close()
            self._last_error = f"Lost connection to CognoDB at {self._host()}: {exc}"
            logger.warning(self._last_error)
            raise DatabaseUnavailable(self._last_error, context={"host": self._host()}) from exc
        finally:
            if session is not None:
                session.close()

    def read(self, query: str, parameters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        """Run a read query in a managed transaction and materialise the rows.

        `parameters` is always passed to the driver as parameters — Cypher is
        never built by string concatenation anywhere in this codebase.
        """
        params = parameters or {}
        with self.session(readonly=True) as session:
            try:
                return session.execute_read(
                    lambda tx: [record.data() for record in tx.run(query, params)]
                )
            except CONNECTION_FAILURES as exc:
                self.close()
                raise DatabaseUnavailable(
                    f"CognoDB became unreachable while running a query: {exc}",
                    context={"host": self._host()},
                ) from exc
            except Neo4jError as exc:
                logger.error("Cypher error: %s", exc)
                raise DatabaseUnavailable(
                    f"CognoDB rejected a query: {exc.message or exc}",
                    context={"code": getattr(exc, "code", None)},
                ) from exc

    def write(self, query: str, parameters: dict[str, Any] | None = None) -> dict[str, Any]:
        """Run a write query and return the counters, for the seed script."""
        return self._write(query, parameters, _summarise)

    def write_rows(self, query: str, parameters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        """Run a write query that also returns rows, e.g. batched deletes."""
        return self._write(query, parameters, lambda result: [r.data() for r in result])

    def _write(
        self,
        query: str,
        parameters: dict[str, Any] | None,
        handler: Any,
    ) -> Any:
        params = parameters or {}
        with self.session(readonly=False) as session:
            try:
                return session.execute_write(lambda tx: handler(tx.run(query, params)))
            except CONNECTION_FAILURES as exc:
                self.close()
                raise DatabaseUnavailable(
                    f"CognoDB became unreachable while writing: {exc}",
                    context={"host": self._host()},
                ) from exc
            except Neo4jError as exc:
                logger.error("Cypher write error: %s", exc)
                raise DatabaseUnavailable(
                    f"CognoDB rejected a write: {exc.message or exc}",
                    context={"code": getattr(exc, "code", None)},
                ) from exc


def _summarise(result: Any) -> dict[str, Any]:
    counters = result.consume().counters
    return {
        "nodes_created": counters.nodes_created,
        "relationships_created": counters.relationships_created,
        "properties_set": counters.properties_set,
        "nodes_deleted": counters.nodes_deleted,
        "relationships_deleted": counters.relationships_deleted,
    }


# Single shared instance for the application process.
graph = GraphConnection()
