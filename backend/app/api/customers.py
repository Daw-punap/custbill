"""Customer Management API Routes"""

from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import Customer, ISP
from app.services.customer_service import CustomerService
from datetime import datetime
import traceback
import pandas as pd
from io import BytesIO

customers_bp = Blueprint('customers', __name__)

# ============ GET CUSTOMERS ============
@customers_bp.route('', methods=['GET'])
@jwt_required()
def get_customers():
    """Get all customers for the current ISP"""
    try:
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 50, type=int)
        search = request.args.get('search', '')
        
        query = Customer.query.filter_by(isp_id=isp_id, deleted_at=None)
        
        if search:
            query = query.filter(
                (Customer.customer_name.ilike(f'%{search}%')) |
                (Customer.customer_id.ilike(f'%{search}%')) |
                (Customer.ip_address.ilike(f'%{search}%'))
            )
        
        paginated = query.order_by(Customer.customer_name).paginate(page=page, per_page=per_page)
        
        customers = [c.to_dict() for c in paginated.items]
        
        return jsonify({
            'customers': customers,
            'total': paginated.total,
            'page': page,
            'per_page': per_page,
            'pages': paginated.pages
        }), 200
        
    except Exception as e:
        print(f"❌ Customers error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============ ADD CUSTOMER ============
@customers_bp.route('', methods=['POST'])
@jwt_required()
def add_customer():
    """Add a new customer to database only (without router config)"""
    try:
        from app import db
        import uuid
        
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        data = request.json
        
        required = ['customer_name', 'customer_id']
        for field in required:
            if field not in data:
                return jsonify({'error': f'Missing required field: {field}'}), 400
        
        existing = Customer.query.filter_by(
            isp_id=isp_id,
            customer_id=data['customer_id'],
            deleted_at=None
        ).first()
        
        if existing:
            return jsonify({'error': 'Customer with this ID already exists'}), 400
        
        customer_count = Customer.query.filter_by(isp_id=isp_id, deleted_at=None).count()
        
        if customer_count >= isp.max_customers:
            return jsonify({'error': 'Customer limit reached'}), 403
        
        customer = Customer(
            isp_id=isp_id,
            uuid=str(uuid.uuid4()),
            customer_name=data['customer_name'],
            customer_id=data['customer_id'],
            ip_address=data.get('ip_address'),
            mac_address=data.get('mac_address'),
            email=data.get('email'), 
            payment_status=data.get('payment_status', 'pending'),
            package=data.get('package'),
            due_date=datetime.strptime(data['due_date'], '%Y-%m-%d').date() if data.get('due_date') else None,
            notes=data.get('notes')
        )
        
        db.session.add(customer)
        db.session.commit()
        
        return jsonify({
            'message': 'Customer added successfully',
            'customer_id': customer.id
        }), 201
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Add customer error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============ CREATE WITH ROUTER ============
@customers_bp.route('/create-with-router', methods=['POST'])
@jwt_required()
def create_customer_with_router():
    """Create a new customer with full router configuration"""
    try:
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        data = request.json
        
        required = ['customer_name', 'vlan_id', 'parent_interface', 'ip_subnet', 'bandwidth']
        for field in required:
            if field not in data or not data[field]:
                return jsonify({'error': f'Missing required field: {field}'}), 400
        
        service = CustomerService(isp_id)
        result = service.create_customer_with_router_config(data)
        
        if result.get('success'):
            return jsonify(result), 201
        else:
            return jsonify(result), 400
            
    except Exception as e:
        print(f"❌ Create customer error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============ GET ROUTER INTERFACES ============
@customers_bp.route('/router-interfaces', methods=['GET'])
@jwt_required()
def get_router_interfaces():
    """Get available ethernet interfaces from router for dropdown"""
    try:
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        service = CustomerService(isp_id)
        result = service.get_router_interfaces()
        
        return jsonify(result), 200
            
    except Exception as e:
        print(f"❌ Get interfaces error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============ UPDATE CUSTOMER ============
@customers_bp.route('/<int:customer_id>', methods=['PUT'])
@jwt_required()
def update_customer(customer_id):
    """
    Update a customer in the local database, and optionally
    push the changes to the MikroTik router:
      - payment_status → enable/disable VLAN
      - customer_name  → update VLAN comment on the router
      - package        → update queue max-limit on the router
      - new_vlan_id    → rename the VLAN on the router + update DB customer_id
      - parent_interface → re-parent the VLAN on the router
    """
    try:
        from app import db

        current_user_id = int(get_jwt_identity())

        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404

        isp_id = isp.id

        customer = Customer.query.filter_by(
            id=customer_id, isp_id=isp_id, deleted_at=None
        ).first()

        if not customer:
            return jsonify({'error': 'Customer not found'}), 404

        data = request.json or {}

        # Capture old values BEFORE we overwrite them
        old_payment_status = customer.payment_status
        old_customer_name = customer.customer_name
        old_package = customer.package
        old_vlan_name = customer.customer_id
        old_vlan_id = (
            int(old_vlan_name.replace('vlan', ''))
            if old_vlan_name and old_vlan_name.startswith('vlan')
            else None
        )

        allowed_fields = [
            'customer_name', 'ip_address', 'mac_address', 'email',
            'payment_status', 'package', 'due_date', 'notes', 'status',
        ]

        for field in allowed_fields:
            if field in data:
                if field == 'due_date' and data[field]:
                    setattr(customer, field,
                            datetime.strptime(data[field], '%Y-%m-%d').date())
                else:
                    setattr(customer, field, data[field])

        # New VLAN ID? (only if different from current)
        new_vlan_id = data.get('new_vlan_id')
        vlan_change_requested = (
            new_vlan_id is not None
            and old_vlan_id is not None
            and int(new_vlan_id) != old_vlan_id
        )

        # Parent interface (may or may not be in the payload)
        parent_interface = data.get('parent_interface')

        customer.last_updated = datetime.now()
        db.session.commit()

        # ---- Optional router push ----
        router_result = None
        push_to_router = data.get('push_to_router', True)

        if push_to_router:
            actions = []

            # ---- (A) VLAN rename / re-parent (must happen first) ----
            if vlan_change_requested or parent_interface:
                try:
                    service = CustomerService(isp_id)
                    service._get_isp()
                    service._connect_to_router()

                    rename_result = service.rename_vlan_on_router(
                        old_vlan_name=old_vlan_name,
                        new_vlan_id=int(new_vlan_id) if vlan_change_requested else old_vlan_id,
                        parent_interface=parent_interface,
                    )

                    service._close_connection()

                    if rename_result.get('success'):
                        if vlan_change_requested:
                            # Update the DB customer_id to the new VLAN name
                            customer.customer_id = rename_result['new_vlan_name']
                            db.session.commit()
                            actions.append({
                                'action': 'rename_vlan',
                                'success': True,
                                'new_vlan_name': rename_result['new_vlan_name'],
                            })
                        if parent_interface:
                            actions.append({
                                'action': 'reparent_vlan',
                                'success': True,
                                'new_parent': parent_interface,
                            })
                    else:
                        actions.append({
                            'action': 'rename_vlan',
                            'success': False,
                            'error': rename_result.get('error'),
                        })
                except Exception as e:
                    traceback.print_exc()
                    actions.append({
                        'action': 'rename_vlan',
                        'success': False,
                        'error': str(e),
                    })

            # ---- (B) Other router pushes (comment, queue, enable/disable) ----
            db.session.refresh(customer)

            try:
                other_result = _push_customer_edits_to_router(
                    isp, customer,
                    old_payment_status=old_payment_status,
                    old_customer_name=old_customer_name,
                    old_package=old_package,
                )
                if other_result.get('actions'):
                    actions.extend(other_result['actions'])
            except Exception as e:
                print(f"⚠️ Router push after edit failed: {e}")
                traceback.print_exc()
                actions.append({
                    'action': 'other_push',
                    'success': False,
                    'error': str(e),
                })

            router_result = {
                'success': all(a.get('success') for a in actions) if actions else True,
                'actions': actions,
            }

        return jsonify({
            'message': 'Customer updated successfully',
            'customer': customer.to_dict(),
            'router_result': router_result,
        }), 200

    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Update customer error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ============================================================
# Helper: push customer edits to the router
# ============================================================
def _push_customer_edits_to_router(
    isp, customer,
    old_payment_status=None,
    old_customer_name=None,
    old_package=None,
):
    """
    After a customer is edited, reconcile the router state:

      1. payment_status → enable/disable VLAN
      2. customer_name  → update VLAN comment on the router
      3. package        → update queue max-limit on the router
    """
    from app.api.router import (
        connect_to_mikrotik, check_vlan_status_on_router,
        enable_vlan_on_router, disable_vlan_on_router,
    )
    from app.utils.encryption import decrypt_password

    vlan_name = customer.customer_id
    if not vlan_name:
        return {'success': False, 'error': 'No VLAN assigned to this customer'}

    router_password = decrypt_password(isp.router_password)
    ssh = None
    actions = []

    try:
        ssh = connect_to_mikrotik({
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 22,
        })

        current_status = check_vlan_status_on_router(ssh, vlan_name)
        if current_status == 'not_found':
            return {
                'success': False,
                'error': f'VLAN {vlan_name} not found on router',
            }

        # ---- 1. payment_status reconciliation ----
        target = customer.payment_status
        if target == 'paid' and current_status == 'disabled':
            r = enable_vlan_on_router(ssh, vlan_name)
            actions.append({'action': 'enable_vlan', 'success': r.get('success', False)})
        elif target == 'no' and current_status == 'enabled':
            r = disable_vlan_on_router(ssh, vlan_name)
            actions.append({'action': 'disable_vlan', 'success': r.get('success', False)})

        # ---- 2. customer_name → VLAN comment ----
        if old_customer_name and old_customer_name != customer.customer_name:
            safe_comment = (customer.customer_name or '').replace('"', '\\"')
            cmd = (
                f'/interface vlan set [find name={vlan_name}] '
                f'comment="{safe_comment}"'
            )
            stdin, stdout, stderr = ssh.exec_command(cmd, timeout=10)
            err = ''
            try:
                err = stderr.read().decode('utf-8', errors='ignore')
            except Exception:
                pass
            ok = not (err and 'failure' in err.lower())
            actions.append({
                'action': 'update_comment',
                'success': ok,
                'new_name': customer.customer_name,
                'error': err if not ok else None,
            })

        # ---- 3. package → queue max-limit ----
        if old_package != customer.package and customer.package:
            cmd = (
                f'/queue simple set [find target={vlan_name}] '
                f'max-limit={customer.package}'
            )
            stdin, stdout, stderr = ssh.exec_command(cmd, timeout=10)
            err = ''
            try:
                err = stderr.read().decode('utf-8', errors='ignore')
            except Exception:
                pass
            ok = not (err and 'failure' in err.lower())
            actions.append({
                'action': 'update_queue',
                'success': ok,
                'new_package': customer.package,
                'error': err if not ok else None,
            })

        if not actions:
            return {
                'success': True,
                'actions': [],
                'message': 'No router-relevant changes detected',
                'current_vlan_status': current_status,
            }

        all_ok = all(a.get('success') for a in actions)
        return {
            'success': all_ok,
            'actions': actions,
            'current_vlan_status': current_status,
        }

    finally:
        if ssh is not None:
            try:
                ssh.close()
            except Exception as e:
                print(f"⚠️ Error closing SSH (ignored): {e}")

# ============ DELETE CUSTOMER ============
@customers_bp.route('/<int:customer_id>', methods=['DELETE'])
@jwt_required()
def delete_customer(customer_id):
    """Delete a customer (soft delete)"""
    try:
        from app import db
        
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        customer = Customer.query.filter_by(id=customer_id, isp_id=isp_id, deleted_at=None).first()
        
        if not customer:
            return jsonify({'error': 'Customer not found'}), 404
        
        customer.deleted_at = datetime.now()
        customer.status = 'deleted'
        db.session.commit()
        
        return jsonify({'message': 'Customer deleted successfully'}), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

# ============ DELETE FROM ROUTER ============
@customers_bp.route('/<int:customer_id>/delete-from-router', methods=['DELETE'])
@jwt_required()
def delete_customer_from_router(customer_id):
    """Delete a customer from both database and router"""
    try:
        from app import db
        from app.api.router import connect_to_mikrotik
        from app.utils.encryption import decrypt_password
        
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        customer = Customer.query.filter_by(id=customer_id, isp_id=isp_id, deleted_at=None).first()
        
        if not customer:
            return jsonify({'error': 'Customer not found'}), 404
        
        vlan_name = customer.customer_id
        customer_name = customer.customer_name
        
        results = {}
        router_deleted = False
        
        try:
            router_password = decrypt_password(isp.router_password)
            router_config = {
                'host': isp.router_host,
                'username': isp.router_username,
                'password': router_password,
                'port': isp.router_port or 2222
            }
            
            print(f"🔌 Connecting to MikroTik router to delete {customer_name}...")
            ssh_client = connect_to_mikrotik(router_config)
            
            print(f"📡 Deleting queue for {vlan_name}...")
            queue_cmd = f'/queue simple remove [find target={vlan_name}]'
            stdin, stdout, stderr = ssh_client.exec_command(queue_cmd)
            error = stderr.read().decode()
            if error and 'failure' in error.lower():
                results['queue'] = {'action': 'failed', 'error': error}
            else:
                results['queue'] = {'action': 'deleted', 'target': vlan_name}
            
            print(f"📡 Deleting IP on {vlan_name}...")
            ip_cmd = f'/ip address remove [find interface={vlan_name}]'
            stdin, stdout, stderr = ssh_client.exec_command(ip_cmd)
            error = stderr.read().decode()
            if error and 'failure' in error.lower():
                results['ip'] = {'action': 'failed', 'error': error}
            else:
                results['ip'] = {'action': 'deleted', 'interface': vlan_name}
            
            print(f"📡 Deleting VLAN {vlan_name}...")
            vlan_cmd = f'/interface vlan remove [find name={vlan_name}]'
            stdin, stdout, stderr = ssh_client.exec_command(vlan_cmd)
            error = stderr.read().decode()
            if error and 'failure' in error.lower():
                results['vlan'] = {'action': 'failed', 'error': error}
            else:
                results['vlan'] = {'action': 'deleted', 'name': vlan_name}
            
            ssh_client.close()
            router_deleted = True
            
        except Exception as e:
            print(f"⚠️ Router deletion error: {e}")
            results['router_error'] = str(e)
        
        customer.deleted_at = datetime.now()
        customer.status = 'deleted'
        db.session.commit()
        
        return jsonify({
            'message': 'Customer deleted successfully',
            'router_deleted': router_deleted,
            'customer': customer.to_dict(),
            'results': results
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Delete customer error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============ UPDATE PACKAGE ============
@customers_bp.route('/<int:customer_id>/update-package', methods=['PUT'])
@jwt_required()
def update_customer_package(customer_id):
    """Update customer package/bandwidth and sync to router"""
    try:
        from app import db
        from app.api.router import connect_to_mikrotik
        from app.utils.encryption import decrypt_password
        
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        customer = Customer.query.filter_by(id=customer_id, isp_id=isp_id, deleted_at=None).first()
        
        if not customer:
            return jsonify({'error': 'Customer not found'}), 404
        
        data = request.json
        new_package = data.get('package')
        
        if not new_package:
            return jsonify({'error': 'Package/bandwidth is required'}), 400
        
        if '/' not in new_package:
            return jsonify({'error': 'Package must be in format: upload/download (e.g., 5M/5M)'}), 400
        
        vlan_name = customer.customer_id
        
        results = {}
        router_updated = False
        
        try:
            router_password = decrypt_password(isp.router_password)
            router_config = {
                'host': isp.router_host,
                'username': isp.router_username,
                'password': router_password,
                'port': isp.router_port or 2222
            }
            
            print(f"🔌 Connecting to MikroTik router to update package...")
            ssh_client = connect_to_mikrotik(router_config)
            
            if '/' in new_package:
                parts = new_package.split('/')
                upload = parts[0].strip()
                download = parts[1].strip()
                max_limit_formatted = f"{upload}/{download}"
            else:
                max_limit_formatted = new_package
            
            update_cmd = f'/queue simple set [find target={vlan_name}] max-limit={max_limit_formatted}'
            print(f"📡 Updating queue: {update_cmd}")
            
            stdin, stdout, stderr = ssh_client.exec_command(update_cmd)
            error = stderr.read().decode()
            
            if error and 'failure' in error.lower():
                results['queue'] = {'action': 'failed', 'error': error}
            else:
                results['queue'] = {'action': 'updated', 'max_limit': new_package}
                router_updated = True
            
            ssh_client.close()
            
        except Exception as e:
            print(f"⚠️ Router update error: {e}")
            results['router_error'] = str(e)
        
        customer.package = new_package
        customer.last_updated = datetime.now()
        db.session.commit()
        
        return jsonify({
            'message': 'Customer package updated successfully',
            'router_updated': router_updated,
            'customer': customer.to_dict(),
            'results': results
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Update package error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============ EXPORT TO EXCEL ============
@customers_bp.route('/export-excel', methods=['GET'])
@jwt_required()
def export_customers_excel():
    """Export all customers to Excel file"""
    try:
        from app import db
        
        current_user_id = int(get_jwt_identity())
        
        isp = ISP.query.first()
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        isp_id = isp.id
        
        customers = Customer.query.filter_by(isp_id=isp_id, deleted_at=None).all()
        
        if not customers:
            return jsonify({'error': 'No customers found'}), 404
        
        data = []
        for customer in customers:
            data.append({
                'ID': customer.id,
                'Customer ID (VLAN)': customer.customer_id or '',
                'Customer Name': customer.customer_name or '',
                'Email': customer.email or '',
                'IP Address': customer.ip_address or '',
                'MAC Address': customer.mac_address or '',
                'Payment Status': customer.payment_status or 'pending',
                'Package (Bandwidth)': customer.package or '',
                'Due Date': customer.due_date.isoformat() if customer.due_date else '',
                'Status': customer.status or 'active',
                'Created At': customer.created_at.isoformat() if customer.created_at else '',
                'Last Updated': customer.last_updated.isoformat() if customer.last_updated else '',
                'Notes': customer.notes or ''
            })
        
        df = pd.DataFrame(data)
        
        output = BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, sheet_name='Customers', index=False)
            
            worksheet = writer.sheets['Customers']
            for column in worksheet.columns:
                max_length = 0
                column_letter = column[0].column_letter
                for cell in column:
                    try:
                        if len(str(cell.value)) > max_length:
                            max_length = len(str(cell.value))
                    except:
                        pass
                adjusted_width = min(max_length + 2, 50)
                worksheet.column_dimensions[column_letter].width = adjusted_width
        
        output.seek(0)
        
        filename = f"customers_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        
        return send_file(
            output,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            as_attachment=True,
            download_name=filename
        )
        
    except ImportError as e:
        print(f"❌ Import error: {e}")
        return jsonify({'error': f'Missing required package: {str(e)}. Please install pandas and openpyxl.'}), 500
    except Exception as e:
        print(f"❌ Export error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
