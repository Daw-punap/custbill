-- =============================================
-- ISP Billing System - PostgreSQL Database Setup
-- Complete Database Schema
-- =============================================

-- Drop existing tables if they exist (clean setup)
DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS customers CASCADE;
DROP TABLE IF EXISTS isps CASCADE;

-- =============================================
-- 1. ISPs Table (ISP Companies)
-- =============================================
CREATE TABLE isps (
    id SERIAL PRIMARY KEY,
    uuid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    company_name VARCHAR(200) NOT NULL,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    
    -- Router Configuration
    router_host VARCHAR(100) NOT NULL,
    router_username VARCHAR(100) NOT NULL,
    router_password TEXT NOT NULL,
    router_port INTEGER DEFAULT 22,
    
    -- Billing Settings
    billing_currency VARCHAR(10) DEFAULT 'USD',
    billing_cycle VARCHAR(20) DEFAULT 'monthly',
    grace_period_days INTEGER DEFAULT 3,
    auto_disable BOOLEAN DEFAULT TRUE,
    
    -- Subscription
    max_customers INTEGER DEFAULT 100,
    subscription_plan VARCHAR(50) DEFAULT 'basic',
    features JSONB DEFAULT '{}'::jsonb,
    
    -- API Key
    api_key VARCHAR(100) UNIQUE,
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    is_verified BOOLEAN DEFAULT FALSE,
    
    -- Timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP WITH TIME ZONE,
    deleted_at TIMESTAMP WITH TIME ZONE
);

-- Indexes for isps
CREATE INDEX idx_isps_username ON isps(username);
CREATE INDEX idx_isps_email ON isps(email);
CREATE INDEX idx_isps_api_key ON isps(api_key);
CREATE INDEX idx_isps_is_active ON isps(is_active);

-- =============================================
-- 2. Customers Table (End Users/Customers)
-- =============================================
CREATE TABLE customers (
    id SERIAL PRIMARY KEY,
    uuid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    isp_id INTEGER NOT NULL REFERENCES isps(id) ON DELETE CASCADE ON UPDATE CASCADE,
    
    -- Customer Information (from Router)
    customer_name VARCHAR(200) NOT NULL,
    customer_id VARCHAR(100) NOT NULL,
    mac_address VARCHAR(50),
    ip_address VARCHAR(50),
    package VARCHAR(100),
    
    -- Billing Information
    payment_status VARCHAR(20) DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'no')),
    due_date DATE,
    status VARCHAR(20) DEFAULT 'active',
    
    -- Notes
    notes TEXT,
    last_updated TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP WITH TIME ZONE,
    
    CONSTRAINT uq_customer_isp_id UNIQUE (isp_id, customer_id)
);

-- Indexes for customers
CREATE INDEX idx_customers_isp_id ON customers(isp_id);
CREATE INDEX idx_customers_customer_id ON customers(customer_id);
CREATE INDEX idx_customers_payment_status ON customers(payment_status);
CREATE INDEX idx_customers_status ON customers(status);
CREATE INDEX idx_customers_due_date ON customers(due_date);
CREATE INDEX idx_customers_deleted_at ON customers(deleted_at) WHERE deleted_at IS NOT NULL;

