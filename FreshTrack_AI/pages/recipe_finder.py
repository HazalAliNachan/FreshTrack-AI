"""
FreshTrack AI - Intelligent Recipe Finder & Local AI Cooking Assistant
Scores recipes transparently (50% Ingredient Match + 30% Expiry Urgency + 20% Diet Match),
supports meal-type & dietary filters, smooth recipe detail modal, favourites, shopping list
additions, and inventory deduction via Cook This Recipe.
"""

from __future__ import annotations

from typing import Any, Dict

import streamlit as st

from modules.advanced_features import answer_cooking_assistant_query
from modules.recipe_engine import (
    build_recipe_detail_context,
    get_recommended_recipes,
    mark_recipe_as_cooked,
    toggle_favorite_recipe,
)
from modules.shopping_engine import add_missing_ingredients_to_list
from utils.helpers import format_quantity, render_smart_image
from utils.ui_theme import render_page_header

RECIPE_CATEGORIES = [
    "All",
    "Indian Breakfast",
    "Indian Lunch",
    "Indian Dinner",
    "Snacks",
    "Vegetarian Meals",
    "Non-Vegetarian Meals",
    "Vegan Recipes",
    "Desserts",
    "Healthy Meals",
]

MEAL_TYPES = ["All", "Breakfast", "Lunch", "Dinner", "Snacks"]


def _matches_meal_type(rec: Dict[str, Any], meal_type: str) -> bool:
    if meal_type == "All":
        return True
    cat = rec["category"].lower()
    if meal_type == "Breakfast":
        return "breakfast" in cat
    if meal_type == "Lunch":
        return any(k in cat for k in ("lunch", "meals", "vegan", "healthy"))
    if meal_type == "Dinner":
        return any(k in cat for k in ("dinner", "meals", "vegan"))
    if meal_type == "Snacks":
        return any(k in cat for k in ("snack", "dessert", "healthy")) or int(rec["cooking_time"]) <= 15
    return True


