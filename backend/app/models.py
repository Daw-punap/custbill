"""Database Models"""

from datetime import datetime
from app import db
import uuid


class ISP(db.Model):
    __tablename__ = 'isps'
    
    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    company_name = db.Column(db.String(200), nullable=False)
    username = db.Column(db.String(100), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    email = db.Column(db.String(255), nullable=False)
    phone = db.Column(db.String(50))
    
    router_host = db.Column(db.String(100), nullable=False)
    router_username = db.Column(db.String(100), nullable=False)
    router_password = db.Column(db.Text, nullable=False)
    router_port = db.Column(db.Integer, default=22)
    
    billing_currency = db.Column(db.String(10), default='BTN')

    role = db.Column(db.String(20), nullable=False, default='admin')  # admin | accountant | viewer

    billing_cycle = db.Column(db.String(20), default='monthly')
    grace_period_days = db.Column(db.Integer, default=3)
    auto_disable = db.Column(db.Boolean, default=True)
    
    max_customers = db.Column(db.Integer, default=100)
    subscription_plan = db.Column(db.String(50), default='basic')
    features = db.Column(db.JSON, default={})
    
    api_key = db.Column(db.String(100), unique=True)
    
    is_active = db.Column(db.Boolean, default=True)
    is_verified = db.Column(db.Boolean, default=False)
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    last_login = db.Column(db.DateTime)
    deleted_at = db.Column(db.DateTime)
    
    customers = db.relationship('Customer', backref='isp', lazy='dynamic')
    
    def to_dict(self):
        return {
            'role': self.role,
            'id': self.id,
            'uuid': self.uuid,
            'company_name': self.company_name,
            'username': self.username,
            'email': self.email,
            'phone': self.phone,
            'router_host': self.router_host,
            'router_username': self.router_username,
            'router_port': self.router_port,
            'max_customers': self.max_customers,
            'subscription_plan': self.subscription_plan,
            'is_active': self.is_active,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }


class Customer(db.Model):
    __tablename__ = 'customers'
    
    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)
    package_id = db.Column(db.Integer, db.ForeignKey('packages.id'), nullable=True)
    
    customer_name = db.Column(db.String(200), nullable=False)
    customer_id = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(255))
    phone = db.Column(db.String(50))
    address = db.Column(db.Text)
    
    ip_address = db.Column(db.String(50))
    mac_address = db.Column(db.String(50))
    bandwidth_up = db.Column(db.Integer)
    bandwidth_down = db.Column(db.Integer)
    
    payment_status = db.Column(db.String(20), default='pending')
    package = db.Column(db.String(100))
    price = db.Column(db.Numeric(10, 2))
    due_date = db.Column(db.Date)
    billing_cycle = db.Column(db.String(20))
    
    status = db.Column(db.String(20), default='active')
    
    last_action_taken = db.Column(db.Text)
    action_taken_at = db.Column(db.DateTime)
    last_updated = db.Column(db.DateTime)
    
    contact_info = db.Column(db.JSON)
    
    
    notes = db.Column(db.Text)
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = db.Column(db.DateTime)
    
    __table_args__ = (
        db.UniqueConstraint('isp_id', 'customer_id', name='uq_customer_isp_id'),
    )
    
    def to_dict(self):
        return {
            'id': self.id,
            'uuid': self.uuid,
            'customer_name': self.customer_name,
            'customer_id': self.customer_id,
            'email': self.email,
            'phone': self.phone,
            'ip_address': self.ip_address,
            'mac_address': self.mac_address,
            'payment_status': self.payment_status,
            'package': self.package,
            'package_id': self.package_id,
            'price': float(self.price) if self.price else None,
            'due_date': self.due_date.isoformat() if self.due_date else None,
            'status': self.status,
            'last_action_taken': self.last_action_taken,
            'last_updated': self.last_updated.isoformat() if self.last_updated else None,
            'contact_info': self.contact_info,
            'notes': self.notes
        }


class AuditLog(db.Model):
    __tablename__ = 'audit_logs'
    
    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'))
    
    action = db.Column(db.String(100), nullable=False)
    resource_type = db.Column(db.String(50))
    resource_id = db.Column(db.String(100))
    details = db.Column(db.JSON)
    
    ip_address = db.Column(db.String(50))
    status = db.Column(db.String(20), default='success')
    error_message = db.Column(db.Text)
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Package(db.Model):
    __tablename__ = 'packages'

    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False,
                     default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)

    name = db.Column(db.String(200), nullable=False)
    bandwidth = db.Column(db.String(100), nullable=False)

    rate_method = db.Column(db.String(20), nullable=False)
    rate_value = db.Column(db.Numeric(10, 2), nullable=False)

    installation_fee = db.Column(db.Numeric(10, 2), nullable=False, default=2000.00)
    description = db.Column(db.Text)

    is_active = db.Column(db.Boolean, nullable=False, default=True)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = db.Column(db.DateTime)

    def to_dict(self):
        return {
            'id': self.id,
            'uuid': self.uuid,
            'name': self.name,
            'bandwidth': self.bandwidth,
            'rate_method': self.rate_method,
            'rate_value': float(self.rate_value) if self.rate_value is not None else None,
            'installation_fee': float(self.installation_fee) if self.installation_fee is not None else None,
            'description': self.description,
            'is_active': self.is_active,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }

