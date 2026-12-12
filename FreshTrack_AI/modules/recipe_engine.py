"""
FreshTrack AI - Intelligent Recipe Recommendation Engine
Transparent weighted scoring (0-100):
  50% Ingredient Match (weighted by quantity sufficiency)
  30% Expiry Urgency (prioritizing safe ingredients expiring soon)
  20% Dietary Preference Match
Strictly excludes expired safety-related (Use-By) and expired items from
positive matching, and supports optional scikit-learn TF-IDF search enhancement.
"""

from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from database.db import db_session
from modules.auth import get_user_preferences
from modules.expiry_engine import consume_partial_quantity, get_user_inventory
from utils.helpers import convert_quantity, normalize_ingredient_name

try:
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity

    SKLEARN_AVAILABLE = True
except ImportError:
    SKLEARN_AVAILABLE = False


DIET_COMPATIBILITY = {
    "Any": {"Vegan", "Vegetarian", "Eggetarian", "Non-Vegetarian"},
    "Vegan": {"Vegan"},
    "Vegetarian": {"Vegan", "Vegetarian"},
    "Eggetarian": {"Vegan", "Vegetarian", "Eggetarian"},
    "Non-Vegetarian": {"Vegan", "Vegetarian", "Eggetarian", "Non-Vegetarian"},
}


def _urgency_points(days_remaining: int) -> float:
    """Map days remaining (for non-expired items only) to a 0..1 urgency score."""
    if days_remaining < 0:
        return 0.0
    if days_remaining == 0:
        return 1.0
    if days_remaining == 1:
        return 0.9
    if days_remaining <= 3:
        return 0.7
    if days_remaining <= 7:
        return 0.35
    return 0.1


def _diet_score(recipe_diet: str, user_diet: str) -> float:
    allowed = DIET_COMPATIBILITY.get(user_diet or "Any", DIET_COMPATIBILITY["Any"])
    if recipe_diet in allowed:
        if user_diet == recipe_diet or user_diet == "Any":
            return 1.0
        return 0.9
    return 0.0


def _match_quantity(inv_item: Dict[str, Any], req_qty: float, req_unit: str) -> Tuple[bool, float]:
    """Check whether inventory item covers required quantity (0..1 coverage ratio)."""
    inv_qty = float(inv_item["quantity"])
    inv_unit = inv_item["unit"]
    converted = convert_quantity(inv_qty, inv_unit, req_unit)
    if converted is not None:
        ratio = min(1.0, converted / max(req_qty, 1e-6))
        return converted + 1e-6 >= req_qty, ratio
    # If units are across incompatible families (e.g., grams vs pieces), allow partial match
    return inv_qty > 0, 0.75 if inv_qty > 0 else 0.0


def _load_all_recipes(conn) -> List[Dict[str, Any]]:
    recipe_rows = conn.execute("SELECT * FROM recipes ORDER BY id ASC").fetchall()
    ing_rows = conn.execute("SELECT * FROM recipe_ingredients ORDER BY id ASC").fetchall()
    ing_by_recipe: Dict[int, List[Dict[str, Any]]] = {}
    for ing in ing_rows:
        ing_by_recipe.setdefault(ing["recipe_id"], []).append(dict(ing))

    recipes: List[Dict[str, Any]] = []
    for r in recipe_rows:
        rd = dict(r)
        rd["ingredients"] = ing_by_recipe.get(rd["id"], [])
        recipes.append(rd)
    return recipes