@st.dialog("Recipe Details", width="large")
def _open_recipe_modal(user_id: int, rec: Dict[str, Any]) -> None:
    detail = build_recipe_detail_context(rec)
    rid = detail["id"]

    render_smart_image(
        st,
        detail["image_path"],
        detail["name"],
        detail["category"],
        [i.get("ingredient_name", "") for i in detail["ingredients"]],
        kind="recipe",
    )

    st.markdown(f"### {detail['name']}")
    st.caption(
        f"{detail['category']} · {detail['dietary_category']} · {detail['cooking_time']} min · "
        f"{detail['difficulty']} · Serves {detail['servings']} · ~{detail['calories_est']} kcal"
    )
    st.write(detail["description"])

    if detail["urgent_ingredients"]:
        urg = ", ".join(
            f"{u.get('ingredient_name', '')} ({u.get('countdown_text', 'soon')})"
            for u in detail["urgent_ingredients"]
        )
        st.warning(f"Prioritizes expiring stock: {urg}")

    ic1, ic2 = st.columns(2)
    with ic1:
        st.markdown(f"**Available in Pantry ({len(detail['available_ingredients'])})**")
        if detail["available_ingredients"]:
            for avail in detail["available_ingredients"]:
                qty = format_quantity(
                    float(avail.get("available_qty") or 0),
                    str(avail.get("available_unit") or ""),
                )
                countdown = avail.get("countdown_text", "Fresh")
                st.markdown(f"- **{avail.get('ingredient_name', '')}** — {qty} ({countdown})")
        else:
            st.caption("No matching ingredients found in pantry yet.")
    with ic2:
        st.markdown(f"**Missing Ingredients ({len(detail['missing_ingredients'])})**")
        if detail["missing_ingredients"]:
            for miss in detail["missing_ingredients"]:
                opt = " (optional)" if miss.get("is_optional") else ""
                qty = format_quantity(
                    float(miss.get("required_qty") or 0),
                    str(miss.get("required_unit") or ""),
                )
                st.markdown(f"- {miss.get('ingredient_name', '')}: {qty}{opt}")
        else:
            st.caption("All required ingredients ready!")

    st.markdown("**Preparation Steps**")
    st.markdown(detail["instructions"].replace("\n", "\n\n"))

    st.caption(
        f"Score {detail['recommendation_score']:.0f}/100 · "
        f"Match {detail['ingredient_match_pct']:.0f}% (50%) · "
        f"Urgency {detail['expiry_urgency_score']:.0f}% (30%) · "
        f"Diet Fit {detail['diet_match_score']:.0f}% (20%)"
    )

    b1, b2, b3, b4 = st.columns([1.2, 1.3, 0.9, 1.3])
    with b1:
        fav_label = "Saved Favourite" if detail["is_favorite"] else "Save Favourite"
        if st.button(fav_label, key=f"dlg_fav_{rid}", use_container_width=True):
            _, msg = toggle_favorite_recipe(user_id, rid)
            st.toast(msg)
            st.session_state["reopen_recipe_id"] = rid
            st.rerun()
    with b2:
        if detail["missing_ingredients"]:
            if st.button("Add Missing to List", key=f"dlg_shop_{rid}", use_container_width=True):
                added, warnings = add_missing_ingredients_to_list(user_id, detail["missing_ingredients"])
                st.toast(f"Added {added} missing ingredient(s) to Shopping List.")
                for w in warnings:
                    st.warning(w)
                st.session_state["reopen_recipe_id"] = rid
                st.rerun()
    with b3:
        if st.button("Close", key=f"dlg_close_{rid}", use_container_width=True):
            st.session_state.pop("reopen_recipe_id", None)
            st.session_state.pop("selected_recipe_id", None)
            st.rerun()
    with b4:
        if st.button("Cook This Recipe", type="primary", key=f"dlg_cook_{rid}", use_container_width=True):
            ok, msg, _ = mark_recipe_as_cooked(user_id, rid)
            st.session_state.pop("reopen_recipe_id", None)
            st.session_state.pop("selected_recipe_id", None)
            if ok:
                st.toast(msg)
                st.rerun()


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "Recipe Finder",
        "Weighted recommendations prioritizing safe ingredients approaching expiry (50% Match · 30% Urgency · 20% Diet).",
    )

    tab_finder, tab_assistant = st.tabs(["Browse Recipes", "Kitchen Assistant"])

    with tab_assistant:
        st.markdown(
            "Ask pantry and cooking questions offline — powered directly by your live inventory and recommendation engine."
        )
        q_presets = st.columns(4)
        preset_q = ""
        if q_presets[0].button("What can I cook now?", use_container_width=True):
            preset_q = "What can I cook with my available ingredients?"
        if q_presets[1].button("Consume first?", use_container_width=True):
            preset_q = "Which food items should I consume first?"
        if q_presets[2].button("Healthy dinner?", use_container_width=True):
            preset_q = "Suggest a healthy dinner."
        if q_presets[3].button("Missing for Palak Paneer?", use_container_width=True):
            preset_q = "Which ingredients are missing for Homestyle Palak Paneer?"

        user_q = st.text_input(
            "Ask your kitchen assistant",
            value=preset_q or st.session_state.get("assistant_q", ""),
            placeholder="e.g., What can I cook with my available ingredients?",
        )
        if st.button("Ask Assistant", type="primary", key="ask_cook_ai") or preset_q:
            st.session_state["assistant_q"] = user_q
            resp = answer_cooking_assistant_query(user_id, user_q)
            st.markdown(resp["answer"])

    with tab_finder:
        prefill_q = st.session_state.pop("recipe_search_prefill", "")
        meal_type = st.segmented_control(
            "Meal Type",
            MEAL_TYPES,
            default="All",
            selection_mode="single",
        ) if hasattr(st, "segmented_control") else st.radio("Meal Type", MEAL_TYPES, horizontal=True)

        f1, f2, f3, f4 = st.columns([2.1, 1.4, 1.3, 1.2])
        with f1:
            search_q = st.text_input(
                "Search recipes or ingredients",
                value=prefill_q,
                placeholder="e.g., spinach, paneer, poha, quick...",
            )
        with f2:
            cat_filter = st.selectbox("Recipe Category", RECIPE_CATEGORIES)
        with f3:
            diet_filter = st.selectbox(
                "Dietary Filter",
                ["User Preference", "All", "Vegan", "Vegetarian", "Eggetarian", "Non-Vegetarian"],
            )
        with f4:
            max_time = st.slider("Max Cook Time (min)", min_value=10, max_value=60, value=45, step=5)

        t1, t2 = st.columns([1, 1])
        with t1:
            only_cookable = st.checkbox("100% Cookable with Current Inventory")
        with t2:
            fav_only = st.checkbox("Saved Favourites Only")

        recipes = get_recommended_recipes(
            user_id=user_id,
            search_query=search_q,
            category=cat_filter,
            dietary_filter=diet_filter,
            max_cooking_time=max_time,
            only_cookable_now=only_cookable,
            favorites_only=fav_only,
        )
        if meal_type:
            recipes = [r for r in recipes if _matches_meal_type(r, meal_type)]

        selected_id = st.session_state.pop("reopen_recipe_id", None) or st.session_state.pop(
            "selected_recipe_id", None
        )
        if selected_id:
            match = next((r for r in recipes if r["id"] == selected_id), None)
            if match is None:
                match = next((r for r in get_recommended_recipes(user_id=user_id) if r["id"] == selected_id), None)
            if match:
                _open_recipe_modal(user_id, match)

        st.caption(
            f"Found {len(recipes)} recipe(s) ranked by Recommendation Score. Expired items are strictly excluded for safety review."
        )

        if not recipes:
            st.info("No recipes match your current filters. Try increasing max cooking time or clearing search filters.")
            return

        display_list = recipes[:24]
        for row_idx in range(0, len(display_list), 2):
            cols = st.columns(2, gap="medium")
            for col_idx, rec in enumerate(display_list[row_idx : row_idx + 2]):
                with cols[col_idx]:
                    render_smart_image(
                        st,
                        rec.get("image_path", ""),
                        rec.get("name", "Untitled Recipe"),
                        rec.get("category", ""),
                        [i.get("ingredient_name", "") for i in (rec.get("ingredients") or [])],
                        kind="recipe",
                    )

                    fav_mark = "★ " if rec.get("is_favorite") else ""
                    st.markdown(
                        f"""
                        <div class="ft-card ft-card-interactive" style="margin-top:-0.4rem;">
                            <div style="font-size:0.74rem; font-weight:600; color:#949C99; text-transform:uppercase;">
                                {rec.get('category', 'Home Kitchen')} · {rec.get('dietary_category', 'Any')}
                            </div>
                            <div style="font-size:1.12rem; font-weight:700; color:#111815; margin:0.2rem 0;">
                                {fav_mark}{rec.get('name', 'Untitled Recipe')}
                            </div>
                            <div style="font-size:0.84rem; color:#6B7270; margin-bottom:0.45rem;">
                                {rec.get('description', '')}
                            </div>
                            <div style="font-size:0.8rem; color:#183B37; font-weight:600;">
                                {float(rec.get('ingredient_match_pct', 0)):.0f}% match · Score {float(rec.get('recommendation_score', 0)):.0f} · {int(rec.get('cooking_time', 0))} min · {rec.get('difficulty', 'Easy')} · ~{int(rec.get('calories_est', 0))} kcal
                            </div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )

                    b1, b2, b3 = st.columns([1.2, 0.9, 1.3])
                    with b1:
                        if st.button("View Recipe", key=f"rec_view_{rec['id']}", use_container_width=True):
                            st.session_state.pop("reopen_recipe_id", None)
                            st.session_state.pop("selected_recipe_id", None)
                            _open_recipe_modal(user_id, rec)
                    with b2:
                        fav_label = "Saved" if rec.get("is_favorite") else "Save"
                        if st.button(fav_label, key=f"rec_fav_{rec['id']}", use_container_width=True):
                            _, msg = toggle_favorite_recipe(user_id, rec["id"])
                            st.toast(msg)
                            st.rerun()
                    with b3:
                        if st.button(
                            "Cook This Recipe",
                            type="primary",
                            key=f"rec_cook_{rec['id']}",
                            use_container_width=True,
                        ):
                            ok, msg, _ = mark_recipe_as_cooked(user_id, rec["id"])
                            if ok:
                                st.toast(msg)
                                st.rerun()