class Invoice(db.Model):
    __tablename__ = 'invoices'

    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False,
                     default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)
    customer_id = db.Column(db.Integer, db.ForeignKey('customers.id'), nullable=False)

    invoice_number = db.Column(db.String(60), unique=True, nullable=False)
    vlan_number = db.Column(db.String(20), nullable=False)
    invoice_year = db.Column(db.Integer, nullable=False)
    invoice_month = db.Column(db.Integer, nullable=False)

    bill_type = db.Column(db.String(20), nullable=False)

    bandwidth_snapshot = db.Column(db.String(100))
    rate_method = db.Column(db.String(20))
    rate_value = db.Column(db.Numeric(10, 2))
    mbps = db.Column(db.Integer)

    monthly_charge = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    gst_rate = db.Column(db.Numeric(5, 4), nullable=False, default=0.05)
    gst_amount = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    installation_fee = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    other_charges = db.Column(db.Numeric(10, 2), nullable=False, default=0)
    other_reason = db.Column(db.Text)

    total_amount = db.Column(db.Numeric(10, 2), nullable=False)
    currency = db.Column(db.String(10), nullable=False, default='BTN')

    status = db.Column(db.String(20), nullable=False, default='unpaid')
    issued_date = db.Column(db.Date, nullable=False)
    due_date = db.Column(db.Date, nullable=False)
    paid_date = db.Column(db.Date)
    payment_method = db.Column(db.String(30))
    payment_reference = db.Column(db.String(100))

    paid_date = db.Column(db.Date)
    payment_method = db.Column(db.String(30))
    payment_reference = db.Column(db.String(100))
    receipt_number = db.Column(db.String(60), unique=True, nullable=True)
    receipt_issued_at = db.Column(db.DateTime, nullable=True)

    notes = db.Column(db.Text)

    notes = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = db.Column(db.DateTime)

    customer = db.relationship('Customer', backref='invoices')

    

    def to_dict(self):
        return {
            'id': self.id,
            'uuid': self.uuid,
            'invoice_number': self.invoice_number,
            'vlan_number': self.vlan_number,
            'invoice_year': self.invoice_year,
            'invoice_month': self.invoice_month,
            'bill_type': self.bill_type,
            'bandwidth_snapshot': self.bandwidth_snapshot,
            'rate_method': self.rate_method,
            'rate_value': float(self.rate_value) if self.rate_value is not None else None,
            'mbps': self.mbps,
            'monthly_charge': float(self.monthly_charge or 0),
            'gst_rate': float(self.gst_rate or 0),
            'gst_amount': float(self.gst_amount or 0),
            'installation_fee': float(self.installation_fee or 0),
            'other_charges': float(self.other_charges or 0),
            'other_reason': self.other_reason,
            'total_amount': float(self.total_amount or 0),
            'currency': self.currency,
            'status': self.status,
            'issued_date': self.issued_date.isoformat() if self.issued_date else None,
            'due_date': self.due_date.isoformat() if self.due_date else None,
            'paid_date': self.paid_date.isoformat() if self.paid_date else None,
            'payment_method': self.payment_method,
            
            'customer_id': self.customer_id,
            'customer_name': self.customer.customer_name if self.customer else None,
            'customer_vlan': self.customer.customer_id if self.customer else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'receipt_number': self.receipt_number,
            'receipt_issued_at': self.receipt_issued_at.isoformat() if self.receipt_issued_at else None,
            'payment_reference': self.payment_reference,
            'notes': self.notes,
        }

