"""
FreshTrack AI - Sustainability Impact Estimator
Aligned with UN SDG 12 (Responsible Consumption & Production),
UN SDG 2 (Zero Hunger), and UN SDG 13 (Climate Action).

All environmental values are transparent, documented estimates calculated
strictly from real user-recorded consumption vs disposal logs.
"""

from __future__ import annotations

from typing import Any, Dict

# Documented reference assumptions (clearly disclosed in the UI):
# - CO2e factor: ~2.5 kg CO2e per kg of household mixed food waste avoided
#   (conservative midpoint derived from FAO Food Wastage Footprint benchmarks).
# - Virtual water factor: ~1,000 litres per kg mixed household groceries.
# - Value factor: ~₹150 / $1.80 equivalent conservative value per kg of mixed food.
CO2E_KG_PER_KG_FOOD = 2.5
WATER_LITRES_PER_KG_FOOD = 1000.0
EST_VALUE_INR_PER_KG_FOOD = 150.0

DOCUMENTED_ASSUMPTIONS = [
    "Weight conversion uses transparent unit estimates (1 kg = 1.0 kg, 1 litre = 1.0 kg, 1 piece ≈ 0.15 kg, 1 packet ≈ 0.25 kg, 1 bottle ≈ 0.50 kg).",
    "Food waste avoided reflects actual logged consumed/cooked quantities from your inventory rather than fabricated projections.",
    "Greenhouse gas estimate uses a conservative 2.5 kg CO₂e per kg of mixed food waste avoided (FAO Food Wastage Footprint reference).",
    "Virtual water estimate uses ~1,000 litres per kg of mixed household groceries.",
    "Economic value estimate uses ~₹150 per kg of mixed groceries; actual savings vary by item and region.",
]


def calculate_sustainability_estimates(
    consumed_kg: float,
    discarded_kg: float,
) -> Dict[str, Any]:
    """Compute documented environmental impact estimates from tracked weights."""
    c_kg = max(0.0, float(consumed_kg))
    d_kg = max(0.0, float(discarded_kg))
    total_tracked = c_kg + d_kg

    # Waste avoided is tracked as the portion successfully consumed/cooked
    # before spoilage. Zero fabricated multipliers.
    waste_avoided_kg = round(c_kg, 2)
    consumption_rate = round((c_kg / total_tracked) * 100.0, 1) if total_tracked > 0 else 0.0

    return {
        "estimated_waste_avoided_kg": waste_avoided_kg,
        "estimated_co2_avoided_kg": round(waste_avoided_kg * CO2E_KG_PER_KG_FOOD, 2),
        "estimated_water_saved_litres": round(waste_avoided_kg * WATER_LITRES_PER_KG_FOOD, 0),
        "estimated_money_saved": round(waste_avoided_kg * EST_VALUE_INR_PER_KG_FOOD, 2),
        "consumption_rate_pct": consumption_rate,
        "total_tracked_kg": round(total_tracked, 2),
        "assumptions": DOCUMENTED_ASSUMPTIONS,
    }
