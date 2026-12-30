"""End-to-end customer booking, walk-in queue, and barber workflow tests."""

from __future__ import annotations

from tests.conftest import login_headers


def _first_available_slot(client, slug: str, service_id: int) -> tuple[str, str]:
    meta = client.get("/api/meta").json()
    for d in meta["bookable_dates"]:
        slots = client.get(f"/api/shops/{slug}/slots?date={d}&service_id={service_id}").json()
        open_slot = next((s for s in slots.get("slots", []) if s["available"]), None)
        if open_slot:
            return d, open_slot["time"]
    raise AssertionError("No available slots found in next 7 days")


def test_full_appointment_lifecycle_and_slot_release(client):
    shops = client.get("/api/shops").json()["shops"]
    assert len(shops) >= 1
    slug = "alkapuri-blade"
    detail = client.get(f"/api/shops/{slug}").json()
    service_id = detail["services"][0]["id"]
    sched_date, sched_time = _first_available_slot(client, slug, service_id)

    # 1. Customer requests appointment -> Pending Approval
    created = client.post(
        f"/api/shops/{slug}/appointments",
        json={
            "service_id": service_id,
            "scheduled_date": sched_date,
            "scheduled_time": sched_time,
            "customer_name": "Rohan Desai",
            "customer_phone": "+91 98250 77771",
            "notes": "Short trim",
        },
    )
    assert created.status_code == 201, created.text
    ticket_code = created.json()["ticket_code"]
    assert created.json()["status"] == "Pending Approval"

    # 2. Duplicate booking for same phone on same date rejected
    dup = client.post(
        f"/api/shops/{slug}/appointments",
        json={
            "service_id": service_id,
            "scheduled_date": sched_date,
            "scheduled_time": sched_time,
            "customer_name": "Rohan Desai",
            "customer_phone": "+91 98250 77771",
        },
    )
    assert dup.status_code == 409

    # 3. Owner approves appointment -> Confirmed
    headers = login_headers(client, "alkapuri.demo@example.com")
    dash = client.get(f"/api/barber/shops/{slug}/dashboard", headers=headers).json()
    appt_row = next(a for a in dash["appointments"] if a["ticket_code"] == ticket_code)
    app_resp = client.post(
        f"/api/barber/shops/{slug}/appointments/{appt_row['id']}/approve",
        headers=headers,
    )
    assert app_resp.status_code == 200
    assert client.get(f"/api/tickets/{ticket_code}").json()["status"] == "Confirmed"

    # 4. Customer checks in -> Arrived (joins active queue)
    checkin = client.post(f"/api/tickets/{ticket_code}/check-in")
    assert checkin.status_code == 200
    assert checkin.json()["status"] == "Arrived"
    assert checkin.json()["queue"]["in_queue"] is True

    # 5. Barber starts & completes service
    dash = client.get(f"/api/barber/shops/{slug}/dashboard", headers=headers).json()
    q_row = next(q for q in dash["queue"] if q["ticket_code"] == ticket_code)
    assert client.post(
        f"/api/barber/shops/{slug}/queue/{q_row['id']}/start",
        headers=headers,
        json={},
    ).status_code == 200
    assert client.post(
        f"/api/barber/shops/{slug}/queue/{q_row['id']}/complete",
        headers=headers,
    ).status_code == 200

    # 6. Terminal status cannot be mutated back
    reopen = client.patch(
        f"/api/barber/shops/{slug}/appointments/{appt_row['id']}/status",
        headers=headers,
        json={"status": "Arrived", "reason": ""},
    )
    assert reopen.status_code == 409


def test_walkin_queue_and_pause_flow(client):
    slug = "alkapuri-blade"
    detail = client.get(f"/api/shops/{slug}").json()
    service_id = detail["services"][0]["id"]
    headers = login_headers(client, "alkapuri.demo@example.com")

    # Customer joins walk-in queue
    join = client.post(
        f"/api/shops/{slug}/queue",
        json={
            "service_id": service_id,
            "customer_name": "Karan Mehta",
            "customer_phone": "+91 98250 88882",
        },
    )
    assert join.status_code == 201, join.text
    code = join.json()["ticket_code"]
    assert join.json()["status"] == "Pending Approval"

    # Owner approves walk-in -> Waiting with position & wait estimate
    dash = client.get(f"/api/barber/shops/{slug}/dashboard", headers=headers).json()
    req_row = next(p for p in dash["pending_approvals"] if p["ticket_code"] == code)
    assert client.post(
        f"/api/barber/shops/{slug}/queue/{req_row['id']}/approve",
        headers=headers,
    ).status_code == 200

    t = client.get(f"/api/tickets/{code}").json()
    assert t["status"] == "Waiting"
    assert t["queue"]["position"] >= 1
    assert t["queue"]["estimated_wait_minutes"] is not None

    # Owner pauses queue -> new walk-ins blocked (409)
    assert client.patch(
        f"/api/barber/shops/{slug}/queue-toggle",
        headers=headers,
        json={"queue_paused": True, "pause_reason": "Lunch break"},
    ).status_code == 200
    blocked = client.post(
        f"/api/shops/{slug}/queue",
        json={
            "service_id": service_id,
            "customer_name": "Late Walkin",
            "customer_phone": "+91 98250 88883",
        },
    )
    assert blocked.status_code == 409
    assert "Lunch break" in blocked.json()["detail"]

    # Customer cancels walk-in ticket
    assert client.post(
        f"/api/tickets/{code}/cancel",
        json={"reason": "Cannot wait"},
    ).status_code == 200
    assert client.get(f"/api/tickets/{code}").json()["status"] == "Cancelled"
