"""Complaints API Routes"""

from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import jwt_required, get_jwt_identity
from datetime import datetime, date
from io import BytesIO
import traceback
import uuid
import os

complaints_bp = Blueprint('complaints', __name__)


CABLE_SUBJECTS = [
    'Signal issue',
    'Fiber breakage',
    'Shifting',
    'New connection',
    'RC',
    'Setting',
    'Other',
]

INTERNET_SUBJECTS = [
    'wifi Signal issue',
    'Fiber breakage',
    'Fiber cut-off',
    'Shifting',
    'New connection',
    'Password/Info Changes',
    'RC',
    'Reconnection',
    'Setting',
    'Other',
]

COMPLAINT_MODES = [
    'Phone (WhatsApp)',
    'Phone (Call)',
    'Walk-in',
    'Email',
    'SMS',
    'Other',
]


def _get_isp_id():
    try:
        return int(get_jwt_identity())
    except (ValueError, TypeError):
        return None


# ============================================================
# GET /api/complaints/subjects?service_type=cable
# ============================================================
@complaints_bp.route('/subjects', methods=['GET'])
@jwt_required()
def get_subjects():
    service_type = (request.args.get('service_type') or 'cable').lower()
    subjects = CABLE_SUBJECTS if service_type == 'cable' else INTERNET_SUBJECTS
    return jsonify({
        'service_type': service_type,
        'subjects': subjects,
        'modes': COMPLAINT_MODES,
    }), 200


