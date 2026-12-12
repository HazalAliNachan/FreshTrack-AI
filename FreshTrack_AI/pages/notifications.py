"""
FreshTrack AI - Notifications Center Page
Displays deduplicated expiry, low-inventory, and meal-plan reminders
with mark-read controls and optional SMTP email digest sending.
"""

from __future__ import annotations

from typing import Any, Dict

import streamlit as st

from modules.auth import get_user_preferences
from modules.notification_engine import (
    get_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    send_optional_email_digest,
    sync_notifications_for_user,
)
from utils.ui_theme import render_page_header


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "Notifications & Expiry Alerts",
        "Stay ahead of items expiring today, tomorrow, past expiry, low inventory, and planned meals.",
    )

    c1, c2, c3 = st.columns([1.4, 1.3, 1.5])
    with c1:
        if st.button("Refresh Alerts Now", use_container_width=True):
            created = sync_notifications_for_user(user_id)
            st.toast(f"Checked inventory: {created} new alert(s) generated.")
            st.rerun()
    with c2:
        if st.button("Mark All as Read", type="primary", use_container_width=True):
            count = mark_all_notifications_read(user_id)
            st.toast(f"Marked {count} alert(s) as read.")
            st.rerun()
    with c3:
        show_unread = st.checkbox("Show unread only", value=False)

    alerts = get_notifications(user_id, unread_only=show_unread)
    prefs = get_user_preferences(user_id)

    if prefs.get("email_reminders_enabled"):
        if st.button("Send Email Digest (Optional SMTP)", key="send_smtp_digest"):
            unread_list = [a for a in alerts if not a["is_read"]]
            ok, msg = send_optional_email_digest(prefs.get("reminder_email", user["email"]), unread_list)
            if ok:
                st.success(msg)
            else:
                st.info(msg)

    if not alerts:
        st.success("You are all caught up! No notifications to display.")
        return

    severity_styles = {
        "danger": ("#991B1B", "#FEE2E2", "CRITICAL"),
        "warning": ("#92400E", "#FEF3C7", "WARNING"),
        "info": ("#183B37", "#DDF7CB", "INFO"),
    }

    for n in alerts:
        color, bg, label = severity_styles.get(n["severity"], ("#183B37", "#DDF7CB", "INFO"))
        read_state = "Read" if n["is_read"] else "Unread"
        left, right = st.columns([4, 1])
        with left:
            st.markdown(
                f"""
                <div class="ft-card" style="opacity:{'0.68' if n['is_read'] else '1.0'}; margin-bottom:0.4rem;">
                    <span class="ft-badge" style="color:{color}; background:{bg};">{label}</span>
                    <span style="font-size:0.76rem; color:#949C99; margin-left:0.5rem;">{read_state} · {str(n['created_at'])[:16]}</span>
                    <div style="font-weight:700; color:#111815; margin-top:0.35rem;">{n['title']}</div>
                    <div style="font-size:0.9rem; color:#6B7270; margin-top:0.15rem;">{n['message']}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )
        with right:
            if not n["is_read"]:
                if st.button("Mark Read", key=f"notif_read_{n['id']}", use_container_width=True):
                    mark_notification_read(user_id, n["id"])
                    st.rerun()
