"""
FreshTrack AI - My Food Inventory Page
Supports Grid & List views, search, filter, sort, edit, confirmation-protected delete,
and partial consume/discard actions.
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
from modules.expiry_engine import (
    consume_partial_quantity,
    delete_food_item,
    get_user_inventory,
    update_food_item,
)
from modules.notification_engine import sync_notifications_for_user
from utils.helpers import format_quantity, render_smart_image
from utils.ui_theme import render_demo_notice_if_applicable, render_page_header, render_status_badge
from utils.validators import (
    DATE_TYPES,
    FOOD_CATEGORIES,
    QUANTITY_UNITS,
    STORAGE_LOCATIONS,
    parse_iso_date,
)


@st.dialog("Confirm Food Deletion")
def _confirm_delete_dialog(user_id: int, item: Dict[str, Any]) -> None:
    st.write(
        f"Permanently delete **{item['name']}** ({format_quantity(item['quantity'], item['unit'])}) "
        "from your inventory?"
    )
    c1, c2 = st.columns(2)
    with c1:
        if st.button("Cancel", use_container_width=True):
            st.rerun()
    with c2:
        if st.button("Delete Item", type="primary", use_container_width=True):
            ok, msg = delete_food_item(user_id, item["id"])
            if ok:
                st.toast(msg)
            else:
                st.error(msg)
            st.rerun()


@st.dialog("Clear Active Inventory")
def _confirm_clear_dialog(user_id: int) -> None:
    st.write("Remove all active food items from your inventory so you can start empty or reload sample groceries anytime?")
    c1, c2 = st.columns(2)
    with c1:
        if st.button("Cancel", use_container_width=True, key="inv_clear_cancel"):
            st.rerun()
    with c2:
        if st.button("Clear Inventory", type="primary", use_container_width=True, key="inv_clear_confirm"):
            removed = clear_user_inventory(user_id)
            sync_notifications_for_user(user_id)
            st.toast(f"Cleared {removed} active item(s) from inventory.")
            st.rerun()


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "My Food Inventory",
        "Search, switch between grid and list views, update quantities, or log consumption.",
    )
    render_demo_notice_if_applicable(user)

    # Filter & Search Toolbar
    f1, f2, f3, f4, f5 = st.columns([2.2, 1.3, 1.3, 1.3, 1.4])
    with f1:
        search = st.text_input("Search inventory", placeholder="Search milk, spinach, paneer...")
    with f2:
        cat_filter = st.selectbox("Category", ["All"] + FOOD_CATEGORIES)
    with f3:
        loc_filter = st.selectbox("Storage", ["All"] + STORAGE_LOCATIONS)
    with f4:
        exp_filter = st.selectbox(
            "Expiry Status",
            ["All", "Expired", "Expires Today", "Urgent", "Warning", "Safe"],
        )
    with f5:
        sort_choice = st.selectbox(
            "Sort by",
            [
                ("expiry_asc", "Nearest Expiry"),
                ("expiry_desc", "Furthest Expiry"),
                ("name_asc", "Name (A–Z)"),
                ("recent", "Recently Added"),
            ],
            format_func=lambda x: x[1],
        )[0]

    items = get_user_inventory(
        user_id=user_id,
        status="active",
        search_query=search,
        category=cat_filter,
        storage_location=loc_filter,
        expiry_filter=exp_filter,
        sort_by=sort_choice,
    )

    top_left, top_mid, top_sample, top_reset, top_clear, top_right = st.columns([1.8, 1.0, 1.1, 1.0, 1.0, 1.0])
    with top_left:
        st.caption(f"Showing {len(items)} active food item(s) in your pantry.")
    with top_mid:
        view_mode = st.radio(
            "View",
            ["List", "Grid"],
            horizontal=True,
            label_visibility="collapsed",
        )
    with top_sample:
        if st.button("Load Sample", use_container_width=True, key="inv_load_sample"):
            with db_session() as conn:
                added = seed_demo_pantry_for_user(conn, user_id, mark_demo=True)
            sync_notifications_for_user(user_id)
            st.toast(
                f"Loaded {added} starter groceries."
                if added > 0
                else "All 16 sample groceries are already stocked and refreshed."
            )
            st.rerun()
    with top_reset:
        if st.button("Reset Sample", use_container_width=True, key="inv_reset_sample"):
            count = reset_sample_inventory(user_id)
            sync_notifications_for_user(user_id)
            st.toast(f"Reset inventory to {count} sample groceries.")
            st.rerun()
    with top_clear:
        if st.button("Clear All", use_container_width=True, key="inv_clear_all"):
            _confirm_clear_dialog(user_id)
    with top_right:
        if st.button("+ Add Food", type="primary", use_container_width=True):
            st.session_state["current_page"] = "Add Food"
            st.rerun()

    if not items:
        st.info("No matching food items found. Add items from 'Add Food', load sample groceries, or clear your filters.")
        eb1, eb2 = st.columns(2)
        with eb1:
            if st.button("Load Sample Groceries", key="inv_empty_load_sample", use_container_width=True):
                with db_session() as conn:
                    added = seed_demo_pantry_for_user(conn, user_id, mark_demo=True)
                sync_notifications_for_user(user_id)
                st.toast(f"Loaded {added} starter groceries.")
                st.rerun()
        with eb2:
            if st.button("+ Add First Food Item", key="inv_empty_add", type="primary", use_container_width=True):
                st.session_state["current_page"] = "Add Food"
                st.rerun()
        return

    if view_mode == "Grid":
        for row_idx in range(0, len(items), 3):
            cols = st.columns(3, gap="medium")
            for col_idx, item in enumerate(items[row_idx : row_idx + 3]):
                with cols[col_idx]:
                    render_smart_image(
                        st,
                        item.get("image_path", ""),
                        item["name"],
                        item.get("category", ""),
                        kind="food",
                        height_px=130,
                    )
                    badge_html = render_status_badge(
                        f"{item['expiry_status']} · {item['countdown_text']}",
                        item["badge_color"],
                        item["badge_bg"],
                    )
                    st.markdown(
                        f"""
                        <div class="ft-card ft-card-interactive" style="margin-top:0.35rem;">
                            <div style="font-size:0.74rem; color:#6B7270; font-weight:600;">{item['category']} · {item['storage_location']}</div>
                            <div style="font-size:1.05rem; font-weight:700; color:#111815; margin:0.2rem 0;">{item['name']}</div>
                            <div style="font-size:0.84rem; color:#6B7270; margin-bottom:0.45rem;">{format_quantity(item['quantity'], item['unit'])} · {item['date_type']} {item['expiry_date']}</div>
                            {badge_html}
                        </div>
                        """,
                        unsafe_allow_html=True,
                    )
                    g1, g2, g3 = st.columns(3)
                    with g1:
                        if st.button("Use", key=f"grid_use_{item['id']}", use_container_width=True):
                            ok, msg = consume_partial_quantity(user_id, item["id"], item["quantity"], action="consumed")
                            if ok:
                                st.toast(msg)
                                st.rerun()
                    with g2:
                        if st.button("Edit", key=f"grid_edit_{item['id']}", use_container_width=True):
                            curr = st.session_state.get("editing_item_id")
                            st.session_state["editing_item_id"] = None if curr == item["id"] else item["id"]
                    with g3:
                        if st.button("Delete", key=f"grid_del_{item['id']}", use_container_width=True):
                            _confirm_delete_dialog(user_id, item)

                    if st.session_state.get("editing_item_id") == item["id"]:
                        _render_inline_edit_form(user_id, item)
        return

    for item in items:
        badge_html = render_status_badge(
            f"{item['expiry_status']} · {item['countdown_text']}",
            item["badge_color"],
            item["badge_bg"],
        )
        with st.container():
            c_main, c_actions = st.columns([3.4, 2.2], gap="medium")
            with c_main:
                img_col, info_col = st.columns([0.85, 3.2])
                with img_col:
                    render_smart_image(
                        st,
                        item.get("image_path", ""),
                        item["name"],
                        item.get("category", ""),
                        kind="food",
                    )
                with info_col:
                    st.markdown(
                        f"**{item['name']}** — `{format_quantity(item['quantity'], item['unit'])}` &nbsp; {badge_html}",
                        unsafe_allow_html=True,
                    )
                    st.caption(
                        f"{item['category']} · {item['storage_location']} · {item['date_type']}: {item['expiry_date']} · Purchased: {item['purchase_date']}"
                    )
                    if item.get("notes"):
                        st.caption(f"Note: {item['notes']}")
                    if item["days_remaining"] < 0:
                        st.warning(item["safety_note"])

            with c_actions:
                use_col, btn_col = st.columns([1.2, 1.8])
                with use_col:
                    max_q = max(0.1, float(item["quantity"]))
                    step_val = 0.25 if item["unit"] in ("kg", "litres") else (50.0 if item["unit"] in ("grams", "ml") else 1.0)
                    default_use = min(max_q, step_val)
                    qty_to_use = st.number_input(
                        "Qty",
                        min_value=0.05,
                        max_value=max_q,
                        value=float(default_use),
                        step=float(min(step_val, max_q)),
                        key=f"inv_qty_{item['id']}",
                        label_visibility="collapsed",
                    )
                with btn_col:
                    b_consume, b_discard = st.columns(2)
                    with b_consume:
                        if st.button("Consume", key=f"inv_con_{item['id']}", use_container_width=True):
                            ok, msg = consume_partial_quantity(user_id, item["id"], qty_to_use, action="consumed")
                            if ok:
                                st.toast(msg)
                                st.rerun()
                            else:
                                st.error(msg)
                    with b_discard:
                        if st.button("Discard", key=f"inv_dis_{item['id']}", use_container_width=True):
                            ok, msg = consume_partial_quantity(user_id, item["id"], qty_to_use, action="discarded")
                            if ok:
                                st.toast(msg)
                                st.rerun()
                            else:
                                st.error(msg)

                e_col, d_col = st.columns(2)
                with e_col:
                    if st.button("Edit Details", key=f"inv_edit_btn_{item['id']}", use_container_width=True):
                        curr = st.session_state.get("editing_item_id")
                        st.session_state["editing_item_id"] = None if curr == item["id"] else item["id"]
                with d_col:
                    if st.button("Delete", key=f"inv_del_btn_{item['id']}", use_container_width=True):
                        _confirm_delete_dialog(user_id, item)

            if st.session_state.get("editing_item_id") == item["id"]:
                _render_inline_edit_form(user_id, item)

            st.divider()


def _render_inline_edit_form(user_id: int, item: Dict[str, Any]) -> None:
    with st.form(f"edit_form_{item['id']}"):
        st.markdown(f"**Edit '{item['name']}'**")
        ec1, ec2, ec3 = st.columns(3)
        with ec1:
            new_name = st.text_input("Food Name", value=item["name"])
            new_cat = st.selectbox(
                "Category",
                FOOD_CATEGORIES,
                index=FOOD_CATEGORIES.index(item["category"]) if item["category"] in FOOD_CATEGORIES else 0,
            )
        with ec2:
            new_qty = st.number_input("Quantity", min_value=0.05, value=float(item["quantity"]), step=0.5)
            new_unit = st.selectbox(
                "Unit",
                QUANTITY_UNITS,
                index=QUANTITY_UNITS.index(item["unit"]) if item["unit"] in QUANTITY_UNITS else 0,
            )
        with ec3:
            new_loc = st.selectbox(
                "Storage Location",
                STORAGE_LOCATIONS,
                index=STORAGE_LOCATIONS.index(item["storage_location"]) if item["storage_location"] in STORAGE_LOCATIONS else 0,
            )
            new_dtype = st.selectbox(
                "Date Type",
                DATE_TYPES,
                index=DATE_TYPES.index(item.get("date_type", "Best-Before")) if item.get("date_type") in DATE_TYPES else 0,
            )

        ed1, ed2 = st.columns(2)
        with ed1:
            new_pdate = st.date_input("Purchase Date", value=parse_iso_date(item["purchase_date"]))
        with ed2:
            new_edate = st.date_input("Expiry Date", value=parse_iso_date(item["expiry_date"]))

        new_notes = st.text_area("Notes", value=item.get("notes", ""))
        allow_pre = st.checkbox(
            "Allow expiry date earlier than purchase date (clearance/exception)",
            value=parse_iso_date(item["expiry_date"]) < parse_iso_date(item["purchase_date"]),
        )
        sv1, sv2 = st.columns(2)
        with sv1:
            saved = st.form_submit_button("Save Changes", type="primary", use_container_width=True)
        with sv2:
            cancelled = st.form_submit_button("Cancel", use_container_width=True)

        if cancelled:
            st.session_state["editing_item_id"] = None
            st.rerun()
        if saved:
            ok, msg = update_food_item(
                user_id=user_id,
                item_id=item["id"],
                name=new_name,
                category=new_cat,
                quantity=new_qty,
                unit=new_unit,
                purchase_date=new_pdate,
                expiry_date=new_edate,
                storage_location=new_loc,
                date_type=new_dtype,
                notes=new_notes,
                allow_pre_expired_override=allow_pre,
            )
            if ok:
                st.session_state["editing_item_id"] = None
                st.toast(msg)
                st.rerun()
            else:
                st.error(msg)
