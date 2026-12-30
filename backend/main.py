"""FastAPI application entrypoint for Kramo Barber Edition."""

from __future__ import annotations

import asyncio
import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from backend.config import get_settings
from backend.database import SessionLocal, init_db
from backend.events import event_bus
from backend.routers import auth, barber, customer, public
from backend.seed import seed_demo_database

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if settings.SEED_DEMO_DATA:
        db = SessionLocal()
        try:
            seed_demo_database(db)
        finally:
            db.close()
    yield


app = FastAPI(
    title="Kramo Barber Edition API",
    description="Appointment and live queue management backend for barber shops in Vadodara.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def prevent_stale_frontend_cache(request: Request, call_next):
    response = await call_next(request)
    if settings.APP_ENV != "production":
        p = request.url.path
        if p == "/" or p.startswith("/static/") or not p.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store, max-age=0"
    return response

app.include_router(public.router)
app.include_router(auth.router)
app.include_router(customer.router)
app.include_router(barber.router)


@app.get("/api/health", tags=["system"])
def health_check():
    db_ok = True
    try:
        db = SessionLocal()
        try:
            db.execute(text("SELECT 1"))
        finally:
            db.close()
    except Exception:
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "error",
        "data_source": settings.data_source_label,
    }


@app.get("/api/events/{channel}", tags=["realtime"])
async def stream_events(channel: str, request: Request):
    """Server-Sent Events stream for real-time queue and ticket updates."""
    if not (
        channel == "global"
        or channel.startswith("branch:")
        or channel.startswith("ticket:")
    ):
        raise HTTPException(status_code=400, detail="Invalid event channel.")

    queue = event_bus.subscribe(channel)

    async def generator():
        try:
            yield f"data: {json.dumps({'type': 'connected', 'channel': channel})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            event_bus.unsubscribe(channel, queue)

    return StreamingResponse(
        generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# Mount built React + Vite PWA assets from frontend/dist
frontend_dir = settings.FRONTEND_DIR / "dist"

if (frontend_dir / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(frontend_dir / "assets")), name="assets")


@app.get("/favicon.svg", include_in_schema=False)
def favicon_svg():
    return FileResponse(str(frontend_dir / "favicon.svg"), media_type="image/svg+xml")


@app.get("/favicon.ico", include_in_schema=False)
def favicon_ico():
    return FileResponse(str(frontend_dir / "favicon.ico"), media_type="image/x-icon")


@app.get("/robots.txt", include_in_schema=False)
def robots_txt():
    return FileResponse(str(frontend_dir / "robots.txt"), media_type="text/plain")


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str):
    # Return JSON 404 for unknown API paths instead of HTML
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found.")
    # Serve top-level PWA/static files (manifest, sw.js, workbox-*.js, icons) if present
    if full_path:
        candidate = (frontend_dir / full_path).resolve()
        if candidate.is_file() and candidate.is_relative_to(frontend_dir.resolve()):
            return FileResponse(str(candidate))
    index_path = frontend_dir / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=500, detail="Frontend build files are missing.")
    return FileResponse(str(index_path), media_type="text/html; charset=utf-8")
