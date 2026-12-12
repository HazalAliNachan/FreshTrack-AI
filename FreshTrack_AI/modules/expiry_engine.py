"""
FreshTrack AI - Smart Expiry Tracker & Food Inventory Management Engine
Calculates remaining days, classifies expiry states, enforces Use-By vs Best-Before
food safety guidance, and handles full user-isolated CRUD operations.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from database.db import db_session
from utils.helpers import estimate_weight_kg
from utils.validators import parse_iso_date, validate_food_item

EXPIRY_STATUS_META = {
    "Expired": {
        "color": "#991B1B",
        "bg": "#FEE2E2",
        "priority": 0,
        "label": "Expired",
    },
    "Expires Today": {
        "color": "#92400E",
        "bg": "#FEF3C7",
        "priority": 1,
        "label": "Expires Today",
    },
    "Urgent": {
        "color": "#92400E",
        "bg": "#FEF3C7",
        "priority": 2,
        "label": "Urgent (Tomorrow)",
    },
    "Warning": {
        "color": "#92400E",
        "bg": "#FEF3C7",
        "priority": 3,
        "label": "Warning (2–3 Days)",
    },
    "Safe": {
        "color": "#183B37",
        "bg": "#DDF7CB",
        "priority": 4,
        "label": "Safe",
    },
}


def calculate_days_remaining(expiry_date: date | str, today: date | None = None) -> int:
    """Return signed integer days between today and expiry_date."""
    ref_today = today or date.today()
    exp = parse_iso_date(expiry_date)
    return (exp - ref_today).days


def classify_expiry_status(days_remaining: int) -> str:
    """Classify an item's expiry urgency based on days remaining."""
    if days_remaining < 0:
        return "Expired"
    if days_remaining == 0:
        return "Expires Today"
    if days_remaining == 1:
        return "Urgent"
    if 2 <= days_remaining <= 3:
        return "Warning"
    return "Safe"


def get_food_safety_note(date_type: str, days_remaining: int) -> Tuple[str, bool]:
    """
    Provide accurate food safety guidance distinguishing Use-By vs Best-Before dates.
    Returns (guidance_text, is_safe_for_recipe_recommendation).
    Never recommends consuming an item past its safety-critical Use-By date.
    """
    dtype = date_type if date_type in ("Use-By", "Best-Before") else "Best-Before"
    if days_remaining < 0:
        if dtype == "Use-By":
            return (
                "Past safety-related Use-By date. Do NOT consume or use in recipes — "
                "follow package safety instructions and discard safely.",
                False,
            )
        return (
            "Past Best-Before quality date. Quality may have declined; inspect appearance, "
            "smell, and package instructions before deciding whether it remains suitable.",
            False,
        )
    if days_remaining == 0:
        if dtype == "Use-By":
            return (
                "Use-By date is TODAY. Cook or consume today only if stored properly and "
                "packaging is intact.",
                True,
            )
        return "Best-Before date is today — ideal to prioritize in your next meal.", True
    if days_remaining == 1:
        return (
            f"Expires tomorrow ({dtype}). High priority for cooking or freezing where suitable.",
            True,
        )
    if days_remaining <= 3:
        return (
            f"Approaching {dtype} date ({days_remaining} days left). Plan to use soon.",
            True,
        )
    return f"Within {dtype} window ({days_remaining} days remaining).", True


def enrich_food_item(row: Dict[str, Any], today: date | None = None) -> Dict[str, Any]:
    """Attach computed expiry metrics and safety guidance to a food item record."""
    item = dict(row)
    days_left = calculate_days_remaining(item["expiry_date"], today=today)
    status_label = classify_expiry_status(days_left)
    meta = EXPIRY_STATUS_META[status_label]
    safety_note, safe_for_recipe = get_food_safety_note(item.get("date_type", "Best-Before"), days_left)

    if days_left < 0:
        countdown = f"Expired {abs(days_left)} day{'s' if abs(days_left) != 1 else ''} ago"
    elif days_left == 0:
        countdown = "Expires today"
    elif days_left == 1:
        countdown = "1 day left"
    else:
        countdown = f"{days_left} days left"

    item.update(
        {
            "days_remaining": days_left,
            "expiry_status": status_label,
            "badge_color": meta["color"],
            "badge_bg": meta["bg"],
            "urgency_priority": meta["priority"],
            "countdown_text": countdown,
            "safety_note": safety_note,
            "safe_for_recipe": safe_for_recipe,
        }
    )
    return item


