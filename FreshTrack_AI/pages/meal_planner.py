"""
FreshTrack AI - Smart Weekly Meal Planner Page
Monday through Sunday planner across Breakfast, Lunch, Dinner, and optional Snacks,
displaying recipe thumbnails and supporting smart inventory-aware auto-generation.
"""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Dict

import streamlit as st

from modules.meal_engine import (
    MEAL_SLOTS,
    add_or_update_meal_plan,
    delete_meal_plan,
    generate_smart_weekly_plan,
    get_meal_plans_for_range,
    get_week_dates,
    mark_meal_plan_cooked,
)
from modules.recipe_engine import get_recommended_recipes
from utils.helpers import render_smart_image
from utils.ui_theme import render_page_header


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "Smart Meal Planner",
        "Plan Monday–Sunday Breakfast, Lunch, Dinner, and optional Snacks — prioritizing expiring ingredients.",
    )

    if "planner_anchor" not in st.session_state:
        st.session_state["planner_anchor"] = date.today()

    nav1, nav2, nav3, nav4 = st.columns([1, 1.7, 1, 2.3])
    with nav1:
        if st.button("← Previous Week", use_container_width=True):
            st.session_state["planner_anchor"] -= timedelta(days=7)
            st.rerun()
    with nav2:
        week_dates = get_week_dates(st.session_state["planner_anchor"])
        st.markdown(
            f"<div style='text-align:center; font-weight:700; color:#111815; padding-top:0.45rem;'>"
            f"{week_dates[0].strftime('%d %b')} – {week_dates[-1].strftime('%d %b %Y')}</div>",
            unsafe_allow_html=True,
        )
    with nav3:
        if st.button("Next Week →", use_container_width=True):
            st.session_state["planner_anchor"] += timedelta(days=7)
            st.rerun()
    with nav4:
        t1, t2 = st.columns(2)
        with t1:
            include_snacks = st.checkbox("Include Snacks", value=True)
        with t2:
            overwrite = st.checkbox("Overwrite existing", value=False)
        if st.button("Generate Weekly Plan", type="primary", use_container_width=True):
            ok, msg, _ = generate_smart_weekly_plan(
                user_id=user_id,
                week_start=week_dates[0],
                overwrite_existing=overwrite,
            )
            if ok:
                st.toast(msg)
                st.rerun()
            else:
                st.warning(msg)

    recipes = get_recommended_recipes(user_id)
    recipe_map = {r["id"]: r for r in recipes}

    # Add / Edit Meal Plan Form
    with st.expander("Assign or Edit a Meal Slot", expanded=False):
        with st.form("assign_meal_form"):
            m1, m2, m3 = st.columns(3)
            with m1:
                chosen_day = st.selectbox(
                    "Day (Mon–Sun)",
                    week_dates,
                    format_func=lambda d: d.strftime("%A, %d %b"),
                )
            with m2:
                chosen_slot = st.selectbox("Meal Slot", MEAL_SLOTS)
            with m3:
                recipe_options = [None] + [r["id"] for r in recipes]
                chosen_recipe_id = st.selectbox(
                    "Choose Recipe (Ranked by Pantry Match)",
                    recipe_options,
                    format_func=lambda rid: (
                        "Custom meal (type below)"
                        if rid is None
                        else f"{recipe_map[rid]['name']} (Score {recipe_map[rid]['recommendation_score']:.0f})"
                    ),
                )

            custom_name = st.text_input("Or Custom Meal Name (if no recipe selected)")
            notes = st.text_input("Notes (Optional)")
            if st.form_submit_button("Save Meal Plan Slot", type="primary"):
                ok, msg, _ = add_or_update_meal_plan(
                    user_id=user_id,
                    plan_date=chosen_day,
                    meal_slot=chosen_slot,
                    recipe_id=chosen_recipe_id,
                    custom_meal_name=custom_name,
                    notes=notes,
                )
                if ok:
                    st.toast(msg)
                    st.rerun()
                else:
                    st.error(msg)

    # Weekly Calendar Grid (Monday through Sunday)
    plans = get_meal_plans_for_range(user_id, week_dates[0], week_dates[-1])
    plan_lookup = {(p["plan_date"], p["meal_slot"]): p for p in plans}
    active_slots = MEAL_SLOTS if include_snacks else [s for s in MEAL_SLOTS if s != "Snacks"]

    st.subheader("Weekly Schedule (Monday – Sunday)")
    for day in week_dates:
        day_iso = day.isoformat()
        is_today = day == date.today()
        day_label = day.strftime("%A · %d %b %Y") + (" (Today)" if is_today else "")
        st.markdown(
            f"<div style='font-weight:700; color:#111815; font-size:1.02rem; margin:0.5rem 0 0.35rem 0;'>{day_label}</div>",
            unsafe_allow_html=True,
        )
        cols = st.columns(len(active_slots))
        for idx, slot in enumerate(active_slots):
            with cols[idx]:
                entry = plan_lookup.get((day_iso, slot))
                if entry:
                    title = entry["recipe_name"] or entry["custom_meal_name"]
                    status_txt = "Cooked" if entry["status"] == "cooked" else "Planned"
                    render_smart_image(
                        st,
                        entry.get("image_path") or "",
                        title,
                        entry.get("recipe_category") or "",
                        kind="recipe" if entry.get("recipe_id") else "food",
                        height_px=115,
                    )
                    st.markdown(
                        f"""
                        <div class="ft-card" style="padding:0.75rem 0.9rem; margin-bottom:0.4rem;">
                            <div style="font-size:0.72rem; font-weight:700; color:#949C99;">{slot.upper()} · {status_txt}</div>
                            <div style="font-weight:700; color:#111815; margin:0.2rem 0;">{title}</div>
                            <div style="font-size:0.76rem; color:#6B7270;">{entry.get('notes') or ''}</div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
                    b1, b2 = st.columns(2)
                    with b1:
                        if entry["status"] != "cooked":
                            if st.button("Cooked", key=f"mp_cook_{entry['id']}", use_container_width=True):
                                ok, msg = mark_meal_plan_cooked(user_id, entry["id"])
                                if ok:
                                    st.toast(msg)
                                    st.rerun()
                    with b2:
                        if st.button("Delete", key=f"mp_del_{entry['id']}", use_container_width=True):
                            ok, msg = delete_meal_plan(user_id, entry["id"])
                            if ok:
                                st.toast(msg)
                                st.rerun()
                else:
                    st.markdown(
                        f"""
                        <div class="ft-card" style="padding:0.8rem 0.9rem; background:#F4F6F4; border-style:dashed;">
                            <div style="font-size:0.72rem; font-weight:700; color:#949C99;">{slot.upper()}</div>
                            <div style="font-size:0.82rem; color:#6B7270; margin-top:0.25rem;">Unassigned</div>
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
        st.divider()
