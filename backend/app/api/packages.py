"""Package Management API Routes"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import ISP, Package, Customer
from datetime import datetime
import traceback
import uuid
import re

packages_bp = Blueprint('packages', __name__)


def _get_isp_id():
    """Resolve ISP id from the JWT identity."""
    try:
        return int(get_jwt_identity())
    except (ValueError, TypeError):
        return None


def _norm_bandwidth(s):
    """Normalize a bandwidth string for comparison: strip, lower, drop all whitespace."""
    return re.sub(r'\s+', '', (s or '').strip().lower())


# ============================================================
# GET /api/packages — list all active packages for this ISP
# ============================================================
@packages_bp.route('', methods=['GET'])
@jwt_required()
def list_packages():
    try:
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        include_inactive = request.args.get('include_inactive', 'false').lower() == 'true'
        query = Package.query.filter_by(isp_id=isp_id, deleted_at=None)
        if not include_inactive:
            query = query.filter_by(is_active=True)

        packages = query.order_by(Package.rate_value, Package.bandwidth).all()
        return jsonify({
            'total': len(packages),
            'packages': [p.to_dict() for p in packages],
        }), 200
    except Exception as e:
        print(f"❌ List packages error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/packages — create a new package
# ============================================================
@packages_bp.route('', methods=['POST'])
@jwt_required()
def create_package():
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        if not ISP.query.get(isp_id):
            return jsonify({'error': 'ISP not found'}), 404

        data = request.json or {}
        name = (data.get('name') or '').strip()
        bandwidth = (data.get('bandwidth') or '').strip()
        rate_method = (data.get('rate_method') or '').strip()

        if not name:
            return jsonify({'error': 'name is required'}), 400
        if not bandwidth:
            return jsonify({'error': 'bandwidth is required'}), 400
        if rate_method not in ('per_mbps', 'fixed'):
            return jsonify({'error': "rate_method must be 'per_mbps' or 'fixed'"}), 400

        try:
            rate_value = float(data.get('rate_value'))
        except (TypeError, ValueError):
            return jsonify({'error': 'rate_value must be a number'}), 400
        if rate_value <= 0:
            return jsonify({'error': 'rate_value must be greater than 0'}), 400

        try:
            installation_fee = float(data.get('installation_fee', 2000.00))
        except (TypeError, ValueError):
            return jsonify({'error': 'installation_fee must be a number'}), 400

        existing = Package.query.filter_by(
            isp_id=isp_id, bandwidth=bandwidth, deleted_at=None
        ).first()
        if existing:
            return jsonify({'error': f'A package for {bandwidth} already exists'}), 400

        pkg = Package(
            uuid=str(uuid.uuid4()),
            isp_id=isp_id,
            name=name,
            bandwidth=bandwidth,
            rate_method=rate_method,
            rate_value=rate_value,
            installation_fee=installation_fee,
            description=data.get('description'),
            is_active=bool(data.get('is_active', True)),
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        db.session.add(pkg)
        db.session.commit()
        return jsonify({'message': 'Package created', 'package': pkg.to_dict()}), 201
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Create package error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# PUT /api/packages/<id> — update a package
# ============================================================
@packages_bp.route('/<int:package_id>', methods=['PUT'])
@jwt_required()
def update_package(package_id):
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        pkg = Package.query.filter_by(
            id=package_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not pkg:
            return jsonify({'error': 'Package not found'}), 404

        data = request.json or {}

        if 'name' in data:
            pkg.name = (data['name'] or '').strip()
            if not pkg.name:
                return jsonify({'error': 'name cannot be empty'}), 400

        if 'bandwidth' in data:
            new_bw = (data['bandwidth'] or '').strip()
            if not new_bw:
                return jsonify({'error': 'bandwidth cannot be empty'}), 400
            dup = Package.query.filter(
                Package.isp_id == isp_id,
                Package.bandwidth == new_bw,
                Package.id != pkg.id,
                Package.deleted_at.is_(None),
            ).first()
            if dup:
                return jsonify({'error': f'A package for {new_bw} already exists'}), 400
            pkg.bandwidth = new_bw

        if 'rate_method' in data:
            if data['rate_method'] not in ('per_mbps', 'fixed'):
                return jsonify({'error': "rate_method must be 'per_mbps' or 'fixed'"}), 400
            pkg.rate_method = data['rate_method']

        if 'rate_value' in data:
            try:
                pkg.rate_value = float(data['rate_value'])
            except (TypeError, ValueError):
                return jsonify({'error': 'rate_value must be a number'}), 400
            if pkg.rate_value <= 0:
                return jsonify({'error': 'rate_value must be greater than 0'}), 400

        if 'installation_fee' in data:
            try:
                pkg.installation_fee = float(data['installation_fee'])
            except (TypeError, ValueError):
                return jsonify({'error': 'installation_fee must be a number'}), 400

        if 'description' in data:
            pkg.description = data['description']
        if 'is_active' in data:
            pkg.is_active = bool(data['is_active'])

        pkg.updated_at = datetime.utcnow()
        db.session.commit()

        # Warn if any customers still reference this package and their
        # package text no longer matches the (possibly changed) bandwidth.
        affected = Customer.query.filter_by(
            isp_id=isp_id, package_id=pkg.id, deleted_at=None
        ).count()

        return jsonify({
            'message': 'Package updated',
            'package': pkg.to_dict(),
            'customers_referencing': affected,
        }), 200
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Update package error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# DELETE /api/packages/<id> — soft delete
# ============================================================
@packages_bp.route('/<int:package_id>', methods=['DELETE'])
@jwt_required()
def delete_package(package_id):
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        pkg = Package.query.filter_by(
            id=package_id, isp_id=isp_id, deleted_at=None
        ).first()
        if not pkg:
            return jsonify({'error': 'Package not found'}), 404

        in_use = Customer.query.filter_by(
            isp_id=isp_id, package_id=package_id, deleted_at=None
        ).count()

        pkg.deleted_at = datetime.utcnow()
        pkg.is_active = False
        db.session.commit()
        return jsonify({'message': 'Package deleted', 'was_in_use_by': in_use}), 200
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Delete package error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# POST /api/packages/match-customers — bulk-link / re-link customers
# ============================================================
@packages_bp.route('/match-customers', methods=['POST'])
@jwt_required()
def match_customers_to_packages():
    """
    Walk through all customers and align their package_id to the Package
    whose bandwidth matches their `package` text field.

    - Links customers that have no package_id yet.
    - RE-LINKS customers whose current package's bandwidth no longer matches
      their `package` text (e.g. after a package's bandwidth was edited,
      or after packages were recreated).
    - Reports customers whose package text has no matching active package.
    """
    try:
        from app import db
        isp_id = _get_isp_id()
        if isp_id is None:
            return jsonify({'error': 'Invalid user ID'}), 400

        packages = Package.query.filter_by(
            isp_id=isp_id, deleted_at=None, is_active=True
        ).all()
        pkg_by_bw = {}
        for p in packages:
            pkg_by_bw.setdefault(_norm_bandwidth(p.bandwidth), p)

        customers = Customer.query.filter_by(
            isp_id=isp_id, deleted_at=None
        ).all()

        matched = 0
        relinked = 0
        unmatched = []

        for c in customers:
            want = _norm_bandwidth(c.package)
            if not want:
                continue

            pkg = pkg_by_bw.get(want)
            if not pkg:
                unmatched.append({
                    'customer_id': c.customer_id,
                    'customer_name': c.customer_name,
                    'package': c.package,
                })
                continue

            current = Package.query.get(c.package_id) if c.package_id else None
            if current and _norm_bandwidth(current.bandwidth) == want:
                continue  # already correct — skip

            if c.package_id:
                relinked += 1
            else:
                matched += 1
            c.package_id = pkg.id

        db.session.commit()
        return jsonify({
            'matched': matched,
            'relinked': relinked,
            'unmatched_count': len(unmatched),
            'unmatched_sample': unmatched[:30],
            'message': (
                f'{matched} linked, {relinked} re-linked, '
                f'{len(unmatched)} unmatched'
            ),
        }), 200
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Match customers error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500