"""
FreshTrack AI - Deterministic Culinary Dish & Ingredient Artwork Resolver
Generates bespoke, name-matched SVG dish and pantry ingredient illustrations
so no two distinct dishes or food items ever share the same generic image,
even offline or when an image path is missing/broken.
"""

from __future__ import annotations

import base64
import hashlib
import html
import re
from pathlib import Path
from typing import Iterable, Sequence

# Exact 10 photorealistic dish images bundled with the app (one unique photo per dish)
EXACT_RECIPE_PHOTO_MAP: dict[str, str] = {
    "kanda batata poha": "assets/images/indian_breakfast_spread.jpg",
    "homestyle palak paneer": "assets/images/paneer_curry_bowl.jpg",
    "roasted carrot & chickpea buddha bowl": "assets/images/vegan_grain_bowl.jpg",
    "apple cinnamon yogurt parfait": "assets/images/healthy_fruit_dessert.jpg",
    "egg & spinach omelette wrap": "assets/images/omelette_wrap.jpg",
    "garlic butter spinach toast": "assets/images/garlic_spinach_toast.jpg",
    "south indian curd rice": "assets/images/south_indian_curd_rice.jpg",
    "green banana spinach smoothie bowl": "assets/images/green_smoothie_bowl.jpg",
    "steamed vegetable & egg protein plate": "assets/images/veg_egg_protein_plate.jpg",
    "high-protein spinach & paneer power bowl": "assets/images/paneer_power_bowl.jpg",
}

KNOWN_FOOD_SLUGS: dict[str, str] = {
    "bread": "bread",
    "spinach": "spinach",
    "paneer": "paneer",
    "bananas": "bananas",
    "banana": "bananas",
    "milk": "milk",
    "tomatoes": "tomatoes",
    "tomato": "tomatoes",
    "eggs": "eggs",
    "egg": "eggs",
    "carrots": "carrots",
    "carrot": "carrots",
    "apples": "apples",
    "apple": "apples",
    "yogurt": "yogurt",
    "curd": "yogurt",
    "dahi": "yogurt",
    "potatoes": "potatoes",
    "potato": "potatoes",
    "onions": "onions",
    "onion": "onions",
    "garlic": "garlic",
    "rice": "rice",
    "oats": "oats",
    "chickpeas": "chickpeas",
    "chickpea": "chickpeas",
    "lentils": "lentils",
    "lentil": "lentils",
    "green peas": "green_peas",
    "peas": "green_peas",
    "chicken": "chicken",
    "fish": "fish",
    "pasta": "pasta",
    "cheese": "cheese",
    "butter": "butter",
    "lemon": "lemon",
    "bell peppers": "bell_peppers",
    "cauliflower": "cauliflower",
    "strawberries": "berries",
    "berries": "berries",
    "blueberries": "berries",
    "avocado": "avocado",
    "mango": "mango",
    "salmon": "fish",
    "broccoli": "broccoli",
}


