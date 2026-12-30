"""Customer auth, role isolation, connected demo ecosystem, and customer<->owner integration tests."""

from __future__ import annotations

from backend.database import SessionLocal
from backend.seed import seed_demo_database
from tests.conftest import login_headers


def _first_open_slot(client, slug: str, service_id: int) -> tuple[str, str]:
    meta = client.get("/api/meta").json()
    for d in meta["bookable_dates"]:
        slots = client.get(f"/api/shops/{slug}/slots?date={d}&service_id={service_id}").json()
        open_slot = next((s for s in slots.get("slots", []) if s["available"]), None)
        if open_slot:
            return d, open_slot["time"]
    raise AssertionError("No open slot available")


def test_customer_registration_login_profile_and_isolation(client):
    # Unauthenticated access rejected
    assert client.get("/api/customer/profile").status_code == 401
    assert client.get("/api/customer/bookings").status_code == 401

    # Register with Name + Phone + Password (no email required)
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Priya Shah",
            "phone": "+91 98250 44444",
            "password": "CustomerPass123",
        },
    )
    assert reg.status_code == 201, reg.text
    assert reg.json()["user"]["role"] == "customer"
    cust_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Duplicate phone registration rejected
    dup_reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Priya Duplicate",
            "phone": "+91 98250 44444",
            "password": "CustomerPass123",
        },
    )
    assert dup_reg.status_code == 409

    # Customer can log in using phone number
    phone_login = client.post(
        "/api/auth/login",
        json={"email": "+91 98250 44444", "password": "CustomerPass123"},
    )
    assert phone_login.status_code == 200

    # Customer CANNOT access owner endpoints
    assert client.get("/api/barber/shops/alkapuri-blade/dashboard", headers=cust_headers).status_code == 403

    # Owner CANNOT access customer-only endpoints
    owner_headers = login_headers(client, "alkapuri.demo@example.com")
    assert client.get("/api/customer/profile", headers=owner_headers).status_code == 403
    assert client.get("/api/customer/bookings", headers=owner_headers).status_code == 403

    # Profile view & update
    prof = client.get("/api/customer/profile", headers=cust_headers).json()["user"]
    assert prof["full_name"] == "Priya Shah"
    upd = client.patch(
        "/api/customer/profile",
        headers=cust_headers,
        json={"full_name": "Priya K. Shah", "email": "priya.k@example.com"},
    )
    assert upd.status_code == 200
    assert upd.json()["user"]["full_name"] == "Priya K. Shah"
    assert upd.json()["user"]["email"] == "priya.k@example.com"


