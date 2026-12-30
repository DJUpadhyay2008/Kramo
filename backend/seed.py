"""Idempotent demo seed data representing realistic Vadodara barber shops.

All businesses, names, addresses, and credentials here are sample demo records
so reviewers can test the full workflow locally without external services.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.auth import hash_password
from backend.models import (
    Appointment,
    Barber,
    Branch,
    Business,
    BusinessHour,
    QueueEntry,
    Service,
    User,
)
from backend.queue_engine import (
    compute_grace_expiry,
    log_history,
    log_notification,
    now_ist,
    today_ist_str,
    utcnow,
)


def _ensure_demo_customers(db: Session) -> bool:
    """Idempotently create demo customer accounts and link them to demo bookings on alkapuri-blade."""
    ab = db.scalar(select(Branch).where(Branch.slug == "alkapuri-blade", Branch.is_demo.is_(True)))
    if not ab:
        return False

    changed = False
    specs = [
        ("aarav.demo@example.com", "+91 98250 00444", "Yash Trivedi"),
        ("siddharth.demo@example.com", "+91 98250 00222", "Siddharth Shah"),
        ("kabir.demo@example.com", "+91 98250 01414", "Kabir Verma"),
    ]
    users_by_email: dict[str, User] = {}
    for email, phone, full_name in specs:
        u = db.scalar(select(User).where(User.email == email))
        if not u:
            u = User(
                email=email,
                phone=phone,
                password_hash=hash_password("demo-customer-123"),
                full_name=full_name,
                role="customer",
                business_id=None,
                is_active=True,
            )
            db.add(u)
            db.flush()
            changed = True
        users_by_email[email] = u

    cust_a = users_by_email["aarav.demo@example.com"]
    cust_b = users_by_email["siddharth.demo@example.com"]
    cust_c = users_by_email["kabir.demo@example.com"]

    a1 = db.scalar(select(Appointment).where(Appointment.ticket_code == "KR-2001"))
    if a1 and a1.customer_user_id is None:
        a1.customer_user_id = cust_a.id
        changed = True

    q2 = db.scalar(select(QueueEntry).where(QueueEntry.ticket_code == "KR-1002"))
    if q2 and q2.customer_user_id is None:
        q2.customer_user_id = cust_b.id
        changed = True

    a_completed = db.scalar(select(Appointment).where(Appointment.ticket_code == "KR-4001"))
    if not a_completed:
        svc = db.scalar(select(Service).where(Service.branch_id == ab.id).order_by(Service.id.asc()))
        barber = db.scalar(select(Barber).where(Barber.branch_id == ab.id).order_by(Barber.id.asc()))
        if svc:
            now_utc = utcnow()
            today = today_ist_str()
            a_completed = Appointment(
                ticket_code="KR-4001",
                branch_id=ab.id,
                service_id=svc.id,
                preferred_barber_id=barber.id if barber else None,
                assigned_barber_id=barber.id if barber else None,
                customer_user_id=cust_c.id,
                customer_name=cust_c.full_name,
                customer_phone=cust_c.phone,
                customer_email=cust_c.email,
                scheduled_date=today,
                scheduled_time="11:00",
                duration_minutes=svc.duration_minutes,
                price_inr=svc.price_inr,
                status="Completed",
                checked_in_at=now_utc - timedelta(hours=3, minutes=5),
                started_at=now_utc - timedelta(hours=3),
                completed_at=now_utc - timedelta(hours=2, minutes=35),
                notes="Completed earlier today",
            )
            db.add(a_completed)
            db.flush()
            log_history(
                db,
                branch_id=ab.id,
                ticket_code=a_completed.ticket_code,
                appointment_id=a_completed.id,
                event_type="completed",
                previous_status="In Service",
                new_status="Completed",
                actor_role="owner",
                actor_name="Rohan Patel",
                details=f"Completed {svc.name} for {cust_c.full_name}.",
            )
            changed = True

    if changed:
        db.commit()
    return changed


def seed_demo_database(db: Session) -> bool:
    """Populate sample Vadodara shops if the businesses table is empty.

    Returns True if seeding was performed, False if data already existed.
    """
    existing = db.scalar(select(Business.id).limit(1))
    if existing is not None:
        return _ensure_demo_customers(db)

    today = today_ist_str()
    tomorrow = (now_ist().date() + timedelta(days=1)).isoformat()
    now_utc = utcnow()

    shops_spec = [
        {
            "business": {
                "name": "Alkapuri Blade & Comb",
                "slug": "alkapuri-blade",
                "tagline": "Traditional haircuts and hot towel shaves in Alkapuri.",
                "description": "Demo sample shop used to showcase Kramo Barber Edition queue and appointment workflows in Alkapuri, Vadodara.",
            },
            "owner": {
                "email": "alkapuri.demo@example.com",
                "password": "demo-barber-123",
                "full_name": "Rohan Patel",
            },
            "branch": {
                "name": "Alkapuri Blade & Comb",
                "slug": "alkapuri-blade",
                "area": "Alkapuri",
                "address": "Ground Floor, R.C. Dutt Road (Demo Sample Address), Alkapuri, Vadodara 390007",
                "phone": "+91 265 000 0101",
                "description": "Three-chair men's grooming shop focusing on predictable waiting times for walk-ins and advance bookings.",
                "is_open": True,
                "queue_paused": False,
                "allow_walkins": True,
                "grace_period_minutes": 15,
                "default_slot_interval_minutes": 30,
            },
            "barbers": [
                {"name": "Rohan Patel", "specialty": "Classic cuts and beard shaping", "status": "busy"},
                {"name": "Imran Shaikh", "specialty": "Skin fades and scissor work", "status": "available"},
                {"name": "Devang Solanki", "specialty": "Hot towel shaves and trims", "status": "available"},
            ],
            "services": [
                {"name": "Classic Haircut", "description": "Consultation, precision cut, neck clean-up, and rinse.", "duration_minutes": 30, "price_inr": 250},
                {"name": "Beard Trim and Shape", "description": "Line-up, length taper, and soothing balm finish.", "duration_minutes": 20, "price_inr": 150},
                {"name": "Haircut and Beard Combo", "description": "Complete haircut paired with beard shaping and towel finish.", "duration_minutes": 45, "price_inr": 360},
                {"name": "Hot Towel Shave", "description": "Traditional straight-razor shave with warm towel prep.", "duration_minutes": 25, "price_inr": 200},
                {"name": "Head Massage", "description": "Relaxing oil massage with scalp tension release.", "duration_minutes": 20, "price_inr": 180},
            ],
            "closed_days": {1},  # Tuesday closed
        },
        {
            "business": {
                "name": "Fatehgunj Grooming House",
                "slug": "fatehgunj-grooming",
                "tagline": "Straightforward cuts near university road.",
                "description": "Demo sample shop illustrating appointment-first and walk-in coordination in Fatehgunj, Vadodara.",
            },
            "owner": {
                "email": "fatehgunj.demo@example.com",
                "password": "demo-barber-123",
                "full_name": "Karan Chauhan",
            },
            "branch": {
                "name": "Fatehgunj Grooming House",
                "slug": "fatehgunj-grooming",
                "area": "Fatehgunj",
                "address": "Shop 4, Main Circle Lane (Demo Sample Address), Fatehgunj, Vadodara 390002",
                "phone": "+91 265 000 0102",
                "description": "Fast, dependable neighborhood barber shop serving students and office regulars with clear slot intervals.",
                "is_open": True,
                "queue_paused": False,
                "allow_walkins": True,
                "grace_period_minutes": 10,
                "default_slot_interval_minutes": 30,
            },
            "barbers": [
                {"name": "Karan Chauhan", "specialty": "Short fades and student cuts", "status": "busy"},
                {"name": "Pratik Gohil", "specialty": "Beard line-ups and styling", "status": "available"},
            ],
            "services": [
                {"name": "Standard Haircut", "description": "Clean scissor or clipper haircut.", "duration_minutes": 25, "price_inr": 180},
                {"name": "Beard Trim", "description": "Even trim with cheek and neck definition.", "duration_minutes": 15, "price_inr": 120},
                {"name": "Haircut and Beard", "description": "Haircut and beard trim completed in one sitting.", "duration_minutes": 40, "price_inr": 280},
                {"name": "Clean Shave", "description": "Smooth shave with cold towel finish.", "duration_minutes": 20, "price_inr": 130},
            ],
            "closed_days": set(),
        },
        {
            "business": {
                "name": "Gotri Chair & Razor",
                "slug": "gotri-chair",
                "tagline": "Calm, punctual appointments in Gotri.",
                "description": "Demo sample shop showing how Kramo handles a paused queue and booked appointments in Gotri, Vadodara.",
            },
            "owner": {
                "email": "gotri.demo@example.com",
                "password": "demo-barber-123",
                "full_name": "Harshvardhan Jadeja",
            },
            "branch": {
                "name": "Gotri Chair & Razor",
                "slug": "gotri-chair",
                "area": "Gotri",
                "address": "First Floor, Gotri Main Road (Demo Sample Address), Gotri, Vadodara 390021",
                "phone": "+91 265 000 0103",
                "description": "Quiet two-chair shop currently demonstrating a temporary queue pause while barbers catch up on bookings.",
                "is_open": True,
                "queue_paused": True,
                "pause_reason": "Short break between afternoon appointments. Reopening shortly.",
                "allow_walkins": True,
                "grace_period_minutes": 15,
                "default_slot_interval_minutes": 30,
            },
            "barbers": [
                {"name": "Harshvardhan Jadeja", "specialty": "Scissor cuts and long hair", "status": "available"},
                {"name": "Nikhil Parmar", "specialty": "Classic taper and beard care", "status": "off_duty"},
            ],
            "services": [
                {"name": "Tailored Haircut", "description": "Scissor-first cut shaped to growth pattern.", "duration_minutes": 35, "price_inr": 300},
                {"name": "Beard Sculpt", "description": "Detailed beard trim and neckline shave.", "duration_minutes": 25, "price_inr": 200},
                {"name": "Full Grooming Session", "description": "Haircut, beard sculpt, and hot towel finish.", "duration_minutes": 60, "price_inr": 450},
            ],
            "closed_days": {0},  # Monday closed
        },
    ]

    created_branches: dict[str, tuple[Branch, list[Barber], list[Service]]] = {}

    for spec in shops_spec:
        biz = Business(**spec["business"], is_demo=True)
        db.add(biz)
        db.flush()

        owner_spec = spec["owner"]
        owner = User(
            email=owner_spec["email"],
            password_hash=hash_password(owner_spec["password"]),
            full_name=owner_spec["full_name"],
            role="owner",
            business_id=biz.id,
            is_active=True,
        )
        db.add(owner)
        db.flush()

        branch = Branch(business_id=biz.id, is_demo=True, **spec["branch"])
        db.add(branch)
        db.flush()

        barber_objs: list[Barber] = []
        for idx, b_spec in enumerate(spec["barbers"]):
            barber = Barber(
                branch_id=branch.id,
                user_id=owner.id if idx == 0 else None,
                name=b_spec["name"],
                specialty=b_spec["specialty"],
                status=b_spec["status"],
                is_active=True,
            )
            db.add(barber)
            barber_objs.append(barber)

        service_objs: list[Service] = []
        for idx, s_spec in enumerate(spec["services"]):
            svc = Service(
                branch_id=branch.id,
                sort_order=idx,
                is_active=True,
                **s_spec,
            )
            db.add(svc)
            service_objs.append(svc)

        for day in range(7):
            db.add(
                BusinessHour(
                    branch_id=branch.id,
                    day_of_week=day,
                    open_time="09:30",
                    close_time="21:00",
                    is_closed=day in spec["closed_days"],
                )
            )

        db.flush()
        created_branches[branch.slug] = (branch, barber_objs, service_objs)

    # Seed 3 realistic demo customer accounts (local/demo only)
    cust_a = User(
        email="aarav.demo@example.com",
        phone="+91 98250 00444",
        password_hash=hash_password("demo-customer-123"),
        full_name="Yash Trivedi",
        role="customer",
        business_id=None,
        is_active=True,
    )
    cust_b = User(
        email="siddharth.demo@example.com",
        phone="+91 98250 00222",
        password_hash=hash_password("demo-customer-123"),
        full_name="Siddharth Shah",
        role="customer",
        business_id=None,
        is_active=True,
    )
    cust_c = User(
        email="kabir.demo@example.com",
        phone="+91 98250 01414",
        password_hash=hash_password("demo-customer-123"),
        full_name="Kabir Verma",
        role="customer",
        business_id=None,
        is_active=True,
    )
    db.add_all([cust_a, cust_b, cust_c])
    db.flush()

    # Seed realistic live queue entries & appointments for Alkapuri Blade & Comb
    ab, ab_barbers, ab_services = created_branches["alkapuri-blade"]
    q1 = QueueEntry(
        ticket_code="KR-1001",
        branch_id=ab.id,
        service_id=ab_services[0].id,
        assigned_barber_id=ab_barbers[0].id,
        customer_name="Meet Desai",
        customer_phone="+91 98250 00111",
        entry_type="walk_in",
        status="In Service",
        position_order=1,
        estimated_duration_minutes=ab_services[0].duration_minutes,
        joined_at=now_utc - timedelta(minutes=22),
        started_at=now_utc - timedelta(minutes=12),
    )
    q2 = QueueEntry(
        ticket_code="KR-1002",
        branch_id=ab.id,
        service_id=ab_services[2].id,
        preferred_barber_id=ab_barbers[1].id,
        customer_user_id=cust_b.id,
        customer_name=cust_b.full_name,
        customer_phone=cust_b.phone,
        entry_type="walk_in",
        status="Arrived",
        position_order=2,
        estimated_duration_minutes=ab_services[2].duration_minutes,
        joined_at=now_utc - timedelta(minutes=14),
        arrived_at=now_utc - timedelta(minutes=5),
    )
    q3 = QueueEntry(
        ticket_code="KR-1003",
        branch_id=ab.id,
        service_id=ab_services[1].id,
        customer_name="Parth Mehta",
        customer_phone="+91 98250 00333",
        entry_type="walk_in",
        status="Waiting",
        position_order=3,
        estimated_duration_minutes=ab_services[1].duration_minutes,
        joined_at=now_utc - timedelta(minutes=8),
    )
    db.add_all([q1, q2, q3])
    db.flush()

    a1 = Appointment(
        ticket_code="KR-2001",
        branch_id=ab.id,
        service_id=ab_services[0].id,
        preferred_barber_id=ab_barbers[0].id,
        customer_user_id=cust_a.id,
        customer_name=cust_a.full_name,
        customer_phone=cust_a.phone,
        customer_email=cust_a.email,
        scheduled_date=today,
        scheduled_time="17:30",
        duration_minutes=ab_services[0].duration_minutes,
        price_inr=ab_services[0].price_inr,
        status="Confirmed",
        grace_expires_at=compute_grace_expiry(today, "17:30", ab.grace_period_minutes),
        notes="Regular side part trim",
    )
    a_completed = Appointment(
        ticket_code="KR-4001",
        branch_id=ab.id,
        service_id=ab_services[0].id,
        preferred_barber_id=ab_barbers[1].id,
        assigned_barber_id=ab_barbers[1].id,
        customer_user_id=cust_c.id,
        customer_name=cust_c.full_name,
        customer_phone=cust_c.phone,
        customer_email=cust_c.email,
        scheduled_date=today,
        scheduled_time="11:00",
        duration_minutes=ab_services[0].duration_minutes,
        price_inr=ab_services[0].price_inr,
        status="Completed",
        checked_in_at=now_utc - timedelta(hours=3, minutes=5),
        started_at=now_utc - timedelta(hours=3),
        completed_at=now_utc - timedelta(hours=2, minutes=35),
        notes="Completed earlier today",
    )
    a2 = Appointment(
        ticket_code="KR-2002",
        branch_id=ab.id,
        service_id=ab_services[2].id,
        preferred_barber_id=ab_barbers[2].id,
        customer_name="Ankit Joshi",
        customer_phone="+91 98250 00555",
        scheduled_date=today,
        scheduled_time="18:30",
        duration_minutes=ab_services[2].duration_minutes,
        price_inr=ab_services[2].price_inr,
        status="Confirmed",
        grace_expires_at=compute_grace_expiry(today, "18:30", ab.grace_period_minutes),
    )
    a3 = Appointment(
        ticket_code="KR-2003",
        branch_id=ab.id,
        service_id=ab_services[3].id,
        customer_name="Vishal Bhatt",
        customer_phone="+91 98250 00666",
        scheduled_date=tomorrow,
        scheduled_time="11:00",
        duration_minutes=ab_services[3].duration_minutes,
        price_inr=ab_services[3].price_inr,
        status="Confirmed",
        grace_expires_at=compute_grace_expiry(tomorrow, "11:00", ab.grace_period_minutes),
    )
    a_pending = Appointment(
        ticket_code="KR-3001",
        branch_id=ab.id,
        service_id=ab_services[2].id,
        preferred_barber_id=ab_barbers[1].id,
        customer_name="Harsh Modi",
        customer_phone="+91 98250 01212",
        customer_email="harsh.demo@example.com",
        scheduled_date=tomorrow,
        scheduled_time="15:00",
        duration_minutes=ab_services[2].duration_minutes,
        price_inr=ab_services[2].price_inr,
        status="Pending Approval",
        grace_expires_at=compute_grace_expiry(tomorrow, "15:00", ab.grace_period_minutes),
        notes="Prefer short fade on sides",
    )
    q_pending = QueueEntry(
        ticket_code="KR-3002",
        branch_id=ab.id,
        service_id=ab_services[1].id,
        customer_name="Chirag Rathod",
        customer_phone="+91 98250 01313",
        entry_type="walk_in",
        status="Pending Approval",
        position_order=99,
        estimated_duration_minutes=ab_services[1].duration_minutes,
        joined_at=now_utc - timedelta(minutes=3),
    )
    db.add_all([a1, a_completed, a2, a3, a_pending, q_pending])
    db.flush()

    log_history(
        db,
        branch_id=ab.id,
        ticket_code=a_completed.ticket_code,
        appointment_id=a_completed.id,
        event_type="completed",
        previous_status="In Service",
        new_status="Completed",
        actor_role="owner",
        actor_name="Rohan Patel",
        details=f"Completed {ab_services[0].name} for {cust_c.full_name}.",
    )

    log_history(
        db,
        branch_id=ab.id,
        ticket_code=a_pending.ticket_code,
        appointment_id=a_pending.id,
        event_type="requested",
        previous_status="",
        new_status="Pending Approval",
        actor_role="customer",
        actor_name=a_pending.customer_name,
        details=f"Requested {ab_services[2].name} for {tomorrow} at 15:00. Pending shop admin approval.",
    )
    log_history(
        db,
        branch_id=ab.id,
        ticket_code=q_pending.ticket_code,
        queue_entry_id=q_pending.id,
        event_type="walk_in_requested",
        previous_status="",
        new_status="Pending Approval",
        actor_role="customer",
        actor_name=q_pending.customer_name,
        details="Requested walk-in queue slot. Pending shop admin approval.",
    )
    log_notification(
        db,
        branch_id=ab.id,
        ticket_code=a_pending.ticket_code,
        phone_or_email="shop-admin",
        channel="admin_inbox",
        message=f"Approval needed: {a_pending.customer_name} requested {ab_services[2].name} ({a_pending.ticket_code}) on {tomorrow} at 15:00.",
    )
    log_notification(
        db,
        branch_id=ab.id,
        ticket_code=q_pending.ticket_code,
        phone_or_email="shop-admin",
        channel="admin_inbox",
        message=f"Approval needed: {q_pending.customer_name} requested walk-in queue ({q_pending.ticket_code}).",
    )

    log_history(
        db,
        branch_id=ab.id,
        ticket_code=q1.ticket_code,
        queue_entry_id=q1.id,
        event_type="started",
        previous_status="Waiting",
        new_status="In Service",
        actor_role="owner",
        actor_name="Rohan Patel",
        details="Started Classic Haircut with Rohan Patel.",
    )
    log_history(
        db,
        branch_id=ab.id,
        ticket_code=a1.ticket_code,
        appointment_id=a1.id,
        event_type="booked",
        previous_status="",
        new_status="Confirmed",
        actor_role="customer",
        actor_name="Yash Trivedi",
        details=f"Appointment booked for {today} at 17:30.",
    )
    log_notification(
        db,
        branch_id=ab.id,
        ticket_code=a1.ticket_code,
        phone_or_email=a1.customer_phone,
        message=f"Demo reminder queued: Your appointment {a1.ticket_code} at Alkapuri Blade & Comb is set for {today} at 17:30. Grace period: 15 min.",
    )

    # Seed one active walk-in for Fatehgunj Grooming House
    fg, fg_barbers, fg_services = created_branches["fatehgunj-grooming"]
    fg_q1 = QueueEntry(
        ticket_code="KR-1101",
        branch_id=fg.id,
        service_id=fg_services[0].id,
        assigned_barber_id=fg_barbers[0].id,
        customer_name="Dhruv Rana",
        customer_phone="+91 98250 00777",
        entry_type="walk_in",
        status="In Service",
        position_order=1,
        estimated_duration_minutes=fg_services[0].duration_minutes,
        joined_at=now_utc - timedelta(minutes=16),
        started_at=now_utc - timedelta(minutes=10),
    )
    fg_q2 = QueueEntry(
        ticket_code="KR-1102",
        branch_id=fg.id,
        service_id=fg_services[1].id,
        customer_name="Kunal Dave",
        customer_phone="+91 98250 00888",
        entry_type="walk_in",
        status="Waiting",
        position_order=2,
        estimated_duration_minutes=fg_services[1].duration_minutes,
        joined_at=now_utc - timedelta(minutes=6),
    )
    db.add_all([fg_q1, fg_q2])
    db.flush()

    fg_a1 = Appointment(
        ticket_code="KR-2101",
        branch_id=fg.id,
        service_id=fg_services[2].id,
        customer_name="Jayesh Pandya",
        customer_phone="+91 98250 00999",
        scheduled_date=today,
        scheduled_time="19:00",
        duration_minutes=fg_services[2].duration_minutes,
        price_inr=fg_services[2].price_inr,
        status="Confirmed",
        grace_expires_at=compute_grace_expiry(today, "19:00", fg.grace_period_minutes),
    )
    db.add(fg_a1)
    log_history(
        db,
        branch_id=fg.id,
        ticket_code=fg_a1.ticket_code,
        event_type="booked",
        previous_status="",
        new_status="Confirmed",
        actor_role="customer",
        actor_name="Jayesh Pandya",
        details=f"Appointment booked for {today} at 19:00.",
    )

    # Seed one paused queue notification for Gotri Chair & Razor
    gt, _gt_barbers, gt_services = created_branches["gotri-chair"]
    gt_a1 = Appointment(
        ticket_code="KR-2201",
        branch_id=gt.id,
        service_id=gt_services[0].id,
        customer_name="Samarth Vyas",
        customer_phone="+91 98250 01010",
        scheduled_date=tomorrow,
        scheduled_time="16:00",
        duration_minutes=gt_services[0].duration_minutes,
        price_inr=gt_services[0].price_inr,
        status="Confirmed",
        grace_expires_at=compute_grace_expiry(tomorrow, "16:00", gt.grace_period_minutes),
    )
    db.add(gt_a1)
    log_history(
        db,
        branch_id=gt.id,
        ticket_code="QUEUE",
        event_type="queue_paused",
        previous_status="Accepting",
        new_status="Paused",
        actor_role="owner",
        actor_name="Harshvardhan Jadeja",
        details="Short break between afternoon appointments. Reopening shortly.",
    )

    db.commit()
    return True
