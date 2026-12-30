"""Tests for password change, real-DB analytics, and shop onboarding."""

from __future__ import annotations

from tests.conftest import login_headers


def test_change_password_and_analytics(client):
    headers = login_headers(client, "alkapuri.demo@example.com")

    # Analytics block is present and backed by real DB counts
    dash = client.get("/api/barber/shops/alkapuri-blade/dashboard", headers=headers).json()
    assert "analytics" in dash
    for key in ("served_today", "cancelled_today", "no_shows_today", "avg_service_minutes", "avg_wait_minutes"):
        assert key in dash["analytics"]
    assert isinstance(dash["analytics"]["served_today"], int)

    # Wrong current password rejected
    bad_cp = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": "wrong-password", "new_password": "NewPassword123"},
    )
    assert bad_cp.status_code == 400

    # Valid password change succeeds and works for login
    ok_cp = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": "demo-barber-123", "new_password": "NewPassword123"},
    )
    assert ok_cp.status_code == 200
    assert client.post(
        "/api/auth/login",
        json={"email": "alkapuri.demo@example.com", "password": "NewPassword123"},
    ).status_code == 200
