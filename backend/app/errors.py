"""Application error types and the JSON envelope they serialise to.

Every failure the client can encounter is one of these, so the frontend has a
single shape to branch on: `{error, detail, retryable}`. `retryable` is the
important one — it tells the UI whether to offer a "try again" button (database
briefly unreachable) or explain that the request itself was wrong (no such hub).
"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class LoadstarError(Exception):
    """Base class for errors that map onto a deliberate HTTP response."""

    status_code: int = 500
    error_code: str = "internal_error"
    retryable: bool = False

    def __init__(self, detail: str, *, context: dict[str, Any] | None = None) -> None:
        super().__init__(detail)
        self.detail = detail
        self.context = context or {}

    def to_payload(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "error": self.error_code,
            "detail": self.detail,
            "retryable": self.retryable,
        }
        if self.context:
            payload["context"] = self.context
        return payload


class DatabaseUnavailable(LoadstarError):
    """The graph could not be reached or the query timed out.

    Raised instead of letting a driver exception escape, so a database outage
    degrades the app into an honest "can't reach the database, retry" screen
    rather than a 500 and a blank page.
    """

    status_code = 503
    error_code = "database_unavailable"
    retryable = True


class DatabaseNotConfigured(LoadstarError):
    """No CognoDB URI or password in the environment.

    Distinct from `DatabaseUnavailable` because the fix is filling in .env, not
    waiting and retrying.
    """

    status_code = 503
    error_code = "database_not_configured"
    retryable = False


class ResourceNotFound(LoadstarError):
    """A hub code, shipment ref or disruption id that does not exist."""

    status_code = 404
    error_code = "not_found"
    retryable = False


class InvalidRequest(LoadstarError):
    """A semantically invalid request that type validation cannot catch."""

    status_code = 400
    error_code = "invalid_request"
    retryable = False


def register_exception_handlers(app: FastAPI) -> None:
    """Attach handlers so no raw stack trace ever reaches a client."""

    @app.exception_handler(LoadstarError)
    async def _handle_known(_: Request, exc: LoadstarError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content=exc.to_payload())

    @app.exception_handler(Exception)
    async def _handle_unexpected(_: Request, exc: Exception) -> JSONResponse:
        # Log the real cause server-side; return something safe to the browser.
        import logging

        logging.getLogger("loadstar").exception("Unhandled error: %s", exc)
        return JSONResponse(
            status_code=500,
            content={
                "error": "internal_error",
                "detail": "Something went wrong handling this request.",
                "retryable": True,
            },
        )
