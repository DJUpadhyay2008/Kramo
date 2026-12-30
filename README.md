# Kramo Barber Edition

Appointment and live queue management platform for barbershops in Vadodara, Gujarat, India.

**Less waiting. More certainty.**

## Stack

- **Frontend:** React 19 + Vite 6 + React Router 7 PWA (`frontend/`, deployed on **Vercel**)
- **Backend:** Python FastAPI + Uvicorn + SQLAlchemy 2.x + Pydantic v2 + PyJWT + bcrypt + SSE (`backend/`, deployed on **Render**)
- **Database:** SQLite (`kramo_demo.db`) for local development, **Supabase PostgreSQL** (`supabase_schema.sql`) for production

## What is included

### Customer-facing PWA (`frontend/`)
- **Home (`/`):** Barbershop overview, quick ticket lookup, and live shop status preview pulled from the API.
- **Shops (`/shops`):** Browse barbershops with search, area filter, status filter, starting prices (`₹`), and live wait updates.
- **Shop Detail (`/shops/:slug`):** View services, durations, pricing, opening hours, barber availability, anonymized live queue, book a time slot, or join the walk-in queue (supports `?mode=queue` for QR scans).
- **Ticket Tracker (`/ticket` and `/ticket/:code`):** 4-step progress tracker, live queue position, estimated wait time, check-in, reschedule, cancel (releasing the slot), and optional browser alerts.
- **Legal pages (`/privacy` and `/terms`):** Privacy Policy and Terms of Service.

### Barbershop Owner Dashboard (`/barber/login` and `/barber`)
- Authenticated portal with bcrypt password hashing, JWT tokens, password rotation (`POST /api/auth/change-password`), and strict business-level tenant isolation.
- **Live Queue & Approvals:** Accept or decline incoming appointment/queue requests, add walk-ins, mark arrived, start/complete service, skip absent customers, and pause/resume the queue.
- **Shop Management:** Manage appointments (including no-show slot release), barber availability, services/prices, grace period, slot interval, and 7-day opening hours.
- **Shop QR Code:** View, copy, and download a counter-ready QR code linking directly to `/shops/:slug?mode=queue`.
- **Today's Summary & History:** Real database counts (`served_today`, `avg_wait_minutes`, `avg_service_minutes`, `cancelled_today`, `no_shows_today`) and audit log (`booking_history`).

## Folder structure

```
Kramo/
├── README.md
├── PILOT_READINESS.md           # Production readiness, onboarding & rollback guide
├── DOMAIN_LAUNCH_CHECKLIST.md   # Pre-launch checklist
├── render.yaml                  # Render Web Service blueprint (FastAPI backend)
├── supabase_schema.sql          # PostgreSQL / Supabase DDL (10 tables)
├── requirements.txt             # Python dependencies
├── run.sh                       # Local server launcher
├── backend/
│   ├── main.py                  # FastAPI entrypoint, SSE stream, SPA static serving
│   ├── config.py                # Environment configuration & production secret checks
│   ├── database.py              # SQLAlchemy engine (SQLite dev or Supabase Postgres)
│   ├── models.py                # 10 relational ORM models
│   ├── schemas.py               # Pydantic v2 validation schemas
│   ├── auth.py                  # bcrypt + JWT + RBAC tenant isolation
│   ├── queue_engine.py          # Wait estimates, slot generation, row locking, no-show release
│   ├── events.py                # Thread-safe in-process SSE event bus
│   ├── onboard_shop.py          # CLI to onboard real pilot shops & reset passwords
│   ├── seed.py                  # Idempotent Vadodara demo shop seed data
│   └── routers/
│       ├── auth.py              # /api/auth/*
│       ├── public.py            # /api/shops/*, /api/tickets/*
│       └── barber.py            # /api/barber/* (authenticated)
├── frontend/
│   ├── package.json
│   ├── vite.config.js           # Vite + vite-plugin-pwa config
│   ├── vercel.json              # Vercel SPA rewrites & PWA cache headers
│   ├── .env.example             # VITE_API_BASE_URL template
│   ├── public/                  # Icons, manifest assets, barbershop hero photo
│   └── src/
│       ├── api.js               # Fetch wrapper + SSE subscriber + visibility refresh
│       ├── styles.css           # Warm ivory/terracotta/olive design system
│       ├── components/          # Layout, Icon, StatusBadge, Queue/Appt cards, UI primitives
│       └── pages/               # Home, Shops, ShopDetail, Ticket, BarberLogin, BarberDashboard, Legal
└── tests/                       # Isolated pytest backend & integration suite
```

## Local development

1. **Backend setup:**
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Frontend build (for serving via FastAPI on `:8000`):**
   ```bash
   cd frontend
   npm install
   npm run build
   cd ..
   ```
   *(Or run `npm run dev` inside `frontend/` on `:5173` — Vite proxies `/api/*` to `http://127.0.0.1:8000`.)*
3. **Start the server:**
   ```bash
   ./run.sh
   ```
4. Open `http://127.0.0.1:8000` (API docs at `http://127.0.0.1:8000/docs`).
   - Sample demo tickets (local dev): `KR-1002`, `KR-2001`, `KR-3001`
   - Demo owner logins (local dev only, password `demo-barber-123`): `alkapuri.demo@example.com`, `fatehgunj.demo@example.com`, `gotri.demo@example.com`

## Automated tests

```bash
pytest -v tests/
```

All tests run against an isolated temporary SQLite database and never touch `kramo_demo.db` or production Supabase.

## Deployment (Vercel + Render + Supabase)

See [PILOT_READINESS.md](./PILOT_READINESS.md) for full environment variables, shop onboarding (`python -m backend.onboard_shop`), manual verification steps, and rollback instructions.
