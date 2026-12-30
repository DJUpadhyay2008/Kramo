"""Authentication endpoints for barber and shop-owner accounts."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.auth import create_access_token, get_current_user, hash_password, verify_password
from backend.config import get_settings
from backend.database import get_db
from backend.models import Branch, User
from backend.schemas import ChangePasswordRequest, LoginRequest, LoginResponse, UserSummary

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )

    token, expires_at = create_access_token(user)
    branch_slugs: list[str] = []
    if user.business_id is not None:
        branch_slugs = list(
            db.scalars(
                select(Branch.slug).where(Branch.business_id == user.business_id).order_by(Branch.id.asc())
            ).all()
        )

    settings = get_settings()
    response.set_cookie(
        key="kramo_session",
        value=token,
        httponly=True,
        samesite="lax",
        secure=settings.APP_ENV == "production",
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
    )

    return LoginResponse(
        access_token=token,
        expires_at=expires_at,
        user=UserSummary.model_validate(user),
        branch_slugs=branch_slugs,
    )


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(key="kramo_session", path="/")
    return {"ok": True}


@router.get("/me")
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    branches = []
    if user.business_id is not None:
        rows = db.scalars(
            select(Branch).where(Branch.business_id == user.business_id).order_by(Branch.id.asc())
        ).all()
        branches = [
            {"id": b.id, "name": b.name, "slug": b.slug, "area": b.area, "is_demo": b.is_demo}
            for b in rows
        ]
    return {
        "user": UserSummary.model_validate(user).model_dump(),
        "branches": branches,
    }


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password.",
        )
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"ok": True}
