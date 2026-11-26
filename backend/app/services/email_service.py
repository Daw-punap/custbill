"""Email Service — send invoice/receipt emails with PDF attachments"""

import os
import traceback
from flask_mail import Message


def _get_mail():
    """Get Flask-Mail instance from the current app."""
    from app import mail
    return mail


def is_configured():
    """Check if SMTP is configured."""
    username = os.environ.get('MAIL_USERNAME')
    password = os.environ.get('MAIL_PASSWORD')
    return bool(username and password)


def send_receipt_email(customer, invoice, pdf_bytes, company_name=None):
    """
    Send the payment receipt PDF to the customer's email.

    Args:
        customer: Customer model instance (needs .email, .customer_name)
        invoice:  Invoice model instance
        pdf_bytes: The receipt PDF as bytes
        company_name: Optional override for the company name

    Returns:
        dict: {'success': bool, 'message': str, 'error': str|None}
    """
    if not customer:
        return {'success': False, 'error': 'No customer'}

    to_email = (customer.email or '').strip()
    if not to_email:
        return {'success': False, 'error': 'Customer has no email address on file'}

    if not is_configured():
        return {'success': False, 'error': 'SMTP not configured in .env'}

    mail = _get_mail()
    company_name = company_name or os.environ.get('COMPANY_NAME', 'ISP')
    sender = os.environ.get('MAIL_DEFAULT_SENDER') or os.environ.get('MAIL_USERNAME')

    receipt_no = invoice.receipt_number or f'MR-{invoice.id:05d}'
    amount = float(invoice.total_amount or 0)
    paid_date = (invoice.paid_date or invoice.issued_date)
    paid_str = paid_date.strftime('%d %b %Y') if paid_date else 'N/A'

    subject = f'Payment Receipt {receipt_no} — {company_name}'

    # ---- Plain-text body ----
    text_body = f"""Dear {customer.customer_name},

Thank you for your payment.

Receipt No.:    {receipt_no}
Invoice No.:    {invoice.invoice_number}
Amount Paid:    Nu. {amount:,.2f}
Paid Date:      {paid_str}
Payment Method: {(invoice.payment_method or '').title()}
Reference:      {invoice.payment_reference or '-'}

Your official money receipt is attached as a PDF for your records.

If you have any questions, please contact us at
{os.environ.get('COMPANY_EMAIL', '')} or {os.environ.get('COMPANY_PHONE', '')}.

Warm regards,
{company_name}
"""

    # ---- HTML body ----
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
        <h2 style="color: #0d5e2a; margin-bottom: 0;">{company_name}</h2>
        <p style="color: #c97a1a; font-style: italic; margin-top: 0;">
          {os.environ.get('COMPANY_TAGLINE', '')}
        </p>
        <hr style="border: none; border-top: 1px solid #0d5e2a;">
        <p>Dear <strong>{customer.customer_name}</strong>,</p>
        <p>Thank you for your payment. Your receipt is attached to this email.</p>

        <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #666;">Receipt No.</td>
              <td style="padding: 6px 0;"><strong>{receipt_no}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Invoice No.</td>
              <td style="padding: 6px 0;">{invoice.invoice_number}</td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Amount Paid</td>
              <td style="padding: 6px 0; color: #0d5e2a;"><strong>Nu. {amount:,.2f}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Paid Date</td>
              <td style="padding: 6px 0;">{paid_str}</td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Method</td>
              <td style="padding: 6px 0;">{(invoice.payment_method or '').title()}</td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Reference</td>
              <td style="padding: 6px 0;">{invoice.payment_reference or '-'}</td></tr>
        </table>

        <p style="color: #666; font-size: 13px;">
          If you have any questions, contact us at
          <a href="mailto:{os.environ.get('COMPANY_EMAIL', '')}">{os.environ.get('COMPANY_EMAIL', '')}</a>
          or {os.environ.get('COMPANY_PHONE', '')}.
        </p>
        <p style="color: #999; font-size: 12px; border-top: 1px solid #eee; padding-top: 8px;">
          {company_name} · {os.environ.get('COMPANY_ADDRESS', '')}
        </p>
      </body>
    </html>
    """

    try:
        msg = Message(
            subject=subject,
            recipients=[to_email],
            sender=sender,
            reply_to=os.environ.get('COMPANY_EMAIL') or sender,
        )
        msg.body = text_body
        msg.html = html_body
        msg.attach(
            filename=f'{receipt_no}.pdf',
            content_type='application/pdf',
            data=pdf_bytes,
        )
        mail.send(msg)
        return {'success': True, 'message': f'Email sent to {to_email}'}

    except Exception as e:
        traceback.print_exc()
        return {'success': False, 'error': str(e)}



# Send report email with with a click attachment
def send_invoice_email(customer, invoice, pdf_bytes, company_name=None):
    """
    Send the invoice PDF to the customer's email.
    Use this for unpaid/outstanding invoices, not receipts.

    Returns dict: {'success': bool, 'message': str, 'error': str|None}
    """
    if not customer:
        return {'success': False, 'error': 'No customer'}

    to_email = (customer.email or '').strip()
    if not to_email:
        return {'success': False, 'error': 'Customer has no email address on file'}

    if not is_configured():
        return {'success': False, 'error': 'SMTP not configured in .env'}

    mail = _get_mail()
    company_name = company_name or os.environ.get('COMPANY_NAME', 'ISP')
    sender = os.environ.get('MAIL_DEFAULT_SENDER') or os.environ.get('MAIL_USERNAME')

    amount = float(invoice.total_amount or 0)
    due_str = invoice.due_date.strftime('%d %b %Y') if invoice.due_date else 'N/A'
    issued_str = invoice.issued_date.strftime('%d %b %Y') if invoice.issued_date else 'N/A'

    subject = f'Invoice {invoice.invoice_number} — Due {due_str} — {company_name}'

    text_body = f"""Dear {customer.customer_name},

