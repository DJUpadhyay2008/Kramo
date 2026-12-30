-- Kramo Barber Edition: PostgreSQL / Supabase Production Schema
-- Matches the 10 relational tables defined in backend/models.py.
-- Run this in the Supabase SQL Editor when migrating off the local SQLite demo DB.

CREATE TABLE IF NOT EXISTS businesses (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  tagline VARCHAR(200) NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  city VARCHAR(80) NOT NULL DEFAULT 'Vadodara',
  state VARCHAR(80) NOT NULL DEFAULT 'Gujarat',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(180) NOT NULL UNIQUE,
  phone VARCHAR(32) UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'barber' CHECK (role IN ('owner', 'barber', 'customer')),
  business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS branches (
  id SERIAL PRIMARY KEY,
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name VARCHAR(140) NOT NULL,
  slug VARCHAR(140) NOT NULL UNIQUE,
  area VARCHAR(100) NOT NULL,
  address VARCHAR(260) NOT NULL,
  city VARCHAR(80) NOT NULL DEFAULT 'Vadodara',
  state VARCHAR(80) NOT NULL DEFAULT 'Gujarat',
  phone VARCHAR(40) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  queue_paused BOOLEAN NOT NULL DEFAULT FALSE,
  pause_reason VARCHAR(200) NOT NULL DEFAULT '',
  allow_walkins BOOLEAN NOT NULL DEFAULT TRUE,
  grace_period_minutes INTEGER NOT NULL DEFAULT 15 CHECK (grace_period_minutes BETWEEN 5 AND 60),
  default_slot_interval_minutes INTEGER NOT NULL DEFAULT 30 CHECK (default_slot_interval_minutes BETWEEN 15 AND 60),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_branches_business ON branches(business_id);
CREATE INDEX IF NOT EXISTS idx_branches_area ON branches(area);

CREATE TABLE IF NOT EXISTS barbers (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  specialty VARCHAR(160) NOT NULL DEFAULT 'Haircut and grooming',
  status VARCHAR(32) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'busy', 'off_duty')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_barbers_branch ON barbers(branch_id);

CREATE TABLE IF NOT EXISTS services (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(260) NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes BETWEEN 5 AND 240),
  price_inr INTEGER NOT NULL DEFAULT 200 CHECK (price_inr >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_services_branch ON services(branch_id);

CREATE TABLE IF NOT EXISTS business_hours (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time VARCHAR(5) NOT NULL DEFAULT '09:30',
  close_time VARCHAR(5) NOT NULL DEFAULT '21:00',
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT uq_branch_day UNIQUE (branch_id, day_of_week)
);

CREATE TABLE IF NOT EXISTS appointments (
  id SERIAL PRIMARY KEY,
  ticket_code VARCHAR(24) NOT NULL UNIQUE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  preferred_barber_id INTEGER REFERENCES barbers(id) ON DELETE SET NULL,
  assigned_barber_id INTEGER REFERENCES barbers(id) ON DELETE SET NULL,
  customer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(32) NOT NULL,
  customer_email VARCHAR(180),
  scheduled_date VARCHAR(10) NOT NULL,
  scheduled_time VARCHAR(5) NOT NULL,
  duration_minutes INTEGER NOT NULL,
  price_inr INTEGER NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Pending Approval'
    CHECK (status IN ('Pending Approval', 'Waiting', 'Confirmed', 'Arrived', 'In Service', 'Completed', 'Cancelled', 'Declined', 'No-show')),
  grace_expires_at TIMESTAMPTZ,
  checked_in_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason VARCHAR(240) NOT NULL DEFAULT '',
  notes VARCHAR(300) NOT NULL DEFAULT '',
  deposit_amount_inr INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_branch_date_status
  ON appointments(branch_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_appointments_phone ON appointments(customer_phone);

CREATE TABLE IF NOT EXISTS queue_entries (
  id SERIAL PRIMARY KEY,
  ticket_code VARCHAR(24) NOT NULL UNIQUE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  preferred_barber_id INTEGER REFERENCES barbers(id) ON DELETE SET NULL,
  assigned_barber_id INTEGER REFERENCES barbers(id) ON DELETE SET NULL,
  customer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(32) NOT NULL,
  entry_type VARCHAR(24) NOT NULL DEFAULT 'walk_in' CHECK (entry_type IN ('walk_in', 'appointment')),
  status VARCHAR(32) NOT NULL DEFAULT 'Pending Approval'
    CHECK (status IN ('Pending Approval', 'Waiting', 'Confirmed', 'Arrived', 'In Service', 'Completed', 'Cancelled', 'Declined', 'No-show')),
  position_order INTEGER NOT NULL DEFAULT 1,
  estimated_duration_minutes INTEGER NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  arrived_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_queue_branch_status_order
  ON queue_entries(branch_id, status, position_order);

CREATE TABLE IF NOT EXISTS booking_history (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  ticket_code VARCHAR(24) NOT NULL,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  queue_entry_id INTEGER REFERENCES queue_entries(id) ON DELETE SET NULL,
  event_type VARCHAR(48) NOT NULL,
  previous_status VARCHAR(32) NOT NULL DEFAULT '',
  new_status VARCHAR(32) NOT NULL DEFAULT '',
  actor_role VARCHAR(32) NOT NULL DEFAULT 'system',
  actor_name VARCHAR(120) NOT NULL DEFAULT 'System',
  details VARCHAR(400) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_history_branch ON booking_history(branch_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  ticket_code VARCHAR(24),
  recipient_masked VARCHAR(64) NOT NULL DEFAULT '',
  channel VARCHAR(32) NOT NULL DEFAULT 'in_app_demo',
  message VARCHAR(400) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'simulated',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_branch ON notifications(branch_id, created_at DESC);
