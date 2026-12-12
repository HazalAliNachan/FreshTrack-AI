"""
FreshTrack AI - Real Database-Backed Food Waste & Consumption Analytics Engine
Computes all dashboard KPIs and chart datasets directly from SQLite tables.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List

from database.db import db_session
from modules.expiry_engine import get_user_inventory
from modules.sustainability_engine import calculate_sustainability_estimates


def get_dashboard_kpis(
    user_id: int,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> Dict[str, Any]:
    """Calculate all real-time KPIs for the user's dashboard and analytics views."""
    ref_today = today or date.today()
    active_items = get_user_inventory(user_id, status="active", today=ref_today, db_path=db_path)

    total_active = len(active_items)
    expiring_today = sum(1 for it in active_items if it["days_remaining"] == 0)
    expiring_within_3 = sum(1 for it in active_items if 0 <= it["days_remaining"] <= 3)
    urgent_tomorrow = sum(1 for it in active_items if it["days_remaining"] == 1)
    expired_active = sum(1 for it in active_items if it["days_remaining"] < 0)

    with db_session(db_path) as conn:
        total_purchased = conn.execute(
            "SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ?", (user_id,)
        ).fetchone()["cnt"]

        discarded_items_count = conn.execute(
            "SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ? AND status = 'discarded'",
            (user_id,),
        ).fetchone()["cnt"]

        hist_rows = conn.execute(
            "SELECT * FROM consumption_history WHERE user_id = ?", (user_id,)
        ).fetchall()

    consumed_events = [dict(r) for r in hist_rows if r["action"] in ("consumed", "cooked_recipe")]
    discarded_events = [dict(r) for r in hist_rows if r["action"] == "discarded"]

    consumed_kg = round(sum(float(r["estimated_weight_kg"]) for r in consumed_events), 2)
    discarded_kg = round(sum(float(r["estimated_weight_kg"]) for r in discarded_events), 2)

    # Sustainability estimates strictly derived from tracked consumption events
    sustainability = calculate_sustainability_estimates(consumed_kg, discarded_kg)

    return {
        "total_food_items": total_active,
        "total_purchased_all_time": int(total_purchased),
        "expiring_today": expiring_today,
        "expiring_tomorrow": urgent_tomorrow,
        "expiring_within_3_days": expiring_within_3,
        "expired_items": expired_active,
        "items_consumed_count": len(consumed_events),
        "items_discarded_count": max(len(discarded_events), int(discarded_items_count)),
        "consumed_kg_estimate": consumed_kg,
        "discarded_kg_estimate": discarded_kg,
        "waste_avoided_kg_estimate": sustainability["estimated_waste_avoided_kg"],
        "co2_avoided_kg_estimate": sustainability["estimated_co2_avoided_kg"],
        "water_saved_litres_estimate": sustainability["estimated_water_saved_litres"],
        "savings_currency_estimate": sustainability["estimated_money_saved"],
        "consumption_efficiency_pct": sustainability["consumption_rate_pct"],
    }


def get_inventory_category_distribution(
    user_id: int,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    active_items = get_user_inventory(user_id, status="active", db_path=db_path)
    counts: Dict[str, int] = defaultdict(int)
    for it in active_items:
        counts[it["category"]] += 1
    return [
        {"Category": cat, "Items": cnt}
        for cat, cnt in sorted(counts.items(), key=lambda kv: -kv[1])
    ]


def get_expiry_status_breakdown(
    user_id: int,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    active_items = get_user_inventory(user_id, status="active", today=today, db_path=db_path)
    order = ["Expired", "Expires Today", "Urgent", "Warning", "Safe"]
    counts: Dict[str, int] = {status: 0 for status in order}
    for it in active_items:
        counts[it["expiry_status"]] = counts.get(it["expiry_status"], 0) + 1
    return [{"Status": s, "Count": counts[s]} for s in order if counts[s] > 0]


def get_weekly_consumption_series(
    user_id: int,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    ref_today = today or date.today()
    start_day = ref_today - timedelta(days=6)

    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT action_date, action, SUM(estimated_weight_kg) AS total_kg, COUNT(*) AS events
            FROM consumption_history
            WHERE user_id = ? AND action_date BETWEEN ? AND ?
            GROUP BY action_date, action
            """,
            (user_id, start_day.isoformat(), ref_today.isoformat()),
        ).fetchall()

    by_day: Dict[str, Dict[str, float]] = {}
    for offset in range(7):
        d = (start_day + timedelta(days=offset)).isoformat()
        by_day[d] = {"consumed_kg": 0.0, "discarded_kg": 0.0}

    for r in rows:
        d = str(r["action_date"])[:10]
        if d in by_day:
            if r["action"] in ("consumed", "cooked_recipe"):
                by_day[d]["consumed_kg"] += float(r["total_kg"] or 0.0)
            elif r["action"] == "discarded":
                by_day[d]["discarded_kg"] += float(r["total_kg"] or 0.0)

    series: List[Dict[str, Any]] = []
    for d_iso, vals in by_day.items():
        dt = date.fromisoformat(d_iso)
        series.append(
            {
                "Date": dt.strftime("%a %d"),
                "ISO_Date": d_iso,
                "Consumed (kg est.)": round(vals["consumed_kg"], 2),
                "Discarded (kg est.)": round(vals["discarded_kg"], 2),
            }
        )
    return series


def get_category_consumption_series(
    user_id: int,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT category,
                   SUM(CASE WHEN action IN ('consumed', 'cooked_recipe') THEN estimated_weight_kg ELSE 0 END) AS consumed_kg,
                   SUM(CASE WHEN action = 'discarded' THEN estimated_weight_kg ELSE 0 END) AS discarded_kg,
                   SUM(CASE WHEN action IN ('consumed', 'cooked_recipe') THEN 1 ELSE 0 END) AS consumed_count,
                   SUM(CASE WHEN action = 'discarded' THEN 1 ELSE 0 END) AS discarded_count
            FROM consumption_history
            WHERE user_id = ?
            GROUP BY category
            ORDER BY consumed_kg DESC
            """,
            (user_id,),
        ).fetchall()

    return [
        {
            "Category": r["category"],
            "Consumed (kg est.)": round(float(r["consumed_kg"] or 0.0), 2),
            "Discarded (kg est.)": round(float(r["discarded_kg"] or 0.0), 2),
            "Consumed Events": int(r["consumed_count"] or 0),
            "Discarded Events": int(r["discarded_count"] or 0),
        }
        for r in rows
    ]


def get_monthly_waste_trend(
    user_id: int,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT strftime('%Y-%m', action_date) AS month_key,
                   SUM(CASE WHEN action IN ('consumed', 'cooked_recipe') THEN estimated_weight_kg ELSE 0 END) AS consumed_kg,
                   SUM(CASE WHEN action = 'discarded' THEN estimated_weight_kg ELSE 0 END) AS discarded_kg
            FROM consumption_history
            WHERE user_id = ?
            GROUP BY month_key
            ORDER BY month_key ASC
            """,
            (user_id,),
        ).fetchall()

    return [
        {
            "Month": r["month_key"],
            "Consumed (kg est.)": round(float(r["consumed_kg"] or 0.0), 2),
            "Wasted / Discarded (kg est.)": round(float(r["discarded_kg"] or 0.0), 2),
        }
        for r in rows
    ]


def get_consumption_history_log(
    user_id: int,
    limit: int = 50,
    db_path: Path | str | None = None,
) -> List[Dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            """
            SELECT * FROM consumption_history
            WHERE user_id = ?
            ORDER BY action_date DESC, id DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
    return [dict(r) for r in rows]
