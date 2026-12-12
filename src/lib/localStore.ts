/**
 * FreshTrack AI - Standalone Browser Storage & Fallback Engine
 * Provides complete parity with the Express/SQLite API when hosted as a static
 * production bundle (Vercel, Netlify, GitHub Pages, or offline browsers) and uses
 * safe localStorage with an automatic in-memory fallback for restricted contexts.
 */

import rawRecipesData from '../../FreshTrack_AI/data/recipes.json';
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
  type DashboardKPIs,
  type FoodItem,
  type FoodItemRaw,
  type MealPlanItem,
  type NotificationItem,
  type RecipeRecord,
  type ShoppingItem,
  type UserPreferences,
  type UserProfile,
} from './freshtrack';
import { resolveFoodImageUrl, resolveRecipeImageUrl } from './foodImages';

const STORAGE_KEY = 'freshtrack_standalone_state_v1';
const memoryStorage = new Map<string, string>();

function safeStorageGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(key);
      if (val !== null) {
        memoryStorage.set(key, val);
        return val;
      }
    }
  } catch {
    // Restricted storage (e.g. incognito / sandboxed iframe): use in-memory fallback
  }
  return memoryStorage.get(key) ?? null;
}

function safeStorageSet(key: string, value: string): void {
  memoryStorage.set(key, value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // QuotaExceededError or SecurityError: state stays safely persisted in memoryStorage
  }
}

function safeStorageRemove(key: string): void {
  memoryStorage.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage errors
  }
}

export class LocalApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

interface ConsumptionHistoryRow {
  id: number;
  user_id: number;
  food_item_id: number | null;
  food_name: string;
  category: string;
  quantity: number;
  unit: string;
  estimated_weight_kg: number;
  action: 'consumed' | 'cooked_recipe' | 'discarded';
  recipe_id: number | null;
  action_date: string;
  notes: string;
}

interface StoredMealPlanRow {
  id: number;
  user_id: number;
  plan_date: string;
  meal_slot: string;
  recipe_id: number | null;
  custom_meal_name: string;
  notes: string;
  status: 'planned' | 'cooked';
}

interface StandaloneState {
  version: number;
  initialized: boolean;
  nextId: number;
  user: UserProfile;
  preferences: UserPreferences;
  foodItems: FoodItemRaw[];
  consumptionHistory: ConsumptionHistoryRow[];
  shoppingList: ShoppingItem[];
  mealPlans: StoredMealPlanRow[];
  favoriteRecipeIds: number[];
  notifications: NotificationItem[];
}

interface RawRecipeJsonItem {
  name: string;
  category: string;
  dietary_category: string;
  cooking_time: number;
  difficulty: string;
  servings: number;
  image_path: string;
  description: string;
  calories_est: number;
  instructions: string;
  ingredients: Array<{
    name: string;
    quantity: number;
    unit: string;
    is_optional?: boolean;
  }>;
}

let cachedRecipes: RecipeRecord[] | null = null;

export function getBundledRecipes(): RecipeRecord[] {
  if (cachedRecipes) return cachedRecipes;
  const rows = rawRecipesData as RawRecipeJsonItem[];
  cachedRecipes = rows.map((r, idx) => {
    const ingredients = (r.ingredients || []).map((ing) => ({
      name: String(ing.name || ''),
      quantity: Number(ing.quantity || 1),
      unit: String(ing.unit || 'pieces'),
      is_optional: Boolean(ing.is_optional),
    }));
    return {
      id: idx + 1,
      name: r.name,
      category: r.category,
      dietary_category: r.dietary_category,
      cooking_time: Number(r.cooking_time || 20),
      difficulty: r.difficulty || 'Easy',
      servings: Number(r.servings || 2),
      image_path: resolveRecipeImageUrl({
        name: r.name,
        category: r.category,
        image_path: r.image_path || '',
        ingredients,
      }),
      description: r.description || '',
      instructions: r.instructions || '',
      calories_est: Number(r.calories_est || 250),
      ingredients,
    };
  });
  return cachedRecipes;
}

