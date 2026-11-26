-- ============================================================
-- Prod sync migration — Dev → Prod
-- Only adds: users, complaints.
-- Idempotent — safe to run multiple times.
-- ============================================================

-- 1. Users table (multi-user per ISP)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    uuid VARCHAR(36) NOT NULL UNIQUE,
    isp_id INTEGER NOT NULL REFERENCES isps(id) ON DELETE CASCADE,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(255),
    full_name VARCHAR(200),
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'staff',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_isp_username
    ON users(isp_id, username) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_users_isp_id ON users(isp_id);

-- 2. Complaints table
CREATE TABLE IF NOT EXISTS complaints (
    id SERIAL PRIMARY KEY,
    uuid VARCHAR(36) NOT NULL UNIQUE,
    isp_id INTEGER NOT NULL REFERENCES isps(id) ON DELETE CASCADE,
    service_type VARCHAR(20) NOT NULL,
    complaint_mode VARCHAR(50) NOT NULL DEFAULT 'Phone (WhatsApp)',
    subject VARCHAR(100) NOT NULL,
    description TEXT,
    complaint_date DATE NOT NULL,
    complaint_year INTEGER NOT NULL,
    complaint_month INTEGER NOT NULL,
    action_date DATE,
    action_notes TEXT,
    customer_id INTEGER REFERENCES customers(id),
    logged_by INTEGER REFERENCES isps(id),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_complaints_ym ON complaints(complaint_year, complaint_month);
CREATE INDEX IF NOT EXISTS idx_complaints_isp ON complaints(isp_id);

-- ============================================================
-- Verify
-- ============================================================
\echo ''
\echo '--- Tables created ---'
SELECT table_name FROM information_schema.tables
WHERE table_schema='public'
  AND table_name IN ('users', 'complaints')
ORDER BY table_name;

\echo ''
\echo '--- users indexes ---'
SELECT indexname FROM pg_indexes WHERE tablename='users' ORDER BY indexname;

\echo ''
\echo '--- complaints indexes ---'
SELECT indexname FROM pg_indexes WHERE tablename='complaints' ORDER BY indexname;

\echo ''
\echo '=== DONE ==='
