"""
FreshTrack AI - Comprehensive End-to-End Test Suite
Verifies all 15 functional, security, safety, and persistence requirements from Section 18.
"""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from database.db import _translate_sql_for_postgres  # noqa: E402
from database.seed_data import create_guest_demo_workspace, ensure_seeded  # noqa: E402
from modules.advanced_features import (  # noqa: E402
    answer_cooking_assistant_query,
    extract_dates_from_text,
    lookup_barcode,
)
from modules.analytics_engine import (  # noqa: E402
    get_category_consumption_series,
    get_dashboard_kpis,
    get_expiry_status_breakdown,
    get_inventory_category_distribution,
    get_monthly_waste_trend,
    get_weekly_consumption_series,
)
from modules.auth import authenticate_user, register_user  # noqa: E402
from modules.expiry_engine import (  # noqa: E402
    add_food_item,
    calculate_days_remaining,
    classify_expiry_status,
    consume_partial_quantity,
    delete_food_item,
    get_user_inventory,
    update_food_item,
)
from modules.meal_engine import (  # noqa: E402
    add_or_update_meal_plan,
    delete_meal_plan,
    generate_smart_weekly_plan,
    get_meal_plans_for_range,
    get_week_dates,
)
from modules.notification_engine import (  # noqa: E402
    get_notifications,
    mark_all_notifications_read,
    sync_notifications_for_user,
)
from modules.recipe_engine import (  # noqa: E402
    get_recommended_recipes,
    mark_recipe_as_cooked,
    toggle_favorite_recipe,
)
from modules.shopping_engine import (  # noqa: E402
    add_missing_ingredients_to_list,
    add_shopping_item,
    check_inventory_sufficiency,
    delete_shopping_item,
    get_shopping_list,
    toggle_shopping_purchased,
)


