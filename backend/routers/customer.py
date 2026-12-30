"""Customer-facing authenticated endpoints (profile, active bookings, queue status, history)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.auth import require_customer
from backend.database import get_db
from backend.models import Appointment, Barber, Branch, QueueEntry, Service, User
from backend.queue_engine import (
    ACTIVE_APPT_STATUSES,
    ACTIVE_QUEUE_STATUSES,
    PENDING_STATUS,
    calculate_queue_snapshot,
    phone_digits,
)
from backend.schemas import CustomerProfileUpdateRequest, UserSummary

router = APIRouter(prefix="/api/customer", tags=["customer"])


def _belongs_to_customer(user: User, customer_user_id: int | None, phone: str, email: str | None = None) -> bool:
    if customer_user_id is not None:
        return customer_user_id == user.id
    if user.phone and phone and phone_digits(user.phone) == phone_digits(phone):
        return True
    if email and user.email and not user.email.endswith("@phone.kramo.local"):
        if email.strip().lower() == user.email.strip().lower():
            return True
    return False


@router.get("/profile")
def get_profile(user: User = Depends(require_customer)):
    display_email = "" if user.email.endswith("@phone.kramo.local") else user.email
    return {
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "phone": user.phone or "",
            "email": display_email,
            "role": user.role,
        }
    }


@router.patch("/profile")
def update_profile(
    payload: CustomerProfileUpdateRequest,
    user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        user.full_name = payload.full_name
    if payload.phone is not None:
        digits = phone_digits(payload.phone)
        for other in db.scalars(select(User).where(User.id != user.id, User.phone.is_not(None))).all():
            if other.phone and phone_digits(other.phone) == digits:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another account is already using this phone number.",
                )
        user.phone = payload.phone
    if payload.email is not None:
        clean_email = str(payload.email).strip().lower()
        existing = db.scalar(select(User.id).where(User.email == clean_email, User.id != user.id))
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account is already using this email address.",
            )
        user.email = clean_email

    db.commit()
    db.refresh(user)
    display_email = "" if user.email.endswith("@phone.kramo.local") else user.email
    return {
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "phone": user.phone or "",
            "email": display_email,
            "role": user.role,
        }
    }


@router.get("/bookings")
def get_customer_bookings(
    user: User = Depends(require_customer),
    db: Session = Depends(get_db),
):
    all_appts = list(
        db.scalars(
            select(Appointment).order_by(Appointment.scheduled_date.desc(), Appointment.scheduled_time.desc(), Appointment.id.desc())
        ).all()
    )
    my_appts = [
        a for a in all_appts
        if _belongs_to_customer(user, a.customer_user_id, a.customer_phone, a.customer_email)
    ]

    all_q = list(
        db.scalars(
            select(QueueEntry).order_by(QueueEntry.joined_at.desc(), QueueEntry.id.desc())
        ).all()
    )
    my_q = [
        q for q in all_q
        if _belongs_to_customer(user, q.customer_user_id, q.customer_phone)
    ]

    branch_cache: dict[int, Branch] = {}
    snap_cache: dict[int, dict] = {}
    service_cache: dict[int, Service] = {}
    barber_cache: dict[int, Barber] = {}

    def _get_branch(bid: int) -> Branch:
        if bid not in branch_cache:
            branch_cache[bid] = db.get(Branch, bid)
        return branch_cache[bid]

    def _get_snap(bid: int) -> dict:
        if bid not in snap_cache:
            snap_cache[bid] = calculate_queue_snapshot(db, _get_branch(bid))
        return snap_cache[bid]

    def _get_service(sid: int) -> Service | None:
        if sid not in service_cache:
            service_cache[sid] = db.get(Service, sid)
        return service_cache[sid]

    def _get_barber_name(barber_id: int | None) -> str | None:
        if not barber_id:
            return None
        if barber_id not in barber_cache:
            barber_cache[barber_id] = db.get(Barber, barber_id)
        b = barber_cache[barber_id]
        return b.name if b else None

    upcoming_appointments = []
    history = []

    for a in my_appts:
        branch = _get_branch(a.branch_id)
        svc = _get_service(a.service_id)
        item = {
            "ticket_code": a.ticket_code,
            "kind": "appointment",
            "status": a.status,
            "status_reason": a.cancel_reason or "",
            "branch_name": branch.name if branch else "Barbershop",
            "branch_slug": branch.slug if branch else "",
            "branch_area": branch.area if branch else "",
            "service_name": svc.name if svc else "Service",
            "duration_minutes": a.duration_minutes,
            "price_inr": a.price_inr,
            "scheduled_date": a.scheduled_date,
            "scheduled_time": a.scheduled_time,
            "barber_name": _get_barber_name(a.assigned_barber_id) or _get_barber_name(a.preferred_barber_id) or "Any available",
            "can_check_in": a.status == "Confirmed" and bool(branch and branch.is_open),
            "can_reschedule": a.status in {PENDING_STATUS, "Confirmed"},
            "can_cancel": a.status in {PENDING_STATUS, "Confirmed", "Arrived"},
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        if a.status in ACTIVE_APPT_STATUSES:
            upcoming_appointments.append(item)
        else:
            history.append(item)

    active_queue = []
    for q in my_q:
        branch = _get_branch(q.branch_id)
        svc = _get_service(q.service_id)
        if q.status in ACTIVE_QUEUE_STATUSES or q.status == PENDING_STATUS:
            snap = _get_snap(q.branch_id)
            est = snap["entry_estimates"].get(q.id, {})
            active_queue.append(
                {
                    "ticket_code": q.ticket_code,
                    "kind": "queue" if q.entry_type == "walk_in" else "appointment",
                    "status": q.status,
                    "branch_name": branch.name if branch else "Barbershop",
                    "branch_slug": branch.slug if branch else "",
                    "branch_area": branch.area if branch else "",
                    "queue_paused": branch.queue_paused if branch else False,
                    "pause_reason": branch.pause_reason if branch else "",
                    "service_name": svc.name if svc else "Service",
                    "duration_minutes": q.estimated_duration_minutes,
                    "price_inr": svc.price_inr if svc else None,
                    "position": est.get("position"),
                    "customers_ahead": est.get("customers_ahead"),
                    "estimated_wait_minutes": (
                        None if (branch and branch.queue_paused and q.status != "In Service")
                        else est.get("estimated_wait_minutes")
                    ),
                    "barber_name": _get_barber_name(q.assigned_barber_id) or _get_barber_name(q.preferred_barber_id) or "Any available",
                    "can_check_in": q.status == "Waiting" and bool(branch and branch.is_open),
                    "can_cancel": q.status in {PENDING_STATUS, "Waiting", "Arrived"},
                    "joined_at": q.joined_at.isoformat() if q.joined_at else None,
                }
            )
        elif q.appointment_id is None:
            # Walk-in history item (avoid duplicating appointment-backed queue entries)
            history.append(
                {
                    "ticket_code": q.ticket_code,
                    "kind": "queue",
                    "status": q.status,
                    "status_reason": "",
                    "branch_name": branch.name if branch else "Barbershop",
                    "branch_slug": branch.slug if branch else "",
                    "branch_area": branch.area if branch else "",
                    "service_name": svc.name if svc else "Service",
                    "duration_minutes": q.estimated_duration_minutes,
                    "price_inr": svc.price_inr if svc else None,
                    "scheduled_date": None,
                    "scheduled_time": None,
                    "barber_name": _get_barber_name(q.assigned_barber_id) or _get_barber_name(q.preferred_barber_id) or "Any available",
                    "can_check_in": False,
                    "can_reschedule": False,
                    "can_cancel": False,
                    "created_at": q.joined_at.isoformat() if q.joined_at else None,
                }
            )

    # Sort upcoming chronologically, history newest first
    upcoming_appointments.sort(key=lambda x: (x["scheduled_date"] or "", x["scheduled_time"] or ""))
    history.sort(key=lambda x: x["created_at"] or "", reverse=True)

    return {
        "upcoming_appointments": upcoming_appointments,
        "active_queue": active_queue,
        "history": history,
    }
