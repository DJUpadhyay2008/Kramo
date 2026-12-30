"""Public customer-facing API endpoints (no private customer data leaked)."""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.auth import get_optional_current_user
from backend.config import get_settings
from backend.database import get_db
from backend.events import event_bus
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
    ACTIVE_APPT_STATUSES,
    ACTIVE_QUEUE_STATUSES,
    PENDING_STATUS,
    calculate_queue_snapshot,
    compute_available_slots,
    compute_grace_expiry,
    generate_ticket_code,
    has_duplicate_active_appointment,
    has_duplicate_active_entry,
    lock_branch_for_update,
    log_history,
    log_notification,
    mask_phone,
    next_position_order,
    now_ist,
    utcnow,
)
from backend.schemas import (
    AppointmentCreateRequest,
    QueueJoinRequest,
    TicketCancelRequest,
    TicketRescheduleRequest,
)

router = APIRouter(prefix="/api", tags=["public"])

DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _get_branch_or_404(db: Session, slug: str) -> Branch:
    branch = db.scalar(select(Branch).where(Branch.slug == slug))
    if not branch:
        raise HTTPException(status_code=404, detail="Barber shop not found.")
    return branch


def _assert_ticket_mutation_allowed(
    current_user: User | None,
    queue_entry: QueueEntry | None,
    appointment: Appointment | None,
) -> None:
    owner_user_id = (
        (queue_entry.customer_user_id if queue_entry else None)
        or (appointment.customer_user_id if appointment else None)
    )
    if (
        owner_user_id is not None
        and current_user is not None
        and current_user.role == "customer"
        and current_user.id != owner_user_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to modify another customer's ticket.",
        )


def _serialize_branch_card(db: Session, branch: Branch) -> dict:
    snap = calculate_queue_snapshot(db, branch)
    active_services = list(
        db.scalars(
            select(Service)
            .where(Service.branch_id == branch.id, Service.is_active.is_(True))
            .order_by(Service.sort_order.asc(), Service.id.asc())
        ).all()
    )
    min_price = min((s.price_inr for s in active_services), default=None)
    return {
        "id": branch.id,
        "slug": branch.slug,
        "name": branch.name,
        "area": branch.area,
        "address": branch.address,
        "city": branch.city,
        "state": branch.state,
        "phone": branch.phone,
        "description": branch.description,
        "is_open": branch.is_open,
        "queue_paused": branch.queue_paused,
        "pause_reason": branch.pause_reason,
        "allow_walkins": branch.allow_walkins,
        "grace_period_minutes": branch.grace_period_minutes,
        "is_demo": branch.is_demo,
        "services_count": len(active_services),
        "starting_price_inr": min_price,
        "queue": {
            "waiting_count": snap["waiting_count"],
            "in_service_count": snap["in_service_count"],
            "active_barbers_count": snap["active_barbers_count"],
            "available_barbers_count": snap["available_barbers_count"],
            "estimated_wait_minutes": snap["estimated_wait_minutes"],
            "estimate_note": snap["estimate_note"],
            "is_estimate": True,
        },
    }


