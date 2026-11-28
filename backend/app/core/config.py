from functools import lru_cache
from uuid import UUID

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "sqlite:///./pulse.db"
    app_origin: str = "http://localhost:5173"
    cookie_secure: bool = False
    session_days: int = Field(default=14, ge=1, le=90)
    max_monitors: int = Field(default=30, ge=1, le=1000)
    manual_cooldown: int = Field(default=30, ge=30, le=3600)
    check_concurrency: int = Field(default=8, ge=1, le=64)
    retention_days: int = Field(default=90, ge=1, le=3650)
    failure_threshold: int = Field(default=2, ge=1, le=10)
    telegram_bot_token: str = ""
    telegram_bot_name: str = ""
    telegram_webhook_secret: str = ""
    github_url: str = ""
    frontend_dist: str = ""
    additional_allowed_hosts: list[str] = []
    admin_user_id: str = ""
    google_site_verification: str = Field(default="", max_length=256, pattern=r"^[A-Za-z0-9_-]*$")
    bing_site_verification: str = Field(default="", max_length=256, pattern=r"^[A-Za-z0-9_-]*$")
    yandex_site_verification: str = Field(default="", max_length=256, pattern=r"^[A-Za-z0-9_-]*$")

    @field_validator("admin_user_id")
    @classmethod
    def valid_owner(cls, value):
        return str(UUID(value)) if value else ""

    @field_validator("database_url")
    @classmethod
    def explicit_postgres_driver(cls, value):
        # Managed hosts commonly supply a plain PostgreSQL URI; use the installed psycopg3 driver.
        for prefix in ("postgres://", "postgresql://"):
            if value.startswith(prefix):
                return "postgresql+psycopg://" + value[len(prefix) :]
        return value


@lru_cache
def settings():
    return Settings()