class Expense(db.Model):
    __tablename__ = 'expenses'

    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)

    expense_date = db.Column(db.Date, nullable=False)
    expense_year = db.Column(db.Integer, nullable=False)
    expense_month = db.Column(db.Integer, nullable=False)

    category = db.Column(db.String(50), nullable=False)
    subcategory = db.Column(db.String(100))
    vendor = db.Column(db.String(200))
    description = db.Column(db.Text)

    amount = db.Column(db.Numeric(12, 2), nullable=False)
    currency = db.Column(db.String(10), nullable=False, default='BTN')

    payment_method = db.Column(db.String(30))
    payment_reference = db.Column(db.String(100))
    paid_date = db.Column(db.Date)

    attachment_url = db.Column(db.Text)

    status = db.Column(db.String(20), nullable=False, default='paid')

    created_by = db.Column(db.Integer, db.ForeignKey('isps.id'))
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = db.Column(db.DateTime)

    def to_dict(self):
        return {
            'id': self.id,
            'uuid': self.uuid,
            'expense_date': self.expense_date.isoformat() if self.expense_date else None,
            'expense_year': self.expense_year,
            'expense_month': self.expense_month,
            'category': self.category,
            'subcategory': self.subcategory,
            'vendor': self.vendor,
            'description': self.description,
            'amount': float(self.amount) if self.amount is not None else 0.0,
            'currency': self.currency,
            'payment_method': self.payment_method,
            'payment_reference': self.payment_reference,
            'paid_date': self.paid_date.isoformat() if self.paid_date else None,
            'attachment_url': self.attachment_url,
            'status': self.status,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }


class ReportLog(db.Model):
    __tablename__ = 'report_logs'

    id = db.Column(db.Integer, primary_key=True)
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)
    report_type = db.Column(db.String(30), nullable=False)
    period_year = db.Column(db.Integer, nullable=False)
    period_month = db.Column(db.Integer)
    generated_by = db.Column(db.Integer, db.ForeignKey('isps.id'))
    generated_at = db.Column(db.DateTime, default=datetime.utcnow)
    sent_to = db.Column(db.String(500))
    file_name = db.Column(db.String(255))
    metadata_json = db.Column('metadata', db.JSON)

    def to_dict(self):
        return {
            'id': self.id,
            'report_type': self.report_type,
            'period_year': self.period_year,
            'period_month': self.period_month,
            'generated_by': self.generated_by,
            'generated_at': self.generated_at.isoformat() if self.generated_at else None,
            'sent_to': self.sent_to,
            'file_name': self.file_name,
        }

class Complaint(db.Model):
    __tablename__ = 'complaints'

    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False, default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)

    service_type = db.Column(db.String(20), nullable=False)   # 'cable' | 'internet'
    complaint_mode = db.Column(db.String(50), nullable=False, default='Phone (WhatsApp)')
    subject = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text)

    complaint_date = db.Column(db.Date, nullable=False)
    complaint_year = db.Column(db.Integer, nullable=False)
    complaint_month = db.Column(db.Integer, nullable=False)
    action_date = db.Column(db.Date)
    action_notes = db.Column(db.Text)

    customer_id = db.Column(db.Integer, db.ForeignKey('customers.id'))
    logged_by = db.Column(db.Integer, db.ForeignKey('isps.id'))

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = db.Column(db.DateTime)

    customer = db.relationship('Customer', foreign_keys=[customer_id])

    def to_dict(self):
        return {
            'id': self.id,
            'uuid': self.uuid,
            'service_type': self.service_type,
            'complaint_mode': self.complaint_mode,
            'subject': self.subject,
            'description': self.description,
            'complaint_date': self.complaint_date.isoformat() if self.complaint_date else None,
            'complaint_year': self.complaint_year,
            'complaint_month': self.complaint_month,
            'action_date': self.action_date.isoformat() if self.action_date else None,
            'action_notes': self.action_notes,
            'customer_id': self.customer_id,
            'customer_name': self.customer.customer_name if self.customer else None,
            'customer_vlan': self.customer.customer_id if self.customer else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
        }

class User(db.Model):
    __tablename__ = 'users'

    id = db.Column(db.Integer, primary_key=True)
    uuid = db.Column(db.String(36), unique=True, nullable=False,
                     default=lambda: str(uuid.uuid4()))
    isp_id = db.Column(db.Integer, db.ForeignKey('isps.id'), nullable=False)

    username = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(255))
    full_name = db.Column(db.String(200))
    password_hash = db.Column(db.String(255), nullable=False)

    # 'owner' | 'admin' | 'staff'
    role = db.Column(db.String(20), nullable=False, default='staff')

    is_active = db.Column(db.Boolean, nullable=False, default=True)
    last_login = db.Column(db.DateTime)

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    deleted_at = db.Column(db.DateTime)

    # Relationship back to the ISP
    isp = db.relationship('ISP', backref=db.backref('users', lazy='dynamic'))

    __table_args__ = (
        db.UniqueConstraint('isp_id', 'username', name='uq_user_isp_username'),
    )

    def to_dict(self):
        return {
            'id': self.id,
            'uuid': self.uuid,
            'isp_id': self.isp_id,
            'username': self.username,
            'email': self.email,
            'full_name': self.full_name,
            'role': self.role,
            'is_active': self.is_active,
            'last_login': self.last_login.isoformat() if self.last_login else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
        }