def add_food_item(
    user_id: int,
    name: str,
    category: str,
    quantity: float,
    unit: str,
    purchase_date: date | str,
    expiry_date: date | str,
    storage_location: str,
    date_type: str = "Best-Before",
    image_path: str = "",
    notes: str = "",
    barcode: str = "",
    allow_pre_expired_override: bool = False,
    db_path: Path | str | None = None,
) -> Tuple[bool, str, Optional[int]]:
    """Validate and insert a new food item scoped strictly to user_id."""
    ok, msg = validate_food_item(
        name=name,
        category=category,
        quantity=quantity,
        unit=unit,
        purchase_date=purchase_date,
        expiry_date=expiry_date,
        storage_location=storage_location,
        date_type=date_type,
        allow_pre_expired_override=allow_pre_expired_override,
    )
    if not ok:
        return False, msg, None

    p_iso = parse_iso_date(purchase_date).isoformat()
    e_iso = parse_iso_date(expiry_date).isoformat()

    with db_session(db_path) as conn:
        cur = conn.execute(
            """
            INSERT INTO food_items (
                user_id, name, category, quantity, unit,
                purchase_date, expiry_date, date_type,
                storage_location, image_path, notes, barcode, status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
            """,
            (
                user_id,
                name.strip(),
                category,
                float(quantity),
                unit,
                p_iso,
                e_iso,
                date_type,
                storage_location,
                image_path.strip(),
                notes.strip(),
                barcode.strip(),
            ),
        )
        return True, f"'{name.strip()}' added to your food inventory.", cur.lastrowid


def get_user_inventory(
    user_id: int,
    status: str = "active",
    search_query: str = "",
    category: str = "All",
    storage_location: str = "All",
    expiry_filter: str = "All",
    sort_by: str = "expiry_asc",
    today: date | None = None,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    """Fetch, enrich, filter, and sort a user's food inventory."""
    sql = "SELECT * FROM food_items WHERE user_id = ?"
    params: List[Any] = [user_id]

    if status != "All":
        sql += " AND status = ?"
        params.append(status)

    if category and category != "All":
        sql += " AND category = ?"
        params.append(category)

    if storage_location and storage_location != "All":
        sql += " AND storage_location = ?"
        params.append(storage_location)

    if search_query.strip():
        sql += " AND (LOWER(name) LIKE ? OR LOWER(notes) LIKE ?)"
        q = f"%{search_query.strip().lower()}%"
        params.extend([q, q])

    with db_session(db_path) as conn:
        rows = conn.execute(sql, params).fetchall()

    items = [enrich_food_item(dict(r), today=today) for r in rows]

    if expiry_filter and expiry_filter != "All":
        items = [it for it in items if it["expiry_status"] == expiry_filter]

    if sort_by == "expiry_asc":
        items.sort(key=lambda x: (x["days_remaining"], x["name"].lower()))
    elif sort_by == "expiry_desc":
        items.sort(key=lambda x: (-x["days_remaining"], x["name"].lower()))
    elif sort_by == "name_asc":
        items.sort(key=lambda x: x["name"].lower())
    elif sort_by == "recent":
        items.sort(key=lambda x: (x["date_added"], int(x["id"])), reverse=True)

    return items


def get_food_item_by_id(
    user_id: int,
    item_id: int,
    db_path: Path | str | None = None,
) -> Dict[str, Any] | None:
    """Fetch a single food item enforcing user ownership."""
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM food_items WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        ).fetchone()
    return enrich_food_item(dict(row)) if row else None