def _serialize_ticket(db: Session, ticket_code: str) -> dict:
    code = ticket_code.strip().upper()
    queue_entry = db.scalar(select(QueueEntry).where(QueueEntry.ticket_code == code))
    appointment = db.scalar(select(Appointment).where(Appointment.ticket_code == code))

    if not queue_entry and not appointment:
        raise HTTPException(
            status_code=404,
            detail=f"No ticket found with code {code}. Check the code and try again.",
        )

    branch_id = queue_entry.branch_id if queue_entry else appointment.branch_id
    branch = db.get(Branch, branch_id)
    service_id = queue_entry.service_id if queue_entry else appointment.service_id
    service = db.get(Service, service_id)

    assigned_barber = None
    preferred_barber = None
    assigned_id = (queue_entry.assigned_barber_id if queue_entry and queue_entry.assigned_barber_id else (appointment.assigned_barber_id if appointment else None))
    preferred_id = (queue_entry.preferred_barber_id if queue_entry and queue_entry.preferred_barber_id else (appointment.preferred_barber_id if appointment else None))
    if assigned_id:
        assigned_barber = db.get(Barber, assigned_id)
    if preferred_id:
        preferred_barber = db.get(Barber, preferred_id)

    snap = calculate_queue_snapshot(db, branch)
    entry_est = snap["entry_estimates"].get(queue_entry.id) if queue_entry else None

    if queue_entry:
        current_status = queue_entry.status
        ticket_kind = "queue" if queue_entry.entry_type == "walk_in" else "appointment"
        customer_name = queue_entry.customer_name
        phone_masked = mask_phone(queue_entry.customer_phone)
        duration_minutes = queue_entry.estimated_duration_minutes
        created_at = queue_entry.joined_at
    else:
        current_status = appointment.status
        ticket_kind = "appointment"
        customer_name = appointment.customer_name
        phone_masked = mask_phone(appointment.customer_phone)
        duration_minutes = appointment.duration_minutes
        created_at = appointment.created_at

    can_check_in = current_status in {"Waiting", "Confirmed"} and branch.is_open
    can_cancel = current_status in {PENDING_STATUS, "Waiting", "Confirmed", "Arrived"}
    can_reschedule = appointment is not None and appointment.status in {PENDING_STATUS, "Confirmed"}

    decline_or_cancel_reason = ""
    if appointment and appointment.status in {"Cancelled", "Declined", "No-show"}:
        decline_or_cancel_reason = appointment.cancel_reason or ""

    return {
        "ticket_code": code,
        "kind": ticket_kind,
        "status": current_status,
        "requires_approval": current_status == PENDING_STATUS,
        "status_reason": decline_or_cancel_reason,
        "customer_name": customer_name,
        "customer_phone_masked": phone_masked,
        "service": {
            "id": service.id if service else None,
            "name": service.name if service else "Service",
            "duration_minutes": duration_minutes,
            "price_inr": appointment.price_inr if appointment else (service.price_inr if service else None),
        },
        "branch": {
            "slug": branch.slug,
            "name": branch.name,
            "area": branch.area,
            "address": branch.address,
            "phone": branch.phone,
            "is_open": branch.is_open,
            "queue_paused": branch.queue_paused,
            "pause_reason": branch.pause_reason,
            "grace_period_minutes": branch.grace_period_minutes,
            "is_demo": branch.is_demo,
        },
        "preferred_barber": preferred_barber.name if preferred_barber else "Any available barber",
        "assigned_barber": assigned_barber.name if assigned_barber else None,
        "appointment": (
            {
                "scheduled_date": appointment.scheduled_date,
                "scheduled_time": appointment.scheduled_time,
                "grace_expires_at": appointment.grace_expires_at.isoformat() if appointment.grace_expires_at else None,
                "notes": appointment.notes,
                "deposit_amount_inr": appointment.deposit_amount_inr,
            }
            if appointment
            else None
        ),
        "queue": {
            "in_queue": queue_entry is not None and queue_entry.status in ACTIVE_QUEUE_STATUSES,
            "pending_approval": queue_entry is not None and queue_entry.status == PENDING_STATUS,
            "position": entry_est["position"] if entry_est else None,
            "customers_ahead": entry_est["customers_ahead"] if entry_est else None,
            "estimated_wait_minutes": (
                None if (branch.queue_paused and queue_entry and queue_entry.status in {"Waiting", "Arrived"})
                else (entry_est["estimated_wait_minutes"] if entry_est else None)
            ),
            "is_estimate": True,
            "estimate_note": (
                "Waiting for shop admin approval before joining the live queue"
                if queue_entry and queue_entry.status == PENDING_STATUS
                else (
                    branch.pause_reason or "Queue is temporarily paused"
                    if branch.queue_paused and queue_entry and queue_entry.status in {"Waiting", "Arrived"}
                    else snap["estimate_note"]
                )
            ),
        },
        "actions": {
            "can_check_in": can_check_in,
            "can_cancel": can_cancel,
            "can_reschedule": can_reschedule,
        },
        "created_at": created_at.isoformat() if created_at else None,
    }


