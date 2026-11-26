#!/usr/bin/env python3
"""ISP Billing System - Main Application Entry Point"""

import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# Force load .env at the very beginning
env_path = Path(__file__).parent / '.env'
if env_path.exists():
    load_dotenv(env_path, override=True)
    print(f"✅ Loaded .env from: {env_path}")
else:
    print(f"⚠️ .env file not found at: {env_path}")

# Add the current directory to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

def main():
    """Main entry point"""
    Path('logs').mkdir(exist_ok=True)
    
    if not env_path.exists():
        print("⚠️ .env file not found. Creating one...")
        from cryptography.fernet import Fernet
        import secrets
        
        fernet_key = Fernet.generate_key().decode()
        secret_key = secrets.token_urlsafe(32)
        jwt_secret = secrets.token_urlsafe(32)
        
        with open(env_path, 'w') as f:
            f.write(f"""DATABASE_URL=postgresql://isp_user:isp_password@localhost:5432/isp_billing
SECRET_KEY={secret_key}
JWT_SECRET_KEY={jwt_secret}
FERNET_KEY={fernet_key}
ADMIN_EMAIL=admin@yourdomain.com
ADMIN_PASSWORD=Admin123!
DEFAULT_ROUTER_PORT=22
DEFAULT_MAX_CUSTOMERS=100
DEFAULT_SUBSCRIPTION_PLAN=basic
LOG_LEVEL=INFO
LOG_FILE=logs/billing.log
""")
        print("✅ .env file created with secure keys!")
    
    from app import create_app
    app = create_app()
    
    with app.app_context():
        from app import db
        db.create_all()
        print("✅ Database tables created")
        
        from app.models import ISP
        from app.utils.encryption import encrypt_password
        from flask_bcrypt import Bcrypt
        from datetime import datetime
        import uuid
        
        bcrypt = Bcrypt()
        admin = ISP.query.filter_by(username='admin').first()
        if not admin:
            admin = ISP(
                uuid=str(uuid.uuid4()),
                company_name='System Administrator',
                username='admin',
                password_hash=bcrypt.generate_password_hash(
                    os.environ.get('ADMIN_PASSWORD', 'Admin123!')
                ).decode('utf-8'),
                email=os.environ.get('ADMIN_EMAIL', 'admin@yourdomain.com'),
                router_host='103.29.226.82',
                router_username='admin',
                router_password=encrypt_password('teranet@2026'),
                router_port=22,
                max_customers=1000,
                subscription_plan='enterprise',
                is_active=True,
                is_verified=True,
                api_key='admin_api_key_12345',
                created_at=datetime.utcnow()
            )
            db.session.add(admin)
            db.session.commit()
            print("✅ Admin user created: admin / Admin123!")
        else:
            print("ℹ️ Admin user already exists")
    
    host = os.environ.get('FLASK_HOST', '127.0.0.1')
    port = int(os.environ.get('FLASK_PORT', 5000))
    debug = os.environ.get('FLASK_DEBUG', 'True').lower() == 'true'
    
    print("=" * 50)
    print("🚀 Starting ISP Billing System...")
    print(f"📍 Server running at: http://{host}:{port}")
    print(f"🔑 Admin credentials: admin / Admin123!")
    print("=" * 50)
    app.run(host=host, port=port, debug=debug)

if __name__ == '__main__':
    main()