def slugify_name(name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", (name or "").strip().lower()).strip("_")
    return cleaned or "dish"


def _hash_int(text: str) -> int:
    return int(hashlib.sha256((text or "").encode("utf-8")).hexdigest()[:8], 16)


def _table_palette(seed: int) -> tuple[str, str, str, str]:
    palettes = [
        ("#F5F1E8", "#EAE3D4", "#FFFFFF", "#DFD6C5"),
        ("#EEF3EC", "#DFE8DC", "#FAFDF9", "#CBD6C7"),
        ("#F4EFE8", "#E6DDD0", "#FFFDF9", "#D7CBBA"),
        ("#EDF1F0", "#DFE6E4", "#FFFFFF", "#C9D3D0"),
        ("#F7F2E7", "#ECE2CD", "#FFFEFA", "#DDD0B6"),
        ("#F1EFEA", "#E2DFD7", "#FCFCFA", "#CFCAC0"),
    ]
    return palettes[seed % len(palettes)]


def _draw_ingredient_garnish(ing: str, cx: float, cy: float, angle: float, seed: int) -> str:
    k = ing.lower()
    if "spinach" in k or "palak" in k or "herb" in k or "basil" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<path d="M0,-14 C10,-12 14,0 0,15 C-14,0 -10,-12 0,-14 Z" fill="#2E7D47" stroke="#1E5B31" stroke-width="1"/>'
            '<path d="M0,-10 L0,13" stroke="#76C288" stroke-width="1.2" opacity="0.7"/>'
            "</g>"
        )
    if "tomato" in k or "rasam" in k or "shakshuka" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<circle r="11" fill="#D93829" stroke="#A62115" stroke-width="1.2"/>'
            '<circle cx="-3" cy="-2" r="2.2" fill="#FCD34D" opacity="0.85"/>'
            '<circle cx="3" cy="2" r="2" fill="#FCD34D" opacity="0.85"/>'
            '<ellipse cx="-4" cy="-5" rx="3" ry="1.5" fill="#FFFFFF" opacity="0.35"/>'
            "</g>"
        )
    if "paneer" in k or "cheese" in k or "tofu" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<rect x="-11" y="-9" width="22" height="18" rx="3.5" fill="#FBF6E8" stroke="#C79A52" stroke-width="1.5"/>'
            '<path d="M-8,-6 L7,-6 L7,2" stroke="#D97706" stroke-width="2" opacity="0.45" fill="none"/>'
            "</g>"
        )
    if "carrot" in k or "gajar" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<circle r="10" fill="#F97316" stroke="#C2410C" stroke-width="1.2"/>'
            '<circle r="4" fill="#FDBA74" opacity="0.85"/>'
            "</g>"
        )
    if "egg" in k or "omelette" in k or "bhurji" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<ellipse rx="14" ry="11" fill="#FFFDF7" stroke="#E5DEC9" stroke-width="1.2"/>'
            '<circle cx="1" cy="0" r="6.2" fill="#F59E0B"/>'
            '<circle cx="-1" cy="-2" r="2" fill="#FEF3C7" opacity="0.8"/>'
            "</g>"
        )
    if "banana" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<circle r="10.5" fill="#FDE68A" stroke="#D97706" stroke-width="1.2"/>'
            '<circle r="7.5" fill="#FEF3C7"/>'
            '<circle r="1.2" fill="#B45309" opacity="0.5"/>'
            "</g>"
        )
    if "apple" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<path d="M-12,4 C-6,-10 6,-10 12,4 Z" fill="#FEF9EB" stroke="#DC2626" stroke-width="2.2"/>'
            "</g>"
        )
    if "potato" in k or "aloo" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<rect x="-10" y="-8" width="20" height="16" rx="5" fill="#F3C774" stroke="#B7791F" stroke-width="1.3"/>'
            '<circle cx="-3" cy="-2" r="1.3" fill="#78350F" opacity="0.6"/>'
            '<circle cx="4" cy="3" r="1.2" fill="#78350F" opacity="0.6"/>'
            "</g>"
        )
    if "chickpea" in k or "chana" in k or "pea" in k or "bean" in k or "rajma" in k:
        fill = "#881337" if "rajma" in k or "kidney" in k else ("#3F8F46" if "pea" in k else "#D8A657")
        stroke = "#4C0519" if "rajma" in k or "kidney" in k else ("#1E5B31" if "pea" in k else "#926223")
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            f'<ellipse rx="7.5" ry="6" fill="{fill}" stroke="{stroke}" stroke-width="1.1"/>'
            "</g>"
        )
    if "onion" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<circle r="9" fill="none" stroke="#9D174D" stroke-width="2.4" opacity="0.85"/>'
            '<circle r="5.5" fill="none" stroke="#F472B6" stroke-width="1.4" opacity="0.7"/>'
            "</g>"
        )
    if "garlic" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<ellipse rx="7" ry="5" fill="#FEFCE8" stroke="#D4A373" stroke-width="1.3"/>'
            '<ellipse rx="3" ry="2" fill="#FDE68A" opacity="0.7"/>'
            "</g>"
        )
    if "chicken" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<rect x="-14" y="-7" width="28" height="14" rx="6" fill="#D98A4E" stroke="#9A4E1C" stroke-width="1.2"/>'
            '<line x1="-8" y1="-5" x2="-3" y2="5" stroke="#78350F" stroke-width="1.8" opacity="0.5"/>'
            '<line x1="2" y1="-5" x2="7" y2="5" stroke="#78350F" stroke-width="1.8" opacity="0.5"/>'
            "</g>"
        )
    if "fish" in k or "salmon" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<path d="M-24,-10 Q0,-16 24,-6 L22,10 Q0,14 -24,8 Z" fill="#F08A6C" stroke="#B44D31" stroke-width="1.4"/>'
            '<path d="M-12,-7 L-10,7 M0,-9 L2,8 M12,-6 L13,7" stroke="#FDE2D7" stroke-width="1.8" opacity="0.65"/>'
            "</g>"
        )
    if "pepper" in k or "chilli" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<path d="M-11,-3 Q0,-10 11,-2 Q4,8 -11,-3 Z" fill="#16A34A" stroke="#14532D" stroke-width="1.2"/>'
            "</g>"
        )
    if "lemon" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<path d="M-13,4 A13,13 0 0,1 13,4 Z" fill="#FACC15" stroke="#CA8A04" stroke-width="1.5"/>'
            "</g>"
        )
    if "cauliflower" in k or "gobi" in k:
        return (
            f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
            '<circle cx="-4" cy="0" r="6" fill="#FEF9EC" stroke="#D6C69C" stroke-width="1.1"/>'
            '<circle cx="4" cy="-2" r="5.5" fill="#FFFDF7" stroke="#D6C69C" stroke-width="1.1"/>'
            '<circle cx="1" cy="4" r="5" fill="#FDE68A" stroke="#D6C69C" stroke-width="1.1"/>'
            "</g>"
        )
    return (
        f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({angle:.1f})">'
        f'<circle r="{4 + (seed % 3)}" fill="#4A8B82" opacity="0.85"/>'
        "</g>"
    )


def _detect_dish_archetype(name: str, category: str) -> str:
    n = (name or "").lower()
    c = (category or "").lower()
    if any(k in n for k in ("smoothie", "detox")):
        return "smoothie_glass"
    if any(k in n for k in ("parfait", "oats jar", "jar")):
        return "jar"
    if any(k in n for k in ("kheer", "halwa")) or "dessert" in c and "toast" not in n:
        return "dessert_bowl"
    if any(k in n for k in ("soup", "rasam")):
        return "soup"
    if any(k in n for k in ("toast", "bruschetta", "crouton", "strata")):
        return "toast"
    if any(k in n for k in ("skewer", "tikka")):
        return "skewers"
    if any(k in n for k in ("pasta",)):
        return "pasta"
    if any(k in n for k in ("pancake", "tikki", "paratha", "chilla")):
        return "flatbread"
    if any(k in n for k in ("omelette", "bhurji", "shakshuka", "tortilla", "skillet")):
        return "skillet_egg"
    if any(k in n for k in ("fish", "chicken & roasted")):
        return "protein_plate"
    if any(k in n for k in ("bake", "hash", "jeera aloo", "aloo palak")):
        return "roasted_pan"
    if any(k in n for k in ("salad", "chaat", "buddha bowl", "power bowl")):
        return "salad_bowl"
    if any(k in n for k in ("rice", "pulao", "khichdi", "chawal")):
        return "rice_bowl"
    if any(k in n for k in ("oats", "upma", "porridge")):
        return "porridge_bowl"
    if any(k in n for k in ("curry", "masala", "dal", "palak", "kadai")):
        return "curry_kadai"
    return "salad_bowl"