def update_food_item(
    user_id: int,
    item_id: int,
    name: str,
    category: str,
    quantity: float,
    unit: str,
    purchase_date: date | str,
    expiry_date: date | str,
    storage_location: str,
    date_type: str = "Best-Before",
    notes: str = "",
    image_path: str | None = None,
    allow_pre_expired_override: bool = False,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    """Update an existing food item belonging to user_id."""
    ok, msg = validate_food_item(
        name=name,
        category=category,
        quantity=quantity,
        unit=unit,
        purchase_date=purchase_date,
        expiry_date=expiry_date,
        storage_location=storage_location,
        date_type=date_type,
        allow_pre_expired_override=allow_pre_expired_override,
    )
    if not ok:
        return False, msg

    p_iso = parse_iso_date(purchase_date).isoformat()
    e_iso = parse_iso_date(expiry_date).isoformat()

    with db_session(db_path) as conn:
        existing = conn.execute(
            "SELECT id, image_path FROM food_items WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        ).fetchone()
        if not existing:
            return False, "Food item not found or access denied."

        img = existing["image_path"] if image_path is None else image_path
        conn.execute(
            """
            UPDATE food_items
            SET name = ?, category = ?, quantity = ?, unit = ?,
                purchase_date = ?, expiry_date = ?, date_type = ?,
                storage_location = ?, notes = ?, image_path = ?,
                updated_at = datetime('now')
            WHERE id = ? AND user_id = ?
            """,
            (
                name.strip(),
                category,
                float(quantity),
                unit,
                p_iso,
                e_iso,
                date_type,
                storage_location,
                notes.strip(),
                img,
                item_id,
                user_id,
            ),
        )
    return True, f"Updated '{name.strip()}'."


def consume_partial_quantity(
    user_id: int,
    item_id: int,
    amount_used: float,
    action: str = "consumed",
    notes: str = "",
    recipe_id: int | None = None,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    """
    Deduct partial or full quantity from an active food item and record it
    in consumption_history for real analytics tracking.
    """
    if action not in ("consumed", "discarded", "cooked_recipe"):
        return False, "Invalid action type."
    try:
        used = float(amount_used)
    except (TypeError, ValueError):
        return False, "Amount must be a valid number."
    if used <= 0:
        return False, "Quantity used must be greater than zero."

    with db_session(db_path) as conn:
        item = conn.execute(
            "SELECT * FROM food_items WHERE id = ? AND user_id = ? AND status = 'active'",
            (item_id, user_id),
        ).fetchone()
        if not item:
            return False, "Active food item not found."

        current_qty = float(item["quantity"])
        deducted = min(current_qty, used)
        remaining = round(current_qty - deducted, 4)

        if remaining <= 1e-6:
            new_status = "discarded" if action == "discarded" else "consumed"
            conn.execute(
                """
                UPDATE food_items
                SET quantity = 0, status = ?, updated_at = datetime('now')
                WHERE id = ? AND user_id = ?
                """,
                (new_status, item_id, user_id),
            )
        else:
            conn.execute(
                """
                UPDATE food_items
                SET quantity = ?, updated_at = datetime('now')
                WHERE id = ? AND user_id = ?
                """,
                (remaining, item_id, user_id),
            )

        weight_kg = estimate_weight_kg(deducted, item["unit"])
        conn.execute(
            """
            INSERT INTO consumption_history (
                user_id, food_item_id, food_name, category,
                quantity, unit, estimated_weight_kg, action,
                recipe_id, action_date, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, date('now'), ?)
            """,
            (
                user_id,
                item_id,
                item["name"],
                item["category"],
                deducted,
                item["unit"],
                weight_kg,
                action,
                recipe_id,
                notes.strip() or ("Discarded item" if action == "discarded" else "Consumed from inventory"),
            ),
        )

    verb = "discarded" if action == "discarded" else "consumed"
    return True, f"Recorded {deducted:g} {item['unit']} of '{item['name']}' as {verb}."


def delete_food_item(
    user_id: int,
    item_id: int,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    """Permanently delete a food item owned by user_id."""
    with db_session(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM food_items WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
        if cur.rowcount == 0:
            return False, "Food item not found or access denied."
    return True, "Food item deleted."


def find_duplicate_active_item(
    user_id: int,
    item_name: str,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    """Check if an item with a matching name already exists in active inventory."""
    needle = (item_name or "").strip().lower()
    if not needle:
        return []
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT * FROM food_items
            WHERE user_id = ? AND status = 'active'
              AND (LOWER(name) = ? OR LOWER(name) LIKE ?)
            """,
            (user_id, needle, f"%{needle}%"),
        ).fetchall()
    return [enrich_food_item(dict(r)) for r in rows]
