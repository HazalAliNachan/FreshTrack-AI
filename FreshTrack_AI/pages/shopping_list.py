"""
FreshTrack AI - Smart Shopping List Page
Minimalist shopping list with Shopping Progress Bar, duplicate-purchase inventory warning,
quantity/cost editing, purchase toggles, and category organization.
"""

from __future__ import annotations

from typing import Any, Dict

import streamlit as st

from modules.auth import get_user_preferences
from modules.shopping_engine import (
    add_shopping_item,
    check_inventory_sufficiency,
    clear_purchased_items,
    delete_shopping_item,
    get_shopping_list,
    toggle_shopping_purchased,
    update_shopping_item,
)
from utils.helpers import format_quantity
from utils.ui_theme import render_page_header
from utils.validators import FOOD_CATEGORIES, QUANTITY_UNITS


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    prefs = get_user_preferences(user_id)
    currency = prefs.get("currency_symbol", "₹")

    render_page_header(
        "Smart Shopping List",
        "Manage grocery purchases with live duplicate-stock warnings and progress tracking.",
    )

    with st.container():
        st.subheader("Add Grocery Item")
        c1, c2, c3, c4, c5 = st.columns([2.2, 1.3, 1.0, 1.1, 1.1])
        with c1:
            item_name = st.text_input("Product Name", placeholder="e.g., Tomatoes, Milk, Lentils", key="shop_name_in")
        with c2:
            item_cat = st.selectbox("Category", FOOD_CATEGORIES, key="shop_cat_in")
        with c3:
            item_qty = st.number_input("Quantity", min_value=0.1, value=1.0, step=0.5, key="shop_qty_in")
        with c4:
            item_unit = st.selectbox("Unit", QUANTITY_UNITS, key="shop_unit_in")
        with c5:
            item_cost = st.number_input(f"Est. Cost ({currency})", min_value=0.0, value=0.0, step=10.0, key="shop_cost_in")

        dup_check = (
            check_inventory_sufficiency(user_id, item_name, item_qty, item_unit)
            if item_name.strip()
            else {"has_existing": False}
        )
        if dup_check.get("has_existing"):
            if dup_check.get("is_sufficient"):
                st.warning(f"Duplicate Purchase Alert: {dup_check['warning']}")
            else:
                st.info(f"Inventory Check: {dup_check['warning']}")

        btn_label = "Add Anyway to Shopping List" if dup_check.get("is_sufficient") else "Add to Shopping List"
        if st.button(btn_label, type="primary", key="shop_add_btn"):
            ok, msg, _ = add_shopping_item(
                user_id=user_id,
                item_name=item_name,
                category=item_cat,
                quantity=item_qty,
                unit=item_unit,
                estimated_cost=item_cost,
                source="manual",
            )
            if ok:
                st.toast(msg)
                st.rerun()
            else:
                st.error(msg)

    st.divider()

    items = get_shopping_list(user_id, include_purchased=True)
    if not items:
        st.info("Your shopping list is empty. Add items above or import missing ingredients from Recipe Finder.")
        return

    pending = [i for i in items if not i["is_purchased"]]
    purchased = [i for i in items if i["is_purchased"]]
    total_est_cost = sum(float(i["estimated_cost"]) for i in pending)
    progress_ratio = len(purchased) / max(len(items), 1)

    st.progress(
        progress_ratio,
        text=f"Shopping Progress: {len(purchased)} of {len(items)} purchased ({round(progress_ratio * 100)}%)",
    )

    m1, m2, m3 = st.columns(3)
    m1.metric("Items to Buy", str(len(pending)))
    m2.metric("Purchased", str(len(purchased)))
    m3.metric("Estimated Pending Cost", f"{currency}{total_est_cost:,.2f}")

    st.subheader("To Buy")
    if not pending:
        st.success("All items on your shopping list are marked purchased!")
    else:
        for it in pending:
            r1, r2, r3, r4 = st.columns([2.6, 1.5, 1.2, 1.2])
            with r1:
                st.markdown(
                    f"**{it['item_name']}** · {format_quantity(it['quantity'], it['unit'])} "
                    f"· `{it['category']}`"
                    + (f" · Est. {currency}{it['estimated_cost']:.2f}" if float(it["estimated_cost"]) > 0 else "")
                )
                st.caption(f"Source: {it['source']}")
            with r2:
                if st.button("Mark Purchased", key=f"shop_buy_{it['id']}", type="primary", use_container_width=True):
                    ok, msg = toggle_shopping_purchased(user_id, it["id"], True)
                    if ok:
                        st.toast(msg)
                        st.rerun()
            with r3:
                if st.button("Edit", key=f"shop_edit_btn_{it['id']}", use_container_width=True):
                    curr = st.session_state.get("edit_shop_id")
                    st.session_state["edit_shop_id"] = None if curr == it["id"] else it["id"]
            with r4:
                if st.button("Delete", key=f"shop_del_{it['id']}", use_container_width=True):
                    ok, msg = delete_shopping_item(user_id, it["id"])
                    if ok:
                        st.toast(msg)
                        st.rerun()

            if st.session_state.get("edit_shop_id") == it["id"]:
                with st.form(f"shop_edit_form_{it['id']}"):
                    ec1, ec2, ec3 = st.columns(3)
                    with ec1:
                        nq = st.number_input("Quantity", min_value=0.1, value=float(it["quantity"]), step=0.5)
                    with ec2:
                        nc = st.number_input(f"Est. Cost ({currency})", min_value=0.0, value=float(it["estimated_cost"]), step=5.0)
                    with ec3:
                        ncat = st.selectbox(
                            "Category",
                            FOOD_CATEGORIES,
                            index=FOOD_CATEGORIES.index(it["category"]) if it["category"] in FOOD_CATEGORIES else 0,
                        )
                    if st.form_submit_button("Save Update", type="primary"):
                        ok, msg = update_shopping_item(user_id, it["id"], nq, nc, ncat)
                        if ok:
                            st.session_state["edit_shop_id"] = None
                            st.toast(msg)
                            st.rerun()
                        else:
                            st.error(msg)
            st.divider()

    if purchased:
        h_left, h_right = st.columns([3, 1])
        with h_left:
            st.subheader(f"Purchased ({len(purchased)})")
        with h_right:
            if st.button("Clear Purchased", use_container_width=True):
                cleared = clear_purchased_items(user_id)
                st.toast(f"Cleared {cleared} purchased item(s).")
                st.rerun()

        for it in purchased:
            p1, p2, p3 = st.columns([3.5, 1.2, 1.0])
            with p1:
                st.markdown(f"~~{it['item_name']}~~ · {format_quantity(it['quantity'], it['unit'])}")
            with p2:
                if st.button("Restore", key=f"shop_unbuy_{it['id']}", use_container_width=True):
                    toggle_shopping_purchased(user_id, it["id"], False)
                    st.rerun()
            with p3:
                if st.button("Remove", key=f"shop_pdel_{it['id']}", use_container_width=True):
                    delete_shopping_item(user_id, it["id"])
                    st.rerun()
