"""
FreshTrack AI - Minimalist Commercial SaaS UI Theme & Shared Components
Refined Lime & Deep Forest Palette:
  Canvas Background: #F4F6F4
  Card Surface: #FFFFFF (Border: #E4E8E5)
  Secondary Pill / Control Surface: #ECEFED
  Primary Dark Accent: #183B37 (Hover: #122E2A)
  Primary Vibrant Lime Accent: #92DE64 / #8CE05A
  Secondary Chart Accent: #4A8B82 / #C9EEB2
  Light Lime Tint: #DDF7CB
  Typography: #111815 (Primary), #6B7270 (Secondary), #949C99 (Muted)
"""

from __future__ import annotations

import html
from datetime import datetime
from pathlib import Path
from typing import Any, Dict

import streamlit as st

from utils.helpers import image_to_base64

BASE_DIR = Path(__file__).resolve().parent.parent
LOGO_PATH = BASE_DIR / "assets" / "logo.png"


def get_time_greeting(full_name: str = "Kitchen") -> str:
    """Return a clean time-of-day greeting for the dashboard header."""
    hour = datetime.now().hour
    first = (full_name or "Kitchen").strip().split()[0]
    if hour < 12:
        return f"Good morning, {first}"
    if hour < 17:
        return f"Good afternoon, {first}"
    return f"Good evening, {first}"


def apply_plotly_theme(fig: Any, height: int = 290, show_legend: bool = True) -> Any:
    """Apply consistent FreshTrack AI minimalist styling to Plotly charts."""
    fig.update_layout(
        paper_bgcolor="#FFFFFF",
        plot_bgcolor="#FFFFFF",
        font=dict(family="Inter, -apple-system, BlinkMacSystemFont, sans-serif", color="#111815", size=12),
        margin=dict(l=16, r=16, t=18, b=16),
        height=height,
        showlegend=show_legend,
        hoverlabel=dict(bgcolor="#183B37", font_color="#FFFFFF", font_size=12),
    )
    fig.update_xaxes(showgrid=False, linecolor="#E4E8E5", tickfont=dict(color="#6B7270", size=11))
    fig.update_yaxes(gridcolor="#ECEFED", zerolinecolor="#E4E8E5", tickfont=dict(color="#6B7270", size=11))
    return fig


