"""User Management API Routes"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity, get_jwt
from app.models import User
from datetime import datetime
import uuid
import traceback

users_bp = Blueprint('users', __name__)


def _current_isp_id():
    try:
        return int(get_jwt_identity())
    except (ValueError, TypeError):
        return None


def _validate_password(pw):
    if not pw:
        return 'Password is required'
    if len(pw) < 8:
        return 'Password must be at least 8 characters'
    if not any(c.isalpha() for c in pw):
        return 'Password must contain at least one letter'
    if not any(c.isdigit() for c in pw):
        return 'Password must contain at least one digit'
    return None


def _require_manager():
    """
    Returns (claims, isp_id, error_tuple).
    error_tuple is None if authorized.
    Only 'owner' and 'admin' roles may manage users.
    """
    isp_id = _current_isp_id()
    if isp_id is None:
        return None, None, (jsonify({'error': 'Invalid user ID'}), 400)

    claims = get_jwt() or {}
    role = claims.get('role')
    if role not in ('owner', 'admin'):
        return None, None, (
            jsonify({'error': 'Only owner or admin can manage users'}), 403
        )

    return claims, isp_id, None


# ============================================================
# GET /api/users
# ============================================================
@users_bp.route('', methods=['GET'])
@jwt_required()
def list_users():
    try:
        isp_id = _current_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        users = User.query.filter_by(isp_id=isp_id, deleted_at=None) \
            .order_by(User.role.desc(), User.username).all()

        return jsonify({
            'total': len(users),
            'users': [u.to_dict() for u in users],
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/users
# ============================================================
@users_bp.route('', methods=['POST'])
@jwt_required()
def create_user():
    try:
        from app import db, bcrypt

        claims, isp_id, err = _require_manager()
        if err:
            return err

        data = request.json or {}
        username = (data.get('username') or '').strip()
        password = data.get('password') or ''
        email = (data.get('email') or '').strip() or None
        full_name = (data.get('full_name') or '').strip() or None
        role = (data.get('role') or 'staff').strip().lower()

        if not username:
            return jsonify({'error': 'username is required'}), 400
        if role not in ('owner', 'admin', 'staff'):
            return jsonify({'error': "role must be 'owner', 'admin', or 'staff'"}), 400

        # Only an owner can create another owner
        if role == 'owner' and claims.get('role') != 'owner':
            return jsonify({'error': 'Only an owner can create another owner'}), 403

        pw_err = _validate_password(password)
        if pw_err:
            return jsonify({'error': pw_err}), 400

        existing = User.query.filter_by(
            isp_id=isp_id, username=username, deleted_at=None
        ).first()
        if existing:
            return jsonify({'error': 'Username already exists for this ISP'}), 400

        user = User(
            uuid=str(uuid.uuid4()),
            isp_id=isp_id,
            username=username,
            email=email,
            full_name=full_name,
            password_hash=bcrypt.generate_password_hash(password).decode('utf-8'),
            role=role,
            is_active=True,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        db.session.add(user)
        db.session.commit()

        return jsonify({
            'message': 'User created',
            'user': user.to_dict(),
        }), 201

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# PUT /api/users/<id>
# ============================================================
@users_bp.route('/<int:user_id>', methods=['PUT'])
@jwt_required()
def update_user(user_id):
    try:
        from app import db

        claims, isp_id, err = _require_manager()
        if err:
            return err

        user = User.query.filter_by(id=user_id, isp_id=isp_id, deleted_at=None).first()
        if not user:
            return jsonify({'error': 'User not found'}), 404

        data = request.json or {}

        # Can't demote the last active owner
        if 'role' in data and data['role'] != 'owner' and user.role == 'owner':
            owner_count = User.query.filter_by(
                isp_id=isp_id, role='owner', is_active=True, deleted_at=None
            ).count()
            if owner_count <= 1:
                return jsonify({'error': 'Cannot demote the last owner'}), 400

        # Only owners can grant the owner role
        if data.get('role') == 'owner' and claims.get('role') != 'owner':
            return jsonify({'error': 'Only an owner can grant owner role'}), 403

        if 'email' in data:
            user.email = (data['email'] or '').strip() or None
        if 'full_name' in data:
            user.full_name = (data['full_name'] or '').strip() or None

        if 'role' in data:
            role = (data['role'] or '').strip().lower()
            if role not in ('owner', 'admin', 'staff'):
                return jsonify({'error': 'Invalid role'}), 400
            user.role = role

        if 'is_active' in data:
            # Can't deactivate the last active owner
            if data['is_active'] is False and user.role == 'owner':
                active_owners = User.query.filter_by(
                    isp_id=isp_id, role='owner', is_active=True, deleted_at=None
                ).count()
                if active_owners <= 1:
                    return jsonify({'error': 'Cannot deactivate the last active owner'}), 400
            # Can't deactivate yourself
            if data['is_active'] is False and claims.get('user_id') == user.id:
                return jsonify({'error': 'You cannot deactivate your own account'}), 400
            user.is_active = bool(data['is_active'])

        if 'username' in data:
            new_username = (data['username'] or '').strip()
            if not new_username:
                return jsonify({'error': 'Username cannot be empty'}), 400
            if new_username != user.username:
                clash = User.query.filter_by(
                    isp_id=isp_id, username=new_username, deleted_at=None
                ).first()
                if clash:
                    return jsonify({'error': 'Username already taken'}), 400
                user.username = new_username

        user.updated_at = datetime.utcnow()
        db.session.commit()

        return jsonify({
            'message': 'User updated',
            'user': user.to_dict(),
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/users/<id>/reset-password
# ============================================================
@users_bp.route('/<int:user_id>/reset-password', methods=['POST'])
@jwt_required()
def reset_user_password(user_id):
    try:
        from app import db, bcrypt

        claims, isp_id, err = _require_manager()
        if err:
            return err

        user = User.query.filter_by(id=user_id, isp_id=isp_id, deleted_at=None).first()
        if not user:
            return jsonify({'error': 'User not found'}), 404

        data = request.json or {}
        new_password = data.get('new_password') or ''

        pw_err = _validate_password(new_password)
        if pw_err:
            return jsonify({'error': pw_err}), 400

        user.password_hash = bcrypt.generate_password_hash(new_password).decode('utf-8')
        user.updated_at = datetime.utcnow()
        db.session.commit()

        return jsonify({'message': f'Password reset for {user.username}'}), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# DELETE /api/users/<id>
# ============================================================
@users_bp.route('/<int:user_id>', methods=['DELETE'])
@jwt_required()
def delete_user(user_id):
    try:
        from app import db

        claims, isp_id, err = _require_manager()
        if err:
            return err

        user = User.query.filter_by(id=user_id, isp_id=isp_id, deleted_at=None).first()
        if not user:
            return jsonify({'error': 'User not found'}), 404

        # Can't delete yourself
        if claims.get('user_id') == user.id:
            return jsonify({'error': 'You cannot delete your own account'}), 400

        # Can't delete the last owner
        if user.role == 'owner':
            owner_count = User.query.filter_by(
                isp_id=isp_id, role='owner', is_active=True, deleted_at=None
            ).count()
            if owner_count <= 1:
                return jsonify({'error': 'Cannot delete the last owner'}), 400

        user.deleted_at = datetime.utcnow()
        user.is_active = False
        db.session.commit()

        return jsonify({'message': f'User {user.username} deleted'}), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500