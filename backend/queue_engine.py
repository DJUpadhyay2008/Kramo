"""Core queue engine: wait time estimation, slot generation, no-show release, and history logging."""

from __future__ import annotations

import secrets
import string
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models import (
    Appointment,
    Barber,
    BookingHistory,
    Branch,
    BusinessHour,
    Notification,
    QueueEntry,
    Service,
)

IST = ZoneInfo("Asia/Kolkata")
PENDING_STATUS = "Pending Approval"
ACTIVE_QUEUE_STATUSES = ("Waiting", "Arrived", "In Service")
WAITING_QUEUE_STATUSES = ("Waiting", "Arrived")
DUPLICATE_QUEUE_STATUSES = ("Pending Approval", "Waiting", "Arrived", "In Service")
ACTIVE_APPT_STATUSES = ("Pending Approval", "Confirmed", "Arrived", "In Service")
RELEASED_APPT_STATUSES = ("Cancelled", "Declined", "No-show")
CODE_ALPHABET = string.digits


def now_ist() -> datetime:
    return datetime.now(IST)


def today_ist_str() -> str:
    return now_ist().date().isoformat()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def mask_phone(phone: str) -> str:
    digits = "".join(ch for ch in phone if ch.isdigit())
    if len(digits) <= 4:
        return "****"
    return f"{'*' * max(4, len(digits) - 4)}{digits[-4:]}"


def phone_digits(phone: str) -> str:
    return "".join(ch for ch in phone if ch.isdigit())


def generate_ticket_code(db: Session, prefix: str = "KR") -> str:
    for _ in range(40):
        suffix = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
        code = f"{prefix}-{suffix}"
        appt_exists = db.scalar(select(Appointment.id).where(Appointment.ticket_code == code))
        if appt_exists:
            continue
        queue_exists = db.scalar(select(QueueEntry.id).where(QueueEntry.ticket_code == code))
        if queue_exists:
            continue
        return code
    # Fallback with longer suffix if collisions ever occur
    return f"{prefix}-{secrets.randbelow(900000) + 100000}"


def log_history(
    db: Session,
    *,
    branch_id: int,
    ticket_code: str,
    event_type: str,
    previous_status: str = "",
    new_status: str = "",
    actor_role: str = "system",
    actor_name: str = "System",
    details: str = "",
    appointment_id: int | None = None,
    queue_entry_id: int | None = None,
) -> BookingHistory:
    record = BookingHistory(
        branch_id=branch_id,
        ticket_code=ticket_code,
        appointment_id=appointment_id,
        queue_entry_id=queue_entry_id,
        event_type=event_type,
        previous_status=previous_status,
        new_status=new_status,
        actor_role=actor_role,
        actor_name=actor_name,
        details=details[:400],
    )
    db.add(record)
    return record


def log_notification(
    db: Session,
    *,
    branch_id: int,
    ticket_code: str | None,
    phone_or_email: str,
    message: str,
    channel: str = "in_app_demo",
) -> Notification:
    if phone_or_email == "shop-admin":
        recipient = "Shop Admin"
    elif "@" in phone_or_email:
        local, _, domain = phone_or_email.partition("@")
        recipient = f"{local[:2]}***@{domain}" if len(local) > 2 else f"***@{domain}"
    else:
        recipient = mask_phone(phone_or_email)
    notif = Notification(
        branch_id=branch_id,
        ticket_code=ticket_code,
        recipient_masked=recipient,
        channel=channel,
        message=message[:400],
        status="simulated",
    )
    db.add(notif)
    return notif


def get_on_duty_barbers(db: Session, branch_id: int) -> list[Barber]:
    return list(
        db.scalars(
            select(Barber)
            .where(
                Barber.branch_id == branch_id,
                Barber.is_active.is_(True),
                Barber.status.in_(("available", "busy")),
            )
            .order_by(Barber.id.asc())
        ).all()
    )


def get_active_queue(db: Session, branch_id: int) -> list[QueueEntry]:
    return list(
        db.scalars(
            select(QueueEntry)
            .where(
                QueueEntry.branch_id == branch_id,
                QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
            )
            .order_by(QueueEntry.position_order.asc(), QueueEntry.joined_at.asc(), QueueEntry.id.asc())
        ).all()
    )


def lock_branch_for_update(db: Session, branch_id: int) -> None:
    """Acquire a row-level lock on the branch in PostgreSQL to serialize concurrent bookings."""
    bind = db.get_bind()
    if bind and bind.dialect.name != "sqlite":
        db.scalar(select(Branch.id).where(Branch.id == branch_id).with_for_update())


def next_position_order(db: Session, branch_id: int) -> int:
    current_max = db.scalar(
        select(func.max(QueueEntry.position_order)).where(
            QueueEntry.branch_id == branch_id,
            QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
        )
    )
    return (current_max or 0) + 1


