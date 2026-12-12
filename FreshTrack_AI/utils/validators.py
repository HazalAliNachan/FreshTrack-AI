"""
FreshTrack AI - Input Validation Utilities
Validates auth credentials, food items, quantities, dates, and shopping items.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from typing import Tuple

EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")

FOOD_CATEGORIES = [
    "Fruits",
    "Vegetables",
    "Dairy",
    "Grains",
    "Bakery",
    "Meat",
    "Seafood",
    "Beverages",
    "Frozen food",
    "Packaged food",
    "Other",
]

STORAGE_LOCATIONS = [
    "Refrigerator",
    "Freezer",
    "Pantry",
    "Kitchen shelf",
]

QUANTITY_UNITS = [
    "pieces",
    "grams",
    "kg",
    "ml",
    "litres",
    "packets",
    "bottles",
]

DATE_TYPES = ["Best-Before", "Use-By"]

DIETARY_PREFERENCES = ["Any", "Vegetarian", "Vegan", "Eggetarian", "Non-Vegetarian"]


def validate_email(email: str) -> Tuple[bool, str]:
    cleaned = (email or "").strip().lower()
    if not cleaned:
        return False, "Email address is required."
    if not EMAIL_REGEX.match(cleaned):
        return False, "Please enter a valid email address."
    return True, ""


def validate_password(password: str) -> Tuple[bool, str]:
    if not password or len(password) < 8:
        return False, "Password must be at least 8 characters long."
    if not any(ch.isalpha() for ch in password) or not any(ch.isdigit() for ch in password):
        return False, "Password must contain at least one letter and one number."
    return True, ""


def validate_name(name: str, label: str = "Name") -> Tuple[bool, str]:
    cleaned = (name or "").strip()
    if len(cleaned) < 2:
        return False, f"{label} must be at least 2 characters long."
    if len(cleaned) > 100:
        return False, f"{label} must be 100 characters or fewer."
    return True, ""


def parse_iso_date(value: str | date | datetime) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value).strip()[:10])


def validate_food_item(
    name: str,
    category: str,
    quantity: float,
    unit: str,
    purchase_date: date | str,
    expiry_date: date | str,
    storage_location: str,
    date_type: str = "Best-Before",
    allow_pre_expired_override: bool = False,
) -> Tuple[bool, str]:
    ok, msg = validate_name(name, "Food name")
    if not ok:
        return False, msg

    if category not in FOOD_CATEGORIES:
        return False, f"Invalid category. Choose from: {', '.join(FOOD_CATEGORIES)}."

    try:
        qty = float(quantity)
    except (TypeError, ValueError):
        return False, "Quantity must be a valid number."
    if qty <= 0:
        return False, "Quantity must be greater than zero."

    if unit not in QUANTITY_UNITS:
        return False, f"Invalid measurement unit. Choose from: {', '.join(QUANTITY_UNITS)}."

    if storage_location not in STORAGE_LOCATIONS:
        return False, f"Invalid storage location. Choose from: {', '.join(STORAGE_LOCATIONS)}."

    if date_type not in DATE_TYPES:
        return False, "Date type must be either 'Best-Before' or 'Use-By'."

    try:
        p_date = parse_iso_date(purchase_date)
        e_date = parse_iso_date(expiry_date)
    except ValueError:
        return False, "Invalid purchase or expiry date format (expected YYYY-MM-DD)."

    if e_date < p_date and not allow_pre_expired_override:
        return (
            False,
            "Expiry date cannot be earlier than purchase date unless the 'Documented pre-expired / clearance item' exception is checked.",
        )

    return True, ""


def validate_shopping_item(name: str, quantity: float, estimated_cost: float = 0.0) -> Tuple[bool, str]:
    ok, msg = validate_name(name, "Item name")
    if not ok:
        return False, msg
    try:
        qty = float(quantity)
        cost = float(estimated_cost)
    except (TypeError, ValueError):
        return False, "Quantity and estimated cost must be valid numbers."
    if qty <= 0:
        return False, "Quantity must be greater than zero."
    if cost < 0:
        return False, "Estimated cost cannot be negative."
    return True, ""