class FreshTrackSuite(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_freshtrack.db"
        os.environ["FRESHTRACK_DB_PATH"] = str(self.db_path)
        ensure_seeded(self.db_path)

    def tearDown(self) -> None:
        os.environ.pop("FRESHTRACK_DB_PATH", None)
        self.tmp_dir.cleanup()

    def test_01_auth_and_demo_isolation(self) -> None:
        guest = create_guest_demo_workspace(db_path=self.db_path)
        self.assertEqual(guest["is_demo"], 1)
        demo_items = get_user_inventory(guest["id"], db_path=self.db_path)
        self.assertGreaterEqual(len(demo_items), 12)

        # Postgres SQL translator check
        pg_sql = _translate_sql_for_postgres(
            "INSERT OR IGNORE INTO notifications (user_id, created_at) VALUES (?, datetime('now'))"
        )
        self.assertIn("%s", pg_sql)
        self.assertIn("ON CONFLICT DO NOTHING", pg_sql)
        self.assertIn("CURRENT_TIMESTAMP", pg_sql)

        # Register brand-new user -> must start with ZERO demo items
        ok, _, user_a = register_user("Priya Nair", "priya@example.com", "SecurePass1", "Vegetarian", 2, db_path=self.db_path)
        self.assertTrue(ok)
        self.assertIsNotNone(user_a)
        self.assertEqual(len(get_user_inventory(user_a["id"], db_path=self.db_path)), 0)

        # Duplicate email blocked & bad login rejected
        ok_dup, _, _ = register_user("Priya 2", "priya@example.com", "SecurePass1", db_path=self.db_path)
        self.assertFalse(ok_dup)
        ok_bad, _, _ = authenticate_user("priya@example.com", "WrongPass9", db_path=self.db_path)
        self.assertFalse(ok_bad)

    def test_02_inventory_crud_validation_and_isolation(self) -> None:
        _, _, u1 = register_user("User One", "u1@example.com", "Pass12345", db_path=self.db_path)
        _, _, u2 = register_user("User Two", "u2@example.com", "Pass12345", db_path=self.db_path)
        today = date.today()

        # Invalid date: expiry < purchase without override
        ok_bad, msg_bad, _ = add_food_item(
            u1["id"], "Milk", "Dairy", 1.0, "litres", today, today - timedelta(days=2), "Refrigerator", db_path=self.db_path
        )
        self.assertFalse(ok_bad)
        self.assertIn("earlier than purchase date", msg_bad)

        # Add valid item
        ok_add, _, item_id = add_food_item(
            u1["id"], "Spinach", "Vegetables", 300.0, "grams", today - timedelta(days=1), today + timedelta(days=1), "Refrigerator", "Use-By", db_path=self.db_path
        )
        self.assertTrue(ok_add)
        self.assertIsNotNone(item_id)

        # User 2 cannot edit or delete User 1's item
        ok_u2_edit, _ = update_food_item(
            u2["id"], item_id, "Spinach", "Vegetables", 100.0, "grams", today, today + timedelta(days=2), "Refrigerator", db_path=self.db_path
        )
        self.assertFalse(ok_u2_edit)
        ok_u2_del, _ = delete_food_item(u2["id"], item_id, db_path=self.db_path)
        self.assertFalse(ok_u2_del)

        # User 1 edits, partially consumes, and deletes
        ok_edit, _ = update_food_item(
            u1["id"], item_id, "Baby Spinach", "Vegetables", 250.0, "grams", today - timedelta(days=1), today + timedelta(days=1), "Refrigerator", "Use-By", db_path=self.db_path
        )
        self.assertTrue(ok_edit)
        ok_part, _ = consume_partial_quantity(u1["id"], item_id, 100.0, action="consumed", db_path=self.db_path)
        self.assertTrue(ok_part)
        items_after = get_user_inventory(u1["id"], db_path=self.db_path)
        self.assertAlmostEqual(items_after[0]["quantity"], 150.0)

        ok_del, _ = delete_food_item(u1["id"], item_id, db_path=self.db_path)
        self.assertTrue(ok_del)
        self.assertEqual(len(get_user_inventory(u1["id"], db_path=self.db_path)), 0)

    def test_03_expiry_calculations_and_notifications(self) -> None:
        today = date(2026, 12, 11)
        self.assertEqual(classify_expiry_status(calculate_days_remaining(today - timedelta(days=1), today)), "Expired")
        self.assertEqual(classify_expiry_status(calculate_days_remaining(today, today)), "Expires Today")
        self.assertEqual(classify_expiry_status(calculate_days_remaining(today + timedelta(days=1), today)), "Urgent")
        self.assertEqual(classify_expiry_status(calculate_days_remaining(today + timedelta(days=3), today)), "Warning")
        self.assertEqual(classify_expiry_status(calculate_days_remaining(today + timedelta(days=5), today)), "Safe")

        _, _, user = register_user("Alert User", "alert@example.com", "Pass12345", db_path=self.db_path)
        add_food_item(user["id"], "Milk", "Dairy", 1.0, "litres", today - timedelta(days=2), today, "Refrigerator", "Use-By", db_path=self.db_path)
        add_food_item(user["id"], "Paneer", "Dairy", 200.0, "grams", today - timedelta(days=2), today + timedelta(days=1), "Refrigerator", "Use-By", db_path=self.db_path)

        created1 = sync_notifications_for_user(user["id"], today=today, db_path=self.db_path)
        created2 = sync_notifications_for_user(user["id"], today=today, db_path=self.db_path)
        self.assertGreaterEqual(created1, 2)
        self.assertEqual(created2, 0)  # Strictly deduplicated

        notifs = get_notifications(user["id"], db_path=self.db_path)
        self.assertEqual(len(notifs), created1)
        mark_all_notifications_read(user["id"], db_path=self.db_path)
        self.assertEqual(len(get_notifications(user["id"], unread_only=True, db_path=self.db_path)), 0)

    def test_04_recipe_engine_safety_scoring_and_cooking_deduction(self) -> None:
        today = date.today()
        _, _, user = register_user("Chef User", "chef@example.com", "Pass12345", "Vegetarian", db_path=self.db_path)

        # Add expired Use-By paneer (must NEVER be matched/recommended) and fresh spinach/tomatoes/onions
        add_food_item(
            user["id"], "Paneer", "Dairy", 200.0, "grams", today - timedelta(days=6), today - timedelta(days=1),
            "Refrigerator", "Use-By", allow_pre_expired_override=False, db_path=self.db_path
        )
        add_food_item(user["id"], "Spinach", "Vegetables", 250.0, "grams", today - timedelta(days=2), today, "Refrigerator", "Use-By", db_path=self.db_path)
        add_food_item(user["id"], "Tomatoes", "Vegetables", 4.0, "pieces", today - timedelta(days=2), today + timedelta(days=2), "Refrigerator", "Best-Before", db_path=self.db_path)
        add_food_item(user["id"], "Onions", "Vegetables", 3.0, "pieces", today - timedelta(days=2), today + timedelta(days=10), "Pantry", "Best-Before", db_path=self.db_path)
        add_food_item(user["id"], "Lentils", "Grains", 500.0, "grams", today - timedelta(days=2), today + timedelta(days=60), "Pantry", "Best-Before", db_path=self.db_path)

        recs = get_recommended_recipes(user["id"], today=today, db_path=self.db_path)
        self.assertGreaterEqual(len(recs), 20)

        # Verify expired Paneer is NOT counted as available in Homestyle Palak Paneer
        palak = next(r for r in recs if r["name"] == "Homestyle Palak Paneer")
        avail_names = {a["ingredient_name"] for a in palak["available_ingredients"]}
        self.assertIn("Spinach", avail_names)
        self.assertNotIn("Paneer", avail_names)

        # Spinach Dal Fry uses Spinach + Lentils + Tomatoes -> high score & urgent Spinach prioritized
        dal = next(r for r in recs if r["name"] == "Spinach Dal Fry")
        self.assertGreater(dal["recommendation_score"], 70.0)
        self.assertTrue(any(u["ingredient_name"] == "Spinach" for u in dal["urgent_ingredients"]))

        # Favourites toggle
        fav_now, _ = toggle_favorite_recipe(user["id"], dal["id"], db_path=self.db_path)
        self.assertTrue(fav_now)

        # Cook Spinach Dal Fry -> deducts Spinach (250 - 150 = 100g) & Lentils (500 - 180 = 320g) & Tomatoes (4 - 1 = 3)
        ok_cook, _, deducted = mark_recipe_as_cooked(user["id"], dal["id"], today=today, db_path=self.db_path)
        self.assertTrue(ok_cook)
        self.assertGreaterEqual(len(deducted), 3)

        inv_after = {i["name"]: i["quantity"] for i in get_user_inventory(user["id"], db_path=self.db_path)}
        self.assertAlmostEqual(inv_after["Spinach"], 100.0)
        self.assertAlmostEqual(inv_after["Lentils"], 320.0)
        self.assertAlmostEqual(inv_after["Tomatoes"], 3.0)

    def test_05_shopping_list_meal_planner_and_analytics_persistence(self) -> None:
        today = date.today()
        _, _, user = register_user("Planner User", "plan@example.com", "Pass12345", "Vegan", db_path=self.db_path)
        add_food_item(user["id"], "Tomatoes", "Vegetables", 5.0, "pieces", today, today + timedelta(days=4), "Refrigerator", db_path=self.db_path)
        add_food_item(user["id"], "Potatoes", "Vegetables", 4.0, "pieces", today, today + timedelta(days=10), "Pantry", db_path=self.db_path)
        add_food_item(user["id"], "Onions", "Vegetables", 3.0, "pieces", today, today + timedelta(days=10), "Pantry", db_path=self.db_path)

        # Duplicate warning on shopping list
        dup = check_inventory_sufficiency(user["id"], "Tomatoes", 2.0, "pieces", db_path=self.db_path)
        self.assertTrue(dup["has_existing"])
        self.assertTrue(dup["is_sufficient"])

        # Add missing recipe ingredients & shopping item lifecycle
        recs = get_recommended_recipes(user["id"], today=today, db_path=self.db_path)
        poha = next(r for r in recs if r["name"] == "Kanda Batata Poha")
        added, _ = add_missing_ingredients_to_list(user["id"], poha["missing_ingredients"], db_path=self.db_path)
        self.assertGreater(added, 0)

        ok_s, _, sid = add_shopping_item(user["id"], "Rice", "Grains", 1.0, "kg", 120.0, db_path=self.db_path)
        self.assertTrue(ok_s)
        toggle_shopping_purchased(user["id"], sid, True, db_path=self.db_path)
        slist = get_shopping_list(user["id"], db_path=self.db_path)
        self.assertTrue(any(i["id"] == sid and i["is_purchased"] == 1 for i in slist))
        delete_shopping_item(user["id"], sid, db_path=self.db_path)

        # Meal planner smart generator (Mon-Sun = 28 slots, avoiding repeats where possible)
        week = get_week_dates(today)
        ok_gen, _, gen_count = generate_smart_weekly_plan(user["id"], week[0], db_path=self.db_path)
        self.assertTrue(ok_gen)
        self.assertEqual(gen_count, 28)
        plans = get_meal_plans_for_range(user["id"], week[0], week[-1], db_path=self.db_path)
        self.assertEqual(len(plans), 28)

        # Edit and delete a meal plan slot
        ok_mp, _, pid = add_or_update_meal_plan(user["id"], week[0], "Breakfast", custom_meal_name="Fruit Bowl", db_path=self.db_path)
        self.assertTrue(ok_mp)
        delete_meal_plan(user["id"], pid, db_path=self.db_path)

        # Analytics & persistence check across fresh read
        kpis = get_dashboard_kpis(user["id"], today=today, db_path=self.db_path)
        self.assertEqual(kpis["total_food_items"], 3)
        self.assertGreater(len(get_inventory_category_distribution(user["id"], db_path=self.db_path)), 0)
        self.assertGreater(len(get_expiry_status_breakdown(user["id"], today=today, db_path=self.db_path)), 0)
        self.assertEqual(len(get_weekly_consumption_series(user["id"], today=today, db_path=self.db_path)), 7)
        self.assertIsInstance(get_category_consumption_series(user["id"], db_path=self.db_path), list)
        self.assertIsInstance(get_monthly_waste_trend(user["id"], db_path=self.db_path), list)

    def test_06_advanced_features(self) -> None:
        dates = extract_dates_from_text("BEST BEFORE 24 DEC 2026 | EXP: 2026-12-30")
        self.assertEqual(dates, [date(2026, 12, 30), date(2026, 12, 24)])

        bc = lookup_barcode("8901058851234")
        self.assertTrue(bc["found"])
        self.assertEqual(bc["product"]["name"], "Milk")

        guest = create_guest_demo_workspace(db_path=self.db_path)
        ans = answer_cooking_assistant_query(guest["id"], "Which food items should I consume first?", db_path=self.db_path)
        self.assertIn("Priority items to consume first", ans["answer"])

    def test_07_unique_name_matched_images(self) -> None:
        import json
        from utils.helpers import resolve_smart_image_uri

        recipes = json.loads((PROJECT_ROOT / "data" / "recipes.json").read_text(encoding="utf-8"))
        self.assertEqual(len(recipes), 65)
        img_paths = [r["image_path"] for r in recipes]
        self.assertEqual(len(set(img_paths)), 65)

        for r in recipes:
            full_path = PROJECT_ROOT / r["image_path"]
            self.assertTrue(full_path.exists(), f"Missing recipe image asset: {full_path}")

        guest = create_guest_demo_workspace(db_path=self.db_path)
        inv = get_user_inventory(guest["id"], db_path=self.db_path)
        food_imgs = [item["image_path"] for item in inv]
        self.assertEqual(len(set(food_imgs)), len(inv))
        for p in food_imgs:
            self.assertTrue((PROJECT_ROOT / p).exists(), f"Missing food image asset: {p}")

        # Exact photo-mapped dishes resolve to distinct raster Paths even if given a broken path
        path_a, _ = resolve_smart_image_uri("missing/a.jpg", "Egg & Spinach Omelette Wrap", "Breakfast", kind="recipe")
        path_b, _ = resolve_smart_image_uri("missing/b.jpg", "Garlic Butter Spinach Toast", "Snacks", kind="recipe")
        path_c, _ = resolve_smart_image_uri("missing/c.jpg", "South Indian Curd Rice", "Indian Lunch", kind="recipe")
        self.assertEqual(len({path_a, path_b, path_c}), 3)
        self.assertTrue(all(p is not None and p.exists() for p in (path_a, path_b, path_c)))

        # Unknown/missing custom recipes resolve to distinct dish SVG data URIs
        _, uri_a = resolve_smart_image_uri("missing/x.jpg", "Quinoa Kale Bowl", "Vegan Recipes", kind="recipe")
        _, uri_b = resolve_smart_image_uri("missing/y.jpg", "Mango Chia Pudding", "Desserts", kind="recipe")
        _, uri_c = resolve_smart_image_uri("missing/z.jpg", "Spicy Lentil Soup", "Healthy Meals", kind="recipe")
        self.assertEqual(len({uri_a, uri_b, uri_c}), 3)

        _, food_uri_a = resolve_smart_image_uri("", "Dragon Fruit", "Fruits", kind="food")
        _, food_uri_b = resolve_smart_image_uri("", "Cheddar Cheese", "Dairy", kind="food")
        self.assertNotEqual(food_uri_a, food_uri_b)

        # Verify every SVG asset on disk and custom ampersand SVGs parse as valid XML
        import xml.etree.ElementTree as ET
        from utils.food_art import generate_food_svg, generate_recipe_svg

        for svg_path in list((PROJECT_ROOT / "assets" / "images" / "recipes").glob("*.svg")) + list(
            (PROJECT_ROOT / "assets" / "images" / "foods").glob("*.svg")
        ):
            ET.fromstring(svg_path.read_text(encoding="utf-8"))

        ET.fromstring(generate_recipe_svg("Mac & Cheese <Special>", "Dinner", "Vegetarian", ["Cheese", "Pasta"]))
        ET.fromstring(generate_food_svg("Fresh Mango & Berry Mix", "Fruits"))

    def test_08_default_kitchen_sample_idempotency_and_clear(self) -> None:
        from database.db import db_session
        from database.seed_data import (
            clear_user_inventory,
            get_or_create_default_kitchen,
            reset_sample_inventory,
            seed_demo_pantry_for_user,
        )

        # First call creates default kitchen and populates 16 realistic starter groceries
        kitchen = get_or_create_default_kitchen(db_path=self.db_path)
        uid = kitchen["id"]
        inv1 = get_user_inventory(uid, db_path=self.db_path)
        self.assertEqual(len(inv1), 16)

        kpis1 = get_dashboard_kpis(uid, db_path=self.db_path)
        self.assertEqual(kpis1["total_food_items"], 16)
        self.assertEqual(kpis1["expired_items"], 1)
        self.assertEqual(kpis1["expiring_today"], 1)
        self.assertEqual(kpis1["expiring_within_3_days"], 6)

        # Calling seed_demo_pantry_for_user a second time must be idempotent (0 duplicates)
        with db_session(self.db_path) as conn:
            added_again = seed_demo_pantry_for_user(conn, uid, mark_demo=True)
        self.assertEqual(added_again, 0)
        self.assertEqual(len(get_user_inventory(uid, db_path=self.db_path)), 16)

        # Clearing inventory removes active items and persists cleanly across reloads
        removed = clear_user_inventory(uid, db_path=self.db_path)
        self.assertEqual(removed, 16)
        self.assertEqual(len(get_user_inventory(uid, db_path=self.db_path)), 0)

        kitchen_reloaded = get_or_create_default_kitchen(db_path=self.db_path)
        self.assertEqual(kitchen_reloaded["id"], uid)
        self.assertEqual(len(get_user_inventory(uid, db_path=self.db_path)), 0)

        # Resetting sample restores 16 items cleanly
        reset_count = reset_sample_inventory(uid, db_path=self.db_path)
        self.assertEqual(reset_count, 16)
        self.assertEqual(len(get_user_inventory(uid, db_path=self.db_path)), 16)

        # Expired Bread (Best-Before, -1 day) must NEVER appear in available/urgent recipe matches
        recs = get_recommended_recipes(uid, db_path=self.db_path)
        toast = next(r for r in recs if r["name"] == "Garlic Butter Spinach Toast")
        self.assertNotIn("Bread", {a["ingredient_name"] for a in toast["available_ingredients"]})
        self.assertIn("Bread", {m["ingredient_name"] for m in toast["missing_ingredients"]})
        self.assertNotIn("Bread", {u["ingredient_name"] for u in toast["urgent_ingredients"]})
        self.assertTrue(all(u["days_remaining"] >= 0 and "countdown_text" in u for u in toast["urgent_ingredients"]))

    def test_09_recipe_detail_context_handles_optional_fields(self) -> None:
        from modules.recipe_engine import build_recipe_detail_context

        # Minimal sparse dict missing optional fields & with None ingredient lists
        sparse = {
            "id": 42,
            "name": "Quick Pantry Bowl",
            "available_ingredients": None,
            "missing_ingredients": None,
            "urgent_ingredients": [{"ingredient_name": "Bread", "days_remaining": -1}],
            "ingredients": None,
            "instructions": "",
            "servings": None,
        }
        detail = build_recipe_detail_context(sparse)
        self.assertEqual(detail["id"], 42)
        self.assertEqual(detail["name"], "Quick Pantry Bowl")
        self.assertEqual(detail["difficulty"], "Easy")
        self.assertEqual(detail["servings"], 1)
        self.assertEqual(detail["available_ingredients"], [])
        self.assertEqual(detail["missing_ingredients"], [])
        self.assertEqual(detail["urgent_ingredients"], [])
        self.assertTrue(len(detail["instructions"]) > 0)


if __name__ == "__main__":
    unittest.main()