def _remaining_minutes(entry: QueueEntry, now: datetime) -> int:
    base = max(5, entry.estimated_duration_minutes)
    if entry.status != "In Service" or not entry.started_at:
        return base
    started = entry.started_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    elapsed = (now - started).total_seconds() / 60.0
    if elapsed < 0:
        return base
    return max(5, int(round(base - elapsed)))


def calculate_queue_snapshot(db: Session, branch: Branch) -> dict:
    """Calculate live queue summary and per-entry wait estimates using greedy chair scheduling."""
    now = utcnow()
    on_duty = get_on_duty_barbers(db, branch.id)
    active_entries = get_active_queue(db, branch.id)

    in_service = [e for e in active_entries if e.status == "In Service"]
    waiting = [e for e in active_entries if e.status in WAITING_QUEUE_STATUSES]

    # Build chair finish-time lanes (minutes from now)
    chair_count = len(on_duty)
    entry_estimates: dict[int, dict] = {}

    if chair_count == 0:
        for idx, entry in enumerate(waiting):
            entry_estimates[entry.id] = {
                "position": idx + 1,
                "customers_ahead": idx,
                "estimated_wait_minutes": None,
            }
        for entry in in_service:
            entry_estimates[entry.id] = {
                "position": 0,
                "customers_ahead": 0,
                "estimated_wait_minutes": 0,
            }
        return {
            "active_barbers_count": 0,
            "available_barbers_count": 0,
            "in_service_count": len(in_service),
            "waiting_count": len(waiting),
            "estimated_wait_minutes": None,
            "estimate_note": "No barber currently on duty",
            "is_estimate": True,
            "entry_estimates": entry_estimates,
        }

    # Initialize chair lanes with any active In Service entries
    lanes: list[int] = [0] * max(chair_count, len(in_service))
    for i, entry in enumerate(in_service):
        lanes[i] = _remaining_minutes(entry, now)
        entry_estimates[entry.id] = {
            "position": 0,
            "customers_ahead": 0,
            "estimated_wait_minutes": 0,
        }

    # If shop has fewer busy entries than barbers on duty, remaining lanes start at 0
    for idx, entry in enumerate(waiting):
        lanes.sort()
        start_wait = lanes[0]
        entry_estimates[entry.id] = {
            "position": idx + 1,
            "customers_ahead": idx,
            "estimated_wait_minutes": start_wait,
        }
        lanes[0] += max(5, entry.estimated_duration_minutes)

    lanes.sort()
    next_wait = lanes[0]
    available_count = sum(1 for b in on_duty if b.status == "available")

    if not branch.is_open:
        note = "Shop is currently closed"
        next_wait_out = None
    elif branch.queue_paused:
        note = branch.pause_reason or "Queue is temporarily paused"
        next_wait_out = None
    elif next_wait == 0:
        note = "Estimated wait: ready for next available chair"
        next_wait_out = 0
    else:
        note = "Estimate based on queue ahead, service durations, and barbers on duty"
        next_wait_out = next_wait

    return {
        "active_barbers_count": chair_count,
        "available_barbers_count": available_count,
        "in_service_count": len(in_service),
        "waiting_count": len(waiting),
        "estimated_wait_minutes": next_wait_out,
        "estimate_note": note,
        "is_estimate": True,
        "entry_estimates": entry_estimates,
    }


def _parse_hhmm(value: str) -> time:
    hh, mm = value.split(":")
    return time(hour=int(hh), minute=int(mm))


def _overlaps(start_a: int, end_a: int, start_b: int, end_b: int) -> bool:
    return start_a < end_b and start_b < end_a


