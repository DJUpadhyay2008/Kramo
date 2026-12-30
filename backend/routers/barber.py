"""Authenticated barber and shop-owner dashboard endpoints (strictly tenant-isolated)."""

from __future__ import annotations

from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.auth import assert_branch_access, require_barber_staff, require_shop_admin
from backend.config import get_settings
from backend.database import get_db
from backend.events import event_bus
from backend.models import (
    Appointment,
    Barber,
    BookingHistory,
    Branch,
    BusinessHour,
    Notification,
    QueueEntry,
    Service,
    User,
)
from backend.queue_engine import (
    ACTIVE_QUEUE_STATUSES,
    IST,
    PENDING_STATUS,
    calculate_queue_snapshot,
    generate_ticket_code,
    has_duplicate_active_entry,
    lock_branch_for_update,
    log_history,
    log_notification,
    mask_phone,
    next_position_order,
    sync_barber_busy_status,
    today_ist_str,
    utcnow,
)
from backend.schemas import (
    AppointmentStatusRequest,
    ApprovalDeclineRequest,
    BarberStatusUpdateRequest,
    BusinessHoursUpdateRequest,
    QueueSkipRequest,
    QueueStartRequest,
    QueueToggleRequest,
    ServiceCreateRequest,
    ServiceUpdateRequest,
    ShopSettingsUpdateRequest,
    WalkInCreateRequest,
)

router = APIRouter(prefix="/api/barber", tags=["barber"])

DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _get_owned_branch(db: Session, slug: str, user: User) -> Branch:
    branch = db.scalar(select(Branch).where(Branch.slug == slug))
    if not branch:
        raise HTTPException(status_code=404, detail="Shop not found.")
    assert_branch_access(user, branch)
    return branch


def _pick_barber_for_service(
    db: Session, branch: Branch, requested_barber_id: int | None, preferred_barber_id: int | None
) -> Barber | None:
    if requested_barber_id is not None:
        barber = db.scalar(
            select(Barber).where(
                Barber.id == requested_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
            )
        )
        if not barber:
            raise HTTPException(status_code=404, detail="Selected barber not found in this shop.")
        return barber
    if preferred_barber_id is not None:
        preferred = db.scalar(
            select(Barber).where(
                Barber.id == preferred_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
                Barber.status != "off_duty",
            )
        )
        if preferred:
            return preferred
    available = db.scalar(
        select(Barber)
        .where(
            Barber.branch_id == branch.id,
            Barber.is_active.is_(True),
            Barber.status == "available",
        )
        .order_by(Barber.id.asc())
    )
    if available:
        return available
    return db.scalar(
        select(Barber)
        .where(
            Barber.branch_id == branch.id,
            Barber.is_active.is_(True),
            Barber.status != "off_duty",
        )
        .order_by(Barber.id.asc())
    )


