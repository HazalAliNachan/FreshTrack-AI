"""
FreshTrack AI - Smart Weekly Meal Planner Engine
Supports Monday-Sunday planning across Breakfast, Lunch, Dinner, and Snacks,
plus automated inventory-aware plan generation avoiding repeated recipes.
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List, Tuple

from database.db import db_session
from modules.recipe_engine import get_recommended_recipes, mark_recipe_as_cooked

MEAL_SLOTS = ["Breakfast", "Lunch", "Dinner", "Snacks"]


def get_week_dates(anchor_date: date | None = None) -> List[date]:
    """Return Monday through Sunday dates for the week containing anchor_date."""
    ref = anchor_date or date.today()
    monday = ref - timedelta(days=ref.weekday())
    return [monday + timedelta(days=i) for i in range(7)]


def add_or_update_meal_plan(
    user_id: int,
    plan_date: date | str,
    meal_slot: str,
    recipe_id: int | None = None,
    custom_meal_name: str = "",
    notes: str = "",
    db_path: Path | str | None = None,
) -> Tuple[bool, str, int | None]:
    if meal_slot not in MEAL_SLOTS:
        return False, f"Invalid meal slot. Choose from {', '.join(MEAL_SLOTS)}.", None
    if not recipe_id and not (custom_meal_name or "").strip():
        return False, "Select a recipe or enter a custom meal name.", None

    iso_date = plan_date.isoformat() if isinstance(plan_date, date) else str(plan_date)[:10]

    with db_session(db_path) as conn:
        existing = conn.execute(
            """
            SELECT id FROM meal_plans
            WHERE user_id = ? AND plan_date = ? AND meal_slot = ?
            """,
            (user_id, iso_date, meal_slot),
        ).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE meal_plans
                SET recipe_id = ?, custom_meal_name = ?, notes = ?, status = 'planned'
                WHERE id = ? AND user_id = ?
                """,
                (recipe_id, custom_meal_name.strip(), notes.strip(), existing["id"], user_id),
            )
            return True, f"Updated {meal_slot} plan for {iso_date}.", existing["id"]

        cur = conn.execute(
            """
            INSERT INTO meal_plans (
                user_id, plan_date, meal_slot, recipe_id, custom_meal_name, notes, status
            ) VALUES (?, ?, ?, ?, ?, ?, 'planned')
            """,
            (user_id, iso_date, meal_slot, recipe_id, custom_meal_name.strip(), notes.strip()),
        )
        return True, f"Added {meal_slot} plan for {iso_date}.", cur.lastrowid


def get_meal_plans_for_range(
    user_id: int,
    start_date: date,
    end_date: date,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT mp.*, r.name AS recipe_name, r.cooking_time, r.dietary_category,
                   r.category AS recipe_category, r.image_path
            FROM meal_plans mp
            LEFT JOIN recipes r ON mp.recipe_id = r.id
            WHERE mp.user_id = ? AND mp.plan_date BETWEEN ? AND ?
            ORDER BY mp.plan_date ASC,
                     CASE mp.meal_slot
                       WHEN 'Breakfast' THEN 1
                       WHEN 'Lunch' THEN 2
                       WHEN 'Dinner' THEN 3
                       ELSE 4
                     END
            """,
            (user_id, start_date.isoformat(), end_date.isoformat()),
        ).fetchall()
    return [dict(r) for r in rows]


def delete_meal_plan(
    user_id: int,
    plan_id: int,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    with db_session(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM meal_plans WHERE id = ? AND user_id = ?",
            (plan_id, user_id),
        )
        if cur.rowcount == 0:
            return False, "Meal plan entry not found."
    return True, "Meal plan removed."


def mark_meal_plan_cooked(
    user_id: int,
    plan_id: int,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM meal_plans WHERE id = ? AND user_id = ?",
            (plan_id, user_id),
        ).fetchone()
        if not row:
            return False, "Meal plan not found."
        conn.execute(
            "UPDATE meal_plans SET status = 'cooked' WHERE id = ? AND user_id = ?",
            (plan_id, user_id),
        )

    if row["recipe_id"]:
        ok, msg, _ = mark_recipe_as_cooked(user_id, int(row["recipe_id"]), db_path=db_path)
        return ok, msg
    return True, f"Marked '{row['custom_meal_name']}' as cooked."


def generate_smart_weekly_plan(
    user_id: int,
    week_start: date | None = None,
    overwrite_existing: bool = False,
    db_path: Path | str | None = None,
) -> Tuple[bool, str, int]:
    """
    Auto-generate a Monday-Sunday meal plan prioritizing ingredients nearing expiry
    while avoiding repeating the same recipe across the week where possible.
    """
    week_dates = get_week_dates(week_start)
    scored_recipes = get_recommended_recipes(user_id, today=date.today(), db_path=db_path)
    if not scored_recipes:
        return False, "No recipes matched your dietary preferences.", 0

    slot_category_map = {
        "Breakfast": {"Indian Breakfast", "Healthy Meals"},
        "Lunch": {"Indian Lunch", "Vegetarian Meals", "Vegan Recipes", "Non-Vegetarian Meals"},
        "Dinner": {"Indian Dinner", "Vegetarian Meals", "Non-Vegetarian Meals", "Healthy Meals", "Vegan Recipes"},
        "Snacks": {"Snacks", "Desserts", "Healthy Meals"},
    }

    used_recipe_ids: set[int] = set()
    existing_slots: set[Tuple[str, str]] = set()
    if not overwrite_existing:
        current = get_meal_plans_for_range(user_id, week_dates[0], week_dates[-1], db_path=db_path)
        for p in current:
            existing_slots.add((p["plan_date"], p["meal_slot"]))
            if p["recipe_id"]:
                used_recipe_ids.add(int(p["recipe_id"]))

    created_count = 0
    for day in week_dates:
        day_iso = day.isoformat()
        for slot in MEAL_SLOTS:
            if not overwrite_existing and (day_iso, slot) in existing_slots:
                continue

            preferred_cats = slot_category_map[slot]
            # 1) Unused recipe in matching slot category
            candidates = [
                r for r in scored_recipes
                if r["id"] not in used_recipe_ids and r["category"] in preferred_cats
            ]
            # 2) Unused recipe in any category
            if not candidates:
                candidates = [r for r in scored_recipes if r["id"] not in used_recipe_ids]
            # 3) Fallback if week requires > total matching recipes
            if not candidates:
                candidates = [r for r in scored_recipes if r["category"] in preferred_cats] or scored_recipes

            chosen = candidates[0]
            used_recipe_ids.add(int(chosen["id"]))

            urgent_names = [u["ingredient_name"] for u in chosen.get("urgent_ingredients", [])[:3]]
            note = (
                f"Auto-planned to use expiring: {', '.join(urgent_names)}"
                if urgent_names
                else f"Smart match ({chosen['recommendation_score']:.0f}/100)"
            )
            ok, _, _ = add_or_update_meal_plan(
                user_id=user_id,
                plan_date=day_iso,
                meal_slot=slot,
                recipe_id=int(chosen["id"]),
                notes=note,
                db_path=db_path,
            )
            if ok:
                created_count += 1

    return True, f"Generated {created_count} smart meal plan slots for the week.", created_count
