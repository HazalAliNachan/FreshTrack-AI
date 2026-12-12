"""
FreshTrack AI - Smart Expiry Tracker Page
Groups items into 5 explicit priority windows (Expired, Expires Today, Expires Tomorrow,
Within 3 Days, Safe), enforces Use-By vs Best-Before food safety guidance, and provides
an Expiry Timeline view.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any, Dict, List

import streamlit as st

from database.db import db_session
from database.seed_data import seed_demo_pantry_for_user
from modules.expiry_engine import consume_partial_quantity, get_user_inventory
from modules.notification_engine import sync_notifications_for_user
from utils.helpers import format_quantity
from utils.ui_theme import render_page_header, render_status_badge


@st.dialog("Confirm Safe Disposal")
def _confirm_discard_dialog(user_id: int, item: Dict[str, Any]) -> None:
    st.write(
        f"Log **{item['name']}** ({format_quantity(item['quantity'], item['unit'])}) as discarded? "
        f"{item['safety_note']}"
    )
    c1, c2 = st.columns(2)
    with c1:
        if st.button("Cancel", use_container_width=True):
            st.rerun()
    with c2:
        if st.button("Discard Safely", type="primary", use_container_width=True):
            ok, msg = consume_partial_quantity(
                user_id,
                item["id"],
                item["quantity"],
                action="discarded",
                notes="Discarded after expiry check",
            )
            if ok:
                st.toast(msg)
            st.rerun()


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "Smart Expiry Tracker",
        "Monitor food freshness across five priority windows and follow food safety label guidance.",
    )

    st.markdown(
        """
        <div class="ft-safety-box">
            <strong>Food Safety Notice (Use-By vs. Best-Before):</strong>
            Dates alone do not determine safety or spoilage. <strong>Use-By</strong> dates apply to safety-critical
            perishable foods — never consume or cook items past their Use-By date.
            <strong>Best-Before</strong> dates reflect peak quality; inspect packaging, smell, and appearance before deciding.
        </div>
        """,
        unsafe_allow_html=True,
    )

    items = get_user_inventory(user_id, status="active", sort_by="expiry_asc")
    if not items:
        st.info("Your inventory is empty. Add food items or load sample groceries to track upcoming expiry dates.")
        eb1, eb2 = st.columns(2)
        with eb1:
            if st.button("Load Sample Groceries", key="exp_empty_load_sample", use_container_width=True):
                with db_session() as conn:
                    added = seed_demo_pantry_for_user(conn, user_id, mark_demo=True)
                sync_notifications_for_user(user_id)
                st.toast(f"Loaded {added} starter groceries.")
                st.rerun()
        with eb2:
            if st.button("+ Add Food Item", key="exp_empty_add", type="primary", use_container_width=True):
                st.session_state["current_page"] = "Add Food"
                st.rerun()
        return

    status_filter = st.selectbox(
        "Filter by Priority Window",
        ["All", "Expired", "Expires Today", "Urgent", "Warning", "Safe"],
        format_func=lambda x: {
            "All": "All Priority Windows",
            "Expired": "Expired",
            "Expires Today": "Expires Today",
            "Urgent": "Expires Tomorrow",
            "Warning": "Expires Within 3 Days",
            "Safe": "Safe (>3 Days)",
        }.get(x, x),
    )
    filtered = items if status_filter == "All" else [i for i in items if i["expiry_status"] == status_filter]

    buckets: List[tuple[str, str, List[Dict[str, Any]]]] = [
        ("Expired", "Past recorded expiry date", [i for i in filtered if i["expiry_status"] == "Expired"]),
        ("Expires Today", "Use today if safe", [i for i in filtered if i["expiry_status"] == "Expires Today"]),
        ("Expires Tomorrow", "1 day remaining", [i for i in filtered if i["expiry_status"] == "Urgent"]),
        ("Expires Within 3 Days", "2 to 3 days remaining", [i for i in filtered if i["expiry_status"] == "Warning"]),
        ("Safe", "More than 3 days remaining", [i for i in filtered if i["expiry_status"] == "Safe"]),
    ]

    tab_sections, tab_calendar = st.tabs(["Expiry Priority Windows", "Expiry Timeline"])

    with tab_sections:
        for title, subtitle, group_items in buckets:
            st.subheader(f"{title} ({len(group_items)})")
            st.caption(subtitle)
            if not group_items:
                st.caption("No items in this window.")
                st.divider()
                continue

            for it in group_items:
                badge = render_status_badge(it["countdown_text"], it["badge_color"], it["badge_bg"])
                c1, c2 = st.columns([3.4, 1.5])
                with c1:
                    st.markdown(
                        f"**{it['name']}** ({format_quantity(it['quantity'], it['unit'])}) · "
                        f"{it['storage_location']} · {it['date_type']}: `{it['expiry_date']}` &nbsp; {badge}",
                        unsafe_allow_html=True,
                    )
                    if it["expiry_status"] == "Expired":
                        st.warning(it["safety_note"])
                    else:
                        st.caption(it["safety_note"])
                with c2:
                    if it["expiry_status"] == "Expired":
                        if st.button("Discard Safely", key=f"exp_dis_{it['id']}", type="primary", use_container_width=True):
                            _confirm_discard_dialog(user_id, it)
                        if it.get("date_type") == "Best-Before":
                            if st.button("Inspected & Used", key=f"exp_con_{it['id']}", use_container_width=True):
                                ok, msg = consume_partial_quantity(
                                    user_id, it["id"], it["quantity"], action="consumed", notes="User inspected Best-Before item"
                                )
                                if ok:
                                    st.toast(msg)
                                    st.rerun()
                    else:
                        b1, b2 = st.columns(2)
                        with b1:
                            if st.button("Consumed", key=f"urg_con_{it['id']}", use_container_width=True):
                                ok, msg = consume_partial_quantity(user_id, it["id"], it["quantity"], action="consumed")
                                if ok:
                                    st.toast(msg)
                                    st.rerun()
                        with b2:
                            if st.button("Find Recipe", key=f"urg_rec_{it['id']}", use_container_width=True):
                                st.session_state["recipe_search_prefill"] = it["name"]
                                st.session_state["current_page"] = "Recipe Finder"
                                st.rerun()
                st.divider()

    with tab_calendar:
        st.subheader("Upcoming Expiry Timeline (Grouped by Date)")
        grouped = defaultdict(list)
        for it in items:
            grouped[it["expiry_date"]].append(it)

        for exp_date in sorted(grouped.keys()):
            day_items = grouped[exp_date]
            st.markdown(f"**{exp_date}** — {day_items[0]['countdown_text']}")
            for it in day_items:
                badge = render_status_badge(it["expiry_status"], it["badge_color"], it["badge_bg"])
                st.markdown(
                    f"&nbsp;&nbsp;• **{it['name']}** ({format_quantity(it['quantity'], it['unit'])}) · {it['date_type']} {badge}",
                    unsafe_allow_html=True,
                )
            st.markdown("<hr style='margin:0.5rem 0; border-color:#E4E8E5;'>", unsafe_allow_html=True)