DEMO_OWNER_SPECS = [
    ("alkapuri.demo@example.com", "Alkapuri Blade & Comb"),
    ("fatehgunj.demo@example.com", "Fatehgunj Grooming House"),
]

DEMO_CUSTOMER_SPECS = [
    ("aarav.demo@example.com", "Customer A — Upcoming booking"),
    ("siddharth.demo@example.com", "Customer B — Live queue"),
    ("kabir.demo@example.com", "Customer C — Booking history"),
]


@router.get("/meta")
def get_meta(db: Session = Depends(get_db)):
    settings = get_settings()
    local_today = now_ist().date()

    demo_owners: list[dict] = []
    demo_customers: list[dict] = []

    if settings.ENABLE_PUBLIC_DEMO_LOGIN:
        for email, shop_label in DEMO_OWNER_SPECS:
            user = db.scalar(
                select(User).where(
                    User.email == email,
                    User.role == "owner",
                    User.is_active.is_(True),
                    User.business_id.is_not(None),
                )
            )
            if not user:
                continue
            biz = db.get(Business, user.business_id)
            branch = db.scalar(
                select(Branch).where(
                    Branch.business_id == user.business_id,
                    Branch.is_demo.is_(True),
                )
            )
            if biz and biz.is_demo and branch:
                demo_owners.append({"shop": branch.name or shop_label, "email": user.email})

        for email, label in DEMO_CUSTOMER_SPECS:
            user = db.scalar(
                select(User).where(
                    User.email == email,
                    User.role == "customer",
                    User.is_active.is_(True),
                )
            )
            if user:
                demo_customers.append({"label": label, "email": user.email})

    demo_available = bool(
        settings.ENABLE_PUBLIC_DEMO_LOGIN and (demo_owners or demo_customers)
    )

    return {
        "app_name": settings.APP_NAME,
        "market": "Vadodara, Gujarat, India",
        "data_source": settings.data_source_label,
        "is_demo_mode": demo_available,
        "demo_login": {
            "enabled": settings.ENABLE_PUBLIC_DEMO_LOGIN,
            "owners": demo_owners,
            "customers": demo_customers,
        },
        "today_ist": local_today.isoformat(),
        "bookable_dates": [(local_today + timedelta(days=i)).isoformat() for i in range(7)],
    }


@router.get("/shops")
def list_shops(
    area: str | None = Query(default=None),
    q: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
):
    stmt = select(Branch).order_by(Branch.id.asc())
    branches = list(db.scalars(stmt).all())

    if area and area.lower() != "all":
        branches = [b for b in branches if b.area.lower() == area.lower()]
    if q:
        needle = q.strip().lower()
        branches = [
            b
            for b in branches
            if needle in b.name.lower() or needle in b.area.lower() or needle in b.address.lower()
        ]
    if status_filter == "open":
        branches = [b for b in branches if b.is_open and not b.queue_paused]
    elif status_filter == "paused":
        branches = [b for b in branches if b.is_open and b.queue_paused]
    elif status_filter == "closed":
        branches = [b for b in branches if not b.is_open]

    all_areas = sorted({b.area for b in db.scalars(select(Branch)).all()})
    settings = get_settings()
    return {
        "data_source": settings.data_source_label,
        "areas": all_areas,
        "shops": [_serialize_branch_card(db, b) for b in branches],
    }


