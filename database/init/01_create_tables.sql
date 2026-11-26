-- =====================================================
-- MULTI-ISP BILLING SYSTEM DATABASE SCHEMA
-- PostgreSQL 15+
-- =====================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =====================================================
-- ISPS TABLE (Multi-tenant)
-- =====================================================
CREATE TABLE isps (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT uuid_generate_v4() UNIQUE NOT NULL,
    company_name VARCHAR(200) NOT NULL,
    username VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    
    -- Router Configuration
    router_host VARCHAR(100) NOT NULL,
    router_username VARCHAR(100) NOT NULL,
    router_password TEXT NOT NULL, -- Encrypted
    router_port INTEGER DEFAULT 22,
    router_api_port INTEGER DEFAULT 8728,
    router_ssl BOOLEAN DEFAULT FALSE,
    
    -- Billing Settings
    billing_currency VARCHAR(10) DEFAULT 'USD',
    billing_cycle VARCHAR(20) DEFAULT 'monthly',
    grace_period_days INTEGER DEFAULT 3,
    auto_disable BOOLEAN DEFAULT TRUE,
    
    -- Limits & Plans
    max_customers INTEGER DEFAULT 100,
    subscription_plan VARCHAR(50) DEFAULT 'basic',
    features JSONB DEFAULT '{}',
    
    -- API Keys
    api_key VARCHAR(100) UNIQUE,
    api_secret VARCHAR(255),
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    is_verified BOOLEAN DEFAULT FALSE,
    verification_token VARCHAR(255),
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP,
    deleted_at TIMESTAMP
);

-- =====================================================
-- CUSTOMERS TABLE
-- =====================================================
CREATE TABLE customers (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT uuid_generate_v4() UNIQUE NOT NULL,
    isp_id INTEGER NOT NULL REFERENCES isps(id) ON DELETE CASCADE,
    
    -- Basic Info
    customer_name VARCHAR(200) NOT NULL,
    customer_id VARCHAR(100) NOT NULL, -- MAC or unique ID
    email VARCHAR(255),
    phone VARCHAR(50),
    address TEXT,
    
    -- Network Info
    ip_address VARCHAR(50),
    mac_address VARCHAR(50),
    vlan_id INTEGER,
    bandwidth_up INTEGER, -- in Mbps
    bandwidth_down INTEGER,
    
    -- Billing Info
    payment_status VARCHAR(20) DEFAULT 'pending', -- paid, no, pending
    package VARCHAR(100),
    price DECIMAL(10,2),
    due_date DATE,
    billing_cycle VARCHAR(20),
    auto_pay BOOLEAN DEFAULT FALSE,
    
    -- Service Info
    service_start_date DATE,
    service_end_date DATE,
    status VARCHAR(20) DEFAULT 'active', -- active, suspended, terminated
    
    -- Actions
    last_action_taken TEXT,
    action_taken_at TIMESTAMP,
    last_updated TIMESTAMP,
    
    -- Additional Data
    contact_info JSONB,
    notes TEXT,
    metadata JSONB,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP,
    
    -- Constraints
    UNIQUE(isp_id, customer_id),
    UNIQUE(isp_id, email) WHERE email IS NOT NULL
);

-- =====================================================
-- BILLING HISTORY TABLE
-- =====================================================
CREATE TABLE billing_history (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT uuid_generate_v4() UNIQUE NOT NULL,
    isp_id INTEGER NOT NULL REFERENCES isps(id) ON DELETE CASCADE,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    
    -- Billing Details
    invoice_number VARCHAR(50) UNIQUE,
    month_year DATE NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    tax DECIMAL(10,2) DEFAULT 0,
    discount DECIMAL(10,2) DEFAULT 0,
    total DECIMAL(10,2),
    
    -- Payment Details
    payment_status VARCHAR(20) DEFAULT 'pending', -- pending, paid, overdue, failed
    payment_date DATE,
    payment_method VARCHAR(50),
    transaction_id VARCHAR(100),
    gateway_response JSONB,
    
    -- Notes
    notes TEXT,
    metadata JSONB,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- AUDIT LOGS TABLE
-- =====================================================
CREATE TABLE audit_logs (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT uuid_generate_v4() UNIQUE NOT NULL,
    isp_id INTEGER REFERENCES isps(id) ON DELETE CASCADE,
    user_id INTEGER,
    
    -- Action Details
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id VARCHAR(100),
    details JSONB,
    changes JSONB,
    
    -- Request Info
    ip_address VARCHAR(50),
    user_agent TEXT,
    request_method VARCHAR(10),
    request_path VARCHAR(255),
    
    -- Status
    status VARCHAR(20) DEFAULT 'success', -- success, failed, error
    error_message TEXT,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- SCHEDULED TASKS TABLE
-- =====================================================
CREATE TABLE scheduled_tasks (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT uuid_generate_v4() UNIQUE NOT NULL,
    isp_id INTEGER REFERENCES isps(id) ON DELETE CASCADE,
    
    -- Task Details
    task_type VARCHAR(50) NOT NULL, -- monthly_update, payment_check, etc.
    task_name VARCHAR(100),
    scheduled_date DATE NOT NULL,
    scheduled_time TIME,
    
    -- Execution
    executed_at TIMESTAMP,
    status VARCHAR(20) DEFAULT 'pending', -- pending, running, completed, failed
    result JSONB,
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    
    -- Metadata
    metadata JSONB,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- NOTIFICATIONS TABLE
-- =====================================================
CREATE TABLE notifications (
    id SERIAL PRIMARY KEY,
    uuid UUID DEFAULT uuid_generate_v4() UNIQUE NOT NULL,
    isp_id INTEGER REFERENCES isps(id) ON DELETE CASCADE,
    customer_id INTEGER REFERENCES customers(id) ON DELETE CASCADE,
    
    -- Notification Details
    type VARCHAR(50) NOT NULL, -- email, sms, push
    priority VARCHAR(20) DEFAULT 'normal',
    subject VARCHAR(255),
    body TEXT,
    html_body TEXT,
    
    -- Status
    status VARCHAR(20) DEFAULT 'pending', -- pending, sent, failed, read
    sent_at TIMESTAMP,
    read_at TIMESTAMP,
    error_message TEXT,
    
    -- Metadata
    metadata JSONB,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- SYSTEM CONFIGURATION TABLE
-- =====================================================
CREATE TABLE system_config (
    id SERIAL PRIMARY KEY,
    key VARCHAR(100) UNIQUE NOT NULL,
    value TEXT,
    description TEXT,
    category VARCHAR(50),
    is_encrypted BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- ROUTER LOGS TABLE (for debugging)
-- =====================================================
CREATE TABLE router_logs (
    id SERIAL PRIMARY KEY,
    isp_id INTEGER REFERENCES isps(id) ON DELETE CASCADE,
    
    -- Router Operation
    operation VARCHAR(50),
    command TEXT,
    response TEXT,
    status VARCHAR(20),
    error_message TEXT,
    duration_ms INTEGER,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- API KEYS TABLE (for external access)
-- =====================================================
CREATE TABLE api_keys (
    id SERIAL PRIMARY KEY,
    isp_id INTEGER REFERENCES isps(id) ON DELETE CASCADE,
    name VARCHAR(100),
    api_key VARCHAR(100) UNIQUE NOT NULL,
    api_secret VARCHAR(255),
    permissions JSONB,
    expires_at TIMESTAMP,
    last_used_at TIMESTAMP,
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
