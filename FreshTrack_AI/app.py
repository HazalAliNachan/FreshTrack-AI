"""
FreshTrack AI - Main Application Entry Point
Smart Food Expiry Tracker and Intelligent Recipe Recommendation System
Run locally with: streamlit run app.py
"""

from __future__ import annotations

from pathlib import Path

import streamlit as st

from database.seed_data import ensure_seeded, get_or_create_default_kitchen
from modules.analytics_engine import get_dashboard_kpis
from modules.notification_engine import get_unread_count, sync_notifications_for_user
from pages import (
    about,
    add_food,
    analytics,
    dashboard,
    expiry_tracker,
    inventory,
    meal_planner,
    notifications,
    profile,
    recipe_finder,
    settings,
    shopping_list,
)
from utils.ui_theme import inject_custom_css, render_sidebar_brand

LOGO_PATH = Path(__file__).resolve().parent / "assets" / "logo.png"

NAV_PAGES = [
    "Dashboard",
    "My Food Inventory",
    "Add Food",
    "Expiry Tracker",
    "Recipe Finder",
    "Smart Meal Planner",
    "Shopping List",
    "Food Waste Analytics",
    "Notifications",
    "My Profile",
    "Settings",
    "About FreshTrack AI",
]


def main() -> None:
    st.set_page_config(
        page_title="FreshTrack AI — Smart Food Expiry & Recipe System",
        page_icon=str(LOGO_PATH) if LOGO_PATH.exists() else "🌿",
        layout="wide",
        initial_sidebar_state="expanded",
    )
    inject_custom_css()
    ensure_seeded()

    user = st.session_state.get("user")
    if not user:
        user = get_or_create_default_kitchen()
        st.session_state["user"] = user

    user_id = int(user["id"])
    sync_notifications_for_user(user_id)
    unread_count = get_unread_count(user_id)
    kpis = get_dashboard_kpis(user_id)

    if "current_page" not in st.session_state or st.session_state["current_page"] not in NAV_PAGES:
        st.session_state["current_page"] = "Dashboard"

    render_sidebar_brand()

    current = st.session_state["current_page"]
    for page_name in NAV_PAGES:
        label = f"Notifications ({unread_count})" if page_name == "Notifications" and unread_count > 0 else page_name
        btn_type = "primary" if current == page_name else "secondary"
        if st.sidebar.button(label, key=f"nav_{page_name}", type=btn_type, use_container_width=True):
            st.session_state["current_page"] = page_name
            st.rerun()

    st.sidebar.markdown(
        f"""
        <div style="margin-top:1.1rem; padding:0.6rem 0.75rem; background:#F4F6F4; border:1px solid #E4E8E5; border-radius:12px;">
            <div style="font-weight:600; font-size:0.86rem; color:#111815;">{user['full_name']}</div>
            <div style="font-size:0.73rem; color:#6B7270;">Household of {user.get('household_size', 2)} · {user.get('dietary_preference', 'Any')}</div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    active_page = st.session_state["current_page"]
    if active_page == "Dashboard":
        dashboard.render(user, kpis)
    elif active_page == "My Food Inventory":
        inventory.render(user)
    elif active_page == "Add Food":
        add_food.render(user)
    elif active_page == "Expiry Tracker":
        expiry_tracker.render(user)
    elif active_page == "Recipe Finder":
        recipe_finder.render(user)
    elif active_page == "Smart Meal Planner":
        meal_planner.render(user)
    elif active_page == "Shopping List":
        shopping_list.render(user)
    elif active_page == "Food Waste Analytics":
        analytics.render(user, kpis)
    elif active_page == "Notifications":
        notifications.render(user)
    elif active_page == "My Profile":
        profile.render(user, kpis)
    elif active_page == "Settings":
        settings.render(user)
    elif active_page == "About FreshTrack AI":
        about.render(user)


if __name__ == "__main__":
    main()