@router.get("/shops/{slug}")
def get_shop_detail(slug: str, db: Session = Depends(get_db)):
    branch = _get_branch_or_404(db, slug)
    snap = calculate_queue_snapshot(db, branch)

    services = list(
        db.scalars(
            select(Service)
            .where(Service.branch_id == branch.id, Service.is_active.is_(True))
            .order_by(Service.sort_order.asc(), Service.id.asc())
        ).all()
    )
    barbers = list(
        db.scalars(
            select(Barber)
            .where(Barber.branch_id == branch.id, Barber.is_active.is_(True))
            .order_by(Barber.id.asc())
        ).all()
    )
    hours = list(
        db.scalars(
            select(BusinessHour)
            .where(BusinessHour.branch_id == branch.id)
            .order_by(BusinessHour.day_of_week.asc())
        ).all()
    )

    # Anonymized live queue preview (never exposes customer names or phone numbers publicly)
    active_entries = list(
        db.scalars(
            select(QueueEntry)
            .where(
                QueueEntry.branch_id == branch.id,
                QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
            )
            .order_by(QueueEntry.position_order.asc(), QueueEntry.joined_at.asc(), QueueEntry.id.asc())
        ).all()
    )
    public_queue_board = []
    for entry in active_entries:
        est = snap["entry_estimates"].get(entry.id, {})
        public_queue_board.append(
            {
                "position": est.get("position"),
                "status": entry.status,
                "entry_type": entry.entry_type,
                "duration_minutes": entry.estimated_duration_minutes,
                "estimated_wait_minutes": None if (branch.queue_paused and entry.status != "In Service") else est.get("estimated_wait_minutes"),
            }
        )

    pending_q_count = db.scalar(
        select(func.count(QueueEntry.id)).where(
            QueueEntry.branch_id == branch.id,
            QueueEntry.status == PENDING_STATUS,
        )
    ) or 0
    pending_a_count = db.scalar(
        select(func.count(Appointment.id)).where(
            Appointment.branch_id == branch.id,
            Appointment.status == PENDING_STATUS,
        )
    ) or 0

    return {
        "id": branch.id,
        "slug": branch.slug,
        "name": branch.name,
        "area": branch.area,
        "address": branch.address,
        "city": branch.city,
        "state": branch.state,
        "phone": branch.phone,
        "description": branch.description,
        "is_open": branch.is_open,
        "queue_paused": branch.queue_paused,
        "pause_reason": branch.pause_reason,
        "allow_walkins": branch.allow_walkins,
        "grace_period_minutes": branch.grace_period_minutes,
        "default_slot_interval_minutes": branch.default_slot_interval_minutes,
        "is_demo": branch.is_demo,
        "requires_admin_approval": True,
        "pending_approval_count": pending_q_count + pending_a_count,
        "services": [
            {
                "id": s.id,
                "name": s.name,
                "description": s.description,
                "duration_minutes": s.duration_minutes,
                "price_inr": s.price_inr,
            }
            for s in services
        ],
        "barbers": [
            {
                "id": b.id,
                "name": b.name,
                "specialty": b.specialty,
                "status": b.status,
            }
            for b in barbers
        ],
        "hours": [
            {
                "day_of_week": h.day_of_week,
                "day_name": DAY_NAMES[h.day_of_week],
                "open_time": h.open_time,
                "close_time": h.close_time,
                "is_closed": h.is_closed,
            }
            for h in hours
        ],
        "queue": {
            "waiting_count": snap["waiting_count"],
            "in_service_count": snap["in_service_count"],
            "active_barbers_count": snap["active_barbers_count"],
            "available_barbers_count": snap["available_barbers_count"],
            "estimated_wait_minutes": snap["estimated_wait_minutes"],
            "estimate_note": snap["estimate_note"],
            "is_estimate": True,
            "board": public_queue_board,
        },
    }


