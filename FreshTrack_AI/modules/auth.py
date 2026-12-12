"""
FreshTrack AI - Authentication & User Management Module
Implements salted PBKDF2-SHA256 password hashing, registration, login,
profile updates, and user preference management.
"""

from __future__ import annotations

import hashlib
import hmac
import os
from pathlib import Path
from typing import Any, Dict, Tuple

from database.db import db_session
from utils.validators import (
    DIETARY_PREFERENCES,
    validate_email,
    validate_name,
    validate_password,
)


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a unique 16-byte salt."""
    salt = os.urandom(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
    return f"pbkdf2_sha256${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2 hash in constant time."""
    try:
        algo, salt_hex, hash_hex = stored_hash.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def register_user(
    full_name: str,
    email: str,
    password: str,
    dietary_preference: str = "Any",
    household_size: int = 2,
    db_path: Path | str | None = None,
) -> Tuple[bool, str, Dict[str, Any] | None]:
    """Register a new personal user account with isolated empty inventory."""
    ok, msg = validate_name(full_name, "Full name")
    if not ok:
        return False, msg, None

    ok, msg = validate_email(email)
    if not ok:
        return False, msg, None

    ok, msg = validate_password(password)
    if not ok:
        return False, msg, None

    if dietary_preference not in DIETARY_PREFERENCES:
        dietary_preference = "Any"

    clean_email = email.strip().lower()
    clean_name = full_name.strip()
    h_size = max(1, min(20, int(household_size or 2)))

    with db_session(db_path) as conn:
        existing = conn.execute(
            "SELECT id FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if existing:
            return False, "An account with this email already exists.", None

        pw_hash = hash_password(password)
        cur = conn.execute(
            """
            INSERT INTO users (
                full_name, email, password_hash, role, is_demo,
                dietary_preference, household_size
            ) VALUES (?, ?, ?, 'user', 0, ?, ?)
            """,
            (clean_name, clean_email, pw_hash, dietary_preference, h_size),
        )
        user_id = cur.lastrowid
        conn.execute(
            """
            INSERT INTO user_preferences (
                user_id, dietary_preference, reminder_email
            ) VALUES (?, ?, ?)
            """,
            (user_id, dietary_preference, clean_email),
        )
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return True, "Account created successfully. Welcome to FreshTrack AI!", dict(row)


def authenticate_user(
    email: str,
    password: str,
    db_path: Path | str | None = None,
) -> Tuple[bool, str, Dict[str, Any] | None]:
    """Authenticate an existing user by email and password."""
    ok, msg = validate_email(email)
    if not ok:
        return False, msg, None
    if not password:
        return False, "Password is required.", None

    clean_email = email.strip().lower()
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            return False, "Invalid email or password.", None

        conn.execute(
            "UPDATE users SET last_login = datetime('now') WHERE id = ?",
            (row["id"],),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        return True, "Login successful.", dict(updated)


def get_user_by_id(user_id: int, db_path: Path | str | None = None) -> Dict[str, Any] | None:
    with db_session(db_path) as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row) if row else None


def update_user_profile(
    user_id: int,
    full_name: str,
    dietary_preference: str,
    household_size: int,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    ok, msg = validate_name(full_name, "Full name")
    if not ok:
        return False, msg
    if dietary_preference not in DIETARY_PREFERENCES:
        return False, "Invalid dietary preference."
    h_size = max(1, min(20, int(household_size or 1)))

    with db_session(db_path) as conn:
        conn.execute(
            """
            UPDATE users
            SET full_name = ?, dietary_preference = ?, household_size = ?
            WHERE id = ?
            """,
            (full_name.strip(), dietary_preference, h_size, user_id),
        )
        conn.execute(
            """
            UPDATE user_preferences
            SET dietary_preference = ?, updated_at = datetime('now')
            WHERE user_id = ?
            """,
            (dietary_preference, user_id),
        )
    return True, "Profile updated."


def change_password(
    user_id: int,
    current_password: str,
    new_password: str,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    ok, msg = validate_password(new_password)
    if not ok:
        return False, msg

    with db_session(db_path) as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row or not verify_password(current_password, row["password_hash"]):
            return False, "Current password is incorrect."
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(new_password), user_id),
        )
    return True, "Password updated successfully."


def get_user_preferences(user_id: int, db_path: Path | str | None = None) -> Dict[str, Any]:
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM user_preferences WHERE user_id = ?", (user_id,)
        ).fetchone()
        if row:
            return dict(row)
        conn.execute(
            "INSERT OR IGNORE INTO user_preferences (user_id) VALUES (?)",
            (user_id,),
        )
        row = conn.execute(
            "SELECT * FROM user_preferences WHERE user_id = ?", (user_id,)
        ).fetchone()
        return dict(row) if row else {}


def update_user_preferences(
    user_id: int,
    preferences: Dict[str, Any],
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    diet = preferences.get("dietary_preference", "Any")
    if diet not in DIETARY_PREFERENCES:
        diet = "Any"
    alert_days = max(1, min(14, int(preferences.get("alert_days_before", 3))))
    low_thresh = max(0.1, float(preferences.get("low_stock_threshold", 1.0)))

    with db_session(db_path) as conn:
        conn.execute(
            """
            UPDATE user_preferences
            SET dietary_preference = ?,
                allergies = ?,
                alert_days_before = ?,
                low_stock_threshold = ?,
                notify_expiring_tomorrow = ?,
                notify_expiring_today = ?,
                notify_expired = ?,
                notify_low_inventory = ?,
                notify_meal_plans = ?,
                email_reminders_enabled = ?,
                reminder_email = ?,
                currency_symbol = ?,
                updated_at = datetime('now')
            WHERE user_id = ?
            """,
            (
                diet,
                str(preferences.get("allergies", "")).strip(),
                alert_days,
                low_thresh,
                1 if preferences.get("notify_expiring_tomorrow", True) else 0,
                1 if preferences.get("notify_expiring_today", True) else 0,
                1 if preferences.get("notify_expired", True) else 0,
                1 if preferences.get("notify_low_inventory", True) else 0,
                1 if preferences.get("notify_meal_plans", True) else 0,
                1 if preferences.get("email_reminders_enabled", False) else 0,
                str(preferences.get("reminder_email", "")).strip(),
                str(preferences.get("currency_symbol", "₹")).strip() or "₹",
                user_id,
            ),
        )
        conn.execute(
            "UPDATE users SET dietary_preference = ? WHERE id = ?",
            (diet, user_id),
        )
    return True, "Preferences saved."
