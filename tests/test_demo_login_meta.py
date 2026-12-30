"""Tests for /api/meta demo_login availability and safety controls."""

from __future__ import annotations

from sqlalchemy import select

from backend.config import get_settings
from backend.database import SessionLocal
from backend.models import User


def test_meta_demo_login_respects_flag_and_active_accounts(client, monkeypatch):
    settings = get_settings()

    # 1. When ENABLE_PUBLIC_DEMO_LOGIN is True and demo accounts exist -> exposed
    monkeypatch.setattr(settings, "ENABLE_PUBLIC_DEMO_LOGIN", True)
    meta_on = client.get("/api/meta").json()
    assert meta_on["is_demo_mode"] is True
    assert meta_on["demo_login"]["enabled"] is True
    owner_emails = [o["email"] for o in meta_on["demo_login"]["owners"]]
    cust_emails = [c["email"] for c in meta_on["demo_login"]["customers"]]
    assert "alkapuri.demo@example.com" in owner_emails
    assert "fatehgunj.demo@example.com" in owner_emails
    assert "aarav.demo@example.com" in cust_emails
    assert "siddharth.demo@example.com" in cust_emails
    assert "kabir.demo@example.com" in cust_emails

    # 2. Deactivated demo account is excluded automatically
    db = SessionLocal()
    try:
        fatehgunj = db.scalar(select(User).where(User.email == "fatehgunj.demo@example.com"))
        fatehgunj.is_active = False
        db.commit()
    finally:
        db.close()

    meta_inactive = client.get("/api/meta").json()
    owner_emails_after = [o["email"] for o in meta_inactive["demo_login"]["owners"]]
    assert "alkapuri.demo@example.com" in owner_emails_after
    assert "fatehgunj.demo@example.com" not in owner_emails_after

    # 3. When ENABLE_PUBLIC_DEMO_LOGIN is False -> hidden even on SQLite with demo data
    monkeypatch.setattr(settings, "ENABLE_PUBLIC_DEMO_LOGIN", False)
    meta_off = client.get("/api/meta").json()
    assert meta_off["is_demo_mode"] is False
    assert meta_off["demo_login"]["enabled"] is False
    assert meta_off["demo_login"]["owners"] == []
    assert meta_off["demo_login"]["customers"] == []