@router.get("/shops/{slug}/slots")
def get_available_slots(
    slug: str,
    date_str: str = Query(alias="date"),
    service_id: int = Query(),
    barber_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
):
    branch = _get_branch_or_404(db, slug)
    try:
        date.fromisoformat(date_str)
    except ValueError:
        raise HTTPException(status_code=400, detail="Date must use YYYY-MM-DD format.")

    service = db.scalar(
        select(Service).where(
            Service.id == service_id,
            Service.branch_id == branch.id,
            Service.is_active.is_(True),
        )
    )
    if not service:
        raise HTTPException(status_code=404, detail="Selected service was not found.")

    return compute_available_slots(db, branch, date_str, service, preferred_barber_id=barber_id)


@router.post("/shops/{slug}/appointments", status_code=status.HTTP_201_CREATED)
def create_appointment(
    slug: str,
    payload: AppointmentCreateRequest,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    branch = _get_branch_or_404(db, slug)
    lock_branch_for_update(db, branch.id)
    service = db.scalar(
        select(Service).where(
            Service.id == payload.service_id,
            Service.branch_id == branch.id,
            Service.is_active.is_(True),
        )
    )
    if not service:
        raise HTTPException(status_code=404, detail="Selected service is unavailable.")

    if payload.preferred_barber_id is not None:
        barber = db.scalar(
            select(Barber).where(
                Barber.id == payload.preferred_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
            )
        )
        if not barber:
            raise HTTPException(status_code=404, detail="Selected barber was not found at this shop.")

    dup_code = has_duplicate_active_appointment(
        db, branch.id, payload.customer_phone, payload.scheduled_date
    )
    if dup_code:
        raise HTTPException(
            status_code=409,
            detail=f"An active appointment ({dup_code}) already exists for this phone number on {payload.scheduled_date}. Cancel or reschedule that ticket first.",
        )

    slot_data = compute_available_slots(
        db, branch, payload.scheduled_date, service, preferred_barber_id=payload.preferred_barber_id
    )
    matching = next((s for s in slot_data["slots"] if s["time"] == payload.scheduled_time), None)
    if not matching or not matching["available"]:
        raise HTTPException(
            status_code=409,
            detail="That time slot is no longer available. Please pick another open slot.",
        )

    code = generate_ticket_code(db, prefix="KR")
    grace_at = compute_grace_expiry(
        payload.scheduled_date, payload.scheduled_time, branch.grace_period_minutes
    )
    appt = Appointment(
        ticket_code=code,
        branch_id=branch.id,
        service_id=service.id,
        preferred_barber_id=payload.preferred_barber_id,
        customer_user_id=current_user.id if (current_user and current_user.role == "customer") else None,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        customer_email=str(payload.customer_email) if payload.customer_email else None,
        scheduled_date=payload.scheduled_date,
        scheduled_time=payload.scheduled_time,
        duration_minutes=service.duration_minutes,
        price_inr=service.price_inr,
        status=PENDING_STATUS,
        grace_expires_at=grace_at,
        notes=payload.notes,
        deposit_amount_inr=0,
    )
    db.add(appt)
    db.flush()

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=code,
        appointment_id=appt.id,
        event_type="requested",
        previous_status="",
        new_status=PENDING_STATUS,
        actor_role="customer",
        actor_name=payload.customer_name,
        details=f"Requested {service.name} for {payload.scheduled_date} at {payload.scheduled_time}. Pending shop admin approval.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=code,
        phone_or_email=payload.customer_email or payload.customer_phone,
        message=f"Request received ({code}) at {branch.name} on {payload.scheduled_date} at {payload.scheduled_time}. Waiting for shop admin approval.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=code,
        phone_or_email="shop-admin",
        channel="admin_inbox",
        message=f"Approval needed: {payload.customer_name} requested {service.name} ({code}) on {payload.scheduled_date} at {payload.scheduled_time}.",
    )
    db.commit()

    event_bus.publish(
        f"branch:{branch.slug}",
        "appointment_requested",
        {"ticket_code": code, "customer_name": payload.customer_name, "service": service.name},
    )
    return _serialize_ticket(db, code)


