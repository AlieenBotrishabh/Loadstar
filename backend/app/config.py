"""Application configuration.

Every value comes from the environment (or a local, gitignored `.env`). Nothing
about the database connection is hard-coded, which is what lets the same image
run against a developer's instance and against the hosted demo unchanged.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/app/config.py -> backend/
BACKEND_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Runtime configuration, validated once at import time."""

    model_config = SettingsConfigDict(
        env_file=BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- CognoDB connection ------------------------------------------------
    cognodb_uri: str = Field(
        default="",
        description="Bolt URI, e.g. bolt+s://<instance-id>.databases.cognodb.cloud",
    )
    cognodb_user: str = Field(default="cognodb")
    cognodb_password: str = Field(default="")
    cognodb_database: str = Field(default="neo4j")

    # How long to wait for a Bolt connection before surfacing a 503.
    cognodb_timeout_seconds: float = Field(default=15.0, ge=1.0, le=120.0)

    # The free c0 tier allows up to 200 connections; stay well under it.
    cognodb_max_pool_size: int = Field(default=20, ge=1, le=100)

    # --- Application -------------------------------------------------------
    environment: str = Field(default="development")
    cors_origins: str = Field(default="http://localhost:5173,http://127.0.0.1:5173")

    @field_validator("cognodb_uri", "cognodb_password", "cognodb_user", mode="before")
    @classmethod
    def _strip(cls, value: object) -> object:
        """Trim whitespace — pasted credentials routinely carry a trailing newline."""
        return value.strip() if isinstance(value, str) else value

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_configured(self) -> bool:
        """True when enough is set to even attempt a connection.

        Checked separately from connectivity so the API can tell the difference
        between "you forgot to fill in .env" and "the database is down" — two
        problems with very different fixes.
        """
        return bool(self.cognodb_uri and self.cognodb_password)

    @property
    def is_production(self) -> bool:
        return self.environment.lower() in {"production", "prod"}

    def safe_summary(self) -> dict[str, object]:
        """Connection details with the password removed, for logs and /health."""
        host = self.cognodb_uri.split("://")[-1] if self.cognodb_uri else None
        return {
            "uri_host": host,
            "user": self.cognodb_user or None,
            "database": self.cognodb_database,
            "configured": self.is_configured,
            "environment": self.environment,
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Cached accessor so the .env file is parsed exactly once per process."""
    return Settings()