-- =============================================
-- 3. Audit Logs Table
-- =============================================
CREATE TABLE audit_logs (
    id SERIAL PRIMARY KEY,
    uuid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    isp_id INTEGER REFERENCES isps(id) ON DELETE SET NULL ON UPDATE CASCADE,
    
    action VARCHAR(100) NOT NULL,
    resource_type VARCHAR(50),
    resource_id VARCHAR(100),
    details JSONB DEFAULT '{}'::jsonb,
    
    ip_address VARCHAR(50),
    status VARCHAR(20) DEFAULT 'success' CHECK (status IN ('success', 'error', 'pending')),
    error_message TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for audit_logs
CREATE INDEX idx_audit_logs_isp_id ON audit_logs(isp_id);
CREATE INDEX idx_audit_logs_action ON audit_logs(action);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_status ON audit_logs(status);

-- =============================================
-- 4. Views
-- =============================================

-- View: Customer Summary with ISP details
CREATE OR REPLACE VIEW v_customer_summary AS
SELECT 
    c.id,
    c.customer_name,
    c.customer_id,
    c.ip_address,
    c.mac_address,
    c.package,
    c.payment_status,
    c.due_date,
    c.status,
    c.last_updated,
    c.created_at,
    i.company_name,
    i.username as isp_username,
    i.router_host,
    i.router_username as isp_router_username
FROM customers c
JOIN isps i ON c.isp_id = i.id
WHERE c.deleted_at IS NULL;

-- View: Monthly Billing Report
CREATE OR REPLACE VIEW v_billing_report AS
SELECT 
    i.id as isp_id,
    i.company_name,
    COUNT(c.id) as total_customers,
    SUM(CASE WHEN c.payment_status = 'paid' THEN 1 ELSE 0 END) as paid_count,
    SUM(CASE WHEN c.payment_status = 'no' THEN 1 ELSE 0 END) as unpaid_count,
    SUM(CASE WHEN c.payment_status = 'pending' THEN 1 ELSE 0 END) as pending_count,
    COUNT(c.id) FILTER (WHERE c.due_date <= CURRENT_DATE) as overdue_count,
    COUNT(c.id) FILTER (WHERE c.status = 'active') as active_count,
    COUNT(c.id) FILTER (WHERE c.status = 'inactive') as inactive_count
FROM isps i
LEFT JOIN customers c ON i.id = c.isp_id AND c.deleted_at IS NULL
GROUP BY i.id, i.company_name;

-- View: Router Sync Status
CREATE OR REPLACE VIEW v_router_sync_status AS
SELECT 
    i.id as isp_id,
    i.company_name,
    i.router_host,
    i.router_username,
    COUNT(c.id) as total_synced_customers,
    MAX(c.last_updated) as last_sync_time,
    COUNT(c.id) FILTER (WHERE c.status = 'active') as active_synced,
    COUNT(c.id) FILTER (WHERE c.status = 'inactive') as inactive_synced
FROM isps i
LEFT JOIN customers c ON i.id = c.isp_id AND c.deleted_at IS NULL
GROUP BY i.id, i.company_name, i.router_host, i.router_username;

-- =============================================
-- 5. Functions & Triggers
-- =============================================

-- Function: Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Auto-update isps updated_at
CREATE TRIGGER trigger_isps_updated_at
    BEFORE UPDATE ON isps
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- Function: Auto-set last_updated on customer updates
CREATE OR REPLACE FUNCTION update_customer_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.last_updated = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Auto-update customers last_updated
CREATE TRIGGER trigger_customers_last_updated
    BEFORE UPDATE ON customers
    FOR EACH ROW
    EXECUTE FUNCTION update_customer_timestamp();

-- Function: Validate payment status on customer update
CREATE OR REPLACE FUNCTION validate_customer_payment_status()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.payment_status = 'paid' AND NEW.due_date IS NOT NULL THEN
        -- If paid, extend due date to next month's 5th
        NEW.due_date = date_trunc('month', CURRENT_DATE) + interval '1 month' + interval '4 days';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger: Auto-validate payment status
CREATE TRIGGER trigger_customer_payment_validation
    BEFORE UPDATE ON customers
    FOR EACH ROW
    EXECUTE FUNCTION validate_customer_payment_status();

-- =============================================
-- 6. Stored Procedures
-- =============================================

-- Procedure: Monthly Billing Cycle - Process payments
CREATE OR REPLACE PROCEDURE process_monthly_billing(isp_id INTEGER DEFAULT NULL)
LANGUAGE plpgsql
AS $$
DECLARE
    target_isp_id INTEGER;
BEGIN
    -- If no ISP specified, process all ISPs
    IF isp_id IS NULL THEN
        FOR target_isp_id IN SELECT id FROM isps WHERE is_active = TRUE LOOP
            CALL process_monthly_billing(target_isp_id);
        END LOOP;
        RETURN;
    END IF;
    
    -- Update pending customers to no if due date passed
    UPDATE customers 
    SET payment_status = 'no',
        status = 'inactive'
    WHERE isp_id = target_isp_id
      AND payment_status = 'pending'
      AND due_date < CURRENT_DATE
      AND deleted_at IS NULL;
    
    -- Reset paid customers to pending for next cycle
    UPDATE customers 
    SET payment_status = 'pending',
        due_date = date_trunc('month', CURRENT_DATE) + interval '1 month' + interval '4 days'
    WHERE isp_id = target_isp_id
      AND payment_status = 'paid'
      AND deleted_at IS NULL;
    
    -- Log the action
    INSERT INTO audit_logs (isp_id, action, resource_type, details, status)
    VALUES (
        target_isp_id,
        'MONTHLY_BILLING_CYCLE',
        'system',
        jsonb_build_object(
            'processed_date', CURRENT_DATE,
            'next_due_date', date_trunc('month', CURRENT_DATE) + interval '1 month' + interval '4 days'
        ),
        'success'
    );
END;
$$;

-- Procedure: Soft delete customers
CREATE OR REPLACE PROCEDURE soft_delete_customer(customer_id INTEGER)
LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE customers 
    SET deleted_at = CURRENT_TIMESTAMP,
        status = 'inactive'
    WHERE id = customer_id;
    
    INSERT INTO audit_logs (isp_id, action, resource_type, resource_id, details)
    SELECT 
        isp_id,
        'CUSTOMER_DELETED',
        'customer',
        customer_id::text,
        jsonb_build_object('customer_name', customer_name, 'customer_id', customer_id)
    FROM customers 
    WHERE id = customer_id;
END;
$$;

-- =============================================
-- 7. Initial Data Insertion
-- =============================================

-- Create default admin ISP
INSERT INTO isps (
    company_name,
    username,
    password_hash,
    email,
    phone,
    router_host,
    router_username,
    router_password,
    router_port,
    max_customers,
    subscription_plan,
    api_key,
    is_active,
    is_verified
) VALUES (
    'System Administrator',
    'admin',
    '$2b$12$YourHashHere',  -- This will be updated by the application
    'admin@yourdomain.com',
    '+1234567890',
    '119.2.113.94',
    'admin',
    'SKD',  -- This will be encrypted by the application
    22,
    1000,
    'enterprise',
    'admin_api_key_12345',
    TRUE,
    TRUE
) ON CONFLICT (username) DO NOTHING;

-- =============================================
-- 8. Sample Queries for Testing
-- =============================================

-- Check all tables
SELECT tablename FROM pg_tables WHERE schemaname = 'public';

-- Check ISP data
SELECT id, company_name, username, router_host, router_port, is_active FROM isps;

-- Check customer data
SELECT id, customer_name, customer_id, ip_address, payment_status, status FROM customers;

-- Check billing report
SELECT * FROM v_billing_report;

-- Check router sync status
SELECT * FROM v_router_sync_status;

-- Check audit logs
SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 10;

-- =============================================
-- 9. Cleanup Queries (if needed)
-- =============================================

-- TRUNCATE ALL DATA (WARNING: Deletes all data)
-- TRUNCATE audit_logs, customers, isps RESTART IDENTITY CASCADE;