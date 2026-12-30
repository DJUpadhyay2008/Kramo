"""Authentication, JWT, and multi-tenant isolation tests."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import jwt

from backend.auth import ALGORITHM, hash_password, verify_password
from backend.config import get_settings
from tests.conftest import login_headers


def test_password_hashing():
    hashed = hash_password("MyStrongPass123")
    assert hashed != "MyStrongPass123"
    assert verify_password("MyStrongPass123", hashed) is True
    assert verify_password("wrong-pass", hashed) is False


def test_login_and_invalid_tokens(client):
    # Unauthenticated request rejected
    assert client.get("/api/barber/shops/alkapuri-blade/dashboard").status_code == 401

    # Wrong password rejected
    bad = client.post("/api/auth/login", json={"email": "alkapuri.demo@example.com", "password": "wrong"})
    assert bad.status_code == 401

    # Malformed token rejected
    malformed = client.get(
        "/api/barber/shops/alkapuri-blade/dashboard",
        headers={"Authorization": "Bearer not.a.jwt"},
    )
    assert malformed.status_code == 401

    # Expired token rejected
    settings = get_settings()
    expired_payload = {
        "sub": "1",
        "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
    }
    expired_token = jwt.encode(expired_payload, settings.SECRET_KEY, algorithm=ALGORITHM)
    expired = client.get(
        "/api/barber/shops/alkapuri-blade/dashboard",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired.status_code == 401


def test_tenant_isolation(client):
    headers = login_headers(client, "alkapuri.demo@example.com")

    # Can access own shop
    own = client.get("/api/barber/shops/alkapuri-blade/dashboard", headers=headers)
    assert own.status_code == 200

    # Cannot access another shop's dashboard, queue toggle, or settings
    assert client.get("/api/barber/shops/fatehgunj-grooming/dashboard", headers=headers).status_code == 403
    assert client.patch(
        "/api/barber/shops/fatehgunj-grooming/queue-toggle",
        headers=headers,
        json={"queue_paused": True, "pause_reason": "hijack"},
    ).status_code == 403
    assert client.patch(
        "/api/barber/shops/fatehgunj-grooming/settings",
        headers=headers,
        json={"is_open": False},
    ).status_code == 403

    # Cannot inject barber_id from another shop into walk-in
    svc_id = own.json()["services"][0]["id"]
    fatehgunj_shop = client.get("/api/shops/fatehgunj-grooming").json()
    other_barber_id = fatehgunj_shop["barbers"][0]["id"]
    bad_walkin = client.post(
        "/api/barber/shops/alkapuri-blade/walk-in",
        headers=headers,
        json={
            "customer_name": "Test Customer",
            "customer_phone": "+91 98250 11111",
            "service_id": svc_id,
            "preferred_barber_id": other_barber_id,
        },
    )
    assert bad_walkin.status_code == 404