function createInitialState(): StandaloneState {
  const today = todayIsoDate();
  let nextId = 1;
  const allocId = () => nextId++;

  const user: UserProfile = {
    id: 1,
    full_name: 'My Kitchen',
    email: 'household@freshtrack.local',
    role: 'user',
    is_demo: 0,
    dietary_preference: 'Any',
    household_size: 2,
    created_at: `${today}T08:00:00.000Z`,
  };

  const preferences: UserPreferences = {
    user_id: 1,
    dietary_preference: 'Any',
    allergies: '',
    alert_days_before: 3,
    low_stock_threshold: 1,
    notify_expiring_tomorrow: 1,
    notify_expiring_today: 1,
    notify_expired: 1,
    notify_low_inventory: 1,
    notify_meal_plans: 1,
    email_reminders_enabled: 0,
    reminder_email: '',
    currency_symbol: '₹',
  };

  const foodItems: FoodItemRaw[] = SAMPLE_STARTER_SPECS.map((spec) => {
    const purchaseDate = addDaysIso(today, spec.purchaseOffsetDays);
    const expiryDate = addDaysIso(today, spec.expiryOffsetDays);
    return {
      id: allocId(),
      user_id: 1,
      name: spec.name,
      category: spec.category,
      quantity: spec.quantity,
      unit: spec.unit,
      purchase_date: purchaseDate,
      expiry_date: expiryDate,
      date_type: spec.dateType,
      storage_location: spec.storageLocation,
      image_path: resolveFoodImageUrl({ name: spec.name, category: spec.category, image_path: '' }),
      notes: spec.notes,
      barcode: '',
      status: 'active',
      is_demo_data: 1,
      date_added: today,
    };
  });

  const histSeed: Array<[string, string, number, string, number, 'consumed' | 'cooked_recipe' | 'discarded', number, string]> = [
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

  const consumptionHistory: ConsumptionHistoryRow[] = histSeed.map(
    ([food_name, category, quantity, unit, estimated_weight_kg, action, offset, notes]) => ({
      id: allocId(),
      user_id: 1,
      food_item_id: null,
      food_name,
      category,
      quantity,
      unit,
      estimated_weight_kg,
      action,
      recipe_id: null,
      action_date: addDaysIso(today, offset),
      notes,
    })
  );

  const shoppingList: ShoppingItem[] = [
    {
      id: allocId(),
      user_id: 1,
      item_name: 'Lentils',
      category: 'Grains',
      quantity: 500,
      unit: 'grams',
      estimated_cost: 85,
      is_purchased: 0,
      source: 'manual',
      created_at: `${today}T08:00:00.000Z`,
    },
    {
      id: allocId(),
      user_id: 1,
      item_name: 'Lemon',
      category: 'Fruits',
      quantity: 4,
      unit: 'pieces',
      estimated_cost: 25,
      is_purchased: 0,
      source: 'recipe',
      created_at: `${today}T08:00:00.000Z`,
    },
  ];

  const recipes = getBundledRecipes();
  const palak = recipes.find((r) => r.name === 'Homestyle Palak Paneer');
  const mealPlans: StoredMealPlanRow[] = palak
    ? [
        {
          id: allocId(),
          user_id: 1,
          plan_date: today,
          meal_slot: 'Dinner',
          recipe_id: palak.id,
          custom_meal_name: '',
          notes: 'Prioritize spinach & paneer before expiry',
          status: 'planned',
        },
      ]
    : [];

  const state: StandaloneState = {
    version: 1,
    initialized: true,
    nextId,
    user,
    preferences,
    foodItems,
    consumptionHistory,
    shoppingList,
    mealPlans,
    favoriteRecipeIds: [],
    notifications: [],
  };

  syncNotificationsInState(state);
  return state;
}

function loadState(): StandaloneState {
  const raw = safeStorageGet(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<StandaloneState>;
      if (parsed && parsed.initialized && Array.isArray(parsed.foodItems)) {
        return {
          version: parsed.version || 1,
          initialized: true,
          nextId: Math.max(Number(parsed.nextId) || 100, 100),
          user: parsed.user || createInitialState().user,
          preferences: parsed.preferences || createInitialState().preferences,
          foodItems: parsed.foodItems,
          consumptionHistory: Array.isArray(parsed.consumptionHistory) ? parsed.consumptionHistory : [],
          shoppingList: Array.isArray(parsed.shoppingList) ? parsed.shoppingList : [],
          mealPlans: Array.isArray(parsed.mealPlans) ? parsed.mealPlans : [],
          favoriteRecipeIds: Array.isArray(parsed.favoriteRecipeIds) ? parsed.favoriteRecipeIds : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
        };
      }
    } catch {
      // Corrupt stored payload: re-initialize cleanly
    }
  }
  const initial = createInitialState();
  saveState(initial);
  return initial;
}

function saveState(state: StandaloneState): void {
  safeStorageSet(STORAGE_KEY, JSON.stringify(state));
}

function getActiveInventory(state: StandaloneState): FoodItem[] {
  const today = todayIsoDate();
  return state.foodItems
    .filter((it) => it.status === 'active')
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.id - b.id)
    .map((it) => {
      const enriched = enrichFoodItem(it, today);
      return {
        ...enriched,
        image_path: resolveFoodImageUrl({
          name: it.name,
          category: it.category,
          image_path: it.image_path,
        }),
      };
    });
}

