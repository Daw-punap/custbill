"""Authentication API Routes"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import (
    create_access_token, create_refresh_token,
    jwt_required, get_jwt_identity, get_jwt,
)
from datetime import datetime
import uuid
import traceback

from app.models import ISP, User
from app.utils.encryption import encrypt_password, generate_api_key

auth_bp = Blueprint('auth', __name__)


# ============================================================
# Helpers
# ============================================================
def _validate_password(pw):
    """Return error string, or None if OK."""
    if not pw:
        return 'Password is required'
    if len(pw) < 8:
        return 'Password must be at least 8 characters'
    if not any(c.isalpha() for c in pw):
        return 'Password must contain at least one letter'
    if not any(c.isdigit() for c in pw):
        return 'Password must contain at least one digit'
    return None


# ============================================================
# POST /api/auth/login
# ============================================================
@auth_bp.route('/login', methods=['POST'])
def login():
    try:
        from app import db, bcrypt

        data = request.json or {}
        username = (data.get('username') or '').strip()
        password = data.get('password') or ''

        if not username or not password:
            return jsonify({'error': 'Username and password required'}), 400

        # Look up the User
        user = User.query.filter_by(username=username, deleted_at=None).first()

        if not user:
            return jsonify({'error': 'Invalid credentials'}), 401

        if not user.is_active:
            return jsonify({'error': 'Account is deactivated'}), 403

        if not bcrypt.check_password_hash(user.password_hash, password):
            return jsonify({'error': 'Invalid credentials'}), 401

        isp = ISP.query.get(user.isp_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        if not isp.is_active:
            return jsonify({'error': 'Account is deactivated'}), 403

        # JWT identity remains the ISP id — every existing route
        # that does int(get_jwt_identity()) keeps working unchanged.
        extra_claims = {
            'user_id': user.id,
            'username': user.username,
            'role': user.role,
        }
        identity = str(isp.id)
        access_token = create_access_token(identity=identity, additional_claims=extra_claims)
        refresh_token = create_refresh_token(identity=identity, additional_claims=extra_claims)

        user.last_login = datetime.utcnow()
        isp.last_login = datetime.utcnow()
        db.session.commit()

        print(f"✅ Login: {user.username} (user_id={user.id}, isp_id={isp.id}, role={user.role})")

        return jsonify({
            'access_token': access_token,
            'refresh_token': refresh_token,
            'isp_id': isp.id,
            'user_id': user.id,
            'username': user.username,
            'full_name': user.full_name,
            'role': user.role,
            'company_name': isp.company_name,
            'api_key': isp.api_key,
            'subscription_plan': isp.subscription_plan,
        }), 200

    except Exception as e:
        print(f"❌ Login error: {e}")
        print(traceback.format_exc())
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/auth/refresh
# ============================================================
@auth_bp.route('/refresh', methods=['POST'])
@jwt_required(refresh=True)
def refresh():
    try:
        current_identity = get_jwt_identity()
        old_claims = get_jwt() or {}

        user_id = old_claims.get('user_id')
        user = User.query.get(user_id) if user_id else None

        extra_claims = {}
        if user and user.is_active and user.deleted_at is None:
            extra_claims = {
                'user_id': user.id,
                'username': user.username,
                'role': user.role,
            }

        new_access_token = create_access_token(
            identity=current_identity, additional_claims=extra_claims,
        )
        return jsonify({'access_token': new_access_token}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/auth/logout
# ============================================================
@auth_bp.route('/logout', methods=['POST'])
@jwt_required()
def logout():
    try:
        return jsonify({'message': 'Logged out successfully'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/auth/change-password — self-service
# ============================================================
@auth_bp.route('/change-password', methods=['POST'])
@jwt_required()
def change_password():
    try:
        from app import db, bcrypt

        claims = get_jwt() or {}
        user_id = claims.get('user_id')
        if not user_id:
            return jsonify({
                'error': 'This session is not associated with a user. '
                         'Please log out and log in again to change your password.'
            }), 400

        user = User.query.filter_by(id=user_id, deleted_at=None).first()
        if not user or not user.is_active:
            return jsonify({'error': 'User not found or inactive'}), 404

        data = request.json or {}
        current = data.get('current_password') or ''
        new = data.get('new_password') or ''

        if not current or not new:
            return jsonify({'error': 'current_password and new_password are required'}), 400

        if not bcrypt.check_password_hash(user.password_hash, current):
            return jsonify({'error': 'Current password is incorrect'}), 401

        pw_err = _validate_password(new)
        if pw_err:
            return jsonify({'error': pw_err}), 400

        user.password_hash = bcrypt.generate_password_hash(new).decode('utf-8')
        user.updated_at = datetime.utcnow()
        db.session.commit()

        return jsonify({'message': 'Password changed successfully'}), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/auth/check-username — public username availability
# (optional utility for a future "add user" form)
# ============================================================
@auth_bp.route('/check-username', methods=['GET'])
def check_username():
    """
    ?username=foo&isp_id=1 → {available: true|false}
    """
    try:
        username = (request.args.get('username') or '').strip()
        isp_id = request.args.get('isp_id', type=int)

        if not username:
            return jsonify({'error': 'username query param required'}), 400
        if not isp_id:
            return jsonify({'error': 'isp_id query param required'}), 400

        exists = User.query.filter_by(
            isp_id=isp_id, username=username, deleted_at=None
        ).first() is not None

        return jsonify({'available': not exists}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500