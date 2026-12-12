"""
FreshTrack AI - Add Food Page
Supports full validated food entry, optional photo upload, Barcode lookup helper,
and Expiry Date OCR Scanner with explicit user confirmation.
"""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict

import streamlit as st

from modules.advanced_features import (
    extract_dates_from_text,
    lookup_barcode,
    scan_package_image_for_expiry,
)
from modules.expiry_engine import add_food_item, find_duplicate_active_item
from modules.notification_engine import sync_notifications_for_user
from utils.ui_theme import render_page_header
from utils.validators import (
    DATE_TYPES,
    FOOD_CATEGORIES,
    QUANTITY_UNITS,
    STORAGE_LOCATIONS,
)

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "assets" / "uploads"


def render(user: Dict[str, Any]) -> None:
    user_id = int(user["id"])
    render_page_header(
        "Add Food Item",
        "Log new groceries with purchase/expiry dates, storage location, optional photo, OCR, or barcode lookup.",
    )

    tab_manual, tab_ocr, tab_barcode = st.tabs(
        ["Manual Food Entry", "Expiry Date OCR Scanner", "Barcode Lookup"]
    )

    # Defaults that OCR or Barcode tools can pre-fill after user confirmation
    prefill = st.session_state.get("add_food_prefill", {})

    with tab_ocr:
        st.markdown(
            "Upload a food label photo to extract candidate expiry dates. "
            "**FreshTrack AI never saves an uncertain OCR date automatically** — please review and confirm below."
        )
        ocr_img = st.file_uploader("Upload package label image", type=["png", "jpg", "jpeg"], key="ocr_upload")
        if ocr_img is not None:
            st.image(ocr_img, width=260, caption="Uploaded package image")
            if st.button("Scan Label for Expiry Date", key="run_ocr_btn"):
                ocr_res = scan_package_image_for_expiry(ocr_img)
                st.session_state["last_ocr_res"] = ocr_res

        sample_label_text = st.text_area(
            "Or paste/edit package label text to parse dates:",
            value=st.session_state.get("last_ocr_res", {}).get("extracted_text", ""),
            placeholder="Example: BEST BEFORE 24 DEC 2026 | MFG 10/12/2026 | USE BY 2026-12-18",
        )
        if st.button("Extract Candidate Dates from Text", key="parse_text_dates_btn"):
            found = extract_dates_from_text(sample_label_text)
            st.session_state["ocr_dates"] = found
            if not found:
                st.warning("No recognizable dates found. Please enter the date manually in the Manual Food Entry tab.")

        last_ocr = st.session_state.get("last_ocr_res")
        if last_ocr and last_ocr.get("message"):
            st.info(last_ocr["message"])

        candidate_dates = st.session_state.get("ocr_dates") or (last_ocr or {}).get("candidate_dates", [])
        if candidate_dates:
            chosen_date = st.selectbox(
                "Select verified expiry date to prefill:",
                candidate_dates,
                format_func=lambda d: d.strftime("%Y-%m-%d (%d %b %Y)"),
            )
            if st.button("Confirm & Apply Date to Entry Form", type="primary", key="confirm_ocr_date"):
                prefill["expiry_date"] = chosen_date
                st.session_state["add_food_prefill"] = prefill
                st.success(f"Confirmed {chosen_date.isoformat()}! Switch to 'Manual Food Entry' tab to complete saving.")

    with tab_barcode:
        st.markdown(
            "Enter a product barcode (e.g. sample codes `8901058851234` for Milk, "
            "`8901491101837` for Paneer, `8901725121112` for Bread) or scan with a hardware scanner."
        )
        bc_input = st.text_input("Barcode number", placeholder="8901058851234")
        if st.button("Lookup Barcode", key="lookup_bc_btn"):
            res = lookup_barcode(bc_input)
            if res["found"]:
                prod = res["product"]
                st.success(
                    f"Matched **{prod['name']}** ({prod['category']} · {prod['default_qty']} {prod['default_unit']} · {prod['date_type']})"
                )
                prefill.update(
                    {
                        "name": prod["name"],
                        "category": prod["category"],
                        "quantity": prod["default_qty"],
                        "unit": prod["default_unit"],
                        "storage_location": prod["storage_location"],
                        "date_type": prod["date_type"],
                        "expiry_date": prod["suggested_expiry"],
                        "barcode": res["barcode"],
                    }
                )
                st.session_state["add_food_prefill"] = prefill
                st.info("Prefilled details in the 'Manual Food Entry' tab — verify and adjust anything before saving.")
            else:
                st.warning("Barcode not found in local offline catalog. Enter details manually in the 'Manual Food Entry' tab.")

    with tab_manual:
        with st.form("add_food_form", clear_on_submit=False):
            c1, c2 = st.columns(2)
            with c1:
                food_name = st.text_input(
                    "Food Name *",
                    value=prefill.get("name", ""),
                    placeholder="e.g., Fresh Milk, Spinach, Paneer",
                )
                category = st.selectbox(
                    "Food Category *",
                    FOOD_CATEGORIES,
                    index=FOOD_CATEGORIES.index(prefill["category"]) if prefill.get("category") in FOOD_CATEGORIES else 1,
                )
                qty_col, unit_col = st.columns(2)
                with qty_col:
                    quantity = st.number_input(
                        "Quantity *",
                        min_value=0.05,
                        value=float(prefill.get("quantity", 1.0)),
                        step=0.5,
                    )
                with unit_col:
                    unit = st.selectbox(
                        "Unit *",
                        QUANTITY_UNITS,
                        index=QUANTITY_UNITS.index(prefill["unit"]) if prefill.get("unit") in QUANTITY_UNITS else 0,
                    )
                storage = st.selectbox(
                    "Storage Location *",
                    STORAGE_LOCATIONS,
                    index=STORAGE_LOCATIONS.index(prefill["storage_location"]) if prefill.get("storage_location") in STORAGE_LOCATIONS else 0,
                )

            with c2:
                purchase_date = st.date_input("Purchase Date *", value=date.today())
                expiry_date = st.date_input(
                    "Expiry Date *",
                    value=prefill.get("expiry_date", date.today() + timedelta(days=5)),
                )
                date_type = st.selectbox(
                    "Date Label Type *",
                    DATE_TYPES,
                    index=DATE_TYPES.index(prefill["date_type"]) if prefill.get("date_type") in DATE_TYPES else 0,
                    help="Use-By applies to perishable safety items (dairy, meat, ready meals). Best-Before indicates peak quality.",
                )
                barcode_val = st.text_input("Barcode (Optional)", value=prefill.get("barcode", ""))

            notes = st.text_area("Notes (Optional)", placeholder="Brand, open date, recipe idea...")
            uploaded_photo = st.file_uploader(
                "Food Photo (Optional)", type=["png", "jpg", "jpeg"], key="add_food_photo"
            )
            allow_pre_expired = st.checkbox(
                "Exception: Allow expiry date earlier than purchase date (e.g., documenting already-expired audit item)"
            )

            submitted = st.form_submit_button("Add to Inventory", type="primary", use_container_width=True)

        if submitted:
            # Check for existing duplicate item to inform user cleanly
            duplicates = find_duplicate_active_item(user_id, food_name)
            saved_img_rel = ""
            if uploaded_photo is not None:
                UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
                safe_fname = f"user_{user_id}_{date.today().isoformat()}_{uploaded_photo.name}"
                dest = UPLOAD_DIR / safe_fname
                dest.write_bytes(uploaded_photo.getbuffer())
                saved_img_rel = f"assets/uploads/{safe_fname}"

            ok, msg, _ = add_food_item(
                user_id=user_id,
                name=food_name,
                category=category,
                quantity=quantity,
                unit=unit,
                purchase_date=purchase_date,
                expiry_date=expiry_date,
                storage_location=storage,
                date_type=date_type,
                image_path=saved_img_rel,
                notes=notes,
                barcode=barcode_val,
                allow_pre_expired_override=allow_pre_expired,
            )
            if ok:
                sync_notifications_for_user(user_id)
                st.session_state["add_food_prefill"] = {}
                st.success(msg)
                if duplicates:
                    st.info(
                        f"Note: You also have {len(duplicates)} existing batch(es) of '{food_name.strip()}' in your inventory. "
                        "Recipe Finder automatically prioritizes the batch expiring soonest."
                    )
            else:
                st.error(msg)
