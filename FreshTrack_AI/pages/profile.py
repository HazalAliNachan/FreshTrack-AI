"""
FreshTrack AI - Household Profile Page
Kitchen details, dietary preferences, and household size.
"""

from __future__ import annotations

from typing import Any, Dict

import streamlit as st

from modules.auth import get_user_by_id, update_user_profile
from utils.ui_theme import render_page_header
from utils.validators import DIETARY_PREFERENCES


def render(user: Dict[str, Any], kpis: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "My Profile",
        "Manage your household name, dietary preference, and household size.",
    )

    c1, c2 = st.columns(2)
    c1.metric("Household Size", str(user.get("household_size", 2)))
    c2.metric("Active Pantry Items", str(kpis["total_food_items"]))

    st.divider()
    st.subheader("Household Details")
    with st.form("profile_update_form"):
        full_name = st.text_input("Kitchen / Household Name", value=user["full_name"])
        diet = st.selectbox(
            "Primary Dietary Preference",
            DIETARY_PREFERENCES,
            index=DIETARY_PREFERENCES.index(user.get("dietary_preference", "Any"))
            if user.get("dietary_preference") in DIETARY_PREFERENCES
            else 0,
        )
        household_size = st.number_input(
            "Household Size",
            min_value=1,
            max_value=20,
            value=int(user.get("household_size", 2)),
            step=1,
        )
        if st.form_submit_button("Save Profile", type="primary", use_container_width=True):
            ok, msg = update_user_profile(user_id, full_name, diet, int(household_size))
            if ok:
                st.session_state["user"] = get_user_by_id(user_id)
                st.success(msg)
                st.rerun()
            else:
                st.error(msg)
