import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  addDaysIso,
  answerCookingAssistantQuery,
  calculateSustainabilityEstimates,
  checkShoppingDuplicate,
  convertQuantity,
  enrichFoodItem,
  estimateWeightKg,
  MEAL_SLOTS,
  normalizeIngredientName,
  SAMPLE_STARTER_SPECS,
  scoreRecipes,
  summarizeActiveInventory,
  todayIsoDate,
  validateFoodItemInput,
  type FoodItemRaw,
  type RecipeRecord,
} from './src/lib/freshtrack.ts';
import { mapAssetUrl, resolveFoodImageUrl, resolveRecipeImageUrl } from './src/lib/foodImages.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'freshtrack_web.db');
const SCHEMA_PATH = path.join(__dirname, 'FreshTrack_AI', 'database', 'schema.sql');
const RECIPES_PATH = path.join(__dirname, 'FreshTrack_AI', 'data', 'recipes.json');
const SECRET_FILE = path.join(DATA_DIR, '.session_secret');

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (fs.existsSync(SECRET_FILE)) {
    return fs.readFileSync(SECRET_FILE, 'utf8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

const SESSION_SECRET = getSessionSecret();

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

function seedRecipesIfNeeded(): void {
  const rawRecipes = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8')) as Array<{
    name: string;
    category: string;
    dietary_category: string;
    cooking_time: number;
    difficulty: string;
    servings: number;
    image_path: string;
    description: string;
    instructions: string;
    calories_est: number;
    ingredients: Array<{ name: string; quantity: number; unit: string; is_optional?: boolean }>;
  }>;

  const existingRows = db.prepare('SELECT id, name, image_path FROM recipes').all() as Array<{
    id: number;
    name: string;
    image_path: string;
  }>;
  const existingByName = new Map(existingRows.map((row) => [row.name, row]));

  const insertRecipe = db.prepare(`
    INSERT OR IGNORE INTO recipes (
      name, category, dietary_category, cooking_time, difficulty,
      servings, image_path, description, instructions, calories_est
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateImage = db.prepare('UPDATE recipes SET image_path = ? WHERE id = ?');
  const insertIng = db.prepare(`
    INSERT INTO recipe_ingredients (recipe_id, ingredient_name, quantity, unit, is_optional)
    VALUES (?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const r of rawRecipes) {
      const targetImagePath = resolveRecipeImageUrl({
        name: r.name,
        category: r.category,
        image_path: mapAssetUrl(r.image_path || ''),
        ingredients: r.ingredients,
      });
      const existing = existingByName.get(r.name);
      if (existing) {
        if (existing.image_path !== targetImagePath) {
          updateImage.run(targetImagePath, existing.id);
        }
        continue;
      }

      const res = insertRecipe.run(
        r.name,
        r.category,
        r.dietary_category,
        r.cooking_time,
        r.difficulty || 'Medium',
        r.servings || 2,
        targetImagePath,
        r.description || '',
        r.instructions,
        r.calories_est || 350
      );
      const recipeId = Number(res.lastInsertRowid);
      if (recipeId > 0) {
        for (const ing of r.ingredients) {
          insertIng.run(recipeId, ing.name, ing.quantity, ing.unit, ing.is_optional ? 1 : 0);
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

seedRecipesIfNeeded();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.pbkdf2Sync(password, salt, 200_000, 32, 'sha256');
  return `pbkdf2_sha256$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  try {
    const [algo, saltHex, hashHex] = stored.split('$');
    if (algo !== 'pbkdf2_sha256') return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const candidate = crypto.pbkdf2Sync(password, salt, 200_000, 32, 'sha256');
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

function signSessionToken(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string | undefined): number | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid: number };
    return Number.isInteger(parsed.uid) ? parsed.uid : null;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function setSessionCookie(req: Request, res: Response, userId: number): void {
  const token = signSessionToken(userId);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `ft_session=${encodeURIComponent(token)}; HttpOnly; Path=/; ${attrs}; Max-Age=2592000`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    'ft_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0'
  );
}

function sanitizeUser(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    full_name: String(row.full_name),
    email: String(row.email),
    role: String(row.role),
    is_demo: Number(row.is_demo),
    dietary_preference: String(row.dietary_preference),
    household_size: Number(row.household_size),
    created_at: String(row.created_at),
  };
}

function loadUserActiveInventory(userId: number) {
  const rows = db
    .prepare("SELECT * FROM food_items WHERE user_id = ? AND status = 'active' ORDER BY expiry_date ASC")
    .all(userId) as unknown as FoodItemRaw[];
  const today = todayIsoDate();
  return rows.map((r) =>
    enrichFoodItem(
      {
        ...r,
        image_path: resolveFoodImageUrl({
          name: r.name,
          category: r.category,
          image_path: r.image_path,
        }),
      },
      today
    )
  );
}

function loadAllRecipes(): RecipeRecord[] {
  const recipes = db.prepare('SELECT * FROM recipes ORDER BY id ASC').all() as Array<{
    id: number;
    name: string;
    category: string;
    dietary_category: string;
    cooking_time: number;
    difficulty: string;
    servings: number;
    image_path: string;
    description: string;
    instructions: string;
    calories_est: number;
  }>;
  const ings = db.prepare('SELECT * FROM recipe_ingredients ORDER BY id ASC').all() as Array<{
    recipe_id: number;
    ingredient_name: string;
    quantity: number;
    unit: string;
    is_optional: number;
  }>;
  const byRecipe = new Map<number, RecipeRecord['ingredients']>();
  for (const ing of ings) {
    const arr = byRecipe.get(ing.recipe_id) ?? [];
    arr.push({
      name: ing.ingredient_name,
      quantity: Number(ing.quantity),
      unit: ing.unit,
      is_optional: Boolean(ing.is_optional),
    });
    byRecipe.set(ing.recipe_id, arr);
  }
  return recipes.map((r) => {
    const ingredients = byRecipe.get(r.id) ?? [];
    return {
      ...r,
      image_path: resolveRecipeImageUrl({
        name: r.name,
        category: r.category,
        image_path: r.image_path,
        ingredients,
      }),
      ingredients,
    };
  });
}

function getOrCreatePreferences(userId: number) {
  let row = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO user_preferences (user_id) VALUES (?)').run(userId);
    row = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId) as Record<
      string,
      unknown
    >;
  }
  return row;
}

function syncNotifications(userId: number): number {
  const prefs = getOrCreatePreferences(userId);
  const items = loadUserActiveInventory(userId);
  const today = todayIsoDate();
  const tomorrow = addDaysIso(today, 1);
  const lowThresh = Number(prefs.low_stock_threshold ?? 1);

  const candidates: Array<{
    food_item_id: number | null;
    type: string;
    dedupe: string;
    title: string;
    message: string;
    severity: 'info' | 'warning' | 'danger';
  }> = [];

  for (const it of items) {
    if (it.days_remaining < 0 && Number(prefs.notify_expired)) {
      candidates.push({
        food_item_id: it.id,
        type: 'expired',
        dedupe: `expired:${it.id}:${it.expiry_date}`,
        title: `Expired: ${it.name}`,
        message: `${it.name} (${it.quantity} ${it.unit}) passed its ${it.date_type} date on ${it.expiry_date}. ${it.safety_note}`,
        severity: 'danger',
      });
    } else if (it.days_remaining === 0 && Number(prefs.notify_expiring_today)) {
      candidates.push({
        food_item_id: it.id,
        type: 'expires_today',
        dedupe: `expires_today:${it.id}:${it.expiry_date}`,
        title: `Expires Today: ${it.name}`,
        message: `${it.name} (${it.quantity} ${it.unit}) reaches its ${it.date_type} date today. Prioritize cooking it next.`,
        severity: 'warning',
      });
    } else if (it.days_remaining === 1 && Number(prefs.notify_expiring_tomorrow)) {
      candidates.push({
        food_item_id: it.id,
        type: 'expires_tomorrow',
        dedupe: `expires_tomorrow:${it.id}:${it.expiry_date}`,
        title: `Expires Tomorrow: ${it.name}`,
        message: `${it.name} (${it.quantity} ${it.unit}) expires tomorrow (${it.expiry_date}).`,
        severity: 'warning',
      });
    }

    if (Number(prefs.notify_low_inventory) && it.days_remaining >= 0) {
      const isLow =
        (['pieces', 'packets', 'bottles', 'kg', 'litres'].includes(it.unit) && it.quantity <= lowThresh) ||
        (['grams', 'ml'].includes(it.unit) && it.quantity <= 100);
      if (isLow) {
        candidates.push({
          food_item_id: it.id,
          type: 'low_inventory',
          dedupe: `low_stock:${it.id}:${it.quantity}`,
          title: `Low Stock: ${it.name}`,
          message: `Only ${it.quantity} ${it.unit} of ${it.name} left in ${it.storage_location}.`,
          severity: 'info',
        });
      }
    }
  }

  if (Number(prefs.notify_meal_plans)) {
    const plans = db
      .prepare(
        `SELECT mp.id, mp.plan_date, mp.meal_slot, COALESCE(r.name, mp.custom_meal_name) AS title
         FROM meal_plans mp LEFT JOIN recipes r ON mp.recipe_id = r.id
         WHERE mp.user_id = ? AND mp.status = 'planned' AND mp.plan_date BETWEEN ? AND ?`
      )
      .all(userId, today, tomorrow) as Array<{
      id: number;
      plan_date: string;
      meal_slot: string;
      title: string;
    }>;
    for (const p of plans) {
      const when = p.plan_date === today ? 'today' : 'tomorrow';
      candidates.push({
        food_item_id: null,
        type: 'meal_plan',
        dedupe: `meal_plan:${p.id}:${p.plan_date}`,
        title: `Upcoming Meal (${p.meal_slot} ${when})`,
        message: `Planned for ${p.plan_date} (${p.meal_slot}): ${p.title}.`,
        severity: 'info',
      });
    }
  }

  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO notifications (
      user_id, food_item_id, notification_type, dedupe_key, title, message, severity
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  let created = 0;
  for (const c of candidates) {
    const res = insertStmt.run(userId, c.food_item_id, c.type, c.dedupe, c.title, c.message, c.severity);
    if (Number(res.changes) > 0) created += 1;
  }
  return created;
}

function seedSamplePantryForUser(
  userId: number,
  markDemo: boolean
): { added: number; refreshed: number; total: number } {
  const today = todayIsoDate();
  const existingRows = db
    .prepare("SELECT id, name, is_demo_data FROM food_items WHERE user_id = ? AND status = 'active'")
    .all(userId) as Array<{ id: number; name: string; is_demo_data: number }>;
  const existingByName = new Map(existingRows.map((r) => [r.name.trim().toLowerCase(), r]));

  const ins = db.prepare(`
    INSERT INTO food_items (
      user_id, name, category, quantity, unit, purchase_date, expiry_date,
      date_type, storage_location, image_path, notes, status, is_demo_data
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `);
  const updDemo = db.prepare(`
    UPDATE food_items
    SET purchase_date = ?, expiry_date = ?, date_type = ?, storage_location = ?,
        image_path = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `);

  let added = 0;
  let refreshed = 0;
  db.exec('BEGIN');
  try {
    for (const spec of SAMPLE_STARTER_SPECS) {
      const pIso = addDaysIso(today, spec.purchaseOffsetDays);
      const eIso = addDaysIso(today, spec.expiryOffsetDays);
      const imgUrl = resolveFoodImageUrl({ name: spec.name, category: spec.category, image_path: '' });
      const existing = existingByName.get(spec.name.toLowerCase());
      if (existing) {
        if (existing.is_demo_data) {
          updDemo.run(pIso, eIso, spec.dateType, spec.storageLocation, imgUrl, existing.id, userId);
          refreshed += 1;
        }
        continue;
      }
      ins.run(
        userId,
        spec.name,
        spec.category,
        spec.quantity,
        spec.unit,
        pIso,
        eIso,
        spec.dateType,
        spec.storageLocation,
        imgUrl,
        spec.notes,
        markDemo ? 1 : 0
      );
      added += 1;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { added, refreshed, total: SAMPLE_STARTER_SPECS.length };
}

function clearUserInventory(userId: number): number {
  const del = db.prepare("DELETE FROM food_items WHERE user_id = ? AND status = 'active'").run(userId);
  db.prepare('DELETE FROM notifications WHERE user_id = ? AND food_item_id IS NOT NULL').run(userId);
  db.prepare("UPDATE users SET last_login = COALESCE(last_login, datetime('now')) WHERE id = ?").run(userId);
  return Number(del.changes);
}

function seedGuestActivity(userId: number): void {
  const today = todayIsoDate();
  const histIns = db.prepare(`
    INSERT INTO consumption_history (
      user_id, food_name, category, quantity, unit, estimated_weight_kg, action, action_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const rows: Array<[string, string, number, string, number, string, number, string]> = [
    ['Tomatoes', 'Vegetables', 2, 'pieces', 0.3, 'consumed', -6, 'Used in pasta'],
    ['Milk', 'Dairy', 0.5, 'litres', 0.5, 'consumed', -5, 'Morning oats'],
    ['Spinach', 'Vegetables', 200, 'grams', 0.2, 'cooked_recipe', -4, 'Cooked Homestyle Palak Paneer'],
    ['Paneer', 'Dairy', 200, 'grams', 0.2, 'cooked_recipe', -4, 'Cooked Homestyle Palak Paneer'],
    ['Bananas', 'Fruits', 2, 'pieces', 0.3, 'consumed', -3, 'Morning smoothie'],
    ['Yogurt', 'Dairy', 150, 'grams', 0.15, 'discarded', -3, 'Past use-by date'],
    ['Bread', 'Bakery', 2, 'pieces', 0.1, 'consumed', -2, 'Breakfast toast'],
    ['Eggs', 'Dairy', 2, 'pieces', 0.12, 'consumed', -1, 'Omelette'],
    ['Apples', 'Fruits', 1, 'pieces', 0.18, 'consumed', 0, 'Afternoon snack'],
  ];
  for (const [name, cat, qty, unit, kg, action, offset, notes] of rows) {
    histIns.run(userId, name, cat, qty, unit, kg, action, addDaysIso(today, offset), notes);
  }

  const shopIns = db.prepare(`
    INSERT INTO shopping_list (user_id, item_name, category, quantity, unit, estimated_cost, is_purchased, source)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `);
  shopIns.run(userId, 'Lentils', 'Grains', 500, 'grams', 85, 'manual');
  shopIns.run(userId, 'Lemon', 'Fruits', 4, 'pieces', 25, 'recipe');

  const palak = db.prepare("SELECT id FROM recipes WHERE name = 'Homestyle Palak Paneer'").get() as
    | { id: number }
    | undefined;
  if (palak) {
    db.prepare(
      `INSERT INTO meal_plans (user_id, plan_date, meal_slot, recipe_id, notes, status)
       VALUES (?, ?, 'Dinner', ?, 'Prioritize spinach & paneer before expiry', 'planned')`
    ).run(userId, today, palak.id);
  }
}

function computeDashboardKPIs(userId: number) {
  const active = loadUserActiveInventory(userId);
  const totalPurchasedRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ?')
    .get(userId) as { cnt: number };
  const discardedRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ? AND status = 'discarded'")
    .get(userId) as { cnt: number };
  const histRows = db
    .prepare('SELECT * FROM consumption_history WHERE user_id = ?')
    .all(userId) as Array<{ action: string; estimated_weight_kg: number }>;

  const consumedEvents = histRows.filter((r) => r.action === 'consumed' || r.action === 'cooked_recipe');
  const discardedEvents = histRows.filter((r) => r.action === 'discarded');

  const consumedKg = Math.round(consumedEvents.reduce((s, r) => s + Number(r.estimated_weight_kg), 0) * 100) / 100;
  const discardedKg = Math.round(discardedEvents.reduce((s, r) => s + Number(r.estimated_weight_kg), 0) * 100) / 100;
  const sust = calculateSustainabilityEstimates(consumedKg, discardedKg);

  const summary = summarizeActiveInventory(active);

  return {
    total_food_items: summary.total_food_items,
    total_purchased_all_time: Number(totalPurchasedRow.cnt),
    expiring_today: summary.expiring_today,
    expiring_tomorrow: summary.expiring_tomorrow,
    expiring_within_3_days: summary.expiring_within_3_days,
    expired_items: summary.expired_items,
    items_consumed_count: consumedEvents.length,
    items_discarded_count: Math.max(discardedEvents.length, Number(discardedRow.cnt)),
    consumed_kg_estimate: consumedKg,
    discarded_kg_estimate: discardedKg,
    waste_avoided_kg_estimate: sust.estimated_waste_avoided_kg,
    co2_avoided_kg_estimate: sust.estimated_co2_avoided_kg,
    water_saved_litres_estimate: sust.estimated_water_saved_litres,
    savings_currency_estimate: sust.estimated_money_saved,
    consumption_efficiency_pct: sust.consumption_rate_pct,
  };
}

function consumeItemQuantity(
  userId: number,
  itemId: number,
  amountUsed: number,
  action: 'consumed' | 'discarded' | 'cooked_recipe',
  notes = '',
  recipeId: number | null = null
): { ok: boolean; message: string } {
  if (!Number.isFinite(amountUsed) || amountUsed <= 0) {
    return { ok: false, message: 'Quantity used must be greater than zero.' };
  }
  const item = db
    .prepare("SELECT * FROM food_items WHERE id = ? AND user_id = ? AND status = 'active'")
    .get(itemId, userId) as FoodItemRaw | undefined;
  if (!item) {
    return { ok: false, message: 'Active food item not found.' };
  }

  const deducted = Math.min(Number(item.quantity), amountUsed);
  const remaining = Math.round((Number(item.quantity) - deducted) * 10000) / 10000;

  if (remaining <= 1e-6) {
    const newStatus = action === 'discarded' ? 'discarded' : 'consumed';
    db.prepare("UPDATE food_items SET quantity = 0, status = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(
      newStatus,
      itemId,
      userId
    );
  } else {
    db.prepare("UPDATE food_items SET quantity = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(
      remaining,
      itemId,
      userId
    );
  }

  const weightKg = estimateWeightKg(deducted, item.unit);
  db.prepare(
    `INSERT INTO consumption_history (
      user_id, food_item_id, food_name, category, quantity, unit,
      estimated_weight_kg, action, recipe_id, action_date, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    itemId,
    item.name,
    item.category,
    deducted,
    item.unit,
    weightKg,
    action,
    recipeId,
    todayIsoDate(),
    notes || (action === 'discarded' ? 'Discarded item' : 'Consumed from inventory')
  );

  return {
    ok: true,
    message: `Recorded ${deducted} ${item.unit} of '${item.name}' as ${action === 'discarded' ? 'discarded' : 'consumed'}.`,
  };
}

function cookRecipeForUser(userId: number, recipeId: number) {
  const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(recipeId) as
    | { id: number; name: string }
    | undefined;
  if (!recipe) {
    return { ok: false, message: 'Recipe not found.', deducted: [] as string[] };
  }
  const ings = db
    .prepare('SELECT * FROM recipe_ingredients WHERE recipe_id = ?')
    .all(recipeId) as Array<{ ingredient_name: string; quantity: number; unit: string }>;

  const active = loadUserActiveInventory(userId);
  const usable = new Map<string, ReturnType<typeof loadUserActiveInventory>>();
  for (const item of active) {
    if (item.days_remaining < 0 || !item.safe_for_recipe || item.quantity <= 0) continue;
    const norm = normalizeIngredientName(item.name);
    const list = usable.get(norm) ?? [];
    list.push(item);
    usable.set(norm, list);
  }
  for (const list of usable.values()) {
    list.sort((a, b) => a.days_remaining - b.days_remaining);
  }

  const deductedNotes: string[] = [];
  for (const ing of ings) {
    const norm = normalizeIngredientName(ing.ingredient_name);
    const batches = usable.get(norm) ?? [];
    let reqQty = Number(ing.quantity);
    for (const batch of batches) {
      if (reqQty <= 1e-6) break;
      const convNeeded = convertQuantity(reqQty, ing.unit, batch.unit);
      const neededInBatchUnit =
        convNeeded !== null
          ? convNeeded
          : Math.min(batch.quantity, ['pieces', 'packets', 'bottles'].includes(batch.unit) ? 1 : reqQty);
      const toDeduct = Math.min(batch.quantity, neededInBatchUnit);
      if (toDeduct > 0) {
        const res = consumeItemQuantity(
          userId,
          batch.id,
          toDeduct,
          'cooked_recipe',
          `Cooked ${recipe.name}`,
          recipeId
        );
        if (res.ok) {
          deductedNotes.push(`${batch.name}: -${Math.round(toDeduct * 100) / 100} ${batch.unit}`);
          const usedInReq = convertQuantity(toDeduct, batch.unit, ing.unit);
          reqQty -= usedInReq !== null ? usedInReq : reqQty;
        }
      }
    }
  }

  return {
    ok: true,
    message:
      deductedNotes.length > 0
        ? `Cooked '${recipe.name}'! Updated ${deductedNotes.length} ingredient(s) in your pantry.`
        : `Marked '${recipe.name}' as cooked.`,
    deducted: deductedNotes,
  };
}

function getOrCreateDefaultKitchenUser(): Record<string, unknown> {
  const email = 'household@freshtrack.local';
  let row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    const randomPw = crypto.randomBytes(24).toString('base64url');
    const ins = db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, role, is_demo, dietary_preference, household_size, last_login)
         VALUES ('My Kitchen', ?, ?, 'user', 0, 'Any', 2, datetime('now'))`
      )
      .run(email, hashPassword(randomPw));
    const uid = Number(ins.lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO user_preferences (user_id, dietary_preference) VALUES (?, ?)').run(
      uid,
      'Any'
    );
    seedSamplePantryForUser(uid, true);
    seedGuestActivity(uid);
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as Record<string, unknown>;
  } else if (row.last_login == null) {
    const uid = Number(row.id);
    const existingFood = db.prepare('SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ?').get(uid) as {
      cnt: number;
    };
    const existingHist = db.prepare('SELECT COUNT(*) AS cnt FROM consumption_history WHERE user_id = ?').get(uid) as {
      cnt: number;
    };
    if (Number(existingFood.cnt) === 0 && Number(existingHist.cnt) === 0) {
      seedSamplePantryForUser(uid, true);
      seedGuestActivity(uid);
    }
    db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(uid);
    row = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as Record<string, unknown>;
  }
  return row;
}

interface AuthedRequest extends Request {
  userId?: number;
}

function resolveKitchenUserFromRequest(req: Request, res: Response): Record<string, unknown> {
  const cookies = parseCookies(req.headers.cookie);
  const uid = verifySessionToken(cookies.ft_session);
  if (uid) {
    const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(uid) as Record<string, unknown> | undefined;
    if (existing) {
      const email = String(existing.email || '');
      // Migrate any legacy untouched empty kitchen.<hex> session onto the persistent default kitchen
      if (email.startsWith('kitchen.') && email.endsWith('@freshtrack.local') && existing.last_login == null) {
        const cntRow = db.prepare('SELECT COUNT(*) AS cnt FROM food_items WHERE user_id = ?').get(uid) as { cnt: number };
        if (Number(cntRow.cnt) === 0) {
          const def = getOrCreateDefaultKitchenUser();
          setSessionCookie(req, res, Number(def.id));
          return def;
        }
      }
      return existing;
    }
  }
  const fallback = getOrCreateDefaultKitchenUser();
  setSessionCookie(req, res, Number(fallback.id));
  return fallback;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const userRow = resolveKitchenUserFromRequest(req, res);
  req.userId = Number(userRow.id);
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const userRow = resolveKitchenUserFromRequest(req, res);
    const uid = Number(userRow.id);
    const prefs = getOrCreatePreferences(uid);
    syncNotifications(uid);
    const unread = db
      .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(uid) as { cnt: number };
    res.json({
      authenticated: true,
      user: sanitizeUser(userRow),
      preferences: prefs,
      unread_notifications: Number(unread.cnt),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown>;
    const prefs = getOrCreatePreferences(req.userId!);
    syncNotifications(req.userId!);
    const unread = db
      .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(req.userId!) as { cnt: number };
    res.json({
      user: sanitizeUser(userRow),
      preferences: prefs,
      unread_notifications: Number(unread.cnt),
    });
  });

  // Profile & Preferences
  app.put('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const name = String(req.body?.full_name || '').trim();
    const diet = String(req.body?.dietary_preference || 'Any');
    const hh = Math.max(1, Math.min(20, Number(req.body?.household_size) || 2));
    if (name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    db.prepare('UPDATE users SET full_name = ?, dietary_preference = ?, household_size = ? WHERE id = ?').run(
      name,
      diet,
      hh,
      req.userId!
    );
    db.prepare("UPDATE user_preferences SET dietary_preference = ?, updated_at = datetime('now') WHERE user_id = ?").run(
      diet,
      req.userId!
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.userId!) as Record<string, unknown>;
    res.json({ user: sanitizeUser(updated), message: 'Profile updated.' });
  });

  app.put('/api/profile/password', requireAuth, (req: AuthedRequest, res: Response) => {
    const userRow = db.prepare('SELECT is_demo, password_hash FROM users WHERE id = ?').get(req.userId!) as {
      is_demo: number;
      password_hash: string;
    };
    if (userRow.is_demo) {
      res.status(403).json({ error: 'Password changes are disabled in Guest Mode.' });
      return;
    }
    const curr = String(req.body?.current_password || '');
    const next = String(req.body?.new_password || '');
    if (!verifyPassword(curr, userRow.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) {
      res.status(400).json({ error: 'New password must be 8+ characters with letters and numbers.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), req.userId!);
    res.json({ message: 'Password updated successfully.' });
  });

  app.get('/api/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ preferences: getOrCreatePreferences(req.userId!) });
  });

  app.put('/api/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    const diet = String(b.dietary_preference || 'Any');
    const alertDays = Math.max(1, Math.min(14, Number(b.alert_days_before) || 3));
    const lowThresh = Math.max(0.1, Number(b.low_stock_threshold) || 1);
    db.prepare(
      `UPDATE user_preferences
       SET dietary_preference = ?, allergies = ?, alert_days_before = ?, low_stock_threshold = ?,
           notify_expiring_tomorrow = ?, notify_expiring_today = ?, notify_expired = ?,
           notify_low_inventory = ?, notify_meal_plans = ?, currency_symbol = ?,
           updated_at = datetime('now')
       WHERE user_id = ?`
    ).run(
      diet,
      String(b.allergies || '').trim(),
      alertDays,
      lowThresh,
      b.notify_expiring_tomorrow ? 1 : 0,
      b.notify_expiring_today ? 1 : 0,
      b.notify_expired ? 1 : 0,
      b.notify_low_inventory ? 1 : 0,
      b.notify_meal_plans ? 1 : 0,
      String(b.currency_symbol || '₹').trim() || '₹',
      req.userId!
    );
    db.prepare('UPDATE users SET dietary_preference = ? WHERE id = ?').run(diet, req.userId!);
    syncNotifications(req.userId!);
    res.json({ preferences: getOrCreatePreferences(req.userId!), message: 'Settings saved.' });
  });

  // Dashboard
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    syncNotifications(uid);
    const active = loadUserActiveInventory(uid);
    const kpis = computeDashboardKPIs(uid);
    const prefs = getOrCreatePreferences(uid);
    const favRows = db.prepare('SELECT recipe_id FROM favourite_recipes WHERE user_id = ?').all(uid) as Array<{
      recipe_id: number;
    }>;
    const favIds = new Set(favRows.map((r) => r.recipe_id));
    const recipes = scoreRecipes({
      recipes: loadAllRecipes(),
      activeInventory: active,
      userDiet: String(prefs.dietary_preference || 'Any'),
      favoriteIds: favIds,
    }).slice(0, 4);

    res.json({
      kpis,
      active_items: active,
      recommended_recipes: recipes,
    });
  });

  // Inventory CRUD
  app.get('/api/inventory', requireAuth, (req: AuthedRequest, res: Response) => {
    const items = loadUserActiveInventory(req.userId!);
    res.json({ items });
  });

  app.post('/api/inventory', requireAuth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    const check = validateFoodItemInput({
      name: String(b.name || ''),
      category: String(b.category || ''),
      quantity: Number(b.quantity),
      unit: String(b.unit || ''),
      purchase_date: String(b.purchase_date || ''),
      expiry_date: String(b.expiry_date || ''),
      storage_location: String(b.storage_location || ''),
      date_type: String(b.date_type || 'Best-Before'),
      allow_pre_expired_override: Boolean(b.allow_pre_expired_override),
    });
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    const ins = db
      .prepare(
        `INSERT INTO food_items (
          user_id, name, category, quantity, unit, purchase_date, expiry_date,
          date_type, storage_location, image_path, notes, barcode, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
      )
      .run(
        req.userId!,
        String(b.name).trim(),
        String(b.category),
        Number(b.quantity),
        String(b.unit),
        String(b.purchase_date).slice(0, 10),
        String(b.expiry_date).slice(0, 10),
        String(b.date_type || 'Best-Before'),
        String(b.storage_location),
        String(b.image_path || ''),
        String(b.notes || '').trim(),
        String(b.barcode || '').trim()
      );
    syncNotifications(req.userId!);
    res.status(201).json({ id: Number(ins.lastInsertRowid), message: `'${String(b.name).trim()}' added to your inventory.` });
  });

  app.put('/api/inventory/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const itemId = Number(req.params.id);
    const existing = db.prepare('SELECT id FROM food_items WHERE id = ? AND user_id = ?').get(itemId, req.userId!);
    if (!existing) {
      res.status(404).json({ error: 'Food item not found.' });
      return;
    }
    const b = req.body ?? {};
    const check = validateFoodItemInput({
      name: String(b.name || ''),
      category: String(b.category || ''),
      quantity: Number(b.quantity),
      unit: String(b.unit || ''),
      purchase_date: String(b.purchase_date || ''),
      expiry_date: String(b.expiry_date || ''),
      storage_location: String(b.storage_location || ''),
      date_type: String(b.date_type || 'Best-Before'),
      allow_pre_expired_override: Boolean(b.allow_pre_expired_override),
    });
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    db.prepare(
      `UPDATE food_items
       SET name = ?, category = ?, quantity = ?, unit = ?, purchase_date = ?, expiry_date = ?,
           date_type = ?, storage_location = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`
    ).run(
      String(b.name).trim(),
      String(b.category),
      Number(b.quantity),
      String(b.unit),
      String(b.purchase_date).slice(0, 10),
      String(b.expiry_date).slice(0, 10),
      String(b.date_type || 'Best-Before'),
      String(b.storage_location),
      String(b.notes || '').trim(),
      itemId,
      req.userId!
    );
    syncNotifications(req.userId!);
    res.json({ message: `Updated '${String(b.name).trim()}'.` });
  });

  app.post('/api/inventory/:id/consume', requireAuth, (req: AuthedRequest, res: Response) => {
    const itemId = Number(req.params.id);
    const amount = Number(req.body?.amount);
    const action = req.body?.action === 'discarded' ? 'discarded' : 'consumed';
    const notes = String(req.body?.notes || '');
    const result = consumeItemQuantity(req.userId!, itemId, amount, action, notes);
    if (!result.ok) {
      res.status(400).json({ error: result.message });
      return;
    }
    syncNotifications(req.userId!);
    res.json({ message: result.message });
  });

  app.delete('/api/inventory/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const itemId = Number(req.params.id);
    const del = db.prepare('DELETE FROM food_items WHERE id = ? AND user_id = ?').run(itemId, req.userId!);
    if (Number(del.changes) === 0) {
      res.status(404).json({ error: 'Food item not found.' });
      return;
    }
    res.json({ message: 'Food item deleted.' });
  });

  app.post('/api/inventory/import-sample', requireAuth, (req: AuthedRequest, res: Response) => {
    const result = seedSamplePantryForUser(req.userId!, true);
    syncNotifications(req.userId!);
    const msg =
      result.added > 0
        ? `Loaded ${result.added} sample starter groceries into your inventory.`
        : `All ${result.total} sample groceries are active and up to date.`;
    res.json({ ...result, message: msg });
  });

  app.post('/api/inventory/clear', requireAuth, (req: AuthedRequest, res: Response) => {
    const cleared = clearUserInventory(req.userId!);
    syncNotifications(req.userId!);
    res.json({
      cleared,
      message:
        cleared > 0
          ? `Cleared ${cleared} item(s) from your active inventory.`
          : 'Your inventory is already empty.',
    });
  });

  app.post('/api/inventory/reset-sample', requireAuth, (req: AuthedRequest, res: Response) => {
    clearUserInventory(req.userId!);
    const result = seedSamplePantryForUser(req.userId!, true);
    syncNotifications(req.userId!);
    res.json({
      ...result,
      message: `Inventory reset to ${result.added} fresh sample starter groceries.`,
    });
  });

  // Recipes
  app.get('/api/recipes', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const active = loadUserActiveInventory(uid);
    const prefs = getOrCreatePreferences(uid);
    const favRows = db.prepare('SELECT recipe_id FROM favourite_recipes WHERE user_id = ?').all(uid) as Array<{
      recipe_id: number;
    }>;
    const favIds = new Set(favRows.map((r) => r.recipe_id));
    const scored = scoreRecipes({
      recipes: loadAllRecipes(),
      activeInventory: active,
      userDiet: String(prefs.dietary_preference || 'Any'),
      favoriteIds: favIds,
      searchQuery: String(req.query.q || ''),
      category: String(req.query.category || 'All'),
      dietaryFilter: String(req.query.diet || 'User Preference'),
      maxCookingTime: Number(req.query.maxTime || 120),
      onlyCookableNow: req.query.cookable === '1',
      favoritesOnly: req.query.favorites === '1',
    });
    res.json({ recipes: scored });
  });

  app.post('/api/recipes/:id/favorite', requireAuth, (req: AuthedRequest, res: Response) => {
    const recipeId = Number(req.params.id);
    const existing = db
      .prepare('SELECT id FROM favourite_recipes WHERE user_id = ? AND recipe_id = ?')
      .get(req.userId!, recipeId) as { id: number } | undefined;
    if (existing) {
      db.prepare('DELETE FROM favourite_recipes WHERE id = ?').run(existing.id);
      res.json({ is_favorite: false, message: 'Removed from favourites.' });
      return;
    }
    db.prepare('INSERT INTO favourite_recipes (user_id, recipe_id) VALUES (?, ?)').run(req.userId!, recipeId);
    res.json({ is_favorite: true, message: 'Saved to favourites.' });
  });

  app.post('/api/recipes/:id/cook', requireAuth, (req: AuthedRequest, res: Response) => {
    const result = cookRecipeForUser(req.userId!, Number(req.params.id));
    if (!result.ok) {
      res.status(404).json({ error: result.message });
      return;
    }
    syncNotifications(req.userId!);
    res.json(result);
  });

  // Shopping List
  app.get('/api/shopping', requireAuth, (req: AuthedRequest, res: Response) => {
    const items = db
      .prepare(
        'SELECT * FROM shopping_list WHERE user_id = ? ORDER BY is_purchased ASC, category ASC, created_at DESC'
      )
      .all(req.userId!);
    res.json({ items });
  });

  app.post('/api/shopping', requireAuth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    const name = String(b.item_name || '').trim();
    const qty = Number(b.quantity || 1);
    const unit = String(b.unit || 'pieces');
    const category = String(b.category || 'Other');
    const cost = Math.max(0, Number(b.estimated_cost || 0));
    if (name.length < 2) {
      res.status(400).json({ error: 'Item name must be at least 2 characters.' });
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      res.status(400).json({ error: 'Quantity must be positive.' });
      return;
    }

    const existing = db
      .prepare(
        'SELECT id, quantity, estimated_cost FROM shopping_list WHERE user_id = ? AND LOWER(item_name) = ? AND unit = ? AND is_purchased = 0'
      )
      .get(req.userId!, name.toLowerCase(), unit) as
      | { id: number; quantity: number; estimated_cost: number }
      | undefined;

    if (existing) {
      db.prepare('UPDATE shopping_list SET quantity = ?, estimated_cost = ? WHERE id = ?').run(
        existing.quantity + qty,
        existing.estimated_cost + cost,
        existing.id
      );
      res.json({ message: `Updated quantity for '${name}'.` });
      return;
    }

    const ins = db
      .prepare(
        `INSERT INTO shopping_list (user_id, item_name, category, quantity, unit, estimated_cost, is_purchased, source)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(req.userId!, name, category, qty, unit, cost, String(b.source || 'manual'));
    res.status(201).json({ id: Number(ins.lastInsertRowid), message: `Added '${name}' to your shopping list.` });
  });

  app.post('/api/shopping/missing', requireAuth, (req: AuthedRequest, res: Response) => {
    const missing = (req.body?.ingredients || []) as Array<{
      ingredient_name: string;
      required_qty: number;
      required_unit: string;
    }>;
    const active = loadUserActiveInventory(req.userId!);
    const warnings: string[] = [];
    let added = 0;

    for (const ing of missing) {
      const dup = checkShoppingDuplicate(active, ing.ingredient_name, Number(ing.required_qty), ing.required_unit);
      if (dup.hasExisting) warnings.push(dup.warning);
      const existing = db
        .prepare(
          'SELECT id, quantity FROM shopping_list WHERE user_id = ? AND LOWER(item_name) = ? AND unit = ? AND is_purchased = 0'
        )
        .get(req.userId!, ing.ingredient_name.toLowerCase(), ing.required_unit) as
        | { id: number; quantity: number }
        | undefined;
      if (existing) {
        db.prepare('UPDATE shopping_list SET quantity = ? WHERE id = ?').run(
          existing.quantity + Number(ing.required_qty || 1),
          existing.id
        );
      } else {
        db.prepare(
          `INSERT INTO shopping_list (user_id, item_name, category, quantity, unit, estimated_cost, is_purchased, source)
           VALUES (?, ?, 'Other', ?, ?, 0, 0, 'recipe')`
        ).run(req.userId!, ing.ingredient_name, Number(ing.required_qty || 1), ing.required_unit || 'pieces');
      }
      added += 1;
    }

    res.json({ added, warnings, message: `Added ${added} missing ingredient(s) to Shopping List.` });
  });

  app.put('/api/shopping/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body ?? {};
    if (typeof b.is_purchased === 'boolean') {
      db.prepare('UPDATE shopping_list SET is_purchased = ? WHERE id = ? AND user_id = ?').run(
        b.is_purchased ? 1 : 0,
        id,
        req.userId!
      );
    }
    if (b.quantity !== undefined && b.estimated_cost !== undefined) {
      db.prepare('UPDATE shopping_list SET quantity = ?, estimated_cost = ?, category = ? WHERE id = ? AND user_id = ?').run(
        Math.max(0.1, Number(b.quantity)),
        Math.max(0, Number(b.estimated_cost)),
        String(b.category || 'Other'),
        id,
        req.userId!
      );
    }
    res.json({ ok: true });
  });

  app.delete('/api/shopping/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM shopping_list WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.userId!);
    res.json({ ok: true });
  });

  app.post('/api/shopping/clear-purchased', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM shopping_list WHERE user_id = ? AND is_purchased = 1').run(req.userId!);
    res.json({ ok: true });
  });

  // Meal Planner
  app.get('/api/meal-plans', requireAuth, (req: AuthedRequest, res: Response) => {
    const start = String(req.query.start || todayIsoDate());
    const end = String(req.query.end || addDaysIso(start, 6));
    const plans = db
      .prepare(
        `SELECT mp.*, r.name AS recipe_name, r.image_path AS recipe_image, r.cooking_time, r.dietary_category
         FROM meal_plans mp LEFT JOIN recipes r ON mp.recipe_id = r.id
         WHERE mp.user_id = ? AND mp.plan_date BETWEEN ? AND ?
         ORDER BY mp.plan_date ASC`
      )
      .all(req.userId!, start, end);
    res.json({ plans });
  });

  app.post('/api/meal-plans', requireAuth, (req: AuthedRequest, res: Response) => {
    const b = req.body ?? {};
    const planDate = String(b.plan_date || '').slice(0, 10);
    const slot = String(b.meal_slot || '');
    const recipeId = b.recipe_id ? Number(b.recipe_id) : null;
    const customName = String(b.custom_meal_name || '').trim();
    const notes = String(b.notes || '').trim();

    if (!(MEAL_SLOTS as readonly string[]).includes(slot)) {
      res.status(400).json({ error: 'Invalid meal slot.' });
      return;
    }
    if (!recipeId && !customName) {
      res.status(400).json({ error: 'Select a recipe or enter a custom meal name.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM meal_plans WHERE user_id = ? AND plan_date = ? AND meal_slot = ?')
      .get(req.userId!, planDate, slot) as { id: number } | undefined;

    if (existing) {
      db.prepare(
        "UPDATE meal_plans SET recipe_id = ?, custom_meal_name = ?, notes = ?, status = 'planned' WHERE id = ? AND user_id = ?"
      ).run(recipeId, customName, notes, existing.id, req.userId!);
      res.json({ id: existing.id, message: `Updated ${slot} for ${planDate}.` });
      return;
    }

    const ins = db
      .prepare(
        `INSERT INTO meal_plans (user_id, plan_date, meal_slot, recipe_id, custom_meal_name, notes, status)
         VALUES (?, ?, ?, ?, ?, ?, 'planned')`
      )
      .run(req.userId!, planDate, slot, recipeId, customName, notes);
    syncNotifications(req.userId!);
    res.status(201).json({ id: Number(ins.lastInsertRowid), message: `Planned ${slot} for ${planDate}.` });
  });

  app.post('/api/meal-plans/generate', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const weekStart = String(req.body?.week_start || todayIsoDate()).slice(0, 10);
    const overwrite = Boolean(req.body?.overwrite);

    const active = loadUserActiveInventory(uid);
    const prefs = getOrCreatePreferences(uid);
    const favRows = db.prepare('SELECT recipe_id FROM favourite_recipes WHERE user_id = ?').all(uid) as Array<{
      recipe_id: number;
    }>;
    const scored = scoreRecipes({
      recipes: loadAllRecipes(),
      activeInventory: active,
      userDiet: String(prefs.dietary_preference || 'Any'),
      favoriteIds: new Set(favRows.map((r) => r.recipe_id)),
    });

    const slotCats: Record<string, Set<string>> = {
      Breakfast: new Set(['Indian Breakfast', 'Healthy Meals']),
      Lunch: new Set(['Indian Lunch', 'Vegetarian Meals', 'Vegan Recipes', 'Non-Vegetarian Meals']),
      Dinner: new Set(['Indian Dinner', 'Vegetarian Meals', 'Non-Vegetarian Meals', 'Healthy Meals', 'Vegan Recipes']),
      Snacks: new Set(['Snacks', 'Desserts', 'Healthy Meals']),
    };

    const weekEnd = addDaysIso(weekStart, 6);
    const existingPlans = db
      .prepare('SELECT plan_date, meal_slot, recipe_id FROM meal_plans WHERE user_id = ? AND plan_date BETWEEN ? AND ?')
      .all(uid, weekStart, weekEnd) as Array<{ plan_date: string; meal_slot: string; recipe_id: number | null }>;

    const filledSlots = new Set(existingPlans.map((p) => `${p.plan_date}|${p.meal_slot}`));
    const usedRecipeIds = new Set<number>(
      overwrite ? [] : existingPlans.filter((p) => p.recipe_id).map((p) => Number(p.recipe_id))
    );

    let created = 0;
    for (let d = 0; d < 7; d++) {
      const dayIso = addDaysIso(weekStart, d);
      for (const slot of MEAL_SLOTS) {
        if (!overwrite && filledSlots.has(`${dayIso}|${slot}`)) continue;
        const cats = slotCats[slot];
        let candidates = scored.filter((r) => !usedRecipeIds.has(r.id) && cats.has(r.category));
        if (candidates.length === 0) candidates = scored.filter((r) => !usedRecipeIds.has(r.id));
        if (candidates.length === 0) candidates = scored.filter((r) => cats.has(r.category));
        if (candidates.length === 0) candidates = scored;
        const chosen = candidates[0];
        if (!chosen) continue;

        usedRecipeIds.add(chosen.id);
        const note =
          chosen.urgent_ingredients.length > 0
            ? `Uses expiring: ${chosen.urgent_ingredients.map((u) => u.ingredient_name).slice(0, 2).join(', ')}`
            : `Smart match (${chosen.recommendation_score}/100)`;

        const existing = db
          .prepare('SELECT id FROM meal_plans WHERE user_id = ? AND plan_date = ? AND meal_slot = ?')
          .get(uid, dayIso, slot) as { id: number } | undefined;
        if (existing) {
          db.prepare("UPDATE meal_plans SET recipe_id = ?, custom_meal_name = '', notes = ?, status = 'planned' WHERE id = ?").run(
            chosen.id,
            note,
            existing.id
          );
        } else {
          db.prepare(
            "INSERT INTO meal_plans (user_id, plan_date, meal_slot, recipe_id, notes, status) VALUES (?, ?, ?, ?, ?, 'planned')"
          ).run(uid, dayIso, slot, chosen.id, note);
        }
        created += 1;
      }
    }

    syncNotifications(uid);
    res.json({ created, message: `Generated ${created} smart meal plan slot(s).` });
  });

  app.post('/api/meal-plans/:id/cook', requireAuth, (req: AuthedRequest, res: Response) => {
    const planId = Number(req.params.id);
    const plan = db.prepare('SELECT * FROM meal_plans WHERE id = ? AND user_id = ?').get(planId, req.userId!) as
      | { id: number; recipe_id: number | null; custom_meal_name: string }
      | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Meal plan not found.' });
      return;
    }
    db.prepare("UPDATE meal_plans SET status = 'cooked' WHERE id = ? AND user_id = ?").run(planId, req.userId!);
    if (plan.recipe_id) {
      const resCook = cookRecipeForUser(req.userId!, plan.recipe_id);
      syncNotifications(req.userId!);
      res.json(resCook);
      return;
    }
    res.json({ ok: true, message: `Marked '${plan.custom_meal_name}' as cooked.` });
  });

  app.delete('/api/meal-plans/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM meal_plans WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.userId!);
    res.json({ ok: true });
  });

  // Analytics
  app.get('/api/analytics', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const active = loadUserActiveInventory(uid);
    const kpis = computeDashboardKPIs(uid);

    const categoryDistMap = new Map<string, number>();
    const expiryDistMap = new Map<string, number>();
    for (const it of active) {
      categoryDistMap.set(it.category, (categoryDistMap.get(it.category) ?? 0) + 1);
      expiryDistMap.set(it.expiry_status, (expiryDistMap.get(it.expiry_status) ?? 0) + 1);
    }

    const today = todayIsoDate();
    const weekStart = addDaysIso(today, -6);
    const weekRows = db
      .prepare(
        `SELECT action_date, action, SUM(estimated_weight_kg) AS total_kg
         FROM consumption_history WHERE user_id = ? AND action_date BETWEEN ? AND ?
         GROUP BY action_date, action`
      )
      .all(uid, weekStart, today) as Array<{ action_date: string; action: string; total_kg: number }>;

    const weeklySeries = [];
    for (let i = -6; i <= 0; i++) {
      const d = addDaysIso(today, i);
      let consumed = 0;
      let discarded = 0;
      for (const r of weekRows) {
        if (r.action_date === d) {
          if (r.action === 'discarded') discarded += Number(r.total_kg);
          else consumed += Number(r.total_kg);
        }
      }
      weeklySeries.push({
        date: d,
        consumed_kg: Math.round(consumed * 100) / 100,
        discarded_kg: Math.round(discarded * 100) / 100,
      });
    }

    const catConsumption = db
      .prepare(
        `SELECT category,
                ROUND(SUM(CASE WHEN action IN ('consumed', 'cooked_recipe') THEN estimated_weight_kg ELSE 0 END), 2) AS consumed_kg,
                ROUND(SUM(CASE WHEN action = 'discarded' THEN estimated_weight_kg ELSE 0 END), 2) AS discarded_kg
         FROM consumption_history WHERE user_id = ? GROUP BY category ORDER BY consumed_kg DESC`
      )
      .all(uid);

    const monthlyTrend = db
      .prepare(
        `SELECT SUBSTR(action_date, 1, 7) AS month,
                ROUND(SUM(CASE WHEN action IN ('consumed', 'cooked_recipe') THEN estimated_weight_kg ELSE 0 END), 2) AS consumed_kg,
                ROUND(SUM(CASE WHEN action = 'discarded' THEN estimated_weight_kg ELSE 0 END), 2) AS discarded_kg
         FROM consumption_history WHERE user_id = ? GROUP BY month ORDER BY month ASC`
      )
      .all(uid);

    const auditLog = db
      .prepare('SELECT * FROM consumption_history WHERE user_id = ? ORDER BY action_date DESC, id DESC LIMIT 30')
      .all(uid);

    res.json({
      kpis,
      category_distribution: Array.from(categoryDistMap.entries()).map(([category, count]) => ({ category, count })),
      expiry_breakdown: Array.from(expiryDistMap.entries()).map(([status, count]) => ({ status, count })),
      weekly_series: weeklySeries,
      category_consumption: catConsumption,
      monthly_trend: monthlyTrend,
      audit_log: auditLog,
    });
  });

  // Notifications
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    syncNotifications(req.userId!);
    const list = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY is_read ASC, created_at DESC, id DESC')
      .all(req.userId!);
    res.json({ notifications: list });
  });

  app.post('/api/notifications/sync', requireAuth, (req: AuthedRequest, res: Response) => {
    const created = syncNotifications(req.userId!);
    res.json({ created });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const upd = db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(req.userId!);
    res.json({ marked: Number(upd.changes) });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      Number(req.params.id),
      req.userId!
    );
    res.json({ ok: true });
  });

  // Offline AI Cooking Assistant
  app.post('/api/assistant', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.userId!;
    const active = loadUserActiveInventory(uid);
    const prefs = getOrCreatePreferences(uid);
    const favRows = db.prepare('SELECT recipe_id FROM favourite_recipes WHERE user_id = ?').all(uid) as Array<{
      recipe_id: number;
    }>;
    const scored = scoreRecipes({
      recipes: loadAllRecipes(),
      activeInventory: active,
      userDiet: String(prefs.dietary_preference || 'Any'),
      favoriteIds: new Set(favRows.map((r) => r.recipe_id)),
    });
    const reply = answerCookingAssistantQuery(String(req.body?.question || ''), active, scored);
    res.json(reply);
  });

  // Vite dev middleware or static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`FreshTrack AI server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FreshTrack AI server:', err);
  process.exit(1);
});
