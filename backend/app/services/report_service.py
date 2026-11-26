"""Report Service — Metrics calculation and Excel generation"""

from datetime import datetime, date, timedelta
from decimal import Decimal
from io import BytesIO
import traceback


# ============================================================
# Category groupings for expense report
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


class ReportService:
    """Handles monthly/annual/GST/BICMA report generation."""

    def __init__(self, isp_id):
        from app.models import ISP
        self.isp_id = isp_id
        self.isp = ISP.query.get(isp_id)
        if not self.isp:
            raise ValueError(f"ISP {isp_id} not found")

    # ============================================================
    # MONTHLY REPORT — data computation
    # ============================================================
    def compute_monthly_report(self, year, month):
        """
        Compute all monthly metrics for the given service month.
        Returns a dict with every number needed for the Excel.
        """
        from app import db
        from app.models import Invoice, Customer, Expense
        from sqlalchemy import func

        # Month boundaries
        month_start = date(year, month, 1)
        if month == 12:
            month_end = date(year + 1, 1, 1)
        else:
            month_end = date(year, month + 1, 1)

        # ---------- INVOICES ----------
        invoices = Invoice.query.filter(
            Invoice.isp_id == self.isp_id,
            Invoice.invoice_year == year,
            Invoice.invoice_month == month,
            Invoice.deleted_at.is_(None),
        ).all()

        billed = sum(float(i.total_amount or 0) for i in invoices)
        collected = sum(
            float(i.total_amount or 0)
            for i in invoices
            if i.status == 'paid'
        )
        outstanding = billed - collected

        mrr = sum(
            float(i.monthly_charge or 0)
            for i in invoices
            if i.bill_type == 'monthly'
        )

        installation_revenue = sum(
            float(i.installation_fee or 0)
            for i in invoices
        )

        late_fees = sum(
            float(i.other_charges or 0)
            for i in invoices
            if float(i.other_charges or 0) > 0
        )
        discounts = abs(sum(
            float(i.other_charges or 0)
            for i in invoices
            if float(i.other_charges or 0) < 0
        ))

        gst_collected = sum(
            float(i.gst_amount or 0)
            for i in invoices
        )

        # ---------- CUSTOMER MOVEMENT ----------
        closing = Customer.query.filter(
            Customer.isp_id == self.isp_id,
            Customer.deleted_at.is_(None),
            Customer.created_at < datetime.combine(month_end, datetime.min.time()),
        ).count()

        opening = Customer.query.filter(
            Customer.isp_id == self.isp_id,
            Customer.created_at < datetime.combine(month_start, datetime.min.time()),
        ).filter(
            db.or_(
                Customer.deleted_at.is_(None),
                Customer.deleted_at >= datetime.combine(month_start, datetime.min.time()),
            )
        ).count()

        new_customers = Customer.query.filter(
            Customer.isp_id == self.isp_id,
            Customer.created_at >= datetime.combine(month_start, datetime.min.time()),
            Customer.created_at < datetime.combine(month_end, datetime.min.time()),
        ).count()

        churned = Customer.query.filter(
            Customer.isp_id == self.isp_id,
            Customer.deleted_at.isnot(None),
            Customer.deleted_at >= datetime.combine(month_start, datetime.min.time()),
            Customer.deleted_at < datetime.combine(month_end, datetime.min.time()),
        ).count()

        churn_rate = round((churned / opening) * 100, 2) if opening > 0 else 0.0
        collection_rate = round((collected / billed) * 100, 2) if billed > 0 else 0.0
        arpu = round(billed / closing, 2) if closing > 0 else 0.0
        dso = round((outstanding / billed) * 30, 1) if billed > 0 else 0.0

        # ---------- REVENUE BY PACKAGE ----------
        package_map = {}
        for inv in invoices:
            pkg = inv.bandwidth_snapshot or 'Unknown'
            if pkg not in package_map:
                package_map[pkg] = {
                    'package': pkg,
                    'invoice_count': 0,
                    'monthly_charge': 0.0,
                    'gst': 0.0,
                    'total': 0.0,
                    'customers': set(),
                }
            package_map[pkg]['invoice_count'] += 1
            package_map[pkg]['monthly_charge'] += float(inv.monthly_charge or 0)
            package_map[pkg]['gst'] += float(inv.gst_amount or 0)
            package_map[pkg]['total'] += float(inv.total_amount or 0)
            if inv.customer_id:
                package_map[pkg]['customers'].add(inv.customer_id)

        revenue_by_package = sorted(
            [
                {
                    'package': v['package'],
                    'customers': len(v['customers']),
                    'invoice_count': v['invoice_count'],
                    'monthly_charge': round(v['monthly_charge'], 2),
                    'gst': round(v['gst'], 2),
                    'total': round(v['total'], 2),
                    'pct_of_total': round((v['total'] / billed) * 100, 2) if billed > 0 else 0.0,
                }
                for v in package_map.values()
            ],
            key=lambda x: x['total'],
            reverse=True,
        )

        # ---------- PAYMENT METHODS ----------
        method_map = {}
        for inv in invoices:
            if inv.status != 'paid':
                continue
            m = (inv.payment_method or 'unspecified').lower()
            if m not in method_map:
                method_map[m] = {'method': m, 'count': 0, 'total': 0.0}
            method_map[m]['count'] += 1
            method_map[m]['total'] += float(inv.total_amount or 0)

        payment_methods = sorted(
            [
                {
                    'method': v['method'].title(),
                    'count': v['count'],
                    'total': round(v['total'], 2),
                }
                for v in method_map.values()
            ],
            key=lambda x: x['total'],
            reverse=True,
        )

        # ---------- OUTSTANDING INVOICES (with aging) ----------
        today = date.today()
        outstanding_invoices = []
        for inv in invoices:
            if inv.status == 'paid' or inv.status == 'cancelled':
                continue
            days_overdue = 0
            if inv.due_date and inv.due_date < today:
                days_overdue = (today - inv.due_date).days
            outstanding_invoices.append({
                'invoice_number': inv.invoice_number,
                'customer_name': inv.customer.customer_name if inv.customer else '',
                'customer_id': inv.customer.customer_id if inv.customer else '',
                'total_amount': float(inv.total_amount or 0),
                'issued_date': inv.issued_date.isoformat() if inv.issued_date else '',
                'due_date': inv.due_date.isoformat() if inv.due_date else '',
                'days_overdue': days_overdue,
                'aging_bucket': self._aging_bucket(days_overdue),
            })
        outstanding_invoices.sort(key=lambda x: x['days_overdue'], reverse=True)

        # ---------- EXPENSES (this month) ----------
        expenses = Expense.query.filter(
            Expense.isp_id == self.isp_id,
            Expense.expense_year == year,
            Expense.expense_month == month,
            Expense.deleted_at.is_(None),
        ).all()

        total_expenses = sum(float(e.amount or 0) for e in expenses)
        expenses_by_category = {}
        for e in expenses:
            cat = e.category or 'misc'
            if cat not in expenses_by_category:
                expenses_by_category[cat] = {'category': cat, 'count': 0, 'total': 0.0}
            expenses_by_category[cat]['count'] += 1
            expenses_by_category[cat]['total'] += float(e.amount or 0)

        expenses_list = sorted(
            [
                {
                    'category': k,
                    'count': v['count'],
                    'total': round(v['total'], 2),
                }
                for k, v in expenses_by_category.items()
            ],
            key=lambda x: x['total'],
            reverse=True,
        )

        profit = billed - total_expenses

        # ---------- INVOICE DETAIL ----------
        invoice_detail = [
            {
                'invoice_number': i.invoice_number,
                'customer_name': i.customer.customer_name if i.customer else '',
                'customer_id': i.customer.customer_id if i.customer else '',
                'vlan_number': i.vlan_number,
                'bill_type': i.bill_type,
                'bandwidth': i.bandwidth_snapshot or '',
                'monthly_charge': float(i.monthly_charge or 0),
                'gst_amount': float(i.gst_amount or 0),
                'installation_fee': float(i.installation_fee or 0),
                'other_charges': float(i.other_charges or 0),
                'total_amount': float(i.total_amount or 0),
                'status': i.status,
                'issued_date': i.issued_date.isoformat() if i.issued_date else '',
                'due_date': i.due_date.isoformat() if i.due_date else '',
                'paid_date': i.paid_date.isoformat() if i.paid_date else '',
                'payment_method': i.payment_method or '',
                'payment_reference': i.payment_reference or '',
            }
            for i in invoices
        ]
        invoice_detail.sort(key=lambda x: x['invoice_number'])

        # ---------- RETURN EVERYTHING ----------
        return {
            'period': {
                'year': year,
                'month': month,
                'label': date(year, month, 1).strftime('%B %Y'),
            },
            'summary': {
                'opening_customers': opening,
                'closing_customers': closing,
                'new_customers': new_customers,
                'churned_customers': churned,
                'churn_rate': churn_rate,
                'billed': round(billed, 2),
                'collected': round(collected, 2),
                'outstanding': round(outstanding, 2),
                'collection_rate': collection_rate,
                'mrr': round(mrr, 2),
                'installation_revenue': round(installation_revenue, 2),
                'late_fees': round(late_fees, 2),
                'discounts': round(discounts, 2),
                'gst_collected': round(gst_collected, 2),
                'arpu': arpu,
                'dso': dso,
                'total_expenses': round(total_expenses, 2),
                'profit': round(profit, 2),
            },
            'revenue_by_package': revenue_by_package,
            'payment_methods': payment_methods,
            'outstanding_invoices': outstanding_invoices,
            'invoice_detail': invoice_detail,
            'expenses_by_category': expenses_list,
        }

    @staticmethod
    def _aging_bucket(days):
        if days <= 0:
            return 'Not due'
        if days <= 15:
            return '1-15 days'
        if days <= 30:
            return '16-30 days'
        if days <= 60:
            return '31-60 days'
        return '60+ days'

    # ============================================================
    # ANNUAL REPORT — data computation
    # ============================================================
    def compute_annual_report(self, year):
        """Compute all metrics for a full fiscal year (Jan–Dec)."""
        from app import db
        from sqlalchemy import func

        months = []
        for month in range(1, 13):
            m = self.compute_monthly_report(year, month)
            months.append(m)

        totals = {
            'billed': sum(m['summary']['billed'] for m in months),
            'collected': sum(m['summary']['collected'] for m in months),
            'outstanding': sum(m['summary']['outstanding'] for m in months),
            'mrr': sum(m['summary']['mrr'] for m in months),
            'installation_revenue': sum(m['summary']['installation_revenue'] for m in months),
            'late_fees': sum(m['summary']['late_fees'] for m in months),
            'discounts': sum(m['summary']['discounts'] for m in months),
            'gst_collected': sum(m['summary']['gst_collected'] for m in months),
            'total_expenses': sum(m['summary']['total_expenses'] for m in months),
            'new_customers': sum(m['summary']['new_customers'] for m in months),
            'churned_customers': sum(m['summary']['churned_customers'] for m in months),
        }
        totals['profit'] = totals['billed'] - totals['total_expenses']
        totals['collection_rate'] = round(
            (totals['collected'] / totals['billed']) * 100, 2
        ) if totals['billed'] > 0 else 0.0
        totals['avg_arpu'] = round(
            sum(m['summary']['arpu'] for m in months) / 12, 2
        ) if months else 0.0
        totals['avg_churn_rate'] = round(
            sum(m['summary']['churn_rate'] for m in months) / 12, 2
        ) if months else 0.0

        pkg_agg = {}
        for m in months:
            for row in m['revenue_by_package']:
                p = row['package']
                if p not in pkg_agg:
                    pkg_agg[p] = {
                        'package': p,
                        'customers': 0,
                        'total': 0.0,
                        'monthly_charge': 0.0,
                        'gst': 0.0,
                    }
                pkg_agg[p]['customers'] = max(pkg_agg[p]['customers'], row['customers'])
                pkg_agg[p]['total'] += row['total']
                pkg_agg[p]['monthly_charge'] += row['monthly_charge']
                pkg_agg[p]['gst'] += row['gst']

        revenue_by_package = sorted(
            [
                {
                    'package': v['package'],
                    'customers': v['customers'],
                    'total': round(v['total'], 2),
                    'monthly_charge': round(v['monthly_charge'], 2),
                    'gst': round(v['gst'], 2),
                    'pct_of_total': round((v['total'] / totals['billed']) * 100, 2) if totals['billed'] > 0 else 0.0,
                }
                for v in pkg_agg.values()
            ],
            key=lambda x: x['total'],
            reverse=True,
        )

        expense_agg = {}
        for m in months:
            for row in m['expenses_by_category']:
                c = row['category']
                if c not in expense_agg:
                    expense_agg[c] = {'category': c, 'count': 0, 'total': 0.0}
                expense_agg[c]['count'] += row['count']
                expense_agg[c]['total'] += row['total']

        expenses_by_category = sorted(
            [
                {'category': k, 'count': v['count'], 'total': round(v['total'], 2)}
                for k, v in expense_agg.items()
            ],
            key=lambda x: x['total'],
            reverse=True,
        )

        return {
            'period': {'year': year, 'label': f'Year {year}'},
            'totals': totals,
            'monthly_breakdown': [
                {
                    'month': m['period']['label'],
                    'billed': m['summary']['billed'],
                    'collected': m['summary']['collected'],
                    'outstanding': m['summary']['outstanding'],
                    'expenses': m['summary']['total_expenses'],
                    'profit': m['summary']['profit'],
                    'customers': m['summary']['closing_customers'],
                    'new': m['summary']['new_customers'],
                    'churned': m['summary']['churned_customers'],
                    'collection_rate': m['summary']['collection_rate'],
                }
                for m in months
            ],
            'revenue_by_package': revenue_by_package,
            'expenses_by_category': expenses_by_category,
        }

    # ============================================================
    # GST REPORT — data computation
    # ============================================================
    def compute_gst_report(self, year, month=None):
        """
        GST report with customer + invoice number per row.
        If month is None, returns the full year.
        """
        from app.models import Invoice

        query = Invoice.query.filter(
            Invoice.isp_id == self.isp_id,
            Invoice.invoice_year == year,
            Invoice.deleted_at.is_(None),
        )
        if month is not None:
            query = query.filter(Invoice.invoice_month == month)

        invoices = query.order_by(
            Invoice.invoice_month, Invoice.invoice_number
        ).all()

        rows = []
        for inv in invoices:
            rows.append({
                'invoice_number': inv.invoice_number,
                'invoice_month': inv.invoice_month,
                'invoice_date': inv.issued_date.isoformat() if inv.issued_date else '',
                'customer_name': inv.customer.customer_name if inv.customer else '',
                'customer_id': inv.customer.customer_id if inv.customer else '',
                'vlan_number': inv.vlan_number,
                'taxable_amount': float(inv.monthly_charge or 0),
                'gst_rate': float(inv.gst_rate or 0),
                'gst_amount': float(inv.gst_amount or 0),
                'total_amount': float(inv.total_amount or 0),
                'status': inv.status,
            })

        total_taxable = sum(r['taxable_amount'] for r in rows)
        total_gst = sum(r['gst_amount'] for r in rows)
        total_billed = sum(r['total_amount'] for r in rows)

        return {
            'period': {
                'year': year,
                'month': month,
                'label': date(year, month, 1).strftime('%B %Y') if month else f'Year {year}',
            },
            'summary': {
                'total_invoices': len(rows),
                'total_taxable': round(total_taxable, 2),
                'total_gst': round(total_gst, 2),
                'total_billed': round(total_billed, 2),
            },
            'rows': rows,
        }

    # ============================================================
    # BICMA REPORT — data computation
    # ============================================================
    # ============================================================
    # BICMA REPORT — data computation
    # ============================================================
    def compute_bicma_report(self, year, quarter):
        """
        Compute BICMA quarterly report for SKD only.

        Column B = all active customers in that dzongkhag (any package)
        Column C = household customers (bandwidth < 7 Mbps)
        Column D = business/office customers (bandwidth >= 7 Mbps)

        C + D = B always — every active customer is either household or business.

        Since SKD operates only in Samtse, all customers count for Samtse.
        Other dzongkhags are zero-filled.

        Also computes the bandwidth estimate: 1.5 Mbps per active customer,
        rounded to nearest whole number.
        """
        from app.models import Customer
        import re

        DZONGKHAGS = [
            'Bumthang', 'Chhukha', 'Dagana', 'Gasa', 'Haa',
            'Lhuntse', 'Mongar', 'Paro', 'Pema Gatshel', 'Punakha',
            'Samdrup Jongkhar', 'Samtse', 'Sarpang', 'Thimphu', 'Trashigang',
            'Trashiyangtse', 'Trongsa', 'Tsirang', 'Wangdue Phodrang', 'Zhemgang',
        ]

        quarter_months = {
            1: (1, 3),
            2: (4, 6),
            3: (7, 9),
            4: (10, 12),
        }
        month_start, month_end = quarter_months.get(quarter, (1, 3))

        month_names_short = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                             'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
        month_names_full = ['January', 'February', 'March', 'April', 'May', 'June',
                            'July', 'August', 'September', 'October', 'November', 'December']

        start_name = month_names_short[month_start - 1]
        end_name = month_names_full[month_end - 1]
        sheet_label = f"{start_name}-{end_name}"
        title_label = f"{month_names_full[month_start - 1]}-{end_name}, {year}"

        # "1st Quarter, 2026" / "2nd Quarter, 2026" / etc.
        ordinal_map = {1: '1st', 2: '2nd', 3: '3rd', 4: '4th'}
        quarter_label = f"{ordinal_map.get(quarter, f'{quarter}th')} Quarter, {year}"

        active_customers = Customer.query.filter_by(
            isp_id=self.isp_id,
            deleted_at=None,
        ).filter(
            Customer.status == 'active'
        ).all()

        def extract_mbps(bandwidth):
            if not bandwidth:
                return 0
            m = re.match(r'\s*(\d+)', str(bandwidth))
            return int(m.group(1)) if m else 0

        total_b = 0
        total_c = 0
        total_d = 0

        for cust in active_customers:
            total_b += 1
            mbps = extract_mbps(cust.package)
            if mbps >= 7:
                total_d += 1
            else:
                total_c += 1

        # Bandwidth estimate: 1.5 Mbps per active customer, rounded to nearest whole
        bandwidth_mbps = round(1.5 * total_b)

        rows = []
        for dz in DZONGKHAGS:
            if dz == 'Samtse':
                rows.append({
                    'dzongkhag': dz,
                    'total_connected': total_b,
                    'households_5mbps': total_c,
                    'businesses_10mbps': total_d,
                })
            else:
                rows.append({
                    'dzongkhag': dz,
                    'total_connected': 0,
                    'households_5mbps': 0,
                    'businesses_10mbps': 0,
                })

        operator_name = (self.isp.company_name or 'SKD') if self.isp else 'SKD'

        return {
            'period': {
                'year': year,
                'quarter': quarter,
                'month_start': month_start,
                'month_end': month_end,
                'sheet_label': sheet_label,
                'title_label': title_label,
                'quarter_label': quarter_label,
            },
            'operator_name': operator_name,
            'rows': rows,
            'totals': {
                'total_connected': total_b,
                'households_5mbps': total_c,
                'businesses_10mbps': total_d,
            },
            'bandwidth_mbps': bandwidth_mbps,
            'generated_at': datetime.utcnow().isoformat(),
        }
    # ============================================================
    # EXCEL GENERATION — MONTHLY REPORT
    # ============================================================
    def build_monthly_excel(self, year, month):
        """Build the monthly report Excel file. Returns bytes."""
        from openpyxl import Workbook
        from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
        from openpyxl.utils import get_column_letter

        data = self.compute_monthly_report(year, month)

        wb = Workbook()

        # ============ SHEET 1: SUMMARY ============
        ws = wb.active
        ws.title = 'Summary'

        self._write_header_row(
            ws, 1, ['Metric', 'Value'],
            title=f"{self.isp.company_name} — Monthly Report — {data['period']['label']}"
        )

        summary = data['summary']
        summary_rows = [
            ('Opening Customers', summary['opening_customers']),
            ('New Customers', summary['new_customers']),
            ('Churned Customers', summary['churned_customers']),
            ('Closing Customers', summary['closing_customers']),
            ('Churn Rate (%)', summary['churn_rate']),
            ('', ''),
            ('MRR (Nu.)', summary['mrr']),
            ('Installation Revenue (Nu.)', summary['installation_revenue']),
            ('Late Fees (Nu.)', summary['late_fees']),
            ('Discounts (Nu.)', summary['discounts']),
            ('GST Collected (Nu.)', summary['gst_collected']),
            ('', ''),
            ('Billed (Nu.)', summary['billed']),
            ('Collected (Nu.)', summary['collected']),
            ('Outstanding (Nu.)', summary['outstanding']),
            ('Collection Rate (%)', summary['collection_rate']),
            ('ARPU (Nu.)', summary['arpu']),
            ('DSO (days)', summary['dso']),
            ('', ''),
            ('Total Expenses (Nu.)', summary['total_expenses']),
            ('Profit (Nu.)', summary['profit']),
        ]

        row = 3
        for label, value in summary_rows:
            if label == '' and value == '':
                row += 1
                continue
            ws.cell(row=row, column=1, value=label).font = Font(bold=True)
            cell = ws.cell(row=row, column=2, value=value)
            if isinstance(value, float):
                cell.number_format = '#,##0.00'
            row += 1

        ws.column_dimensions['A'].width = 32
        ws.column_dimensions['B'].width = 22

        # ============ SHEET 2: REVENUE BY PACKAGE ============
        ws2 = wb.create_sheet('Revenue by Package')
        self._write_header_row(
            ws2, 1,
            ['Package', 'Customers', 'Invoices', 'Monthly Charge', 'GST', 'Total', '% of Total']
        )
        row = 3
        for p in data['revenue_by_package']:
            ws2.cell(row=row, column=1, value=p['package'])
            ws2.cell(row=row, column=2, value=p['customers'])
            ws2.cell(row=row, column=3, value=p['invoice_count'])
            self._money_cell(ws2.cell(row=row, column=4, value=p['monthly_charge']))
            self._money_cell(ws2.cell(row=row, column=5, value=p['gst']))
            self._money_cell(ws2.cell(row=row, column=6, value=p['total']))
            ws2.cell(row=row, column=7, value=p['pct_of_total']).number_format = '0.00"%"'
            row += 1

        ws2.cell(row=row, column=1, value='TOTAL').font = Font(bold=True)
        ws2.cell(row=row, column=2, value=sum(p['customers'] for p in data['revenue_by_package'])).font = Font(bold=True)
        self._money_cell(ws2.cell(row=row, column=6, value=sum(p['total'] for p in data['revenue_by_package'])), bold=True)

        for col, width in zip('ABCDEFG', [22, 12, 12, 18, 14, 16, 12]):
            ws2.column_dimensions[col].width = width

        # ============ SHEET 3: INVOICE DETAIL ============
        ws3 = wb.create_sheet('Invoice Detail')
        headers = [
            'Invoice #', 'Customer', 'VLAN', 'Type', 'Bandwidth',
            'MRC', 'GST', 'Installation', 'Other', 'Total',
            'Status', 'Issued', 'Due', 'Paid', 'Method', 'Reference'
        ]
        self._write_header_row(ws3, 1, headers)
        row = 3
        for i in data['invoice_detail']:
            ws3.cell(row=row, column=1, value=i['invoice_number'])
            ws3.cell(row=row, column=2, value=i['customer_name'])
            ws3.cell(row=row, column=3, value=i['vlan_number'])
            ws3.cell(row=row, column=4, value=i['bill_type'])
            ws3.cell(row=row, column=5, value=i['bandwidth'])
            self._money_cell(ws3.cell(row=row, column=6, value=i['monthly_charge']))
            self._money_cell(ws3.cell(row=row, column=7, value=i['gst_amount']))
            self._money_cell(ws3.cell(row=row, column=8, value=i['installation_fee']))
            self._money_cell(ws3.cell(row=row, column=9, value=i['other_charges']))
            self._money_cell(ws3.cell(row=row, column=10, value=i['total_amount']))
            ws3.cell(row=row, column=11, value=i['status'])
            ws3.cell(row=row, column=12, value=i['issued_date'])
            ws3.cell(row=row, column=13, value=i['due_date'])
            ws3.cell(row=row, column=14, value=i['paid_date'])
            ws3.cell(row=row, column=15, value=i['payment_method'])
            ws3.cell(row=row, column=16, value=i['payment_reference'])
            row += 1

        widths = [18, 22, 10, 12, 12, 12, 10, 14, 10, 14, 10, 12, 12, 12, 12, 18]
        for i, w in enumerate(widths):
            ws3.column_dimensions[get_column_letter(i+1)].width = w

        # ============ SHEET 4: OUTSTANDING / OVERDUE ============
        ws4 = wb.create_sheet('Outstanding')
        self._write_header_row(
            ws4, 1,
            ['Invoice #', 'Customer', 'VLAN', 'Amount', 'Issued', 'Due', 'Days Overdue', 'Aging']
        )
        row = 3
        for i in data['outstanding_invoices']:
            ws4.cell(row=row, column=1, value=i['invoice_number'])
            ws4.cell(row=row, column=2, value=i['customer_name'])
            ws4.cell(row=row, column=3, value=i['customer_id'])
            self._money_cell(ws4.cell(row=row, column=4, value=i['total_amount']))
            ws4.cell(row=row, column=5, value=i['issued_date'])
            ws4.cell(row=row, column=6, value=i['due_date'])
            ws4.cell(row=row, column=7, value=i['days_overdue'])
            ws4.cell(row=row, column=8, value=i['aging_bucket'])
            row += 1

        for col, width in zip('ABCDEFGH', [18, 22, 10, 14, 12, 12, 14, 14]):
            ws4.column_dimensions[col].width = width

        # ============ SHEET 5: PAYMENT METHODS ============
        ws5 = wb.create_sheet('Payment Methods')
        self._write_header_row(ws5, 1, ['Method', 'Count', 'Total'])
        row = 3
        for p in data['payment_methods']:
            ws5.cell(row=row, column=1, value=p['method'])
            ws5.cell(row=row, column=2, value=p['count'])
            self._money_cell(ws5.cell(row=row, column=3, value=p['total']))
            row += 1
        ws5.column_dimensions['A'].width = 20
        ws5.column_dimensions['B'].width = 10
        ws5.column_dimensions['C'].width = 18

        # ============ SHEET 6: EXPENSES ============
        ws6 = wb.create_sheet('Expenses')
        self._write_header_row(ws6, 1, ['Category', 'Count', 'Total'])
        row = 3
        for e in data['expenses_by_category']:
            ws6.cell(row=row, column=1, value=e['category'].title())
            ws6.cell(row=row, column=2, value=e['count'])
            self._money_cell(ws6.cell(row=row, column=3, value=e['total']))
            row += 1

        ws6.cell(row=row, column=1, value='TOTAL').font = Font(bold=True)
        self._money_cell(ws6.cell(row=row, column=3, value=summary['total_expenses']), bold=True)

        ws6.column_dimensions['A'].width = 22
        ws6.column_dimensions['B'].width = 10
        ws6.column_dimensions['C'].width = 18

        # ---------- Save to BytesIO ----------
        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        return buf.getvalue()

    # ============================================================
    # EXCEL GENERATION — BICMA REPORT
    # ============================================================
    # ============================================================
    # ============================================================
        # ============================================================
    # EXCEL GENERATION — BICMA REPORT
    # ============================================================
    def build_bicma_excel(self, year, quarter):
        """
        Generate the BICMA quarterly report Excel with 3 sheets:

        Sheet 1: 'No.of Int.connections'          — national summary (SKD only)
        Sheet 2: 'Total No.of Int.Subscribtions'  — dzongkhag breakdown (existing)
        Sheet 3: 'Total Internet Bandwidth'       — bandwidth summary (SKD only)
        """
        from openpyxl import Workbook
        from openpyxl.styles import Font, Alignment, Border, Side, PatternFill
        from openpyxl.utils import get_column_letter

        data = self.compute_bicma_report(year, quarter)
        operator_name = data['operator_name']
        # Every sheet reads its customer count from the same source.
        skd_customer_count = data['totals']['total_connected']
        skd_bandwidth = data['bandwidth_mbps']

        # ---------- Styling ----------
        title_font = Font(bold=True, size=12)
        header_font = Font(bold=True, size=10)
        header_fill = PatternFill(start_color='D9E1F2', end_color='D9E1F2', fill_type='solid')
        bold_font = Font(bold=True)
        italic_small = Font(italic=True, size=9, color='666666')
        center_align = Alignment(horizontal='center', vertical='center', wrap_text=True)
        left_align = Alignment(horizontal='left', vertical='center', wrap_text=True)
        thin = Side(border_style='thin', color='999999')
        border = Border(left=thin, right=thin, top=thin, bottom=thin)

        wb = Workbook()

        # ============================================================
        # SHEET 1: 'No.of Int.connections' — SKD only
        # ============================================================
        ws1 = wb.active
        ws1.title = 'No.of Int.connections'

        # Row 1: Title
        ws1.cell(row=1, column=1, value='Number of Internet connections').font = title_font

        # Row 2: Note
        ws1.cell(
            row=2, column=1,
            value='Note: This data is being collected to be submitted to NSB for '
                  'Socio-Economic Indicators Report & also to update the quaterly '
                  "statistics on BICMA's Website."
        ).font = italic_small

        # Row 3: Quarter label — matches the working BICMA format
        ws1.cell(row=3, column=1, value=data['period']['title_label']).font = bold_font

        # Row 4: Header
        h1 = ws1.cell(row=4, column=1, value='Indicators')
        h1.font = header_font
        h1.fill = header_fill
        h1.border = border
        h1.alignment = center_align

        h2 = ws1.cell(row=4, column=2, value=operator_name)
        h2.font = header_font
        h2.fill = header_fill
        h2.border = border
        h2.alignment = center_align

        # Rows 5–15: Indicators
        indicators = [
            'Number of Internet connections',
            '- Leased line connection',
            '- Broadband connection',
            'Number of Mobile Internet Subscribers',
            '- EDGE/GPRS connection',
            '- 3G connection',
            '- 4G connection',
            '5G Connection',
            'Total No. of mobile subscribers',
            'Number of fixed telephone subscribers',
            'Number of telephone exchange station',
        ]

        for i, label in enumerate(indicators):
            r = 5 + i

            lc = ws1.cell(row=r, column=1, value=label)
            lc.border = border
            lc.alignment = left_align

            vc = ws1.cell(row=r, column=2)
            vc.border = border
            vc.alignment = center_align

            # Only the "Leased line connection" row gets a value,
            # and it comes from the SAME source as the dzongkhag sheet.
            if label == '- Leased line connection':
                vc.value = skd_customer_count

        ws1.column_dimensions['A'].width = 42
        ws1.column_dimensions['B'].width = 26

        # ============================================================
        # SHEET 2: 'Total No.of Int.Subscribtions' — existing dzongkhag sheet
        # (unchanged from the working version)
        # ============================================================
        ws = wb.create_sheet('Total No.of Int.Subscribtions')

        # ---------- Row 1: Title ----------
        left_cell = ws.cell(
            row=1, column=1,
            value=f"Name of Operator:  {operator_name}"
        )
        left_cell.font = title_font
        left_cell.alignment = left_align

        month_cell = ws.cell(
            row=1, column=4,
            value=f"Month:   {data['period']['title_label']}"
        )
        month_cell.font = title_font
        month_cell.alignment = Alignment(horizontal='right', vertical='center')

        ws.row_dimensions[1].height = 22

        # ---------- Row 3: Header ----------
        headers = [
            'Dzongkhag',
            'Total Connected to leased line '
            '(irrespective of household or offices), '
            'from the issuance of license till date of data asked on',
            'Total households connected to Leased line '
            'equal to 5Mbps and Above',
            'Total number of Businesses/Offices connected '
            '(if any segregate from the column C and mention here)',
        ]
        for col_idx, h in enumerate(headers, start=1):
            cell = ws.cell(row=3, column=col_idx, value=h)
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = center_align
            cell.border = border

        ws.row_dimensions[3].height = 60

        # ---------- Rows 4–23: Dzongkhag data ----------
        first_data_row = 4
        last_data_row = first_data_row + len(data['rows']) - 1

        for i, row in enumerate(data['rows']):
            r = first_data_row + i
            ws.cell(row=r, column=1, value=row['dzongkhag']).border = border
            ws.cell(row=r, column=2, value=row['total_connected']).border = border
            ws.cell(row=r, column=3, value=row['households_5mbps']).border = border
            ws.cell(row=r, column=4, value=row['businesses_10mbps']).border = border

            ws.cell(row=r, column=2).alignment = center_align
            ws.cell(row=r, column=3).alignment = center_align
            ws.cell(row=r, column=4).alignment = center_align

        # ---------- Row 24: Totals ----------
        totals_row = last_data_row + 1

        ws.cell(row=totals_row, column=1, value='Total').font = bold_font
        ws.cell(row=totals_row, column=1).border = border

        for col_letter, col_idx in [('B', 2), ('C', 3), ('D', 4)]:
            formula = f'=SUM({col_letter}{first_data_row}:{col_letter}{last_data_row})'
            cell = ws.cell(row=totals_row, column=col_idx, value=formula)
            cell.font = bold_font
            cell.border = border
            cell.alignment = center_align

        ws.column_dimensions['A'].width = 24
        ws.column_dimensions['B'].width = 32
        ws.column_dimensions['C'].width = 28
        ws.column_dimensions['D'].width = 32

        ws.freeze_panes = ws.cell(row=first_data_row, column=1)

        # ============================================================
        # SHEET 3: 'Total Internet Bandwidth' — SKD only
        # ============================================================
        ws3 = wb.create_sheet('Total Internet Bandwidth')

        # Row 1: Title
        ws3.cell(
            row=1, column=1, value='Total Internet Bandwidth Usage'
        ).font = title_font

        # Row 3: Quarter label — same format as Sheet 1
        ws3.cell(
            row=3, column=1, value=data['period']['title_label']
        ).font = bold_font

        # Row 4: Header
        h3a = ws3.cell(row=4, column=1, value='Indicators')
        h3a.font = header_font
        h3a.fill = header_fill
        h3a.border = border
        h3a.alignment = center_align

        h3b = ws3.cell(row=4, column=2, value=operator_name)
        h3b.font = header_font
        h3b.fill = header_fill
        h3b.border = border
        h3b.alignment = center_align

        # Row 5: Data — one row only
        ws3.cell(
            row=5, column=1, value='Total Internet Bandwidth Usage'
        ).border = border
        ws3.cell(row=5, column=1).alignment = left_align

        bw_cell = ws3.cell(row=5, column=2, value=skd_bandwidth)
        bw_cell.border = border
        bw_cell.alignment = center_align

        # Row 7: Note
        ws3.cell(
            row=7, column=1,
            value="Note: This data is collected for BICMA's Record keeping "
                  "to see the total bandwidth being used in the country"
        ).font = italic_small

        ws3.column_dimensions['A'].width = 42
        ws3.column_dimensions['B'].width = 26

        # ---------- Save ----------
        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        return buf.getvalue()
    # ============================================================
    # EXCEL GENERATION — ANNUAL REPORT
    # ============================================================
    def build_annual_excel(self, year):
        from openpyxl import Workbook
        from openpyxl.styles import Font
        from openpyxl.utils import get_column_letter

        data = self.compute_annual_report(year)
        wb = Workbook()

        # ============ SHEET 1: ANNUAL SUMMARY ============
        ws = wb.active
        ws.title = 'Annual Summary'

        self._write_header_row(
            ws, 1, ['Metric', 'Value'],
            title=f"{self.isp.company_name} — Annual Report — {year}"
        )

        t = data['totals']
        rows = [
            ('Total Billed (Nu.)', t['billed']),
            ('Total Collected (Nu.)', t['collected']),
            ('Total Outstanding (Nu.)', t['outstanding']),
            ('Overall Collection Rate (%)', t['collection_rate']),
            ('', ''),
            ('Total MRR (Nu.)', t['mrr']),
            ('Installation Revenue (Nu.)', t['installation_revenue']),
            ('Late Fees (Nu.)', t['late_fees']),
            ('Discounts (Nu.)', t['discounts']),
            ('GST Collected (Nu.)', t['gst_collected']),
            ('', ''),
            ('Total Expenses (Nu.)', t['total_expenses']),
            ('Profit (Nu.)', t['profit']),
            ('', ''),
            ('Total New Customers', t['new_customers']),
            ('Total Churned Customers', t['churned_customers']),
            ('Average ARPU (Nu.)', t['avg_arpu']),
            ('Average Churn Rate (%)', t['avg_churn_rate']),
        ]

        row = 3
        for label, value in rows:
            if label == '':
                row += 1
                continue
            ws.cell(row=row, column=1, value=label).font = Font(bold=True)
            cell = ws.cell(row=row, column=2, value=value)
            if isinstance(value, float):
                cell.number_format = '#,##0.00'
            row += 1

        ws.column_dimensions['A'].width = 32
        ws.column_dimensions['B'].width = 22

        # ============ SHEET 2: MONTHLY BREAKDOWN ============
        ws2 = wb.create_sheet('Monthly Breakdown')
        headers = [
            'Month', 'Billed', 'Collected', 'Outstanding', 'Expenses',
            'Profit', 'Customers', 'New', 'Churned', 'Collection %'
        ]
        self._write_header_row(ws2, 1, headers)
        row = 3
        for m in data['monthly_breakdown']:
            ws2.cell(row=row, column=1, value=m['month'])
            self._money_cell(ws2.cell(row=row, column=2, value=m['billed']))
            self._money_cell(ws2.cell(row=row, column=3, value=m['collected']))
            self._money_cell(ws2.cell(row=row, column=4, value=m['outstanding']))
            self._money_cell(ws2.cell(row=row, column=5, value=m['expenses']))
            self._money_cell(ws2.cell(row=row, column=6, value=m['profit']))
            ws2.cell(row=row, column=7, value=m['customers'])
            ws2.cell(row=row, column=8, value=m['new'])
            ws2.cell(row=row, column=9, value=m['churned'])
            ws2.cell(row=row, column=10, value=m['collection_rate']).number_format = '0.00"%"'
            row += 1

        ws2.cell(row=row, column=1, value='TOTAL').font = Font(bold=True)
        self._money_cell(ws2.cell(row=row, column=2, value=t['billed']), bold=True)
        self._money_cell(ws2.cell(row=row, column=3, value=t['collected']), bold=True)
        self._money_cell(ws2.cell(row=row, column=4, value=t['outstanding']), bold=True)
        self._money_cell(ws2.cell(row=row, column=5, value=t['total_expenses']), bold=True)
        self._money_cell(ws2.cell(row=row, column=6, value=t['profit']), bold=True)
        ws2.cell(row=row, column=8, value=t['new_customers']).font = Font(bold=True)
        ws2.cell(row=row, column=9, value=t['churned_customers']).font = Font(bold=True)

        for i, w in enumerate([14, 14, 14, 14, 14, 14, 12, 10, 10, 12]):
            ws2.column_dimensions[get_column_letter(i+1)].width = w

        # ============ SHEET 3: REVENUE BY PACKAGE (ANNUAL) ============
        ws3 = wb.create_sheet('Revenue by Package')
        self._write_header_row(
            ws3, 1,
            ['Package', 'Customers (max)', 'Monthly Charge', 'GST', 'Total', '% of Total']
        )
        row = 3
        for p in data['revenue_by_package']:
            ws3.cell(row=row, column=1, value=p['package'])
            ws3.cell(row=row, column=2, value=p['customers'])
            self._money_cell(ws3.cell(row=row, column=3, value=p['monthly_charge']))
            self._money_cell(ws3.cell(row=row, column=4, value=p['gst']))
            self._money_cell(ws3.cell(row=row, column=5, value=p['total']))
            ws3.cell(row=row, column=6, value=p['pct_of_total']).number_format = '0.00"%"'
            row += 1

        for i, w in enumerate([22, 16, 18, 14, 16, 12]):
            ws3.column_dimensions[get_column_letter(i+1)].width = w

        # ============ SHEET 4: EXPENSES (ANNUAL) ============
        ws4 = wb.create_sheet('Expenses')
        self._write_header_row(ws4, 1, ['Category', 'Count', 'Total'])
        row = 3
        for e in data['expenses_by_category']:
            ws4.cell(row=row, column=1, value=e['category'].title())
            ws4.cell(row=row, column=2, value=e['count'])
            self._money_cell(ws4.cell(row=row, column=3, value=e['total']))
            row += 1

        ws4.cell(row=row, column=1, value='TOTAL').font = Font(bold=True)
        self._money_cell(ws4.cell(row=row, column=3, value=t['total_expenses']), bold=True)

        ws4.column_dimensions['A'].width = 22
        ws4.column_dimensions['B'].width = 10
        ws4.column_dimensions['C'].width = 18

        # ============ SHEET 5: GST SUMMARY ============
        ws5 = wb.create_sheet('GST Summary')
        self._write_header_row(ws5, 1, ['Month', 'Taxable Sales', 'GST Amount'])
        row = 3
        ws5.cell(row=row, column=1, value='Annual Total').font = Font(bold=True)
        self._money_cell(ws5.cell(row=row, column=2, value=t['mrr']), bold=True)
        self._money_cell(ws5.cell(row=row, column=3, value=t['gst_collected']), bold=True)

        ws5.column_dimensions['A'].width = 22
        ws5.column_dimensions['B'].width = 18
        ws5.column_dimensions['C'].width = 18

        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        return buf.getvalue()

    # ============================================================
    # EXCEL GENERATION — GST REPORT
    # ============================================================
    def build_gst_excel(self, year, month=None):
        from openpyxl import Workbook
        from openpyxl.styles import Font
        from openpyxl.utils import get_column_letter

        data = self.compute_gst_report(year, month)
        wb = Workbook()
        ws = wb.active
        ws.title = 'GST Report'

        title = f"{self.isp.company_name} — GST Report — {data['period']['label']}"
        headers = [
            'Invoice #', 'Month', 'Invoice Date', 'Customer', 'VLAN',
            'Taxable Amount', 'GST Rate', 'GST Amount', 'Total', 'Status'
        ]
        self._write_header_row(ws, 1, headers, title=title)

        row = 3
        for r in data['rows']:
            ws.cell(row=row, column=1, value=r['invoice_number'])
            ws.cell(row=row, column=2, value=r['invoice_month'])
            ws.cell(row=row, column=3, value=r['invoice_date'])
            ws.cell(row=row, column=4, value=r['customer_name'])
            ws.cell(row=row, column=5, value=r['vlan_number'])
            self._money_cell(ws.cell(row=row, column=6, value=r['taxable_amount']))
            ws.cell(row=row, column=7, value=r['gst_rate'] * 100).number_format = '0.00"%"'
            self._money_cell(ws.cell(row=row, column=8, value=r['gst_amount']))
            self._money_cell(ws.cell(row=row, column=9, value=r['total_amount']))
            ws.cell(row=row, column=10, value=r['status'])
            row += 1

        ws.cell(row=row, column=1, value='TOTAL').font = Font(bold=True)
        self._money_cell(ws.cell(row=row, column=6, value=data['summary']['total_taxable']), bold=True)
        self._money_cell(ws.cell(row=row, column=8, value=data['summary']['total_gst']), bold=True)
        self._money_cell(ws.cell(row=row, column=9, value=data['summary']['total_billed']), bold=True)

        for i, w in enumerate([18, 8, 14, 22, 10, 14, 10, 12, 14, 10]):
            ws.column_dimensions[get_column_letter(i+1)].width = w

        buf = BytesIO()
        wb.save(buf)
        buf.seek(0)
        return buf.getvalue()

    # ============================================================
    # Helpers for Excel styling
    # ============================================================
    @staticmethod
    def _write_header_row(ws, start_row, headers, title=None):
        """Write a title row + styled header row."""
        from openpyxl.styles import Font, PatternFill, Alignment

        current_row = start_row
        if title:
            title_cell = ws.cell(row=current_row, column=1, value=title)
            title_cell.font = Font(bold=True, size=14)
            ws.merge_cells(
                start_row=current_row,
                start_column=1,
                end_row=current_row,
                end_column=len(headers)
            )
            current_row += 2

        fill = PatternFill(start_color='1976D2', end_color='1976D2', fill_type='solid')
        white_bold = Font(bold=True, color='FFFFFF')
        for col, header in enumerate(headers, start=1):
            cell = ws.cell(row=current_row, column=col, value=header)
            cell.font = white_bold
            cell.fill = fill
            cell.alignment = Alignment(horizontal='left', vertical='center')

    @staticmethod
    def _money_cell(cell, bold=False):
        """Format a cell as Nu. money."""
        from openpyxl.styles import Font
        cell.number_format = '#,##0.00'
        if bold:
            cell.font = Font(bold=True)