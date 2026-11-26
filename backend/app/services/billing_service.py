"""Billing Service — invoice generation, calculation, orchestration"""

from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
import re
import uuid


GST_RATE = Decimal('0.00')
DEFAULT_CURRENCY = 'BTN'
DUE_DAY = 5


def _money(value):
    if value is None:
        return Decimal('0.00')
    return Decimal(str(value)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def extract_mbps(bandwidth):
    """'5M/5M' → 5. '25M/25M' → 25. Empty → 0."""
    if not bandwidth:
        return 0
    m = re.match(r'^\s*(\d+)', str(bandwidth))
    return int(m.group(1)) if m else 0


def extract_vlan_number(customer_id):
    """'vlan65' → '65'. 'vlan2' → '2'."""
    if not customer_id:
        return ''
    m = re.search(r'(\d+)\s*$', str(customer_id))
    return m.group(1) if m else str(customer_id).replace('vlan', '').strip()


def calculate_invoice_due_date(today=None):
    """
    Option B1b:
      • today.day <= 5 → 5th of current month
      • today.day >  5 → 5th of next month
    Handles December → January rollover.
    """
    if today is None:
        today = date.today()

    if today.day <= DUE_DAY:
        return today.replace(day=DUE_DAY)

    if today.month == 12:
        return date(today.year + 1, 1, DUE_DAY)
    return date(today.year, today.month + 1, DUE_DAY)


def calculate_amounts(package, bill_type, other_charges=Decimal('0.00')):
    """
    Compute all money values. GST applies only to MRC.
    Returns a dict of Decimals.
    """
    if package is None:
        raise ValueError('Package is required')

    rate_method = package.rate_method
    rate_value = _money(package.rate_value)
    mbps = extract_mbps(package.bandwidth) if rate_method == 'per_mbps' else None

    if rate_method == 'per_mbps':
        monthly_charge = _money(rate_value * Decimal(mbps or 0))
    elif rate_method == 'fixed':
        monthly_charge = rate_value
    else:
        raise ValueError(f'Unknown rate_method: {rate_method}')

    gst_amount = _money(monthly_charge * GST_RATE)

    installation_fee = Decimal('0.00')
    if bill_type == 'installation':
        installation_fee = _money(package.installation_fee or 0)

    other_charges = _money(other_charges)

    total_amount = _money(
        monthly_charge + gst_amount + installation_fee + other_charges
    )

    return {
        'rate_method': rate_method,
        'rate_value': rate_value,
        'mbps': mbps,
        'monthly_charge': monthly_charge,
        'gst_rate': GST_RATE,
        'gst_amount': gst_amount,
        'installation_fee': installation_fee,
        'other_charges': other_charges,
        'total_amount': total_amount,
    }


def build_invoice_number(vlan_number, year, month):
    return f'INV-{vlan_number}-{year:04d}-{month:02d}'


def build_receipt_number(invoice_id, year=None):
    """MR No. format: MR-<year>-<invoice_id_padded_to_5_digits>"""
    y = year or date.today().year
    return f'MR-{y}-{invoice_id:05d}'


def _next_month(year, month):
    """Return (year, month) for the month AFTER the given one."""
    if month == 12:
        return year + 1, 1
    return year, month + 1


def _default_billing_target(today=None):
    """
    Interpretation A:
      - If today.day >= 25 → next month (new cycle opens on 25th)
      - Else             → current month
    """
    if today is None:
        today = date.today()
    if today.day >= 25:
        return _next_month(today.year, today.month)
    return today.year, today.month


def generate_invoice(
    db, isp_id, customer,
    bill_type='monthly',
    other_charges=Decimal('0.00'),
    other_reason=None,
    notes=None,
    issued_date=None,
    target_year=None,
    target_month=None,
):
    """
    Generate and persist one invoice. Returns (invoice, error_message).

    If target_year/target_month are supplied, the invoice is created for that
    month (used for backfill + the 25th-of-month next-cycle behavior). If not,
    issued_date's year/month is used (backward-compatible with existing code).
    """
    from app.models import Invoice, Package, ISP

    if customer is None:
        return None, 'Customer not found'
    if customer.package_id is None:
        return None, f'Customer {customer.customer_name} has no linked package'

    package = Package.query.filter_by(id=customer.package_id, deleted_at=None).first()
    if not package:
        return None, f'Linked package not found for {customer.customer_name}'

    isp = ISP.query.get(isp_id)
    currency = (isp.billing_currency if isp and isp.billing_currency else DEFAULT_CURRENCY).upper()

    today = issued_date or date.today()

    # ---- Which billing month is this invoice for? ----
    if target_year is not None and target_month is not None:
        invoice_year = int(target_year)
        invoice_month = int(target_month)
    else:
        invoice_year = today.year
        invoice_month = today.month

    vlan_number = extract_vlan_number(customer.customer_id)
    if not vlan_number:
        return None, f'Could not extract VLAN number from {customer.customer_id}'

    invoice_number = build_invoice_number(vlan_number, invoice_year, invoice_month)

    existing = Invoice.query.filter_by(
        isp_id=isp_id,
        customer_id=customer.id,
        invoice_year=invoice_year,
        invoice_month=invoice_month,
        deleted_at=None,
    ).first()
    if existing:
        return None, f'Invoice already exists for {invoice_month:02d}/{invoice_year}: {existing.invoice_number}'

    try:
        amounts = calculate_amounts(package, bill_type, other_charges)
    except Exception as e:
        return None, f'Amount calculation failed: {e}'

    # ---- Due date is always the 5th of the month AFTER the billing month ----
    due_month_year, due_month_month = _next_month(invoice_year, invoice_month)
    due_date = date(due_month_year, due_month_month, DUE_DAY)

    invoice = Invoice(
        uuid=str(uuid.uuid4()),
        isp_id=isp_id,
        customer_id=customer.id,
        invoice_number=invoice_number,
        vlan_number=vlan_number,
        invoice_year=invoice_year,
        invoice_month=invoice_month,
        bill_type=bill_type,
        bandwidth_snapshot=package.bandwidth,
        rate_method=amounts['rate_method'],
        rate_value=amounts['rate_value'],
        mbps=amounts['mbps'],
        monthly_charge=amounts['monthly_charge'],
        gst_rate=amounts['gst_rate'],
        gst_amount=amounts['gst_amount'],
        installation_fee=amounts['installation_fee'],
        other_charges=amounts['other_charges'],
        other_reason=other_reason,
        total_amount=amounts['total_amount'],
        currency=currency,
        status='unpaid',
        issued_date=today,
        due_date=due_date,
        notes=notes,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.session.add(invoice)

    # Keep the customer's due_date in sync (only if this is the latest invoice)
    if not customer.due_date or customer.due_date < due_date:
        customer.due_date = due_date

    return invoice, None


def generate_bulk_monthly(db, isp_id, customer_ids=None,
                          target_year=None, target_month=None):
    """
    Generate monthly invoices for all active customers (or a specific list).

    Args:
        target_year, target_month:
            The billing month to generate for.
            If omitted → default computed by _default_billing_target()
            (next month if today.day >= 25, else current month).

    Behavior:
        - Skips customers who ALREADY have a non-deleted invoice for this month
        - Skips customers with no linked package
        - Deleted invoices are ignored, so re-generation works after deletion
    """
    from app.models import Customer, Invoice

    today = date.today()

    # ---- Determine target month ----
    if target_year is None or target_month is None:
        year, month = _default_billing_target(today)
    else:
        year, month = int(target_year), int(target_month)

    if month < 1 or month > 12:
        return {
            'generated': 0,
            'skipped_existing': 0,
            'error_count': 1,
            'errors_sample': [{'error': f'Invalid month: {month}'}],
            'target_year': year,
            'target_month': month,
        }

    # ---- Customer selection ----
    query = Customer.query.filter_by(isp_id=isp_id, deleted_at=None)
    if customer_ids:
        query = query.filter(Customer.id.in_(customer_ids))
    customers = query.all()

    # ---- Only consider non-deleted invoices for this target month ----
    existing_invoices = Invoice.query.filter_by(
        isp_id=isp_id,
        invoice_year=year,
        invoice_month=month,
        deleted_at=None,
    ).all()

    existing_customer_ids = set(row.customer_id for row in existing_invoices)

    generated = 0
    skipped = 0
    errors = []

    # ---- Issue date for the invoice ----
    # If we're generating for the current month, use today.
    # Otherwise use the 25th of the target month (fallback to the 1st).
    if (year, month) == (today.year, today.month):
        issue_date = today
    else:
        try:
            issue_date = date(year, month, 25)
        except ValueError:
            issue_date = date(year, month, 1)

    for c in customers:
        if c.id in existing_customer_ids:
            skipped += 1
            continue

        if not c.package_id:
            errors.append({
                'customer_id': c.customer_id,
                'customer_name': c.customer_name,
                'error': 'No linked package',
            })
            continue

        try:
            invoice, err = generate_invoice(
                db, isp_id, c,
                bill_type='monthly',
                issued_date=issue_date,
                target_year=year,
                target_month=month,
            )
            if err:
                errors.append({
                    'customer_id': c.customer_id,
                    'customer_name': c.customer_name,
                    'error': err,
                })
            else:
                generated += 1
        except Exception as e:
            import traceback
            cid = None
            cname = None
            try:
                cid = c.customer_id
                cname = c.customer_name
            except Exception:
                pass
            try:
                db.session.rollback()
            except Exception:
                pass
            print(f"❌ Failed to generate for {cid}: {e}")
            traceback.print_exc()
            errors.append({
                'customer_id': cid,
                'customer_name': cname,
                'error': str(e),
            })

    db.session.commit()

    return {
        'generated': generated,
        'skipped_existing': skipped,
        'error_count': len(errors),
        'errors_sample': errors[:30],
        'target_year': year,
        'target_month': month,
    }