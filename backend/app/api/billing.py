"""Billing Management API Routes"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import Customer

billing_bp = Blueprint('billing', __name__)

@billing_bp.route('/update-payment', methods=['POST'])
@jwt_required()
def update_payment_status():
    try:
        from app import db
        try:
            isp_id = int(get_jwt_identity())
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        
        # isp_id = get_jwt_identity()
        data = request.json
        
        customer_id = data.get('customer_id')
        payment_status = data.get('payment_status')
        
        if not customer_id or not payment_status:
            return jsonify({'error': 'Customer ID and payment status required'}), 400
        
        customer = Customer.query.filter_by(id=customer_id, isp_id=isp_id, deleted_at=None).first()
        
        if not customer:
            return jsonify({'error': 'Customer not found'}), 404
        
        customer.payment_status = payment_status
        db.session.commit()
        
        return jsonify({'message': 'Payment status updated successfully'}), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

@billing_bp.route('/bulk-update', methods=['POST'])
@jwt_required()
def bulk_update_payment():
    try:
        from app import db
        try:
            isp_id = int(get_jwt_identity())
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        # data = request.json
        
        # isp_id = get_jwt_identity()
        data = request.json
        
        customer_ids = data.get('customer_ids', [])
        payment_status = data.get('payment_status')
        
        if not customer_ids or not payment_status:
            return jsonify({'error': 'Customer IDs and payment status required'}), 400
        
        updated = 0
        for customer_id in customer_ids:
            customer = Customer.query.filter_by(id=customer_id, isp_id=isp_id, deleted_at=None).first()
            if customer:
                customer.payment_status = payment_status
                updated += 1
        
        db.session.commit()
        
        return jsonify({
            'message': f'Updated {updated} customers',
            'updated': updated
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

# @billing_bp.route('/report', methods=['GET'])
# @jwt_required()
# def get_billing_report():
#     try:
#         isp_id = get_jwt_identity()
        
#         customers = Customer.query.filter_by(isp_id=isp_id, deleted_at=None).all()
        
#         total_customers = len(customers)
#         paid = len([c for c in customers if c.payment_status.lower() == 'paid'])
#         unpaid = len([c for c in customers if c.payment_status.lower() == 'no'])
#         pending = len([c for c in customers if c.payment_status.lower() == 'pending'])
        
#         return jsonify({
#             'summary': {
#                 'total_customers': total_customers,
#                 'paid': paid,
#                 'unpaid': unpaid,
#                 'pending': pending
#             }
#         }), 200
        
#     except Exception as e:
#         return jsonify({'error': str(e)}), 500