def inject_custom_css() -> None:
    """Apply cohesive minimalist commercial SaaS styling across all Streamlit pages."""
    st.markdown(
        """
        <style>
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

        html, body, [class*="css"] {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
            color: #111815;
        }
        h1, h2, h3, h4, .ft-display {
            font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif !important;
            color: #111815;
            letter-spacing: -0.02em;
        }
        .stApp {
            background-color: #F4F6F4;
        }
        section[data-testid="stSidebar"] {
            background-color: #FFFFFF;
            border-right: 1px solid #E4E8E5;
        }
        section[data-testid="stSidebar"] * {
            color: #111815;
        }
        @keyframes ftFadeUp {
            from {
                opacity: 0;
                transform: translateY(8px);
            }
            to {
                opacity: 1;
                transform: translateY(0);
            }
        }
        @keyframes ftCardIn {
            from {
                opacity: 0;
                transform: translateY(8px) scale(0.985);
            }
            to {
                opacity: 1;
                transform: translateY(0) scale(1);
            }
        }
        @keyframes ftModalIn {
            from {
                opacity: 0;
                transform: scale(0.95) translateY(6px);
            }
            to {
                opacity: 1;
                transform: scale(1) translateY(0);
            }
        }

        section[data-testid="stSidebar"] .stButton > button {
            width: 100%;
            text-align: left;
            justify-content: flex-start;
            background: #ECEFED;
            color: #111815;
            border: 1px solid transparent;
            border-radius: 10px;
            padding: 0.48rem 0.85rem;
            font-size: 0.84rem;
            font-weight: 500;
            transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 160ms ease, color 160ms ease, box-shadow 180ms ease;
        }
        section[data-testid="stSidebar"] .stButton > button:hover {
            background: #DDE3DF;
            color: #111815;
            transform: translateX(2px) scale(1.012);
        }
        section[data-testid="stSidebar"] .stButton > button:active {
            transform: scale(0.96);
            transition-duration: 90ms;
        }
        section[data-testid="stSidebar"] button[kind="primary"] {
            background: #183B37 !important;
            color: #FFFFFF !important;
            font-weight: 600 !important;
            border-color: #183B37 !important;
        }
        section[data-testid="stSidebar"] button[kind="primary"] * {
            color: #FFFFFF !important;
        }

        .ft-card {
            background: #FFFFFF;
            border-radius: 16px;
            padding: 1.15rem 1.25rem;
            border: 1px solid #E4E8E5;
            box-shadow: 0 2px 10px rgba(17, 24, 21, 0.035);
            margin-bottom: 0.9rem;
            animation: ftCardIn 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
            transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 200ms ease, border-color 180ms ease;
        }
        .ft-card-interactive:hover {
            transform: translateY(-3px);
            border-color: #DDE3DF;
            box-shadow: 0 10px 24px rgba(17, 24, 21, 0.08);
        }
        .ft-kpi {
            background: #FFFFFF;
            border-radius: 16px;
            padding: 1rem 1.1rem;
            border: 1px solid #E4E8E5;
            box-shadow: 0 2px 10px rgba(17, 24, 21, 0.035);
            animation: ftCardIn 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
            transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 200ms ease, border-color 180ms ease;
        }
        .ft-kpi:hover {
            transform: translateY(-3px) scale(1.01);
            border-color: #DDE3DF;
            box-shadow: 0 8px 20px rgba(17, 24, 21, 0.07);
        }
        .ft-kpi-featured {
            background: linear-gradient(135deg, #92DE64 0%, #8CE05A 100%);
            border-color: #82D452;
        }
        .ft-kpi-featured .ft-kpi-label,
        .ft-kpi-featured .ft-kpi-value,
        .ft-kpi-featured .ft-kpi-sub {
            color: #111815 !important;
        }
        .ft-kpi-label {
            font-size: 0.76rem;
            color: #6B7270;
            font-weight: 600;
            margin-bottom: 0.35rem;
        }
        .ft-kpi-value {
            font-size: 1.6rem;
            font-weight: 700;
            color: #111815;
            line-height: 1.15;
            font-variant-numeric: tabular-nums;
        }
        .ft-kpi-sub {
            font-size: 0.74rem;
            color: #6B7270;
            margin-top: 0.25rem;
        }
        .ft-badge {
            display: inline-block;
            padding: 0.18rem 0.6rem;
            border-radius: 8px;
            font-size: 0.74rem;
            font-weight: 600;
            line-height: 1.3;
            transition: transform 180ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 200ms ease, color 200ms ease;
        }
        .ft-badge:hover {
            transform: scale(1.04);
        }
        .ft-safety-box {
            background: #FEF3C7;
            border: 1px solid rgba(146, 64, 14, 0.2);
            border-radius: 14px;
            padding: 0.85rem 1rem;
            color: #92400E;
            font-size: 0.85rem;
            margin-bottom: 1rem;
            animation: ftFadeUp 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .ft-demo-banner {
            background: #DDF7CB;
            border: 1px solid #92DE64;
            border-radius: 14px;
            padding: 0.7rem 1rem;
            color: #183B37;
            font-size: 0.85rem;
            margin-bottom: 1rem;
            animation: ftFadeUp 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .stButton > button {
            transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 160ms ease, border-color 160ms ease, box-shadow 180ms ease;
        }
        .stButton > button:hover {
            transform: translateY(-1px) scale(1.02);
            box-shadow: 0 3px 10px rgba(24, 59, 55, 0.08);
        }
        .stButton > button:active {
            transform: translateY(0) scale(0.95);
            transition-duration: 90ms;
            box-shadow: none;
        }
        .stButton > button[kind="primary"] {
            background-color: #183B37;
            border-color: #183B37;
            color: #FFFFFF;
            border-radius: 10px;
            font-weight: 600;
        }
        .stButton > button[kind="primary"]:hover {
            background-color: #122E2A;
            border-color: #122E2A;
        }
        .stButton > button[kind="secondary"] {
            border-radius: 10px;
            border-color: #DDE3DF;
            color: #111815;
            background-color: #FFFFFF;
        }
        .stButton > button[kind="secondary"]:hover {
            background-color: #ECEFED;
            border-color: #DDE3DF;
        }
        div[data-testid="stMetric"] {
            background: #FFFFFF;
            padding: 0.85rem 1rem;
            border-radius: 14px;
            border: 1px solid #E4E8E5;
            box-shadow: 0 2px 8px rgba(17, 24, 21, 0.035);
            animation: ftCardIn 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
            transition: transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 200ms ease;
        }
        div[data-testid="stMetric"]:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 16px rgba(17, 24, 21, 0.06);
        }
        div[data-testid="stDialog"] > div {
            animation: ftModalIn 220ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }
        .block-container {
            padding-top: 1.6rem;
            padding-bottom: 2.5rem;
            animation: ftFadeUp 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
        }

        @media (prefers-reduced-motion: reduce) {
            *, *::before, *::after {
                animation: none !important;
                transition: none !important;
            }
        }
        </style>
        """,
        unsafe_allow_html=True,
    )


