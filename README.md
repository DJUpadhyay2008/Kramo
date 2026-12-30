# Kramo Barber Edition

Appointment and live queue management platform for barber shops in Vadodara, Gujarat, India.

**Less waiting. More certainty.**

## What is included

This repository delivers a working full-stack demo built directly from `message.txt`, cleanly split between `backend/` and `frontend/` so a four-person team can develop modules independently.

### Customer-facing application
- **Home (`/`)**: Editorial landing page with a live queue preview pulled from the real database.
- **Shops (`/shops`)**: Browse Vadodara barber shops with search, area filter, queue status filter, and live updates.
- **Shop Detail (`/shops/:slug`)**: View services, durations, pricing, opening hours, barber status, anonymized live queue board, book an appointment, or join the walk-in queue.
- **Ticket Tracker (`/ticket` and `/ticket/:code`)**: Follow live queue position, estimated wait time (explicitly marked as an estimate), check in at the shop, reschedule confirmed appointments, or cancel and release the slot.
- **Legal pages (`/privacy` and `/terms`)**: Privacy Policy and Terms of Service linked cleanly in the footer.

### Barber / Shop-Owner Dashboard
- **Sign in (`/barber/login`)**: Authenticated portal with bcrypt password hashing, signed JWT session tokens, and strict business-level tenant isolation.
- **Dashboard (`/barber`)**:
  - Live queue counts, active chairs, today's confirmed appointments, and barbers on duty.
  - Add walk-in customers with instant digital ticket generation.
  - Mark arrived, start service (assign barber or auto-assign), complete service, skip absent entries.
  - Pause and resume the walk-in queue with a visible customer note.
  - Toggle shop open/closed status.
  - Manage appointments (check in, start, complete, mark no-show and release slot).
  - Toggle individual barber availability (`available`, `busy`, `off_duty`), recalculating customer wait estimates immediately.
  - Add, edit, enable, or disable services and durations.
  - Configure appointment grace period (minutes), slot interval, walk-in queue setting, and 7-day opening hours.
  - Inspect `booking_history` audit trail and simulated reminder logs (`notifications`).

## Folder structure

```
/home/jaydatt/Kramo/
├── message.txt                  # Original project handoff
├── README.md                    # Setup and architecture guide
├── DOMAIN_LAUNCH_CHECKLIST.md   # Pre-launch checklist (custom domain required)
├── CNAME.example                # Custom domain placeholder
├── .env.example                 # Environment variable template
├── requirements.txt             # Python dependencies
├── supabase_schema.sql          # PostgreSQL / Supabase DDL (10 relational tables)
├── run.sh                       # Convenience server launcher
├── backend/
│   ├── main.py                  # FastAPI entrypoint, SSE stream, static/SPA serving
│   ├── config.py                # Environment configuration (no hardcoded secrets)
│   ├── database.py              # SQLAlchemy engine (SQLite demo or PostgreSQL)
│   ├── models.py                # 10 relational ORM models
│   ├── schemas.py               # Pydantic v2 validation schemas
│   ├── auth.py                  # bcrypt + JWT + RBAC tenant isolation
│   ├── queue_engine.py          # Wait estimate math, slot generation, no-show release
│   ├── events.py                # In-process pub/sub for SSE live updates
│   ├── seed.py                  # Idempotent Vadodara demo shop seed data
│   └── routers/
│       ├── auth.py              # /api/auth/*
│       ├── public.py            # /api/shops/*, /api/tickets/*
│       └── barber.py            # /api/barber/* (authenticated)
└── frontend/
    ├── index.html               # SPA shell with favicon and metadata
    ├── favicon.svg              # Geometric K brand mark SVG
    ├── favicon.ico              # Multi-resolution ICO fallback
    ├── robots.txt
    ├── css/
    │   └── styles.css           # Restrained editorial design system
    └── js/
        ├── app.js               # History API router, header, footer
        ├── api.js               # Fetch wrapper + SSE subscriber
        ├── icons.js             # Inline Lucide-style SVG icons
        ├── utils.js             # Escaping, formatting, modals, toasts
        └── pages/               # Home, shops, shop detail, ticket, barber, privacy, terms
```

## Quick start (local demo)

1. Install Python dependencies (if not already installed):
   ```bash
   pip install -r requirements.txt
   ```
2. Optional: copy `.env.example` to `.env` to customize settings. By default, the app starts with a local SQLite database (`kramo_demo.db`) and seeds three clearly labeled Vadodara demo shops (`alkapuri-blade`, `fatehgunj-grooming`, `gotri-chair`).
3. Start the server:
   ```bash
   ./run.sh
   ```
   Or directly:
   ```bash
   uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
   ```
