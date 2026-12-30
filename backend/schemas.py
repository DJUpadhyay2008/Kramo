"""Pydantic v2 request and response validation schemas."""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


PHONE_RE = re.compile(r"^[0-9+\-\s]{7,20}$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")

EntryStatus = Literal[
    "Pending Approval",
    "Waiting",
    "Confirmed",
    "Arrived",
    "In Service",
    "Completed",
    "Cancelled",
    "Declined",
    "No-show",
]

BarberStatus = Literal["available", "busy", "off_duty"]


def normalize_phone(raw: str) -> str:
    cleaned = raw.strip()
    if not PHONE_RE.match(cleaned):
        raise ValueError("Enter a valid phone number (7 to 20 digits).")
    digits = re.sub(r"\D", "", cleaned)
    if len(digits) < 7 or len(digits) > 15:
        raise ValueError("Phone number must contain between 7 and 15 digits.")
    return cleaned


def normalize_name(raw: str) -> str:
    cleaned = " ".join(raw.strip().split())
    if len(cleaned) < 2:
        raise ValueError("Name must be at least 2 characters.")
    if len(cleaned) > 120:
        raise ValueError("Name is too long.")
    return cleaned


# --- Auth ---

class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=180)
    password: str = Field(min_length=4, max_length=128)


class UserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    phone: str | None = None
    full_name: str
    role: str
    business_id: int | None


class CustomerRegisterRequest(BaseModel):
    full_name: str
    phone: str
    email: EmailStr | None = None
    password: str = Field(min_length=8, max_length=128)

    @field_validator("full_name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_name(v)

    @field_validator("phone")
    @classmethod
    def _val_phone(cls, v: str) -> str:
        return normalize_phone(v)


class CustomerProfileUpdateRequest(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    email: EmailStr | None = None

    @field_validator("full_name")
    @classmethod
    def _val_name(cls, v: str | None) -> str | None:
        return normalize_name(v) if v is not None else None

    @field_validator("phone")
    @classmethod
    def _val_phone(cls, v: str | None) -> str | None:
        return normalize_phone(v) if v is not None else None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserSummary
    branch_slugs: list[str]


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=4, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


# --- Public Booking & Queue ---

class AppointmentCreateRequest(BaseModel):
    service_id: int
    preferred_barber_id: int | None = None
    scheduled_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    scheduled_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    customer_name: str
    customer_phone: str
    customer_email: EmailStr | None = None
    notes: str = Field(default="", max_length=300)

    @field_validator("customer_name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_name(v)

    @field_validator("customer_phone")
    @classmethod
    def _val_phone(cls, v: str) -> str:
        return normalize_phone(v)

    @field_validator("scheduled_date")
    @classmethod
    def _val_date(cls, v: str) -> str:
        date.fromisoformat(v)
        return v

    @field_validator("notes")
    @classmethod
    def _val_notes(cls, v: str) -> str:
        return v.strip()


class QueueJoinRequest(BaseModel):
    service_id: int
    preferred_barber_id: int | None = None
    customer_name: str
    customer_phone: str

    @field_validator("customer_name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_name(v)

    @field_validator("customer_phone")
    @classmethod
    def _val_phone(cls, v: str) -> str:
        return normalize_phone(v)


class TicketCancelRequest(BaseModel):
    reason: str = Field(default="Cancelled by customer", max_length=200)


class TicketRescheduleRequest(BaseModel):
    scheduled_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    scheduled_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    preferred_barber_id: int | None = None

    @field_validator("scheduled_date")
    @classmethod
    def _val_date(cls, v: str) -> str:
        date.fromisoformat(v)
        return v


# --- Barber Dashboard ---

class WalkInCreateRequest(BaseModel):
    service_id: int
    preferred_barber_id: int | None = None
    customer_name: str
    customer_phone: str

    @field_validator("customer_name")
    @classmethod
    def _val_name(cls, v: str) -> str:
        return normalize_name(v)

    @field_validator("customer_phone")
    @classmethod
    def _val_phone(cls, v: str) -> str:
        return normalize_phone(v)


class QueueStartRequest(BaseModel):
    barber_id: int | None = None


class QueueSkipRequest(BaseModel):
    reason: str = Field(default="Customer not present when called", max_length=240)
    mark_as: Literal["No-show", "Cancelled"] = "No-show"


class AppointmentStatusRequest(BaseModel):
    status: Literal["Arrived", "In Service", "Completed", "Cancelled", "Declined", "No-show"]
    barber_id: int | None = None
    reason: str = Field(default="", max_length=240)


class ApprovalDeclineRequest(BaseModel):
    reason: str = Field(default="Request declined by shop admin", max_length=240)


class QueueToggleRequest(BaseModel):
    queue_paused: bool
    pause_reason: str = Field(default="", max_length=200)


class ShopSettingsUpdateRequest(BaseModel):
    is_open: bool | None = None
    allow_walkins: bool | None = None
    grace_period_minutes: int | None = Field(default=None, ge=5, le=60)
    default_slot_interval_minutes: int | None = Field(default=None, ge=15, le=60)


class BarberStatusUpdateRequest(BaseModel):
    status: BarberStatus


class ServiceCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=260)
    duration_minutes: int = Field(ge=5, le=240)
    price_inr: int = Field(ge=0, le=50000)
    is_active: bool = True


class ServiceUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=260)
    duration_minutes: int | None = Field(default=None, ge=5, le=240)
    price_inr: int | None = Field(default=None, ge=0, le=50000)
    is_active: bool | None = None


class BusinessHourItem(BaseModel):
    day_of_week: int = Field(ge=0, le=6)
    open_time: str
    close_time: str
    is_closed: bool

    @field_validator("open_time", "close_time")
    @classmethod
    def _val_time(cls, v: str) -> str:
        if not TIME_RE.match(v):
            raise ValueError("Time must be in HH:MM 24-hour format.")
        return v


class BusinessHoursUpdateRequest(BaseModel):
    hours: list[BusinessHourItem] = Field(min_length=7, max_length=7)
