"""
FreshTrack AI - Seed Data Module
Seeds the 65-recipe catalog idempotently and provides an optional sample pantry
importer when a user explicitly enables a guest demo session or starter pantry.
Zero hardcoded credentials are stored or exposed in the UI.
"""

from __future__ import annotations

import hashlib
import json
import os
import secrets
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict

from database.db import db_session, init_db
from utils.food_art import resolve_food_asset_rel, resolve_recipe_asset_rel

BASE_DIR = Path(__file__).resolve().parent.parent
RECIPES_JSON_PATH = BASE_DIR / "data" / "recipes.json"


def _hash_password_pbkdf2(password: str, salt: bytes | None = None) -> str:
    salt_bytes = salt if salt is not None else os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, 200_000)
    return f"pbkdf2_sha256${salt_bytes.hex()}${dk.hex()}"


def seed_recipes(conn: Any) -> int:
    """Load recipes and ingredients from data/recipes.json idempotently."""
    recipes_data = json.loads(RECIPES_JSON_PATH.read_text(encoding="utf-8"))
    inserted = 0

    for item in recipes_data:
        target_image = resolve_recipe_asset_rel(
            item["name"], item.get("category", ""), item.get("image_path", "")
        )
        existing = conn.execute(
            "SELECT id, image_path FROM recipes WHERE name = ?", (item["name"],)
        ).fetchone()
        if existing:
            if existing["image_path"] != target_image:
                conn.execute(
                    "UPDATE recipes SET image_path = ? WHERE id = ?",
                    (target_image, existing["id"]),
                )
            continue

        cur = conn.execute(
            """
            INSERT INTO recipes (
                name, category, dietary_category, cooking_time,
                difficulty, servings, image_path, description,
                instructions, calories_est
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item["name"],
                item["category"],
                item["dietary_category"],
                int(item["cooking_time"]),
                item.get("difficulty", "Medium"),
                int(item.get("servings", 2)),
                target_image,
                item.get("description", ""),
                item["instructions"],
                int(item.get("calories_est", 350)),
            ),
        )
        recipe_id = cur.lastrowid
        for ing in item.get("ingredients", []):
            conn.execute(
                """
                INSERT INTO recipe_ingredients (
                    recipe_id, ingredient_name, quantity, unit, is_optional
                ) VALUES (?, ?, ?, ?, ?)
                """,
                (
                    recipe_id,
                    ing["name"],
                    float(ing["quantity"]),
                    ing["unit"],
                    1 if ing.get("is_optional") else 0,
                ),
            )
        inserted += 1

    return inserted


def seed_demo_pantry_for_user(
    conn: Any,
    user_id: int,
    mark_demo: bool = True,
) -> int:
    """Populate realistic sample food items across every expiry category for a user."""
    today = date.today()
    demo_flag = 1 if mark_demo else 0

    sample_items = [
        ("Bread", "Bakery", 4.0, "pieces", today - timedelta(days=6), today - timedelta(days=1), "Best-Before", "Kitchen shelf", "Whole wheat loaf — check freshness before using."),
        ("Spinach", "Vegetables", 250.0, "grams", today - timedelta(days=4), today, "Use-By", "Refrigerator", "Fresh baby spinach bunch — prioritize cooking today."),
        ("Paneer", "Dairy", 200.0, "grams", today - timedelta(days=3), today + timedelta(days=1), "Use-By", "Refrigerator", "Fresh malai paneer block."),
        ("Bananas", "Fruits", 4.0, "pieces", today - timedelta(days=4), today + timedelta(days=1), "Best-Before", "Kitchen shelf", "Ripe yellow bananas."),
        ("Milk", "Dairy", 1.0, "litres", today - timedelta(days=3), today + timedelta(days=2), "Use-By", "Refrigerator", "Organic toned milk bottle."),
        ("Tomatoes", "Vegetables", 6.0, "pieces", today - timedelta(days=4), today + timedelta(days=2), "Best-Before", "Refrigerator", "Vine-ripened red tomatoes."),
        ("Eggs", "Dairy", 6.0, "pieces", today - timedelta(days=7), today + timedelta(days=3), "Best-Before", "Refrigerator", "Free-range brown eggs."),
        ("Carrots", "Vegetables", 5.0, "pieces", today - timedelta(days=2), today + timedelta(days=7), "Best-Before", "Refrigerator", "Crunchy orange carrots."),
        ("Apples", "Fruits", 5.0, "pieces", today - timedelta(days=2), today + timedelta(days=10), "Best-Before", "Refrigerator", "Shimla red apples."),
        ("Yogurt", "Dairy", 400.0, "grams", today - timedelta(days=1), today + timedelta(days=5), "Use-By", "Refrigerator", "Fresh probiotic curd."),
        ("Potatoes", "Vegetables", 6.0, "pieces", today - timedelta(days=5), today + timedelta(days=18), "Best-Before", "Pantry", "Dry medium potatoes."),
        ("Onions", "Vegetables", 6.0, "pieces", today - timedelta(days=5), today + timedelta(days=21), "Best-Before", "Pantry", "Red onions stored in dry basket."),
        ("Garlic", "Vegetables", 10.0, "pieces", today - timedelta(days=6), today + timedelta(days=30), "Best-Before", "Pantry", "Fresh garlic cloves."),
        ("Rice", "Grains", 2.0, "kg", today - timedelta(days=15), today + timedelta(days=180), "Best-Before", "Pantry", "Aged basmati rice."),
        ("Oats", "Grains", 500.0, "grams", today - timedelta(days=10), today + timedelta(days=120), "Best-Before", "Pantry", "Rolled whole grain oats."),
        ("Chickpeas", "Grains", 500.0, "grams", today - timedelta(days=12), today + timedelta(days=150), "Best-Before", "Pantry", "Dried kabuli chana."),
    ]

    existing_rows = conn.execute(
        "SELECT id, LOWER(name) AS lname, is_demo_data FROM food_items WHERE user_id = ? AND status = 'active'",
        (user_id,),
    ).fetchall()
    existing_by_name = {r["lname"]: dict(r) for r in existing_rows}

    count = 0
    for (
        name,
        category,
        qty,
        unit,
        p_date,
        e_date,
        date_type,
        location,
        notes,
    ) in sample_items:
        target_image = resolve_food_asset_rel(name)
        existing = existing_by_name.get(name.lower())
        if existing:
            if existing.get("is_demo_data") == 1:
                conn.execute(
                    """
                    UPDATE food_items
                    SET purchase_date = ?, expiry_date = ?, image_path = ?, updated_at = datetime('now')
                    WHERE id = ? AND user_id = ?
                    """,
                    (p_date.isoformat(), e_date.isoformat(), target_image, existing["id"], user_id),
                )
            continue

        conn.execute(
            """
            INSERT INTO food_items (
                user_id, name, category, quantity, unit,
                purchase_date, expiry_date, date_type,
                storage_location, image_path, notes, status, is_demo_data
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
            """,
            (
                user_id,
                name,
                category,
                qty,
                unit,
                p_date.isoformat(),
                e_date.isoformat(),
                date_type,
                location,
                target_image,
                notes,
                demo_flag,
            ),
        )
        count += 1
    return count


def clear_user_inventory(user_id: int, db_path: Path | str | None = None) -> int:
    """Remove all active food items for user_id without disturbing consumption history."""
    with db_session(db_path) as conn:
        cur = conn.execute(
            "DELETE FROM food_items WHERE user_id = ? AND status = 'active'",
            (user_id,),
        )
        return int(cur.rowcount or 0)


def reset_sample_inventory(user_id: int, db_path: Path | str | None = None) -> int:
    """Replace active inventory with a fresh set of 16 sample groceries."""
    with db_session(db_path) as conn:
        conn.execute(
            "DELETE FROM food_items WHERE user_id = ? AND status = 'active'",
            (user_id,),
        )
        return seed_demo_pantry_for_user(conn, user_id, mark_demo=True)


def seed_demo_activity(conn: Any, user_id: int) -> None:
    """Seed sample consumption history, shopping list, and meal plan for a demo workspace."""
    today = date.today()
    history_rows = [
        ("Tomatoes", "Vegetables", 2.0, "pieces", 0.30, "consumed", today - timedelta(days=6), "Used in pasta"),
        ("Milk", "Dairy", 0.5, "litres", 0.50, "consumed", today - timedelta(days=5), "Morning oats"),
        ("Spinach", "Vegetables", 200.0, "grams", 0.20, "cooked_recipe", today - timedelta(days=4), "Cooked Palak Paneer"),
        ("Paneer", "Dairy", 200.0, "grams", 0.20, "cooked_recipe", today - timedelta(days=4), "Cooked Palak Paneer"),
        ("Bananas", "Fruits", 2.0, "pieces", 0.30, "consumed", today - timedelta(days=3), "Smoothie"),
        ("Yogurt", "Dairy", 150.0, "grams", 0.15, "discarded", today - timedelta(days=3), "Past use-by date"),
        ("Bread", "Bakery", 2.0, "pieces", 0.10, "consumed", today - timedelta(days=2), "Breakfast toast"),
        ("Eggs", "Dairy", 2.0, "pieces", 0.12, "consumed", today - timedelta(days=1), "Omelette"),
        ("Apples", "Fruits", 1.0, "pieces", 0.18, "consumed", today, "Evening snack"),
    ]
    for name, cat, qty, unit, kg, action, dt, notes in history_rows:
        conn.execute(
            """
            INSERT INTO consumption_history (
                user_id, food_name, category, quantity, unit,
                estimated_weight_kg, action, action_date, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, name, cat, qty, unit, kg, action, dt.isoformat(), notes),
        )

    shopping_rows = [
        ("Lentils", "Grains", 500.0, "grams", 85.0, 0, "manual"),
        ("Lemon", "Fruits", 4.0, "pieces", 25.0, 0, "recipe"),
        ("Green Peas", "Vegetables", 250.0, "grams", 45.0, 0, "recipe"),
    ]
    for item_name, cat, qty, unit, cost, purchased, source in shopping_rows:
        conn.execute(
            """
            INSERT INTO shopping_list (
                user_id, item_name, category, quantity, unit,
                estimated_cost, is_purchased, source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, item_name, cat, qty, unit, cost, purchased, source),
        )

    palak = conn.execute("SELECT id FROM recipes WHERE name = 'Homestyle Palak Paneer'").fetchone()
    poha = conn.execute("SELECT id FROM recipes WHERE name = 'Kanda Batata Poha'").fetchone()
    if palak:
        conn.execute(
            """
            INSERT INTO meal_plans (user_id, plan_date, meal_slot, recipe_id, notes, status)
            VALUES (?, ?, 'Dinner', ?, 'Prioritize spinach & paneer before expiry', 'planned')
            """,
            (user_id, today.isoformat(), palak["id"]),
        )
    if poha:
        conn.execute(
            """
            INSERT INTO meal_plans (user_id, plan_date, meal_slot, recipe_id, notes, status)
            VALUES (?, ?, 'Breakfast', ?, 'Quick morning meal', 'planned')
            """,
            (user_id, (today + timedelta(days=1)).isoformat(), poha["id"]),
        )


def create_guest_demo_workspace(db_path: Path | str | None = None) -> Dict[str, Any]:
    """
    Create an isolated guest preview workspace with a random unexposed password
    so visitors can explore FreshTrack AI without exposing any credentials.
    """
    init_db(db_path)
    token = secrets.token_hex(6)
    guest_email = f"guest.{token}@demo.local"
    random_pw = secrets.token_urlsafe(24)

    with db_session(db_path) as conn:
        seed_recipes(conn)
        cur = conn.execute(
            """
            INSERT INTO users (
                full_name, email, password_hash, role, is_demo,
                dietary_preference, household_size
            ) VALUES (?, ?, ?, 'demo', 1, 'Vegetarian', 3)
            """,
            ("Guest Kitchen", guest_email, _hash_password_pbkdf2(random_pw)),
        )
        guest_id = cur.lastrowid
        conn.execute(
            """
            INSERT INTO user_preferences (user_id, dietary_preference, alert_days_before)
            VALUES (?, 'Vegetarian', 3)
            """,
            (guest_id,),
        )
        seed_demo_pantry_for_user(conn, guest_id, mark_demo=True)
        seed_demo_activity(conn, guest_id)
        row = conn.execute("SELECT * FROM users WHERE id = ?", (guest_id,)).fetchone()
        return dict(row)


def get_or_create_default_kitchen(db_path: Path | str | None = None) -> Dict[str, Any]:
    """Return or create the default household kitchen workspace without a login wall."""
    init_db(db_path)
    default_email = "household@freshtrack.local"
    random_pw = secrets.token_urlsafe(24)

    with db_session(db_path) as conn:
        seed_recipes(conn)
        row = conn.execute("SELECT * FROM users WHERE email = ?", (default_email,)).fetchone()
        if not row:
            cur = conn.execute(
                """
                INSERT INTO users (
                    full_name, email, password_hash, role, is_demo,
                    dietary_preference, household_size
                ) VALUES ('My Kitchen', ?, ?, 'user', 0, 'Any', 2)
                """,
                (default_email, _hash_password_pbkdf2(random_pw)),
            )
            uid = cur.lastrowid
            conn.execute(
                "INSERT INTO user_preferences (user_id, dietary_preference) VALUES (?, 'Any')",
                (uid,),
            )
            seed_demo_pantry_for_user(conn, uid, mark_demo=True)
            seed_demo_activity(conn, uid)
            conn.execute("UPDATE users SET last_login = datetime('now') WHERE id = ?", (uid,))
            row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        elif row["last_login"] is None:
            uid = int(row["id"])
            item_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ?", (uid,)
            ).fetchone()["cnt"]
            history_count = conn.execute(
                "SELECT COUNT(*) AS cnt FROM consumption_history WHERE user_id = ?", (uid,)
            ).fetchone()["cnt"]
            if item_count == 0 and history_count == 0:
                seed_demo_pantry_for_user(conn, uid, mark_demo=True)
                seed_demo_activity(conn, uid)
            conn.execute("UPDATE users SET last_login = datetime('now') WHERE id = ?", (uid,))
            row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        return dict(row)


def ensure_seeded(db_path: Path | str | None = None) -> None:
    """Initialize schema and ensure the 65-recipe catalog is populated."""
    init_db(db_path)
    with db_session(db_path) as conn:
        seed_recipes(conn)
