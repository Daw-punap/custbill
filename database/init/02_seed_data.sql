-- =====================================================
-- SEED DATA FOR BILLING SYSTEM
-- =====================================================

-- Insert default system configurations
INSERT INTO system_config (key, value, description, category) VALUES
('system.name', 'ISP Billing System', 'System name', 'general'),
('system.version', '1.0.0', 'System version', 'general'),
('system.timezone', 'UTC', 'System timezone', 'general'),
('billing.default_currency', 'USD', 'Default currency', 'billing'),
('billing.default_cycle', 'monthly', 'Default billing cycle', 'billing'),
('billing.grace_period', '3', 'Grace period in days', 'billing'),
('router.default_port', '22', 'Default SSH port', 'router'),
('router.default_api_port', '8728', 'Default API port', 'router'),
('notification.email_enabled', 'true', 'Enable email notifications', 'notification'),
('notification.sms_enabled', 'false', 'Enable SMS notifications', 'notification'),
('security.jwt_expiry', '86400', 'JWT token expiry in seconds', 'security'),
('security.password_min_length', '8', 'Minimum password length', 'security'),
('logging.level', 'INFO', 'Logging level', 'logging'),
('logging.retention_days', '30', 'Log retention in days', 'logging'),
('backup.enabled', 'true', 'Enable automatic backup', 'backup'),
('backup.schedule', '0 2 * * *', 'Backup schedule (cron)', 'backup'),
('auto_disable.default', 'true', 'Default auto-disable setting', 'billing')
ON CONFLICT (key) DO NOTHING;

-- Create default admin user (password: Admin123!)
INSERT INTO isps (
    company_name,
    username,
    password_hash,
    email,
    router_host,
    router_username,
    router_password,
    max_customers,
    subscription_plan,
    is_active,
    is_verified,
    api_key,
    features
) VALUES (
    'System Administrator',
    'admin',
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBP0rE5jDbW5hu',
    'admin@yourdomain.com',
    'localhost',
    'admin',
    'encrypted_password_here',
    1000,
    'enterprise',
    TRUE,
    TRUE,
    'system_admin_api_key_12345',
    '{"can_manage_all": true, "can_view_all_isps": true, "can_system_config": true}'
) ON CONFLICT (username) DO NOTHING;

-- Insert sample ISPs
INSERT INTO isps (
    company_name,
    username,
    password_hash,
    email,
    phone,
    router_host,
    router_username,
    router_password,
    max_customers,
    subscription_plan,
    is_active,
    is_verified,
    api_key,
    features
) VALUES 
(
    'ISP One Solutions',
    'ispone',
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBP0rE5jDbW5hu',
    'info@ispone.com',
    '+1234567890',
    '119.2.113.94',
    'admin',
    'encrypted_password',
    100,
    'premium',
    TRUE,
    TRUE,
    'ispone_api_key_67890',
    '{"can_export": true, "can_import": true, "can_manage_router": true}'
),
(
    'ISP Two Networks',
    'isptwo',
    '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBP0rE5jDbW5hu',
    'info@isptwo.com',
    '+1234567891',
    '203.0.113.45',
    'admin',
    'encrypted_password',
    50,
    'basic',
    TRUE,
    TRUE,
    'isptwo_api_key_67891',
    '{"can_export": false, "can_import": false, "can_manage_router": true}'
)
ON CONFLICT (username) DO NOTHING;

