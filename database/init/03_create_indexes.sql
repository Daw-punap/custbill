-- =====================================================
-- CREATE INDEXES FOR PERFORMANCE
-- =====================================================

-- Customers table indexes
CREATE INDEX idx_customers_isp ON customers(isp_id);
CREATE INDEX idx_customers_status ON customers(payment_status);
CREATE INDEX idx_customers_due ON customers(due_date);
CREATE INDEX idx_customers_name ON customers(customer_name);
CREATE INDEX idx_customers_email ON customers(email) WHERE email IS NOT NULL;
CREATE INDEX idx_customers_mac ON customers(mac_address);
CREATE INDEX idx_customers_ip ON customers(ip_address);
CREATE INDEX idx_customers_created ON customers(created_at DESC);
CREATE INDEX idx_customers_deleted ON customers(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX idx_customers_isp_status ON customers(isp_id, payment_status);
CREATE INDEX idx_customers_isp_due ON customers(isp_id, due_date);

-- Billing history indexes
CREATE INDEX idx_billing_isp ON billing_history(isp_id);
CREATE INDEX idx_billing_customer ON billing_history(customer_id);
CREATE INDEX idx_billing_month ON billing_history(month_year);
CREATE INDEX idx_billing_status ON billing_history(payment_status);
CREATE INDEX idx_billing_invoice ON billing_history(invoice_number);
CREATE INDEX idx_billing_created ON billing_history(created_at DESC);
CREATE INDEX idx_billing_isp_customer ON billing_history(isp_id, customer_id);
CREATE INDEX idx_billing_customer_month ON billing_history(customer_id, month_year DESC);

-- Audit logs indexes
CREATE INDEX idx_audit_isp ON audit_logs(isp_id);
CREATE INDEX idx_audit_action ON audit_logs(action);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX idx_audit_isp_action ON audit_logs(isp_id, action, created_at DESC);

-- Scheduled tasks indexes
CREATE INDEX idx_tasks_isp ON scheduled_tasks(isp_id);
CREATE INDEX idx_tasks_status ON scheduled_tasks(status);
CREATE INDEX idx_tasks_date ON scheduled_tasks(scheduled_date);
CREATE INDEX idx_tasks_type ON scheduled_tasks(task_type);
CREATE INDEX idx_tasks_isp_status ON scheduled_tasks(isp_id, status);
CREATE INDEX idx_tasks_date_status ON scheduled_tasks(scheduled_date, status);

-- Notifications indexes
CREATE INDEX idx_notifications_isp ON notifications(isp_id);
CREATE INDEX idx_notifications_customer ON notifications(customer_id);
CREATE INDEX idx_notifications_status ON notifications(status);
CREATE INDEX idx_notifications_created ON notifications(created_at DESC);
CREATE INDEX idx_notifications_isp_status ON notifications(isp_id, status);

-- Router logs indexes
CREATE INDEX idx_router_logs_isp ON router_logs(isp_id);
CREATE INDEX idx_router_logs_created ON router_logs(created_at DESC);
CREATE INDEX idx_router_logs_isp_status ON router_logs(isp_id, status);

-- API keys indexes
CREATE INDEX idx_api_keys_isp ON api_keys(isp_id);
CREATE INDEX idx_api_keys_key ON api_keys(api_key);
CREATE INDEX idx_api_keys_active ON api_keys(is_active) WHERE is_active = TRUE;
CREATE INDEX idx_api_keys_isp_active ON api_keys(isp_id, is_active);

-- Full-text search indexes
CREATE INDEX idx_customers_search ON customers USING GIN (
    to_tsvector('english', 
        coalesce(customer_name, '') || ' ' || 
        coalesce(email, '') || ' ' || 
        coalesce(phone, '') || ' ' || 
        coalesce(address, '')
    )
);

-- Partial indexes for specific conditions
CREATE INDEX idx_customers_unpaid ON customers(isp_id, payment_status) 
WHERE payment_status = 'no' AND deleted_at IS NULL;

CREATE INDEX idx_customers_pending ON customers(isp_id, payment_status) 
WHERE payment_status = 'pending' AND deleted_at IS NULL;

CREATE INDEX idx_customers_active ON customers(isp_id, status) 
WHERE status = 'active' AND deleted_at IS NULL;

CREATE INDEX idx_billing_overdue ON billing_history(isp_id, payment_status, payment_date)
WHERE payment_status = 'overdue' AND payment_date IS NULL;

CREATE INDEX idx_billing_unpaid ON billing_history(isp_id, payment_status)
WHERE payment_status IN ('pending', 'overdue');

-- =====================================================
-- FUNCTIONS AND VIEWS
-- =====================================================

-- Function to get customer count
CREATE OR REPLACE FUNCTION get_customer_count(isp_id_param INTEGER)
RETURNS INTEGER AS $$
BEGIN
    RETURN (
        SELECT COUNT(*) 
        FROM customers 
        WHERE isp_id = isp_id_param 
        AND deleted_at IS NULL
    );
END;
$$ LANGUAGE plpgsql;

-- Function to get revenue
CREATE OR REPLACE FUNCTION get_revenue(isp_id_param INTEGER, month_param DATE)
RETURNS DECIMAL AS $$
BEGIN
    RETURN (
        SELECT COALESCE(SUM(amount), 0)
        FROM billing_history
        WHERE isp_id = isp_id_param
        AND month_year = month_param
        AND payment_status = 'paid'
    );
END;
$$ LANGUAGE plpgsql;

-- Function to get unpaid customers
CREATE OR REPLACE FUNCTION get_unpaid_customers(isp_id_param INTEGER)
RETURNS TABLE(
    customer_id INTEGER,
    customer_name VARCHAR,
    amount DECIMAL,
    days_overdue INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        c.id,
        c.customer_name,
        c.price,
        EXTRACT(DAY FROM (CURRENT_DATE - c.due_date))::INTEGER
    FROM customers c
    WHERE c.isp_id = isp_id_param
    AND c.payment_status = 'no'
    AND c.deleted_at IS NULL
    AND c.due_date < CURRENT_DATE;
END;
$$ LANGUAGE plpgsql;

-- Trigger for updating timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply timestamp triggers to tables
CREATE TRIGGER update_isps_updated_at BEFORE UPDATE ON isps
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_customers_updated_at BEFORE UPDATE ON customers
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_billing_updated_at BEFORE UPDATE ON billing_history
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON scheduled_tasks
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_api_keys_updated_at BEFORE UPDATE ON api_keys
FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- View for monthly billing summary
CREATE OR REPLACE VIEW monthly_billing_summary AS
SELECT 
    isp_id,
    DATE_TRUNC('month', month_year) AS month,
    COUNT(DISTINCT customer_id) AS total_customers,
    COUNT(DISTINCT CASE WHEN payment_status = 'paid' THEN customer_id END) AS paid_customers,
    COUNT(DISTINCT CASE WHEN payment_status = 'no' THEN customer_id END) AS unpaid_customers,
    COUNT(DISTINCT CASE WHEN payment_status = 'pending' THEN customer_id END) AS pending_customers,
    COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN amount END), 0) AS total_revenue,
    COALESCE(SUM(CASE WHEN payment_status IN ('pending', 'overdue') THEN amount END), 0) AS total_due