def generate_recipe_svg(
    name: str,
    category: str = "",
    dietary_category: str = "",
    ingredients: Sequence[str] = (),
) -> str:
    """Create a rich, unique 16:10 culinary dish SVG tailored to the recipe."""
    seed = _hash_int(f"{name}|{category}|{','.join(ingredients)}")
    bg1, bg2, plate_col, rim_col = _table_palette(seed)
    n_low = (name or "").lower()
    ing_list = list(ingredients) or ["Spinach", "Tomatoes", "Onions"]
    archetype = _detect_dish_archetype(name, category)

    # Distinct curry/sauce/base hue per dish name
    if any(k in n_low for k in ("spinach", "palak", "green")):
        sauce_main, sauce_hi = "#2F6F44", "#499B62"
    elif any(k in n_low for k in ("tomato", "shakshuka", "rajma", "rasam")):
        sauce_main, sauce_hi = "#C53A26", "#E3644B"
    elif any(k in n_low for k in ("dal", "lentil", "khichdi", "oats", "upma")):
        sauce_main, sauce_hi = "#D9922B", "#F2BE54"
    elif any(k in n_low for k in ("carrot", "halwa")):
        sauce_main, sauce_hi = "#D95F18", "#F98B38"
    elif any(k in n_low for k in ("kheer", "milk", "cream", "curd")):
        sauce_main, sauce_hi = "#F7F1E3", "#FFFDF8"
    elif any(k in n_low for k in ("chana", "chickpea", "masala", "curry")):
        sauce_main, sauce_hi = "#B95822", "#DC7B3E"
    else:
        sauce_main, sauce_hi = "#C97D32", "#E6A353"

    # Place ingredient garnishes around plate
    garnishes = []
    count = max(8, min(14, len(ing_list) * 2 + 4))
    for idx in range(count):
        ing = ing_list[idx % len(ing_list)]
        ang = ((idx * 137.5 + (seed % 60)) % 360)
        rad = 38 + ((idx * 23 + seed) % 66)
        import math

        gx = 400 + math.cos(math.radians(ang)) * rad * 1.15
        gy = 252 + math.sin(math.radians(ang)) * rad * 0.72
        garnishes.append(_draw_ingredient_garnish(ing, gx, gy, (ang + idx * 25) % 360, seed + idx))

    garnish_svg = "\n    ".join(garnishes)

    # Cutlery & napkin props (varied per seed so adjacent dishes feel distinct)
    napkin = (
        '<path d="M-20,320 L185,500 L-20,500 Z" fill="#E3DDD0" opacity="0.72"/>'
        if seed % 2 == 0
        else '<path d="M635,0 L820,0 L820,210 Z" fill="#E3DDD0" opacity="0.65"/>'
    )
    spoon = (
        '<g transform="translate(650,255) rotate(12)" opacity="0.9">'
        '<rect x="-4" y="-12" width="8" height="125" rx="4" fill="#9AA3A0"/>'
        '<ellipse cx="0" cy="-32" rx="18" ry="26" fill="#C2C9C6" stroke="#8C9592" stroke-width="1.5"/>'
        "</g>"
        if seed % 3 != 1
        else '<g transform="translate(145,250) rotate(-14)" opacity="0.9">'
        '<rect x="-4" y="-10" width="8" height="130" rx="4" fill="#A6957E"/>'
        '<path d="M-12,-46 L-12,-14 Q0,-4 12,-14 L12,-46 M-4,-46 L-4,-18 M4,-46 L4,-18" fill="none" stroke="#9AA3A0" stroke-width="3.2" stroke-linecap="round"/>'
        "</g>"
    )

    center_art = ""
    if archetype == "toast":
        top1 = garnishes[0] if garnishes else ""
        top2 = garnishes[1] if len(garnishes) > 1 else ""
        center_art = f"""
        <ellipse cx="400" cy="264" rx="215" ry="155" fill="#000000" opacity="0.08"/>
        <ellipse cx="400" cy="252" rx="212" ry="152" fill="{plate_col}" stroke="{rim_col}" stroke-width="4"/>
        <ellipse cx="400" cy="252" rx="176" ry="122" fill="none" stroke="{rim_col}" stroke-width="1.5" opacity="0.55"/>
        <g transform="translate(335,235) rotate(-12)">
          <rect x="-72" y="-58" width="144" height="118" rx="22" fill="#A7672A"/>
          <rect x="-64" y="-50" width="128" height="102" rx="16" fill="#E9C788"/>
          <path d="M-45,-32 Q0,-42 44,-28 Q50,12 36,36 Q-10,44 -48,26 Z" fill="{sauce_main}" opacity="0.88"/>
          {top1}
        </g>
        <g transform="translate(465,268) rotate(8)">
          <rect x="-72" y="-58" width="144" height="118" rx="22" fill="#9E5E24"/>
          <rect x="-64" y="-50" width="128" height="102" rx="16" fill="#ECCD94"/>
          <path d="M-42,-28 Q4,-38 46,-22 Q48,18 32,38 Q-14,40 -46,22 Z" fill="{sauce_hi}" opacity="0.9"/>
          {top2}
        </g>
        {garnish_svg}
        """
    elif archetype == "skillet_egg":
        center_art = f"""
        <ellipse cx="400" cy="266" rx="185" ry="145" fill="#000000" opacity="0.12"/>
        <rect x="552" y="238" width="125" height="24" rx="12" transform="rotate(14 552 250)" fill="#2D3331"/>
        <circle cx="400" cy="250" r="168" fill="#232826" stroke="#3B4240" stroke-width="6"/>
        <circle cx="400" cy="250" r="150" fill="#2E3533"/>
        <circle cx="400" cy="250" r="136" fill="{sauce_main}" opacity="0.9"/>
        {garnish_svg}
        <g transform="translate(352,226)">
          <ellipse rx="42" ry="34" fill="#FFFDF7" opacity="0.95"/>
          <circle cx="2" cy="-2" r="16" fill="#F59E0B"/>
          <circle cx="-3" cy="-6" r="5" fill="#FEF3C7" opacity="0.8"/>
        </g>
        <g transform="translate(448,266)">
          <ellipse rx="40" ry="32" fill="#FFFDF7" opacity="0.95"/>
          <circle cx="-2" cy="1" r="15" fill="#F59E0B"/>
          <circle cx="-6" cy="-4" r="4.5" fill="#FEF3C7" opacity="0.8"/>
        </g>
        """
    elif archetype == "flatbread":
        center_art = f"""
        <ellipse cx="400" cy="266" rx="205" ry="150" fill="#000000" opacity="0.09"/>
        <circle cx="400" cy="252" r="172" fill="{plate_col}" stroke="{rim_col}" stroke-width="4"/>
        <circle cx="385" cy="256" r="126" fill="#D59546" stroke="#A6651E" stroke-width="3"/>
        <circle cx="395" cy="244" r="118" fill="#E3AD5B" stroke="#B77829" stroke-width="2.5"/>
        <ellipse cx="362" cy="215" rx="22" ry="13" fill="#9A5416" opacity="0.45"/>
        <ellipse cx="425" cy="265" rx="26" ry="15" fill="#9A5416" opacity="0.4"/>
        <ellipse cx="365" cy="285" rx="18" ry="11" fill="#9A5416" opacity="0.38"/>
        <circle cx="520" cy="195" r="44" fill="#FFFFFF" stroke="{rim_col}" stroke-width="3"/>
        <circle cx="520" cy="195" r="35" fill="{sauce_hi}"/>
        {garnish_svg}
        """
    elif archetype == "soup":
        center_art = f"""
        <ellipse cx="400" cy="268" rx="178" ry="140" fill="#000000" opacity="0.09"/>
        <circle cx="400" cy="252" r="168" fill="{plate_col}" stroke="{rim_col}" stroke-width="4"/>
        <circle cx="400" cy="252" r="134" fill="{sauce_main}"/>
        <circle cx="400" cy="252" r="116" fill="{sauce_hi}" opacity="0.45"/>
        <path d="M335,235 Q395,185 458,238 Q485,295 405,310 Q345,305 358,255" fill="none" stroke="#FFFBEB" stroke-width="5.5" stroke-linecap="round" opacity="0.82"/>
        {garnish_svg}
        <g transform="translate(565,318) rotate(-18)">
          <rect x="-46" y="-26" width="92" height="52" rx="10" fill="#B57536"/>
          <rect x="-40" y="-20" width="80" height="40" rx="7" fill="#E9C88E"/>
        </g>
        """
    elif archetype == "rice_bowl":
        rice_dots = "".join(
            f'<ellipse cx="{320 + ((i * 37 + seed) % 160)}" cy="{190 + ((i * 29 + seed) % 125)}" rx="5.2" ry="2.2" transform="rotate({(i * 43) % 180} {320 + ((i * 37 + seed) % 160)} {190 + ((i * 29 + seed) % 125)})" fill="#FFFDF8" stroke="#E5DEC9" stroke-width="0.6"/>'
            for i in range(44)
        )
        side_fill = sauce_main if any(k in n_low for k in ("dal", "rajma", "rasam")) else "#F8F3E6"
        center_art = f"""
        <ellipse cx="400" cy="268" rx="184" ry="145" fill="#000000" opacity="0.1"/>
        <circle cx="400" cy="252" r="166" fill="{plate_col}" stroke="{rim_col}" stroke-width="5"/>
        <circle cx="400" cy="252" r="144" fill="#F7F1E2"/>
        <path d="M400,108 A144,144 0 0,1 400,396 Z" fill="{side_fill}" opacity="0.88"/>
        {rice_dots}
        {garnish_svg}
        """
    elif archetype == "curry_kadai":
        center_art = f"""
        <ellipse cx="400" cy="268" rx="188" ry="148" fill="#000000" opacity="0.11"/>
        <path d="M210,252 Q210,222 232,226 M590,252 Q590,222 568,226" fill="none" stroke="#9E572C" stroke-width="8" stroke-linecap="round"/>
        <circle cx="400" cy="252" r="162" fill="#B86B3B" stroke="#854520" stroke-width="4"/>
        <circle cx="400" cy="252" r="144" fill="{sauce_main}"/>
        <ellipse cx="385" cy="236" rx="108" ry="86" fill="{sauce_hi}" opacity="0.45"/>
        <path d="M350,245 Q400,205 450,248" fill="none" stroke="#FFFBEB" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
        {garnish_svg}
        """
    elif archetype == "smoothie_glass":
        center_art = f"""
        <ellipse cx="400" cy="396" rx="115" ry="28" fill="#000000" opacity="0.1"/>
        <rect x="440" y="62" width="12" height="190" rx="6" transform="rotate(14 440 62)" fill="#183B37"/>
        <path d="M312,135 L488,135 L462,388 Q400,404 338,388 Z" fill="#FFFFFF" fill-opacity="0.72" stroke="#D1D8D4" stroke-width="4"/>
        <path d="M322,165 L478,165 L454,376 Q400,390 346,376 Z" fill="{sauce_main}"/>
        <ellipse cx="400" cy="165" rx="78" ry="16" fill="{sauce_hi}"/>
        {garnish_svg}
        """
    elif archetype == "jar":
        center_art = f"""
        <ellipse cx="400" cy="402" rx="120" ry="26" fill="#000000" opacity="0.1"/>
        <rect x="306" y="118" width="188" height="274" rx="34" fill="#FFFFFF" fill-opacity="0.75" stroke="#CFD8D4" stroke-width="4"/>
        <rect x="318" y="295" width="164" height="84" rx="20" fill="#F6EFE0"/>
        <rect x="318" y="232" width="164" height="68" fill="#E3C996"/>
        <rect x="318" y="170" width="164" height="65" fill="#FFFDF8"/>
        <ellipse cx="400" cy="170" rx="82" ry="15" fill="#FDE68A"/>
        {garnish_svg}
        """
    elif archetype == "pasta":
        ribbons = "".join(
            f'<path d="M{295 + (i % 4) * 35},{205 + (i // 4) * 28} Q{370 + (i % 3) * 25},{175 + (i % 2) * 55} {475 - (i % 4) * 20},{235 + (i % 3) * 25}" fill="none" stroke="#F6D57A" stroke-width="9" stroke-linecap="round"/>'
            for i in range(11)
        )
        center_art = f"""
        <ellipse cx="400" cy="268" rx="192" ry="148" fill="#000000" opacity="0.09"/>
        <circle cx="400" cy="252" r="172" fill="{plate_col}" stroke="{rim_col}" stroke-width="4"/>
        <circle cx="400" cy="252" r="134" fill="#F3EBD8"/>
        {ribbons}
        {garnish_svg}
        """
    elif archetype == "skewers":
        center_art = f"""
        <ellipse cx="400" cy="268" rx="220" ry="135" fill="#000000" opacity="0.09"/>
        <rect x="190" y="138" width="420" height="224" rx="28" fill="{plate_col}" stroke="{rim_col}" stroke-width="4"/>
        <line x1="225" y1="205" x2="575" y2="205" stroke="#B68A56" stroke-width="5" stroke-linecap="round"/>
        <line x1="225" y1="295" x2="575" y2="295" stroke="#B68A56" stroke-width="5" stroke-linecap="round"/>
        {garnish_svg}
        """
    elif archetype == "dessert_bowl":
        center_art = f"""
        <ellipse cx="400" cy="270" rx="170" ry="135" fill="#000000" opacity="0.1"/>
        <circle cx="400" cy="252" r="154" fill="#D4AF63" stroke="#9B7732" stroke-width="5"/>
        <circle cx="400" cy="252" r="136" fill="{sauce_main}"/>
        <ellipse cx="388" cy="238" rx="95" ry="74" fill="{sauce_hi}" opacity="0.5"/>
        {garnish_svg}
        """
    else:
        # Salad bowl / protein plate / roasted pan
        center_art = f"""
        <ellipse cx="400" cy="268" rx="190" ry="148" fill="#000000" opacity="0.09"/>
        <circle cx="400" cy="252" r="172" fill="{plate_col}" stroke="{rim_col}" stroke-width="4"/>
        <circle cx="400" cy="252" r="144" fill="#EFF4EC"/>
        <circle cx="385" cy="240" r="112" fill="{sauce_main}" opacity="0.22"/>
        {garnish_svg}
        """

    safe_name = html.escape(name or "", quote=True)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500" role="img" aria-label="{safe_name}">
  <defs>
    <linearGradient id="bg-{seed}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{bg1}"/>
      <stop offset="100%" stop-color="{bg2}"/>
    </linearGradient>
    <radialGradient id="light-{seed}" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="500" fill="url(#bg-{seed})"/>
  <rect width="800" height="500" fill="url(#light-{seed})"/>
  {napkin}
  {spoon}
  {center_art}
