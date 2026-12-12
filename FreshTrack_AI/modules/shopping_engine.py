"""
FreshTrack AI - Smart Shopping List Engine
Supports manual additions, adding missing recipe ingredients, cost tracking,
purchased toggles, and duplicate-purchase warnings against existing inventory.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Tuple

from database.db import db_session
from modules.expiry_engine import find_duplicate_active_item
from utils.helpers import convert_quantity, normalize_ingredient_name
from utils.validators import FOOD_CATEGORIES, QUANTITY_UNITS, validate_shopping_item


def check_inventory_sufficiency(
    user_id: int,
    item_name: str,
    desired_qty: float,
    desired_unit: str,
    db_path: Path | str | None = None,
) -> Dict[str, Any]:
    """
    Detect if the user already has this item in sufficient quantity in active inventory.
    Returns warning metadata so UI can warn before creating duplicate purchases.
    """
    matches = find_duplicate_active_item(user_id, item_name, db_path=db_path)
    norm_target = normalize_ingredient_name(item_name)
    relevant = [
        m for m in matches
        if normalize_ingredient_name(m["name"]) == norm_target and m["days_remaining"] >= 0
    ]
    if not relevant:
        relevant = [m for m in matches if m["days_remaining"] >= 0]

    if not relevant:
        return {"has_existing": False, "is_sufficient": False, "matches": [], "warning": ""}

    total_available = 0.0
    unit_display = relevant[0]["unit"]
    comparable = True
    for m in relevant:
        conv = convert_quantity(float(m["quantity"]), m["unit"], desired_unit)
        if conv is not None:
            total_available += conv
        else:
            comparable = False
            total_available += float(m["quantity"])

    is_sufficient = (total_available >= float(desired_qty)) if comparable else (total_available > 0)
    summary_parts = [f"{m['quantity']:g} {m['unit']} ({m['countdown_text']})" for m in relevant]
    warning = (
        f"You already have '{relevant[0]['name']}' in your inventory: {', '.join(summary_parts)}."
    )
    if is_sufficient:
        warning += " Current stock appears sufficient for what you are adding."

    return {
        "has_existing": True,
        "is_sufficient": is_sufficient,
        "matches": relevant,
        "warning": warning,
        "unit_display": unit_display,
    }


def add_shopping_item(
    user_id: int,
    item_name: str,
    category: str = "Other",
    quantity: float = 1.0,
    unit: str = "pieces",
    estimated_cost: float = 0.0,
    source: str = "manual",
    db_path: Path | str | None = None,
) -> Tuple[bool, str, int | None]:
    ok, msg = validate_shopping_item(item_name, quantity, estimated_cost)
    if not ok:
        return False, msg, None

    cat = category if category in FOOD_CATEGORIES else "Other"
    u = unit if unit in QUANTITY_UNITS else "pieces"

    with db_session(db_path) as conn:
        existing = conn.execute(
            """
            SELECT id, quantity, estimated_cost FROM shopping_list
            WHERE user_id = ? AND LOWER(item_name) = ? AND unit = ? AND is_purchased = 0
            """,
            (user_id, item_name.strip().lower(), u),
        ).fetchone()
        if existing:
            new_qty = float(existing["quantity"]) + float(quantity)
            new_cost = float(existing["estimated_cost"]) + float(estimated_cost)
            conn.execute(
                "UPDATE shopping_list SET quantity = ?, estimated_cost = ? WHERE id = ?",
                (new_qty, new_cost, existing["id"]),
            )
            return True, f"Updated quantity for '{item_name.strip()}' on your shopping list.", existing["id"]

        cur = conn.execute(
            """
            INSERT INTO shopping_list (
                user_id, item_name, category, quantity, unit,
                estimated_cost, is_purchased, source
            ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (user_id, item_name.strip(), cat, float(quantity), u, float(estimated_cost), source),
        )
        return True, f"Added '{item_name.strip()}' to your shopping list.", cur.lastrowid


def add_missing_ingredients_to_list(
    user_id: int,
    missing_ingredients: List[Dict[str, Any]],
    db_path: Path | str | None = None,
) -> Tuple[int, List[str]]:
    """Add missing recipe ingredients to shopping list and report any inventory warnings."""
    added = 0
    warnings: List[str] = []
    for ing in missing_ingredients:
        name = ing["ingredient_name"]
        qty = float(ing.get("required_qty", 1.0))
        unit = ing.get("required_unit", "pieces")
        check = check_inventory_sufficiency(user_id, name, qty, unit, db_path=db_path)
        if check["has_existing"]:
            warnings.append(check["warning"])
        ok, _, _ = add_shopping_item(
            user_id=user_id,
            item_name=name,
            category="Other",
            quantity=qty,
            unit=unit,
            estimated_cost=0.0,
            source="recipe",
            db_path=db_path,
        )
        if ok:
            added += 1
    return added, warnings


def get_shopping_list(
    user_id: int,
    include_purchased: bool = True,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    sql = "SELECT * FROM shopping_list WHERE user_id = ?"
    if not include_purchased:
        sql += " AND is_purchased = 0"
    sql += " ORDER BY is_purchased ASC, category ASC, created_at DESC"
    with db_session(db_path) as conn:
        rows = conn.execute(sql, (user_id,)).fetchall()
    return [dict(r) for r in rows]


def update_shopping_item(
    user_id: int,
    item_id: int,
    quantity: float,
    estimated_cost: float,
    category: str,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    try:
        qty = float(quantity)
        cost = float(estimated_cost)
    except (TypeError, ValueError):
        return False, "Invalid numeric value."
    if qty <= 0 or cost < 0:
        return False, "Quantity must be positive and cost cannot be negative."
    cat = category if category in FOOD_CATEGORIES else "Other"
    with db_session(db_path) as conn:
        cur = conn.execute(
            """
            UPDATE shopping_list
            SET quantity = ?, estimated_cost = ?, category = ?
            WHERE id = ? AND user_id = ?
            """,
            (qty, cost, cat, item_id, user_id),
        )
        if cur.rowcount == 0:
            return False, "Shopping item not found."
    return True, "Shopping item updated."


def toggle_shopping_purchased(
    user_id: int,
    item_id: int,
    purchased: bool,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    with db_session(db_path) as conn:
        cur = conn.execute(
            "UPDATE shopping_list SET is_purchased = ? WHERE id = ? AND user_id = ?",
            (1 if purchased else 0, item_id, user_id),
        )
        if cur.rowcount == 0:
            return False, "Shopping item not found."
    return True, "Marked as purchased." if purchased else "Marked as unpurchased."


def delete_shopping_item(
    user_id: int,
    item_id: int,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    with db_session(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM shopping_list WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
        if cur.rowcount == 0:
            return False, "Shopping item not found."
    return True, "Item removed from shopping list."


def clear_purchased_items(user_id: int, db_path: Path | str | None = None) -> int:
    with db_session(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM shopping_list WHERE user_id = ? AND is_purchased = 1",
            (user_id,),
        )
        return cur.rowcount
