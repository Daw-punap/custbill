"""ISP Management API Routes"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import ISP, Customer, Invoice
from datetime import datetime, date
import traceback

isp_bp = Blueprint('isp', __name__)


# ============================================================
# GET /api/isp/profile
# ============================================================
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


# ============================================================
# PUT /api/isp/profile
# ============================================================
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

        allowed_fields = [
            'company_name', 'email', 'phone', 'router_host', 'router_username',
            'router_port', 'max_customers', 'billing_currency', 'billing_cycle',
            'grace_period_days', 'auto_disable'
        ]

        updated_fields = []
        for field in allowed_fields:
            if field in data:
                setattr(isp, field, data[field])
                updated_fields.append(field)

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


# ============================================================
# GET /api/isp/stats — top-of-dashboard counts
# ============================================================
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

        isp = ISP.query.get(current_user_id)
        if not isp:
            print(f"❌ ISP not found with ID: {current_user_id}")
            return jsonify({'error': 'ISP not found'}), 404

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


# ============================================================
# GET /api/isp/dashboard-stats — full analytics dashboard
# ============================================================
@isp_bp.route('/dashboard-stats', methods=['GET'])
@jwt_required()
def get_dashboard_stats():
    """
    Aggregate dashboard statistics:
      - Package distribution (all active customers)
      - Today's revenue (split: new connections + monthly invoices)
      - Total revenue (all-time collected)
      - Outstanding amount + count
      - Overdue invoices + amount
      - This month billed / collected / rate
      - New customers this month
      - Active / inactive split
      - Revenue last 6 months
    """
    try:
        from app import db
        from sqlalchemy import func

        current_user_id_str = get_jwt_identity()
        try:
            isp_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400

        isp = ISP.query.get(isp_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404

        today = date.today()
        month_start = today.replace(day=1)

        # ---------- Package distribution ----------
        pkg_rows = db.session.query(
            Customer.package,
            func.count(Customer.id),
        ).filter(
            Customer.isp_id == isp_id,
            Customer.deleted_at.is_(None),
        ).group_by(Customer.package).all()

        package_distribution = []
        for pkg, count in pkg_rows:
            package_distribution.append({
                'package': pkg or 'Unassigned',
                'count': count,
            })
        package_distribution.sort(key=lambda x: -x['count'])

        # ---------- Revenue: today — split into install + monthly ----------
        today_install_revenue = db.session.query(
            func.coalesce(func.sum(Invoice.total_amount), 0)
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.status == 'paid',
            Invoice.deleted_at.is_(None),
            Invoice.paid_date == today,
            Invoice.bill_type == 'installation',
        ).scalar() or 0

        today_install_count = Invoice.query.filter(
            Invoice.isp_id == isp_id,
            Invoice.status == 'paid',
            Invoice.deleted_at.is_(None),
            Invoice.paid_date == today,
            Invoice.bill_type == 'installation',
        ).count()

        today_monthly_revenue = db.session.query(
            func.coalesce(func.sum(Invoice.total_amount), 0)
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.status == 'paid',
            Invoice.deleted_at.is_(None),
            Invoice.paid_date == today,
            Invoice.bill_type == 'monthly',
        ).scalar() or 0

        today_monthly_count = Invoice.query.filter(
            Invoice.isp_id == isp_id,
            Invoice.status == 'paid',
            Invoice.deleted_at.is_(None),
            Invoice.paid_date == today,
            Invoice.bill_type == 'monthly',
        ).count()

        today_revenue = float(today_install_revenue) + float(today_monthly_revenue)
        today_invoice_count = today_install_count + today_monthly_count

        # ---------- Revenue: all time ----------
        total_revenue = db.session.query(
            func.coalesce(func.sum(Invoice.total_amount), 0)
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.status == 'paid',
            Invoice.deleted_at.is_(None),
        ).scalar() or 0

        # ---------- Outstanding (unpaid + pending) ----------
        outstanding = db.session.query(
            func.coalesce(func.sum(Invoice.total_amount), 0)
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.status.in_(['unpaid', 'pending']),
            Invoice.deleted_at.is_(None),
        ).scalar() or 0

        outstanding_count = Invoice.query.filter(
            Invoice.isp_id == isp_id,
            Invoice.status.in_(['unpaid', 'pending']),
            Invoice.deleted_at.is_(None),
        ).count()

        # ---------- Overdue invoices ----------
        overdue = Invoice.query.filter(
            Invoice.isp_id == isp_id,
            Invoice.status.in_(['unpaid', 'pending']),
            Invoice.deleted_at.is_(None),
            Invoice.due_date < today,
        ).all()

        overdue_count = len(overdue)
        overdue_amount = float(sum(float(i.total_amount or 0) for i in overdue))

        # ---------- This month collection rate ----------
        this_month_billed = db.session.query(
            func.coalesce(func.sum(Invoice.total_amount), 0)
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.deleted_at.is_(None),
            Invoice.invoice_year == today.year,
            Invoice.invoice_month == today.month,
        ).scalar() or 0

        this_month_collected = db.session.query(
            func.coalesce(func.sum(Invoice.total_amount), 0)
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.deleted_at.is_(None),
            Invoice.invoice_year == today.year,
            Invoice.invoice_month == today.month,
            Invoice.status == 'paid',
        ).scalar() or 0

        collection_rate = 0
        if float(this_month_billed) > 0:
            collection_rate = round(
                (float(this_month_collected) / float(this_month_billed)) * 100, 1
            )

        # ---------- New customers this month ----------
        new_customers_this_month = Customer.query.filter(
            Customer.isp_id == isp_id,
            Customer.deleted_at.is_(None),
        ).filter(
            Customer.created_at >= datetime.combine(month_start, datetime.min.time())
        ).count()

        # ---------- Active vs Inactive ----------
        active = Customer.query.filter_by(
            isp_id=isp_id, status='active', deleted_at=None
        ).count()
        inactive = Customer.query.filter_by(
            isp_id=isp_id, status='inactive', deleted_at=None
        ).count()

        # ---------- Revenue last 6 months ----------
        revenue_by_month = []
        for i in range(5, -1, -1):
            y = today.year
            m = today.month - i
            while m <= 0:
                m += 12
                y -= 1

            month_total = db.session.query(
                func.coalesce(func.sum(Invoice.total_amount), 0)
            ).filter(
                Invoice.isp_id == isp_id,
                Invoice.deleted_at.is_(None),
                Invoice.status == 'paid',
                Invoice.invoice_year == y,
                Invoice.invoice_month == m,
            ).scalar() or 0

            revenue_by_month.append({
                'year': y,
                'month': m,
                'label': date(y, m, 1).strftime('%b %Y'),
                'amount': float(month_total),
            })

        return jsonify({
            'package_distribution': package_distribution,
            'today_revenue': today_revenue,
            'today_invoice_count': today_invoice_count,
            'today_install_revenue': float(today_install_revenue),
            'today_install_count': today_install_count,
            'today_monthly_revenue': float(today_monthly_revenue),
            'today_monthly_count': today_monthly_count,
            'total_revenue': float(total_revenue),
            'outstanding_amount': float(outstanding),
            'outstanding_count': outstanding_count,
            'overdue_count': overdue_count,
            'overdue_amount': overdue_amount,
            'this_month_billed': float(this_month_billed),
            'this_month_collected': float(this_month_collected),
            'collection_rate': collection_rate,
            'new_customers_this_month': new_customers_this_month,
            'active_customers': active,
            'inactive_customers': inactive,
            'revenue_by_month': revenue_by_month,
        }), 200

    except Exception as e:
        print(f"❌ Dashboard stats error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/isp/stats/customers
# ============================================================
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


# ============================================================
# GET /api/isp/router-config
# ============================================================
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

        decrypted_password = decrypt_password(isp.router_password)

        return jsonify({
            'router_host': isp.router_host,
            'router_username': isp.router_username,
            'router_port': isp.router_port,
            'router_password': decrypted_password,
            'company_name': isp.company_name,
            'max_customers': isp.max_customers
        }), 200

    except Exception as e:
        print(f"❌ Get router config error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# PUT /api/isp/update-router
# ============================================================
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