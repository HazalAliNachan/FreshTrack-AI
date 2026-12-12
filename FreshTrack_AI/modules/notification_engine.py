"""
FreshTrack AI - Automatic Expiry & Inventory Notification Engine
Generates deduplicated in-app alerts for expiring, expired, low-stock, and
meal-plan events, with optional SMTP email delivery if configured.
"""

from __future__ import annotations

import os
import smtplib
from datetime import date, timedelta
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Dict, List, Tuple

from database.db import db_session
from modules.auth import get_user_preferences
from modules.expiry_engine import get_user_inventory


def sync_notifications_for_user(
    user_id: int,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> int:
    """
    Scan user's active inventory and upcoming meal plans to create missing
    notifications using unique dedupe_key values so duplicates never occur.
    """
    ref_today = today or date.today()
    prefs = get_user_preferences(user_id, db_path=db_path)
    items = get_user_inventory(user_id, status="active", today=ref_today, db_path=db_path)
    low_thresh = float(prefs.get("low_stock_threshold", 1.0))

    candidates: List[Tuple[int | None, str, str, str, str, str]] = []

    for it in items:
        days_left = it["days_remaining"]
        dtype = it.get("date_type", "Best-Before")

        if days_left < 0 and prefs.get("notify_expired", 1):
            dedupe = f"expired:{it['id']}:{it['expiry_date']}"
            safety_hint = (
                "Past Use-By safety date — please discard safely."
                if dtype == "Use-By"
                else "Past Best-Before date — inspect quality before using."
            )
            candidates.append(
                (
                    it["id"],
                    "expired",
                    dedupe,
                    f"Expired: {it['name']}",
                    f"{it['name']} ({it['quantity']:g} {it['unit']}) passed its {dtype} date on {it['expiry_date']}. {safety_hint}",
                    "danger",
                )
            )
        elif days_left == 0 and prefs.get("notify_expiring_today", 1):
            dedupe = f"expires_today:{it['id']}:{it['expiry_date']}"
            candidates.append(
                (
                    it["id"],
                    "expires_today",
                    dedupe,
                    f"Expires Today: {it['name']}",
                    f"{it['name']} ({it['quantity']:g} {it['unit']}) reaches its {dtype} date today. Prioritize cooking it in your next meal.",
                    "warning",
                )
            )
        elif days_left == 1 and prefs.get("notify_expiring_tomorrow", 1):
            dedupe = f"expires_tomorrow:{it['id']}:{it['expiry_date']}"
            candidates.append(
                (
                    it["id"],
                    "expires_tomorrow",
                    dedupe,
                    f"Expires Tomorrow: {it['name']}",
                    f"{it['name']} ({it['quantity']:g} {it['unit']}) expires tomorrow ({it['expiry_date']}). Check Recipe Finder for quick meal ideas.",
                    "warning",
                )
            )

        # Low inventory notification (for staples tracked in pieces/kg/litres)
        if prefs.get("notify_low_inventory", 1):
            qty = float(it["quantity"])
            unit = it["unit"]
            is_low = (
                (unit in ("pieces", "packets", "bottles", "kg", "litres") and qty <= low_thresh)
                or (unit in ("grams", "ml") and qty <= 100.0)
            )
            if is_low and days_left >= 0:
                dedupe = f"low_stock:{it['id']}:{qty:g}"
                candidates.append(
                    (
                        it["id"],
                        "low_inventory",
                        dedupe,
                        f"Low Stock: {it['name']}",
                        f"Only {qty:g} {unit} of {it['name']} remaining in {it['storage_location']}.",
                        "info",
                    )
                )

    created = 0
    with db_session(db_path) as conn:
        # Upcoming meal plan reminders for today / tomorrow
        if prefs.get("notify_meal_plans", 1):
            tomorrow_iso = (ref_today + timedelta(days=1)).isoformat()
            plans = conn.execute(
                """
                SELECT mp.id, mp.plan_date, mp.meal_slot,
                       COALESCE(r.name, mp.custom_meal_name) AS meal_title
                FROM meal_plans mp
                LEFT JOIN recipes r ON mp.recipe_id = r.id
                WHERE mp.user_id = ? AND mp.status = 'planned'
                  AND mp.plan_date BETWEEN ? AND ?
                """,
                (user_id, ref_today.isoformat(), tomorrow_iso),
            ).fetchall()
            for p in plans:
                dedupe = f"meal_plan:{p['id']}:{p['plan_date']}"
                when = "today" if p["plan_date"] == ref_today.isoformat() else "tomorrow"
                candidates.append(
                    (
                        None,
                        "meal_plan",
                        dedupe,
                        f"Upcoming Meal ({p['meal_slot']} {when})",
                        f"Planned meal for {p['plan_date']} ({p['meal_slot']}): {p['meal_title']}.",
                        "info",
                    )
                )

        for food_id, n_type, dedupe_key, title, message, severity in candidates:
            cur = conn.execute(
                """
                INSERT OR IGNORE INTO notifications (
                    user_id, food_item_id, notification_type,
                    dedupe_key, title, message, severity
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (user_id, food_id, n_type, dedupe_key, title, message, severity),
            )
            if cur.rowcount > 0:
                created += 1

    return created


def get_notifications(
    user_id: int,
    unread_only: bool = False,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM notifications WHERE user_id = ?"
    if unread_only:
        sql += " AND is_read = 0"
    sql += " ORDER BY is_read ASC, created_at DESC, id DESC"
    with db_session(db_path) as conn:
        rows = conn.execute(sql, (user_id,)).fetchall()
    return [dict(r) for r in rows]


def get_unread_count(user_id: int, db_path: Path | str | None = None) -> int:
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0",
            (user_id,),
        ).fetchone()
    return int(row["cnt"]) if row else 0


def mark_notification_read(
    user_id: int,
    notification_id: int,
    db_path: Path | str | None = None,
) -> bool:
    with db_session(db_path) as conn:
        cur = conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
            (notification_id, user_id),
        )
        return cur.rowcount > 0


def mark_all_notifications_read(user_id: int, db_path: Path | str | None = None) -> int:
    with db_session(db_path) as conn:
        cur = conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
            (user_id,),
        )
        return cur.rowcount


def send_optional_email_digest(
    to_email: str,
    alerts: List[Dict[str, Any]],
) -> Tuple[bool, str]:
    """
    Optional SMTP reminder helper. Requires SMTP_HOST, SMTP_USER, SMTP_PASSWORD env vars.
    The core application never requires email credentials to run.
    """
    host = os.environ.get("SMTP_HOST", "").strip()
    user = os.environ.get("SMTP_USER", "").strip()
    password = os.environ.get("SMTP_PASSWORD", "").strip()
    port = int(os.environ.get("SMTP_PORT", "587"))

    if not (host and user and password):
        return False, "SMTP credentials are not configured in environment variables (optional feature)."
    if not to_email:
        return False, "Recipient email address is empty."
    if not alerts:
        return False, "No active alerts to send."

    msg = EmailMessage()
    msg["Subject"] = f"FreshTrack AI Digest: {len(alerts)} Food Expiry Alert(s)"
    msg["From"] = user
    msg["To"] = to_email
    lines = ["Hello from FreshTrack AI,", "", "Here are your active food alerts:", ""]
    for a in alerts[:15]:
        lines.append(f"- [{a['severity'].upper()}] {a['title']}: {a['message']}")
    msg.set_content("\n".join(lines))

    try:
        with smtplib.SMTP(host, port, timeout=10) as server:
            server.starttls()
            server.login(user, password)
            server.send_message(msg)
        return True, f"Digest sent to {to_email}."
    except Exception as exc:
        return False, f"Email delivery failed: {exc}"
