"""
Authentication & Role-Based Access Control (RBAC) Module for FootageOS.
Zero-dependency authentication using HMAC-SHA256 tokens and PBKDF2 password hashing.
"""
import os
import hmac
import hashlib
import base64
import json
import time
from dataclasses import dataclass, asdict
from typing import Optional
from fastapi import HTTPException, Security, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

SECRET_KEY = os.getenv("JWT_SECRET_KEY", "footageos-tactical-secret-key-2026")
SECURITY = HTTPBearer(auto_error=False)

ROLE_HIERARCHY = {
    "admin": 3,
    "reviewer": 2,
    "viewer": 1,
}

@dataclass
class User:
    id: str
    email: str
    name: str
    role: str   # 'admin' | 'reviewer' | 'viewer'
    created_at: str
    password_hash: Optional[str] = None

    def dict(self, include_hash: bool = False):
        d = asdict(self)
        if not include_hash:
            d.pop("password_hash", None)
        return d


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    """Hash password using PBKDF2-HMAC-SHA256."""
    if salt is None:
        salt = os.urandom(16)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 100000)
    return f"{salt.hex()}:${key.hex()}"


def verify_password(password: str, hashed: str) -> bool:
    """Verify raw password against stored salt$key hash."""
    try:
        salt_hex, key_hex = hashed.split("$")
        salt = bytes.fromhex(salt_hex)
        new_hash = hash_password(password, salt)
        return hmac.compare_digest(new_hash, hashed)
    except Exception:
        return False


def _b64e(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _b64d(data: str) -> bytes:
    padding = 4 - (len(data) % 4)
    if padding != 4:
        data += "=" * padding
    return base64.urlsafe_b64decode(data)


def create_access_token(user: User, expires_in_seconds: int = 86400 * 7) -> str:
    """Create a signed urlsafe token valid for 7 days."""
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user.id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "exp": int(time.time()) + expires_in_seconds,
    }
    
    h_bytes = _b64e(json.dumps(header).encode("utf-8"))
    p_bytes = _b64e(json.dumps(payload).encode("utf-8"))
    message = f"{h_bytes}.{p_bytes}"
    
    signature = hmac.new(
        SECRET_KEY.encode("utf-8"), message.encode("utf-8"), hashlib.sha256
    ).digest()
    sig_str = _b64e(signature)
    
    return f"{message}.{sig_str}"


def decode_access_token(token: str) -> Optional[dict]:
    """Verify token signature and expiration."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        h_bytes, p_bytes, sig_str = parts
        message = f"{h_bytes}.{p_bytes}"
        
        expected_sig = _b64e(
            hmac.new(
                SECRET_KEY.encode("utf-8"), message.encode("utf-8"), hashlib.sha256
            ).digest()
        )
        if not hmac.compare_digest(sig_str, expected_sig):
            return None
        
        payload = json.loads(_b64d(p_bytes).decode("utf-8"))
        if payload.get("exp", 0) < time.time():
            return None
        
        return payload
    except Exception:
        return None


def get_current_user_optional(
    auth: Optional[HTTPAuthorizationCredentials] = Depends(SECURITY),
) -> Optional[dict]:
    if not auth or not auth.credentials:
        return None
    return decode_access_token(auth.credentials)


def get_current_user(
    auth: Optional[HTTPAuthorizationCredentials] = Depends(SECURITY),
) -> dict:
    user = get_current_user_optional(auth)
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please log in.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def require_role(min_role: str):
    """Dependency checker enforcing minimum role hierarchy level."""
    required_level = ROLE_HIERARCHY.get(min_role, 1)

    def role_checker(user: dict = Depends(get_current_user)):
        user_role = user.get("role", "viewer")
        user_level = ROLE_HIERARCHY.get(user_role, 1)
        if user_level < required_level:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied. Requires '{min_role}' role (your role: '{user_role}').",
            )
        return user

    return role_checker