def render_page_header(title: str, subtitle: str = "") -> None:
    safe_title = html.escape(title)
    safe_sub = html.escape(subtitle)
    st.markdown(
        f"""
        <div style="margin-bottom: 1.15rem;">
            <h2 style="margin:0; font-size: 1.65rem; font-weight: 700; color:#111815;">{safe_title}</h2>
            {"<p style='margin:0.25rem 0 0 0; color:#6B7270; font-size:0.92rem;'>" + safe_sub + "</p>" if safe_sub else ""}
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_kpi_card(
    label: str,
    value: str,
    subtitle: str = "",
    accent_color: str = "#111815",
    featured: bool = False,
) -> None:
    cls = "ft-kpi ft-kpi-featured" if featured else "ft-kpi"
    st.markdown(
        f"""
        <div class="{cls}">
            <div class="ft-kpi-label">{html.escape(label)}</div>
            <div class="ft-kpi-value" style="color:{accent_color};">{html.escape(value)}</div>
            {"<div class='ft-kpi-sub'>" + html.escape(subtitle) + "</div>" if subtitle else ""}
        </div>
        """,
        unsafe_allow_html=True,
    )


def render_status_badge(status_label: str, color: str, bg: str) -> str:
    return (
        f'<span class="ft-badge" style="color:{color}; background-color:{bg};">'
        f"{html.escape(status_label)}</span>"
    )


def render_sidebar_brand() -> None:
    if LOGO_PATH.exists():
        b64 = image_to_base64(LOGO_PATH)
        st.sidebar.markdown(
            f"""
            <div style="display:flex; align-items:center; gap:0.75rem; padding: 0.35rem 0.25rem 0.9rem 0.25rem; border-bottom: 1px solid #E4E8E5; margin-bottom: 0.75rem;">
                <img src="data:image/png;base64,{b64}" alt="FreshTrack AI Logo"
                     style="width:42px; height:42px; border-radius:10px; object-fit:cover; background:#ECEFED;" />
                <div>
                    <div style="font-weight:700; font-size:1.05rem; color:#111815; line-height:1.15;">
                        FreshTrack AI
                    </div>
                    <div style="font-size:0.72rem; color:#6B7270; margin-top:2px;">
                        Track Smarter. Waste Less.
                    </div>
                </div>
            </div>
            """,
            unsafe_allow_html=True,
        )
    else:
        st.sidebar.markdown("### FreshTrack AI")
        st.sidebar.caption("Track Smarter. Cook Better. Waste Less.")


def render_demo_notice_if_applicable(user: Dict[str, Any]) -> None:
    if user.get("is_demo"):
        st.markdown(
            """
            <div class="ft-demo-banner">
                <strong>Sample Kitchen Active:</strong> You are viewing starter pantry items.
                Add or edit items anytime to manage your personal inventory.
            </div>
            """,
            unsafe_allow_html=True,
        )