Please find your invoice attached.

Invoice No.:    {invoice.invoice_number}
Issued Date:    {issued_str}
Due Date:       {due_str}
Amount Due:     Nu. {amount:,.2f}

Please arrange payment on or before the due date to avoid service interruption.

If you have any questions, please contact us at
{os.environ.get('COMPANY_EMAIL', '')} or {os.environ.get('COMPANY_PHONE', '')}.

Warm regards,
{company_name}
"""

    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; color: #333; max-width: 600px;">
        <h2 style="color: #0d5e2a; margin-bottom: 0;">{company_name}</h2>
        <p style="color: #c97a1a; font-style: italic; margin-top: 0;">
          {os.environ.get('COMPANY_TAGLINE', '')}
        </p>
        <hr style="border: none; border-top: 1px solid #0d5e2a;">
        <p>Dear <strong>{customer.customer_name}</strong>,</p>
        <p>Please find your invoice attached to this email.</p>

        <table style="border-collapse: collapse; width: 100%; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #666;">Invoice No.</td>
              <td style="padding: 6px 0;"><strong>{invoice.invoice_number}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Issued Date</td>
              <td style="padding: 6px 0;">{issued_str}</td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Due Date</td>
              <td style="padding: 6px 0;"><strong style="color: #b03030;">{due_str}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #666;">Amount Due</td>
              <td style="padding: 6px 0; color: #0d5e2a;"><strong>Nu. {amount:,.2f}</strong></td></tr>
        </table>

        <p style="color: #666; font-size: 13px;">
          If you have any questions, contact us at
          <a href="mailto:{os.environ.get('COMPANY_EMAIL', '')}">{os.environ.get('COMPANY_EMAIL', '')}</a>
          or {os.environ.get('COMPANY_PHONE', '')}.
        </p>
        <p style="color: #999; font-size: 12px; border-top: 1px solid #eee; padding-top: 8px;">
          {company_name} · {os.environ.get('COMPANY_ADDRESS', '')}
        </p>
      </body>
    </html>
    """

    try:
        msg = Message(
            subject=subject,
            recipients=[to_email],
            sender=sender,
            reply_to=os.environ.get('COMPANY_EMAIL') or sender,
        )
        msg.body = text_body
        msg.html = html_body
        msg.attach(
            filename=f'{invoice.invoice_number}.pdf',
            content_type='application/pdf',
            data=pdf_bytes,
        )
        mail.send(msg)
        return {'success': True, 'message': f'Sent to {to_email}'}
    except Exception as e:
        traceback.print_exc()
        return {'success': False, 'error': str(e)}


# Send report email with Excel attachment
# ============================================================
def send_report_email(to_emails, subject, body_html, xlsx_bytes=None, filename=None, isp=None):
    """
    Send a report email with an Excel attachment.

    to_emails: list of strings, or a comma-separated string
    subject: email subject
    body_html: HTML body content
    xlsx_bytes: bytes of the Excel file
    filename: filename to attach (e.g., "Monthly_Report_2026_10.xlsx")
    isp: optional ISP object for branding

    Returns {'success': True, 'message': 'Email sent to ...'} or
            {'success': False, 'error': '...'}
    """
    import re
    from flask import current_app
    from flask_mail import Message, Mail

    # Normalize recipients
    if isinstance(to_emails, str):
        to_emails = [e.strip() for e in to_emails.split(',') if e.strip()]

    if not to_emails:
        return {'success': False, 'error': 'No recipients provided'}

    # Validate email format
    EMAIL_REGEX = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
    invalid = [e for e in to_emails if not EMAIL_REGEX.match(e)]
    if invalid:
        return {'success': False, 'error': f'Invalid email(s): {", ".join(invalid)}'}

    # Check SMTP is configured
    if not current_app.config.get('MAIL_USERNAME') or \
       not current_app.config.get('MAIL_PASSWORD'):
        return {'success': False, 'error': 'SMTP not configured (MAIL_USERNAME / MAIL_PASSWORD missing)'}

    try:
        from app import mail

        company_name = 'CustBill'
        if isp and getattr(isp, 'company_name', None):
            company_name = isp.company_name

        msg = Message(
            subject=subject,
            recipients=to_emails,
            html=body_html,
        )
        
        if xlsx_bytes and filename:
            msg.attach(
                filename,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                xlsx_bytes,
        )
        

        mail.send(msg)
        return {'success': True, 'message': f'Email sent to {", ".join(to_emails)}'}

    except Exception as e:
        import traceback
        traceback.print_exc()
        return {'success': False, 'error': str(e)}