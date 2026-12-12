-- FreshTrack AI PostgreSQL / Supabase Database Schema
-- Compatible with PostgreSQL 14+ and Supabase managed Postgres.

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    is_demo INTEGER NOT NULL DEFAULT 0,
    dietary_preference TEXT NOT NULL DEFAULT 'Any',
    household_size INTEGER NOT NULL DEFAULT 2,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_preferences (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    dietary_preference TEXT NOT NULL DEFAULT 'Any',
    allergies TEXT NOT NULL DEFAULT '',
    alert_days_before INTEGER NOT NULL DEFAULT 3,
    low_stock_threshold DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    notify_expiring_tomorrow INTEGER NOT NULL DEFAULT 1,
    notify_expiring_today INTEGER NOT NULL DEFAULT 1,
    notify_expired INTEGER NOT NULL DEFAULT 1,
    notify_low_inventory INTEGER NOT NULL DEFAULT 1,
    notify_meal_plans INTEGER NOT NULL DEFAULT 1,
    email_reminders_enabled INTEGER NOT NULL DEFAULT 0,
    reminder_email TEXT NOT NULL DEFAULT '',
    currency_symbol TEXT NOT NULL DEFAULT '₹',
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS food_items (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity DOUBLE PRECISION NOT NULL CHECK (quantity >= 0),
    unit TEXT NOT NULL,
    purchase_date TEXT NOT NULL,
    expiry_date TEXT NOT NULL,
    date_type TEXT NOT NULL DEFAULT 'Best-Before' CHECK (date_type IN ('Use-By', 'Best-Before')),
    storage_location TEXT NOT NULL DEFAULT 'Refrigerator',
    image_path TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    barcode TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'consumed', 'discarded')),
    is_demo_data INTEGER NOT NULL DEFAULT 0,
    date_added TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS recipes (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    dietary_category TEXT NOT NULL,
    cooking_time INTEGER NOT NULL CHECK (cooking_time > 0),
    difficulty TEXT NOT NULL DEFAULT 'Medium',
    servings INTEGER NOT NULL DEFAULT 2,
    image_path TEXT DEFAULT '',
    description TEXT DEFAULT '',
    instructions TEXT NOT NULL,
    calories_est INTEGER DEFAULT 350
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id SERIAL PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    ingredient_name TEXT NOT NULL,
    quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    is_optional INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS consumption_history (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    food_item_id INTEGER REFERENCES food_items(id) ON DELETE SET NULL,
    food_name TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL,
    estimated_weight_kg DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    action TEXT NOT NULL CHECK (action IN ('consumed', 'discarded', 'cooked_recipe')),
    recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
    action_date TEXT NOT NULL DEFAULT CURRENT_DATE::TEXT,
    notes TEXT DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shopping_list (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Other',
    quantity DOUBLE PRECISION NOT NULL CHECK (quantity > 0),
    unit TEXT NOT NULL DEFAULT 'pieces',
    estimated_cost DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_purchased INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS meal_plans (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_date TEXT NOT NULL,
    meal_slot TEXT NOT NULL CHECK (meal_slot IN ('Breakfast', 'Lunch', 'Dinner', 'Snacks')),
    recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL,
    custom_meal_name TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'cooked')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    food_item_id INTEGER REFERENCES food_items(id) ON DELETE CASCADE,
    notification_type TEXT NOT NULL,
    dedupe_key TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'danger')),
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS favourite_recipes (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, recipe_id)
);

CREATE INDEX IF NOT EXISTS idx_food_items_user_status ON food_items(user_id, status, expiry_date);
CREATE INDEX IF NOT EXISTS idx_food_items_category ON food_items(user_id, category);
CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_recipe ON recipe_ingredients(recipe_id);
CREATE INDEX IF NOT EXISTS idx_recipe_ingredients_name ON recipe_ingredients(ingredient_name);
CREATE INDEX IF NOT EXISTS idx_consumption_user_date ON consumption_history(user_id, action_date);
CREATE INDEX IF NOT EXISTS idx_shopping_user ON shopping_list(user_id, is_purchased);
CREATE INDEX IF NOT EXISTS idx_meal_plans_user_date ON meal_plans(user_id, plan_date);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);
