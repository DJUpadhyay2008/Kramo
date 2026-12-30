"""CLI utility to onboard a real pilot barbershop or reset an owner's password.

Prompts securely for the password using getpass (never passed as a CLI argument).

Usage examples:
  python -m backend.onboard_shop --slug royal-cuts --name "Royal Cuts" \\
    --area "Alkapuri" --address "Shop 4, RC Dutt Road, Alkapuri" \\
    --phone "+91 98250 12345" --owner-name "Rajesh Patel" \\
    --owner-email "rajesh@royalcuts.in" --barbers "Rajesh,Vikram"

  python -m backend.onboard_shop --reset-password --owner-email "rajesh@royalcuts.in"
"""

from __future__ import annotations

import argparse
import getpass
import re
import sys

from sqlalchemy import select

from backend.auth import hash_password
from backend.database import SessionLocal, init_db
from backend.models import Barber, Branch, Business, BusinessHour, Service, User

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _prompt_password() -> str:
    password = getpass.getpass("Owner password (min 8 chars): ")
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters.")
    confirm = getpass.getpass("Confirm owner password: ")
    if password != confirm:
        raise ValueError("Passwords do not match.")
    return password


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Kramo pilot shop onboarding & password reset CLI")
    parser.add_argument("--reset-password", action="store_true", help="Reset password for an existing owner email")
    parser.add_argument("--slug", help="URL slug for the shop (e.g. royal-cuts)")
    parser.add_argument("--name", help="Display name of the barbershop")
    parser.add_argument("--area", help="Neighborhood/area (e.g. Alkapuri)")
    parser.add_argument("--address", help="Full street address")
    parser.add_argument("--phone", help="Shop phone number")
    parser.add_argument("--city", default="Vadodara")
    parser.add_argument("--state", default="Gujarat")
    parser.add_argument("--owner-name", help="Owner full name")
    parser.add_argument("--owner-email", required=True, help="Owner login email")
    parser.add_argument("--barbers", default="", help="Comma-separated barber names (defaults to owner name)")

    args = parser.parse_args(argv)

    init_db()
    db = SessionLocal()
    try:
        email = args.owner_email.strip().lower()
        if args.reset_password:
            user = db.scalar(select(User).where(User.email == email))
            if not user:
                print(f"Error: No user found with email {email}", file=sys.stderr)
                return 1
            try:
                password = _prompt_password()
            except ValueError as exc:
                print(f"Error: {exc}", file=sys.stderr)
                return 1
            user.password_hash = hash_password(password)
            db.commit()
            print(f"Password updated for {email}.")
            return 0

        for field in ("slug", "name", "area", "address", "phone", "owner_name"):
            if not getattr(args, field):
                print(f"Error: --{field.replace('_', '-')} is required.", file=sys.stderr)
                return 1

        slug = args.slug.strip().lower()
        if not SLUG_RE.match(slug):
            print("Error: --slug must be lowercase alphanumeric with hyphens (e.g. royal-cuts).", file=sys.stderr)
            return 1

        if db.scalar(select(Branch.id).where(Branch.slug == slug)) or db.scalar(select(Business.id).where(Business.slug == slug)):
            print(f"Error: Shop slug '{slug}' already exists.", file=sys.stderr)
            return 1
        if db.scalar(select(User.id).where(User.email == email)):
            print(f"Error: User email '{email}' already exists.", file=sys.stderr)
            return 1

        try:
            password = _prompt_password()
        except ValueError as exc:
            print(f"Error: {exc}", file=sys.stderr)
            return 1

        biz = Business(name=args.name.strip(), slug=slug, city=args.city, state=args.state, is_demo=False)
        db.add(biz)
        db.flush()

        owner = User(
            business_id=biz.id,
            email=email,
            full_name=args.owner_name.strip(),
            role="owner",
            password_hash=hash_password(password),
            is_active=True,
        )
        db.add(owner)

        branch = Branch(
            business_id=biz.id,
            slug=slug,
            name=args.name.strip(),
            area=args.area.strip(),
            address=args.address.strip(),
            city=args.city,
            state=args.state,
            phone=args.phone.strip(),
            description="",
            is_open=True,
            queue_paused=False,
            allow_walkins=True,
            grace_period_minutes=15,
            default_slot_interval_minutes=30,
            is_demo=False,
        )
        db.add(branch)
        db.flush()

        barber_names = [b.strip() for b in args.barbers.split(",") if b.strip()] or [args.owner_name.strip()]
        for bname in barber_names:
            db.add(Barber(branch_id=branch.id, name=bname, specialty="Haircut & Beard", status="available", is_active=True))

        # Starter services (editable anytime in dashboard)
        db.add_all([
            Service(branch_id=branch.id, name="Haircut", description="Classic haircut & styling", duration_minutes=30, price_inr=150, sort_order=1, is_active=True),
            Service(branch_id=branch.id, name="Beard Trim", description="Beard shaping & trim", duration_minutes=20, price_inr=100, sort_order=2, is_active=True),
            Service(branch_id=branch.id, name="Haircut + Beard", description="Complete grooming combo", duration_minutes=45, price_inr=230, sort_order=3, is_active=True),
        ])

        # Standard 7-day hours (10:00 - 21:00)
        for day in range(7):
            db.add(BusinessHour(branch_id=branch.id, day_of_week=day, open_time="10:00", close_time="21:00", is_closed=False))

        db.commit()
        print(f"Onboarded '{branch.name}' (slug: {branch.slug}) for owner {email}.")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
