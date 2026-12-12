"""
FreshTrack AI - About FreshTrack AI Page
Mission, UN SDG alignment, food safety policy, transparent scoring formula, and architecture.
"""

from __future__ import annotations

from typing import Any, Dict

import streamlit as st

from utils.ui_theme import render_page_header


def render(user: Dict[str, Any]) -> None:
    render_page_header(
        "About FreshTrack AI",
        "Smart Food Expiry Tracker and Intelligent Recipe Recommendation System — Track Smarter. Cook Better. Waste Less.",
    )

    c1, c2 = st.columns(2, gap="medium")
    with c1:
        st.markdown(
            """
            <div class="ft-card">
                <h4 style="margin-top:0;">Project Mission</h4>
                <p style="font-size:0.92rem; line-height:1.6; color:#6B7270;">
                    Household kitchens lose significant edible food each week because perishables are forgotten
                    at the back of the refrigerator and meal planning happens independently of pantry expiry dates.
                    <strong>FreshTrack AI</strong> unifies expiry tracking, food-safety awareness, intelligent recipe
                    matching, weekly meal planning, and waste analytics in one offline-capable Python application.
                </p>
            </div>
            """,
            unsafe_allow_html=True,
        )

    with c2:
        st.markdown(
            """
            <div class="ft-card">
                <h4 style="margin-top:0;">UN Sustainable Development Goals Alignment</h4>
                <ul style="font-size:0.92rem; line-height:1.6; color:#6B7270; padding-left:1.1rem;">
                    <li><strong>UN SDG 12 (Responsible Consumption &amp; Production):</strong> Supports Target 12.3 by helping households monitor perishables and reduce avoidable kitchen waste.</li>
                    <li><strong>UN SDG 2 (Zero Hunger):</strong> Promotes efficient food utilization and thoughtful meal planning.</li>
                    <li><strong>UN SDG 13 (Climate Action):</strong> Helps curb methane and upstream emissions associated with discarded food.</li>
                </ul>
            </div>
            """,
            unsafe_allow_html=True,
        )

    st.markdown(
        """
        <div class="ft-card">
            <h4 style="margin-top:0;">Transparent Intelligent Recipe Scoring Formula</h4>
            <p style="font-size:0.92rem; color:#6B7270;">
                Every recipe is evaluated dynamically against your active, non-expired inventory and normalized to a <strong>0–100</strong> score:
            </p>
            <p style="font-family:monospace; background:#DDF7CB; padding:0.75rem 1rem; border-radius:8px; color:#183B37;">
                Recommendation Score = (50% × Ingredient Availability &amp; Quantity Match) + (30% × Expiry Urgency) + (20% × Dietary Match)
            </p>
            <p style="font-size:0.88rem; color:#6B7270; margin-bottom:0;">
                <strong>Food Safety Safeguard:</strong> Items past their <em>Use-By</em> or <em>Best-Before</em> date are strictly excluded
                from automatic recipe recommendations. Use-By expired items trigger a clear discard-safety notice.
            </p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    st.markdown(
        """
        <div class="ft-card">
            <h4 style="margin-top:0;">Technical Architecture</h4>
            <ul style="font-size:0.9rem; line-height:1.65; color:#6B7270; padding-left:1.1rem;">
                <li><strong>Frontend &amp; State:</strong> Python Streamlit with custom lime &amp; deep-forest SaaS styling.</li>
                <li><strong>Database:</strong> Persistent SQLite with 10 normalized tables, foreign keys, indexes, and parameterized queries.</li>
                <li><strong>Security:</strong> Salted PBKDF2-HMAC-SHA256 password hashing (200,000 iterations) and strict user-ID data isolation.</li>
                <li><strong>Analytics &amp; ML:</strong> Pandas, NumPy, interactive Plotly visualizations, and optional scikit-learn TF-IDF search ranking.</li>
            </ul>
        </div>
        """,
        unsafe_allow_html=True,
    )
