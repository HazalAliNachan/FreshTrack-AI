"""
FreshTrack AI - General Formatting, Unit Conversion & Path Helpers
"""

from __future__ import annotations

import base64
from pathlib import Path
from typing import Dict

BASE_DIR = Path(__file__).resolve().parent.parent

# Approximate weight in kg per unit for sustainability / waste estimates.
# Clearly documented and presented to users as transparent estimates.
DEFAULT_UNIT_WEIGHT_KG: Dict[str, float] = {
    "kg": 1.0,
    "grams": 0.001,
    "litres": 1.0,
    "ml": 0.001,
    "pieces": 0.15,   # Average single fruit/veg/egg/slice estimate (~150g)
    "packets": 0.25,  # Average pantry packet (~250g)
    "bottles": 0.5,   # Average beverage/condiment bottle (~500g)
}

UNIT_GROUPS = {
    "mass": {"kg": 1000.0, "grams": 1.0},
    "volume": {"litres": 1000.0, "ml": 1.0},
    "count": {"pieces": 1.0, "packets": 1.0, "bottles": 1.0},
}


def estimate_weight_kg(quantity: float, unit: str) -> float:
    """Convert item quantity and unit to estimated kilograms for waste impact reporting."""
    factor = DEFAULT_UNIT_WEIGHT_KG.get((unit or "").lower(), 0.2)
    return round(max(0.0, float(quantity)) * factor, 3)


def convert_quantity(quantity: float, from_unit: str, to_unit: str) -> float | None:
    """Convert quantity within compatible unit families (mass or volume), else None."""
    u1 = (from_unit or "").lower().strip()
    u2 = (to_unit or "").lower().strip()
    if u1 == u2:
        return float(quantity)
    for group in UNIT_GROUPS.values():
        if u1 in group and u2 in group:
            if group is UNIT_GROUPS["count"]:
                return None if u1 != u2 else float(quantity)
            base_val = float(quantity) * group[u1]
            return base_val / group[u2]
    return None


def format_quantity(quantity: float, unit: str) -> str:
    """Format quantities cleanly (e.g., 2 instead of 2.0, 0.75 kept as 0.75)."""
    val = float(quantity)
    if abs(val - round(val)) < 1e-6:
        num_str = str(int(round(val)))
    else:
        num_str = f"{val:.2f}".rstrip("0").rstrip(".")
    return f"{num_str} {unit}"


def normalize_ingredient_name(name: str) -> str:
    """Normalize ingredient names for accurate matching across plural/singular variations."""
    cleaned = (name or "").strip().lower()
    aliases = {
        "tomato": "tomatoes",
        "potato": "potatoes",
        "onion": "onions",
        "carrot": "carrots",
        "apple": "apples",
        "banana": "bananas",
        "egg": "eggs",
        "chickpea": "chickpeas",
        "lentil": "lentils",
        "green pea": "green peas",
        "bell pepper": "bell peppers",
        "chili": "green chilli",
        "chilli": "green chilli",
        "curd": "yogurt",
        "dahi": "yogurt",
        "cottage cheese": "paneer",
        "rolled oats": "oats",
        "basmati rice": "rice",
        "whole milk": "milk",
    }
    return aliases.get(cleaned, cleaned)


def resolve_asset_path(rel_path: str) -> Path | None:
    """Resolve an asset relative path inside FreshTrack_AI cleanly."""
    if not rel_path:
        return None
    candidate = BASE_DIR / rel_path
    if candidate.exists():
        return candidate
    return None


def image_to_base64(path: Path) -> str:
    """Return base64-encoded image string for custom HTML cards."""
    if not path.exists():
        return ""
    return base64.b64encode(path.read_bytes()).decode("utf-8")


def resolve_smart_image_uri(
    image_path: str,
    name: str,
    category: str = "",
    ingredients: tuple[str, ...] | list[str] = (),
    kind: str = "recipe",
) -> tuple[Path | None, str]:
    """
    Resolve an item or recipe image to either:
      - (Path, "") when a local raster image (.jpg/.png/.webp) exists on disk
      - (None, data_uri) when an .svg asset or generated name-matched SVG should render
    """
    from utils.food_art import (
        get_food_image_data_uri,
        get_recipe_image_data_uri,
        resolve_food_asset_rel,
        resolve_recipe_asset_rel,
        svg_to_data_uri,
    )

    candidate_rel = (
        resolve_recipe_asset_rel(name, category, image_path)
        if kind == "recipe"
        else resolve_food_asset_rel(name, image_path)
    )
    resolved = resolve_asset_path(candidate_rel) if candidate_rel else None
    if resolved is not None:
        ext = resolved.suffix.lower()
        if ext in {".jpg", ".jpeg", ".png", ".webp"}:
            return resolved, ""
        if ext == ".svg":
            return None, svg_to_data_uri(resolved.read_text(encoding="utf-8"))

    if kind == "recipe":
        return None, get_recipe_image_data_uri(name, category, "", list(ingredients))
    return None, get_food_image_data_uri(name, category)


def render_smart_image(
    st_module,
    image_path: str,
    name: str,
    category: str = "",
    ingredients: tuple[str, ...] | list[str] = (),
    kind: str = "recipe",
    height_px: int | None = None,
    radius_px: int = 12,
) -> None:
    """Render either a local raster food photo or a name-matched SVG dish/food image."""
    import html

    raster_path, data_uri = resolve_smart_image_uri(
        image_path=image_path,
        name=name,
        category=category,
        ingredients=ingredients,
        kind=kind,
    )
    if raster_path is not None:
        st_module.image(str(raster_path), use_container_width=True)
        return

    h_style = f"height:{height_px}px;" if height_px else "aspect-ratio:16/10;" if kind == "recipe" else "aspect-ratio:1/1;"
    safe_alt = html.escape(name or "Food image")
    st_module.markdown(
        f'<img src="{data_uri}" alt="{safe_alt}" '
        f'style="width:100%; {h_style} object-fit:cover; border-radius:{radius_px}px; '
        f'border:1px solid #E4E8E5; display:block;" />',
        unsafe_allow_html=True,
    )

