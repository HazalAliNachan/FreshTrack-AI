"""
FreshTrack AI - Food Waste & Sustainability Analytics Page
Computes all statistics and 5 interactive Plotly charts strictly from SQLite records,
styled with the refined minimalist FreshTrack AI palette.
"""

from __future__ import annotations

from typing import Any, Dict

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from modules.analytics_engine import (
    get_category_consumption_series,
    get_consumption_history_log,
    get_expiry_status_breakdown,
    get_inventory_category_distribution,
    get_monthly_waste_trend,
    get_weekly_consumption_series,
)
from modules.auth import get_user_preferences
from modules.sustainability_engine import DOCUMENTED_ASSUMPTIONS
from utils.ui_theme import apply_plotly_theme, render_kpi_card, render_page_header


def render(user: Dict[str, Any], kpis: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    prefs = get_user_preferences(user_id)
    currency = prefs.get("currency_symbol", "₹")

    render_page_header(
        "Food Waste Analytics & Sustainability Impact",
        "All charts and figures are calculated from your actual database records. Environmental impacts are clearly labeled estimates.",
    )

    a1, a2, a3, a4, a5 = st.columns(5)
    with a1:
        render_kpi_card("Total Purchased", str(kpis["total_purchased_all_time"]), "All-time tracked items")
    with a2:
        render_kpi_card("Consumed Events", str(kpis["items_consumed_count"]), f"{kpis['consumed_kg_estimate']:.2f} kg est.", accent_color="#183B37")
    with a3:
        render_kpi_card("Discarded Events", str(kpis["items_discarded_count"]), f"{kpis['discarded_kg_estimate']:.2f} kg est.", accent_color="#991B1B")
    with a4:
        render_kpi_card("Active Expired", str(kpis["expired_items"]), "Needs review", accent_color="#92400E")
    with a5:
        render_kpi_card("Consumption Rate", f"{kpis['consumption_efficiency_pct']:.1f}%", "Consumed vs. tracked total", accent_color="#183B37")

    st.markdown("### Estimated Sustainability Impact (UN SDG 12 & SDG 13)")
    s1, s2, s3 = st.columns(3)
    with s1:
        render_kpi_card("Estimated Food Waste Avoided", f"{kpis['waste_avoided_kg_estimate']:.2f} kg", "Based on logged consumed food", featured=True)
    with s2:
        render_kpi_card("Estimated CO₂e Avoided", f"{kpis['co2_avoided_kg_estimate']:.2f} kg", "Est. ~2.5 kg CO₂e / kg food", accent_color="#183B37")
    with s3:
        render_kpi_card(
            "Estimated Value & Water Saved",
            f"{currency}{kpis['savings_currency_estimate']:,.0f}",
            f"~{kpis['water_saved_litres_estimate']:,.0f} L virtual water est.",
            accent_color="#183B37",
        )

    r1_c1, r1_c2 = st.columns(2, gap="medium")

    with r1_c1:
        st.subheader("1. Inventory Distribution")
        inv_dist = get_inventory_category_distribution(user_id)
        if inv_dist:
            fig1 = px.pie(
                pd.DataFrame(inv_dist),
                names="Category",
                values="Items",
                hole=0.5,
                color_discrete_sequence=["#183B37", "#4A8B82", "#92DE64", "#C9EEB2", "#92400E", "#6B7270"],
            )
            apply_plotly_theme(fig1, height=300)
            st.plotly_chart(fig1, use_container_width=True)
        else:
            st.info("No active inventory items yet to display distribution.")

    with r1_c2:
        st.subheader("2. Expiry Status Breakdown")
        exp_dist = get_expiry_status_breakdown(user_id)
        if exp_dist:
            fig2 = px.pie(
                pd.DataFrame(exp_dist),
                names="Status",
                values="Count",
                hole=0.58,
                color="Status",
                color_discrete_map={
                    "Expired": "#991B1B",
                    "Expires Today": "#92400E",
                    "Urgent": "#D97706",
                    "Warning": "#4A8B82",
                    "Safe": "#92DE64",
                },
                category_orders={"Status": ["Expired", "Expires Today", "Urgent", "Warning", "Safe"]},
            )
            fig2.update_traces(
                textposition="inside",
                textinfo="percent",
                insidetextorientation="horizontal",
                insidetextfont=dict(size=11),
                sort=False,
                hovertemplate="%{label}: %{value} item(s) (%{percent})<extra></extra>",
            )
            apply_plotly_theme(fig2, height=320)
            fig2.update_layout(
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
            st.plotly_chart(fig2, use_container_width=True)
        else:
            st.info("No active inventory items yet to display expiry status.")

    r2_c1, r2_c2 = st.columns(2, gap="medium")

    with r2_c1:
        st.subheader("3. Category-wise Consumption vs. Waste")
        cat_cons = get_category_consumption_series(user_id)
        if cat_cons:
            df_cc = pd.DataFrame(cat_cons)
            fig3 = go.Figure()
            fig3.add_trace(go.Bar(x=df_cc["Category"], y=df_cc["Consumed (kg est.)"], name="Consumed (kg)", marker_color="#92DE64"))
            fig3.add_trace(go.Bar(x=df_cc["Category"], y=df_cc["Discarded (kg est.)"], name="Discarded (kg)", marker_color="#991B1B"))
            apply_plotly_theme(fig3, height=300)
            fig3.update_layout(barmode="group")
            st.plotly_chart(fig3, use_container_width=True)
        else:
            st.info("Consume or discard items to see category-wise tracking.")

    with r2_c2:
        st.subheader("4. Monthly Food Waste & Consumption Trend")
        monthly = get_monthly_waste_trend(user_id)
        if monthly:
            df_m = pd.DataFrame(monthly)
            fig4 = go.Figure()
            fig4.add_trace(go.Scatter(x=df_m["Month"], y=df_m["Consumed (kg est.)"], mode="lines+markers", name="Consumed (kg)", line=dict(color="#183B37", width=3)))
            fig4.add_trace(go.Scatter(x=df_m["Month"], y=df_m["Wasted / Discarded (kg est.)"], mode="lines+markers", name="Discarded (kg)", line=dict(color="#991B1B", width=3)))
            apply_plotly_theme(fig4, height=300)
            st.plotly_chart(fig4, use_container_width=True)
        else:
            st.info("Monthly trend will appear as consumption history accumulates.")

    st.subheader("5. Weekly Consumption Pattern (Last 7 Days)")
    weekly = get_weekly_consumption_series(user_id)
    df_w = pd.DataFrame(weekly)
    fig5 = px.bar(
        df_w,
        x="Date",
        y=["Consumed (kg est.)", "Discarded (kg est.)"],
        barmode="group",
        color_discrete_map={"Consumed (kg est.)": "#92DE64", "Discarded (kg est.)": "#991B1B"},
    )
    apply_plotly_theme(fig5, height=290)
    st.plotly_chart(fig5, use_container_width=True)

    with st.expander("Methodology & Documented Estimation Assumptions", expanded=False):
        for note in DOCUMENTED_ASSUMPTIONS:
            st.markdown(f"- {note}")

    st.subheader("Recent Consumption & Disposal Audit Log")
    logs = get_consumption_history_log(user_id, limit=25)
    if logs:
        df_log = pd.DataFrame(logs)[
            ["action_date", "food_name", "category", "quantity", "unit", "estimated_weight_kg", "action", "notes"]
        ]
        df_log.columns = ["Date", "Food", "Category", "Qty", "Unit", "Est. kg", "Action", "Notes"]
        st.dataframe(df_log, use_container_width=True, hide_index=True)
    else:
        st.caption("No consumption or disposal events logged yet.")
