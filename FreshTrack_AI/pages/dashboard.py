"""
FreshTrack AI - Smart Dashboard Page
Displays time-aware greeting, live DB-computed KPIs, minimalist Plotly charts,
upcoming expiry list, recently added items, top recommended recipes, and quick actions.
"""

from __future__ import annotations

from datetime import date
from typing import Any, Dict

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from database.db import db_session
from database.seed_data import (
    clear_user_inventory,
    reset_sample_inventory,
    seed_demo_pantry_for_user,
)
from modules.analytics_engine import (
    get_expiry_status_breakdown,
    get_inventory_category_distribution,
    get_weekly_consumption_series,
)
from modules.expiry_engine import consume_partial_quantity, get_user_inventory
from modules.notification_engine import get_unread_count, sync_notifications_for_user
from modules.recipe_engine import get_recommended_recipes
from utils.helpers import format_quantity, resolve_asset_path
from utils.ui_theme import (
    apply_plotly_theme,
    get_time_greeting,
    render_demo_notice_if_applicable,
    render_kpi_card,
    render_status_badge,
)


@st.dialog("Clear Active Inventory")
def _confirm_clear_inventory_dialog(user_id: int) -> None:
    st.write("Remove all active food items from your pantry so you can start empty or reload sample groceries anytime?")
    c1, c2 = st.columns(2)
    with c1:
        if st.button("Cancel", use_container_width=True, key="dash_clear_cancel"):
            st.rerun()
    with c2:
        if st.button("Clear Inventory", type="primary", use_container_width=True, key="dash_clear_confirm"):
            removed = clear_user_inventory(user_id)
            sync_notifications_for_user(user_id)
            st.toast(f"Cleared {removed} active item(s) from inventory.")
            st.rerun()


