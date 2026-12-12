"""
FreshTrack AI - Settings Page
Configure expiry alert thresholds, notification rules, dietary defaults, currency,
optional SMTP email reminders, and opt-in starter sample pantry import.
"""

from __future__ import annotations

from typing import Any, Dict

import streamlit as st

from database.db import db_session
from database.seed_data import (
    clear_user_inventory,
    reset_sample_inventory,
    seed_demo_pantry_for_user,
)
from modules.auth import get_user_by_id, get_user_preferences, update_user_preferences
from modules.notification_engine import sync_notifications_for_user
from utils.ui_theme import render_page_header
from utils.validators import DIETARY_PREFERENCES


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    prefs = get_user_preferences(user_id)

    render_page_header(
        "Application Settings",
        "Customize expiry alerts, recipe dietary filters, currency, and optional integrations.",
    )

    with st.form("settings_form"):
        s1, s2 = st.columns(2, gap="large")
        with s1:
            st.subheader("Dietary & Inventory Thresholds")
            diet = st.selectbox(
                "Default Recipe Dietary Preference",
                DIETARY_PREFERENCES,
                index=DIETARY_PREFERENCES.index(prefs.get("dietary_preference", "Any"))
                if prefs.get("dietary_preference") in DIETARY_PREFERENCES
                else 0,
            )
            allergies = st.text_input(
                "Allergies / Avoid Notes",
                value=prefs.get("allergies", ""),
                placeholder="e.g., peanuts, shellfish",
            )
            alert_days = st.slider(
                "Early Warning Window (Days Before Expiry)",
                min_value=1,
                max_value=14,
                value=int(prefs.get("alert_days_before", 3)),
            )
            low_thresh = st.number_input(
                "Low-Stock Threshold (pieces/kg/litres)",
                min_value=0.1,
                max_value=10.0,
                value=float(prefs.get("low_stock_threshold", 1.0)),
                step=0.5,
            )
            currency = st.selectbox(
                "Currency Symbol",
                ["₹", "$", "€", "£"],
                index=["₹", "$", "€", "£"].index(prefs.get("currency_symbol", "₹"))
                if prefs.get("currency_symbol") in ["₹", "$", "€", "£"]
                else 0,
            )

        with s2:
            st.subheader("Notification Preferences")
            n_tmrw = st.checkbox("Alert when food expires tomorrow", value=bool(prefs.get("notify_expiring_tomorrow", 1)))
            n_today = st.checkbox("Alert when food expires today", value=bool(prefs.get("notify_expiring_today", 1)))
            n_exp = st.checkbox("Alert when food passes expiry date", value=bool(prefs.get("notify_expired", 1)))
            n_low = st.checkbox("Alert on low pantry inventory", value=bool(prefs.get("notify_low_inventory", 1)))
            n_meal = st.checkbox("Alert for upcoming meal plans", value=bool(prefs.get("notify_meal_plans", 1)))

            st.subheader("Optional Email Reminders (SMTP)")
            email_on = st.checkbox(
                "Enable optional SMTP email reminders (requires SMTP_* env vars)",
                value=bool(prefs.get("email_reminders_enabled", 0)),
            )
            rem_email = st.text_input(
                "Reminder Email Address",
                value=prefs.get("reminder_email", user["email"]),
            )

        if st.form_submit_button("Save Settings", type="primary", use_container_width=True):
            ok, msg = update_user_preferences(
                user_id,
                {
                    "dietary_preference": diet,
                    "allergies": allergies,
                    "alert_days_before": alert_days,
                    "low_stock_threshold": low_thresh,
                    "notify_expiring_tomorrow": n_tmrw,
                    "notify_expiring_today": n_today,
                    "notify_expired": n_exp,
                    "notify_low_inventory": n_low,
                    "notify_meal_plans": n_meal,
                    "email_reminders_enabled": email_on,
                    "reminder_email": rem_email,
                    "currency_symbol": currency,
                },
            )
            if ok:
                st.session_state["user"] = get_user_by_id(user_id)
                sync_notifications_for_user(user_id)
                st.success(msg)
                st.rerun()
            else:
                st.error(msg)

    st.divider()
    st.subheader("Sample Groceries & Inventory Reset")
    st.caption(
        "Load the 16 realistic starter groceries across every expiry window, reset your inventory "
        "to the starter pack, or clear active items to start clean."
    )
    sc1, sc2, sc3 = st.columns(3)
    with sc1:
        if st.button("Load Sample Groceries", key="opt_in_sample_pantry", use_container_width=True):
            with db_session() as conn:
                added = seed_demo_pantry_for_user(conn, user_id, mark_demo=True)
            sync_notifications_for_user(user_id)
            st.toast(
                f"Imported {added} sample item(s) into your inventory."
                if added > 0
                else "All 16 sample groceries are already stocked and refreshed."
            )
            st.rerun()
    with sc2:
        if st.button("Reset Sample Inventory", key="opt_reset_sample_pantry", use_container_width=True):
            count = reset_sample_inventory(user_id)
            sync_notifications_for_user(user_id)
            st.toast(f"Reset inventory to {count} sample groceries.")
            st.rerun()
    with sc3:
        if st.button("Clear Active Inventory", key="opt_clear_pantry", use_container_width=True):
            removed = clear_user_inventory(user_id)
            sync_notifications_for_user(user_id)
            st.toast(f"Cleared {removed} active item(s) from inventory.")
            st.rerun()