def get_recommended_recipes(
    user_id: int,
    search_query: str = "",
    category: str = "All",
    dietary_filter: str = "User Preference",
    max_cooking_time: int = 120,
    only_cookable_now: bool = False,
    favorites_only: bool = False,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    """
    Score and rank all recipes for a user based on their live non-expired inventory.
    Never recommends expired food items.
    """
    prefs = get_user_preferences(user_id, db_path=db_path)
    user_diet = prefs.get("dietary_preference", "Any")
    effective_diet = user_diet if dietary_filter == "User Preference" else dietary_filter

    active_items = get_user_inventory(user_id, status="active", today=today, db_path=db_path)

    # Strictly filter out expired items (especially Use-By safety items).
    # Only items safe_for_recipe == True (days_remaining >= 0 and quantity > 0) are eligible.
    usable_by_name: Dict[str, List[Dict[str, Any]]] = {}
    for item in active_items:
        if (
            item["days_remaining"] < 0
            or item.get("expiry_status") == "Expired"
            or not item["safe_for_recipe"]
            or float(item["quantity"]) <= 0
        ):
            continue
        norm = normalize_ingredient_name(item["name"])
        usable_by_name.setdefault(norm, []).append(item)

    # Sort multiple batches of same ingredient by nearest expiry (FIFO)
    for batches in usable_by_name.values():
        batches.sort(key=lambda b: b["days_remaining"])

    with db_session(db_path) as conn:
        recipes = _load_all_recipes(conn)
        fav_rows = conn.execute(
            "SELECT recipe_id FROM favourite_recipes WHERE user_id = ?", (user_id,)
        ).fetchall()
        fav_ids = {int(row["recipe_id"]) for row in fav_rows}

    # Optional scikit-learn TF-IDF similarity for free-text queries
    tfidf_scores: Dict[int, float] = {}
    cleaned_query = (search_query or "").strip().lower()
    if cleaned_query and SKLEARN_AVAILABLE and recipes:
        corpus = [
            f"{r['name']} {r['category']} {r['dietary_category']} {r['description']} "
            + " ".join(i["ingredient_name"] for i in r["ingredients"])
            for r in recipes
        ]
        try:
            vec = TfidfVectorizer(stop_words="english")
            mat = vec.fit_transform(corpus + [cleaned_query])
            sims = cosine_similarity(mat[-1], mat[:-1]).flatten()
            for idx, r in enumerate(recipes):
                tfidf_scores[r["id"]] = float(sims[idx])
        except Exception:
            tfidf_scores = {}

    results: List[Dict[str, Any]] = []
    for recipe in recipes:
        if category != "All" and recipe["category"] != category:
            continue
        if int(recipe["cooking_time"]) > int(max_cooking_time):
            continue
        if effective_diet != "All":
            allowed = DIET_COMPATIBILITY.get(effective_diet, DIET_COMPATIBILITY["Any"])
            if recipe["dietary_category"] not in allowed:
                continue
        if favorites_only and recipe["id"] not in fav_ids:
            continue

        # Search matching
        if cleaned_query:
            haystack = (
                f"{recipe['name']} {recipe['category']} {recipe['description']} "
                + " ".join(i["ingredient_name"] for i in recipe["ingredients"])
            ).lower()
            sim_val = tfidf_scores.get(recipe["id"], 0.0)
            if cleaned_query not in haystack and sim_val < 0.08:
                continue

        ingredients = recipe["ingredients"]
        required_ings = [i for i in ingredients if not i["is_optional"]]
        eval_ings = required_ings if required_ings else ingredients

        available_list: List[Dict[str, Any]] = []
        missing_list: List[Dict[str, Any]] = []
        urgent_used: List[Dict[str, Any]] = []

        coverage_sum = 0.0
        urgency_sum = 0.0
        matched_required_count = 0

        for ing in ingredients:
            norm_name = normalize_ingredient_name(ing["ingredient_name"])
            batches = usable_by_name.get(norm_name, [])
            is_opt = bool(ing["is_optional"])

            if batches:
                best_batch = batches[0]
                enough, cov_ratio = _match_quantity(best_batch, float(ing["quantity"]), ing["unit"])
                days_left = best_batch["days_remaining"]
                urg = _urgency_points(days_left)

                ing_info = {
                    "ingredient_name": ing["ingredient_name"],
                    "required_qty": float(ing["quantity"]),
                    "required_unit": ing["unit"],
                    "available_qty": float(best_batch["quantity"]),
                    "available_unit": best_batch["unit"],
                    "days_remaining": days_left,
                    "expiry_status": best_batch["expiry_status"],
                    "countdown_text": best_batch.get("countdown_text", f"{days_left} days left"),
                    "quantity_sufficient": enough,
                    "is_optional": is_opt,
                    "food_item_id": best_batch["id"],
                }
                available_list.append(ing_info)
                if (
                    0 <= days_left <= 3
                    and best_batch.get("safe_for_recipe", True)
                    and best_batch.get("expiry_status") != "Expired"
                ):
                    urgent_used.append(ing_info)

                if not is_opt:
                    matched_required_count += 1
                    coverage_sum += cov_ratio
                    urgency_sum += urg
            else:
                missing_list.append(
                    {
                        "ingredient_name": ing["ingredient_name"],
                        "required_qty": float(ing["quantity"]),
                        "required_unit": ing["unit"],
                        "is_optional": is_opt,
                    }
                )

        req_total = max(len(eval_ings), 1)
        ingredient_match_ratio = coverage_sum / req_total
        match_percentage = round((matched_required_count / req_total) * 100.0, 1)

        # Missing required count
        missing_required = [m for m in missing_list if not m["is_optional"]]
        if only_cookable_now and missing_required:
            continue

        # Expiry urgency averaged across matched required ingredients (with boost if >=1 urgent item)
        avg_urgency = (urgency_sum / max(matched_required_count, 1)) if matched_required_count > 0 else 0.0
        max_urg = max((_urgency_points(u["days_remaining"]) for u in urgent_used), default=0.0)
        expiry_urgency_component = min(1.0, 0.55 * avg_urgency + 0.45 * max_urg) if matched_required_count > 0 else 0.0

        diet_match_component = _diet_score(recipe["dietary_category"], user_diet)

        # Transparent Weighted Formula:
        # 50% Ingredient Match + 30% Expiry Urgency + 20% Dietary Preference Match
        rec_score = round(
            (50.0 * ingredient_match_ratio)
            + (30.0 * expiry_urgency_component)
            + (20.0 * diet_match_component),
            1,
        )

        # Minor query relevance tie-breaker when searching
        query_boost = round(tfidf_scores.get(recipe["id"], 0.0) * 5.0, 2) if cleaned_query else 0.0

        enriched = dict(recipe)
        enriched.update(
            {
                "recommendation_score": rec_score,
                "ingredient_match_pct": match_percentage,
                "expiry_urgency_score": round(expiry_urgency_component * 100.0, 1),
                "diet_match_score": round(diet_match_component * 100.0, 1),
                "available_ingredients": available_list,
                "missing_ingredients": missing_list,
                "missing_required_count": len(missing_required),
                "urgent_ingredients": urgent_used,
                "is_favorite": recipe["id"] in fav_ids,
                "_sort_key": rec_score + query_boost,
            }
        )
        results.append(enriched)

    results.sort(
        key=lambda r: (
            -r["_sort_key"],
            r["missing_required_count"],
            -len(r["urgent_ingredients"]),
            r["cooking_time"],
        )
    )
    return results


def toggle_favorite_recipe(
    user_id: int,
    recipe_id: int,
    db_path: Path | str | None = None,
) -> Tuple[bool, str]:
    """Toggle a recipe in the user's favourites table. Returns (is_now_favorite, message)."""
    with db_session(db_path) as conn:
        existing = conn.execute(
            "SELECT id FROM favourite_recipes WHERE user_id = ? AND recipe_id = ?",
            (user_id, recipe_id),
        ).fetchone()
        if existing:
            conn.execute(
                "DELETE FROM favourite_recipes WHERE id = ?",
                (existing["id"],),
            )
            return False, "Removed from favourites."
        conn.execute(
            "INSERT INTO favourite_recipes (user_id, recipe_id) VALUES (?, ?)",
            (user_id, recipe_id),
        )
        return True, "Saved to favourites."


def mark_recipe_as_cooked(
    user_id: int,
    recipe_id: int,
    servings_multiplier: float = 1.0,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> Tuple[bool, str, List[str]]:
    """
    Deduct matching non-expired ingredients from user's inventory (FIFO by nearest expiry)
    and record consumption_history entries linked to this recipe.
    """
    with db_session(db_path) as conn:
        recipe = conn.execute("SELECT * FROM recipes WHERE id = ?", (recipe_id,)).fetchone()
        if not recipe:
            return False, "Recipe not found.", []
        ing_rows = conn.execute(
            "SELECT * FROM recipe_ingredients WHERE recipe_id = ?", (recipe_id,)
        ).fetchall()

    active_items = get_user_inventory(user_id, status="active", today=today, db_path=db_path)
    usable_by_name: Dict[str, List[Dict[str, Any]]] = {}
    for item in active_items:
        if item["days_remaining"] < 0 or not item["safe_for_recipe"] or float(item["quantity"]) <= 0:
            continue
        norm = normalize_ingredient_name(item["name"])
        usable_by_name.setdefault(norm, []).append(item)
    for batches in usable_by_name.values():
        batches.sort(key=lambda b: b["days_remaining"])

    deducted_notes: List[str] = []
    for ing in ing_rows:
        norm = normalize_ingredient_name(ing["ingredient_name"])
        batches = usable_by_name.get(norm, [])
        if not batches:
            continue

        req_qty = float(ing["quantity"]) * max(0.25, float(servings_multiplier))
        req_unit = ing["unit"]

        for batch in batches:
            if req_qty <= 1e-6:
                break
            inv_qty = float(batch["quantity"])
            inv_unit = batch["unit"]

            needed_in_inv_unit = convert_quantity(req_qty, req_unit, inv_unit)
            if needed_in_inv_unit is None:
                # Incompatible unit family fallback: deduct 1 unit or min(inv_qty, req_qty)
                needed_in_inv_unit = min(inv_qty, 1.0 if inv_unit in ("pieces", "packets", "bottles") else req_qty)

            to_deduct = min(inv_qty, needed_in_inv_unit)
            if to_deduct > 0:
                ok, _ = consume_partial_quantity(
                    user_id=user_id,
                    item_id=batch["id"],
                    amount_used=to_deduct,
                    action="cooked_recipe",
                    notes=f"Cooked {recipe['name']}",
                    recipe_id=recipe_id,
                    db_path=db_path,
                )
                if ok:
                    deducted_notes.append(f"{batch['name']}: -{to_deduct:g} {inv_unit}")
                    used_in_req = convert_quantity(to_deduct, inv_unit, req_unit)
                    req_qty -= used_in_req if used_in_req is not None else req_qty

    if not deducted_notes:
        return (
            True,
            f"Marked '{recipe['name']}' as cooked (no matching non-expired pantry items needed deduction).",
            [],
        )
    return (
        True,
        f"Cooked '{recipe['name']}'! Deducted {len(deducted_notes)} ingredient(s) from inventory.",
        deducted_notes,
    )


def build_recipe_detail_context(rec: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize recipe detail fields with safe defaults so missing optional fields never fail."""
    available = [i for i in (rec.get("available_ingredients") or []) if isinstance(i, dict)]
    missing = [i for i in (rec.get("missing_ingredients") or []) if isinstance(i, dict)]
    ingredients = [i for i in (rec.get("ingredients") or []) if isinstance(i, dict)]
    urgent = [
        u
        for u in (rec.get("urgent_ingredients") or [])
        if isinstance(u, dict) and int(u.get("days_remaining", -1)) >= 0
    ]
    servings = rec.get("servings")
    return {
        "id": int(rec.get("id", 0)),
        "name": str(rec.get("name") or "Untitled Recipe"),
        "category": str(rec.get("category") or "Home Kitchen"),
        "dietary_category": str(rec.get("dietary_category") or "Any"),
        "cooking_time": int(rec.get("cooking_time") or 0),
        "difficulty": str(rec.get("difficulty") or "Easy"),
        "servings": int(servings) if servings and int(servings) > 0 else 1,
        "calories_est": int(rec.get("calories_est") or 0),
        "description": str(rec.get("description") or "Fresh pantry-matched recipe."),
        "instructions": str(rec.get("instructions") or "").strip()
        or "Prepare available ingredients and cook until done.",
        "image_path": str(rec.get("image_path") or ""),
        "recommendation_score": float(rec.get("recommendation_score") or 0.0),
        "ingredient_match_pct": float(rec.get("ingredient_match_pct") or 0.0),
        "expiry_urgency_score": float(rec.get("expiry_urgency_score") or 0.0),
        "diet_match_score": float(rec.get("diet_match_score") or 0.0),
        "is_favorite": bool(rec.get("is_favorite", False)),
        "ingredients": ingredients,
        "available_ingredients": available,
        "missing_ingredients": missing,
        "urgent_ingredients": urgent,
    }
