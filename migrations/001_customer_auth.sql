-- Migration 001: Customer authentication & booking ownership links
-- Safe, additive-only migration for existing PostgreSQL / Supabase databases.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone VARCHAR(32) UNIQUE;

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS customer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_customer_user ON appointments(customer_user_id);

ALTER TABLE queue_entries
  ADD COLUMN IF NOT EXISTS customer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_queue_entries_customer_user ON queue_entries(customer_user_id);