</svg>"""


def generate_food_svg(name: str, category: str = "") -> str:
    """Create a distinct 1:1 pantry ingredient illustration matched to item name and category."""
    seed = _hash_int(f"{name}|{category}")
    n = (name or "").strip().lower()
    cat = (category or "").strip().lower()
    bg1, bg2, _, _ = _table_palette(seed)

    art = ""
    if "bread" in n or "loaf" in n or "bun" in n:
        art = """
        <ellipse cx="200" cy="284" rx="115" ry="26" fill="#000000" opacity="0.09"/>
        <path d="M98,255 L98,175 Q98,122 195,122 Q292,122 292,175 L292,255 Q292,272 274,272 L116,272 Q98,272 98,255 Z" fill="#C47D3B" stroke="#8C4E19" stroke-width="5"/>
        <path d="M126,255 L126,184 Q126,144 206,144 Q286,144 286,184 L286,255 Z" fill="#F5DFB0" stroke="#B67332" stroke-width="4"/>
        <circle cx="176" cy="195" r="4" fill="#D5B278" opacity="0.65"/>
        <circle cx="228" cy="212" r="5" fill="#D5B278" opacity="0.65"/>
        <circle cx="195" cy="232" r="3.5" fill="#D5B278" opacity="0.65"/>
        """
    elif "spinach" in n or "palak" in n or "lettuce" in n or "kale" in n:
        art = """
        <ellipse cx="200" cy="306" rx="95" ry="22" fill="#000000" opacity="0.09"/>
        <g transform="translate(155,215) rotate(-22)">
          <path d="M0,-85 C58,-68 68,20 0,72 C-68,20 -58,-68 0,-85 Z" fill="#236B3B" stroke="#164A27" stroke-width="4"/>
          <path d="M0,-64 L0,84" stroke="#6EC484" stroke-width="4" stroke-linecap="round"/>
        </g>
        <g transform="translate(238,202) rotate(18)">
          <path d="M0,-82 C55,-65 65,18 0,70 C-65,18 -55,-65 0,-82 Z" fill="#2F854A" stroke="#184E29" stroke-width="4"/>
          <path d="M0,-62 L0,84" stroke="#84D498" stroke-width="4" stroke-linecap="round"/>
        </g>
        <g transform="translate(196,192)">
          <path d="M0,-86 C58,-66 68,22 0,76 C-68,22 -58,-66 0,-86 Z" fill="#379857" stroke="#1B5B30" stroke-width="4"/>
          <path d="M0,-65 L0,96" stroke="#9AE0AC" stroke-width="4.5" stroke-linecap="round"/>
        </g>
        """
    elif "paneer" in n or "tofu" in n or "cheese" in n:
        art = """
        <ellipse cx="200" cy="296" rx="115" ry="24" fill="#000000" opacity="0.09"/>
        <ellipse cx="200" cy="264" rx="124" ry="54" fill="#4E9659" stroke="#2D6A37" stroke-width="4"/>
        <rect x="128" y="182" width="66" height="58" rx="10" fill="#FFFDF6" stroke="#D8CEB6" stroke-width="3.5"/>
        <rect x="202" y="168" width="68" height="60" rx="10" fill="#FCF7E8" stroke="#D8CEB6" stroke-width="3.5"/>
        <rect x="164" y="216" width="70" height="58" rx="10" fill="#FFFFFF" stroke="#D8CEB6" stroke-width="3.5"/>
        <circle cx="198" cy="204" r="6" fill="#2E7D47"/>
        """
    elif "banana" in n:
        art = """
        <ellipse cx="205" cy="306" rx="105" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M110,255 Q195,290 292,180 Q312,155 294,142 Q212,235 118,226 Q98,236 110,255 Z" fill="#EAB308" stroke="#A16207" stroke-width="4"/>
        <path d="M98,228 Q190,264 284,145 Q300,122 280,112 Q202,208 106,200 Q88,210 98,228 Z" fill="#FACC15" stroke="#A16207" stroke-width="4"/>
        <rect x="275" y="102" width="18" height="24" rx="4" transform="rotate(28 275 102)" fill="#78350F"/>
        """
    elif "milk" in n:
        art = """
        <ellipse cx="200" cy="322" rx="76" ry="20" fill="#000000" opacity="0.1"/>
        <path d="M168,94 L232,94 L232,126 L256,165 L256,302 Q256,318 238,318 L162,318 Q144,318 144,302 L144,165 L168,126 Z" fill="#FFFFFF" stroke="#B7C6C0" stroke-width="4"/>
        <rect x="162" y="74" width="76" height="24" rx="8" fill="#183B37"/>
        <rect x="148" y="205" width="104" height="58" fill="#DDF7CB"/>
        <path d="M148,185 L252,185 L252,302 Q252,312 238,312 L162,312 Q148,312 148,302 Z" fill="#FBFBF8" opacity="0.65"/>
        """
    elif "tomato" in n:
        art = """
        <ellipse cx="200" cy="306" rx="112" ry="22" fill="#000000" opacity="0.09"/>
        <circle cx="152" cy="236" r="56" fill="#DC2626" stroke="#991B1B" stroke-width="4"/>
        <circle cx="246" cy="242" r="52" fill="#EF4444" stroke="#991B1B" stroke-width="4"/>
        <circle cx="198" cy="184" r="54" fill="#E12D2D" stroke="#991B1B" stroke-width="4"/>
        <path d="M198,132 L182,118 M198,132 L214,116 M198,132 L198,110" stroke="#15803D" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="180" cy="166" rx="14" ry="7" transform="rotate(-25 180 166)" fill="#FFFFFF" opacity="0.35"/>
        """
    elif "egg" in n:
        art = """
        <ellipse cx="200" cy="302" rx="115" ry="24" fill="#000000" opacity="0.09"/>
        <ellipse cx="145" cy="228" rx="44" ry="56" transform="rotate(-12 145 228)" fill="#E6B88A" stroke="#A16E41" stroke-width="4"/>
        <ellipse cx="252" cy="232" rx="44" ry="56" transform="rotate(14 252 232)" fill="#D9A372" stroke="#9A6438" stroke-width="4"/>
        <ellipse cx="198" cy="204" rx="46" ry="60" fill="#F4CFA4" stroke="#A67245" stroke-width="4"/>
        <ellipse cx="182" cy="182" rx="10" ry="18" transform="rotate(-18 182 182)" fill="#FFFFFF" opacity="0.4"/>
        """
    elif "yogurt" in n or "curd" in n or "dahi" in n:
        art = """
        <ellipse cx="200" cy="312" rx="92" ry="22" fill="#000000" opacity="0.1"/>
        <path d="M114,186 L286,186 L264,296 Q200,318 136,296 Z" fill="#C26A46" stroke="#8C4223" stroke-width="4"/>
        <ellipse cx="200" cy="186" rx="86" ry="24" fill="#FFFDF8" stroke="#8C4223" stroke-width="4"/>
        <ellipse cx="200" cy="186" rx="68" ry="16" fill="#F5EFE2"/>
        <path d="M200,180 C216,162 232,172 220,188 Z" fill="#2E7D47"/>
        """
    elif "carrot" in n:
        art = """
        <ellipse cx="200" cy="316" rx="102" ry="20" fill="#000000" opacity="0.09"/>
        <g transform="translate(200,210) rotate(28)">
          <path d="M-24,-92 L24,-92 L6,105 Q0,118 -6,105 Z" fill="#F97316" stroke="#C2410C" stroke-width="4"/>
          <path d="M0,-92 L-16,-132 M0,-92 L0,-138 M0,-92 L16,-132" stroke="#16A34A" stroke-width="6" stroke-linecap="round"/>
        </g>
        <g transform="translate(172,222) rotate(-18)">
          <path d="M-22,-84 L22,-84 L5,96 Q0,108 -5,96 Z" fill="#FB923C" stroke="#C2410C" stroke-width="4"/>
          <path d="M0,-84 L-14,-120 M0,-84 L0,-126 M0,-84 L14,-120" stroke="#15803D" stroke-width="6" stroke-linecap="round"/>
        </g>
        """
    elif "apple" in n:
        art = """
        <ellipse cx="200" cy="306" rx="105" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M200,154 C155,132 108,164 114,226 C120,282 162,304 200,294 C238,304 280,282 286,226 C292,164 245,132 200,154 Z" fill="#DC2626" stroke="#991B1B" stroke-width="4"/>
        <path d="M200,152 Q204,118 218,104" stroke="#78350F" stroke-width="6" fill="none" stroke-linecap="round"/>
        <path d="M204,132 C232,112 254,126 236,148 C222,152 208,144 204,132 Z" fill="#22C55E" stroke="#15803D" stroke-width="3"/>
        <ellipse cx="156" cy="196" rx="12" ry="22" transform="rotate(-18 156 196)" fill="#FFFFFF" opacity="0.3"/>
        """
    elif "potato" in n:
        art = """
        <ellipse cx="200" cy="300" rx="115" ry="24" fill="#000000" opacity="0.09"/>
        <ellipse cx="152" cy="226" rx="64" ry="48" transform="rotate(-14 152 226)" fill="#D6A868" stroke="#8C6232" stroke-width="4"/>
        <ellipse cx="242" cy="238" rx="60" ry="44" transform="rotate(16 242 238)" fill="#C99656" stroke="#8C6232" stroke-width="4"/>
        <ellipse cx="198" cy="186" rx="58" ry="42" fill="#E3BC7E" stroke="#8C6232" stroke-width="4"/>
        <circle cx="182" cy="176" r="3" fill="#78350F" opacity="0.55"/>
        <circle cx="216" cy="192" r="3" fill="#78350F" opacity="0.55"/>
        """
    elif "onion" in n:
        art = """
        <ellipse cx="200" cy="306" rx="108" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M200,104 C214,134 268,162 268,224 C268,268 238,292 200,292 C162,292 132,268 132,224 C132,162 186,134 200,104 Z" fill="#9D174D" stroke="#6B0F35" stroke-width="4"/>
        <path d="M200,115 Q176,200 184,288 M200,115 Q224,200 216,288" fill="none" stroke="#F472B6" stroke-width="2.5" opacity="0.45"/>
        <circle cx="255" cy="252" r="38" fill="#FCE7F3" stroke="#9D174D" stroke-width="4"/>
        <circle cx="255" cy="252" r="24" fill="none" stroke="#BE185D" stroke-width="2.5"/>
        """
    elif "garlic" in n:
        art = """
        <ellipse cx="200" cy="304" rx="95" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M200,108 C208,142 264,174 264,234 C264,274 236,292 200,292 C164,292 136,274 136,234 C136,174 192,142 200,108 Z" fill="#FAF5EB" stroke="#C8BCA8" stroke-width="4"/>
        <path d="M200,126 Q172,210 176,288 M200,126 Q228,210 224,288" fill="none" stroke="#D6C8B4" stroke-width="3"/>
        <ellipse cx="268" cy="262" rx="22" ry="15" transform="rotate(-24 268 262)" fill="#FFFDF8" stroke="#C8BCA8" stroke-width="3.5"/>
        """
    elif "rice" in n:
        grains = "".join(
            f'<ellipse cx="{145 + ((i * 23) % 110)}" cy="{170 + ((i * 17) % 45)}" rx="6" ry="2.6" transform="rotate({(i * 31) % 180} {145 + ((i * 23) % 110)} {170 + ((i * 17) % 45)})" fill="#FFFFFF" stroke="#E5DEC9" stroke-width="0.8"/>'
            for i in range(28)
        )
        art = f"""
        <ellipse cx="200" cy="308" rx="108" ry="22" fill="#000000" opacity="0.1"/>
        <path d="M104,195 L296,195 Q282,296 200,296 Q118,296 104,195 Z" fill="#8B5A2B" stroke="#5C3A1B" stroke-width="4"/>
        <path d="M114,195 Q200,128 286,195 Z" fill="#FFFDF7"/>
        {grains}
        """
    elif "oats" in n:
        flakes = "".join(
            f'<ellipse cx="{145 + ((i * 29) % 110)}" cy="{174 + ((i * 19) % 42)}" rx="9" ry="5" transform="rotate({(i * 47) % 180} {145 + ((i * 29) % 110)} {174 + ((i * 19) % 42)})" fill="#E9CFA0" stroke="#B6935B" stroke-width="1.2"/>'
            for i in range(22)
        )
        art = f"""
        <ellipse cx="200" cy="308" rx="108" ry="22" fill="#000000" opacity="0.1"/>
        <path d="M104,195 L296,195 Q282,296 200,296 Q118,296 104,195 Z" fill="#FFFFFF" stroke="#CFD8D4" stroke-width="4"/>
        <path d="M114,195 Q200,136 286,195 Z" fill="#F3E2C1"/>
        {flakes}
        """
    elif "chickpea" in n or "chana" in n or "lentil" in n or "pea" in n:
        bean_col = "#3F8F46" if "pea" in n else ("#D97706" if "lentil" in n else "#DEB36F")
        bean_str = "#14532D" if "pea" in n else ("#92400E" if "lentil" in n else "#9E7232")
        dots = "".join(
            f'<circle cx="{140 + ((i * 27) % 120)}" cy="{172 + ((i * 21) % 45)}" r="10" fill="{bean_col}" stroke="{bean_str}" stroke-width="2"/>'
            for i in range(18)
        )
        art = f"""
        <ellipse cx="200" cy="308" rx="108" ry="22" fill="#000000" opacity="0.1"/>
        <path d="M104,195 L296,195 Q282,296 200,296 Q118,296 104,195 Z" fill="#183B37"/>
        {dots}
        """
    elif "chicken" in n or "meat" in cat:
        art = """
        <ellipse cx="200" cy="296" rx="112" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M126,216 C126,158 214,142 268,184 C298,208 282,262 222,264 C162,266 126,252 126,216 Z" fill="#F4B6A4" stroke="#B8624D" stroke-width="4"/>
        <path d="M158,194 Q205,180 248,208" fill="none" stroke="#FFFFFF" stroke-width="4" opacity="0.55" stroke-linecap="round"/>
        """
    elif "fish" in n or "salmon" in n or "seafood" in cat:
        art = """
        <ellipse cx="200" cy="292" rx="115" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M112,188 Q205,146 288,186 L278,248 Q200,278 112,240 Z" fill="#F08A6C" stroke="#B44D31" stroke-width="4"/>
        <path d="M148,175 L154,244 M192,168 L198,252 M238,174 L242,248" stroke="#FFE6DE" stroke-width="5" opacity="0.7"/>
        """
    elif "lemon" in n or "orange" in n or "mango" in n:
        c_fill = "#FACC15" if "lemon" in n else ("#FB923C" if "orange" in n else "#F59E0B")
        c_str = "#CA8A04" if "lemon" in n else "#C2410C"
        art = f"""
        <ellipse cx="200" cy="296" rx="95" ry="22" fill="#000000" opacity="0.09"/>
        <ellipse cx="200" cy="212" rx="82" ry="64" fill="{c_fill}" stroke="{c_str}" stroke-width="4"/>
        <path d="M200,148 C218,128 242,136 226,156 Z" fill="#22C55E" stroke="#15803D" stroke-width="3"/>
        """
    elif "berr" in n or "strawberr" in n or "blueberr" in n:
        b_col = "#2563EB" if "blue" in n else "#E11D48"
        b_str = "#1E3A8A" if "blue" in n else "#881337"
        art = f"""
        <ellipse cx="200" cy="300" rx="102" ry="22" fill="#000000" opacity="0.09"/>
        <circle cx="154" cy="236" r="40" fill="{b_col}" stroke="{b_str}" stroke-width="4"/>
        <circle cx="242" cy="236" r="40" fill="{b_col}" stroke="{b_str}" stroke-width="4"/>
        <circle cx="198" cy="184" r="42" fill="{b_col}" stroke="{b_str}" stroke-width="4"/>
        <path d="M180,142 L198,126 L216,142" fill="#22C55E" stroke="#15803D" stroke-width="3"/>
        """
    elif "avocado" in n:
        art = """
        <ellipse cx="200" cy="308" rx="92" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M200,112 C236,112 268,186 268,238 C268,278 238,300 200,300 C162,300 132,278 132,238 C132,186 164,112 200,112 Z" fill="#166534" stroke="#14532D" stroke-width="4"/>
        <path d="M200,126 C228,126 254,190 254,236 C254,268 230,286 200,286 C170,286 146,268 146,236 C146,190 172,126 200,126 Z" fill="#BEF264"/>
        <circle cx="200" cy="238" r="30" fill="#78350F" stroke="#451A03" stroke-width="3"/>
        """
    elif "broccoli" in n or "cauliflower" in n or "gobi" in n:
        fl_fill = "#FFFBEB" if "cauli" in n or "gobi" in n else "#16A34A"
        fl_str = "#D6C69C" if "cauli" in n or "gobi" in n else "#14532D"
        art = f"""
        <ellipse cx="200" cy="308" rx="92" ry="22" fill="#000000" opacity="0.09"/>
        <path d="M178,215 L222,215 L212,292 L188,292 Z" fill="#65A30D" stroke="#365314" stroke-width="4"/>
        <circle cx="152" cy="196" r="42" fill="{fl_fill}" stroke="{fl_str}" stroke-width="4"/>
        <circle cx="248" cy="196" r="42" fill="{fl_fill}" stroke="{fl_str}" stroke-width="4"/>
        <circle cx="200" cy="162" r="48" fill="{fl_fill}" stroke="{fl_str}" stroke-width="4"/>
        """
    elif "pepper" in n or "capsicum" in n:
        art = """
        <ellipse cx="200" cy="304" rx="96" ry="22" fill="#000000" opacity="0.09"/>
        <rect x="132" y="148" width="136" height="136" rx="44" fill="#DC2626" stroke="#991B1B" stroke-width="4"/>
        <path d="M200,148 Q206,118 220,108" stroke="#15803D" stroke-width="7" fill="none" stroke-linecap="round"/>
        """
    elif "pasta" in n or "noodle" in n:
        art = """
        <ellipse cx="200" cy="304" rx="108" ry="22" fill="#000000" opacity="0.09"/>
        <circle cx="200" cy="212" r="98" fill="#FFFFFF" stroke="#DDE3DF" stroke-width="4"/>
        <path d="M140,185 Q200,152 260,192 M138,214 Q200,184 262,218 M146,242 Q200,214 254,244" fill="none" stroke="#F59E0B" stroke-width="10" stroke-linecap="round"/>
        """
    elif "butter" in n:
        art = """
        <ellipse cx="200" cy="296" rx="105" ry="22" fill="#000000" opacity="0.09"/>
        <rect x="116" y="176" width="168" height="84" rx="14" fill="#FDE047" stroke="#CA8A04" stroke-width="4"/>
        <line x1="170" y1="176" x2="170" y2="260" stroke="#CA8A04" stroke-width="3" stroke-dasharray="6 4"/>
        """
    else:
        # Category-aware distinct botanical/pantry fallback uniquely seeded by item name
        accent_map = {
            "fruits": ("#E11D48", "#881337"),
            "vegetables": ("#2E8B57", "#14532D"),
            "dairy": ("#F5E6C8", "#B48A4E"),
            "grains": ("#D9A441", "#92621A"),
            "bakery": ("#C97D32", "#7C4412"),
            "beverages": ("#0D9488", "#134E4A"),
            "frozen food": ("#38BDF8", "#0369A1"),
        }
        fill, stroke = accent_map.get(cat, ("#4A8B82", "#183B37"))
        rot = (seed % 50) - 25
        art = f"""
        <ellipse cx="200" cy="298" rx="92" ry="22" fill="#000000" opacity="0.09"/>
        <circle cx="200" cy="214" r="96" fill="#FFFFFF" stroke="#DDE3DF" stroke-width="4"/>
        <g transform="translate(200,214) rotate({rot})">
          <circle r="54" fill="{fill}" stroke="{stroke}" stroke-width="4"/>
          <path d="M0,-54 C18,-76 40,-66 24,-46 Z" fill="#92DE64" stroke="#183B37" stroke-width="3"/>
        </g>
        """

    safe_name = html.escape(name or "", quote=True)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="{safe_name}">
  <defs>
    <linearGradient id="fbg-{seed}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{bg1}"/>
      <stop offset="100%" stop-color="{bg2}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" fill="url(#fbg-{seed})"/>
  {art}
</svg>"""


