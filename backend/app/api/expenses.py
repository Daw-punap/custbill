"""Expense Management API Routes"""

from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import jwt_required, get_jwt_identity
from datetime import datetime, date
from decimal import Decimal
from io import BytesIO
import traceback
import uuid
import pandas as pd

expenses_bp = Blueprint('expenses', __name__)


def _get_isp_id():
    try:
        return int(get_jwt_identity())
    except (ValueError, TypeError):
        return None


# ============================================================
# Categories — returned by a helper endpoint so the frontend
# and the reports agree on the same list
# ============================================================
EXPENSE_CATEGORIES = [
    'bandwidth',
    'salaries',
    'equipment',
    'rent',
    'utilities',
    'marketing',
    'maintenance',
    'taxes',
    'misc',
]


# ============================================================
# GET /api/expenses/categories
# ============================================================
@expenses_bp.route('/categories', methods=['GET'])
@jwt_required()
def get_categories():
    """Return the list of expense categories."""
    return jsonify({'categories': EXPENSE_CATEGORIES}), 200


# ============================================================
# GET /api/expenses — list with filters
#   ?year=2026&month=10&category=bandwidth&status=paid
#   &search=...&page=1&per_page=50
# ============================================================
@expenses_bp.route('', methods=['GET'])
@jwt_required()
def list_expenses():
    try:
        from app.models import Expense

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)
        category = request.args.get('category')
        status = request.args.get('status')
        search = (request.args.get('search') or '').strip()
        page = request.args.get('page', 1, type=int)
        per_page = min(request.args.get('per_page', 50, type=int), 200)

        query = Expense.query.filter_by(isp_id=isp_id, deleted_at=None)

        if year:
            query = query.filter(Expense.expense_year == year)
        if month:
            query = query.filter(Expense.expense_month == month)
        if category:
            query = query.filter(Expense.category == category)
        if status:
            query = query.filter(Expense.status == status)

        if search:
            like = f'%{search}%'
            query = query.filter(
                (Expense.vendor.ilike(like)) |
                (Expense.description.ilike(like)) |
                (Expense.payment_reference.ilike(like))
            )

        query = query.order_by(Expense.expense_date.desc(), Expense.id.desc())
        paginated = query.paginate(page=page, per_page=per_page, error_out=False)

        # Summary of the filtered set
        total_amount = sum(
            float(e.amount or 0) for e in query.all()
        )

        return jsonify({
            'expenses': [e.to_dict() for e in paginated.items],
            'total': paginated.total,
            'page': page,
            'pages': paginated.pages,
            'filtered_total_amount': round(total_amount, 2),
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/expenses/<id>
# ============================================================
@expenses_bp.route('/<int:expense_id>', methods=['GET'])
@jwt_required()
def get_expense(expense_id):
    try:
        from app.models import Expense

        isp_id = _get_isp_id()
        exp = Expense.query.filter_by(
            id=expense_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not exp:
            return jsonify({'error': 'Expense not found'}), 404
        return jsonify(exp.to_dict()), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/expenses — create
# ============================================================
@expenses_bp.route('', methods=['POST'])
@jwt_required()
def create_expense():
    try:
        from app import db
        from app.models import Expense

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        data = request.json or {}

        # Required fields
        required = ['expense_date', 'category', 'amount']
        for field in required:
            if not data.get(field):
                return jsonify({'error': f'Missing required field: {field}'}), 400

        # Parse date
        try:
            exp_date = datetime.strptime(data['expense_date'], '%Y-%m-%d').date()
        except ValueError:
            return jsonify({'error': 'expense_date must be YYYY-MM-DD'}), 400

        # Parse amount
        try:
            amount = Decimal(str(data['amount']))
        except Exception:
            return jsonify({'error': 'amount must be a number'}), 400
        if amount <= 0:
            return jsonify({'error': 'amount must be greater than 0'}), 400

        # Validate category
        category = (data.get('category') or '').strip().lower()
        if category not in EXPENSE_CATEGORIES:
            return jsonify({
                'error': f'Invalid category. Must be one of: {", ".join(EXPENSE_CATEGORIES)}'
            }), 400

        status = (data.get('status') or 'paid').lower()
        if status not in ('pending', 'paid', 'cancelled'):
            return jsonify({'error': 'Invalid status'}), 400

        # paid_date defaults to expense_date if status is paid
        paid_date = None
        if data.get('paid_date'):
            try:
                paid_date = datetime.strptime(data['paid_date'], '%Y-%m-%d').date()
            except ValueError:
                return jsonify({'error': 'paid_date must be YYYY-MM-DD'}), 400
        elif status == 'paid':
            paid_date = exp_date

        expense = Expense(
            uuid=str(uuid.uuid4()),
            isp_id=isp_id,
            expense_date=exp_date,
            expense_year=exp_date.year,
            expense_month=exp_date.month,
            category=category,
            subcategory=data.get('subcategory') or None,
            vendor=data.get('vendor') or None,
            description=data.get('description') or None,
            amount=amount,
            currency=data.get('currency') or 'BTN',
            payment_method=data.get('payment_method') or None,
            payment_reference=data.get('payment_reference') or None,
            paid_date=paid_date,
            attachment_url=data.get('attachment_url') or None,
            status=status,
            created_by=isp_id,
        )

        db.session.add(expense)
        db.session.commit()

        return jsonify({
            'message': 'Expense created',
            'expense': expense.to_dict(),
        }), 201

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# PUT /api/expenses/<id> — update
# ============================================================
@expenses_bp.route('/<int:expense_id>', methods=['PUT'])
@jwt_required()
def update_expense(expense_id):
    try:
        from app import db
        from app.models import Expense

        isp_id = _get_isp_id()
        exp = Expense.query.filter_by(
            id=expense_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not exp:
            return jsonify({'error': 'Expense not found'}), 404

        data = request.json or {}

        # expense_date
        if 'expense_date' in data and data['expense_date']:
            try:
                exp_date = datetime.strptime(data['expense_date'], '%Y-%m-%d').date()
            except ValueError:
                return jsonify({'error': 'expense_date must be YYYY-MM-DD'}), 400
            exp.expense_date = exp_date
            exp.expense_year = exp_date.year
            exp.expense_month = exp_date.month

        # category
        if 'category' in data and data['category']:
            cat = data['category'].strip().lower()
            if cat not in EXPENSE_CATEGORIES:
                return jsonify({'error': 'Invalid category'}), 400
            exp.category = cat

        # amount
        if 'amount' in data:
            try:
                amount = Decimal(str(data['amount']))
            except Exception:
                return jsonify({'error': 'amount must be a number'}), 400
            if amount <= 0:
                return jsonify({'error': 'amount must be greater than 0'}), 400
            exp.amount = amount

        # status
        if 'status' in data and data['status']:
            status = data['status'].lower()
            if status not in ('pending', 'paid', 'cancelled'):
                return jsonify({'error': 'Invalid status'}), 400
            exp.status = status

        # Optional strings
        for field in ['subcategory', 'vendor', 'description',
                      'payment_method', 'payment_reference',
                      'attachment_url', 'currency']:
            if field in data:
                val = data[field]
                setattr(exp, field, val if val else None)

        # paid_date
        if 'paid_date' in data:
            if data['paid_date']:
                try:
                    exp.paid_date = datetime.strptime(data['paid_date'], '%Y-%m-%d').date()
                except ValueError:
                    return jsonify({'error': 'paid_date must be YYYY-MM-DD'}), 400
            else:
                exp.paid_date = None

        exp.updated_at = datetime.utcnow()
        db.session.commit()

        return jsonify({
            'message': 'Expense updated',
            'expense': exp.to_dict(),
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# DELETE /api/expenses/<id> — soft delete
# ============================================================
@expenses_bp.route('/<int:expense_id>', methods=['DELETE'])
@jwt_required()
def delete_expense(expense_id):
    try:
        from app import db
        from app.models import Expense

        isp_id = _get_isp_id()
        exp = Expense.query.filter_by(
            id=expense_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not exp:
            return jsonify({'error': 'Expense not found'}), 404

        exp.deleted_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'message': 'Expense deleted'}), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/expenses/summary?year=2026&month=10
# ============================================================
@expenses_bp.route('/summary', methods=['GET'])
@jwt_required()
def expense_summary():
    """Total + per-category breakdown for a period."""
    try:
        from app.models import Expense
        from sqlalchemy import func

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)

        query = Expense.query.filter_by(isp_id=isp_id, deleted_at=None)
        if year:
            query = query.filter(Expense.expense_year == year)
        if month:
            query = query.filter(Expense.expense_month == month)

        expenses = query.all()
        total = sum(float(e.amount or 0) for e in expenses)

        by_cat = {}
        for e in expenses:
            c = e.category or 'misc'
            if c not in by_cat:
                by_cat[c] = {'category': c, 'count': 0, 'total': 0.0}
            by_cat[c]['count'] += 1
            by_cat[c]['total'] += float(e.amount or 0)

        return jsonify({
            'period': {
                'year': year,
                'month': month,
            },
            'total': round(total, 2),
            'count': len(expenses),
            'by_category': sorted(
                [{'category': k, 'count': v['count'], 'total': round(v['total'], 2)}
                 for k, v in by_cat.items()],
                key=lambda x: x['total'],
                reverse=True,
            ),
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/expenses/export-excel — export filtered list
# ============================================================
@expenses_bp.route('/export-excel', methods=['GET'])
@jwt_required()
def export_expenses_excel():
    try:
        from app.models import Expense

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)
        category = request.args.get('category')

        query = Expense.query.filter_by(isp_id=isp_id, deleted_at=None)
        if year:
            query = query.filter(Expense.expense_year == year)
        if month:
            query = query.filter(Expense.expense_month == month)
        if category:
            query = query.filter(Expense.category == category)

        expenses = query.order_by(Expense.expense_date.desc()).all()

        if not expenses:
            return jsonify({'error': 'No expenses found for the filter'}), 404

        rows = [{
            'Date': e.expense_date.isoformat() if e.expense_date else '',
            'Year': e.expense_year,
            'Month': e.expense_month,
            'Category': e.category,
            'Subcategory': e.subcategory or '',
            'Vendor': e.vendor or '',
            'Description': e.description or '',
            'Amount': float(e.amount or 0),
            'Currency': e.currency,
            'Status': e.status,
            'Payment Method': e.payment_method or '',
            'Reference': e.payment_reference or '',
            'Paid Date': e.paid_date.isoformat() if e.paid_date else '',
        } for e in expenses]

        df = pd.DataFrame(rows)
        output = BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, sheet_name='Expenses', index=False)
            worksheet = writer.sheets['Expenses']
            for col in worksheet.columns:
                max_len = max((len(str(c.value)) for c in col if c.value is not None), default=10)
                worksheet.column_dimensions[col[0].column_letter].width = min(max_len + 2, 50)

        output.seek(0)
        fname = f"Expenses_{year or 'all'}"
        if month:
            fname += f"_{month:02d}"
        fname += f"_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"

        return send_file(
            output,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=fname,
        )

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500