def compute_available_slots(
    db: Session,
    branch: Branch,
    target_date_str: str,
    service: Service,
    preferred_barber_id: int | None = None,
) -> dict:
    """Compute open appointment time slots for a date, excluding active bookings.

    Cancelled and No-show appointments are ignored, so released slots become
    immediately available for the next eligible customer.
    """
    target_date = date.fromisoformat(target_date_str)
    day_of_week = target_date.weekday()  # 0=Mon .. 6=Sun

    hour_row = db.scalar(
        select(BusinessHour).where(
            BusinessHour.branch_id == branch.id,
            BusinessHour.day_of_week == day_of_week,
        )
    )
    if not hour_row or hour_row.is_closed:
        return {
            "date": target_date_str,
            "is_closed": True,
            "reason": "Shop is closed on this day.",
            "slots": [],
        }

    # Count eligible barbers (not counting off_duty; if preferred barber selected, capacity is 1)
    if preferred_barber_id is not None:
        barber = db.scalar(
            select(Barber).where(
                Barber.id == preferred_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
            )
        )
        if not barber:
            return {
                "date": target_date_str,
                "is_closed": False,
                "reason": "Selected barber was not found at this shop.",
                "slots": [],
            }
        eligible_barbers = [barber]
    else:
        eligible_barbers = list(
            db.scalars(
                select(Barber).where(
                    Barber.branch_id == branch.id,
                    Barber.is_active.is_(True),
                    Barber.status != "off_duty",
                )
            ).all()
        )
        if not eligible_barbers:
            # Allow advance bookings on future days even if barbers are temporarily off duty
            today_d = now_ist().date()
            if target_date > today_d:
                eligible_barbers = list(
                    db.scalars(
                        select(Barber).where(
                            Barber.branch_id == branch.id,
                            Barber.is_active.is_(True),
                        )
                    ).all()
                )
            else:
                return {
                    "date": target_date_str,
                    "is_closed": False,
                    "reason": "No barbers are currently on duty today.",
                    "slots": [],
                }

    active_appts = list(
        db.scalars(
            select(Appointment).where(
                Appointment.branch_id == branch.id,
                Appointment.scheduled_date == target_date_str,
                Appointment.status.in_(ACTIVE_APPT_STATUSES),
            )
        ).all()
    )

    open_t = _parse_hhmm(hour_row.open_time)
    close_t = _parse_hhmm(hour_row.close_time)
    open_min = open_t.hour * 60 + open_t.minute
    close_min = close_t.hour * 60 + close_t.minute
    interval = max(15, branch.default_slot_interval_minutes)
    dur = max(10, service.duration_minutes)

    local_now = now_ist()
    min_allowed_min = -1
    if target_date < local_now.date():
        return {
            "date": target_date_str,
            "is_closed": False,
            "reason": "Cannot book dates in the past.",
            "slots": [],
        }
    if target_date == local_now.date():
        min_allowed_min = local_now.hour * 60 + local_now.minute + 15

    slots: list[dict] = []
    cursor = open_min
    total_capacity = len(eligible_barbers)

    while cursor + dur <= close_min:
        slot_start = cursor
        slot_end = cursor + dur
        slot_str = f"{cursor // 60:02d}:{cursor % 60:02d}"

        if slot_start < min_allowed_min:
            cursor += interval
            continue

        # Count overlapping active bookings relevant to this capacity
        conflicts = 0
        for appt in active_appts:
            at = _parse_hhmm(appt.scheduled_time)
            a_start = at.hour * 60 + at.minute
            a_end = a_start + max(10, appt.duration_minutes)
            if not _overlaps(slot_start, slot_end, a_start, a_end):
                continue
            if preferred_barber_id is not None:
                if appt.preferred_barber_id == preferred_barber_id or appt.assigned_barber_id == preferred_barber_id:
                    conflicts += 1
            else:
                conflicts += 1

        remaining_capacity = max(0, total_capacity - conflicts)
        slots.append(
            {
                "time": slot_str,
                "available": remaining_capacity > 0,
                "spots_left": remaining_capacity,
            }
        )
        cursor += interval

    return {
        "date": target_date_str,
        "is_closed": False,
        "open_time": hour_row.open_time,
        "close_time": hour_row.close_time,
        "reason": "" if any(s["available"] for s in slots) else "No open slots left for this date.",
        "slots": slots,
    }


def compute_grace_expiry(scheduled_date_str: str, scheduled_time_str: str, grace_minutes: int) -> datetime:
    d = date.fromisoformat(scheduled_date_str)
    t = _parse_hhmm(scheduled_time_str)
    local_dt = datetime.combine(d, t, tzinfo=IST) + timedelta(minutes=grace_minutes)
    return local_dt.astimezone(timezone.utc)


def has_duplicate_active_entry(db: Session, branch_id: int, raw_phone: str) -> str | None:
    """Prevent duplicate active or pending queue requests for the same phone number at a shop."""
    target = phone_digits(raw_phone)
    # Check active and pending queue entries
    active_q = db.scalars(
        select(QueueEntry).where(
            QueueEntry.branch_id == branch_id,
            QueueEntry.status.in_(DUPLICATE_QUEUE_STATUSES),
        )
    ).all()
    for row in active_q:
        if phone_digits(row.customer_phone) == target:
            return row.ticket_code
    return None


def has_duplicate_active_appointment(
    db: Session, branch_id: int, raw_phone: str, scheduled_date_str: str, exclude_id: int | None = None
) -> str | None:
    target = phone_digits(raw_phone)
    stmt = select(Appointment).where(
        Appointment.branch_id == branch_id,
        Appointment.scheduled_date == scheduled_date_str,
        Appointment.status.in_(ACTIVE_APPT_STATUSES),
    )
    if exclude_id is not None:
        stmt = stmt.where(Appointment.id != exclude_id)
    for row in db.scalars(stmt).all():
        if phone_digits(row.customer_phone) == target:
            return row.ticket_code
    return None


def sync_barber_busy_status(db: Session, barber_id: int | None) -> None:
    """Update barber status between available and busy based on active In Service entries."""
    if not barber_id:
        return
    barber = db.get(Barber, barber_id)
    if not barber or barber.status == "off_duty":
        return
    active_count = db.scalar(
        select(func.count(QueueEntry.id)).where(
            QueueEntry.assigned_barber_id == barber_id,
            QueueEntry.status == "In Service",
        )
    ) or 0
    barber.status = "busy" if active_count > 0 else "available"
