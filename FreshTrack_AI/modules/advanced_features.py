"""
FreshTrack AI - Advanced Optional Modules
1. Expiry Date OCR Scanner (with explicit user confirmation, never silent save)
2. Offline Barcode Product Lookup + Manual Correction
3. Local AI Cooking Assistant (powered by live inventory & recommendation engine)
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from modules.expiry_engine import get_user_inventory
from modules.recipe_engine import get_recommended_recipes

try:
    from PIL import Image
    import pytesseract

    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False


# Built-in offline barcode catalog for common Indian & household grocery items
OFFLINE_BARCODE_CATALOG: Dict[str, Dict[str, Any]] = {
    "8901058851234": {
        "name": "Milk",
        "category": "Dairy",
        "default_unit": "litres",
        "default_qty": 1.0,
        "storage_location": "Refrigerator",
        "date_type": "Use-By",
        "typical_shelf_life_days": 4,
    },
    "8901491101837": {
        "name": "Paneer",
        "category": "Dairy",
        "default_unit": "grams",
        "default_qty": 200.0,
        "storage_location": "Refrigerator",
        "date_type": "Use-By",
        "typical_shelf_life_days": 6,
    },
    "8901725121112": {
        "name": "Bread",
        "category": "Bakery",
        "default_unit": "packets",
        "default_qty": 1.0,
        "storage_location": "Kitchen shelf",
        "date_type": "Best-Before",
        "typical_shelf_life_days": 5,
    },
    "8901030792101": {
        "name": "Oats",
        "category": "Grains",
        "default_unit": "grams",
        "default_qty": 500.0,
        "storage_location": "Pantry",
        "date_type": "Best-Before",
        "typical_shelf_life_days": 180,
    },
    "8906009530018": {
        "name": "Rice",
        "category": "Grains",
        "default_unit": "kg",
        "default_qty": 1.0,
        "storage_location": "Pantry",
        "date_type": "Best-Before",
        "typical_shelf_life_days": 365,
    },
    "8901719125430": {
        "name": "Yogurt",
        "category": "Dairy",
        "default_unit": "grams",
        "default_qty": 400.0,
        "storage_location": "Refrigerator",
        "date_type": "Use-By",
        "typical_shelf_life_days": 7,
    },
}


def extract_dates_from_text(raw_text: str) -> List[date]:
    """
    Parse candidate expiry dates from OCR or label text.
    Supports YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, and 'DD MMM YYYY' formats.
    """
    if not raw_text:
        return []

    candidates: List[date] = []
    patterns = [
        (r"\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b", "ymd"),
        (r"\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2}|\d{2})\b", "dmy"),
        (
            r"\b(0?[1-9]|[12]\d|3[01])\s+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+(20\d{2}|\d{2})\b",
            "dmony",
        ),
    ]

    month_map = {
        "JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6,
        "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DEC": 12,
    }

    upper_text = raw_text.upper()
    for regex, kind in patterns:
        for match in re.finditer(regex, upper_text):
            try:
                if kind == "ymd":
                    y, m, d = int(match.group(1)), int(match.group(2)), int(match.group(3))
                elif kind == "dmy":
                    d, m, y_raw = int(match.group(1)), int(match.group(2)), match.group(3)
                    y = int(y_raw) if len(y_raw) == 4 else 2000 + int(y_raw)
                else:
                    d = int(match.group(1))
                    m = month_map[match.group(2)[:3]]
                    y_raw = match.group(3)
                    y = int(y_raw) if len(y_raw) == 4 else 2000 + int(y_raw)
                candidates.append(date(y, m, d))
            except ValueError:
                continue

    # Deduplicate preserving order
    unique: List[date] = []
    for dt in candidates:
        if dt not in unique:
            unique.append(dt)
    return unique


def scan_package_image_for_expiry(image_file) -> Dict[str, Any]:
    """
    Attempt OCR on an uploaded food package image.
    Always returns extracted text + candidate dates and requires explicit
    user confirmation before saving (never silently saves uncertain OCR).
    """
    if not OCR_AVAILABLE:
        return {
            "ocr_available": False,
            "extracted_text": "",
            "candidate_dates": [],
            "confidence": "unavailable",
            "message": (
                "Local Tesseract OCR is not installed in this environment. "
                "Paste label text below to test date parsing, or enter the expiry date manually."
            ),
        }

    try:
        img = Image.open(image_file)
        text = pytesseract.image_to_string(img)
        dates = extract_dates_from_text(text)
        return {
            "ocr_available": True,
            "extracted_text": text.strip(),
            "candidate_dates": dates,
            "confidence": "review_required" if dates else "none_found",
            "message": (
                f"Found {len(dates)} candidate date(s). Please verify against the package before saving."
                if dates
                else "No clear date detected from image. Please inspect the text and enter the date manually."
            ),
        }
    except Exception as exc:
        return {
            "ocr_available": False,
            "extracted_text": "",
            "candidate_dates": [],
            "confidence": "error",
            "message": f"OCR could not run ({exc}). Please enter the expiry date manually.",
        }


def lookup_barcode(barcode: str) -> Dict[str, Any]:
    """Lookup product details in the offline barcode catalog; supports manual override."""
    code = re.sub(r"\s+", "", barcode or "")
    if not code:
        return {"found": False, "barcode": "", "product": None}
    product = OFFLINE_BARCODE_CATALOG.get(code)
    if product:
        copy = dict(product)
        copy["suggested_expiry"] = (
            date.today() + timedelta(days=int(copy["typical_shelf_life_days"]))
        )
        return {"found": True, "barcode": code, "product": copy}
    return {"found": False, "barcode": code, "product": None}


def answer_cooking_assistant_query(
    user_id: int,
    question: str,
    today: date | None = None,
    db_path: Path | str | None = None,
) -> Dict[str, Any]:
    """
    Offline intelligent cooking & pantry assistant powered by the local
    expiry engine and recipe recommendation engine. Zero paid API dependency.
    """
    q = (question or "").strip()
    q_low = q.lower()
    ref_today = today or date.today()

    inventory = get_user_inventory(user_id, status="active", today=ref_today, db_path=db_path)
    recipes = get_recommended_recipes(user_id, today=ref_today, db_path=db_path)

    if not q:
        return {
            "answer": "Ask me what to cook, which items expire first, healthy dinner ideas, or missing ingredients for any recipe.",
            "suggested_recipes": recipes[:3],
            "urgent_items": [i for i in inventory if 0 <= i["days_remaining"] <= 3][:5],
        }

    # 1. Which food items should I consume first?
    if any(k in q_low for k in ("consume first", "expir", "use first", "spoil", "urgent", "soon")):
        safe_urgent = sorted(
            [i for i in inventory if i["days_remaining"] >= 0],
            key=lambda x: x["days_remaining"],
        )
        expired_items = [i for i in inventory if i["days_remaining"] < 0]
        if not inventory:
            return {
                "answer": "Your active inventory is empty. Add food items first to track expiry priority.",
                "suggested_recipes": [],
                "urgent_items": [],
            }
        lines = ["**Priority items to consume first (excluding expired items):**"]
        for it in safe_urgent[:6]:
            lines.append(
                f"- **{it['name']}** ({it['quantity']:g} {it['unit']}) — {it['countdown_text']} ({it['date_type']})"
            )
        if expired_items:
            lines.append("")
            lines.append("**Items past recorded date (safety check required):**")
            for ex in expired_items[:4]:
                lines.append(f"- **{ex['name']}** ({ex['date_type']}): {ex['safety_note']}")
        return {
            "answer": "\n".join(lines),
            "suggested_recipes": recipes[:3],
            "urgent_items": safe_urgent[:5],
        }

    # 2. Missing ingredients for a specific recipe
    if "missing" in q_low or "need for" in q_low or "ingredients for" in q_low:
        matched_recipe = None
        for r in recipes:
            if r["name"].lower() in q_low or any(
                w in r["name"].lower() for w in q_low.split() if len(w) > 3 and w not in ("missing", "ingredients", "recipe", "what", "which")
            ):
                matched_recipe = r
                break
        if matched_recipe:
            avail = [a["ingredient_name"] for a in matched_recipe["available_ingredients"]]
            miss = [m["ingredient_name"] for m in matched_recipe["missing_ingredients"]]
            ans = (
                f"**{matched_recipe['name']}** (Score: {matched_recipe['recommendation_score']:.0f}/100)\n\n"
                f"- **Available in pantry:** {', '.join(avail) if avail else 'None'}\n"
                f"- **Missing ingredients:** {', '.join(miss) if miss else 'None — you have everything needed!'}"
            )
            return {"answer": ans, "suggested_recipes": [matched_recipe], "urgent_items": []}

    # 3. Healthy / dinner / breakfast / lunch / snack filtering
    filtered = recipes
    filter_desc = "your available pantry and expiry priorities"
    if "healthy" in q_low:
        healthy = [r for r in recipes if r["category"] == "Healthy Meals" or int(r["calories_est"]) <= 350]
        if healthy:
            filtered = healthy
            filter_desc = "healthy, lower-calorie meals matching your pantry"
    elif "dinner" in q_low:
        dinners = [r for r in recipes if "Dinner" in r["category"] or "Meals" in r["category"]]
        if dinners:
            filtered = dinners
            filter_desc = "dinner ideas matching your pantry"
    elif "breakfast" in q_low:
        bfast = [r for r in recipes if "Breakfast" in r["category"]]
        if bfast:
            filtered = bfast
            filter_desc = "breakfast recipes matching your pantry"
    elif "vegan" in q_low:
        vegan = [r for r in recipes if r["dietary_category"] == "Vegan"]
        if vegan:
            filtered = vegan
            filter_desc = "vegan recipes matching your pantry"

    top = filtered[:4]
    if not top:
        return {
            "answer": "No matching recipes found for your current filters. Try relaxing dietary or cooking-time filters.",
            "suggested_recipes": [],
            "urgent_items": [],
        }

    lines = [f"Based on **{filter_desc}**, here are your best matches (using only safe, non-expired items):"]
    for idx, r in enumerate(top, 1):
        urgent_txt = (
            f" · Prioritizes expiring: {', '.join(u['ingredient_name'] for u in r['urgent_ingredients'])}"
            if r["urgent_ingredients"]
            else ""
        )
        miss_txt = (
            f"Missing: {', '.join(m['ingredient_name'] for m in r['missing_ingredients'][:3])}"
            if r["missing_ingredients"]
            else "All ingredients available!"
        )
        lines.append(
            f"{idx}. **{r['name']}** — Score **{r['recommendation_score']:.0f}/100** "
            f"({r['ingredient_match_pct']:.0f}% match · {r['cooking_time']} min){urgent_txt} · {miss_txt}"
        )

    return {
        "answer": "\n".join(lines),
        "suggested_recipes": top,
        "urgent_items": [i for i in inventory if 0 <= i["days_remaining"] <= 3][:4],
    }
