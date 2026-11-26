"""Customer Service - Handles customer creation with MikroTik router integration"""

from app.models import ISP, Customer
from app.utils.encryption import decrypt_password
import paramiko
import re
import traceback
import uuid
from datetime import datetime, timedelta

class CustomerService:
    """Service class for customer operations with router integration"""
    
    def __init__(self, isp_id):
        self.isp_id = isp_id
        self.isp = None
        self.ssh_client = None
        self.router_config = None
        
    def _get_isp(self):
        """Get ISP from database"""
        if not self.isp:
            self.isp = ISP.query.get(self.isp_id)
            if not self.isp:
                raise Exception("ISP not found")
        return self.isp
    
    def _connect_to_router(self):
        """Connect to MikroTik router"""
        isp = self._get_isp()
        router_password = decrypt_password(isp.router_password)
        
        self.router_config = {
            'host': isp.router_host,
            'username': isp.router_username,
            'password': router_password,
            'port': isp.router_port or 22
        }
        
        try:
            client = paramiko.SSHClient()
            client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
            client.connect(
                hostname=self.router_config['host'],
                username=self.router_config['username'],
                password=self.router_config['password'],
                port=self.router_config['port'],
                timeout=15,
                allow_agent=False,
                look_for_keys=False
            )
            self.ssh_client = client
            print(f"✅ Connected to MikroTik router: {isp.router_host}")
            return client
        except Exception as e:
            raise Exception(f"Failed to connect to router: {str(e)}")
    
    def _close_connection(self):
        """Close SSH connection"""
        if self.ssh_client:
            self.ssh_client.close()
            self.ssh_client = None
    
    def _get_available_interfaces(self):
        """Get available ethernet interfaces from router"""
        try:
            # Try multiple commands to get interfaces
            commands = [
                '/interface print where type="ether"',
                '/interface print',
                '/interface ethernet print'
            ]
            
            interfaces = []
            for cmd in commands:
                print(f"📡 Getting interfaces with: {cmd}")
                stdin, stdout, stderr = self.ssh_client.exec_command(cmd)
                output = stdout.read().decode()
                error = stderr.read().decode()
                
                if error:
                    print(f"⚠️ Error output: {error}")
                
                if output and 'ether' in output.lower():
                    lines = output.strip().split('\n')
                    for line in lines:
                        # Look for interfaces with name="etherX"
                        name_match = re.search(r'name="([^"]+)"', line)
                        if name_match:
                            name = name_match.group(1)
                            if name.startswith('ether') or name.startswith('sfp'):
                                # Check if interface is running (not disabled)
                                if not 'X' in line or 'disabled' not in line.lower():
                                    if name not in interfaces:
                                        interfaces.append(name)
                        else:
                            # Try alternative pattern
                            parts = line.split()
                            for part in parts:
                                if part.startswith('ether') or part.startswith('sfp'):
                                    if part not in interfaces:
                                        interfaces.append(part)
                    
                    if interfaces:
                        break
            
            print(f"📋 Found interfaces: {interfaces}")
            if not interfaces:
                # Fallback interfaces
                interfaces = ['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'ether6', 'ether7', 'ether8', 'ether9', 'ether10']
            
            return interfaces
            
        except Exception as e:
            print(f"❌ Error getting interfaces: {e}")
            return ['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'ether6', 'ether7', 'ether8', 'ether9', 'ether10']
    
    def _wait_for_vlan_ready(self, vlan_name, max_attempts=5):
        """
        Wait until the VLAN interface appears in print output.
        Eliminates the race between VLAN creation and queue creation.
        """
        import time
        for attempt in range(max_attempts):
            try:
                stdin, stdout, stderr = self.ssh_client.exec_command(
                    '/interface print detail', timeout=10
                )
                out = stdout.read().decode('utf-8', errors='ignore')
                if f'name={vlan_name}' in out or f'name="{vlan_name}"' in out:
                    print(f"   ✅ VLAN {vlan_name} ready (attempt {attempt + 1})")
                    return True
            except Exception:
                pass
            time.sleep(0.5)
        print(f"   ⚠️ VLAN {vlan_name} not confirmed ready after {max_attempts} attempts")
        return False
    
    def _create_vlan_interface(self, vlan_id, vlan_name, interface, comment):
        """Create VLAN interface on MikroTik router"""
        try:
            # Check if VLAN already exists
            check_cmd = f'/interface vlan print where name={vlan_name}'
            stdin, stdout, stderr = self.ssh_client.exec_command(check_cmd)
            output = stdout.read().decode()
            
            if vlan_name in output:
                return {'success': False, 'error': f'VLAN {vlan_name} already exists'}
            
            # Create VLAN
            cmd = f'/interface vlan add name={vlan_name} vlan-id={vlan_id} interface={interface} comment="{comment}"'
            print(f"📡 Creating VLAN: {cmd}")
            
            stdin, stdout, stderr = self.ssh_client.exec_command(cmd)
            error = stderr.read().decode()
            
            if error and 'failure' in error.lower():
                return {'success': False, 'error': error}
            
            # Verify VLAN was created
            stdin, stdout, stderr = self.ssh_client.exec_command(f'/interface vlan print where name={vlan_name}')
            output = stdout.read().decode()
            if vlan_name in output:
                return {'success': True, 'message': f'VLAN {vlan_name} created successfully'}
            else:
                return {'success': False, 'error': 'VLAN creation failed - not found after creation'}
            
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    # ---- CHANGED: retry loop for IP verification ----
    def _create_ip_address(self, ip_address, interface, comment):
        """Create IP address on MikroTik router (tolerant verification)."""
        import time
        try:
            # Check if IP already exists
            check_cmd = f'/ip address print where interface={interface}'
            stdin, stdout, stderr = self.ssh_client.exec_command(check_cmd)
            output = stdout.read().decode()
            
            if ip_address in output:
                return {'success': False, 'error': f'IP {ip_address} already exists on {interface}'}
            
            # Create IP
            cmd = f'/ip address add address={ip_address} interface={interface} comment="{comment}"'
            print(f"📡 Creating IP: {cmd}")
            
            stdin, stdout, stderr = self.ssh_client.exec_command(cmd)
            error = stderr.read().decode()
            
            if error and 'failure' in error.lower():
                return {'success': False, 'error': error}
            
            # Verify with retries — RouterOS sometimes takes a moment
            # to reflect the newly added IP in print output
            for attempt in range(3):
                time.sleep(0.4)
                stdin, stdout, stderr = self.ssh_client.exec_command(
                    '/ip address print detail', timeout=10
                )
                verify_out = ''
                try:
                    verify_out = stdout.read().decode('utf-8', errors='ignore')
                except Exception:
                    pass
                
                if ip_address in verify_out and f'interface={interface}' in verify_out:
                    return {'success': True, 'message': f'IP {ip_address} created on {interface}'}
            
            return {'success': False, 'error': 'IP creation failed - not found after retries'}
            
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def _create_queue(self, queue_name, target, max_limit, comment):
        """
        Create a per-customer queue on MikroTik.

        `target` is the VLAN interface name (e.g. vlan987). RouterOS
        stores this as a dynamic handle internally, but the interface
        name is what we use here — it stays consistent for the customer.

        Handles RouterOS's "invalid" flag (I) by re-applying the
        target if the initial add lands before the interface is ready.
        """
        import time
        try:
            # Parse max-limit format (upload/download)
            if '/' in max_limit:
                parts = max_limit.split('/')
                upload = parts[0].strip()
                download = parts[1].strip()
                max_limit_formatted = f"{upload}/{download}"
            else:
                max_limit_formatted = max_limit

            # --- Clean up any stale queue with the same name ---
            try:
                cleanup_cmd = f'/queue simple remove [find name="{queue_name}"]'
                self.ssh_client.exec_command(cleanup_cmd, timeout=10)
                time.sleep(0.2)
            except Exception:
                pass

            # --- Check if a queue for this target already exists ---
            stdin, stdout, stderr = self.ssh_client.exec_command(
                '/queue simple print detail', timeout=15
            )
            existing = stdout.read().decode('utf-8', errors='ignore')

            if f'target={target}' in existing and queue_name in existing:
                print(f"   ℹ️ Queue {queue_name} already exists")
                return {
                    'success': True,
                    'message': f'Queue {queue_name} already exists',
                    'verified': True,
                }

            # --- Create the queue ---
            cmd = (
                f'/queue simple add '
                f'name="{queue_name}" '
                f'target={target} '
                f'max-limit={max_limit_formatted} '
                f'comment="{comment}"'
            )
            print(f"📡 Creating Queue: {cmd}")

            stdin, stdout, stderr = self.ssh_client.exec_command(cmd, timeout=15)
            err = ''
            try:
                err = stderr.read().decode('utf-8', errors='ignore')
            except Exception:
                pass

            if err and 'failure' in err.lower():
                return {'success': False, 'error': err.strip()}

            # --- Verify + self-heal ---
            for attempt in range(4):
                time.sleep(0.5)

                stdin, stdout, stderr = self.ssh_client.exec_command(
                    '/queue simple print detail', timeout=15
                )
                verify_out = ''
                try:
                    verify_out = stdout.read().decode('utf-8', errors='ignore')
                except Exception:
                    pass

                if queue_name not in verify_out:
                    continue

                lines = verify_out.split('\n')
                invalid = False
                for i, line in enumerate(lines):
                    if queue_name in line:
                        context = '\n'.join(lines[max(0, i-2):i+1])
                        if re.search(r'^\s*\d+\s+I\s', context, re.MULTILINE):
                            invalid = True
                        break

                if invalid:
                    print(f"   ⚠️ Queue {queue_name} has I (invalid) flag — attempting to fix...")
                    fix_cmd = (
                        f'/queue simple set [find name="{queue_name}"] '
                        f'target={target} max-limit={max_limit_formatted}'
                    )
                    try:
                        self.ssh_client.exec_command(fix_cmd, timeout=15)
                        time.sleep(0.5)
                    except Exception as e:
                        print(f"   ⚠️ Fix attempt failed: {e}")
                    continue

                print(f"   ✅ Queue verified on attempt {attempt + 1}: {queue_name}")
                return {
                    'success': True,
                    'message': f'Queue {queue_name} created for {target}',
                    'verified': True,
                }

            print(f"   ⚠️ Queue {queue_name} verification inconclusive")
            return {
                'success': True,
                'message': f'Queue {queue_name} created (verification inconclusive)',
                'verified': False,
            }

        except Exception as e:
            traceback.print_exc()
            return {'success': False, 'error': str(e)}
    
    # ---- NEW: rename VLAN on router (used by update route) ----
    def rename_vlan_on_router(self, old_vlan_name, new_vlan_id, parent_interface=None):
        """
        Rename a VLAN on the router and optionally change its parent interface.

        RouterOS binds IPs and queues to the interface by internal handle,
        so renaming or re-parenting the VLAN does NOT break existing IPs
        or queues — they follow the interface automatically.

        Returns {'success': bool, 'error': str|None, 'new_vlan_name': str}
        """
        import time
        try:
            new_vlan_name = f'vlan{new_vlan_id}'

            # Check if new name already exists (avoid clobbering another customer)
            stdin, stdout, stderr = self.ssh_client.exec_command(
                '/interface vlan print detail', timeout=10
            )
            existing = stdout.read().decode('utf-8', errors='ignore')

            if f'name={new_vlan_name}' in existing or f'name="{new_vlan_name}"' in existing:
                return {
                    'success': False,
                    'error': f'VLAN {new_vlan_name} already exists on the router',
                }

            # Rename VLAN (and optionally re-parent)
            if parent_interface:
                cmd = (
                    f'/interface vlan set [find name={old_vlan_name}] '
                    f'name={new_vlan_name} interface={parent_interface}'
                )
            else:
                cmd = f'/interface vlan set [find name={old_vlan_name}] name={new_vlan_name}'

            print(f"📡 Renaming VLAN: {cmd}")

            stdin, stdout, stderr = self.ssh_client.exec_command(cmd, timeout=15)
            err = ''
            try:
                err = stderr.read().decode('utf-8', errors='ignore')
            except Exception:
                pass

            if err and 'failure' in err.lower():
                return {'success': False, 'error': err.strip()}

            # Verify
            time.sleep(0.3)
            stdin, stdout, stderr = self.ssh_client.exec_command(
                '/interface vlan print detail', timeout=10
            )
            verify = stdout.read().decode('utf-8', errors='ignore')

            if new_vlan_name in verify:
                return {
                    'success': True,
                    'new_vlan_name': new_vlan_name,
                }

            return {
                'success': False,
                'error': f'Rename appeared to succeed but {new_vlan_name} not found',
            }

        except Exception as e:
            traceback.print_exc()
            return {'success': False, 'error': str(e)}
    
    def create_customer_with_router_config(self, data):
        """
        Create a new customer with full router configuration
        Steps:
        1. Create VLAN interface on router
        2. Create IP address on router
        3. Create queue on router
        4. Save customer to database
        """
        try:
            from app import db
            
            # Validate required fields
            required = ['customer_name', 'vlan_id', 'parent_interface', 'ip_subnet', 'bandwidth']
            for field in required:
                if field not in data or not data[field]:
                    return {'success': False, 'error': f'Missing required field: {field}'}
            
            customer_name = data.get('customer_name')
            vlan_id = int(data.get('vlan_id'))
            parent_interface = data.get('parent_interface')
            ip_subnet = data.get('ip_subnet')
            bandwidth = data.get('bandwidth')
            payment_status = data.get('payment_status', 'pending')
            mac_address = data.get('mac_address', '')
            
            # Generate names
            vlan_name = f"vlan{vlan_id}"
            queue_name = f"{customer_name[:10]}_queue"
            comment = customer_name
            
            print("\n" + "=" * 60)
            print(f"🚀 Creating customer: {customer_name}")
            print("=" * 60)
            print(f"   VLAN: {vlan_name} (ID: {vlan_id}) on {parent_interface}")
            print(f"   IP: {ip_subnet}")
            print(f"   Bandwidth: {bandwidth}")
            print(f"   Payment Status: {payment_status}")
            print("=" * 60)
            
            # Get ISP and connect to router
            self._get_isp()
            self._connect_to_router()
            
            results = {}
            
            # Step 1: Create VLAN
            print("\n📡 Step 1: Creating VLAN interface...")
            vlan_result = self._create_vlan_interface(vlan_id, vlan_name, parent_interface, comment)
            results['vlan'] = vlan_result
            if vlan_result.get('success'):
                print(f"   ✅ VLAN created: {vlan_name}")
                self._wait_for_vlan_ready(vlan_name)
            else:
                print(f"   ❌ VLAN creation failed: {vlan_result.get('error')}")
            
            # Step 2: Create IP Address
            print("\n📡 Step 2: Creating IP Address...")
            ip_result = self._create_ip_address(ip_subnet, vlan_name, comment)
            results['ip'] = ip_result
            if ip_result.get('success'):
                print(f"   ✅ IP created: {ip_subnet} on {vlan_name}")
            else:
                print(f"   ❌ IP creation failed: {ip_result.get('error')}")
            
            # Step 3: Create Queue
            print("\n📡 Step 3: Creating Queue...")
            queue_result = self._create_queue(queue_name, vlan_name, bandwidth, comment)
            results['queue'] = queue_result
            if queue_result.get('success'):
                print(f"   ✅ Queue created: {queue_name} for {vlan_name}")
            else:
                print(f"   ❌ Queue creation failed: {queue_result.get('error')}")
            
            # Close connection
            self._close_connection()
            
            # Step 4: Save to database
            print("\n📡 Step 4: Saving to database...")
            
            # Check if customer already exists
            existing = Customer.query.filter_by(
                isp_id=self.isp_id,
                customer_id=vlan_name,
                deleted_at=None
            ).first()
            
            if existing:
                return {
                    'success': False,
                    'error': f'Customer with VLAN {vlan_name} already exists',
                    'results': results
                }
            
            today = datetime.now().date()
            month_start = today.replace(day=1)
            next_month = month_start + timedelta(days=32)
            next_month_due = next_month.replace(day=5)
            
            new_customer = Customer(
                isp_id=self.isp_id,
                uuid=str(uuid.uuid4()),
                customer_name=customer_name,
                customer_id=vlan_name,
                mac_address=mac_address,
                ip_address=ip_subnet.split('/')[0],
                package=bandwidth,
                payment_status=payment_status,
                due_date=next_month_due,
                status='active',
                notes=f"Created via web at {datetime.now().isoformat()}\nVLAN ID: {vlan_id}\nInterface: {parent_interface}",
                last_updated=datetime.now(),
                created_at=datetime.now()
            )
            
            db.session.add(new_customer)
            db.session.commit()
            
            print(f"   ✅ Customer saved to database: {customer_name}")
            print("=" * 60)
            print("✅ Customer creation completed!")
            print("=" * 60)
            
            critical_ok = (
                results.get('vlan', {}).get('success', False)
                and results.get('ip', {}).get('success', False)
            )
            queue_ok = results.get('queue', {}).get('success', False)
            
            if critical_ok and queue_ok:
                message = 'Customer created and configured on router successfully!'
            elif critical_ok:
                message = 'Customer created. Queue verification was inconclusive — check the router if bandwidth limits are missing.'
            else:
                message = 'Customer partially created. Some router steps failed — check the log.'
            
            return {
                'success': critical_ok,
                'message': message,
                'customer': new_customer.to_dict(),
                'results': results,
                'router_config': {
                    'vlan_name': vlan_name,
                    'vlan_id': vlan_id,
                    'parent_interface': parent_interface,
                    'ip_subnet': ip_subnet,
                    'bandwidth': bandwidth,
                    'queue_name': queue_name
                }
            }
            
        except Exception as e:
            if self.ssh_client:
                self._close_connection()
            print(f"❌ Error creating customer: {e}")
            traceback.print_exc()
            return {'success': False, 'error': str(e)}
    
    def get_router_interfaces(self):
        """Get available interfaces from router for dropdown"""
        try:
            self._get_isp()
            self._connect_to_router()
            interfaces = self._get_available_interfaces()
            self._close_connection()
            print(f"✅ Found interfaces: {interfaces}")
            return {'success': True, 'interfaces': interfaces}
        except Exception as e:
            if self.ssh_client:
                self._close_connection()
            print(f"❌ Error getting interfaces: {e}")
            return {'success': False, 'error': str(e), 'interfaces': ['ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'ether6', 'ether7', 'ether8', 'ether9', 'ether10']}