def test_customer_owner_connected_booking_lifecycle(client):
    # Register Customer 1
    reg1 = client.post(
        "/api/auth/register",
        json={
            "full_name": "Neha Patel",
            "phone": "+91 98250 55501",
            "email": "neha.patel@example.com",
            "password": "CustomerPass123",
        },
    )
    assert reg1.status_code == 201
    c1_headers = {"Authorization": f"Bearer {reg1.json()['access_token']}"}

    # Register Customer 2 (for cross-customer isolation test)
    reg2 = client.post(
        "/api/auth/register",
        json={
            "full_name": "Amit Joshi",
            "phone": "+91 98250 55502",
            "password": "CustomerPass123",
        },
    )
    assert reg2.status_code == 201
    c2_headers = {"Authorization": f"Bearer {reg2.json()['access_token']}"}

    slug = "alkapuri-blade"
    shop = client.get(f"/api/shops/{slug}").json()
    svc_id = shop["services"][0]["id"]
    sched_date, sched_time = _first_open_slot(client, slug, svc_id)

    # Customer 1 creates appointment while logged in
    booked = client.post(
        f"/api/shops/{slug}/appointments",
        headers=c1_headers,
        json={
            "service_id": svc_id,
            "scheduled_date": sched_date,
            "scheduled_time": sched_time,
            "customer_name": "Neha Patel",
            "customer_phone": "+91 98250 55501",
        },
    )
    assert booked.status_code == 201
    code = booked.json()["ticket_code"]

    # Customer 1 sees it in their dashboard; Customer 2 does not and cannot cancel it
    c1_bookings = client.get("/api/customer/bookings", headers=c1_headers).json()
    assert any(a["ticket_code"] == code for a in c1_bookings["upcoming_appointments"])
    c2_bookings = client.get("/api/customer/bookings", headers=c2_headers).json()
    assert not any(a["ticket_code"] == code for a in c2_bookings["upcoming_appointments"])
    assert client.post(
        f"/api/tickets/{code}/cancel",
        headers=c2_headers,
        json={"reason": "hijack"},
    ).status_code == 403

    # Owner sees same booking in dashboard and approves it
    owner_headers = login_headers(client, "alkapuri.demo@example.com")
    dash = client.get(f"/api/barber/shops/{slug}/dashboard", headers=owner_headers).json()
    appt_row = next(a for a in dash["appointments"] if a["ticket_code"] == code)
    assert client.post(
        f"/api/barber/shops/{slug}/appointments/{appt_row['id']}/approve",
        headers=owner_headers,
    ).status_code == 200

    # Customer 1 checks in -> enters active_queue with live position & wait estimate
    assert client.post(f"/api/tickets/{code}/check-in", headers=c1_headers).status_code == 200
    c1_bookings = client.get("/api/customer/bookings", headers=c1_headers).json()
    q_item = next(q for q in c1_bookings["active_queue"] if q["ticket_code"] == code)
    assert q_item["position"] >= 1
    assert q_item["estimated_wait_minutes"] is not None

    # Owner starts & completes service -> moves to Customer 1's history
    dash = client.get(f"/api/barber/shops/{slug}/dashboard", headers=owner_headers).json()
    q_row = next(q for q in dash["queue"] if q["ticket_code"] == code)
    assert client.post(f"/api/barber/shops/{slug}/queue/{q_row['id']}/start", headers=owner_headers, json={}).status_code == 200
    assert client.post(f"/api/barber/shops/{slug}/queue/{q_row['id']}/complete", headers=owner_headers).status_code == 200

    c1_final = client.get("/api/customer/bookings", headers=c1_headers).json()
    assert not any(q["ticket_code"] == code for q in c1_final["active_queue"])
    assert any(h["ticket_code"] == code and h["status"] == "Completed" for h in c1_final["history"])


def test_connected_demo_customers_and_idempotency(client):
    owner_headers = login_headers(client, "alkapuri.demo@example.com")
    dash = client.get("/api/barber/shops/alkapuri-blade/dashboard", headers=owner_headers).json()

    # Customer A: upcoming appointment KR-2001
    ca_headers = login_headers(client, "aarav.demo@example.com", "demo-customer-123")
    ca_bookings = client.get("/api/customer/bookings", headers=ca_headers).json()
    assert any(a["ticket_code"] == "KR-2001" for a in ca_bookings["upcoming_appointments"])
    assert any(a["ticket_code"] == "KR-2001" for a in dash["appointments"])

    # Customer B: active queue entry KR-1002
    cb_headers = login_headers(client, "siddharth.demo@example.com", "demo-customer-123")
    cb_bookings = client.get("/api/customer/bookings", headers=cb_headers).json()
    q_b = next(q for q in cb_bookings["active_queue"] if q["ticket_code"] == "KR-1002")
    assert q_b["position"] == 1
    assert q_b["estimated_wait_minutes"] is not None

    # Customer C: completed history KR-4001 visible to both Customer C and Owner
    cc_headers = login_headers(client, "kabir.demo@example.com", "demo-customer-123")
    cc_bookings = client.get("/api/customer/bookings", headers=cc_headers).json()
    assert any(h["ticket_code"] == "KR-4001" and h["status"] == "Completed" for h in cc_bookings["history"])
    assert any(a["ticket_code"] == "KR-4001" and a["status"] == "Completed" for a in dash["appointments"])

    # Seeding is idempotent
    db = SessionLocal()
    try:
        assert seed_demo_database(db) is False
    finally:
        db.close()