def render(user: Dict[str, Any], kpis: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    unread_alerts = get_unread_count(user_id)
    render_demo_notice_if_applicable(user)

    # Top Greeting Bar
    col_welcome, col_actions = st.columns([3, 2])
    with col_welcome:
        greeting = get_time_greeting(user.get("full_name", "Kitchen"))
        st.markdown(
            f"""
            <div style="margin-bottom:0.65rem;">
                <h2 style="margin:0; font-size:1.7rem; font-weight:700; color:#111815;">{greeting}</h2>
                <div style="color:#6B7270; font-size:0.9rem; margin-top:2px;">
                    Here's what's happening in your kitchen today · {date.today().strftime('%A, %d %B %Y')}
                </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    with col_actions:
        b1, b2 = st.columns(2)
        with b1:
            if st.button("+ Quick Add Food", type="primary", use_container_width=True, key="dash_quick_add"):
                st.session_state["current_page"] = "Add Food"
                st.rerun()
        with b2:
            notif_label = f"Alerts ({unread_alerts})" if unread_alerts > 0 else "Notifications"
            if st.button(notif_label, type="secondary", use_container_width=True, key="dash_notif_btn"):
                st.session_state["current_page"] = "Notifications"
                st.rerun()
        s1, s2, s3 = st.columns(3)
        with s1:
            if st.button("Load Sample", use_container_width=True, key="dash_load_sample"):
                with db_session() as conn:
                    added = seed_demo_pantry_for_user(conn, user_id, mark_demo=True)
                sync_notifications_for_user(user_id)
                st.toast(
                    f"Loaded {added} starter groceries into your inventory."
                    if added > 0
                    else "All 16 sample groceries are already stocked and refreshed."
                )
                st.rerun()
        with s2:
            if st.button("Reset Sample", use_container_width=True, key="dash_reset_sample"):
                count = reset_sample_inventory(user_id)
                sync_notifications_for_user(user_id)
                st.toast(f"Reset inventory to {count} fresh sample groceries.")
                st.rerun()
        with s3:
            if st.button("Clear Inventory", use_container_width=True, key="dash_clear_inv"):
                _confirm_clear_inventory_dialog(user_id)

    # Hero Visual Strip
    hero_path = resolve_asset_path("assets/images/hero_fresh_kitchen.jpg")
    if hero_path:
        with st.container():
            h1, h2 = st.columns([2.2, 1.3], gap="medium")
            with h1:
                st.image(str(hero_path), use_container_width=True)
            with h2:
                st.markdown(
                    f"""
                    <div class="ft-card" style="height:100%; display:flex; flex-direction:column; justify-content:center;">
                        <div style="font-size:0.74rem; font-weight:700; letter-spacing:0.06em; color:#949C99; margin-bottom:0.35rem;">
                            DAILY KITCHEN PULSE
                        </div>
                        <div style="font-size:1.2rem; font-weight:700; color:#111815; margin-bottom:0.5rem;">
                            {"Prioritize " + str(kpis['expiring_within_3_days']) + " item(s) expiring within 3 days" if kpis['expiring_within_3_days'] > 0 else "Your pantry is fresh and well-balanced"}
                        </div>
                        <div style="font-size:0.86rem; color:#6B7270; line-height:1.5;">
                            Estimated <strong>{kpis['waste_avoided_kg_estimate']:.2f} kg</strong> of food waste avoided
                            (~<strong>{kpis['co2_avoided_kg_estimate']:.1f} kg CO₂e</strong> estimate) through tracked consumption.
                        </div>
                    </div>
                    """,
                    unsafe_allow_html=True,
                )

    # 6 Minimalist KPI Cards
    k1, k2, k3, k4, k5, k6 = st.columns(6)
    with k1:
        render_kpi_card("Total Food Items", str(kpis["total_food_items"]), "Active pantry items", featured=True)
    with k2:
        render_kpi_card(
            "Expiring Today",
            str(kpis["expiring_today"]),
            "Use today if safe",
            accent_color="#92400E" if kpis["expiring_today"] else "#111815",
        )
    with k3:
        render_kpi_card(
            "Expiring Soon",
            str(kpis["expiring_within_3_days"]),
            "Within 3 days",
            accent_color="#92400E" if kpis["expiring_within_3_days"] else "#111815",
        )
    with k4:
        render_kpi_card(
            "Expired Items",
            str(kpis["expired_items"]),
            "Safety review needed",
            accent_color="#991B1B" if kpis["expired_items"] else "#111815",
        )
    with k5:
        render_kpi_card(
            "Items Consumed",
            str(kpis["items_consumed_count"]),
            f"{kpis['consumed_kg_estimate']:.1f} kg tracked",
            accent_color="#183B37",
        )
    with k6:
        render_kpi_card(
            "Waste Avoided",
            f"{kpis['waste_avoided_kg_estimate']:.1f} kg",
            f"~{kpis['co2_avoided_kg_estimate']:.1f} kg CO₂e est.",
            accent_color="#183B37",
        )

    st.markdown("<div style='height:0.5rem'></div>", unsafe_allow_html=True)

    # Charts Row 1: Category Distribution + Expiry Status Donut
    c1, c2 = st.columns(2, gap="medium")
    with c1:
        st.subheader("Category Distribution")
        cat_data = get_inventory_category_distribution(user_id)
        if cat_data:
            df_cat = pd.DataFrame(cat_data)
            fig_cat = px.bar(
                df_cat,
                x="Category",
                y="Items",
                color_discrete_sequence=["#92DE64"],
                text="Items",
            )
            apply_plotly_theme(fig_cat, height=280, show_legend=False)
            fig_cat.update_layout(xaxis_title="", yaxis_title="Active Items")
            fig_cat.update_traces(textposition="outside", marker_line_width=0)
            st.plotly_chart(fig_cat, use_container_width=True)
        else:
            st.info("Add food items to view your category distribution.")

    with c2:
        st.subheader("Expiry Status Overview")
        exp_data = get_expiry_status_breakdown(user_id)
        if exp_data:
            df_exp = pd.DataFrame(exp_data)
            color_map = {
                "Expired": "#991B1B",
                "Expires Today": "#92400E",
                "Urgent": "#D97706",
                "Warning": "#4A8B82",
                "Safe": "#92DE64",
            }
            fig_exp = px.pie(
                df_exp,
                names="Status",
                values="Count",
                hole=0.6,
                color="Status",
                color_discrete_map=color_map,
                category_orders={"Status": ["Expired", "Expires Today", "Urgent", "Warning", "Safe"]},
            )
            fig_exp.update_traces(
                textposition="inside",
                textinfo="percent",
                insidetextorientation="horizontal",
                insidetextfont=dict(size=11),
                sort=False,
                hovertemplate="%{label}: %{value} item(s) (%{percent})<extra></extra>",
            )
            apply_plotly_theme(fig_exp, height=310)
            fig_exp.update_layout(
                margin=dict(l=16, r=16, t=16, b=72),
                uniformtext_minsize=9,
                uniformtext_mode="hide",
                legend=dict(
                    orientation="h",
                    yanchor="top",
                    y=-0.06,
                    xanchor="center",
                    x=0.5,
                    itemwidth=30,
                    font=dict(size=11, color="#111815"),
                ),
            )
            st.plotly_chart(fig_exp, use_container_width=True)
        else:
            st.info("No active items yet to classify expiry status.")

    # Charts Row 2: Inventory Storage Distribution + Weekly Consumption
    c3, c4 = st.columns(2, gap="medium")
    active_items = get_user_inventory(user_id, status="active")

    with c3:
        st.subheader("Storage Distribution")
        if active_items:
            loc_counts: Dict[str, int] = {}
            for it in active_items:
                loc_counts[it["storage_location"]] = loc_counts.get(it["storage_location"], 0) + 1
            df_loc = pd.DataFrame(
                [{"Location": k, "Items": v} for k, v in loc_counts.items()]
            )
            fig_loc = px.pie(
                df_loc,
                names="Location",
                values="Items",
                hole=0.55,
                color_discrete_sequence=["#183B37", "#4A8B82", "#92DE64", "#C9EEB2"],
            )
            apply_plotly_theme(fig_loc, height=270)
            st.plotly_chart(fig_loc, use_container_width=True)
        else:
            st.info("Storage breakdown appears once you add pantry items.")

    with c4:
        st.subheader("Weekly Consumption (Est. kg)")
        weekly_data = get_weekly_consumption_series(user_id)
        df_week = pd.DataFrame(weekly_data)
        fig_week = go.Figure()
        fig_week.add_trace(
            go.Bar(
                x=df_week["Date"],
                y=df_week["Consumed (kg est.)"],
                name="Consumed (kg)",
                marker_color="#92DE64",
            )
        )
        fig_week.add_trace(
            go.Bar(
                x=df_week["Date"],
                y=df_week["Discarded (kg est.)"],
                name="Discarded (kg)",
                marker_color="#991B1B",
            )
        )
        apply_plotly_theme(fig_week, height=270)
        fig_week.update_layout(
            barmode="group",
            legend=dict(orientation="h", yanchor="bottom", y=-0.22),
        )
        st.plotly_chart(fig_week, use_container_width=True)

    # Bottom Lists: Upcoming Expiry | Recommended Recipes | Recently Added
    col_u, col_r = st.columns([1.15, 1.0], gap="medium")

    with col_u:
        st.subheader("Upcoming Expiries & Quick Consume")
        upcoming = [it for it in active_items if it["days_remaining"] <= 5][:6]
        if not upcoming:
            st.success("No items expiring within the next 5 days.")
        else:
            for it in upcoming:
                badge = render_status_badge(it["countdown_text"], it["badge_color"], it["badge_bg"])
                r_left, r_btn = st.columns([3.2, 1.1])
                with r_left:
                    st.markdown(
                        f"**{it['name']}** · {format_quantity(it['quantity'], it['unit'])} "
                        f"· {it['storage_location']} · {it['date_type']}<br>{badge}",
                        unsafe_allow_html=True,
                    )
                with r_btn:
                    if st.button(
                        "Mark Used",
                        key=f"dash_use_{it['id']}",
                        use_container_width=True,
                    ):
                        ok, msg = consume_partial_quantity(user_id, it["id"], it["quantity"], action="consumed")
                        if ok:
                            st.toast(msg)
                            st.rerun()
                st.divider()

    with col_r:
        st.subheader("Recommended Recipes")
        non_expired_items = [
            it
            for it in active_items
            if it["days_remaining"] >= 0
            and it.get("safe_for_recipe", True)
            and it.get("expiry_status") != "Expired"
        ]
        recs = get_recommended_recipes(user_id)[:4]
        if not recs or not non_expired_items:
            st.info("Add non-expired ingredients to get personalized recipe matches.")
        else:
            for rec in recs:
                safe_urgent = [u for u in rec["urgent_ingredients"] if u.get("days_remaining", -1) >= 0]
                urgent_txt = (
                    f"Prioritizes: {', '.join(u['ingredient_name'] for u in safe_urgent[:2])}"
                    if safe_urgent
                    else f"{rec['ingredient_match_pct']:.0f}% ingredient match"
                )
                rc1, rc2 = st.columns([3, 1.2])
                with rc1:
                    st.markdown(
                        f"**{rec['name']}** ({rec['cooking_time']} min · {rec['dietary_category']})<br>"
                        f"<span style='color:#183B37; font-weight:600;'>Score {rec['recommendation_score']:.0f}/100</span> · "
                        f"<span style='color:#6B7270; font-size:0.85rem;'>{urgent_txt}</span>",
                        unsafe_allow_html=True,
                    )
                with rc2:
                    if st.button("Open", key=f"dash_rec_{rec['id']}", use_container_width=True):
                        st.session_state["selected_recipe_id"] = rec["id"]
                        st.session_state["current_page"] = "Recipe Finder"
                        st.rerun()
                st.divider()

        st.subheader("Recently Added Items")
        recent = sorted(active_items, key=lambda x: (x["date_added"], int(x["id"])), reverse=True)[:4]
        if not recent:
            st.caption("No recently added items.")
        else:
            for item in recent:
                st.markdown(
                    f"- **{item['name']}** ({format_quantity(item['quantity'], item['unit'])}) — Added {str(item['date_added'])[:10]}"
                )

    # Quick Actions Bar
    st.markdown("<div style='height:0.4rem'></div>", unsafe_allow_html=True)
    qa1, qa2, qa3, qa4 = st.columns(4)
    with qa1:
        if st.button("View Expiry Tracker", use_container_width=True, key="qa_exp"):
            st.session_state["current_page"] = "Expiry Tracker"
            st.rerun()
    with qa2:
        if st.button("Generate Meal Plan", use_container_width=True, key="qa_meal"):
            st.session_state["current_page"] = "Smart Meal Planner"
            st.rerun()
    with qa3:
        if st.button("Open Shopping List", use_container_width=True, key="qa_shop"):
            st.session_state["current_page"] = "Shopping List"
            st.rerun()
    with qa4:
        if st.button("Waste Analytics", use_container_width=True, key="qa_ana"):
            st.session_state["current_page"] = "Food Waste Analytics"
            st.rerun()
