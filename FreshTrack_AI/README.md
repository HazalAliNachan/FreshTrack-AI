# FreshTrack AI

**Smart Food Expiry Tracker and Intelligent Recipe Recommendation System**  
*Track Smarter. Cook Better. Waste Less.*

Aligned with **UN SDG 12** (Responsible Consumption & Production), **UN SDG 2** (Zero Hunger), and **UN SDG 13** (Climate Action).

---

## Core Capabilities

- **Personal Accounts & Data Isolation**: Salted PBKDF2-HMAC-SHA256 password hashing (200,000 iterations) with per-user inventory, shopping list, meal plans, and analytics isolation. Optional one-click Guest Kitchen mode lets visitors explore without exposing credentials.
- **12 Functional Application Pages**: Dashboard, My Food Inventory, Add Food, Expiry Tracker, Recipe Finder, Smart Meal Planner, Shopping List, Food Waste Analytics, Notifications, My Profile, Settings, and About FreshTrack AI.
- **Smart Expiry & Food Safety**: Automatic classification (`Expired`, `Expires Today`, `Urgent`, `Warning`, `Safe`) and explicit distinction between **Use-By** (safety-critical) and **Best-Before** (quality) dates. Expired items are excluded from recipe recommendations.
- **Intelligent Recipe Engine**: 65 recipes across 9 categories ranked via `50% Ingredient Match + 30% Expiry Urgency + 20% Dietary Preference Match` (with optional `scikit-learn` TF-IDF search and automatic ingredient deduction when cooked).
- **PostgreSQL / Supabase + Local SQLite Fallback**: Connects to PostgreSQL/Supabase when `DATABASE_URL` is configured, and falls back seamlessly to local SQLite (`database/freshtrack.db`) for offline development.

---

## Local Development Setup

```bash
cd FreshTrack_AI
python -m venv .venv

# macOS / Linux:
source .venv/bin/activate
# Windows:
# .venv\Scripts\activate

pip install -r requirements.txt
streamlit run app.py
```

By default, leaving `DATABASE_URL` unset uses persistent local SQLite storage in `database/freshtrack.db`.

---

## Cloud Deployment (PostgreSQL / Supabase)

1. Provision a PostgreSQL database (for example on **Supabase**, **Neon**, or **Render PostgreSQL**).
2. Set `DATABASE_URL` in your hosting environment or `.streamlit/secrets.toml` (see `.env.example` and `.streamlit/secrets.toml.example`).
3. On startup, `FreshTrack_AI` automatically runs `database/schema_postgres.sql` and seeds the 65-recipe catalog idempotently.
4. Deploy on **Streamlit Community Cloud** (pointing to `FreshTrack_AI/app.py`), **Render**, **Railway**, or any container host using the included `Dockerfile`.

---

## Running Tests

```bash
python3 -m unittest discover -s FreshTrack_AI/tests -v
```
