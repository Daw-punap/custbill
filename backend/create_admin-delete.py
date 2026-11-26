"""Script to create admin user manually"""

import os
import sys
from pathlib import Path

# Add the current directory to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app import create_app, db
from app.models import ISP
from app.utils.encryption import encrypt_password
from flask_bcrypt import Bcrypt

bcrypt = Bcrypt()

def create_admin():
    """Create admin user manually"""
    app = create_app()
    
    with app.app_context():
        try:
            # Check if admin exists
            admin = ISP.query.filter_by(username='admin').first()
            if not admin:
                admin = ISP(
                    company_name='System Administrator',
                    username='admin',
                    password_hash=bcrypt.generate_password_hash(
                        os.environ.get('ADMIN_PASSWORD', 'Admin123!')
                    ).decode('utf-8'),
                    email=os.environ.get('ADMIN_EMAIL', 'admin@yourdomain.com'),
                    router_host='localhost',
                    router_username='admin',
                    router_password=encrypt_password('admin123'),
                    max_customers=1000,
                    subscription_plan='enterprise',
                    is_active=True,
                    is_verified=True,
                    api_key='admin_api_key_12345'
                )
                db.session.add(admin)
                db.session.commit()
                print("✅ Admin user created successfully!")
                print("🔑 Username: admin")
                print("🔑 Password: Admin123!")
            else:
                print("ℹ️ Admin user already exists")
                print(f"📧 Email: {admin.email}")
        except Exception as e:
            print(f"❌ Error: {e}")
            db.session.rollback()

if __name__ == '__main__':
    create_admin()
