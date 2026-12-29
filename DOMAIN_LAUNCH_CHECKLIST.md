# Kramo Barber Edition: Pre-Launch Gate Checklist

Do **not** launch publicly until every pending item below is completed.

## Completed in this codebase
- [x] Custom SVG favicon (`frontend/favicon.svg`) and binary fallback (`frontend/favicon.ico`)
- [x] Zero "Made with AI" tags anywhere in HTML, CSS, JS, or footer
- [x] Dedicated Privacy Policy page (`/privacy`) linked in footer and mobile nav
- [x] Dedicated Terms of Service page (`/terms`) linked in footer and mobile nav
- [x] Real database-backed queue engine, wait estimates, slot computation, and no-show release
- [x] Tenant-isolated barber dashboard with bcrypt password hashing and signed JWT sessions
- [x] Clean UI with zero purple gradients, zero pill buttons, zero fake reviews, zero fake metrics, zero emoji icons, zero em dashes, zero slop photos, and zero excessive scroll animations

## Required before public launch (owner actions)
- [ ] **Connect a custom domain:** Purchase and configure DNS (`A` / `CNAME`) for your real domain (update `CNAME.example`, `PUBLIC_SITE_URL`, and `CORS_ORIGINS` in `.env`).
- [ ] **Enable HTTPS / SSL:** Serve all traffic over TLS and set `APP_ENV=production` so session cookies carry the `Secure` flag.
- [ ] **Set strong secrets:** Generate a random `SECRET_KEY` in `.env` (never reuse a dev secret).
- [ ] **Switch to PostgreSQL / Supabase:** Apply `supabase_schema.sql`, set `DATABASE_URL`, and set `SEED_DEMO_DATA=false`.
- [ ] **Replace legal contact placeholders:** In `frontend/js/pages/privacy.js` and `frontend/js/pages/terms.js`, replace legal entity name, `privacy@your-custom-domain.example`, and `support@your-custom-domain.example`.
- [ ] **Configure real notifications:** Wire SMS, WhatsApp, or email reminders if you want live reminder delivery (currently logged as simulated entries in `notifications`).
- [ ] **Onboard real Vadodara shops:** Replace demo sample shops and demo credentials with private owner accounts created for participating barber shops.
