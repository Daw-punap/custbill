"""Flask Application Factory - PostgreSQL Version"""

import os
import logging
from logging.handlers import RotatingFileHandler
from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from flask_bcrypt import Bcrypt
from flask_sqlalchemy import SQLAlchemy
from datetime import timedelta
from dotenv import load_dotenv
from pathlib import Path
from flask_mail import Mail
# from app.api.reports import reports_bp
# from app.api.expenses import expenses_bp



# Force load .env
env_path = Path(__file__).resolve().parent.parent / '.env'
if env_path.exists():
    load_dotenv(env_path, override=True)
    print(f"✅ Loaded .env from: {env_path}")
else:
    print(f"⚠️ .env not found at: {env_path}")

# Create extensions
db = SQLAlchemy()
bcrypt = Bcrypt()
jwt = JWTManager()
cors = CORS()
#mail extension
mail = Mail()

          

def create_app():
    """Application factory function"""
    app = Flask(__name__)
    
    # Configuration
    app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-secret-key')
    app.config['SQLALCHEMY_DATABASE_URI'] = os.environ.get('DATABASE_URL', 'postgresql://isp_user:isp_password@localhost:5432/isp_billing')
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
        'pool_size': 10,
        'pool_recycle': 3600,
        'pool_pre_ping': True,
    }
    app.config['JWT_SECRET_KEY'] = os.environ.get('JWT_SECRET_KEY', 'jwt-secret-key')
    app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(hours=24)
    app.config['JWT_REFRESH_TOKEN_EXPIRES'] = timedelta(days=30)
    
    # cron Job

    app.config['JWT_SERVICE_TOKEN_EXPIRES'] = timedelta(days=365)


    # Email configuration
    app.config['MAIL_SERVER'] = os.environ.get('MAIL_SERVER', 'smtp.gmail.com')
    app.config['MAIL_PORT'] = int(os.environ.get('MAIL_PORT', 587))
    app.config['MAIL_USE_TLS'] = os.environ.get('MAIL_USE_TLS', 'true').lower() == 'true'
    app.config['MAIL_USE_SSL'] = os.environ.get('MAIL_USE_SSL', 'false').lower() == 'true'
    app.config['MAIL_USERNAME'] = os.environ.get('MAIL_USERNAME')
    app.config['MAIL_PASSWORD'] = os.environ.get('MAIL_PASSWORD')
    app.config['MAIL_DEFAULT_SENDER'] = os.environ.get(
        'MAIL_DEFAULT_SENDER',
        os.environ.get('MAIL_USERNAME')
    )
    app.config['MAIL_SUPPRESS_SEND'] = os.environ.get('MAIL_SUPPRESS_SEND', 'false').lower() == 'true'
    
    # Initialize extensions
    db.init_app(app)
    bcrypt.init_app(app)
    jwt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": "*"}})
    mail.init_app(app)
   
    
    
    # Configure logging
    if not app.debug:
        Path('logs').mkdir(exist_ok=True)
        file_handler = RotatingFileHandler(
            'logs/billing.log',
            maxBytes=10485760,
            backupCount=10
        )
        file_handler.setFormatter(logging.Formatter(
            '%(asctime)s %(levelname)s: %(message)s'
        ))
        file_handler.setLevel(logging.INFO)
        app.logger.addHandler(file_handler)
        app.logger.setLevel(logging.INFO)
        app.logger.info('ISP Billing System started')
    
    # Root endpoint
    @app.route('/')
    def index():
        return jsonify({
            'message': 'ISP Billing System API',
            'version': '2.0.0',
            'status': 'running',
            'database': 'PostgreSQL'
        })
    
    # Register blueprints
    from app.api.auth import auth_bp
    from app.api.isp import isp_bp
    from app.api.customers import customers_bp
    from app.api.billing import billing_bp
    from app.api.router import router_bp
    from app.api.packages import packages_bp
    from app.api.invoices import invoices_bp
    from app.api.complaints import complaints_bp
    from app.api.users import users_bp
    from app.api.reports import reports_bp
    from app.api.expenses import expenses_bp


    app.register_blueprint(auth_bp, url_prefix='/api/auth')
    app.register_blueprint(isp_bp, url_prefix='/api/isp')
    app.register_blueprint(customers_bp, url_prefix='/api/customers')
    app.register_blueprint(billing_bp, url_prefix='/api/billing')
    app.register_blueprint(router_bp, url_prefix='/api/router')
    app.register_blueprint(packages_bp, url_prefix='/api/packages')
    app.register_blueprint(invoices_bp, url_prefix='/api/invoices')
    app.register_blueprint(reports_bp, url_prefix='/api/reports')
    app.register_blueprint(expenses_bp, url_prefix='/api/expenses')
    app.register_blueprint(complaints_bp, url_prefix='/api/complaints')
    app.register_blueprint(users_bp, url_prefix='/api/users')

    
    
    # Error handlers
    @app.errorhandler(404)
    def not_found(error):
        return jsonify({'error': 'Resource not found'}), 404
    
    @app.errorhandler(500)
    def internal_error(error):
        app.logger.error(f'Internal server error: {error}')
        return jsonify({'error': 'Internal server error'}), 500
    
    return app

    