@router.post("/shops/{slug}/queue", status_code=status.HTTP_201_CREATED)
def join_walkin_queue(
    slug: str,
    payload: QueueJoinRequest,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    branch = _get_branch_or_404(db, slug)
    lock_branch_for_update(db, branch.id)
    if not branch.is_open:
        raise HTTPException(status_code=409, detail="This shop is currently closed.")
    if not branch.allow_walkins:
        raise HTTPException(status_code=409, detail="Walk-in queue is disabled for this shop. Please book an appointment.")
    if branch.queue_paused:
        reason = branch.pause_reason or "Queue is temporarily paused by the shop."
        raise HTTPException(status_code=409, detail=reason)

    service = db.scalar(
        select(Service).where(
            Service.id == payload.service_id,
            Service.branch_id == branch.id,
            Service.is_active.is_(True),
        )
    )
    if not service:
        raise HTTPException(status_code=404, detail="Selected service is unavailable.")

    if payload.preferred_barber_id is not None:
        barber = db.scalar(
            select(Barber).where(
                Barber.id == payload.preferred_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
            )
        )
        if not barber:
            raise HTTPException(status_code=404, detail="Selected barber was not found at this shop.")

    dup_code = has_duplicate_active_entry(db, branch.id, payload.customer_phone)
    if dup_code:
        raise HTTPException(
            status_code=409,
            detail=f"You already have an active queue ticket ({dup_code}) at this shop.",
        )

    code = generate_ticket_code(db, prefix="KR")
    entry = QueueEntry(
        ticket_code=code,
        branch_id=branch.id,
        service_id=service.id,
        preferred_barber_id=payload.preferred_barber_id,
        customer_user_id=current_user.id if (current_user and current_user.role == "customer") else None,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        entry_type="walk_in",
        status=PENDING_STATUS,
        position_order=next_position_order(db, branch.id),
        estimated_duration_minutes=service.duration_minutes,
    )
    db.add(entry)
    db.flush()

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=code,
        queue_entry_id=entry.id,
        event_type="walk_in_requested",
        previous_status="",
        new_status=PENDING_STATUS,
        actor_role="customer",
        actor_name=payload.customer_name,
        details=f"Requested walk-in queue slot for {service.name} ({service.duration_minutes} min). Pending shop admin approval.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=code,
        phone_or_email=payload.customer_phone,
        message=f"Queue request {code} received for {branch.name}. Waiting for shop admin approval.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=code,
        phone_or_email="shop-admin",
        channel="admin_inbox",
        message=f"Approval needed: {payload.customer_name} requested walk-in queue for {service.name} ({code}).",
    )
    db.commit()

    event_bus.publish(
        f"branch:{branch.slug}",
        "queue_requested",
        {"ticket_code": code, "customer_name": payload.customer_name, "service": service.name},
    )
    return _serialize_ticket(db, code)


@router.get("/tickets/{ticket_code}")
def get_ticket(ticket_code: str, db: Session = Depends(get_db)):
    return _serialize_ticket(db, ticket_code)