function syncNotificationsInState(state: StandaloneState): number {
  const prefs = state.preferences;
  const items = getActiveInventory(state);
  const today = todayIsoDate();
  const tomorrow = addDaysIso(today, 1);
  const lowThresh = Number(prefs.low_stock_threshold ?? 1);
  const existingKeys = new Set(state.notifications.map((n) => n.dedupe_key));
  const recipesById = new Map(getBundledRecipes().map((r) => [r.id, r]));

  const candidates: Array<Omit<NotificationItem, 'id' | 'user_id' | 'is_read' | 'created_at'>> = [];

  for (const it of items) {
    if (it.days_remaining < 0 && Number(prefs.notify_expired)) {
      candidates.push({
        food_item_id: it.id,
        notification_type: 'expired',
        dedupe_key: `expired:${it.id}:${it.expiry_date}`,
        title: `Expired: ${it.name}`,
        message: `${it.name} (${it.quantity} ${it.unit}) passed its ${it.date_type} date on ${it.expiry_date}. ${it.safety_note}`,
        severity: 'danger',
      });
    } else if (it.days_remaining === 0 && Number(prefs.notify_expiring_today)) {
      candidates.push({
        food_item_id: it.id,
        notification_type: 'expires_today',
        dedupe_key: `expires_today:${it.id}:${it.expiry_date}`,
        title: `Expires Today: ${it.name}`,
        message: `${it.name} (${it.quantity} ${it.unit}) reaches its ${it.date_type} date today. Prioritize cooking it next.`,
        severity: 'warning',
      });
    } else if (it.days_remaining === 1 && Number(prefs.notify_expiring_tomorrow)) {
      candidates.push({
        food_item_id: it.id,
        notification_type: 'expires_tomorrow',
        dedupe_key: `expires_tomorrow:${it.id}:${it.expiry_date}`,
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
          notification_type: 'low_inventory',
          dedupe_key: `low_stock:${it.id}:${it.quantity}`,
          title: `Low Stock: ${it.name}`,
          message: `Only ${it.quantity} ${it.unit} of ${it.name} left in ${it.storage_location}.`,
          severity: 'info',
        });
      }
    }
  }

  if (Number(prefs.notify_meal_plans)) {
    for (const mp of state.mealPlans) {
      if (mp.status !== 'planned') continue;
      if (mp.plan_date < today || mp.plan_date > tomorrow) continue;
      const title =
        (mp.recipe_id ? recipesById.get(mp.recipe_id)?.name : '') || mp.custom_meal_name || 'Planned meal';
      const when = mp.plan_date === today ? 'today' : 'tomorrow';
      candidates.push({
        food_item_id: null,
        notification_type: 'meal_plan',
        dedupe_key: `meal_plan:${mp.id}:${mp.plan_date}`,
        title: `Upcoming Meal (${mp.meal_slot} ${when})`,
        message: `Planned for ${mp.plan_date} (${mp.meal_slot}): ${title}.`,
        severity: 'info',
      });
    }
  }

  let created = 0;
  const nowIso = new Date().toISOString();
  for (const c of candidates) {
    if (existingKeys.has(c.dedupe_key)) continue;
    existingKeys.add(c.dedupe_key);
    state.notifications.push({
      id: state.nextId++,
      user_id: 1,
      food_item_id: c.food_item_id,
      notification_type: c.notification_type,
      dedupe_key: c.dedupe_key,
      title: c.title,
      message: c.message,
      severity: c.severity,
      is_read: 0,
      created_at: nowIso,
    });
    created += 1;
  }
  return created;
}

function computeKPIs(state: StandaloneState): DashboardKPIs {
  const active = getActiveInventory(state);
  const totalPurchased = state.foodItems.length;
  const discardedCount = state.foodItems.filter((f) => f.status === 'discarded').length;
  const consumedEvents = state.consumptionHistory.filter(
    (r) => r.action === 'consumed' || r.action === 'cooked_recipe'
  );
  const discardedEvents = state.consumptionHistory.filter((r) => r.action === 'discarded');

  const consumedKg = Math.round(consumedEvents.reduce((s, r) => s + Number(r.estimated_weight_kg), 0) * 100) / 100;
  const discardedKg = Math.round(discardedEvents.reduce((s, r) => s + Number(r.estimated_weight_kg), 0) * 100) / 100;
  const sust = calculateSustainabilityEstimates(consumedKg, discardedKg);
  const summary = summarizeActiveInventory(active);

  return {
    total_food_items: summary.total_food_items,
    total_purchased_all_time: totalPurchased,
    expiring_today: summary.expiring_today,
    expiring_tomorrow: summary.expiring_tomorrow,
    expiring_within_3_days: summary.expiring_within_3_days,
    expired_items: summary.expired_items,
    items_consumed_count: consumedEvents.length,
    items_discarded_count: Math.max(discardedEvents.length, discardedCount),
    consumed_kg_estimate: consumedKg,
    discarded_kg_estimate: discardedKg,
    waste_avoided_kg_estimate: sust.estimated_waste_avoided_kg,
    co2_avoided_kg_estimate: sust.estimated_co2_avoided_kg,
    water_saved_litres_estimate: sust.estimated_water_saved_litres,
    savings_currency_estimate: sust.estimated_money_saved,
    consumption_efficiency_pct: sust.consumption_rate_pct,
  };
}

function consumeItemInState(
  state: StandaloneState,
  itemId: number,
  amountUsed: number,
  action: 'consumed' | 'discarded' | 'cooked_recipe',
  notes = '',
  recipeId: number | null = null
): { ok: boolean; message: string } {
  if (!Number.isFinite(amountUsed) || amountUsed <= 0) {
    return { ok: false, message: 'Quantity used must be greater than zero.' };
  }
  const item = state.foodItems.find((f) => f.id === itemId && f.status === 'active');
  if (!item) {
    return { ok: false, message: 'Active food item not found.' };
  }

  const deducted = Math.min(Number(item.quantity), amountUsed);
  const remaining = Math.round((Number(item.quantity) - deducted) * 10000) / 10000;

  if (remaining <= 1e-6) {
    item.quantity = 0;
    item.status = action === 'discarded' ? 'discarded' : 'consumed';
  } else {
    item.quantity = remaining;
  }

  const weightKg = estimateWeightKg(deducted, item.unit);
  state.consumptionHistory.push({
    id: state.nextId++,
    user_id: 1,
    food_item_id: itemId,
    food_name: item.name,
    category: item.category,
    quantity: deducted,
    unit: item.unit,
    estimated_weight_kg: weightKg,
    action,
    recipe_id: recipeId,
    action_date: todayIsoDate(),
    notes: notes || (action === 'discarded' ? 'Discarded item' : 'Consumed from inventory'),
  });

  return {
    ok: true,
    message: `Recorded ${deducted} ${item.unit} of '${item.name}' as ${action === 'discarded' ? 'discarded' : 'consumed'}.`,
  };
}