4. Open `http://127.0.0.1:8000` in your browser.
   - Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`
   - Sample tickets to track: `KR-1002` (walk-in queue), `KR-2001` (confirmed appointment), `KR-3001` (pending appointment approval), `KR-3002` (pending walk-in approval)

## Demo barber accounts (local testing only)

Password for all sample accounts: `demo-barber-123`

- Alkapuri Blade & Comb: `alkapuri.demo@example.com`
- Fatehgunj Grooming House: `fatehgunj.demo@example.com`
- Gotri Chair & Razor: `gotri.demo@example.com`

Disable demo seeding (`SEED_DEMO_DATA=false`) before deploying to production.

## Data source distinction

- **Demo mode (default):** `DATABASE_URL` points to local SQLite (`kramo_demo.db`), labeled `demo_sqlite` in `/api/health`. Reminder notifications are stored as simulated rows in the `notifications` table.
- **Production PostgreSQL / Supabase:** Apply `supabase_schema.sql`, set `DATABASE_URL` to your Supabase connection string, set `APP_ENV=production`, set a strong random `SECRET_KEY`, and set `SEED_DEMO_DATA=false`.

## Core API endpoints

| Method | Path | Access | Purpose |
| ------ | ---- | ------ | ------- |
| GET | `/api/health` | Public | Health check and DB data source |
| GET | `/api/meta` | Public | IST date and bookable dates |
| GET | `/api/shops` | Public | List shops with filters and live wait estimates |
| GET | `/api/shops/{slug}` | Public | Shop detail, services, barbers, hours, anonymized queue |
| GET | `/api/shops/{slug}/slots` | Public | Available slots excluding active bookings |
| POST | `/api/shops/{slug}/appointments` | Public | Create confirmed appointment |
| POST | `/api/shops/{slug}/queue` | Public | Join open walk-in queue |
| GET | `/api/tickets/{code}` | Public | Lookup ticket (masked phone) |
| POST | `/api/tickets/{code}/check-in` | Public | Check in at shop |
| POST | `/api/tickets/{code}/cancel` | Public | Cancel ticket and release slot |
| POST | `/api/tickets/{code}/reschedule` | Public | Move confirmed appointment |
| POST | `/api/auth/login` | Public | Barber / shop owner login |
| POST | `/api/auth/logout` | Public | Clear session cookie |
| GET | `/api/auth/me` | Auth | Current user and owned branches |
| GET | `/api/barber/shops/{slug}/dashboard` | Barber | Full operational dashboard and pending approvals |
| POST | `/api/barber/shops/{slug}/queue/{id}/approve` | Admin (`owner`) | Approve pending walk-in request into live queue |
| POST | `/api/barber/shops/{slug}/queue/{id}/decline` | Admin (`owner`) | Decline pending walk-in request with reason |
| POST | `/api/barber/shops/{slug}/appointments/{id}/approve` | Admin (`owner`) | Approve pending appointment into Confirmed |
| POST | `/api/barber/shops/{slug}/appointments/{id}/decline` | Admin (`owner`) | Decline pending appointment and release slot |
| POST | `/api/barber/shops/{slug}/walk-in` | Barber | Add walk-in entry directly at desk |
| POST | `/api/barber/shops/{slug}/queue/{id}/arrive` | Barber | Mark waiting entry arrived |
| POST | `/api/barber/shops/{slug}/queue/{id}/start` | Barber | Start service and assign barber |
| POST | `/api/barber/shops/{slug}/queue/{id}/complete` | Barber | Complete service |
| POST | `/api/barber/shops/{slug}/queue/{id}/skip` | Barber | Mark no-show or cancelled |
| PATCH | `/api/barber/shops/{slug}/appointments/{id}/status` | Barber | Manage appointment status & release slot |
| PATCH | `/api/barber/shops/{slug}/queue-toggle` | Barber | Pause or resume queue |
| PATCH | `/api/barber/shops/{slug}/settings` | Barber | Update open status, walk-ins, grace period |
| PATCH | `/api/barber/shops/{slug}/barbers/{id}` | Barber | Update barber availability |
| POST/PATCH | `/api/barber/shops/{slug}/services` | Barber | Create or update services |
| PUT | `/api/barber/shops/{slug}/hours` | Barber | Update weekly opening hours |
| GET | `/api/events/{channel}` | Public | SSE live updates stream |

## Suggested 4-person team split

1. **Backend & Queue Engine:** `backend/queue_engine.py`, `backend/routers/public.py`, automated tests.
2. **Database & Auth:** `backend/models.py`, `backend/auth.py`, `supabase_schema.sql`, Supabase Auth migration.
3. **Customer Frontend:** `frontend/js/pages/home.js`, `shops.js`, `shop_detail.js`, `ticket.js`.
4. **Barber Dashboard & Ops:** `frontend/js/pages/barber_dash.js`, `barber_login.js`, notifications provider integration, deployment.

*(Frontend uses clean modular ES modules with zero build step right now because Node.js is not required to run it; the FastAPI REST API stays completely decoupled if you later decide to mount a React + Vite frontend.)*

## Before launching publicly

Review [DOMAIN_LAUNCH_CHECKLIST.md](./DOMAIN_LAUNCH_CHECKLIST.md). Do not launch live until a custom domain, HTTPS, production database, strong secret key, and final legal contact details are connected.