@router.get("/shops/{slug}/dashboard")
def get_dashboard(
    slug: str,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    snap = calculate_queue_snapshot(db, branch)
    today = today_ist_str()

    barbers = list(
        db.scalars(
            select(Barber).where(Barber.branch_id == branch.id, Barber.is_active.is_(True)).order_by(Barber.id.asc())
        ).all()
    )
    barber_map = {b.id: b.name for b in barbers}

    services = list(
        db.scalars(
            select(Service).where(Service.branch_id == branch.id).order_by(Service.sort_order.asc(), Service.id.asc())
        ).all()
    )
    service_map = {s.id: s for s in services}

    queue_rows = list(
        db.scalars(
            select(QueueEntry)
            .where(
                QueueEntry.branch_id == branch.id,
                QueueEntry.status.in_(ACTIVE_QUEUE_STATUSES),
            )
            .order_by(QueueEntry.position_order.asc(), QueueEntry.joined_at.asc(), QueueEntry.id.asc())
        ).all()
    )

    pending_queue_rows = list(
        db.scalars(
            select(QueueEntry)
            .where(
                QueueEntry.branch_id == branch.id,
                QueueEntry.status == PENDING_STATUS,
            )
            .order_by(QueueEntry.joined_at.asc(), QueueEntry.id.asc())
        ).all()
    )

    appointments = list(
        db.scalars(
            select(Appointment)
            .where(Appointment.branch_id == branch.id)
            .order_by(Appointment.scheduled_date.asc(), Appointment.scheduled_time.asc(), Appointment.id.asc())
        ).all()
    )
    pending_appts = [a for a in appointments if a.status == PENDING_STATUS]

    hours = list(
        db.scalars(
            select(BusinessHour)
            .where(BusinessHour.branch_id == branch.id)
            .order_by(BusinessHour.day_of_week.asc())
        ).all()
    )

    history = list(
        db.scalars(
            select(BookingHistory)
            .where(BookingHistory.branch_id == branch.id)
            .order_by(BookingHistory.created_at.desc(), BookingHistory.id.desc())
            .limit(40)
        ).all()
    )

    notifications = list(
        db.scalars(
            select(Notification)
            .where(Notification.branch_id == branch.id)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(30)
        ).all()
    )

    today_confirmed_count = sum(
        1 for a in appointments if a.scheduled_date == today and a.status in {"Confirmed", "Arrived"}
    )

    # Real-DB daily analytics (IST today)
    all_today_queue = list(
        db.scalars(
            select(QueueEntry).where(QueueEntry.branch_id == branch.id)
        ).all()
    )

    def _is_today_ist(dt) -> bool:
        if not dt:
            return False
        aware = dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
        return aware.astimezone(IST).date().isoformat() == today

    served_q_today = [
        q for q in all_today_queue
        if q.status == "Completed" and _is_today_ist(q.completed_at or q.joined_at)
    ]
    served_appts_today = [
        a for a in appointments
        if a.scheduled_date == today and a.status == "Completed"
    ]
    # Avoid double-counting appointments that also have a QueueEntry
    served_appt_ids = {q.appointment_id for q in served_q_today if q.appointment_id}
    served_today = len(served_q_today) + sum(1 for a in served_appts_today if a.id not in served_appt_ids)

    cancelled_today = (
        sum(1 for a in appointments if a.scheduled_date == today and a.status == "Cancelled")
        + sum(1 for q in all_today_queue if q.status == "Cancelled" and q.appointment_id is None and _is_today_ist(q.joined_at))
    )
    no_shows_today = (
        sum(1 for a in appointments if a.scheduled_date == today and a.status == "No-show")
        + sum(1 for q in all_today_queue if q.status == "No-show" and q.appointment_id is None and _is_today_ist(q.joined_at))
    )

    service_durations = []
    for q in served_q_today:
        if q.started_at and q.completed_at:
            s_dt = q.started_at if q.started_at.tzinfo else q.started_at.replace(tzinfo=timezone.utc)
            c_dt = q.completed_at if q.completed_at.tzinfo else q.completed_at.replace(tzinfo=timezone.utc)
            mins = (c_dt - s_dt).total_seconds() / 60.0
            if 0 <= mins <= 240:
                service_durations.append(mins)
    avg_service_minutes = round(sum(service_durations) / len(service_durations)) if service_durations else None

    wait_durations = []
    for q in all_today_queue:
        if q.started_at and q.joined_at and _is_today_ist(q.started_at):
            j_dt = q.joined_at if q.joined_at.tzinfo else q.joined_at.replace(tzinfo=timezone.utc)
            s_dt = q.started_at if q.started_at.tzinfo else q.started_at.replace(tzinfo=timezone.utc)
            mins = (s_dt - j_dt).total_seconds() / 60.0
            if 0 <= mins <= 360:
                wait_durations.append(mins)
    avg_wait_minutes = round(sum(wait_durations) / len(wait_durations)) if wait_durations else None

    pending_approvals = []
    for a in pending_appts:
        pending_approvals.append(
            {
                "kind": "appointment",
                "id": a.id,
                "ticket_code": a.ticket_code,
                "customer_name": a.customer_name,
                "customer_phone_masked": mask_phone(a.customer_phone),
                "service_name": service_map[a.service_id].name if a.service_id in service_map else "Service",
                "duration_minutes": a.duration_minutes,
                "price_inr": a.price_inr,
                "preferred_barber_name": barber_map.get(a.preferred_barber_id) or "Any barber",
                "scheduled_date": a.scheduled_date,
                "scheduled_time": a.scheduled_time,
                "notes": a.notes,
                "requested_at": a.created_at.isoformat() if a.created_at else None,
            }
        )
    for q in pending_queue_rows:
        svc = service_map.get(q.service_id)
        pending_approvals.append(
            {
                "kind": "queue",
                "id": q.id,
                "ticket_code": q.ticket_code,
                "customer_name": q.customer_name,
                "customer_phone_masked": mask_phone(q.customer_phone),
                "service_name": svc.name if svc else "Service",
                "duration_minutes": q.estimated_duration_minutes,
                "price_inr": svc.price_inr if svc else None,
                "preferred_barber_name": barber_map.get(q.preferred_barber_id) or "Any barber",
                "scheduled_date": None,
                "scheduled_time": None,
                "notes": "",
                "requested_at": q.joined_at.isoformat() if q.joined_at else None,
            }
        )
    pending_approvals.sort(key=lambda item: item["requested_at"] or "")

    settings = get_settings()

    return {
        "data_source": settings.data_source_label,
        "branch": {
            "id": branch.id,
            "slug": branch.slug,
            "name": branch.name,
            "area": branch.area,
            "address": branch.address,
            "phone": branch.phone,
            "is_open": branch.is_open,
            "queue_paused": branch.queue_paused,
            "pause_reason": branch.pause_reason,
            "allow_walkins": branch.allow_walkins,
            "grace_period_minutes": branch.grace_period_minutes,
            "default_slot_interval_minutes": branch.default_slot_interval_minutes,
            "is_demo": branch.is_demo,
        },
        "today_ist": today,
        "summary": {
            "pending_approval_count": len(pending_approvals),
            "waiting_count": snap["waiting_count"],
            "in_service_count": snap["in_service_count"],
            "confirmed_today_count": today_confirmed_count,
            "available_barbers_count": snap["available_barbers_count"],
            "active_barbers_count": snap["active_barbers_count"],
            "estimated_wait_minutes": snap["estimated_wait_minutes"],
            "estimate_note": snap["estimate_note"],
        },
        "analytics": {
            "served_today": served_today,
            "cancelled_today": cancelled_today,
            "no_shows_today": no_shows_today,
            "avg_service_minutes": avg_service_minutes,
            "avg_wait_minutes": avg_wait_minutes,
        },
        "pending_approvals": pending_approvals,
        "can_approve": user.role == "owner",
        "queue": [
            {
                "id": q.id,
                "ticket_code": q.ticket_code,
                "customer_name": q.customer_name,
                "customer_phone_masked": mask_phone(q.customer_phone),
                "service_id": q.service_id,
                "service_name": service_map[q.service_id].name if q.service_id in service_map else "Service",
                "duration_minutes": q.estimated_duration_minutes,
                "entry_type": q.entry_type,
                "status": q.status,
                "position": snap["entry_estimates"].get(q.id, {}).get("position"),
                "estimated_wait_minutes": snap["entry_estimates"].get(q.id, {}).get("estimated_wait_minutes"),
                "preferred_barber_id": q.preferred_barber_id,
                "preferred_barber_name": barber_map.get(q.preferred_barber_id),
                "assigned_barber_id": q.assigned_barber_id,
                "assigned_barber_name": barber_map.get(q.assigned_barber_id),
                "joined_at": q.joined_at.isoformat() if q.joined_at else None,
                "started_at": q.started_at.isoformat() if q.started_at else None,
            }
            for q in queue_rows
        ],
        "appointments": [
            {
                "id": a.id,
                "ticket_code": a.ticket_code,
                "customer_name": a.customer_name,
                "customer_phone_masked": mask_phone(a.customer_phone),
                "service_id": a.service_id,
                "service_name": service_map[a.service_id].name if a.service_id in service_map else "Service",
                "scheduled_date": a.scheduled_date,
                "scheduled_time": a.scheduled_time,
                "duration_minutes": a.duration_minutes,
                "price_inr": a.price_inr,
                "status": a.status,
                "is_today": a.scheduled_date == today,
                "preferred_barber_name": barber_map.get(a.preferred_barber_id) or "Any barber",
                "assigned_barber_name": barber_map.get(a.assigned_barber_id),
                "grace_expires_at": a.grace_expires_at.isoformat() if a.grace_expires_at else None,
                "notes": a.notes,
            }
            for a in appointments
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
        "services": [
            {
                "id": s.id,
                "name": s.name,
                "description": s.description,
                "duration_minutes": s.duration_minutes,
                "price_inr": s.price_inr,
                "is_active": s.is_active,
            }
            for s in services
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
        "history": [
            {
                "id": h.id,
                "ticket_code": h.ticket_code,
                "event_type": h.event_type,
                "previous_status": h.previous_status,
                "new_status": h.new_status,
                "actor_role": h.actor_role,
                "actor_name": h.actor_name,
                "details": h.details,
                "created_at": h.created_at.isoformat() if h.created_at else None,
            }
            for h in history
        ],
        "notifications": [
            {
                "id": n.id,
                "ticket_code": n.ticket_code,
                "recipient_masked": n.recipient_masked,
                "channel": n.channel,
                "message": n.message,
                "status": n.status,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in notifications
        ],
    }


@router.post("/shops/{slug}/walk-in", status_code=status.HTTP_201_CREATED)
def add_walk_in(
    slug: str,
    payload: WalkInCreateRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    lock_branch_for_update(db, branch.id)
    service = db.scalar(
        select(Service).where(Service.id == payload.service_id, Service.branch_id == branch.id)
    )
    if not service:
        raise HTTPException(status_code=404, detail="Service not found.")
    if payload.preferred_barber_id is not None:
        barber = db.scalar(
            select(Barber).where(
                Barber.id == payload.preferred_barber_id,
                Barber.branch_id == branch.id,
                Barber.is_active.is_(True),
            )
        )
        if not barber:
            raise HTTPException(status_code=404, detail="Selected barber not found in this shop.")

    dup_code = has_duplicate_active_entry(db, branch.id, payload.customer_phone)
    if dup_code:
        raise HTTPException(
            status_code=409,
            detail=f"This phone number already has active ticket {dup_code} in the queue.",
        )

    code = generate_ticket_code(db, prefix="KR")
    entry = QueueEntry(
        ticket_code=code,
        branch_id=branch.id,
        service_id=service.id,
        preferred_barber_id=payload.preferred_barber_id,
        customer_name=payload.customer_name,
        customer_phone=payload.customer_phone,
        entry_type="walk_in",
        status="Arrived",
        position_order=next_position_order(db, branch.id),
        estimated_duration_minutes=service.duration_minutes,
        arrived_at=utcnow(),
    )
    db.add(entry)
    db.flush()

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=code,
        queue_entry_id=entry.id,
        event_type="walk_in_added",
        previous_status="",
        new_status="Arrived",
        actor_role=user.role,
        actor_name=user.full_name,
        details=f"Walk-in added for {service.name} ({service.duration_minutes} min).",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "walk_in_added", {"ticket_code": code})
    return {"ok": True, "ticket_code": code}


@router.post("/shops/{slug}/queue/{entry_id}/arrive")
def mark_queue_arrived(
    slug: str,
    entry_id: int,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    entry = db.scalar(
        select(QueueEntry).where(QueueEntry.id == entry_id, QueueEntry.branch_id == branch.id)
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found.")
    if entry.status != "Waiting":
        raise HTTPException(status_code=409, detail=f"Cannot mark arrived from status '{entry.status}'.")

    entry.status = "Arrived"
    entry.arrived_at = utcnow()
    if entry.appointment_id:
        appt = db.get(Appointment, entry.appointment_id)
        if appt:
            appt.status = "Arrived"
            appt.checked_in_at = utcnow()
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        queue_entry_id=entry.id,
        event_type="checked_in",
        previous_status="Waiting",
        new_status="Arrived",
        actor_role=user.role,
        actor_name=user.full_name,
        details="Marked arrived by shop staff.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "queue_updated", {"ticket_code": entry.ticket_code})
    event_bus.publish(f"ticket:{entry.ticket_code}", "updated", {"status": "Arrived"})
    return {"ok": True}


@router.post("/shops/{slug}/queue/{entry_id}/start")
def start_queue_service(
    slug: str,
    entry_id: int,
    payload: QueueStartRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    entry = db.scalar(
        select(QueueEntry).where(QueueEntry.id == entry_id, QueueEntry.branch_id == branch.id)
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found.")
    if entry.status not in {"Waiting", "Arrived"}:
        raise HTTPException(status_code=409, detail=f"Cannot start service from status '{entry.status}'.")

    barber = _pick_barber_for_service(db, branch, payload.barber_id, entry.preferred_barber_id)
    prev = entry.status
    entry.status = "In Service"
    entry.started_at = utcnow()
    if barber:
        entry.assigned_barber_id = barber.id
        barber.status = "busy"

    if entry.appointment_id:
        appt = db.get(Appointment, entry.appointment_id)
        if appt:
            appt.status = "In Service"
            appt.started_at = utcnow()
            if barber:
                appt.assigned_barber_id = barber.id

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        queue_entry_id=entry.id,
        appointment_id=entry.appointment_id,
        event_type="started",
        previous_status=prev,
        new_status="In Service",
        actor_role=user.role,
        actor_name=user.full_name,
        details=f"Service started{f' with {barber.name}' if barber else ''}.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "service_started", {"ticket_code": entry.ticket_code})
    event_bus.publish(f"ticket:{entry.ticket_code}", "updated", {"status": "In Service"})
    return {"ok": True}


@router.post("/shops/{slug}/queue/{entry_id}/complete")
def complete_queue_service(
    slug: str,
    entry_id: int,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    entry = db.scalar(
        select(QueueEntry).where(QueueEntry.id == entry_id, QueueEntry.branch_id == branch.id)
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found.")
    if entry.status != "In Service":
        raise HTTPException(status_code=409, detail="Only an In Service entry can be completed.")

    entry.status = "Completed"
    entry.completed_at = utcnow()
    if entry.appointment_id:
        appt = db.get(Appointment, entry.appointment_id)
        if appt:
            appt.status = "Completed"
            appt.completed_at = utcnow()
    db.flush()
    sync_barber_busy_status(db, entry.assigned_barber_id)

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        queue_entry_id=entry.id,
        appointment_id=entry.appointment_id,
        event_type="completed",
        previous_status="In Service",
        new_status="Completed",
        actor_role=user.role,
        actor_name=user.full_name,
        details="Service completed.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "service_completed", {"ticket_code": entry.ticket_code})
    event_bus.publish(f"ticket:{entry.ticket_code}", "updated", {"status": "Completed"})
    return {"ok": True}


@router.post("/shops/{slug}/queue/{entry_id}/skip")
def skip_queue_entry(
    slug: str,
    entry_id: int,
    payload: QueueSkipRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    entry = db.scalar(
        select(QueueEntry).where(QueueEntry.id == entry_id, QueueEntry.branch_id == branch.id)
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found.")
    if entry.status not in {"Waiting", "Arrived"}:
        raise HTTPException(status_code=409, detail=f"Cannot skip entry in status '{entry.status}'.")

    prev = entry.status
    entry.status = payload.mark_as
    if entry.appointment_id:
        appt = db.get(Appointment, entry.appointment_id)
        if appt:
            appt.status = payload.mark_as
            appt.cancel_reason = payload.reason

    log_history(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        queue_entry_id=entry.id,
        appointment_id=entry.appointment_id,
        event_type="no_show" if payload.mark_as == "No-show" else "cancelled",
        previous_status=prev,
        new_status=payload.mark_as,
        actor_role=user.role,
        actor_name=user.full_name,
        details=payload.reason,
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        phone_or_email=entry.customer_phone,
        message=f"Update for ticket {entry.ticket_code} at {branch.name}: marked as {payload.mark_as}. You are welcome to rebook anytime.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "queue_skipped", {"ticket_code": entry.ticket_code})
    event_bus.publish(f"ticket:{entry.ticket_code}", "updated", {"status": payload.mark_as})
    return {"ok": True}


@router.post("/shops/{slug}/queue/{entry_id}/approve")
def approve_queue_request(
    slug: str,
    entry_id: int,
    user: User = Depends(require_shop_admin),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    entry = db.scalar(
        select(QueueEntry).where(QueueEntry.id == entry_id, QueueEntry.branch_id == branch.id)
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Queue request not found.")
    if entry.status != PENDING_STATUS:
        raise HTTPException(
            status_code=409,
            detail=f"Only Pending Approval requests can be approved (current status: '{entry.status}').",
        )

    entry.status = "Waiting"
    entry.position_order = next_position_order(db, branch.id)
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        queue_entry_id=entry.id,
        event_type="approved",
        previous_status=PENDING_STATUS,
        new_status="Waiting",
        actor_role=user.role,
        actor_name=user.full_name,
        details="Walk-in queue request approved and added to the live queue.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        phone_or_email=entry.customer_phone,
        message=f"Queue request {entry.ticket_code} approved at {branch.name}. You are now in the live queue.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "queue_approved", {"ticket_code": entry.ticket_code})
    event_bus.publish(f"ticket:{entry.ticket_code}", "updated", {"status": "Waiting"})
    return {"ok": True, "status": "Waiting"}


@router.post("/shops/{slug}/queue/{entry_id}/decline")
def decline_queue_request(
    slug: str,
    entry_id: int,
    payload: ApprovalDeclineRequest,
    user: User = Depends(require_shop_admin),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    entry = db.scalar(
        select(QueueEntry).where(QueueEntry.id == entry_id, QueueEntry.branch_id == branch.id)
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Queue request not found.")
    if entry.status != PENDING_STATUS:
        raise HTTPException(
            status_code=409,
            detail=f"Only Pending Approval requests can be declined (current status: '{entry.status}').",
        )

    reason = payload.reason.strip() or "Request declined by shop admin"
    entry.status = "Declined"
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        queue_entry_id=entry.id,
        event_type="declined",
        previous_status=PENDING_STATUS,
        new_status="Declined",
        actor_role=user.role,
        actor_name=user.full_name,
        details=reason,
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=entry.ticket_code,
        phone_or_email=entry.customer_phone,
        message=f"Queue request {entry.ticket_code} at {branch.name} was declined. Reason: {reason}",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "queue_declined", {"ticket_code": entry.ticket_code})
    event_bus.publish(f"ticket:{entry.ticket_code}", "updated", {"status": "Declined"})
    return {"ok": True, "status": "Declined"}


@router.post("/shops/{slug}/appointments/{appointment_id}/approve")
def approve_appointment_request(
    slug: str,
    appointment_id: int,
    user: User = Depends(require_shop_admin),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    appt = db.scalar(
        select(Appointment).where(Appointment.id == appointment_id, Appointment.branch_id == branch.id)
    )
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment request not found.")
    if appt.status != PENDING_STATUS:
        raise HTTPException(
            status_code=409,
            detail=f"Only Pending Approval appointments can be approved (current status: '{appt.status}').",
        )

    appt.status = "Confirmed"
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=appt.ticket_code,
        appointment_id=appt.id,
        event_type="approved",
        previous_status=PENDING_STATUS,
        new_status="Confirmed",
        actor_role=user.role,
        actor_name=user.full_name,
        details=f"Approved appointment for {appt.scheduled_date} at {appt.scheduled_time}.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=appt.ticket_code,
        phone_or_email=appt.customer_email or appt.customer_phone,
        message=f"Appointment {appt.ticket_code} confirmed at {branch.name} for {appt.scheduled_date} at {appt.scheduled_time}. Grace period: {branch.grace_period_minutes} minutes.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "appointment_approved", {"ticket_code": appt.ticket_code})
    event_bus.publish(f"ticket:{appt.ticket_code}", "updated", {"status": "Confirmed"})
    return {"ok": True, "status": "Confirmed"}


@router.post("/shops/{slug}/appointments/{appointment_id}/decline")
def decline_appointment_request(
    slug: str,
    appointment_id: int,
    payload: ApprovalDeclineRequest,
    user: User = Depends(require_shop_admin),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    appt = db.scalar(
        select(Appointment).where(Appointment.id == appointment_id, Appointment.branch_id == branch.id)
    )
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment request not found.")
    if appt.status != PENDING_STATUS:
        raise HTTPException(
            status_code=409,
            detail=f"Only Pending Approval appointments can be declined (current status: '{appt.status}').",
        )

    reason = payload.reason.strip() or "Request declined by shop admin"
    appt.status = "Declined"
    appt.cancelled_at = utcnow()
    appt.cancel_reason = reason
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=appt.ticket_code,
        appointment_id=appt.id,
        event_type="declined",
        previous_status=PENDING_STATUS,
        new_status="Declined",
        actor_role=user.role,
        actor_name=user.full_name,
        details=reason,
    )
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=appt.ticket_code,
        appointment_id=appt.id,
        event_type="slot_released",
        previous_status=PENDING_STATUS,
        new_status="Open",
        actor_role="system",
        actor_name="Kramo Queue Engine",
        details=f"Released slot {appt.scheduled_date} {appt.scheduled_time} after decline.",
    )
    log_notification(
        db,
        branch_id=branch.id,
        ticket_code=appt.ticket_code,
        phone_or_email=appt.customer_email or appt.customer_phone,
        message=f"Appointment request {appt.ticket_code} at {branch.name} was declined. Reason: {reason}. You may pick another time anytime.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "appointment_declined", {"ticket_code": appt.ticket_code})
    event_bus.publish(f"ticket:{appt.ticket_code}", "updated", {"status": "Declined"})
    return {"ok": True, "status": "Declined"}


@router.patch("/shops/{slug}/appointments/{appointment_id}/status")
def update_appointment_status(
    slug: str,
    appointment_id: int,
    payload: AppointmentStatusRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    appt = db.scalar(
        select(Appointment).where(Appointment.id == appointment_id, Appointment.branch_id == branch.id)
    )
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    prev = appt.status
    target = payload.status
    if prev in {"Completed", "Cancelled", "Declined", "No-show"}:
        raise HTTPException(
            status_code=409,
            detail=f"Appointment is already in terminal status '{prev}'.",
        )
    if prev == PENDING_STATUS and target in {"Arrived", "In Service", "Completed"}:
        raise HTTPException(
            status_code=409,
            detail="This appointment must be approved by the shop admin before moving to service.",
        )
    if target == "Declined" and user.role != "owner":
        raise HTTPException(
            status_code=403,
            detail="Shop admin approval access required.",
        )
    now = utcnow()
    linked_q = db.scalar(select(QueueEntry).where(QueueEntry.appointment_id == appt.id))

    if target == "Arrived":
        appt.status = "Arrived"
        appt.checked_in_at = now
        if linked_q:
            linked_q.status = "Arrived"
            linked_q.arrived_at = now
        else:
            linked_q = QueueEntry(
                ticket_code=appt.ticket_code,
                branch_id=branch.id,
                service_id=appt.service_id,
                appointment_id=appt.id,
                preferred_barber_id=appt.preferred_barber_id,
                assigned_barber_id=appt.assigned_barber_id,
                customer_name=appt.customer_name,
                customer_phone=appt.customer_phone,
                entry_type="appointment",
                status="Arrived",
                position_order=next_position_order(db, branch.id),
                estimated_duration_minutes=appt.duration_minutes,
                arrived_at=now,
            )
            db.add(linked_q)
    elif target == "In Service":
        barber = _pick_barber_for_service(db, branch, payload.barber_id, appt.preferred_barber_id)
        appt.status = "In Service"
        appt.started_at = now
        if barber:
            appt.assigned_barber_id = barber.id
            barber.status = "busy"
        if linked_q:
            linked_q.status = "In Service"
            linked_q.started_at = now
            if barber:
                linked_q.assigned_barber_id = barber.id
        else:
            linked_q = QueueEntry(
                ticket_code=appt.ticket_code,
                branch_id=branch.id,
                service_id=appt.service_id,
                appointment_id=appt.id,
                preferred_barber_id=appt.preferred_barber_id,
                assigned_barber_id=barber.id if barber else None,
                customer_name=appt.customer_name,
                customer_phone=appt.customer_phone,
                entry_type="appointment",
                status="In Service",
                position_order=next_position_order(db, branch.id),
                estimated_duration_minutes=appt.duration_minutes,
                started_at=now,
            )
            db.add(linked_q)
    elif target == "Completed":
        appt.status = "Completed"
        appt.completed_at = now
        if linked_q:
            linked_q.status = "Completed"
            linked_q.completed_at = now
            db.flush()
            sync_barber_busy_status(db, linked_q.assigned_barber_id)
    elif target in {"Cancelled", "Declined", "No-show"}:
        appt.status = target
        appt.cancelled_at = now
        appt.cancel_reason = payload.reason.strip() or (
            "Marked absent after grace period"
            if target == "No-show"
            else ("Request declined by shop admin" if target == "Declined" else "Cancelled by shop")
        )
        if linked_q and linked_q.status in ACTIVE_QUEUE_STATUSES:
            linked_q.status = target
            db.flush()
            sync_barber_busy_status(db, linked_q.assigned_barber_id)
        log_history(
            db,
            branch_id=branch.id,
            ticket_code=appt.ticket_code,
            appointment_id=appt.id,
            event_type="slot_released",
            previous_status=prev,
            new_status="Open",
            actor_role="system",
            actor_name="Kramo Queue Engine",
            details=f"Released slot {appt.scheduled_date} {appt.scheduled_time} for next eligible customer.",
        )
        log_notification(
            db,
            branch_id=branch.id,
            ticket_code=appt.ticket_code,
            phone_or_email=appt.customer_email or appt.customer_phone,
            message=f"Appointment {appt.ticket_code} at {branch.name} was marked {target}. Slot released; feel free to reschedule anytime.",
        )

    event_map = {
        "Arrived": "checked_in",
        "In Service": "started",
        "Completed": "completed",
        "Cancelled": "cancelled",
        "Declined": "declined",
        "No-show": "no_show",
    }
    log_history(
        db,
        branch_id=branch.id,
        ticket_code=appt.ticket_code,
        appointment_id=appt.id,
        event_type=event_map[target],
        previous_status=prev,
        new_status=target,
        actor_role=user.role,
        actor_name=user.full_name,
        details=payload.reason.strip() or f"Appointment moved to {target}.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "appointment_updated", {"ticket_code": appt.ticket_code})
    event_bus.publish(f"ticket:{appt.ticket_code}", "updated", {"status": target})
    return {"ok": True}


@router.patch("/shops/{slug}/queue-toggle")
def toggle_queue_pause(
    slug: str,
    payload: QueueToggleRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    prev = "Paused" if branch.queue_paused else "Accepting"
    branch.queue_paused = payload.queue_paused
    branch.pause_reason = payload.pause_reason.strip() if payload.queue_paused else ""
    new_label = "Paused" if branch.queue_paused else "Accepting"

    log_history(
        db,
        branch_id=branch.id,
        ticket_code="QUEUE",
        event_type="queue_paused" if branch.queue_paused else "queue_resumed",
        previous_status=prev,
        new_status=new_label,
        actor_role=user.role,
        actor_name=user.full_name,
        details=branch.pause_reason or f"Queue changed to {new_label}.",
    )
    db.commit()

    event_bus.publish(f"branch:{branch.slug}", "queue_toggled", {"paused": branch.queue_paused})
    return {"ok": True, "queue_paused": branch.queue_paused, "pause_reason": branch.pause_reason}


@router.patch("/shops/{slug}/settings")
def update_shop_settings(
    slug: str,
    payload: ShopSettingsUpdateRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    changes = []
    if payload.is_open is not None:
        branch.is_open = payload.is_open
        changes.append(f"is_open={payload.is_open}")
    if payload.allow_walkins is not None:
        branch.allow_walkins = payload.allow_walkins
        changes.append(f"allow_walkins={payload.allow_walkins}")
    if payload.grace_period_minutes is not None:
        branch.grace_period_minutes = payload.grace_period_minutes
        changes.append(f"grace_period={payload.grace_period_minutes}m")
    if payload.default_slot_interval_minutes is not None:
        branch.default_slot_interval_minutes = payload.default_slot_interval_minutes
        changes.append(f"slot_interval={payload.default_slot_interval_minutes}m")

    if changes:
        log_history(
            db,
            branch_id=branch.id,
            ticket_code="SHOP",
            event_type="settings_updated",
            actor_role=user.role,
            actor_name=user.full_name,
            details="Updated " + ", ".join(changes),
        )
    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "settings_updated", {})
    return {"ok": True}


@router.patch("/shops/{slug}/barbers/{barber_id}")
def update_barber_status(
    slug: str,
    barber_id: int,
    payload: BarberStatusUpdateRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    barber = db.scalar(
        select(Barber).where(Barber.id == barber_id, Barber.branch_id == branch.id)
    )
    if not barber:
        raise HTTPException(status_code=404, detail="Barber not found.")
    prev = barber.status
    barber.status = payload.status
    log_history(
        db,
        branch_id=branch.id,
        ticket_code="STAFF",
        event_type="barber_status",
        previous_status=prev,
        new_status=payload.status,
        actor_role=user.role,
        actor_name=user.full_name,
        details=f"{barber.name} marked {payload.status.replace('_', ' ')}.",
    )
    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "barber_updated", {"barber_id": barber.id})
    return {"ok": True}


@router.post("/shops/{slug}/services", status_code=status.HTTP_201_CREATED)
def create_service(
    slug: str,
    payload: ServiceCreateRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    service = Service(
        branch_id=branch.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        duration_minutes=payload.duration_minutes,
        price_inr=payload.price_inr,
        is_active=payload.is_active,
        sort_order=99,
    )
    db.add(service)
    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "services_updated", {})
    return {"ok": True, "id": service.id}


@router.patch("/shops/{slug}/services/{service_id}")
def update_service(
    slug: str,
    service_id: int,
    payload: ServiceUpdateRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    service = db.scalar(
        select(Service).where(Service.id == service_id, Service.branch_id == branch.id)
    )
    if not service:
        raise HTTPException(status_code=404, detail="Service not found.")

    if payload.name is not None:
        service.name = payload.name.strip()
    if payload.description is not None:
        service.description = payload.description.strip()
    if payload.duration_minutes is not None:
        service.duration_minutes = payload.duration_minutes
    if payload.price_inr is not None:
        service.price_inr = payload.price_inr
    if payload.is_active is not None:
        service.is_active = payload.is_active
    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "services_updated", {})
    return {"ok": True}


@router.put("/shops/{slug}/hours")
def update_business_hours(
    slug: str,
    payload: BusinessHoursUpdateRequest,
    user: User = Depends(require_barber_staff),
    db: Session = Depends(get_db),
):
    branch = _get_owned_branch(db, slug, user)
    existing = {
        h.day_of_week: h
        for h in db.scalars(select(BusinessHour).where(BusinessHour.branch_id == branch.id)).all()
    }
    for item in payload.hours:
        if not item.is_closed and item.open_time >= item.close_time:
            raise HTTPException(
                status_code=400,
                detail=f"Closing time must be after opening time for {DAY_NAMES[item.day_of_week]}.",
            )
        row = existing.get(item.day_of_week)
        if row:
            row.open_time = item.open_time
            row.close_time = item.close_time
            row.is_closed = item.is_closed
        else:
            db.add(
                BusinessHour(
                    branch_id=branch.id,
                    day_of_week=item.day_of_week,
                    open_time=item.open_time,
                    close_time=item.close_time,
                    is_closed=item.is_closed,
                )
            )
    db.commit()
    event_bus.publish(f"branch:{branch.slug}", "hours_updated", {})
    return {"ok": True}
