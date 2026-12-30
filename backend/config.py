"""Application settings loaded from environment variables."""

from __future__ import annotations

import os
import secrets
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _normalize_database_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + url[len("postgresql://") :]
    return url


class Settings:
    APP_NAME: str = "Kramo Barber Edition"
    APP_ENV: str = os.getenv("APP_ENV", "development").strip().lower()
    IS_VERCEL: bool = os.getenv("VERCEL", "").strip() in {"1", "true", "yes"}
    DATABASE_URL: str = _normalize_database_url(
        os.getenv("DATABASE_URL", "")
        or (
            "sqlite:////tmp/kramo_demo.db"
            if os.getenv("VERCEL", "").strip() in {"1", "true", "yes"}
            else f"sqlite:///{(BASE_DIR / 'kramo_demo.db').as_posix()}"
        )
    )
    SECRET_KEY: str = os.getenv("SECRET_KEY", "").strip()
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(
        os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "720")
    )
    PUBLIC_SITE_URL: str = os.getenv("PUBLIC_SITE_URL", "http://localhost:8000").rstrip("/")
    CORS_ORIGINS: list[str] = [
        origin.strip().rstrip("/")
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000"
        ).split(",")
        if origin.strip()
    ]
    SEED_DEMO_DATA: bool = os.getenv("SEED_DEMO_DATA", "true").strip().lower() in {
        "1",
        "true",
        "yes",
    }
    ENABLE_PUBLIC_DEMO_LOGIN: bool = os.getenv(
        "ENABLE_PUBLIC_DEMO_LOGIN",
        "true" if os.getenv("APP_ENV", "development").strip().lower() != "production" else "false",
    ).strip().lower() in {
        "1",
        "true",
        "yes",
    }
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").strip()
    FRONTEND_DIR: Path = BASE_DIR / "frontend"

    def __init__(self) -> None:
        is_placeholder = (
            not self.SECRET_KEY
            or self.SECRET_KEY.startswith("replace-with-")
            or self.SECRET_KEY in {"changeme", "secret", "dev", "test"}
        )
        if is_placeholder or (self.APP_ENV == "production" and len(self.SECRET_KEY) < 32):
            if self.APP_ENV == "production":
                raise RuntimeError(
                    "SECRET_KEY must be set to a secure random value (at least 32 characters) in production."
                )
            # Ephemeral dev fallback when no .env exists so local demos never contain a hardcoded static key
            self._dev_secret_file = BASE_DIR / ".dev_secret"
            if self._dev_secret_file.exists():
                self.SECRET_KEY = self._dev_secret_file.read_text(encoding="utf-8").strip()
            else:
                self.SECRET_KEY = secrets.token_urlsafe(48)
                try:
                    self._dev_secret_file.write_text(self.SECRET_KEY, encoding="utf-8")
                    os.chmod(self._dev_secret_file, 0o600)
                except OSError:
                    pass

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    @property
    def data_source_label(self) -> str:
        if self.is_sqlite:
            return "demo_sqlite"
        if "supabase" in self.DATABASE_URL.lower() or self.SUPABASE_URL:
            return "live_supabase_postgres"
        return "live_postgres"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
