"""Tests for backend.onboard_shop CLI using getpass."""

from __future__ import annotations

import getpass

from sqlalchemy import func, select

from backend.database import SessionLocal
from backend.models import Barber, Branch, Business, BusinessHour, Service, User
from backend.onboard_shop import main as onboard_main


def test_onboard_shop_and_reset_password(client, monkeypatch):
    # Count existing demo records before onboarding
    db = SessionLocal()
    try:
        initial_biz_count = db.scalar(select(func.count(Business.id)))
    finally:
        db.close()

    prompts = iter(["PilotPass123", "PilotPass123"])
    monkeypatch.setattr(getpass, "getpass", lambda _prompt="": next(prompts))

    rc = onboard_main([
        "--slug", "royal-cuts",
        "--name", "Royal Cuts",
        "--area", "Alkapuri",
        "--address", "Shop 4, RC Dutt Road, Alkapuri",
        "--phone", "+91 98250 55555",
        "--owner-name", "Rajesh Patel",
        "--owner-email", "rajesh@royalcuts.in",
        "--barbers", "Rajesh,Vikram",
    ])
    assert rc == 0

    db = SessionLocal()
    try:
        assert db.scalar(select(func.count(Business.id))) == initial_biz_count + 1
        branch = db.scalar(select(Branch).where(Branch.slug == "royal-cuts"))
        assert branch is not None
        assert branch.is_demo is False

        owner = db.scalar(select(User).where(User.email == "rajesh@royalcuts.in"))
        assert owner is not None
        assert owner.role == "owner"
        assert owner.business_id == branch.business_id

        barbers = list(db.scalars(select(Barber).where(Barber.branch_id == branch.id)).all())
        assert [b.name for b in barbers] == ["Rajesh", "Vikram"]

        services = list(db.scalars(select(Service).where(Service.branch_id == branch.id)).all())
        assert len(services) == 3

        hours = list(db.scalars(select(BusinessHour).where(BusinessHour.branch_id == branch.id)).all())
        assert len(hours) == 7

        # Existing demo shop remains untouched
        assert db.scalar(select(Branch).where(Branch.slug == "alkapuri-blade")) is not None
    finally:
        db.close()

    # Duplicate slug rejected
    assert onboard_main([
        "--slug", "royal-cuts",
        "--name", "Dup",
        "--area", "Alkapuri",
        "--address", "Addr",
        "--phone", "+91 98250 55556",
        "--owner-name", "Someone",
        "--owner-email", "other@royalcuts.in",
    ]) == 1

    # Password reset via getpass works and allows login
    reset_prompts = iter(["NewPilotPass99", "NewPilotPass99"])
    monkeypatch.setattr(getpass, "getpass", lambda _prompt="": next(reset_prompts))
    assert onboard_main([
        "--reset-password",
        "--owner-email", "rajesh@royalcuts.in",
    ]) == 0

    login_resp = client.post(
        "/api/auth/login",
        json={"email": "rajesh@royalcuts.in", "password": "NewPilotPass99"},
    )
    assert login_resp.status_code == 200
    assert "royal-cuts" in login_resp.json()["branch_slugs"]
