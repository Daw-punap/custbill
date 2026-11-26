"""Encryption Utilities - PERMANENT FIX VERSION"""

from cryptography.fernet import Fernet
import os
import secrets
from pathlib import Path

# Get the absolute path to the backend directory
BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_DIR / '.env'

def get_fernet_key():
    """Get the Fernet key from environment or .env file"""
    # First try environment variable
    key = os.environ.get('FERNET_KEY')
    
    # If not in environment, read from .env file directly
    if not key:
        try:
            with open(ENV_FILE, 'r') as f:
                for line in f:
                    if line.startswith('FERNET_KEY='):
                        key = line.split('=', 1)[1].strip()
                        # Remove any quotes if present
                        key = key.strip('"').strip("'")
                        break
        except FileNotFoundError:
            print(f"⚠️ .env file not found at {ENV_FILE}")
        except Exception as e:
            print(f"⚠️ Error reading .env: {e}")
    
    # If still no key, generate one
    if not key:
        key = Fernet.generate_key().decode()
        print(f"⚠️ No FERNET_KEY found. Generated: {key}")
        try:
            with open(ENV_FILE, 'a') as f:
                f.write(f"\nFERNET_KEY={key}\n")
            print("✅ FERNET_KEY added to .env file")
        except Exception as e:
            print(f"⚠️ Could not write to .env: {e}")
    
    # Validate the key
    try:
        Fernet(key.encode())
        return key
    except Exception as e:
        print(f"❌ Invalid Fernet key format: {e}")
        new_key = Fernet.generate_key().decode()
        print(f"✅ Generated new valid key: {new_key}")
        # Update .env
        try:
            with open(ENV_FILE, 'r') as f:
                lines = f.readlines()
            with open(ENV_FILE, 'w') as f:
                for line in lines:
                    if line.startswith('FERNET_KEY='):
                        f.write(f"FERNET_KEY={new_key}\n")
                    else:
                        f.write(line)
                # If not found, add it
                if not any(line.startswith('FERNET_KEY=') for line in lines):
                    f.write(f"\nFERNET_KEY={new_key}\n")
            print("✅ .env updated with new key")
        except Exception as e:
            print(f"⚠️ Could not update .env: {e}")
        return new_key

# Initialize Fernet
FERNET_KEY = get_fernet_key()
fernet = Fernet(FERNET_KEY.encode())

def encrypt_password(password):
    """Encrypt a password using Fernet"""
    if not password:
        return ''
    try:
        return fernet.encrypt(password.encode()).decode()
    except Exception as e:
        print(f"⚠️ Encryption error: {e}")
        return ''

def decrypt_password(encrypted_password):
    """Decrypt a password using Fernet"""
    if not encrypted_password:
        return ''
    try:
        decrypted = fernet.decrypt(encrypted_password.encode()).decode()
        return decrypted
    except Exception as e:
        print(f"⚠️ Decryption error: {e}")
        return ''

def generate_api_key():
    """Generate a secure API key"""
    return secrets.token_urlsafe(32)