"""Router Management API Routes - MikroTik Integration"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.models import ISP, Customer
from app.utils.encryption import decrypt_password
import paramiko
import re
import traceback
import socket
import uuid
from datetime import datetime, timedelta
import time

router_bp = Blueprint('router', __name__)

def connect_to_mikrotik(router_config):
    """Connect to MikroTik router via SSH with retry logic for patched OS"""
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    
    host = router_config.get('host')
    port = router_config.get('port', 2222)
    username = router_config.get('username')
    password = router_config.get('password')
    
    print(f"🔌 Connecting to MikroTik: {host}:{port} (User: {username})")
    
    # 1. Test socket connection first (Fail fast if network is down)
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(5)
        result = sock.connect_ex((host, port))
        sock.close()
        
        if result != 0:
            raise Exception(f"Cannot connect to {host}:{port} - Port is closed or unreachable")
    except socket.timeout:
        raise Exception(f"Connection timeout. Please check if router is reachable.")
    except Exception as e:
        raise Exception(f"Network check failed: {str(e)}")

    # 2. Attempt SSH connection up to 5 times
    max_attempts = 5
    last_error = None

    for attempt in range(1, max_attempts + 1):
        try:
            # Small delay before attempting to let the network settle
            time.sleep(0.5) 
            
            client.connect(
                hostname=host,
                username=username,
                password=password,
                port=port,
                timeout=15,
                allow_agent=False,
                look_for_keys=False
            )
            print(f"✅ Connected to MikroTik successfully on attempt {attempt}")
            return client
            
        except (paramiko.AuthenticationException, paramiko.SSHException, socket.timeout) as e:
            # We now catch AuthenticationException here so it retries.
            last_error = e
            print(f"⚠️ SSH connection attempt {attempt}/{max_attempts} failed: {e}")
            
            if attempt < max_attempts:
                print(f"   Retrying in 2 seconds...")
                time.sleep(2)
            else:
                print(f"❌ All {max_attempts} connection attempts failed.")
                
        except Exception as e:
            # Catch any other unexpected errors
            last_error = e
            print(f"⚠️ Unexpected connection error on attempt {attempt}/{max_attempts}: {e}")
            if attempt < max_attempts:
                time.sleep(2)

    # If we exit the loop, all attempts failed
    raise Exception(f"Router connection failed after {max_attempts} attempts. Last error: {str(last_error)}")
    """Connect to MikroTik router via SSH with retry logic for patched OS"""
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    
    host = router_config.get('host')
    port = router_config.get('port', 2222)
    username = router_config.get('username')
    password = router_config.get('password')
    
    print(f"🔌 Connecting to MikroTik: {host}:{port} (User: {username})")
    
    # 1. Test socket connection first (Fail fast if network is down)
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(5)
        result = sock.connect_ex((host, port))
        sock.close()
        
        if result != 0:
            raise Exception(f"Cannot connect to {host}:{port} - Port is closed or unreachable")
    except socket.timeout:
        raise Exception(f"Connection timeout. Please check if router is reachable.")
    except Exception as e:
        raise Exception(f"Network check failed: {str(e)}")

    # 2. Attempt SSH connection up to 5 times
    max_attempts = 5
    last_error = None

    for attempt in range(1, max_attempts + 1):
        try:
            # Small delay before attempting to let the network settle
            time.sleep(0.5) 
            
            client.connect(
                hostname=host,
                username=username,
                password=password,
                port=port,
                timeout=15,
                allow_agent=False,
                look_for_keys=False
            )
            print(f"✅ Connected to MikroTik successfully on attempt {attempt}")
            return client
            
        except paramiko.AuthenticationException:
            # No point retrying bad credentials
            print(f"❌ Authentication failed")
            raise Exception("Authentication failed. Please check router username and password.")
            
        except (paramiko.SSHException, socket.timeout) as e:
            last_error = e
            print(f"⚠️ SSH connection attempt {attempt}/{max_attempts} failed: {e}")
            if attempt < max_attempts:
                print(f"   Retrying in 2 seconds...")
                time.sleep(2)
            else:
                print(f"❌ All {max_attempts} connection attempts failed.")
                
        except Exception as e:
            # Catch any other unexpected errors
            last_error = e
            print(f"⚠️ Unexpected connection error on attempt {attempt}/{max_attempts}: {e}")
            if attempt < max_attempts:
                time.sleep(2)

    # If we exit the loop, all attempts failed
    raise Exception(f"Router connection failed after {max_attempts} attempts. Last error: {str(last_error)}")
    """Connect to MikroTik router via SSH with better error handling"""
    try:
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
        
        host = router_config.get('host')
        port = router_config.get('port', 2222)
        username = router_config.get('username')
        password = router_config.get('password')
        
        print(f"🔌 Connecting to MikroTik: {host}:{port}")
        print(f"   Username: {username}")
        
        # Test socket connection first
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(5)
        result = sock.connect_ex((host, port))
        sock.close()
        
        if result != 0:
            raise Exception(f"Cannot connect to {host}:{port} - Port is closed or unreachable")
        
        client.connect(
            hostname=host,
            username=username,
            password=password,
            port=port,
            timeout=15,
            allow_agent=False,
            look_for_keys=False
        )
        print(f"✅ Connected to MikroTik successfully")
        return client
        
    except paramiko.AuthenticationException:
        print(f"❌ Authentication failed")
        raise Exception("Authentication failed. Please check router username and password.")
    except paramiko.SSHException as e:
        print(f"❌ SSH error: {e}")
        raise Exception(f"SSH connection error: {str(e)}")
    except socket.timeout:
        print(f"❌ Connection timeout")
        raise Exception(f"Connection timeout. Please check if router is reachable.")
    except Exception as e:
        print(f"❌ Router connection failed: {e}")
        raise Exception(f"Router connection failed: {str(e)}")

# ============================================================
# Billing cycle — shared implementation
# ============================================================
def _apply_billing_cycle(isp_id):
    """
    Apply 25th/6th billing transitions and reconcile router VLANs.
    Returns (response_dict, http_status).
    """
    from app import db

    isp = ISP.query.get(isp_id)
    if not isp:
        return {'error': 'ISP not found'}, 404

    today = datetime.now().date()
    month_start = today.replace(day=1)
    next_month = month_start + timedelta(days=32)
    next_month_due = next_month.replace(day=5)

    print(f"📅 [billing-cycle] today={today} next_due={next_month_due}")

    customers = Customer.query.filter_by(isp_id=isp_id, deleted_at=None).all()
    transitions = []
    router_actions = []

    # ---------- Step 1: DB status transitions ----------
    for c in customers:
        # --- WINDOW: 25th till 5th ---
        if today.day >= 25 or today.day <= 5:
            if c.payment_status == 'paid':
                c.payment_status = 'pending'
                c.due_date = next_month_due
                transitions.append({
                    'customer_id': c.customer_id,
                    'customer_name': c.customer_name,
                    'transition': 'paid→pending',
                })
                print(f"🔄 [25th-5th] PAID → PENDING for {c.customer_name}")

        # --- WINDOW: 6th till 24th ---
        elif 6 <= today.day <= 24:
            if c.payment_status == 'pending':
                c.payment_status = 'no'
                transitions.append({
                    'customer_id': c.customer_id,
                    'customer_name': c.customer_name,
                    'transition': 'pending→no',
                })
                print(f"🔴 [6th-24th] PENDING → NO for {c.customer_name}")

    db.session.commit()

    # ---------- Step 2: push affected VLANs to the router ----------
    if transitions:
        router_password = decrypt_password(isp.router_password)
        ssh = connect_to_mikrotik({
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 2222,
        })
        try:
            for t in transitions:
                c = Customer.query.filter_by(
                    customer_id=t['customer_id'],
                    isp_id=isp_id,
                    deleted_at=None,
                ).first()
                if not c or not c.customer_id:
                    continue

                current = check_vlan_status_on_router(ssh, c.customer_id)

                if c.payment_status == 'no' and current == 'enabled':
                    r = disable_vlan_on_router(ssh, c.customer_id)
                    c.status = 'inactive'
                    router_actions.append({
                        'customer_id': c.customer_id,
                        'customer_name': c.customer_name,
                        'action': 'disable',
                        'success': r.get('success', False),
                    })
                    print(f"🔴 Disabled VLAN for {c.customer_name}")

                elif c.payment_status == 'paid' and current == 'disabled':
                    r = enable_vlan_on_router(ssh, c.customer_id)
                    c.status = 'active'
                    router_actions.append({
                        'customer_id': c.customer_id,
                        'customer_name': c.customer_name,
                        'action': 'enable',
                        'success': r.get('success', False),
                    })
                    print(f"🟢 Enabled VLAN for {c.customer_name}")

            db.session.commit()
        finally:
            ssh.close()

    return {
        'message': f'Billing cycle applied. {len(transitions)} status change(s).',
        'today': today.isoformat(),
        'next_due_date': next_month_due.isoformat(),
        'transitions': transitions,
        'router_actions': router_actions,
    }, 200

def disable_vlan_on_router(ssh_client, vlan_name):
    """Disable a VLAN interface on MikroTik router"""
    try:
        cmd = f'/interface vlan disable [find name={vlan_name}]'
        print(f"📡 Disabling VLAN: {cmd}")
        
        stdin, stdout, stderr = ssh_client.exec_command(cmd)
        error = stderr.read().decode()
        
        if error and 'failure' in error.lower():
            print(f"❌ Error disabling VLAN: {error}")
            return {'success': False, 'error': error}
        
        print(f"✅ VLAN {vlan_name} disabled")
        return {'success': True, 'message': f'VLAN {vlan_name} disabled'}
        
    except Exception as e:
        print(f"❌ Error disabling VLAN: {e}")
        return {'success': False, 'error': str(e)}

def enable_vlan_on_router(ssh_client, vlan_name):
    """Enable a VLAN interface on MikroTik router"""
    try:
        cmd = f'/interface vlan enable [find name={vlan_name}]'
        print(f"📡 Enabling VLAN: {cmd}")
        
        stdin, stdout, stderr = ssh_client.exec_command(cmd)
        error = stderr.read().decode()
        
        if error and 'failure' in error.lower():
            print(f"❌ Error enabling VLAN: {error}")
            return {'success': False, 'error': error}
        
        print(f"✅ VLAN {vlan_name} enabled")
        return {'success': True, 'message': f'VLAN {vlan_name} enabled'}
        
    except Exception as e:
        print(f"❌ Error enabling VLAN: {e}")
        return {'success': False, 'error': str(e)}

def check_vlan_status_on_router(ssh_client, vlan_name):
    """Check if a VLAN interface is enabled or disabled"""
    try:
        cmd = f'/interface vlan print where name={vlan_name}'
        print(f"📡 Checking VLAN status: {cmd}")
        
        stdin, stdout, stderr = ssh_client.exec_command(cmd)
        output = stdout.read().decode()
        
        if not output.strip():
            print(f"⚠️ VLAN {vlan_name} not found")
            return 'not_found'
        
        if 'X' in output or 'disabled' in output.lower():
            print(f"📋 VLAN {vlan_name} is DISABLED")
            return 'disabled'
        else:
            print(f"📋 VLAN {vlan_name} is ENABLED")
            return 'enabled'
        
    except Exception as e:
        print(f"❌ Error checking VLAN status: {e}")
        return 'error'

def get_vlan_interfaces(ssh_client):
    """Get all VLAN interfaces from MikroTik router"""
    try:
        command = "/interface vlan print detail"
        print(f"📡 Executing: {command}")
        
        stdin, stdout, stderr = ssh_client.exec_command(command)
        output = stdout.read().decode('utf-8')
        error = stderr.read().decode('utf-8')
        
        if error:
            print(f"⚠️ Error output: {error}")
        
        if not output or not output.strip():
            print("⚠️ No VLAN interfaces found")
            return []
        
        print(f"📋 Parsing VLAN interfaces...")
        
        vlan_interfaces = []
        lines = output.strip().split('\n')
        
        i = 0
        while i < len(lines):
            line = lines[i].strip()
            
            vlan_match = re.match(r'^\s*(\d+)\s+([RX]*)\s*(?:;;;\s*(.*))?$', line)
            
            if vlan_match:
                vlan = {}
                vlan['index'] = vlan_match.group(1)
                vlan['flags'] = vlan_match.group(2) or ''
                vlan['comment'] = vlan_match.group(3).strip() if vlan_match.group(3) else ''
                vlan['disabled'] = 'X' in vlan['flags']
                vlan['running'] = 'R' in vlan['flags']
                
                if i + 1 < len(lines):
                    next_line = lines[i + 1].strip()
                    name_match = re.search(r'name="([^"]+)"', next_line)
                    if name_match:
                        vlan['name'] = name_match.group(1)
                    
                    mac_match = re.search(r'mac-address=([0-9A-F:]+)', next_line, re.IGNORECASE)
                    if mac_match:
                        vlan['mac_address'] = mac_match.group(1)
                    
                    vlan_id_match = re.search(r'vlan-id=(\d+)', next_line)
                    if vlan_id_match:
                        vlan['vlan_id'] = vlan_id_match.group(1)
                
                if vlan.get('name') and ('vlan' in vlan.get('name', '').lower() or vlan.get('comment')):
                    vlan_interfaces.append(vlan)
                    print(f"📋 Found VLAN: {vlan.get('name')} - {vlan.get('comment', 'No comment')}")
            
            i += 1
        
        print(f"✅ Found {len(vlan_interfaces)} VLAN interfaces with comments")
        return vlan_interfaces
        
    except Exception as e:
        print(f"❌ Error getting VLAN interfaces: {e}")
        traceback.print_exc()
        raise

def get_ip_addresses(ssh_client):
    """Get IP addresses from MikroTik router"""
    try:
        command = "/ip address print detail"
        print(f"📡 Executing: {command}")
        
        stdin, stdout, stderr = ssh_client.exec_command(command)
        output = stdout.read().decode('utf-8')
        error = stderr.read().decode('utf-8')
        
        if error:
            print(f"⚠️ Error output: {error}")
        
        ip_map = {}
        lines = output.strip().split('\n')
        
        current_interface = None
        current_address = None
        
        for line in lines:
            line = line.strip()
            
            interface_match = re.search(r'interface=([^\s]+)', line)
            if interface_match:
                current_interface = interface_match.group(1)
            
            address_match = re.search(r'address=([^\s]+)', line)
            if address_match:
                current_address = address_match.group(1)
            
            if current_interface and current_address:
                ip_only = current_address.split('/')[0]
                ip_map[current_interface] = {
                    'ip': ip_only,
                    'address': current_address
                }
                current_interface = None
                current_address = None
        
        print(f"✅ Found {len(ip_map)} IP addresses")
        return ip_map
        
    except Exception as e:
        print(f"❌ Error getting IP addresses: {e}")
        traceback.print_exc()
        return {}

def get_queues(ssh_client):
    """Get queue bandwidth settings from MikroTik router"""
    try:
        command = "/queue simple print detail"
        print(f"📡 Executing: {command}")
        
        stdin, stdout, stderr = ssh_client.exec_command(command)
        output = stdout.read().decode('utf-8')
        error = stderr.read().decode('utf-8')
        
        if error:
            print(f"⚠️ Error output: {error}")
        
        queue_map = {}
        lines = output.strip().split('\n')
        
        current_target = None
        current_max_limit = None
        
        for line in lines:
            line = line.strip()
            
            target_match = re.search(r'target=([^\s]+)', line)
            if target_match:
                current_target = target_match.group(1)
            
            max_limit_match = re.search(r'max-limit=([^\s]+)', line)
            if max_limit_match:
                current_max_limit = max_limit_match.group(1)
            
            if current_target and current_max_limit:
                queue_map[current_target] = {
                    'max_limit': current_max_limit
                }
                current_target = None
                current_max_limit = None
        
        print(f"✅ Found {len(queue_map)} queue entries")
        return queue_map
        
    except Exception as e:
        print(f"❌ Error getting queues: {e}")
        traceback.print_exc()
        return {}

@router_bp.route('/test', methods=['POST'])
@jwt_required()
def test_router_connection():
    """Test connection to MikroTik router"""
    try:
        current_user_id_str = get_jwt_identity()
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        router_password = decrypt_password(isp.router_password)
        
        router_config = {
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 2222

        }
        
        client = connect_to_mikrotik(router_config)
        client.close()
        
        return jsonify({
            'message': 'Router connection test successful',
            'router_host': isp.router_host,
            'router_username': isp.router_username,
            'router_port': isp.router_port
        }), 200
        
    except Exception as e:
        print(f"❌ Router test error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@router_bp.route('/sync', methods=['POST'])
@jwt_required()
def sync_router_customers():
    """
    Smart sync with router:
    1. Checks existing customers in database
    2. Only adds NEW customers from router
    3. Updates existing customer details
    4. Enforces the exact Date-based billing logic on DB and Router
    """
    try:
        from app import db
        
        current_user_id_str = get_jwt_identity()
        print(f"🔍 Syncing customers for ISP ID: {current_user_id_str}")
        
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        # Get router credentials
        router_password = decrypt_password(isp.router_password)
        
        router_config = {
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 2222
        }
        
        print(f"🔌 Connecting to MikroTik router...")
        ssh_client = connect_to_mikrotik(router_config)
        
        # Get all data from router
        vlan_interfaces = get_vlan_interfaces(ssh_client)
        ip_map = get_ip_addresses(ssh_client)
        queue_map = get_queues(ssh_client)
        
        print(f"📋 Found {len(vlan_interfaces)} VLAN interfaces on router")
        
        if not vlan_interfaces:
            ssh_client.close()
            return jsonify({
                'message': 'No VLAN interfaces found on router',
                'added': 0,
                'updated': 0,
                'disabled': 0,
                'enabled': 0
            }), 200
        
        added = 0
        updated = 0
        skipped = 0
        disabled_count = 0
        enabled_count = 0
        router_actions = []
        cycle_actions = []
        
        today = datetime.now().date()
        month_start = today.replace(day=1)
        next_month = month_start + timedelta(days=32)
        next_month_due = next_month.replace(day=5)

        print(f"📅 Today: {today} | Next Due: {next_month_due}")
        
        # Get ALL existing customers for this ISP (including those with deleted_at)
        all_existing = Customer.query.filter_by(isp_id=current_user_id).all()

        # Build a map, but STRONGLY prefer active (non-deleted) customers
        existing_ids = {}
        for c in all_existing:
            if not c.customer_id:
                continue
            key = c.customer_id.lower()
            # If not in map, OR if the current one is active and the mapped one is deleted, take this one
            if key not in existing_ids or (existing_ids[key].deleted_at is not None and c.deleted_at is None):
                existing_ids[key] = c
        print(f"📋 Found {len(existing_ids)} existing customers in database (prioritizing active)")
        
        # Track which customers were synced from router
        synced_ids = set()
        
        # === PASS 1: Sync customers from router to database ===
        for vlan in vlan_interfaces:
            if not vlan.get('comment'):
                print(f"⏭️ Skipping VLAN without comment: {vlan.get('name')}")
                skipped += 1
                continue
            
            vlan_name = vlan.get('name', '').strip()
            customer_name = vlan.get('comment', '').strip()
            mac_address = vlan.get('mac_address', '')
            is_disabled = vlan.get('disabled', False)
            
            # Clean up customer name
            customer_name = re.sub(r'^[RX]\s*\.\.\.\s*', '', customer_name)
            customer_name = re.sub(r'^[RX]\s+', '', customer_name)
            customer_name = ' '.join(customer_name.split())
            
            # Get IP address
            ip_address = ''
            for vlan_key in ip_map:
                if vlan_key.lower() == vlan_name.lower():
                    ip_address = ip_map[vlan_key].get('ip', '')
                    break
            
            # Get package from queue
            package = ''
            for queue_key in queue_map:
                if queue_key.lower() == vlan_name.lower():
                    package = queue_map[queue_key].get('max_limit', '')
                    break
            
            print(f"\n📋 Processing VLAN: {vlan_name} - {customer_name} (disabled={is_disabled})")
            
            # Check if customer exists in database (case-insensitive check)
            existing_customer = None
            for key, customer in existing_ids.items():
                if key.lower() == vlan_name.lower():
                    existing_customer = customer
                    break
            
            if existing_customer:
                # Customer exists - UPDATE
                print(f"🔄 Customer exists in database - UPDATING: {customer_name}")
                existing_customer.customer_name = customer_name
                existing_customer.mac_address = mac_address or existing_customer.mac_address
                existing_customer.ip_address = ip_address or existing_customer.ip_address
                existing_customer.package = package or existing_customer.package
                existing_customer.last_updated = datetime.now()
                
                # Reflect the router's disabled state on the customer
                existing_customer.status = 'inactive' if is_disabled else 'active'
                
                # If it was soft-deleted, reactivate it safely
                if existing_customer.deleted_at:
                    active_clash = Customer.query.filter_by(
                        isp_id=current_user_id, customer_id=vlan_name, deleted_at=None
                    ).first()
                    if not active_clash:
                        existing_customer.deleted_at = None
                        print(f"♻️ Reactivated soft-deleted customer: {customer_name}")
                    else:
                        print(f"⚠️ Skipping reactivation of {vlan_name} — an active duplicate already exists (ID: {active_clash.id})")
                        existing_customer = active_clash # Switch to the active one
                
                updated += 1
                synced_ids.add(vlan_name)
            else:
                # Customer doesn't exist - ADD NEW
                print(f"➕ Customer NOT in database - ADDING NEW: {customer_name} (disabled={is_disabled})")
                new_customer = Customer(
                    isp_id=current_user_id,
                    uuid=str(uuid.uuid4()),
                    customer_name=customer_name,
                    customer_id=vlan_name,
                    mac_address=mac_address,
                    ip_address=ip_address,
                    package=package,
                    payment_status='no' if is_disabled else 'pending',
                    due_date=next_month_due,
                    status='inactive' if is_disabled else 'active',
                    notes=(
                        f"Synced from router at {datetime.now().isoformat()}"
                        + (" (VLAN was disabled on router)" if is_disabled else "")
                    ),
                    last_updated=datetime.now(),
                    created_at=datetime.now()
                )
                db.session.add(new_customer)
                added += 1
                synced_ids.add(vlan_name)
                existing_ids[vlan_name.lower()] = new_customer
        
        # Commit sync changes
        db.session.commit()
        print(f"✅ Sync completed. Added: {added}, Updated: {updated}, Skipped: {skipped}")
        
        # ========================================================
        # PASS 2: UPDATE DATABASE FIRST (Apply Date Rules)
        # ========================================================
        print(f"🔄 [DB UPDATE] Applying billing cycle rules for today: {today}")
        
        all_customers = Customer.query.filter_by(isp_id=current_user_id, deleted_at=None).all()

        for customer in all_customers:
            # --- WINDOW: 25th of this month till 5th of next month ---
            if today.day >= 25 or today.day <= 5:
                if customer.payment_status == 'paid':
                    customer.payment_status = 'pending'
                    cycle_actions.append({
                        'customer_id': customer.customer_id,
                        'customer_name': customer.customer_name,
                        'transition': 'paid→pending',
                    })
                    print(f"   🔄 [25th-5th] PAID → PENDING: {customer.customer_name}")
                # pending -> no action
                # no -> no action

            # --- WINDOW: 6th till 24th ---
            elif 6 <= today.day <= 24:
                # paid -> no action
                if customer.payment_status == 'pending':
                    customer.payment_status = 'no'
                    cycle_actions.append({
                        'customer_id': customer.customer_id,
                        'customer_name': customer.customer_name,
                        'transition': 'pending→no',
                    })
                    print(f"   🔴 [6th-24th] PENDING → NO: {customer.customer_name}")
                # no -> no action

        # COMMIT the database updates NOW, before touching the router.
        db.session.commit()
        print(f"✅ [DB UPDATE] Database committed. {len(cycle_actions)} status changes applied.")


        # ========================================================
        # PASS 3: ENFORCE ROUTER (Based on the updated DB)
        # ========================================================
        print(f"📡 [ROUTER ENFORCE] Syncing router to match DB status...")
        
        for customer in all_customers:
            vlan_name = customer.customer_id
            if not vlan_name:
                continue

            current_status = check_vlan_status_on_router(ssh_client, vlan_name)
            if current_status == 'not_found':
                print(f"   ⚠️ VLAN {vlan_name} not found on router. Skipping.")
                continue

            # If DB says 'no', ensure VLAN is DISABLED
            if customer.payment_status == 'no':
                if current_status == 'enabled':
                    result = disable_vlan_on_router(ssh_client, vlan_name)
                    if result.get('success'):
                        disabled_count += 1
                        customer.status = 'inactive'
                        print(f"   🔴 [ROUTER] Disabled VLAN for {customer.customer_name}")
                    router_actions.append({
                        'customer_id': vlan_name,
                        'customer_name': customer.customer_name,
                        'action': 'disable',
                        'status': 'no',
                        'success': result.get('success', False),
                    })
                else:
                    print(f"   ℹ️ [ROUTER] VLAN {vlan_name} already disabled for {customer.customer_name}")

            # If DB says 'paid', ensure VLAN is ENABLED
            elif customer.payment_status == 'paid':
                if current_status == 'disabled':
                    result = enable_vlan_on_router(ssh_client, vlan_name)
                    if result.get('success'):
                        enabled_count += 1
                        customer.status = 'active'
                        print(f"   🟢 [ROUTER] Enabled VLAN for {customer.customer_name}")
                    router_actions.append({
                        'customer_id': vlan_name,
                        'customer_name': customer.customer_name,
                        'action': 'enable',
                        'status': 'paid',
                        'success': result.get('success', False),
                    })
                else:
                    print(f"   ℹ️ [ROUTER] VLAN {vlan_name} already enabled for {customer.customer_name}")

            # If DB says 'pending', do nothing to the router
            elif customer.payment_status == 'pending':
                pass

        # Final commit for the customer.status updates (active/inactive)
        db.session.commit()
        print(f"✅ [ROUTER ENFORCE] Completed. Disabled: {disabled_count}, Enabled: {enabled_count}")
        
        ssh_client.close()
        
        return jsonify({
            'message': f'Sync completed. Added {added}, updated {updated} customers.',
            'added': added,
            'updated': updated,
            'skipped': skipped,
            'disabled': disabled_count,
            'enabled': enabled_count,
            'total_customers': len(all_customers),
            'is_cycle_start': today.day >= 25 or today.day <= 5,
            'is_grace_ended': today.day >= 6,
            'next_due_date': next_month_due.isoformat(),
            'router_actions': router_actions,
            'cycle_transitions': cycle_actions,
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Sync error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@router_bp.route('/push-customer', methods=['POST'])
@jwt_required()
def push_customer_to_router():
    """
    Push billing logic to router for a single customer
    Enables or Disables VLAN based on payment status
    """
    try:
        from app import db
        
        current_user_id_str = get_jwt_identity()
        print(f"🔍 Pushing customer to router for ISP ID: {current_user_id_str}")
        
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        data = request.json
        
        # Get customer_id from request
        customer_id = data.get('customer_id')
        if not customer_id:
            return jsonify({'error': 'Missing required field: customer_id'}), 400
        
        # Get the customer from database
        customer = Customer.query.filter_by(
            id=customer_id, 
            isp_id=current_user_id, 
            deleted_at=None
        ).first()
        
        if not customer:
            return jsonify({'error': 'Customer not found'}), 404
        
        # Get VLAN name from customer
        vlan_name = customer.customer_id
        if not vlan_name:
            return jsonify({'error': 'Customer has no VLAN assigned'}), 400
        
        # Determine action based on payment status
        action = None
        action_message = ''
        
        if customer.payment_status == 'paid':
            action = 'enable'
            action_message = 'enabling VLAN (PAID)'
        elif customer.payment_status == 'no':
            action = 'disable'
            action_message = 'disabling VLAN (NO)'
        elif customer.payment_status == 'pending':
            if customer.due_date and customer.due_date < datetime.now().date():
                action = 'disable'
                action_message = 'disabling VLAN (PENDING - due date passed)'
            else:
                return jsonify({
                    'success': True,
                    'message': f'Customer {customer.customer_name} is PENDING, no action needed',
                    'customer': customer.to_dict(),
                    'action': 'no_action'
                }), 200
        else:
            return jsonify({
                'success': False,
                'error': f'Unknown payment status: {customer.payment_status}'
            }), 400
        
        # Get router credentials
        router_password = decrypt_password(isp.router_password)
        
        router_config = {
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 2222
        }
        
        print(f"🔌 Connecting to MikroTik router...")
        ssh_client = connect_to_mikrotik(router_config)
        
        # Check current VLAN status
        current_status = check_vlan_status_on_router(ssh_client, vlan_name)
        
        if current_status == 'not_found':
            ssh_client.close()
            return jsonify({
                'success': False,
                'error': f'VLAN {vlan_name} not found on router',
                'customer': customer.to_dict()
            }), 404
        
        result = None
        router_action = None
        
        # Perform the action
        if action == 'enable':
            if current_status == 'disabled':
                result = enable_vlan_on_router(ssh_client, vlan_name)
                if result.get('success'):
                    customer.status = 'active'
                    print(f"🟢 Enabled VLAN for {customer.customer_name} (PAID)")
                router_action = 'enabled'
            else:
                result = {'success': True, 'message': f'VLAN {vlan_name} already enabled'}
                router_action = 'already_enabled'
                
        elif action == 'disable':
            if current_status == 'enabled':
                result = disable_vlan_on_router(ssh_client, vlan_name)
                if result.get('success'):
                    customer.status = 'inactive'
                    print(f"🔴 Disabled VLAN for {customer.customer_name} (NO/PENDING)")
                router_action = 'disabled'
            else:
                result = {'success': True, 'message': f'VLAN {vlan_name} already disabled'}
                router_action = 'already_disabled'
        
        # Update customer last_updated
        customer.last_updated = datetime.now()
        db.session.commit()
        ssh_client.close()
        
        return jsonify({
            'success': result.get('success', False),
            'message': result.get('message', f'Action {action} completed'),
            'action': router_action,
            'customer': customer.to_dict(),
            'vlan_name': vlan_name,
            'current_status': current_status,
            'new_status': 'enabled' if action == 'enable' else 'disabled'
        }), 200
        
    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Push customer error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@router_bp.route('/interfaces', methods=['GET'])
@jwt_required()
def get_router_interfaces():
    """Get all interfaces from MikroTik router (for preview)"""
    try:
        current_user_id_str = get_jwt_identity()
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        router_password = decrypt_password(isp.router_password)
        
        router_config = {
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 2222
        }
        
        ssh_client = connect_to_mikrotik(router_config)
        
        vlan_interfaces = get_vlan_interfaces(ssh_client)
        ip_map = get_ip_addresses(ssh_client)
        queue_map = get_queues(ssh_client)
        
        ssh_client.close()
        
        interfaces = []
        for vlan in vlan_interfaces:
            vlan_name = vlan.get('name', '')
            ip_address = ''
            for key in ip_map:
                if key.lower() == vlan_name.lower():
                    ip_address = ip_map[key].get('ip', '')
                    break
            
            package = ''
            for key in queue_map:
                if key.lower() == vlan_name.lower():
                    package = queue_map[key].get('max_limit', '')
                    break
            
            interfaces.append({
                'name': vlan_name,
                'comment': vlan.get('comment', ''),
                'vlan_id': vlan.get('vlan_id', ''),
                'mac_address': vlan.get('mac_address', ''),
                'ip_address': ip_address,
                'package': package,
                'running': not vlan.get('disabled', False)
            })
        
        return jsonify({
            'total': len(interfaces),
            'interfaces': interfaces
        }), 200
        
    except Exception as e:
        print(f"❌ Get interfaces error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@router_bp.route('/check-vlan/<vlan_name>', methods=['GET'])
@jwt_required()
def check_vlan_status(vlan_name):
    """Check the status of a specific VLAN on the router"""
    try:
        current_user_id_str = get_jwt_identity()
        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400
        
        isp = ISP.query.get(current_user_id)
        if not isp:
            return jsonify({'error': 'ISP not found'}), 404
        
        router_password = decrypt_password(isp.router_password)
        
        router_config = {
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 2222
        }
        
        ssh_client = connect_to_mikrotik(router_config)
        status = check_vlan_status_on_router(ssh_client, vlan_name)
        ssh_client.close()
        
        return jsonify({
            'vlan_name': vlan_name,
            'status': status
        }), 200
        
    except Exception as e:
        print(f"❌ Check VLAN error: {e}")
        return jsonify({'error': str(e)}), 500

# ============================================================
# POST /api/router/run-billing-cycle
# JWT-protected — for the UI and manual debugging.
# ============================================================
@router_bp.route('/run-billing-cycle', methods=['POST'])
@jwt_required()
def run_billing_cycle():
    try:
        current_user_id_str = get_jwt_identity()
        print(f"🔍 [billing-cycle] JWT caller, ISP ID: {current_user_id_str}")

        try:
            current_user_id = int(current_user_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid user ID'}), 400

        payload, status = _apply_billing_cycle(current_user_id)
        return jsonify(payload), status

    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Billing cycle error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

# ============================================================
# POST /api/router/internal/run-billing-cycle
# Shared-secret protected — for cron / scheduled jobs.
# ============================================================
@router_bp.route('/internal/run-billing-cycle', methods=['POST'])
def run_billing_cycle_internal():
    import os
    import hmac

    expected = os.environ.get('INTERNAL_JOB_SECRET', '')
    provided = request.headers.get('X-Internal-Secret', '')

    if not expected or not provided or not hmac.compare_digest(expected, provided):
        print("⛔ [billing-cycle] internal call rejected — bad or missing secret")
        return jsonify({'error': 'forbidden'}), 403

    try:
        isp_id_str = os.environ.get('INTERNAL_JOB_ISP_ID', '1')
        try:
            isp_id = int(isp_id_str)
        except (ValueError, TypeError):
            return jsonify({'error': 'Invalid INTERNAL_JOB_ISP_ID'}), 500

        print(f"🔍 [billing-cycle] internal caller, ISP ID: {isp_id}")
        payload, status = _apply_billing_cycle(isp_id)
        return jsonify(payload), status

    except Exception as e:
        from app import db
        db.session.rollback()
        print(f"❌ Billing cycle (internal) error: {e}")
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500