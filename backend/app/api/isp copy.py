"""ISP Management API Routes"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import ISP, Customer
import traceback

isp_bp = Blueprint('isp', __name__)

@isp_bp.route('/profile', methods=['GET'])
@jwt_required()
def get_profile():
    """Get ISP profile"""
    try:
        current_user_id_str = get_jwt_identity()
        print(f"🔍 Getting profile for ISP ID: {current_user_id_str}")
        
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            print(f"❌ Invalid user ID format: {current_user_id_str}")
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        
        if not isp:
            print(f"❌ ISP not found with ID: {current_user_id}")
            return jsonify({'error': 'ISP not found'}), 404
        
        return jsonify(isp.to_dict()), 200
        
    except Exception as e:
        print(f"❌ Profile error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@isp_bp.route('/profile', methods=['PUT'])
@jwt_required()
def update_profile():
    """Update ISP profile including router details"""
    try:
        from app import db
        from app.utils.encryption import encrypt_password
        
        current_user_id_str = get_jwt_identity()
        print(f"🔍 Updating profile for ISP ID: {current_user_id_str}")
        
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            print(f"❌ Invalid user ID format: {current_user_id_str}")
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            print(f"❌ ISP not found with ID: {current_user_id}")
            return jsonify({'error': 'ISP not found'}), 404
        
        data = request.json
        print(f"📋 Update data: {data}")
        
        # Allowed fields for update
        allowed_fields = [
            'company_name', 
            'email', 
            'phone', 
            'router_host', 
            'router_username', 
            'router_port', 
            'max_customers',
            'billing_currency',
            'billing_cycle',
            'grace_period_days',
            'auto_disable'
        ]
        
        updated_fields = []
        for field in allowed_fields:
            if field in data:
                setattr(isp, field, data[field])
                updated_fields.append(field)
        
        # Handle router password separately (encrypt it)
        if 'router_password' in data and data['router_password']:
            isp.router_password = encrypt_password(data['router_password'])
            updated_fields.append('router_password')
        
        db.session.commit()
        
        print(f"✅ Profile updated successfully. Fields: {updated_fields}")
        
        return jsonify({
            'message': 'Profile updated successfully',
            'updated_fields': updated_fields,
            'isp': {
                'id': isp.id,
                'company_name': isp.company_name,
                'email': isp.email,
                'router_host': isp.router_host,
                'router_username': isp.router_username,
                'router_port': isp.router_port,
                'max_customers': isp.max_customers
            }
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Update profile error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@isp_bp.route('/stats', methods=['GET'])
@jwt_required()
def get_stats():
    """Get ISP statistics"""
    try:
        current_user_id_str = get_jwt_identity()
        print(f"🔍 Getting stats for ISP ID: {current_user_id_str}")
        
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            print(f"❌ Invalid user ID format: {current_user_id_str}")
            return jsonify({'error': 'Invalid user ID'}), 400
        
        # Verify ISP exists
        isp = ISP.query.get(current_user_id)
        if not isp:
            print(f"❌ ISP not found with ID: {current_user_id}")
            return jsonify({'error': 'ISP not found'}), 404
        
        # Get counts
        total_customers = Customer.query.filter_by(isp_id=current_user_id, deleted_at=None).count()
        active_customers = Customer.query.filter_by(isp_id=current_user_id, status='active', deleted_at=None).count()
        
        paid = Customer.query.filter_by(isp_id=current_user_id, payment_status='paid', deleted_at=None).count()
        unpaid = Customer.query.filter_by(isp_id=current_user_id, payment_status='no', deleted_at=None).count()
        pending = Customer.query.filter_by(isp_id=current_user_id, payment_status='pending', deleted_at=None).count()
        
        stats = {
            'total_customers': total_customers,
            'active_customers': active_customers,
            'paid': paid,
            'unpaid': unpaid,
            'pending': pending
        }
        print(f"✅ Stats: {stats}")
        
        return jsonify(stats), 200
        
    except Exception as e:
        print(f"❌ Stats error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@isp_bp.route('/stats/customers', methods=['GET'])
@jwt_required()
def get_customers_by_status():
    """
    Return customers filtered by payment status.
    Query param: ?filter=paid|unpaid|pending|all
    """
    try:
        current_user_id_str = get_jwt_identity()
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400

        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404

        filter_key = (request.args.get('filter') or 'all').lower()

        query = Customer.query.filter_by(isp_id=current_user_id, deleted_at=None)

        if filter_key == 'paid':
            query = query.filter(Customer.payment_status == 'paid')
        elif filter_key == 'unpaid':
            query = query.filter(Customer.payment_status == 'no')
        elif filter_key == 'pending':
            query = query.filter(Customer.payment_status == 'pending')
        # 'all' → no additional filter

        customers = query.order_by(Customer.customer_name).all()

        return jsonify({
            'filter': filter_key,
            'total': len(customers),
            'customers': [c.to_dict() for c in customers]
        }), 200

    except Exception as e:
        print(f"❌ Get customers by status error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@isp_bp.route('/router-config', methods=['GET'])
@jwt_required()
def get_router_config():
    """Get router configuration"""
    try:
        from app.utils.encryption import decrypt_password
        
        current_user_id_str = get_jwt_identity()
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        # Decrypt password for display (if needed)
        decrypted_password = decrypt_password(isp.router_password)
        
        return jsonify({
            'router_host': isp.router_host,
            'router_username': isp.router_username,
            'router_port': isp.router_port,
            'router_password': decrypted_password,  # Only if needed
            'company_name': isp.company_name,
            'max_customers': isp.max_customers
        }), 200
        
    except Exception as e:
        print(f"❌ Get router config error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@isp_bp.route('/update-router', methods=['PUT'])
@jwt_required()
def update_router_config():
    """Update router configuration only"""
    try:
        from app import db
        from app.utils.encryption import encrypt_password
        
        current_user_id_str = get_jwt_identity()
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        data = request.json
        
        if 'router_host' in data:
            isp.router_host = data['router_host']
        if 'router_username' in data:
            isp.router_username = data['router_username']
        if 'router_password' in data and data['router_password']:
            isp.router_password = encrypt_password(data['router_password'])
        if 'router_port' in data:
            isp.router_port = data['router_port']
        
        db.session.commit()
        
        return jsonify({
            'message': 'Router configuration updated successfully',
            'router_host': isp.router_host,
            'router_username': isp.router_username,
            'router_port': isp.router_port
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Update router config error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500