"""Report Generation API Routes"""


from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import jwt_required, get_jwt_identity
from io import BytesIO
from datetime import date, datetime
import traceback

reports_bp = Blueprint('reports', __name__)


def _get_isp_id():
    try:
        return int(get_jwt_identity())
    except (ValueError, TypeError):
        return None


# ============================================================
# GET /api/reports/monthly/<year>/<month>
# ============================================================
@reports_bp.route('/monthly/<int:year>/<int:month>', methods=['GET'])
@jwt_required()
def get_monthly_report(year, month):
    """Return monthly report as JSON (for preview)."""
    try:
        from app.services.report_service import ReportService
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if month < 1 or month > 12:
            return jsonify({'error': 'Invalid month'}), 400

        service = ReportService(isp_id)
        data = service.compute_monthly_report(year, month)
        return jsonify(data), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/reports/monthly/<year>/<month>/excel
# ============================================================
@reports_bp.route('/monthly/<int:year>/<int:month>/excel', methods=['GET'])
@jwt_required()
def download_monthly_report(year, month):
    """Download monthly report as Excel."""
    try:
        from app import db
        from app.models import ReportLog
        from app.services.report_service import ReportService
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if month < 1 or month > 12:
            return jsonify({'error': 'Invalid month'}), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_monthly_excel(year, month)

        # Log the generation
        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='monthly',
                period_year=year,
                period_month=month,
                generated_by=isp_id,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as e:
            print(f"⚠️ Failed to write report log: {e}")
            db.session.rollback()

        filename = f"Monthly_Report_{year}_{month:02d}.xlsx"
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
# GET /api/reports/annual/<year>
# ============================================================
@reports_bp.route('/annual/<int:year>', methods=['GET'])
@jwt_required()
def get_annual_report(year):
    """Return annual report as JSON."""
    try:
        from app.services.report_service import ReportService
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        service = ReportService(isp_id)
        data = service.compute_annual_report(year)
        return jsonify(data), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/reports/annual/<year>/excel
# ============================================================
@reports_bp.route('/annual/<int:year>/excel', methods=['GET'])
@jwt_required()
def download_annual_report(year):
    try:
        from app import db
        from app.models import ReportLog
        from app.services.report_service import ReportService
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_annual_excel(year)

        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='annual',
                period_year=year,
                period_month=None,
                generated_by=isp_id,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as e:
            print(f"⚠️ Failed to write report log: {e}")
            db.session.rollback()

        filename = f"Annual_Report_{year}.xlsx"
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
# GET /api/reports/gst/<year>
# GET /api/reports/gst/<year>/<month>
# ============================================================
@reports_bp.route('/gst/<int:year>', methods=['GET'])
@reports_bp.route('/gst/<int:year>/<int:month>', methods=['GET'])
@jwt_required()
def get_gst_report(year, month=None):
    try:
        from app.services.report_service import ReportService
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if month is not None and (month < 1 or month > 12):
            return jsonify({'error': 'Invalid month'}), 400

        service = ReportService(isp_id)
        data = service.compute_gst_report(year, month)
        return jsonify(data), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