function cookRecipeInState(state: StandaloneState, recipeId: number) {
  const recipe = getBundledRecipes().find((r) => r.id === recipeId);
  if (!recipe) {
    return { ok: false, message: 'Recipe not found.', deducted: [] as string[] };
  }

  const active = getActiveInventory(state);
  const usable = new Map<string, FoodItem[]>();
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
  for (const ing of recipe.ingredients) {
    const norm = normalizeIngredientName(ing.name);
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
        const res = consumeItemInState(
          state,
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

function seedSamplePantryInState(
  state: StandaloneState,
  markDemo: boolean
): { added: number; refreshed: number; total: number } {
  const today = todayIsoDate();
  const activeByName = new Map(
    state.foodItems
      .filter((f) => f.status === 'active')
      .map((f) => [f.name.trim().toLowerCase(), f])
  );

  let added = 0;
  let refreshed = 0;

  for (const spec of SAMPLE_STARTER_SPECS) {
    const purchaseDate = addDaysIso(today, spec.purchaseOffsetDays);
    const expiryDate = addDaysIso(today, spec.expiryOffsetDays);
    const imgUrl = resolveFoodImageUrl({ name: spec.name, category: spec.category, image_path: '' });
    const existing = activeByName.get(spec.name.toLowerCase());
    if (existing) {
      if (existing.is_demo_data) {
        existing.purchase_date = purchaseDate;
        existing.expiry_date = expiryDate;
        existing.date_type = spec.dateType;
        existing.storage_location = spec.storageLocation;
        existing.image_path = imgUrl;
        refreshed += 1;
      }
      continue;
    }

    state.foodItems.push({
      id: state.nextId++,
      user_id: 1,
      name: spec.name,
      category: spec.category,
      quantity: spec.quantity,
      unit: spec.unit,
      purchase_date: purchaseDate,
      expiry_date: expiryDate,
      date_type: spec.dateType,
      storage_location: spec.storageLocation,
      image_path: imgUrl,
      notes: spec.notes,
      barcode: '',
      status: 'active',
      is_demo_data: markDemo ? 1 : 0,
      date_added: today,
    });
    added += 1;
  }

  return { added, refreshed, total: SAMPLE_STARTER_SPECS.length };
}

function clearActiveInventoryInState(state: StandaloneState): number {
  const activeCount = state.foodItems.filter((f) => f.status === 'active').length;
  state.foodItems = state.foodItems.filter((f) => f.status !== 'active');
  state.notifications = state.notifications.filter((n) => n.food_item_id === null);
  return activeCount;
}

function parseJsonBody(options: RequestInit): Record<string, unknown> {
  if (!options.body) return {};
  if (typeof options.body === 'string') {
    try {
      return JSON.parse(options.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return {};
}

export function resetStandaloneStorageForTests(): void {
  safeStorageRemove(STORAGE_KEY);
}

export async function handleLocalApiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = String(options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const query = parsedUrl.searchParams;
  const body = parseJsonBody(options);

  const state = loadState();
  const recipes = getBundledRecipes();

  // Session & Profile
  if (method === 'GET' && pathname === '/api/auth/session') {
    syncNotificationsInState(state);
    saveState(state);
    const unread = state.notifications.filter((n) => n.is_read === 0).length;
    return {
      authenticated: true,
      user: state.user,
      preferences: state.preferences,
      unread_notifications: unread,
    } as T;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    syncNotificationsInState(state);
    saveState(state);
    const unread = state.notifications.filter((n) => n.is_read === 0).length;
    return {
      user: state.user,
      preferences: state.preferences,
      unread_notifications: unread,
    } as T;
  }

  if (method === 'PUT' && pathname === '/api/profile') {
    const name = String(body.full_name || '').trim();
    const diet = String(body.dietary_preference || 'Any');
    const hh = Math.max(1, Math.min(20, Number(body.household_size) || 2));
    if (name.length < 2) {
      throw new LocalApiError('Full name must be at least 2 characters.', 400);
    }
    state.user.full_name = name;
    state.user.dietary_preference = diet;
    state.user.household_size = hh;
    state.preferences.dietary_preference = diet;
    saveState(state);
    return { user: state.user, message: 'Profile updated.' } as T;
  }

  if (method === 'GET' && pathname === '/api/preferences') {
    return { preferences: state.preferences } as T;
  }

  if (method === 'PUT' && pathname === '/api/preferences') {
    const diet = String(body.dietary_preference || 'Any');
    state.preferences = {
      ...state.preferences,
      dietary_preference: diet,
      allergies: String(body.allergies || '').trim(),
      alert_days_before: Math.max(1, Math.min(14, Number(body.alert_days_before) || 3)),
      low_stock_threshold: Math.max(0.1, Number(body.low_stock_threshold) || 1),
      notify_expiring_tomorrow: body.notify_expiring_tomorrow ? 1 : 0,
      notify_expiring_today: body.notify_expiring_today ? 1 : 0,
      notify_expired: body.notify_expired ? 1 : 0,
      notify_low_inventory: body.notify_low_inventory ? 1 : 0,
      notify_meal_plans: body.notify_meal_plans ? 1 : 0,
      currency_symbol: String(body.currency_symbol || '₹').trim() || '₹',
    };
    state.user.dietary_preference = diet;
    syncNotificationsInState(state);
    saveState(state);
    return { preferences: state.preferences, message: 'Settings saved.' } as T;
  }

  // Dashboard
  if (method === 'GET' && pathname === '/api/dashboard') {
    syncNotificationsInState(state);
    saveState(state);
    const active = getActiveInventory(state);
    const kpis = computeKPIs(state);
    const recommended = scoreRecipes({
      recipes,
      activeInventory: active,
      userDiet: String(state.preferences.dietary_preference || 'Any'),
      favoriteIds: new Set(state.favoriteRecipeIds),
    }).slice(0, 4);
    return {
      kpis,
      active_items: active,
      recommended_recipes: recommended,
    } as T;
  }

  // Inventory
  if (method === 'GET' && pathname === '/api/inventory') {
    return { items: getActiveInventory(state) } as T;
  }

  if (method === 'POST' && pathname === '/api/inventory') {
    const check = validateFoodItemInput({
      name: String(body.name || ''),
      category: String(body.category || ''),
      quantity: Number(body.quantity),
      unit: String(body.unit || ''),
      purchase_date: String(body.purchase_date || ''),
      expiry_date: String(body.expiry_date || ''),
      storage_location: String(body.storage_location || ''),
      date_type: String(body.date_type || 'Best-Before'),
      allow_pre_expired_override: Boolean(body.allow_pre_expired_override),
    });
    if (!check.ok) {
      throw new LocalApiError(check.error, 400);
    }

    const id = state.nextId++;
    const name = String(body.name).trim();
    const category = String(body.category);
    state.foodItems.push({
      id,
      user_id: 1,
      name,
      category,
      quantity: Number(body.quantity),
      unit: String(body.unit),
      purchase_date: String(body.purchase_date).slice(0, 10),
      expiry_date: String(body.expiry_date).slice(0, 10),
      date_type: String(body.date_type || 'Best-Before') === 'Use-By' ? 'Use-By' : 'Best-Before',
      storage_location: String(body.storage_location),
      image_path: resolveFoodImageUrl({ name, category, image_path: String(body.image_path || '') }),
      notes: String(body.notes || '').trim(),
      barcode: String(body.barcode || '').trim(),
      status: 'active',
      is_demo_data: 0,
      date_added: todayIsoDate(),
    });
    syncNotificationsInState(state);
    saveState(state);
    return { id, message: `'${name}' added to your inventory.` } as T;
  }

  if (method === 'POST' && pathname === '/api/inventory/import-sample') {
    const result = seedSamplePantryInState(state, true);
    syncNotificationsInState(state);
    saveState(state);
    const msg =
      result.added > 0
        ? `Loaded ${result.added} sample starter groceries into your inventory.`
        : `All ${result.total} sample groceries are active and up to date.`;
    return { ...result, message: msg } as T;
  }

  if (method === 'POST' && pathname === '/api/inventory/clear') {
    const cleared = clearActiveInventoryInState(state);
    syncNotificationsInState(state);
    saveState(state);
    return {
      cleared,
      message:
        cleared > 0
          ? `Cleared ${cleared} item(s) from your active inventory.`
          : 'Your inventory is already empty.',
    } as T;
  }

  if (method === 'POST' && pathname === '/api/inventory/reset-sample') {
    clearActiveInventoryInState(state);
    const result = seedSamplePantryInState(state, true);
    syncNotificationsInState(state);
    saveState(state);
    return {
      ...result,
      message: `Inventory reset to ${result.added} fresh sample starter groceries.`,
    } as T;
  }

  const consumeMatch = pathname.match(/^\/api\/inventory\/(\d+)\/consume$/);
  if (method === 'POST' && consumeMatch) {
    const itemId = Number(consumeMatch[1]);
    const amount = Number(body.amount);
    const action = body.action === 'discarded' ? 'discarded' : 'consumed';
    const notes = String(body.notes || '');
    const result = consumeItemInState(state, itemId, amount, action, notes);
    if (!result.ok) {
      throw new LocalApiError(result.message, 400);
    }
    syncNotificationsInState(state);
    saveState(state);
    return { message: result.message } as T;
  }

  const invItemMatch = pathname.match(/^\/api\/inventory\/(\d+)$/);
  if (invItemMatch) {
    const itemId = Number(invItemMatch[1]);
    const existing = state.foodItems.find((f) => f.id === itemId);
    if (!existing) {
      throw new LocalApiError('Food item not found.', 404);
    }
    if (method === 'PUT') {
      const check = validateFoodItemInput({
        name: String(body.name || ''),
        category: String(body.category || ''),
        quantity: Number(body.quantity),
        unit: String(body.unit || ''),
        purchase_date: String(body.purchase_date || ''),
        expiry_date: String(body.expiry_date || ''),
        storage_location: String(body.storage_location || ''),
        date_type: String(body.date_type || 'Best-Before'),
        allow_pre_expired_override: Boolean(body.allow_pre_expired_override),
      });
      if (!check.ok) {
        throw new LocalApiError(check.error, 400);
      }
      existing.name = String(body.name).trim();
      existing.category = String(body.category);
      existing.quantity = Number(body.quantity);
      existing.unit = String(body.unit);
      existing.purchase_date = String(body.purchase_date).slice(0, 10);
      existing.expiry_date = String(body.expiry_date).slice(0, 10);
      existing.date_type = String(body.date_type || 'Best-Before') === 'Use-By' ? 'Use-By' : 'Best-Before';
      existing.storage_location = String(body.storage_location);
      existing.notes = String(body.notes || '').trim();
      existing.image_path = resolveFoodImageUrl({
        name: existing.name,
        category: existing.category,
        image_path: existing.image_path,
      });
      syncNotificationsInState(state);
      saveState(state);
      return { message: `Updated '${existing.name}'.` } as T;
    }
    if (method === 'DELETE') {
      state.foodItems = state.foodItems.filter((f) => f.id !== itemId);
      saveState(state);
      return { message: 'Food item deleted.' } as T;
    }
  }

  // Recipes
  if (method === 'GET' && pathname === '/api/recipes') {
    const active = getActiveInventory(state);
    const scored = scoreRecipes({
      recipes,
      activeInventory: active,
      userDiet: String(state.preferences.dietary_preference || 'Any'),
      favoriteIds: new Set(state.favoriteRecipeIds),
      searchQuery: String(query.get('q') || ''),
      category: String(query.get('category') || 'All'),
      dietaryFilter: String(query.get('diet') || 'User Preference'),
      maxCookingTime: Number(query.get('maxTime') || 120),
      onlyCookableNow: query.get('cookable') === '1',
      favoritesOnly: query.get('favorites') === '1',
    });
    return { recipes: scored } as T;
  }

  const favMatch = pathname.match(/^\/api\/recipes\/(\d+)\/favorite$/);
  if (method === 'POST' && favMatch) {
    const recipeId = Number(favMatch[1]);
    const idx = state.favoriteRecipeIds.indexOf(recipeId);
    if (idx >= 0) {
      state.favoriteRecipeIds.splice(idx, 1);
      saveState(state);
      return { is_favorite: false, message: 'Removed from favourites.' } as T;
    }
    state.favoriteRecipeIds.push(recipeId);
    saveState(state);
    return { is_favorite: true, message: 'Saved to favourites.' } as T;
  }

  const cookMatch = pathname.match(/^\/api\/recipes\/(\d+)\/cook$/);
  if (method === 'POST' && cookMatch) {
    const result = cookRecipeInState(state, Number(cookMatch[1]));
    if (!result.ok) {
      throw new LocalApiError(result.message, 404);
    }
    syncNotificationsInState(state);
    saveState(state);
    return result as T;
  }

  // Shopping List
  if (method === 'GET' && pathname === '/api/shopping') {
    const items = [...state.shoppingList].sort(
      (a, b) =>
        a.is_purchased - b.is_purchased ||
        a.category.localeCompare(b.category) ||
        b.created_at.localeCompare(a.created_at)
    );
    return { items } as T;
  }

  if (method === 'POST' && pathname === '/api/shopping') {
    const name = String(body.item_name || '').trim();
    const qty = Number(body.quantity || 1);
    const unit = String(body.unit || 'pieces');
    const category = String(body.category || 'Other');
    const cost = Math.max(0, Number(body.estimated_cost || 0));
    if (name.length < 2) {
      throw new LocalApiError('Item name must be at least 2 characters.', 400);
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new LocalApiError('Quantity must be positive.', 400);
    }
    const existing = state.shoppingList.find(
      (s) => s.item_name.toLowerCase() === name.toLowerCase() && s.unit === unit && s.is_purchased === 0
    );
    if (existing) {
      existing.quantity += qty;
      existing.estimated_cost += cost;
      saveState(state);
      return { message: `Updated quantity for '${name}'.` } as T;
    }
    const id = state.nextId++;
    state.shoppingList.push({
      id,
      user_id: 1,
      item_name: name,
      category,
      quantity: qty,
      unit,
      estimated_cost: cost,
      is_purchased: 0,
      source: String(body.source || 'manual'),
      created_at: new Date().toISOString(),
    });
    saveState(state);
    return { id, message: `Added '${name}' to your shopping list.` } as T;
  }

  if (method === 'POST' && pathname === '/api/shopping/missing') {
    const missing = (body.ingredients || []) as Array<{
      ingredient_name: string;
      required_qty: number;
      required_unit: string;
    }>;
    const active = getActiveInventory(state);
    const warnings: string[] = [];
    let added = 0;

    for (const ing of missing) {
      const dup = checkShoppingDuplicate(active, ing.ingredient_name, Number(ing.required_qty), ing.required_unit);
      if (dup.hasExisting) warnings.push(dup.warning);
      const existing = state.shoppingList.find(
        (s) =>
          s.item_name.toLowerCase() === ing.ingredient_name.toLowerCase() &&
          s.unit === ing.required_unit &&
          s.is_purchased === 0
      );
      if (existing) {
        existing.quantity += Number(ing.required_qty || 1);
      } else {
        state.shoppingList.push({
          id: state.nextId++,
          user_id: 1,
          item_name: ing.ingredient_name,
          category: 'Other',
          quantity: Number(ing.required_qty || 1),
          unit: ing.required_unit || 'pieces',
          estimated_cost: 0,
          is_purchased: 0,
          source: 'recipe',
          created_at: new Date().toISOString(),
        });
      }
      added += 1;
    }
    saveState(state);
    return { added, warnings, message: `Added ${added} missing ingredient(s) to Shopping List.` } as T;
  }

  if (method === 'POST' && pathname === '/api/shopping/clear-purchased') {
    state.shoppingList = state.shoppingList.filter((s) => s.is_purchased === 0);
    saveState(state);
    return { ok: true } as T;
  }

  const shopMatch = pathname.match(/^\/api\/shopping\/(\d+)$/);
  if (shopMatch) {
    const id = Number(shopMatch[1]);
    if (method === 'PUT') {
      const target = state.shoppingList.find((s) => s.id === id);
      if (target) {
        if (typeof body.is_purchased === 'boolean') {
          target.is_purchased = body.is_purchased ? 1 : 0;
        }
        if (body.quantity !== undefined && body.estimated_cost !== undefined) {
          target.quantity = Math.max(0.1, Number(body.quantity));
          target.estimated_cost = Math.max(0, Number(body.estimated_cost));
          target.category = String(body.category || 'Other');
        }
        saveState(state);
      }
      return { ok: true } as T;
    }
    if (method === 'DELETE') {
      state.shoppingList = state.shoppingList.filter((s) => s.id !== id);
      saveState(state);
      return { ok: true } as T;
    }
  }

  // Meal Planner
  if (method === 'GET' && pathname === '/api/meal-plans') {
    const start = String(query.get('start') || todayIsoDate());
    const end = String(query.get('end') || addDaysIso(start, 6));
    const recipesById = new Map(recipes.map((r) => [r.id, r]));
    const plans: MealPlanItem[] = state.mealPlans
      .filter((mp) => mp.plan_date >= start && mp.plan_date <= end)
      .sort((a, b) => a.plan_date.localeCompare(b.plan_date))
      .map((mp) => {
        const rec = mp.recipe_id ? recipesById.get(mp.recipe_id) : undefined;
        return {
          ...mp,
          recipe_name: rec ? rec.name : null,
          recipe_image: rec ? rec.image_path : null,
          cooking_time: rec ? rec.cooking_time : null,
          dietary_category: rec ? rec.dietary_category : null,
        };
      });
    return { plans } as T;
  }

  if (method === 'POST' && pathname === '/api/meal-plans') {
    const planDate = String(body.plan_date || '').slice(0, 10);
    const slot = String(body.meal_slot || '');
    const recipeId = body.recipe_id ? Number(body.recipe_id) : null;
    const customName = String(body.custom_meal_name || '').trim();
    const notes = String(body.notes || '').trim();

    if (!(MEAL_SLOTS as readonly string[]).includes(slot)) {
      throw new LocalApiError('Invalid meal slot.', 400);
    }
    if (!recipeId && !customName) {
      throw new LocalApiError('Select a recipe or enter a custom meal name.', 400);
    }

    const existing = state.mealPlans.find((mp) => mp.plan_date === planDate && mp.meal_slot === slot);
    if (existing) {
      existing.recipe_id = recipeId;
      existing.custom_meal_name = customName;
      existing.notes = notes;
      existing.status = 'planned';
      syncNotificationsInState(state);
      saveState(state);
      return { id: existing.id, message: `Updated ${slot} for ${planDate}.` } as T;
    }

    const id = state.nextId++;
    state.mealPlans.push({
      id,
      user_id: 1,
      plan_date: planDate,
      meal_slot: slot,
      recipe_id: recipeId,
      custom_meal_name: customName,
      notes,
      status: 'planned',
    });
    syncNotificationsInState(state);
    saveState(state);
    return { id, message: `Planned ${slot} for ${planDate}.` } as T;
  }

  if (method === 'POST' && pathname === '/api/meal-plans/generate') {
    const weekStart = String(body.week_start || todayIsoDate()).slice(0, 10);
    const overwrite = Boolean(body.overwrite);
    const active = getActiveInventory(state);
    const scored = scoreRecipes({
      recipes,
      activeInventory: active,
      userDiet: String(state.preferences.dietary_preference || 'Any'),
      favoriteIds: new Set(state.favoriteRecipeIds),
    });

    const slotCats: Record<string, Set<string>> = {
      Breakfast: new Set(['Indian Breakfast', 'Healthy Meals']),
      Lunch: new Set(['Indian Lunch', 'Vegetarian Meals', 'Vegan Recipes', 'Non-Vegetarian Meals']),
      Dinner: new Set(['Indian Dinner', 'Vegetarian Meals', 'Non-Vegetarian Meals', 'Healthy Meals', 'Vegan Recipes']),
      Snacks: new Set(['Snacks', 'Desserts', 'Healthy Meals']),
    };

    const weekEnd = addDaysIso(weekStart, 6);
    const existingPlans = state.mealPlans.filter((mp) => mp.plan_date >= weekStart && mp.plan_date <= weekEnd);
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

        const existing = state.mealPlans.find((mp) => mp.plan_date === dayIso && mp.meal_slot === slot);
        if (existing) {
          existing.recipe_id = chosen.id;
          existing.custom_meal_name = '';
          existing.notes = note;
          existing.status = 'planned';
        } else {
          state.mealPlans.push({
            id: state.nextId++,
            user_id: 1,
            plan_date: dayIso,
            meal_slot: slot,
            recipe_id: chosen.id,
            custom_meal_name: '',
            notes: note,
            status: 'planned',
          });
        }
        created += 1;
      }
    }

    syncNotificationsInState(state);
    saveState(state);
    return { created, message: `Generated ${created} smart meal plan slot(s).` } as T;
  }

  const cookPlanMatch = pathname.match(/^\/api\/meal-plans\/(\d+)\/cook$/);
  if (method === 'POST' && cookPlanMatch) {
    const planId = Number(cookPlanMatch[1]);
    const plan = state.mealPlans.find((mp) => mp.id === planId);
    if (!plan) {
      throw new LocalApiError('Meal plan not found.', 404);
    }
    plan.status = 'cooked';
    if (plan.recipe_id) {
      const resCook = cookRecipeInState(state, plan.recipe_id);
      syncNotificationsInState(state);
      saveState(state);
      return resCook as T;
    }
    saveState(state);
    return { ok: true, message: `Marked '${plan.custom_meal_name}' as cooked.` } as T;
  }

  const planMatch = pathname.match(/^\/api\/meal-plans\/(\d+)$/);
  if (method === 'DELETE' && planMatch) {
    const planId = Number(planMatch[1]);
    state.mealPlans = state.mealPlans.filter((mp) => mp.id !== planId);
    saveState(state);
    return { ok: true } as T;
  }

  // Analytics
  if (method === 'GET' && pathname === '/api/analytics') {
    const active = getActiveInventory(state);
    const kpis = computeKPIs(state);

    const categoryDistMap = new Map<string, number>();
    const expiryDistMap = new Map<string, number>();
    for (const it of active) {
      categoryDistMap.set(it.category, (categoryDistMap.get(it.category) ?? 0) + 1);
      expiryDistMap.set(it.expiry_status, (expiryDistMap.get(it.expiry_status) ?? 0) + 1);
    }

    const today = todayIsoDate();
    const weekly_series = [];
    for (let i = -6; i <= 0; i++) {
      const d = addDaysIso(today, i);
      let consumed = 0;
      let discarded = 0;
      for (const h of state.consumptionHistory) {
        if (h.action_date === d) {
          if (h.action === 'discarded') discarded += Number(h.estimated_weight_kg);
          else consumed += Number(h.estimated_weight_kg);
        }
      }
      weekly_series.push({
        date: d,
        consumed_kg: Math.round(consumed * 100) / 100,
        discarded_kg: Math.round(discarded * 100) / 100,
      });
    }

    const catConsMap = new Map<string, { consumed: number; discarded: number }>();
    const monthMap = new Map<string, { consumed: number; discarded: number }>();
    for (const h of state.consumptionHistory) {
      const cEntry = catConsMap.get(h.category) ?? { consumed: 0, discarded: 0 };
      if (h.action === 'discarded') cEntry.discarded += Number(h.estimated_weight_kg);
      else cEntry.consumed += Number(h.estimated_weight_kg);
      catConsMap.set(h.category, cEntry);

      const m = h.action_date.slice(0, 7);
      const mEntry = monthMap.get(m) ?? { consumed: 0, discarded: 0 };
      if (h.action === 'discarded') mEntry.discarded += Number(h.estimated_weight_kg);
      else mEntry.consumed += Number(h.estimated_weight_kg);
      monthMap.set(m, mEntry);
    }

    const category_consumption = Array.from(catConsMap.entries())
      .map(([category, v]) => ({
        category,
        consumed_kg: Math.round(v.consumed * 100) / 100,
        discarded_kg: Math.round(v.discarded * 100) / 100,
      }))
      .sort((a, b) => b.consumed_kg - a.consumed_kg);

    const monthly_trend = Array.from(monthMap.entries())
      .map(([month, v]) => ({
        month,
        consumed_kg: Math.round(v.consumed * 100) / 100,
        discarded_kg: Math.round(v.discarded * 100) / 100,
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const audit_log = [...state.consumptionHistory]
      .sort((a, b) => b.action_date.localeCompare(a.action_date) || b.id - a.id)
      .slice(0, 30);

    return {
      kpis,
      category_distribution: Array.from(categoryDistMap.entries()).map(([category, count]) => ({ category, count })),
      expiry_breakdown: Array.from(expiryDistMap.entries()).map(([status, count]) => ({ status, count })),
      weekly_series,
      category_consumption,
      monthly_trend,
      audit_log,
    } as T;
  }

  // Notifications
  if (method === 'GET' && pathname === '/api/notifications') {
    syncNotificationsInState(state);
    saveState(state);
    const list = [...state.notifications].sort(
      (a, b) => a.is_read - b.is_read || b.created_at.localeCompare(a.created_at) || b.id - a.id
    );
    return { notifications: list } as T;
  }

  if (method === 'POST' && pathname === '/api/notifications/sync') {
    const created = syncNotificationsInState(state);
    saveState(state);
    return { created } as T;
  }

  if (method === 'POST' && pathname === '/api/notifications/read-all') {
    let marked = 0;
    for (const n of state.notifications) {
      if (n.is_read === 0) {
        n.is_read = 1;
        marked += 1;
      }
    }
    saveState(state);
    return { marked } as T;
  }

  const readNotifMatch = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (method === 'POST' && readNotifMatch) {
    const nid = Number(readNotifMatch[1]);
    const target = state.notifications.find((n) => n.id === nid);
    if (target) {
      target.is_read = 1;
      saveState(state);
    }
    return { ok: true } as T;
  }

  // Offline AI Cooking Assistant
  if (method === 'POST' && pathname === '/api/assistant') {
    const active = getActiveInventory(state);
    const scored = scoreRecipes({
      recipes,
      activeInventory: active,
      userDiet: String(state.preferences.dietary_preference || 'Any'),
      favoriteIds: new Set(state.favoriteRecipeIds),
    });
    const reply = answerCookingAssistantQuery(String(body.question || ''), active, scored);
    return reply as T;
  }

  throw new LocalApiError(`Unsupported endpoint: ${method} ${pathname}`, 404);
}
