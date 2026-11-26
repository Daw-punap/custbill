"""One-time migration: create a User row for each existing ISP.

Run once after deploying the User model, BEFORE switching login over:

    cd /Users/user/venv/custbill/backend
    python -m scripts.migrate_isp_to_user

Safe to run multiple times — skips ISPs that already have a user.
"""

import uuid
from datetime import datetime

from app import create_app, db
from app.models import ISP, User


def main():
    app = create_app()
    with app.app_context():
        # Ensure the users table exists before we query it
        db.create_all()

        isps = ISP.query.all()
        print(f"Found {len(isps)} ISP(s)")

        created = 0
        skipped = 0

        for isp in isps:
            existing = User.query.filter_by(isp_id=isp.id).first()
            if existing:
                print(f"⏭️  ISP {isp.id} ({isp.company_name}) already has users — skipping")
                skipped += 1
                continue

            u = User(
                uuid=str(uuid.uuid4()),
                isp_id=isp.id,
                username=isp.username,
                email=isp.email,
                full_name=isp.company_name,
                password_hash=isp.password_hash,   # reuse existing hash
                role='owner',
                is_active=True,
                created_at=datetime.utcnow(),
                updated_at=datetime.utcnow(),
            )
            db.session.add(u)
            created += 1
            print(f"✅ Created owner user '{u.username}' for ISP {isp.id} ({isp.company_name})")

        db.session.commit()
        print(f"\nDone. Created {created}, skipped {skipped}.")


if __name__ == '__main__':
    main()