@reports_bp.route('/gst/<int:year>/excel', methods=['GET'])
@reports_bp.route('/gst/<int:year>/<int:month>/excel', methods=['GET'])
@jwt_required()
def download_gst_report(year, month=None):
    try:
        from app import db
        from app.models import ReportLog
        from app.services.report_service import ReportService
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if month is not None and (month < 1 or month > 12):
            return jsonify({'error': 'Invalid month'}), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_gst_excel(year, month)

        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='gst',
                period_year=year,
                period_month=month,
                generated_by=isp_id,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as e:
            print(f"⚠️ Failed to write report log: {e}")
            db.session.rollback()

        suffix = f"{year}" if month is None else f"{year}_{month:02d}"
        filename = f"GST_Report_{suffix}.xlsx"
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
# POST /api/reports/monthly/<year>/<month>/email
# ============================================================
@reports_bp.route('/monthly/<int:year>/<int:month>/email', methods=['POST'])
@jwt_required()
def email_monthly_report(year, month):
    """
    Generate and email the monthly report.

    Body (optional JSON):
      { "recipients": "a@x.com,b@x.com" }   # overrides .env default
    """
    try:
        from app import db
        from app.models import ISP, ReportLog
        from app.services.report_service import ReportService
        from app.services.email_service import send_report_email
        import os

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if month < 1 or month > 12:
            return jsonify({'error': 'Invalid month'}), 400

        data = request.json or {}
        recipients_raw = data.get('recipients') or os.environ.get('REPORT_EMAIL_RECIPIENTS', '')

        if not recipients_raw:
            return jsonify({
                'error': 'No recipients. Set REPORT_EMAIL_RECIPIENTS in .env or pass "recipients" in the request.'
            }), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_monthly_excel(year, month)

        # Compose email
        isp = ISP.query.get(isp_id)
        company = isp.company_name if isp else 'ISP'
        from datetime import date
        label = date(year, month, 1).strftime('%B %Y')

        subject = f"Monthly Report — {label} — {company}"
        body_html = f"""
        <html>
        <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
            <h2 style="color: #1976d2;">Monthly Report — {label}</h2>
            <p>Dear Team,</p>
            <p>Please find attached the monthly financial and operational report for
            <strong>{label}</strong>.</p>
            <p>The attached Excel workbook contains:</p>
            <ul>
                <li><strong>Summary</strong> — key financial and customer metrics</li>
                <li><strong>Revenue by Package</strong> — breakdown per service tier</li>
                <li><strong>Invoice Detail</strong> — every invoice for the month</li>
                <li><strong>Outstanding</strong> — unpaid invoices with aging</li>
                <li><strong>Payment Methods</strong> — collection channel mix</li>
                <li><strong>Expenses</strong> — operational costs by category</li>
            </ul>
            <p>Please review and reach out if you have any questions.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                This is an automated email from {company}'s billing system.
            </p>
        </body>
        </html>
        """

        filename = f"Monthly_Report_{year}_{month:02d}.xlsx"
        result = send_report_email(
            to_emails=recipients_raw,
            subject=subject,
            body_html=body_html,
            xlsx_bytes=xlsx_bytes,
            filename=filename,
            isp=isp,
        )

        # Log the send
        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='monthly',
                period_year=year,
                period_month=month,
                generated_by=isp_id,
                sent_to=recipients_raw if result.get('success') else None,
                file_name=filename,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as log_err:
            print(f"⚠️ Report log failed: {log_err}")
            db.session.rollback()

        if result.get('success'):
            return jsonify({
                'message': result.get('message'),
                'sent_to': recipients_raw,
            }), 200
        else:
            return jsonify({'error': result.get('error')}), 500

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/reports/annual/<year>/email
# ============================================================
@reports_bp.route('/annual/<int:year>/email', methods=['POST'])
@jwt_required()
def email_annual_report(year):
    try:
        from app import db
        from app.models import ISP, ReportLog
        from app.services.report_service import ReportService
        from app.services.email_service import send_report_email
        import os

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        data = request.json or {}
        recipients_raw = data.get('recipients') or os.environ.get('REPORT_EMAIL_RECIPIENTS', '')

        if not recipients_raw:
            return jsonify({
                'error': 'No recipients. Set REPORT_EMAIL_RECIPIENTS in .env or pass "recipients" in the request.'
            }), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_annual_excel(year)

        isp = ISP.query.get(isp_id)
        company = isp.company_name if isp else 'ISP'

        subject = f"Annual Report — {year} — {company}"
        body_html = f"""
        <html>
        <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
            <h2 style="color: #1976d2;">Annual Financial Report — {year}</h2>
            <p>Dear Team,</p>
            <p>Please find attached the annual financial and operational report for
            <strong>calendar year {year}</strong>.</p>
            <p>The attached Excel workbook contains:</p>
            <ul>
                <li><strong>Annual Summary</strong> — full-year totals and key metrics</li>
                <li><strong>Monthly Breakdown</strong> — 12-month rollup with trends</li>
                <li><strong>Revenue by Package</strong> — annual revenue per service tier</li>
                <li><strong>Expenses</strong> — annual operational costs by category</li>
                <li><strong>GST Summary</strong> — tax totals for the year</li>
            </ul>
            <p>Please review and reach out if you have any questions.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                This is an automated email from {company}'s billing system.
            </p>
        </body>
        </html>
        """

        filename = f"Annual_Report_{year}.xlsx"
        result = send_report_email(
            to_emails=recipients_raw,
            subject=subject,
            body_html=body_html,
            xlsx_bytes=xlsx_bytes,
            filename=filename,
            isp=isp,
        )

        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='annual',
                period_year=year,
                period_month=None,
                generated_by=isp_id,
                sent_to=recipients_raw if result.get('success') else None,
                file_name=filename,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as log_err:
            print(f"⚠️ Report log failed: {log_err}")
            db.session.rollback()

        if result.get('success'):
            return jsonify({
                'message': result.get('message'),
                'sent_to': recipients_raw,
            }), 200
        else:
            return jsonify({'error': result.get('error')}), 500

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/reports/gst/<year>/email
# POST /api/reports/gst/<year>/<month>/email
# ============================================================
@reports_bp.route('/gst/<int:year>/email', methods=['POST'])
@reports_bp.route('/gst/<int:year>/<int:month>/email', methods=['POST'])
@jwt_required()
def email_gst_report(year, month=None):
    try:
        from app import db
        from app.models import ISP, ReportLog
        from app.services.report_service import ReportService
        from app.services.email_service import send_report_email
        from datetime import date
        import os

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if month is not None and (month < 1 or month > 12):
            return jsonify({'error': 'Invalid month'}), 400

        data = request.json or {}
        recipients_raw = data.get('recipients') or os.environ.get('REPORT_EMAIL_RECIPIENTS', '')

        if not recipients_raw:
            return jsonify({
                'error': 'No recipients. Set REPORT_EMAIL_RECIPIENTS in .env or pass "recipients" in the request.'
            }), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_gst_excel(year, month)

        isp = ISP.query.get(isp_id)
        company = isp.company_name if isp else 'ISP'
        label = date(year, month, 1).strftime('%B %Y') if month else f'Year {year}'

        subject = f"GST Report — {label} — {company}"
        body_html = f"""
        <html>
        <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
            <h2 style="color: #1976d2;">GST Report — {label}</h2>
            <p>Dear Team,</p>
            <p>Please find attached the GST report for <strong>{label}</strong>.</p>
            <p>The attachment lists every tax invoice with the customer, taxable amount,
            GST rate, and GST amount — suitable for tax filing.</p>
            <p style="color: #999; font-size: 12px; margin-top: 30px;">
                This is an automated email from {company}'s billing system.
            </p>
        </body>
        </html>
        """

        suffix = f"{year}" if month is None else f"{year}_{month:02d}"
        filename = f"GST_Report_{suffix}.xlsx"

        result = send_report_email(
            to_emails=recipients_raw,
            subject=subject,
            body_html=body_html,
            xlsx_bytes=xlsx_bytes,
            filename=filename,
            isp=isp,
        )

        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='gst',
                period_year=year,
                period_month=month,
                generated_by=isp_id,
                sent_to=recipients_raw if result.get('success') else None,
                file_name=filename,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as log_err:
            print(f"⚠️ Report log failed: {log_err}")
            db.session.rollback()

        if result.get('success'):
            return jsonify({
                'message': result.get('message'),
                'sent_to': recipients_raw,
            }), 200
        else:
            return jsonify({'error': result.get('error')}), 500

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
    
    # ============================================================