@router.post("/tickets/{ticket_code}/check-in")
def check_in_ticket(
    ticket_code: str,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    code = ticket_code.strip().upper()
    queue_entry = db.scalar(select(QueueEntry).where(QueueEntry.ticket_code == code))
    appointment = db.scalar(select(Appointment).where(Appointment.ticket_code == code))

    if not queue_entry and not appointment:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    _assert_ticket_mutation_allowed(current_user, queue_entry, appointment)

    branch = db.get(Branch, queue_entry.branch_id if queue_entry else appointment.branch_id)
    lock_branch_for_update(db, branch.id)
    if not branch.is_open:
        raise HTTPException(status_code=409, detail="Shop is currently closed.")

    now = utcnow()
    if queue_entry:
        if queue_entry.status not in {"Waiting", "Confirmed"}:
            raise HTTPException(
                status_code=409,
                detail=f"Ticket cannot be checked in from status '{queue_entry.status}'.",
            )
        prev = queue_entry.status
        queue_entry.status = "Arrived"
        queue_entry.arrived_at = now
        if appointment:
            appointment.status = "Arrived"
            appointment.checked_in_at = now
        log_history(
            db,
            branch_id=branch.id,
            ticket_code=code,
            queue_entry_id=queue_entry.id,
            appointment_id=appointment.id if appointment else None,
            event_type="checked_in",
            previous_status=prev,
            new_status="Arrived",
            actor_role="customer",
            actor_name=queue_entry.customer_name,
            details="Customer checked in at the shop.",
        )
    else:
        if appointment.status != "Confirmed":
            raise HTTPException(
                status_code=409,
                detail=f"Appointment cannot be checked in from status '{appointment.status}'.",
            )
        prev = appointment.status
        appointment.status = "Arrived"
        appointment.checked_in_at = now
        new_q = QueueEntry(
            ticket_code=code,
            branch_id=branch.id,
            service_id=appointment.service_id,
            appointment_id=appointment.id,
            preferred_barber_id=appointment.preferred_barber_id,
            assigned_barber_id=appointment.assigned_barber_id,
            customer_name=appointment.customer_name,
            customer_phone=appointment.customer_phone,
            entry_type="appointment",
            status="Arrived",
            position_order=next_position_order(db, branch.id),
            estimated_duration_minutes=appointment.duration_minutes,
            arrived_at=now,
        )
        db.add(new_q)
        db.flush()
        log_history(
            db,
            branch_id=branch.id,
            ticket_code=code,
            queue_entry_id=new_q.id,
            appointment_id=appointment.id,
            event_type="checked_in",
            previous_status=prev,
            new_status="Arrived",
            actor_role="customer",
            actor_name=appointment.customer_name,
            details="Appointment holder checked in and joined the active queue.",
        )

    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "ticket_checked_in", {"ticket_code": code})
    event_bus.publish(f"ticket:{code}", "updated", {"status": "Arrived"})
    return _serialize_ticket(db, code)


@router.post("/tickets/{ticket_code}/cancel")
def cancel_ticket(
    ticket_code: str,
    payload: TicketCancelRequest,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    code = ticket_code.strip().upper()
    queue_entry = db.scalar(select(QueueEntry).where(QueueEntry.ticket_code == code))
    appointment = db.scalar(select(Appointment).where(Appointment.ticket_code == code))

    if not queue_entry and not appointment:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    _assert_ticket_mutation_allowed(current_user, queue_entry, appointment)

    branch = db.get(Branch, queue_entry.branch_id if queue_entry else appointment.branch_id)
    now = utcnow()
    reason = payload.reason.strip() or "Cancelled by customer"

    if queue_entry and queue_entry.status not in {PENDING_STATUS, "Waiting", "Confirmed", "Arrived"}:
        raise HTTPException(
            status_code=409,
            detail=f"Ticket cannot be cancelled from status '{queue_entry.status}'.",
        )
    if appointment and appointment.status not in ACTIVE_APPT_STATUSES:
        raise HTTPException(
            status_code=409,
            detail=f"Appointment cannot be cancelled from status '{appointment.status}'.",
        )
    if appointment and appointment.status == "In Service":
        raise HTTPException(
            status_code=409,
            detail="Cannot cancel an appointment that is already in service.",
        )

    prev = queue_entry.status if queue_entry else appointment.status
    actor_name = queue_entry.customer_name if queue_entry else appointment.customer_name
    if queue_entry:
        queue_entry.status = "Cancelled"
    if appointment:
        appointment.status = "Cancelled"
        appointment.cancelled_at = now
        appointment.cancel_reason = reason

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=code,
        queue_entry_id=queue_entry.id if queue_entry else None,
        appointment_id=appointment.id if appointment else None,
        event_type="cancelled",
        previous_status=prev,
        new_status="Cancelled",
        actor_role="customer",
        actor_name=actor_name,
        details=f"{reason}. Slot released for other customers.",
    )
    if appointment:
        log_history(
            db,
            branch_id=branch.id,
            ticket_code=code,
            appointment_id=appointment.id,
            event_type="slot_released",
            previous_status=prev,
            new_status="Open",
            actor_role="system",
            actor_name="Kramo Queue Engine",
            details=f"Released slot {appointment.scheduled_date} {appointment.scheduled_time}.",
        )

    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "ticket_cancelled", {"ticket_code": code})
    event_bus.publish(f"ticket:{code}", "updated", {"status": "Cancelled"})
    return _serialize_ticket(db, code)


