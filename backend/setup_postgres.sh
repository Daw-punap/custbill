#!/bin/bash
set -e

echo "==========================================="
echo "🏗️  ISP Billing System - PostgreSQL Setup"
echo "==========================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Step 1: Check if PostgreSQL is installed
echo -e "\n${YELLOW}📦 Step 1: Checking PostgreSQL installation...${NC}"
if ! command -v psql &> /dev/null; then
    echo -e "${RED}❌ PostgreSQL not found. Installing...${NC}"
    brew install postgresql
    brew services start postgresql
else
    echo -e "${GREEN}✅ PostgreSQL is installed${NC}"
fi

# Step 2: Start PostgreSQL if not running
echo -e "\n${YELLOW}📦 Step 2: Starting PostgreSQL service...${NC}"
brew services start postgresql 2>/dev/null || true

# Step 3: Create database and user
echo -e "\n${YELLOW}📦 Step 3: Creating database and user...${NC}"
DB_USER="isp_user"
DB_PASSWORD="isp_password"
DB_NAME="isp_billing"

# Drop existing if they exist (for clean setup)
psql postgres -c "DROP DATABASE IF EXISTS ${DB_NAME};" 2>/dev/null || true
psql postgres -c "DROP USER IF EXISTS ${DB_USER};" 2>/dev/null || true

# Create user and database
psql postgres -c "CREATE USER ${DB_USER} WITH PASSWORD '${DB_PASSWORD}';"
psql postgres -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_USER};"
psql postgres -c "GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};"

echo -e "${GREEN}✅ Database '${DB_NAME}' created with user '${DB_USER}'${NC}"

# Step 4: Install Python dependencies
echo -e "\n${YELLOW}📦 Step 4: Installing Python dependencies...${NC}"
cd /Users/user/venv/custbill/backend
source venv/bin/activate
pip install psycopg2-binary Flask-Migrate

# Step 5: Update .env file
echo -e "\n${YELLOW}📦 Step 5: Updating .env file...${NC}"
cat > .env << EOF
# Database Configuration - PostgreSQL
DATABASE_URL=postgresql://${DB_USER}:${DB_PASSWORD}@localhost:5432/${DB_NAME}

# Security Keys
SECRET_KEY=ezA3QcRkEdKohGsHAT_NkErsGTOScQvmpyKypCyaNpg
JWT_SECRET_KEY=dgrxw47ldNEwO_jdm3haXtgDXGKfUZ4uSUI4n9BwKnI
FERNET_KEY=2NYhRxd0HysbGGr7GWjZvcL2RfhO8AksADOYOleH88E=

# Admin
ADMIN_EMAIL=admin@yourdomain.com
ADMIN_PASSWORD=Admin123!

# Default settings
DEFAULT_ROUTER_PORT=22
DEFAULT_MAX_CUSTOMERS=100
DEFAULT_SUBSCRIPTION_PLAN=basic

# Logging
LOG_LEVEL=INFO
LOG_FILE=logs/billing.log
EOF

echo -e "${GREEN}✅ .env file updated${NC}"

# Step 6: Run the database setup SQL
echo -e "\n${YELLOW}📦 Step 6: Creating database schema...${NC}"
psql -U ${DB_USER} -d ${DB_NAME} -f database_setup.sql

echo -e "${GREEN}✅ Database schema created${NC}"

# Step 7: Create admin user via Python
echo -e "\n${YELLOW}📦 Step 7: Creating admin user...${NC}"
python << 'EOF'
from app import create_app, db
from app.models import ISP
from app.utils.encryption import encrypt_password
from flask_bcrypt import Bcrypt
from datetime import datetime
import uuid

app = create_app()
with app.app_context():
    bcrypt = Bcrypt()
    
    # Check if admin exists
    admin = ISP.query.filter_by(username='admin').first()
    
    if not admin:
        admin = ISP(
            uuid=str(uuid.uuid4()),
            company_name='System Administrator',
            username='admin',
            password_hash=bcrypt.generate_password_hash('Admin123!').decode('utf-8'),
            email='admin@yourdomain.com',
            phone='+1234567890',
            router_host='119.2.113.94',
            router_username='admin',
            router_password=encrypt_password('SKD'),
            router_port=22,
            billing_currency='USD',
            billing_cycle='monthly',
            grace_period_days=3,
            auto_disable=True,
            max_customers=1000,
            subscription_plan='enterprise',
            features={},
            api_key='admin_api_key_12345',
            is_active=True,
            is_verified=True,
            created_at=datetime.utcnow()
        )
        db.session.add(admin)
        db.session.commit()
        print("✅ Admin user created successfully!")
        print("   Username: admin")
        print("   Password: Admin123!")
        print("   Router IP: 119.2.113.94")
        print("   Router Password: SKD")
    else:
        print("✅ Admin user already exists!")
EOF

# Step 8: Verify the setup
echo -e "\n${YELLOW}📦 Step 8: Verifying setup...${NC}"
psql -U ${DB_USER} -d ${DB_NAME} -c "\dt"
echo ""
psql -U ${DB_USER} -d ${DB_NAME} -c "SELECT id, company_name, username, router_host FROM isps;"

echo -e "\n${GREEN}==========================================="
echo "✅ PostgreSQL Database Setup Complete!"
echo "===========================================${NC}"
echo ""
echo "📊 Connection Details:"
echo "   Database: ${DB_NAME}"
echo "   User: ${DB_USER}"
echo "   Password: ${DB_PASSWORD}"
echo "   Host: localhost:5432"
echo ""
echo "📋 Admin Credentials:"
echo "   Username: admin"
echo "   Password: Admin123!"
echo ""
echo "🚀 Start the application:"
echo "   cd /Users/user/venv/custbill/backend"
echo "   source venv/bin/activate"
echo "   python run.py"
echo ""