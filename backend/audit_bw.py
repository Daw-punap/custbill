# audit_bw.py
from app import create_app, db
from app.models import Customer, Package

app = create_app()

with app.app_context():
    pkg_by_bw = {
        p.bandwidth.strip().lower(): p
        for p in Package.query.filter_by(deleted_at=None, is_active=True).all()
    }

    mismatches, orphan, unmatched = [], [], []
    for cu in Customer.query.filter(Customer.deleted_at.is_(None)).all():
        want = (cu.package or '').strip().lower()
        if not want:
            continue
        pk = Package.query.get(cu.package_id) if cu.package_id else None
        if not pk or pk.deleted_at:
            orphan.append((cu.customer_id, cu.package, cu.package_id))
            continue
        if (pk.bandwidth or '').strip().lower() != want:
            mismatches.append((cu.customer_id, cu.package, '->', pk.bandwidth, 'pkg_id=', pk.id))
        if want not in pkg_by_bw:
            unmatched.append((cu.customer_id, cu.package))

    print(f"=== MISMATCHED ({len(mismatches)}) ===")
    for r in mismatches:
        print("  ", r)

    print(f"\n=== ORPHANED / MISSING PKG ({len(orphan)}) ===")
    for r in orphan:
        print("  ", r)

    print(f"\n=== NO MATCHING PKG ({len(unmatched)}) ===")
    for r in unmatched:
        print("  ", r)