@router.post("/tickets/{ticket_code}/reschedule")
def reschedule_ticket(
    ticket_code: str,
    payload: TicketRescheduleRequest,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    code = ticket_code.strip().upper()
    appointment = db.scalar(select(Appointment).where(Appointment.ticket_code == code))
    if not appointment:
        raise HTTPException(
            status_code=404,
            detail="Only booked appointments can be rescheduled. Walk-in tickets can be cancelled instead.",
        )
    _assert_ticket_mutation_allowed(current_user, None, appointment)
    if appointment.status not in {PENDING_STATUS, "Confirmed"}:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot reschedule an appointment in status '{appointment.status}'.",
        )

    branch = db.get(Branch, appointment.branch_id)
    lock_branch_for_update(db, branch.id)
    service = db.get(Service, appointment.service_id)
    preferred_barber_id = (
        payload.preferred_barber_id
        if payload.preferred_barber_id is not None
        else appointment.preferred_barber_id
    )

    if preferred_barber_id is not None:
        barber = db.scalar(
            select(Barber).where(
                Barber.id == preferred_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
            )
        )
        if not barber:
            raise HTTPException(status_code=404, detail="Selected barber was not found.")

    dup_code = has_duplicate_active_appointment(
        db,
        branch.id,
        appointment.customer_phone,
        payload.scheduled_date,
        exclude_id=appointment.id,
    )
    if dup_code:
        raise HTTPException(
            status_code=409,
            detail=f"You already have another active appointment ({dup_code}) on {payload.scheduled_date}.",
        )

    slot_data = compute_available_slots(
        db, branch, payload.scheduled_date, service, preferred_barber_id=preferred_barber_id
    )
    matching = next((s for s in slot_data["slots"] if s["time"] == payload.scheduled_time), None)
    if not matching or not matching["available"]:
        raise HTTPException(
            status_code=409,
            detail="The requested slot is unavailable. Please choose another time.",
        )

    old_slot = f"{appointment.scheduled_date} {appointment.scheduled_time}"
    prev_status = appointment.status
    appointment.scheduled_date = payload.scheduled_date
    appointment.scheduled_time = payload.scheduled_time
    appointment.preferred_barber_id = preferred_barber_id
    appointment.grace_expires_at = compute_grace_expiry(
        payload.scheduled_date, payload.scheduled_time, branch.grace_period_minutes
    )

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=code,
        appointment_id=appointment.id,
        event_type="rescheduled",
        previous_status=prev_status,
        new_status=prev_status,
        actor_role="customer",
        actor_name=appointment.customer_name,
        details=f"Rescheduled from {old_slot} to {payload.scheduled_date} {payload.scheduled_time}. Previous slot released.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=code,
        phone_or_email=appointment.customer_email or appointment.customer_phone,
        message=f"Appointment {code} rescheduled to {payload.scheduled_date} at {payload.scheduled_time} at {branch.name}.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "appointment_rescheduled", {"ticket_code": code})
    event_bus.publish(f"ticket:{code}", "updated", {"status": prev_status})
    return _serialize_ticket(db, code)