# ============================================================
# GET /api/complaints — list with filters
# ============================================================
@complaints_bp.route('', methods=['GET'])
@jwt_required()
def list_complaints():
    try:
        from app.models import Complaint

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)
        service_type = request.args.get('service_type')
        search = (request.args.get('search') or '').strip()
        page = request.args.get('page', 1, type=int)
        per_page = min(request.args.get('per_page', 100, type=int), 500)

        query = Complaint.query.filter_by(isp_id=isp_id, deleted_at=None)

        if year:
            query = query.filter(Complaint.complaint_year == year)
        if month:
            query = query.filter(Complaint.complaint_month == month)
        if service_type in ('cable', 'internet'):
            query = query.filter(Complaint.service_type == service_type)

        if search:
            like = f'%{search}%'
            from app.models import Customer
            query = query.outerjoin(Customer, Complaint.customer_id == Customer.id).filter(
                (Complaint.subject.ilike(like)) |
                (Complaint.description.ilike(like)) |
                (Customer.customer_name.ilike(like)) |
                (Customer.customer_id.ilike(like))
            )

        query = query.order_by(
            Complaint.complaint_date.desc(),
            Complaint.id.desc(),
        )
        paginated = query.paginate(page=page, per_page=per_page, error_out=False)

        return jsonify({
            'complaints': [c.to_dict() for c in paginated.items],
            'total': paginated.total,
            'page': page,
            'pages': paginated.pages,
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/complaints/months — folder summary
# ============================================================
@complaints_bp.route('/months', methods=['GET'])
@jwt_required()
def list_complaint_months():
    try:
        from app import db
        from app.models import Complaint
        from sqlalchemy import func

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        rows = db.session.query(
            Complaint.complaint_year,
            Complaint.complaint_month,
            func.count(Complaint.id),
        ).filter(
            Complaint.isp_id == isp_id,
            Complaint.deleted_at.is_(None),
        ).group_by(
            Complaint.complaint_year,
            Complaint.complaint_month,
        ).order_by(
            Complaint.complaint_year.desc(),
            Complaint.complaint_month.desc(),
        ).all()

        # Per-service breakdown
        type_rows = db.session.query(
            Complaint.complaint_year,
            Complaint.complaint_month,
            Complaint.service_type,
            func.count(Complaint.id),
        ).filter(
            Complaint.isp_id == isp_id,
            Complaint.deleted_at.is_(None),
        ).group_by(
            Complaint.complaint_year,
            Complaint.complaint_month,
            Complaint.service_type,
        ).all()

        type_map = {}
        for y, m, t, c in type_rows:
            type_map.setdefault((y, m), {})[t] = c

        months = []
        for y, m, count in rows:
            tm = type_map.get((y, m), {})
            months.append({
                'year': y,
                'month': m,
                'label': date(y, m, 1).strftime('%B %Y'),
                'short_label': date(y, m, 1).strftime('%b %Y'),
                'total': count,
                'cable': tm.get('cable', 0),
                'internet': tm.get('internet', 0),
            })

        return jsonify({
            'total_months': len(months),
            'months': months,
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/complaints/<id>
# ============================================================
@complaints_bp.route('/<int:complaint_id>', methods=['GET'])
@jwt_required()
def get_complaint(complaint_id):
    try:
        from app.models import Complaint
        isp_id = _get_isp_id()
        c = Complaint.query.filter_by(
            id=complaint_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not c:
            return jsonify({'error': 'Complaint not found'}), 404
        return jsonify(c.to_dict()), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/complaints — create
# ============================================================
@complaints_bp.route('', methods=['POST'])
@jwt_required()
def create_complaint():
    try:
        from app import db
        from app.models import Complaint

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        data = request.json or {}

        # Required fields
        required = ['service_type', 'subject', 'complaint_date']
        for field in required:
            if not data.get(field):
                return jsonify({'error': f'Missing required field: {field}'}), 400

        service_type = data['service_type'].lower()
        if service_type not in ('cable', 'internet'):
            return jsonify({'error': "service_type must be 'cable' or 'internet'"}), 400

        # Parse dates
        try:
            comp_date = datetime.strptime(data['complaint_date'], '%Y-%m-%d').date()
        except ValueError:
            return jsonify({'error': 'complaint_date must be YYYY-MM-DD'}), 400

        action_date = None
        if data.get('action_date'):
            try:
                action_date = datetime.strptime(data['action_date'], '%Y-%m-%d').date()
            except ValueError:
                return jsonify({'error': 'action_date must be YYYY-MM-DD'}), 400

        complaint = Complaint(
            uuid=str(uuid.uuid4()),
            isp_id=isp_id,
            service_type=service_type,
            complaint_mode=data.get('complaint_mode') or 'Phone (WhatsApp)',
            subject=(data.get('subject') or '').strip(),
            description=data.get('description') or None,
            complaint_date=comp_date,
            complaint_year=comp_date.year,
            complaint_month=comp_date.month,
            action_date=action_date,
            action_notes=data.get('action_notes') or None,
            customer_id=data.get('customer_id') or None,
            logged_by=isp_id,
        )

        db.session.add(complaint)
        db.session.commit()

        return jsonify({
            'message': 'Complaint recorded',
            'complaint': complaint.to_dict(),
        }), 201

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# PUT /api/complaints/<id> — update
# ============================================================
@complaints_bp.route('/<int:complaint_id>', methods=['PUT'])
@jwt_required()

def update_complaint(complaint_id):
    try:
        from app import db
        from app.models import Complaint, ISP

        isp_id = _get_isp_id()
        c = Complaint.query.filter_by(
            id=complaint_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not c:
            return jsonify({'error': 'Complaint not found'}), 404

        data = request.json or {}
        was_resolved = c.action_date is not None  

        if 'service_type' in data:
            st = data['service_type'].lower()
            if st not in ('cable', 'internet'):
                return jsonify({'error': 'Invalid service_type'}), 400
            c.service_type = st

        if 'complaint_mode' in data and data['complaint_mode']:
            c.complaint_mode = data['complaint_mode']

        if 'subject' in data and data['subject']:
            c.subject = data['subject'].strip()

        if 'description' in data:
            c.description = data['description'] or None

        if 'complaint_date' in data and data['complaint_date']:
            try:
                d = datetime.strptime(data['complaint_date'], '%Y-%m-%d').date()
            except ValueError:
                return jsonify({'error': 'complaint_date must be YYYY-MM-DD'}), 400
            c.complaint_date = d
            c.complaint_year = d.year
            c.complaint_month = d.month

        if 'action_date' in data:
            if data['action_date']:
                try:
                    c.action_date = datetime.strptime(data['action_date'], '%Y-%m-%d').date()
                except ValueError:
                    return jsonify({'error': 'action_date must be YYYY-MM-DD'}), 400
            else:
                c.action_date = None

        if 'action_notes' in data:
            c.action_notes = data['action_notes'] or None

        if 'customer_id' in data:
            c.customer_id = data['customer_id'] or None

        c.updated_at = datetime.utcnow()
        db.session.commit()

        email_result = None
        now_resolved = c.action_date is not None
        if now_resolved and not was_resolved:
            isp = ISP.query.get(isp_id)
            email_result = _send_customer_resolution_email(c, isp)

        payload = {
            'message': 'Complaint updated',
            'complaint': c.to_dict(),
        }
        if email_result is not None:
            payload['customer_email'] = email_result

        return jsonify(payload), 200

        return jsonify({
            'message': 'Complaint updated',
            'complaint': c.to_dict(),
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# DELETE /api/complaints/<id>
# ============================================================
@complaints_bp.route('/<int:complaint_id>', methods=['DELETE'])
@jwt_required()
def delete_complaint(complaint_id):
    try:
        from app import db
        from app.models import Complaint

        isp_id = _get_isp_id()
        c = Complaint.query.filter_by(
            id=complaint_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not c:
            return jsonify({'error': 'Complaint not found'}), 404
       
        c.deleted_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'message': 'Complaint deleted'}), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500



# ============================================================
# Customer "complaint resolved" email
# ============================================================
def _send_customer_resolution_email(complaint, isp):
    """
    Send a 'your complaint is resolved' email to the customer.
    Returns dict: {sent: bool, reason: str, to: str|None}
    Never raises — failures are logged and swallowed.
    """
    try:
        from app.services.email_service import send_report_email
    except Exception as e:
        print(f'[complaint-email] email_service import failed: {e}')
        return {'sent': False, 'reason': 'email_service unavailable', 'to': None}

    # Resolve customer + email
    customer = complaint.customer
    if not customer:
        return {'sent': False, 'reason': 'no linked customer', 'to': None}

    to_email = (getattr(customer, 'email', None) or '').strip()
    if not to_email:
        return {'sent': False, 'reason': 'customer has no email', 'to': None}

    company = (isp.company_name if isp else 'ISP')
    cust_name = customer.customer_name or 'Customer'
    comp_date_str = (
        complaint.complaint_date.strftime('%d %B %Y')
        if complaint.complaint_date else ''
    )
    action_date_str = (
        complaint.action_date.strftime('%d %B %Y')
        if complaint.action_date else ''
    )
    ref_no = f"CMP-{complaint.id:05d}"

    subject = f"Your complaint has been resolved — Ref {ref_no} — {company}"

    body_html = f"""
    <html>
    <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
        <h2 style="color: #1976d2;">Complaint Resolved</h2>
        <p>Dear {cust_name},</p>

        <p>We're writing to let you know that your complaint has been
        <strong>resolved</strong>. Details below:</p>

        <table cellpadding="6" cellspacing="0"
               style="border-collapse: collapse; border: 1px solid #ddd; margin: 12px 0;">
            <tr>
                <td style="background:#f5f5f5; font-weight:600;">Reference</td>
                <td>{ref_no}</td>
            </tr>
            <tr>
                <td style="background:#f5f5f5; font-weight:600;">Service</td>
                <td>{complaint.service_type.title()}</td>
            </tr>
            <tr>
                <td style="background:#f5f5f5; font-weight:600;">Subject</td>
                <td>{complaint.subject or ''}</td>
            </tr>
            <tr>
                <td style="background:#f5f5f5; font-weight:600;">Complaint date</td>
                <td>{comp_date_str}</td>
            </tr>
            <tr>
                <td style="background:#f5f5f5; font-weight:600;">Action taken on</td>
                <td>{action_date_str}</td>
            </tr>
        </table>

        <p>If you are still experiencing issues, please reply to this email
        or contact our support team.</p>

        <p>Thank you for your patience.</p>

        <p style="color: #999; font-size: 12px; margin-top: 30px;">
            Automated message from {company}.
        </p>
    </body>
    </html>
    """

    try:
        result = send_report_email(
            to_emails=to_email,
            subject=subject,
            body_html=body_html,
            isp=isp,
        )
        if result.get('success'):
            return {'sent': True, 'reason': 'ok', 'to': to_email}
        return {'sent': False, 'reason': result.get('error') or 'send failed', 'to': to_email}
    except Exception as e:
        print(f'[complaint-email] send failed: {e}')
        return {'sent': False, 'reason': str(e), 'to': to_email}
# ============================================================
# POST /api/complaints/<id>/resend-resolution-email
# Manually re-send the "resolved" email to the customer.
# ============================================================
@complaints_bp.route('/<int:complaint_id>/resend-resolution-email', methods=['POST'])
@jwt_required()
def resend_resolution_email(complaint_id):
    try:
        from app.models import Complaint, ISP

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        c = Complaint.query.filter_by(
            id=complaint_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not c:
            return jsonify({'error': 'Complaint not found'}), 404

        if not c.action_date:
            return jsonify({
                'error': 'Complaint has no action date — mark it resolved first.'
            }), 400

        if not c.customer:
            return jsonify({'error': 'No customer linked to this complaint.'}), 400

        isp = ISP.query.get(isp_id)
        result = _send_customer_resolution_email(c, isp)

        if result.get('sent'):
            return jsonify({
                'message': f"Resolution email resent to {result['to']}",
                'result': result,
            }), 200

        return jsonify({
            'error': f"Could not send: {result.get('reason')}",
            'result': result,
        }), 400

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
# ============================================================
# Excel builder (used by both download and email endpoints)
# ============================================================
def _build_complaints_excel(isp_id, year, month):
    """
    Build the two-sheet Excel: Sheet 'Cable' + Sheet 'Internet'.
    Numbering restarts at 1 on each sheet.
    """
    from openpyxl import Workbook
    from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
    from app.models import Complaint, ISP

    isp = ISP.query.get(isp_id)
    company = (isp.company_name if isp else 'SKD')

    complaints = Complaint.query.filter_by(
        isp_id=isp_id,
        complaint_year=year,
        complaint_month=month,
        deleted_at=None,
    ).order_by(Complaint.complaint_date, Complaint.id).all()

    cable = [c for c in complaints if c.service_type == 'cable']
    internet = [c for c in complaints if c.service_type == 'internet']

    wb = Workbook()

    title_font = Font(bold=True, size=12)
    header_font = Font(bold=True, size=10)
    header_fill = PatternFill(start_color='D9E1F2', end_color='D9E1F2', fill_type='solid')
    center_align = Alignment(horizontal='center', vertical='center', wrap_text=True)
    left_align = Alignment(horizontal='left', vertical='center')
    thin = Side(border_style='thin', color='999999')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    def write_sheet(ws, title, rows):
        # Row 1: Operator title
        ws.cell(row=1, column=1, value=title).font = title_font

        # Row 2: Headers
        headers = [
            'Sl.No',
            'Date of Complaint Received',
            'Complaint Received mode',
            'Subject of Complaint',
            'Customer',
            'Date of Action Taken',
        ]
        for col, h in enumerate(headers, start=1):
            c = ws.cell(row=2, column=col, value=h)
            c.font = header_font
            c.fill = header_fill
            c.alignment = center_align
            c.border = border

        # Rows 3+
        for i, comp in enumerate(rows, start=1):
            r = 2 + i
            ws.cell(row=r, column=1, value=i).border = border
            ws.cell(row=r, column=2,
                    value=comp.complaint_date.strftime('%d.%m.%Y') if comp.complaint_date else ''
                    ).border = border
            ws.cell(row=r, column=3, value=comp.complaint_mode or '').border = border
            ws.cell(row=r, column=4, value=comp.subject or '').border = border

            cust_name = ''
            if comp.customer:
                cust_name = f"{comp.customer.customer_name} ({comp.customer.customer_id})"
            ws.cell(row=r, column=5, value=cust_name).border = border

            ws.cell(row=r, column=6,
                    value=comp.action_date.strftime('%d.%m.%Y') if comp.action_date else ''
                    ).border = border

            ws.cell(row=r, column=1).alignment = center_align
            ws.cell(row=r, column=2).alignment = center_align
            ws.cell(row=r, column=3).alignment = left_align
            ws.cell(row=r, column=4).alignment = left_align
            ws.cell(row=r, column=5).alignment = left_align
            ws.cell(row=r, column=6).alignment = center_align

        widths = [8, 26, 24, 32, 36, 24]
        for i, w in enumerate(widths, start=1):
            from openpyxl.utils import get_column_letter
            ws.column_dimensions[get_column_letter(i)].width = w

    ws1 = wb.active
    ws1.title = 'Cable'
    write_sheet(ws1, f'{company} — Cable Complaints', cable)

    ws2 = wb.create_sheet('Internet')
    write_sheet(ws2, f'{company} — Internet Complaints', internet)

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf.getvalue(), len(cable), len(internet)


# ============================================================
# GET /api/complaints/export-excel?year=&month=
# ============================================================
@complaints_bp.route('/export-excel', methods=['GET'])
@jwt_required()
def export_complaints_excel():
    try:
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)
        if not year or not month:
            return jsonify({'error': 'year and month are required'}), 400

        xlsx_bytes, cable_count, internet_count = _build_complaints_excel(isp_id, year, month)

        filename = f"Complaints_{year}_{month:02d}.xlsx"
        return send_file(
            BytesIO(xlsx_bytes),
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/complaints/email?year=&month=
# ============================================================
@complaints_bp.route('/email', methods=['POST'])
@jwt_required()
def email_complaints():
    try:
        from app.services.email_service import send_report_email
        from app.models import ISP

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        data = request.json or {}
        year = data.get('year') or request.args.get('year', type=int)
        month = data.get('month') or request.args.get('month', type=int)
        if not year or not month:
            return jsonify({'error': 'year and month are required'}), 400

        recipients = data.get('recipients') or os.environ.get('REPORT_EMAIL_RECIPIENTS', '')
        if not recipients:
            return jsonify({
                'error': 'No recipients. Set REPORT_EMAIL_RECIPIENTS in .env or pass "recipients".'
            }), 400

        xlsx_bytes, cable_count, internet_count = _build_complaints_excel(isp_id, year, month)

        isp = ISP.query.get(isp_id)
        company = (isp.company_name if isp else 'ISP')
        from datetime import date as _date
        label = _date(year, month, 1).strftime('%B %Y')

        subject = f"Complaints Report — {label} — {company}"
        body_html = f"""
        <html>
        <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
            <h2 style="color: #0288d1;">Complaints Report — {label}</h2>
            <p>Dear Team,</p>
            <p>Please find attached the monthly complaint log for <strong>{label}</strong>.</p>
            <ul>
                <li><strong>Cable complaints:</strong> {cable_count}</li>
                <li><strong>Internet complaints:</strong> {internet_count}</li>
            </ul>
            <p>The attached Excel contains two sheets — Cable and Internet — with the
            complaint log format required by BICMA.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                Automated email from {company}'s billing system.
            </p>
        </body>
        </html>
        """

        filename = f"Complaints_{year}_{month:02d}.xlsx"
        result = send_report_email(
            to_emails=recipients,
            subject=subject,
            body_html=body_html,
            xlsx_bytes=xlsx_bytes,
            filename=filename,
            isp=isp,
        )

        if result.get('success'):
            return jsonify({
                'message': result.get('message'),
                'sent_to': recipients,
                'cable_count': cable_count,
                'internet_count': internet_count,
            }), 200
        return jsonify({'error': result.get('error')}), 500

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500