-- Insert sample customers for ISP One (id: 2)
INSERT INTO customers (
    isp_id,
    customer_name,
    customer_id,
    email,
    phone,
    ip_address,
    mac_address,
    payment_status,
    package,
    price,
    due_date,
    service_start_date,
    status,
    contact_info,
    bandwidth_up,
    bandwidth_down
) VALUES 
(
    2,
    'John Smith',
    '00:11:22:33:44:55',
    'john.smith@email.com',
    '+1234567890',
    '192.168.1.10',
    '00:11:22:33:44:55',
    'paid',
    'Premium 50Mbps',
    50.00,
    CURRENT_DATE + INTERVAL '30 days',
    CURRENT_DATE - INTERVAL '60 days',
    'active',
    '{"address": "123 Main St", "city": "New York", "zip": "10001"}',
    50,
    50
),
(
    2,
    'Jane Doe',
    'AA:BB:CC:DD:EE:FF',
    'jane.doe@email.com',
    '+1234567891',
    '192.168.1.20',
    'AA:BB:CC:DD:EE:FF',
    'no',
    'Basic 10Mbps',
    25.00,
    CURRENT_DATE - INTERVAL '5 days',
    CURRENT_DATE - INTERVAL '30 days',
    'active',
    '{"address": "456 Oak Ave", "city": "Los Angeles", "zip": "90001"}',
    10,
    10
),
(
    2,
    'Bob Wilson',
    '11:22:33:44:55:66',
    'bob.wilson@email.com',
    '+1234567892',
    '192.168.1.30',
    '11:22:33:44:55:66',
    'pending',
    'Standard 25Mbps',
    35.00,
    CURRENT_DATE + INTERVAL '15 days',
    CURRENT_DATE - INTERVAL '10 days',
    'active',
    '{"address": "789 Pine Rd", "city": "Chicago", "zip": "60601"}',
    25,
    25
);

-- Insert sample billing history
INSERT INTO billing_history (
    isp_id,
    customer_id,
    invoice_number,
    month_year,
    amount,
    payment_status,
    payment_date,
    payment_method,
    transaction_id
) VALUES 
(
    2,
    1,
    'INV-2024-01-001',
    '2024-01-01',
    50.00,
    'paid',
    '2024-01-15',
    'credit_card',
    'txn_123456789'
),
(
    2,
    2,
    'INV-2024-01-002',
    '2024-01-01',
    25.00,
    'overdue',
    NULL,
    NULL,
    NULL
),
(
    2,
    3,
    'INV-2024-01-003',
    '2024-01-01',
    35.00,
    'pending',
    NULL,
    NULL,
    NULL
);

-- Insert sample scheduled tasks
INSERT INTO scheduled_tasks (
    isp_id,
    task_type,
    task_name,
    scheduled_date,
    scheduled_time,
    status
) VALUES 
(
    2,
    'monthly_update',
    'Monthly Customer Update',
    CURRENT_DATE + INTERVAL '15 days',
    '02:00:00',
    'pending'
),
(
    2,
    'payment_check',
    'Monthly Payment Check',
    CURRENT_DATE + INTERVAL '5 days',
    '02:00:00',
    'pending'
),
(
    2,
    'customer_cleanup',
    'Inactive Customer Cleanup',
    CURRENT_DATE + INTERVAL '1 day',
    '03:00:00',
    'pending'
);

-- Insert sample audit logs
INSERT INTO audit_logs (
    isp_id,
    action,
    resource_type,
    resource_id,
    details,
    ip_address,
    user_agent,
    status
) VALUES 
(
    2,
    'login',
    'user',
    '2',
    '{"username": "ispone", "login_method": "password"}',
    '192.168.1.100',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'success'
),
(
    2,
    'customer_add',
    'customer',
    '4',
    '{"customer_name": "Test Customer", "customer_id": "AA:BB:CC:DD:EE:FF"}',
    '192.168.1.100',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'success'
),
(
    2,
    'customer_update',
    'customer',
    '2',
    '{"changed_fields": ["payment_status"], "old_value": "pending", "new_value": "paid"}',
    '192.168.1.100',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'success'
);

-- Insert sample API keys
INSERT INTO api_keys (
    isp_id,
    name,
    api_key,
    api_secret,
    permissions,
    is_active
) VALUES 
(
    2,
    'Production API Key',
    'prod_api_key_12345',
    'prod_secret_67890',
    '{"read": true, "write": true, "delete": false}',
    TRUE
),
(
    2,
    'Testing API Key',
    'test_api_key_54321',
    'test_secret_09876',
    '{"read": true, "write": false, "delete": false}',
    TRUE
);