# GET /api/reports/bicma/<year>/<quarter>       (JSON preview)
# ============================================================
@reports_bp.route('/bicma/<int:year>/<int:quarter>', methods=['GET'])
@jwt_required()
def get_bicma_report(year, quarter):
    """Return BICMA quarterly report as JSON (for preview)."""
    try:
        from app.services.report_service import ReportService

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if quarter < 1 or quarter > 4:
            return jsonify({'error': 'Quarter must be 1, 2, 3, or 4'}), 400

        service = ReportService(isp_id)
        data = service.compute_bicma_report(year, quarter)
        return jsonify(data), 200

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# GET /api/reports/bicma/<year>/<quarter>/excel
# ============================================================
@reports_bp.route('/bicma/<int:year>/<int:quarter>/excel', methods=['GET'])
@jwt_required()
def download_bicma_report(year, quarter):
    """Download BICMA quarterly report as Excel."""
    try:
        from app import db
        from app.models import ReportLog
        from app.services.report_service import ReportService

        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400
        if quarter < 1 or quarter > 4:
            return jsonify({'error': 'Quarter must be 1, 2, 3, or 4'}), 400

        service = ReportService(isp_id)
        xlsx_bytes = service.build_bicma_excel(year, quarter)

        # Log generation
        try:
            log = ReportLog(
                isp_id=isp_id,
                report_type='bicma',
                period_year=year,
                period_month=None,
                generated_by=isp_id,
            )
            db.session.add(log)
            db.session.commit()
        except Exception as e:
            print(f"⚠️ Failed to write report log: {e}")
            db.session.rollback()

        quarter_labels = {1: 'Jan-Mar', 2: 'Apr-Jun', 3: 'Jul-Sep', 4: 'Oct-Dec'}
        filename = f"BICMA_Report_{year}_Q{quarter}_{quarter_labels[quarter]}.xlsx"

        return send_file(
            BytesIO(xlsx_bytes),
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=filename,
        )

    except Exception as e:
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500