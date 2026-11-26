"""Invoice API Routes"""

from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import Invoice, Customer, ISP
from app.services.billing_service import (
    generate_invoice,
    generate_bulk_monthly,
    build_receipt_number,
    _default_billing_target,
)
from datetime import datetime, date
from decimal import Decimal
from io import BytesIO
import traceback

invoices_bp = Blueprint('invoices', __name__)


def _get_isp_id():
    try:
        return int(get_jwt_identity())
    except (ValueError, TypeError):
        return None


# ============================================================
# GET /api/invoices — list with filters
# ============================================================
@invoices_bp.route('', methods=['GET'])
@jwt_required()
def list_invoices():
    try:
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        status = request.args.get('status')
        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)
        customer_id = request.args.get('customer_id', type=int)
        search = (request.args.get('search') or '').strip()
        page = request.args.get('page', 1, type=int)
        per_page = min(request.args.get('per_page', 50, type=int), 200)

        query = Invoice.query.filter_by(isp_id=isp_id, deleted_at=None)

        if status:
            query = query.filter(Invoice.status == status)
        if year:
            query = query.filter(Invoice.invoice_year == year)
        if month:
            query = query.filter(Invoice.invoice_month == month)
        if customer_id:
            query = query.filter(Invoice.customer_id == customer_id)

        if search:
            like = f'%{search}%'
            query = query.join(Customer, Invoice.customer_id == Customer.id).filter(
                (Invoice.invoice_number.ilike(like)) |
                (Customer.customer_name.ilike(like)) |
                (Customer.customer_id.ilike(like))
            )

        query = query.order_by(Invoice.issued_date.desc(), Invoice.id.desc())
        paginated = query.paginate(page=page, per_page=per_page, error_out=False)

        return jsonify({
            'total': paginated.total,
            'page': page,
            'pages': paginated.pages,
            'invoices': [i.to_dict() for i in paginated.items],
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/invoices/months — summary of invoices by month
# ============================================================
@invoices_bp.route('/months', methods=['GET'])
@jwt_required()
def list_invoice_months():
    """
    Return a summary of every month that has invoices, newest first.
    Each entry: year, month, label, total, paid, unpaid, pending, cancelled, total_amount.
    """
    try:
        from app import db
        from sqlalchemy import func

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        rows = db.session.query(
            Invoice.invoice_year,
            Invoice.invoice_month,
            func.count(Invoice.id),
            func.sum(Invoice.total_amount),
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.deleted_at.is_(None),
        ).group_by(
            Invoice.invoice_year,
            Invoice.invoice_month,
        ).order_by(
            Invoice.invoice_year.desc(),
            Invoice.invoice_month.desc(),
        ).all()

        status_rows = db.session.query(
            Invoice.invoice_year,
            Invoice.invoice_month,
            Invoice.status,
            func.count(Invoice.id),
        ).filter(
            Invoice.isp_id == isp_id,
            Invoice.deleted_at.is_(None),
        ).group_by(
            Invoice.invoice_year,
            Invoice.invoice_month,
            Invoice.status,
        ).all()

        status_map = {}
        for y, m, st, cnt in status_rows:
            key = (y, m)
            status_map.setdefault(key, {})[st] = cnt

        months = []
        for y, m, count, amount in rows:
            sm = status_map.get((y, m), {})
            months.append({
                'year': y,
                'month': m,
                'label': date(y, m, 1).strftime('%B %Y'),
                'short_label': date(y, m, 1).strftime('%b %Y'),
                'total': count,
                'paid': sm.get('paid', 0),
                'unpaid': sm.get('unpaid', 0),
                'pending': sm.get('pending', 0),
                'cancelled': sm.get('cancelled', 0),
                'total_amount': float(amount or 0),
            })

        default_year, default_month = _default_billing_target()

        return jsonify({
            'total_months': len(months),
            'months': months,
            'default_target': {
                'year': default_year,
                'month': default_month,
            },
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/invoices/<id>
# ============================================================
@invoices_bp.route('/<int:invoice_id>', methods=['GET'])
@jwt_required()
def get_invoice(invoice_id):
    try:
        isp_id = _get_isp_id()
        inv = Invoice.query.filter_by(
            id=invoice_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not inv:
            return jsonify({'error': 'Invoice not found'}), 404
        return jsonify(inv.to_dict()), 200
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/invoices/generate/<customer_id>
# ============================================================
@invoices_bp.route('/generate/<int:customer_id>', methods=['POST'])
@jwt_required()
def generate_single(customer_id):
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        customer = Customer.query.filter_by(
            id=customer_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not customer:
            return jsonify({'error': 'Customer not found'}), 404

        data = request.json or {}
        bill_type = (data.get('bill_type') or 'monthly').strip()
        if bill_type not in ('installation', 'monthly'):
            return jsonify({'error': "bill_type must be 'installation' or 'monthly'"}), 400

        try:
            other_charges = Decimal(str(data.get('other_charges', 0) or 0))
        except Exception:
            return jsonify({'error': 'other_charges must be a number'}), 400

        invoice, err = generate_invoice(
            db, isp_id, customer,
            bill_type=bill_type,
            other_charges=other_charges,
            other_reason=data.get('other_reason'),
            notes=data.get('notes'),
        )
        if err:
            return jsonify({'error': err}), 400

        db.session.commit()
        return jsonify({
            'message': 'Invoice generated',
            'invoice': invoice.to_dict(),
        }), 201

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/invoices/generate-bulk
# ============================================================
@invoices_bp.route('/generate-bulk', methods=['POST'])
@jwt_required()
def generate_bulk():
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        data = request.json or {}
        customer_ids = data.get('customer_ids')
        target_year = data.get('year')
        target_month = data.get('month')

        if (target_year is None) != (target_month is None):
            return jsonify({'error': 'Provide both year and month, or neither'}), 400

        result = generate_bulk_monthly(
            db, isp_id, customer_ids,
            target_year=target_year,
            target_month=target_month,
        )

        if result is None:
            result = {
                'generated': 0,
                'skipped_existing': 0,
                'error_count': 1,
                'errors_sample': [{'error': 'generate_bulk_monthly returned None'}],
            }

        return jsonify(result), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Bulk generation error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/invoices/<id>/mark-paid
# ============================================================
@invoices_bp.route('/<int:invoice_id>/mark-paid', methods=['POST'])
@jwt_required()
def mark_paid(invoice_id):
    try:
        from app import db
        isp_id = _get_isp_id()
        inv = Invoice.query.filter_by(
            id=invoice_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not inv:
            return jsonify({'error': 'Invoice not found'}), 404
        if inv.status == 'paid':
            return jsonify({'error': 'Invoice already paid'}), 400

        data = request.json or {}

        inv.status = 'paid'
        inv.payment_method = data.get('payment_method', 'cash')
        inv.payment_reference = data.get('payment_reference')

        paid_date_str = data.get('paid_date')
        if paid_date_str:
            try:
                inv.paid_date = datetime.strptime(paid_date_str, '%Y-%m-%d').date()
            except ValueError:
                inv.paid_date = date.today()
        else:
            inv.paid_date = date.today()

        if not inv.receipt_number:
            inv.receipt_number = build_receipt_number(inv.id)
            inv.receipt_issued_at = datetime.utcnow()

        if data.get('notes'):
            existing = inv.notes or ''
            new_note = f'[{date.today().isoformat()}] Payment: {data["notes"]}'
            inv.notes = (existing + '\n' + new_note).strip() if existing else new_note

        inv.updated_at = datetime.utcnow()

        cust = Customer.query.get(inv.customer_id)
        if cust and data.get('update_customer_status', True):
            cust.payment_status = 'paid'

        db.session.commit()

        router_result = None
        if data.get('push_to_router', True) and cust:
            try:
                router_result = _push_customer_to_router_inline(isp_id, cust)
            except Exception as e:
                print(f"⚠️ Router push after paid failed: {e}")
                router_result = {'success': False, 'error': str(e)}

        email_result = None
        if data.get('send_email', True) and cust:
            try:
                from app.services.email_service import send_receipt_email
                pdf_bytes = render_receipt_pdf(inv, ISP.query.get(isp_id))
                email_result = send_receipt_email(cust, inv, pdf_bytes)
                print(f"📧 Email result: {email_result}")
            except Exception as e:
                print(f"⚠️ Email send after paid failed: {e}")
                email_result = {'success': False, 'error': str(e)}

        return jsonify({
            'message': 'Invoice marked paid',
            'invoice': inv.to_dict(),
            'receipt_number': inv.receipt_number,
            'router_result': router_result,
            'email_result': email_result,
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/invoices/<id>/adjust
# Soft-delete the old invoice and generate a replacement with
# an adjusted amount (add or cut). The adjustment is carried
# in `other_charges` on the new invoice, with `other_reason`
# capturing the note. All snapshot fields (bandwidth, mbps,
# rate) are copied from the source invoice so the customer's
# package does NOT need to be re-resolved.
# ============================================================
@invoices_bp.route('/<int:invoice_id>/adjust', methods=['POST'])
@jwt_required()
def adjust_invoice(invoice_id):
    try:
        from app import db
        from decimal import Decimal

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        old_inv = Invoice.query.filter_by(
            id=invoice_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not old_inv:
            return jsonify({'error': 'Invoice not found'}), 404

        data = request.json or {}

        # --- Parse adjustment amount ---
        try:
            adjustment = Decimal(str(data.get('adjustment_amount', 0)))
        except Exception:
            return jsonify({'error': 'adjustment_amount must be a number'}), 400

        if adjustment == 0:
            return jsonify({'error': 'adjustment_amount cannot be zero'}), 400

        reason = (data.get('reason') or '').strip() or 'Bill adjustment'
        note = (data.get('notes') or '').strip()
        admin_note = f'{reason}' + (f' — {note}' if note else '')

        # --- Recompute amounts, preserving snapshot fields ---
        # We reuse calculate_amounts so GST/install semantics stay identical,
        # then add the adjustment as `other_charges`.
        from app.models import Package
        from app.services.billing_service import (
            calculate_amounts, build_invoice_number, _next_month, DUE_DAY,
        )
        from datetime import date, datetime as _dt
        import uuid

        cust = Customer.query.get(old_inv.customer_id)
        if not cust:
            return jsonify({'error': 'Customer not found'}), 404

        # Build a lightweight package-like object from the snapshot so the
        # existing calculate_amounts() logic produces the SAME base charges
        # as the source invoice (bandwidth/mbps/rate never re-resolved).
        class _SnapshotPkg:
            pass
        pkg_snapshot = _SnapshotPkg()
        pkg_snapshot.rate_method = old_inv.rate_method
        pkg_snapshot.rate_value = old_inv.rate_value
        pkg_snapshot.bandwidth = old_inv.bandwidth_snapshot or ''
        pkg_snapshot.installation_fee = old_inv.installation_fee

        try:
            amounts = calculate_amounts(pkg_snapshot, old_inv.bill_type, adjustment)
        except Exception as e:
            return jsonify({'error': f'Amount calculation failed: {e}'}), 400

        # --- Build the replacement invoice ---
        new_invoice_number = build_invoice_number(
            old_inv.vlan_number, old_inv.invoice_year, old_inv.invoice_month
        )

        # Guard: an *undeleted* invoice with the same number shouldn't exist
        # (we're about to delete the old one, so this is just a safety net).
        clash = Invoice.query.filter_by(
            isp_id=isp_id,
            invoice_number=new_invoice_number,
            deleted_at=None,
        ).first()
        if clash and clash.id != old_inv.id:
            return jsonify({'error': f'Another live invoice {new_invoice_number} exists'}), 409

        # Keep the same due date / issue date / bill_type as the source
        replacement = Invoice(
            uuid=str(uuid.uuid4()),
            isp_id=isp_id,
            customer_id=old_inv.customer_id,
            invoice_number=new_invoice_number,
            vlan_number=old_inv.vlan_number,
            invoice_year=old_inv.invoice_year,
            invoice_month=old_inv.invoice_month,
            bill_type=old_inv.bill_type,
            bandwidth_snapshot=old_inv.bandwidth_snapshot,
            rate_method=old_inv.rate_method,
            rate_value=old_inv.rate_value,
            mbps=old_inv.mbps,
            monthly_charge=old_inv.monthly_charge,
            gst_rate=old_inv.gst_rate,
            gst_amount=old_inv.gst_amount,
            installation_fee=old_inv.installation_fee,
            other_charges=amounts['other_charges'],
            other_reason=admin_note,
            total_amount=amounts['total_amount'],
            currency=old_inv.currency,
            status='unpaid',
            issued_date=old_inv.issued_date,
            due_date=old_inv.due_date,
            notes=(
                (old_inv.notes + '\n' if old_inv.notes else '')
                + f'[Adjusted on {date.today().isoformat()}] '
                  f'{"+" if adjustment > 0 else ""}{adjustment} — {admin_note}'
            ),
            created_at=_dt.utcnow(),
            updated_at=_dt.utcnow(),
        )

        # Soft-delete the source *before* inserting so the "live" number
        # is free and future regeneration doesn't double-count.
        old_inv.deleted_at = _dt.utcnow()
        db.session.add(replacement)
        db.session.commit()

        return jsonify({
            'message': f'Invoice replaced with {new_invoice_number}',
            'adjustment_amount': float(adjustment),
            'old_invoice': old_inv.to_dict(),
            'new_invoice': replacement.to_dict(),
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
        
# ============================================================
# POST /api/invoices/send-bulk — email invoices for a month
# Body: { "year": 2026, "month": 10, "statuses": ["unpaid"] }
# statuses defaults to ["unpaid"]
# ============================================================
@invoices_bp.route('/send-bulk', methods=['POST'])
@jwt_required()
def send_bulk_invoices():
    try:
        from app.services.email_service import send_invoice_email

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        data = request.json or {}
        year = data.get('year')
        month = data.get('month')
        statuses = data.get('statuses') or ['unpaid']

        if not year or not month:
            return jsonify({'error': 'year and month are required'}), 400
        if month < 1 or month > 12:
            return jsonify({'error': 'Invalid month'}), 400

        isp = ISP.query.get(isp_id)

        invoices = Invoice.query.filter(
            Invoice.isp_id == isp_id,
            Invoice.invoice_year == year,
            Invoice.invoice_month == month,
            Invoice.deleted_at.is_(None),
            Invoice.status.in_(statuses),
        ).all()

        if not invoices:
            return jsonify({
                'message': 'No matching invoices for that month',
                'total': 0,
                'sent': 0,
                'failed': 0,
                'skipped': 0,
                'results': [],
            }), 200

        results = []
        sent = failed = skipped = 0

        for inv in invoices:
            cust = inv.customer
            row = {
                'invoice_id': inv.id,
                'invoice_number': inv.invoice_number,
                'customer_name': cust.customer_name if cust else '',
                'customer_vlan': inv.vlan_number,
                'email': (cust.email if cust else '') or '',
                'status': inv.status,
                'amount': float(inv.total_amount or 0),
            }

            if not cust:
                row['result'] = 'skipped'
                row['reason'] = 'No customer linked'
                skipped += 1
                results.append(row)
                continue

            if not (cust.email or '').strip():
                row['result'] = 'skipped'
                row['reason'] = 'No email address on file'
                skipped += 1
                results.append(row)
                continue

            try:
                pdf_bytes = render_invoice_pdf(inv, isp)
                r = send_invoice_email(cust, inv, pdf_bytes)
                if r.get('success'):
                    row['result'] = 'sent'
                    sent += 1
                else:
                    row['result'] = 'failed'
                    row['reason'] = r.get('error') or 'Unknown error'
                    failed += 1
            except Exception as e:
                traceback.print_exc()
                row['result'] = 'failed'
                row['reason'] = f'PDF/send error: {e}'
                failed += 1

            results.append(row)

        return jsonify({
            'message': f'Sent {sent}, failed {failed}, skipped {skipped}',
            'total': len(invoices),
            'sent': sent,
            'failed': failed,
            'skipped': skipped,
            'results': results,
        }), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
        
# ============================================================
# DELETE /api/invoices/<id>
# ============================================================
@invoices_bp.route('/<int:invoice_id>', methods=['DELETE'])
@jwt_required()
def delete_invoice(invoice_id):
    try:
        from app import db
        isp_id = _get_isp_id()
        inv = Invoice.query.filter_by(
            id=invoice_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not inv:
            return jsonify({'error': 'Invoice not found'}), 404
        inv.deleted_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'message': 'Invoice deleted'}), 200
    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# DELETE /api/invoices/month/<year>/<month> — delete whole month
# ============================================================
@invoices_bp.route('/month/<int:year>/<int:month>', methods=['DELETE'])
@jwt_required()
def delete_invoice_month(year, month):
    """
    Permanently delete every invoice in the given month.
    Optional JSON body: { "download_backup": true|false }
    If download_backup is true, returns a ZIP containing:
      - one PDF per invoice
      - summary.csv
    """
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        if month < 1 or month > 12:
            return jsonify({'error': 'Invalid month'}), 400

        invoices = Invoice.query.filter_by(
            isp_id=isp_id,
            invoice_year=year,
            invoice_month=month,
        ).all()

        if not invoices:
            return jsonify({
                'message': 'No invoices found for that month',
                'deleted': 0,
            }), 200

        data = request.json or {}
        want_backup = bool(data.get('download_backup', False))
        backup_bytes = None

        if want_backup:
            import zipfile
            isp = ISP.query.get(isp_id)
            buf = BytesIO()
            with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as zf:
                for inv in invoices:
                    try:
                        pdf = render_invoice_pdf(inv, isp)
                        zf.writestr(f'{inv.invoice_number}.pdf', pdf)
                    except Exception as pdf_err:
                        print(f"⚠️ Skipped PDF for {inv.invoice_number}: {pdf_err}")

                lines = ['Invoice #,Customer,VLAN,Amount,Status,Issued,Due']
                for inv in invoices:
                    cname = inv.customer.customer_name if inv.customer else ''
                    lines.append(
                        f'{inv.invoice_number},'
                        f'"{cname}",'
                        f'{inv.vlan_number},'
                        f'{float(inv.total_amount or 0):.2f},'
                        f'{inv.status},'
                        f'{inv.issued_date},{inv.due_date}'
                    )
                zf.writestr('summary.csv', '\n'.join(lines))

            backup_bytes = buf.getvalue()

        count = 0
        for inv in invoices:
            db.session.delete(inv)
            count += 1
        db.session.commit()

        if backup_bytes:
            return send_file(
                BytesIO(backup_bytes),
                mimetype='application/zip',
                as_attachment=True,
                download_name=f'invoices-{year}-{month:02d}-backup.zip',
            )

        return jsonify({
            'message': f'Deleted {count} invoice(s) from {year}-{month:02d}',
            'deleted': count,
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/invoices/<id>/pdf
# ============================================================
@invoices_bp.route('/<int:invoice_id>/pdf', methods=['GET'])
@jwt_required()
def download_pdf(invoice_id):
    try:
        isp_id = _get_isp_id()
        inv = Invoice.query.filter_by(
            id=invoice_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not inv:
            return jsonify({'error': 'Invoice not found'}), 404

        isp = ISP.query.get(isp_id)
        pdf_bytes = render_invoice_pdf(inv, isp)
        return send_file(
            BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=f'{inv.invoice_number}.pdf',
        )
    except ImportError as e:
        return jsonify({'error': f'Missing package: {e}. Run: pip install reportlab'}), 500
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/invoices/<id>/receipt
# ============================================================
@invoices_bp.route('/<int:invoice_id>/receipt', methods=['GET'])
@jwt_required()
def download_receipt(invoice_id):
    try:
        isp_id = _get_isp_id()
        inv = Invoice.query.filter_by(
            id=invoice_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not inv:
            return jsonify({'error': 'Invoice not found'}), 404
        if inv.status != 'paid':
            return jsonify({'error': 'Receipt only available for paid invoices'}), 400

        isp = ISP.query.get(isp_id)
        pdf_bytes = render_receipt_pdf(inv, isp)
        receipt_no = inv.receipt_number or f'MR-{inv.id:05d}'
        return send_file(
            BytesIO(pdf_bytes),
            mimetype='application/pdf',
            as_attachment=True,
            download_name=f'{receipt_no}.pdf',
        )
    except ImportError as e:
        return jsonify({'error': f'Missing package: {e}'}), 500
    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# Helper: number to words (Ngultrum / Chetrum)
# ============================================================
def _number_to_words(num):
    ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
            'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
            'Seventeen', 'Eighteen', 'Nineteen']
    tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

    def two_digits(n):
        if n < 20:
            return ones[n]
        return tens[n // 10] + ('' if n % 10 == 0 else ' ' + ones[n % 10])

    def three_digits(n):
        if n < 100:
            return two_digits(n)
        return ones[n // 100] + ' Hundred' + ('' if n % 100 == 0 else ' and ' + two_digits(n % 100))

    try:
        num = float(num)
    except Exception:
        return ''

    ngultrum = int(num)
    chetrum = int(round((num - ngultrum) * 100))

    if ngultrum == 0 and chetrum == 0:
        return 'Zero'

    parts = []
    crore = ngultrum // 10000000
    ngultrum %= 10000000
    lakh = ngultrum // 100000
    ngultrum %= 100000
    thousand = ngultrum // 1000
    ngultrum %= 1000
    hundred = ngultrum

    if crore:
        parts.append(three_digits(crore) + ' Crore')
    if lakh:
        parts.append(three_digits(lakh) + ' Lakh')
    if thousand:
        parts.append(three_digits(thousand) + ' Thousand')
    if hundred:
        parts.append(three_digits(hundred))

    result = ' '.join(parts).strip()
    if chetrum:
        result += f' and {two_digits(chetrum)} Chetrum'
    return result


# ============================================================
# Helper: push customer to router
# ============================================================
def _push_customer_to_router_inline(isp_id, customer):
    from app.api.router import (
        connect_to_mikrotik, check_vlan_status_on_router,
        enable_vlan_on_router, disable_vlan_on_router,
    )
    from app.utils.encryption import decrypt_password

    isp = ISP.query.get(isp_id)
    if not isp:
        return {'success': False, 'error': 'ISP not found'}

    vlan_name = customer.customer_id
    if not vlan_name:
        return {'success': False, 'error': 'No VLAN assigned'}

    if customer.payment_status == 'paid':
        action = 'enable'
    elif customer.payment_status == 'no':
        action = 'disable'
    else:
        return {'success': True, 'action': 'no_action', 'message': 'Status is pending'}

    router_password = decrypt_password(isp.router_password)
    ssh = connect_to_mikrotik({
        'host': isp.router_host,
        'username': isp.router_username,
        'password': router_password,
        'port': isp.router_port or 22,
    })
    try:
        current = check_vlan_status_on_router(ssh, vlan_name)
        if current == 'not_found':
            return {'success': False, 'error': f'VLAN {vlan_name} not found'}

        if action == 'enable' and current == 'disabled':
            r = enable_vlan_on_router(ssh, vlan_name)
            return {'success': r.get('success'), 'action': 'enabled'}
        if action == 'disable' and current == 'enabled':
            r = disable_vlan_on_router(ssh, vlan_name)
            return {'success': r.get('success'), 'action': 'disabled'}

        return {'success': True, 'action': f'already_{current}'}
    finally:
        ssh.close()


# ============================================================
# Money Receipt PDF — 15cm × 7cm yellow slip
# ============================================================
# ============================================================
# Money Receipt PDF — single-page 15cm × 7cm yellow slip
# ============================================================
def render_receipt_pdf(invoice, isp, payment_info=None):
    from reportlab.lib import colors
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import cm, mm
    from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
    from reportlab.platypus import (
        SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image,
        KeepTogether,
    )
    from pathlib import Path
    import os

    SLIP_WIDTH = 15 * cm
    SLIP_HEIGHT = 7 * cm
    PAGE_SIZE = (SLIP_WIDTH, SLIP_HEIGHT)

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=PAGE_SIZE,
        leftMargin=5 * mm, rightMargin=5 * mm,
        topMargin=2 * mm, bottomMargin=2 * mm,   # was 4mm — shrunk
        title=f"Money Receipt {invoice.receipt_number or invoice.invoice_number}",
    )

    company_name = os.environ.get('COMPANY_NAME') or (isp.company_name if isp else 'ISP')
    address = os.environ.get('COMPANY_ADDRESS') or ''
    phone = os.environ.get('COMPANY_PHONE') or ''
    office_contact = os.environ.get('COMPANY_OFFICE_CONTACT') or phone
    signatory_title = os.environ.get('RECEIPT_SIGNATORY_TITLE', f'For: {company_name}')

    paper = os.environ.get('RECEIPT_BACKGROUND', 'yellow').lower()
    bg_map = {
        'yellow': colors.HexColor('#FFF8DC'),
        'cream': colors.HexColor('#FAF3E0'),
        'white': colors.white,
    }
    bg_color = bg_map.get(paper, bg_map['yellow'])

    styles = getSampleStyleSheet()
    company_style = ParagraphStyle(
        'r_company', parent=styles['Normal'],
        fontSize=11, alignment=TA_LEFT, fontName='Helvetica-Bold',
        textColor=colors.HexColor('#1a3d7c'), leading=12
    )
    addr_style = ParagraphStyle(
        'r_addr', parent=styles['Normal'],
        fontSize=7, alignment=TA_LEFT,
        textColor=colors.HexColor('#1a3d7c'), leading=8
    )
    receipt_title = ParagraphStyle(
        'r_title', parent=styles['Normal'],
        fontSize=9, alignment=TA_CENTER, fontName='Helvetica-Bold',
        textColor=colors.HexColor('#444'), leading=10
    )
    contact_style = ParagraphStyle(
        'r_contact', parent=styles['Normal'],
        fontSize=6.5, alignment=TA_LEFT,
        textColor=colors.HexColor('#333'), leading=8
    )
    field_label = ParagraphStyle(
        'r_label', parent=styles['Normal'],
        fontSize=7, fontName='Helvetica-Oblique',
        textColor=colors.HexColor('#333'), leading=8
    )
    field_value = ParagraphStyle(
        'r_value', parent=styles['Normal'],
        fontSize=8, fontName='Helvetica-Bold',
        textColor=colors.HexColor('#111'), leading=9
    )
    small = ParagraphStyle('r_small', parent=styles['Normal'], fontSize=7, leading=8)

    story = []

    # --- Logo ---
    logo_path = Path(__file__).resolve().parent.parent / 'static' / 'skd.jpeg'
    logo_flowable = None
    if logo_path.exists():
        try:
            logo_flowable = Image(str(logo_path), width=11 * mm, height=11 * mm, kind='proportional')
        except Exception:
            logo_flowable = None

    company_block = [Paragraph(company_name, company_style)]
    if address:
        company_block.append(Paragraph(address.upper(), addr_style))
    else:
        company_block.append(Spacer(1, 1))

    title_block = [Paragraph('MONEY RECEIPT', receipt_title)]
    if office_contact:
        title_block.append(Paragraph(f'Contact: {office_contact}', contact_style))

    header_tbl = Table(
        [[logo_flowable if logo_flowable else '', company_block, title_block]],
        colWidths=[13 * mm, 72 * mm, 55 * mm],
    )
    header_tbl.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 1.5 * mm))

    # --- Divider ---
    divider = Table([['']], colWidths=[140 * mm], rowHeights=[0.5])
    divider.setStyle(TableStyle([
        ('LINEBELOW', (0, 0), (-1, -1), 0.8, colors.HexColor('#1a3d7c')),
    ]))
    story.append(divider)
    story.append(Spacer(1, 1 * mm))

    # --- MR No & Date ---
    receipt_no = invoice.receipt_number or f'MR-{date.today().year}-{invoice.id:05d}'
    receipt_date = (invoice.receipt_issued_at or datetime.utcnow()).strftime('%d/%m/%y')

    meta_tbl = Table(
        [[
            Paragraph(f'MR No: <font color="#b03030"><b>{receipt_no}</b></font>', field_label),
            Paragraph(f'Date: <b>{receipt_date}</b>',
                      ParagraphStyle('r_date', parent=field_label, alignment=TA_RIGHT)),
        ]],
        colWidths=[80 * mm, 60 * mm],
    )
    meta_tbl.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(meta_tbl)
    story.append(Spacer(1, 1 * mm))

    # --- Customer / Rental / Mode rows ---
    cust = invoice.customer
    cust_name = cust.customer_name if cust else ''
    cust_vlan = cust.customer_id if cust else ''
    amount = float(invoice.total_amount or 0)
    month_label = invoice.issued_date.strftime('%b %Y') if invoice.issued_date else ''
    method = (invoice.payment_method or 'Cash').capitalize()
    ref = invoice.payment_reference or '-'
    paid_date = (invoice.paid_date or date.today()).strftime('%d/%m/%y')

    row1 = Table(
        [[
            Paragraph('Consumer:', field_label),
            Paragraph(f'<b>{cust_name}</b> ({cust_vlan.replace("vlan", "")})', field_value),
        ]],
        colWidths=[20 * mm, 120 * mm],
    )
    row1.setStyle(TableStyle([
        ('LINEBELOW', (1, 0), (1, 0), 0.4, colors.HexColor('#999')),
        ('VALIGN', (0, 0), (-1, -1), 'BOTTOM'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(row1)
    story.append(Spacer(1, 0.6 * mm))

    row2 = Table(
        [[
            Paragraph('Rental:', field_label),
            Paragraph(f'Nu. <b>{amount:.0f}</b>', field_value),
            Paragraph('Month:', field_label),
            Paragraph(f'<b>{month_label}</b>', field_value),
        ]],
        colWidths=[15 * mm, 45 * mm, 15 * mm, 65 * mm],
    )
    row2.setStyle(TableStyle([
        ('LINEBELOW', (1, 0), (1, 0), 0.4, colors.HexColor('#999')),
        ('LINEBELOW', (3, 0), (3, 0), 0.4, colors.HexColor('#999')),
        ('VALIGN', (0, 0), (-1, -1), 'BOTTOM'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(row2)
    story.append(Spacer(1, 0.6 * mm))

    row3 = Table(
        [[
            Paragraph('Mode:', field_label),
            Paragraph(f'<b>{method}</b>', field_value),
            Paragraph('Ref:', field_label),
            Paragraph(f'{ref}', field_value),
            Paragraph('Date:', field_label),
            Paragraph(f'{paid_date}', field_value),
        ]],
        colWidths=[11 * mm, 25 * mm, 9 * mm, 40 * mm, 11 * mm, 44 * mm],
    )
    row3.setStyle(TableStyle([
        ('LINEBELOW', (1, 0), (1, 0), 0.4, colors.HexColor('#999')),
        ('LINEBELOW', (3, 0), (3, 0), 0.4, colors.HexColor('#999')),
        ('LINEBELOW', (5, 0), (5, 0), 0.4, colors.HexColor('#999')),
        ('VALIGN', (0, 0), (-1, -1), 'BOTTOM'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(row3)
    story.append(Spacer(1, 1.5 * mm))

    # --- Total box (shrunk to 8mm tall) ---
    total_box = Table(
        [[
            Paragraph('<b>Total</b>', ParagraphStyle('r_tl', parent=small, fontSize=8)),
            Paragraph(f'<b>Nu. {amount:.0f}</b>',
                      ParagraphStyle('r_tv', parent=small, fontSize=10, alignment=TA_CENTER)),
        ]],
        colWidths=[15 * mm, 30 * mm],
        rowHeights=[8 * mm],
    )
    total_box.setStyle(TableStyle([
        ('BOX', (0, 0), (-1, -1), 1, colors.HexColor('#1a3d7c')),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('LEFTPADDING', (0, 0), (-1, -1), 3),
    ]))

    # --- Signature (shrunk to 28mm × 11mm) ---
    sig_path = Path(__file__).resolve().parent.parent / 'static' / os.environ.get('SIGNATURE_PATH', 'signature.png')
    sig_flowable = None
    if sig_path.exists():
        try:
            sig_flowable = Image(str(sig_path), width=28 * mm, height=11 * mm, kind='proportional')
        except Exception:
            sig_flowable = None

    sig_stack = []
    if sig_flowable:
        sig_stack.append(sig_flowable)
    sig_stack.append(Paragraph(signatory_title,
                               ParagraphStyle('r_sig', parent=small, alignment=TA_CENTER,
                                              fontName='Helvetica-Oblique', fontSize=6.5, leading=7)))

    bottom_tbl = Table(
        [[total_box, sig_stack]],
        colWidths=[48 * mm, 92 * mm],
    )
    bottom_tbl.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'BOTTOM'),
        ('ALIGN', (1, 0), (1, 0), 'CENTER'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(bottom_tbl)

    # --- Yellow background canvas ---
    def _on_page(canvas, doc_):
        canvas.saveState()
        canvas.setFillColor(bg_color)
        canvas.rect(0, 0, doc_.pagesize[0], doc_.pagesize[1], fill=1, stroke=0)
        canvas.restoreState()

    # CRITICAL: KeepTogether guarantees reportlab won't split
    # this story across pages. Since our content fits within the
    # slip height, the result is always a single-page PDF.
    doc.build(
        [KeepTogether(story)],
        onFirstPage=_on_page,
        onLaterPages=_on_page,
    )
    return buf.getvalue()

# ============================================================
# Invoice PDF — A4 with QR
# ============================================================
def render_invoice_pdf(invoice, isp):
    from reportlab.lib.pagesizes import A4
    from reportlab.lib import colors
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib.enums import TA_CENTER
    from reportlab.platypus import (
        SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image
    )
    from pathlib import Path
    import os

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=15 * mm, rightMargin=15 * mm,
        topMargin=12 * mm, bottomMargin=15 * mm,
        title=invoice.invoice_number,
    )

    company_name = os.environ.get('COMPANY_NAME') or (isp.company_name if isp else 'ISP')
    tagline = os.environ.get('COMPANY_TAGLINE') or ''
    address = os.environ.get('COMPANY_ADDRESS') or ''
    phone = os.environ.get('COMPANY_PHONE') or ''
    email = os.environ.get('COMPANY_EMAIL') or ''
    website = os.environ.get('COMPANY_WEBSITE') or ''
    gst_number = os.environ.get('COMPANY_GST_NUMBER') or ''
    footer_note = os.environ.get(
        'INVOICE_FOOTER_NOTE',
        'If the bill is not paid within the due date, late fee may be charged.'
    )

    styles = getSampleStyleSheet()
    company_style = ParagraphStyle(
        'company', parent=styles['Heading1'],
        fontSize=18, alignment=TA_CENTER, textColor=colors.HexColor('#0d5e2a'),
        spaceAfter=2, leading=22
    )
    tagline_style = ParagraphStyle(
        'tagline', parent=styles['Normal'],
        fontSize=10, alignment=TA_CENTER, textColor=colors.HexColor('#c97a1a'),
        spaceAfter=8, fontName='Helvetica-Oblique'
    )
    header_style = ParagraphStyle(
        'header', parent=styles['Normal'],
        fontSize=11, alignment=TA_CENTER, fontName='Helvetica-Bold', spaceAfter=2
    )
    subheader_style = ParagraphStyle(
        'subheader', parent=styles['Normal'],
        fontSize=10, alignment=TA_CENTER, spaceAfter=8
    )
    small_bold = ParagraphStyle('small_bold', parent=styles['Normal'],
                                fontSize=9, fontName='Helvetica-Bold')
    small = ParagraphStyle('small', parent=styles['Normal'], fontSize=9)
    small_grey = ParagraphStyle('small_grey', parent=styles['Normal'],
                                fontSize=8, textColor=colors.grey)
    total_style = ParagraphStyle('total', parent=styles['Normal'],
                                 fontSize=11, fontName='Helvetica-Bold')
    summary_title = ParagraphStyle(
        'summary_title', parent=styles['Normal'],
        fontSize=12, alignment=TA_CENTER, fontName='Helvetica-Bold',
        spaceAfter=10
    )

    logo_path = Path(__file__).resolve().parent.parent / 'static' / 'skd.jpeg'
    logo_flowable = None
    if logo_path.exists():
        try:
            logo_flowable = Image(str(logo_path), width=24 * mm, height=24 * mm, kind='proportional')
        except Exception:
            logo_flowable = None

    company_block = [Paragraph(company_name, company_style)]
    if tagline:
        company_block.append(Paragraph(tagline, tagline_style))
    else:
        company_block.append(Spacer(1, 6))

    company_tbl = Table([[company_block]], colWidths=[180 * mm])
    company_tbl.setStyle(TableStyle([
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))

    if logo_flowable:
        logo_row = Table([[logo_flowable, '']], colWidths=[30 * mm, 150 * mm])
        logo_row.setStyle(TableStyle([
            ('ALIGN', (0, 0), (0, 0), 'LEFT'),
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), 0),
            ('RIGHTPADDING', (0, 0), (-1, -1), 0),
            ('TOPPADDING', (0, 0), (-1, -1), 0),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
        ]))
        story = [logo_row, Spacer(1, -24 * mm), company_tbl, Spacer(1, 4)]
    else:
        story = [company_tbl, Spacer(1, 4)]

    month_year = invoice.issued_date.strftime('%b-%Y').upper()
    story.append(Paragraph(f'BILLING MONTH : {month_year}', header_style))
    story.append(Paragraph('TAX INVOICE', subheader_style))

    divider = Table([['']], colWidths=[180 * mm], rowHeights=[0.5])
    divider.setStyle(TableStyle([
        ('LINEBELOW', (0, 0), (-1, -1), 1.2, colors.HexColor('#0d5e2a')),
    ]))
    story.append(divider)
    story.append(Spacer(1, 8))

    cust = invoice.customer
    cust_name = cust.customer_name if cust else ''
    cust_vlan = cust.customer_id if cust else ''
    package_name = invoice.bandwidth_snapshot or 'Internet Service'
    package_desc = f'{package_name} Broadband'

    meta_rows = [
        ['Invoice No.', invoice.invoice_number, 'Invoice Date', invoice.issued_date.strftime('%d-%b-%Y')],
        ['Customer Code', cust_vlan, 'Due Date', invoice.due_date.strftime('%d-%b-%Y')],
        ['Customer Name', cust_name, 'Package', package_desc],
        ['VLAN ID', invoice.vlan_number, 'Status', (invoice.status or '').upper()],
    ]
    if gst_number:
        meta_rows.append(['GST Number', gst_number, '', ''])

    meta_tbl = Table(meta_rows, colWidths=[30 * mm, 60 * mm, 30 * mm, 60 * mm])
    meta_tbl.setStyle(TableStyle([
        ('FONTSIZE', (0, 0), (-1, -1), 9),
        ('TEXTCOLOR', (0, 0), (0, -1), colors.HexColor('#333333')),
        ('TEXTCOLOR', (2, 0), (2, -1), colors.HexColor('#333333')),
        ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
        ('FONTNAME', (2, 0), (2, -1), 'Helvetica-Bold'),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
        ('TOPPADDING', (0, 0), (-1, -1), 5),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
    ]))
    story.append(meta_tbl)
    story.append(Spacer(1, 8))
    story.append(divider)
    story.append(Spacer(1, 8))

    story.append(Paragraph('INVOICE SUMMARY', summary_title))
    currency = invoice.currency or 'BTN'

    charges_rows = [[Paragraph('<b>Charges</b>', small_bold), '']]
    bw = invoice.bandwidth_snapshot or ''
    if invoice.rate_method == 'per_mbps' and invoice.mbps:
        service_desc = f'Monthly Internet Service ({bw}) — {invoice.mbps} Mbps × Nu. {invoice.rate_value}'
    else:
        service_desc = f'Monthly Internet Service ({bw})'

    charges_rows.append([Paragraph(service_desc, small),
                         Paragraph(f'{float(invoice.monthly_charge):,.2f}', small)])
    charges_rows.append([Paragraph('(+) Installation Charge', small),
                         Paragraph(f'{float(invoice.installation_fee):,.2f}', small)])
    charges_rows.append([Paragraph('(+) Other Charges', small),
                         Paragraph(f'{float(invoice.other_charges):,.2f}', small)])

    subtotal = float(invoice.monthly_charge) + float(invoice.installation_fee) + float(invoice.other_charges)
    charges_rows.append([Paragraph('<b>Subtotal</b>', small_bold),
                         Paragraph(f'<b>{subtotal:,.2f}</b>', small_bold)])

    charges_tbl = Table(charges_rows, colWidths=[75 * mm, 20 * mm])
    charges_tbl.setStyle(TableStyle([
        ('FONTSIZE', (0, 0), (-1, -1), 9),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('LINEABOVE', (0, -2), (-1, -2), 0.5, colors.lightgrey),
        ('LINEBELOW', (0, -1), (-1, -1), 0.8, colors.HexColor('#0d5e2a')),
    ]))

    right_rows = [
        [Paragraph('<b>Bill Info</b>', small_bold), ''],
        [Paragraph('(+) Unpaid from previous', small), Paragraph('0.00', small)],
        [Paragraph('(-) Pre-payments', small), Paragraph('0.00', small)],
        [Paragraph('Number of Services', small), Paragraph('1', small)],
    ]
    right_tbl = Table(right_rows, colWidths=[55 * mm, 20 * mm])
    right_tbl.setStyle(TableStyle([
        ('FONTSIZE', (0, 0), (-1, -1), 9),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
    ]))

    two_col = Table([[charges_tbl, right_tbl]], colWidths=[100 * mm, 80 * mm])
    two_col.setStyle(TableStyle([
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
    ]))
    story.append(two_col)
    story.append(Spacer(1, 10))

    tax_rows = [
        [Paragraph('<b>Tax</b>', small_bold), ''],
        [Paragraph(f'(+) GST ({float(invoice.gst_rate)*100:.0f}% on MRC)', small),
         Paragraph(f'{float(invoice.gst_amount):,.2f}', small)],
    ]
    tax_tbl = Table(tax_rows, colWidths=[75 * mm, 20 * mm])
    tax_tbl.setStyle(TableStyle([
        ('FONTSIZE', (0, 0), (-1, -1), 9),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
    ]))
    story.append(tax_tbl)
    story.append(Spacer(1, 6))

    total_tbl = Table(
        [[
            Paragraph('<b>TOTAL OUTSTANDING (Nu.)</b>', total_style),
            Paragraph(f'<b>{float(invoice.total_amount):,.2f}</b>', total_style)
        ]],
        colWidths=[130 * mm, 50 * mm],
    )
    total_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#eaf4ec')),
        ('LINEABOVE', (0, 0), (-1, 0), 1, colors.HexColor('#0d5e2a')),
        ('LINEBELOW', (0, 0), (-1, 0), 1, colors.HexColor('#0d5e2a')),
        ('TOPPADDING', (0, 0), (-1, -1), 6),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ('ALIGN', (1, 0), (1, 0), 'RIGHT'),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
    ]))
    story.append(total_tbl)
    story.append(Spacer(1, 6))

    amount_in_words = _number_to_words(invoice.total_amount)
    story.append(Paragraph(
        f'Total Outstanding Amount in Words: <b>Ngultrum {amount_in_words} only</b>',
        small
    ))
    story.append(Spacer(1, 12))

    qr_enabled = os.environ.get('PAYMENT_QR_ENABLED', 'false').lower() == 'true'
    qr_path = Path(__file__).resolve().parent.parent / 'static' / 'payment-qr.png'
    qr_note = os.environ.get('PAYMENT_QR_NOTE', 'Scan to pay')
    qr_bank = os.environ.get('PAYMENT_QR_BANK', '')
    qr_account_name = os.environ.get('PAYMENT_QR_ACCOUNT_NAME', '')
    qr_account_number = os.environ.get('PAYMENT_QR_ACCOUNT_NUMBER', '')

    if qr_enabled and qr_path.exists():
        try:
            qr_img = Image(str(qr_path), width=32 * mm, height=32 * mm, kind='proportional')
        except Exception:
            qr_img = None

        if qr_img:
            qr_lines = [Paragraph(f'<b>{qr_note}</b>', small)]
            if qr_account_name:
                qr_lines.append(Paragraph(f'Pay to: <b>{qr_account_name}</b>', small))
            if qr_account_number:
                line = f'A/C: <b>{qr_account_number}</b>'
                if qr_bank:
                    line += f' @ {qr_bank}'
                qr_lines.append(Paragraph(line, small))

            qr_block = Table([[qr_img, qr_lines]], colWidths=[38 * mm, 142 * mm])
            qr_block.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#f0f8f2')),
                ('BOX', (0, 0), (-1, -1), 0.5, colors.HexColor('#0d5e2a')),
                ('LEFTPADDING', (0, 0), (-1, -1), 6),
                ('RIGHTPADDING', (0, 0), (-1, -1), 6),
                ('TOPPADDING', (0, 0), (-1, -1), 6),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
            ]))
            story.append(Spacer(1, 8))
            story.append(qr_block)

    if footer_note:
        footer_divider = Table([['']], colWidths=[180 * mm], rowHeights=[0.5])
        footer_divider.setStyle(TableStyle([
            ('LINEBELOW', (0, 0), (-1, -1), 0.5, colors.lightgrey),
        ]))
        story.append(Spacer(1, 8))
        story.append(footer_divider)
        story.append(Spacer(1, 6))
        story.append(Paragraph(footer_note, small_grey))

    contact_line = ' | '.join(filter(None, [
        address,
        f'Tel: {phone}' if phone else '',
        f'Email: {email}' if email else '',
        website,
    ]))
    if contact_line:
        story.append(Spacer(1, 6))
        story.append(Paragraph(contact_line, small_grey))

    doc.build(story)
    return buf.getvalue()