FROM billing_history
GROUP BY isp_id, DATE_TRUNC('month', month_year);

-- View for customer payment status
CREATE OR REPLACE VIEW customer_payment_status AS
SELECT 
    c.id AS customer_id,
    c.customer_name,
    c.isp_id,
    c.payment_status AS current_status,
    MAX(bh.month_year) AS last_billing_month,
    COALESCE(MAX(CASE WHEN bh.payment_status = 'paid' THEN bh.payment_date END), NULL) AS last_payment_date,
    COALESCE(SUM(CASE WHEN bh.payment_status = 'paid' THEN bh.amount END), 0) AS total_paid,
    COALESCE(SUM(CASE WHEN bh.payment_status IN ('pending', 'overdue') THEN bh.amount END), 0) AS total_due,
    COUNT(CASE WHEN bh.payment_status IN ('pending', 'overdue') THEN 1 END) AS overdue_months
FROM customers c
LEFT JOIN billing_history bh ON c.id = bh.customer_id
WHERE c.deleted_at IS NULL
GROUP BY c.id, c.customer_name, c.isp_id, c.payment_status;

-- View for ISP dashboard stats
CREATE OR REPLACE VIEW isp_dashboard_stats AS
SELECT 
    i.id AS isp_id,
    i.company_name,
    COUNT(DISTINCT c.id) AS total_customers,
    COUNT(DISTINCT CASE WHEN c.status = 'active' THEN c.id END) AS active_customers,
    COUNT(DISTINCT CASE WHEN c.payment_status = 'paid' THEN c.id END) AS paid_customers,
    COUNT(DISTINCT CASE WHEN c.payment_status = 'no' THEN c.id END) AS unpaid_customers,
    COUNT(DISTINCT CASE WHEN c.payment_status = 'pending' THEN c.id END) AS pending_customers,
    COALESCE(SUM(CASE WHEN bh.payment_status = 'paid' THEN bh.amount END), 0) AS total_revenue,
    COALESCE(SUM(CASE WHEN bh.payment_status IN ('pending', 'overdue') THEN bh.amount END), 0) AS total_due,
    MAX(bh.payment_date) AS last_payment_date
FROM isps i
LEFT JOIN customers c ON i.id = c.isp_id AND c.deleted_at IS NULL
LEFT JOIN billing_history bh ON c.id = bh.customer_id
WHERE i.deleted_at IS NULL
GROUP BY i.id, i.company_name;