def svg_to_data_uri(svg_xml: str) -> str:
    b64 = base64.b64encode(svg_xml.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{b64}"


def resolve_recipe_asset_rel(name: str, category: str = "", image_path: str = "") -> str:
    """Return the canonical relative asset path for a recipe."""
    key = (name or "").strip().lower()
    if key in EXACT_RECIPE_PHOTO_MAP:
        return EXACT_RECIPE_PHOTO_MAP[key]
    if image_path and image_path.startswith("assets/images/recipes/"):
        return image_path
    return f"assets/images/recipes/{slugify_name(name)}.svg"


def resolve_food_asset_rel(name: str, image_path: str = "") -> str:
    """Return the canonical relative asset path for known pantry items, if bundled."""
    if image_path and image_path.strip():
        return image_path.strip()
    key = (name or "").strip().lower()
    slug = KNOWN_FOOD_SLUGS.get(key)
    if slug:
        return f"assets/images/foods/{slug}.svg"
    return ""


def get_recipe_image_data_uri(
    name: str,
    category: str = "",
    dietary_category: str = "",
    ingredients: Sequence[str] = (),
) -> str:
    return svg_to_data_uri(generate_recipe_svg(name, category, dietary_category, ingredients))


def get_food_image_data_uri(name: str, category: str = "") -> str:
    return svg_to_data_uri(generate_food_svg(name, category))
