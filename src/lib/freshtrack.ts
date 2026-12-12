/**
 * FreshTrack AI - Shared Types, Validation, Expiry Engine, Recipe Scoring & Sustainability Math
 */

export const FOOD_CATEGORIES = [
  'Fruits',
  'Vegetables',
  'Dairy',
  'Grains',
  'Bakery',
  'Meat',
  'Seafood',
  'Beverages',
  'Frozen food',
  'Packaged food',
  'Other',
] as const;

export const STORAGE_LOCATIONS = [
  'Refrigerator',
  'Freezer',
  'Pantry',
  'Kitchen shelf',
] as const;

export const QUANTITY_UNITS = [
  'pieces',
  'grams',
  'kg',
  'ml',
  'litres',
  'packets',
  'bottles',
] as const;

export const DATE_TYPES = ['Best-Before', 'Use-By'] as const;

export const DIETARY_PREFERENCES = [
  'Any',
  'Vegetarian',
  'Vegan',
  'Eggetarian',
  'Non-Vegetarian',
] as const;

export const MEAL_SLOTS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;

export type ExpiryStatus =
  | 'Expired'
  | 'Expires Today'
  | 'Urgent'
  | 'Warning'
  | 'Safe';

export interface UserProfile {
  id: number;
  full_name: string;
  email: string;
  role: string;
  is_demo: number;
  dietary_preference: string;
  household_size: number;
  created_at: string;
}

export interface UserPreferences {
  user_id: number;
  dietary_preference: string;
  allergies: string;
  alert_days_before: number;
  low_stock_threshold: number;
  notify_expiring_tomorrow: number;
  notify_expiring_today: number;
  notify_expired: number;
  notify_low_inventory: number;
  notify_meal_plans: number;
  email_reminders_enabled: number;
  reminder_email: string;
  currency_symbol: string;
}

export interface FoodItemRaw {
  id: number;
  user_id: number;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchase_date: string;
  expiry_date: string;
  date_type: 'Use-By' | 'Best-Before';
  storage_location: string;
  image_path: string;
  notes: string;
  barcode: string;
  status: 'active' | 'consumed' | 'discarded';
  is_demo_data: number;
  date_added: string;
}

export interface FoodItem extends FoodItemRaw {
  days_remaining: number;
  expiry_status: ExpiryStatus;
  countdown_text: string;
  safety_note: string;
  safe_for_recipe: boolean;
}

export interface RecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
  is_optional: boolean;
}

export interface RecipeRecord {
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
  ingredients: RecipeIngredient[];
}

export interface ScoredRecipe extends RecipeRecord {
  recommendation_score: number;
  ingredient_match_pct: number;
  expiry_urgency_score: number;
  diet_match_score: number;
  available_ingredients: Array<{
    ingredient_name: string;
    required_qty: number;
    required_unit: string;
    available_qty: number;
    available_unit: string;
    days_remaining: number;
    expiry_status: ExpiryStatus;
    countdown_text: string;
    quantity_sufficient: boolean;
    is_optional: boolean;
    food_item_id: number;
  }>;
  missing_ingredients: Array<{
    ingredient_name: string;
    required_qty: number;
    required_unit: string;
    is_optional: boolean;
  }>;
  missing_required_count: number;
  urgent_ingredients: Array<{
    ingredient_name: string;
    days_remaining: number;
    countdown_text: string;
  }>;
  is_favorite: boolean;
}

export interface ShoppingItem {
  id: number;
  user_id: number;
  item_name: string;
  category: string;
  quantity: number;
  unit: string;
  estimated_cost: number;
  is_purchased: number;
  source: string;
  created_at: string;
}

export interface MealPlanItem {
  id: number;
  user_id: number;
  plan_date: string;
  meal_slot: string;
  recipe_id: number | null;
  recipe_name: string | null;
  recipe_image?: string | null;
  cooking_time: number | null;
  dietary_category: string | null;
  custom_meal_name: string;
  notes: string;
  status: 'planned' | 'cooked';
}

export interface NotificationItem {
  id: number;
  user_id: number;
  food_item_id: number | null;
  notification_type: string;
  dedupe_key: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'danger';
  is_read: number;
  created_at: string;
}

export interface DashboardKPIs {
  total_food_items: number;
  total_purchased_all_time: number;
  expiring_today: number;
  expiring_tomorrow: number;
  expiring_within_3_days: number;
  expired_items: number;
  items_consumed_count: number;
  items_discarded_count: number;
  consumed_kg_estimate: number;
  discarded_kg_estimate: number;
  waste_avoided_kg_estimate: number;
  co2_avoided_kg_estimate: number;
  water_saved_litres_estimate: number;
  savings_currency_estimate: number;
  consumption_efficiency_pct: number;
}

const DEFAULT_UNIT_WEIGHT_KG: Record<string, number> = {
  kg: 1.0,
  grams: 0.001,
  litres: 1.0,
  ml: 0.001,
  pieces: 0.15,
  packets: 0.25,
  bottles: 0.5,
};

const MASS_FACTORS: Record<string, number> = { kg: 1000, grams: 1 };
const VOL_FACTORS: Record<string, number> = { litres: 1000, ml: 1 };

const INGREDIENT_ALIASES: Record<string, string> = {
  tomato: 'tomatoes',
  potato: 'potatoes',
  onion: 'onions',
  carrot: 'carrots',
  apple: 'apples',
  banana: 'bananas',
  egg: 'eggs',
  chickpea: 'chickpeas',
  lentil: 'lentils',
  'green pea': 'green peas',
  'bell pepper': 'bell peppers',
  chili: 'green chilli',
  chilli: 'green chilli',
  curd: 'yogurt',
  dahi: 'yogurt',
  'cottage cheese': 'paneer',
  'rolled oats': 'oats',
  'basmati rice': 'rice',
  'whole milk': 'milk',
};

const DIET_COMPATIBILITY: Record<string, Set<string>> = {
  Any: new Set(['Vegan', 'Vegetarian', 'Eggetarian', 'Non-Vegetarian']),
  Vegan: new Set(['Vegan']),
  Vegetarian: new Set(['Vegan', 'Vegetarian']),
  Eggetarian: new Set(['Vegan', 'Vegetarian', 'Eggetarian']),
  'Non-Vegetarian': new Set(['Vegan', 'Vegetarian', 'Eggetarian', 'Non-Vegetarian']),
};

export const OFFLINE_BARCODE_CATALOG: Record<
  string,
  {
    name: string;
    category: string;
    default_unit: string;
    default_qty: number;
    storage_location: string;
    date_type: 'Use-By' | 'Best-Before';
    typical_shelf_life_days: number;
  }
> = {
  '8901058851234': {
    name: 'Milk',
    category: 'Dairy',
    default_unit: 'litres',
    default_qty: 1,
    storage_location: 'Refrigerator',
    date_type: 'Use-By',
    typical_shelf_life_days: 4,
  },
  '8901491101837': {
    name: 'Paneer',
    category: 'Dairy',
    default_unit: 'grams',
    default_qty: 200,
    storage_location: 'Refrigerator',
    date_type: 'Use-By',
    typical_shelf_life_days: 6,
  },
  '8901725121112': {
    name: 'Bread',
    category: 'Bakery',
    default_unit: 'packets',
    default_qty: 1,
    storage_location: 'Kitchen shelf',
    date_type: 'Best-Before',
    typical_shelf_life_days: 5,
  },
  '8901030792101': {
    name: 'Oats',
    category: 'Grains',
    default_unit: 'grams',
    default_qty: 500,
    storage_location: 'Pantry',
    date_type: 'Best-Before',
    typical_shelf_life_days: 180,
  },
  '8906009530018': {
    name: 'Rice',
    category: 'Grains',
    default_unit: 'kg',
    default_qty: 1,
    storage_location: 'Pantry',
    date_type: 'Best-Before',
    typical_shelf_life_days: 365,
  },
  '8901719125430': {
    name: 'Yogurt',
    category: 'Dairy',
    default_unit: 'grams',
    default_qty: 400,
    storage_location: 'Refrigerator',
    date_type: 'Use-By',
    typical_shelf_life_days: 7,
  },
};

export const DOCUMENTED_ASSUMPTIONS = [
  'Weight conversion uses transparent unit estimates (1 kg = 1.0 kg, 1 litre = 1.0 kg, 1 piece ≈ 0.15 kg, 1 packet ≈ 0.25 kg, 1 bottle ≈ 0.50 kg).',
  'Food waste avoided reflects actual logged consumed or cooked quantities from your pantry rather than fabricated projections.',
  'Greenhouse gas estimate uses a conservative 2.5 kg CO2e per kg of mixed food waste avoided (FAO Food Wastage Footprint benchmark).',
  'Virtual water estimate uses ~1,000 litres per kg of mixed household groceries.',
  'Economic value estimate uses ~₹150 per kg of mixed groceries; actual savings vary by item and region.',
];

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function calculateDaysRemaining(expiryIso: string, todayIso: string = todayIsoDate()): number {
  const [ey, em, ed] = expiryIso.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = todayIso.slice(0, 10).split('-').map(Number);
  const expUtc = Date.UTC(ey, em - 1, ed);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((expUtc - todayUtc) / 86_400_000);
}

export function classifyExpiryStatus(daysRemaining: number): ExpiryStatus {
  if (daysRemaining < 0) return 'Expired';
  if (daysRemaining === 0) return 'Expires Today';
  if (daysRemaining === 1) return 'Urgent';
  if (daysRemaining <= 3) return 'Warning';
  return 'Safe';
}

export function getFoodSafetyNote(
  dateType: string,
  daysRemaining: number
): { note: string; safeForRecipe: boolean } {
  const dtype = dateType === 'Use-By' ? 'Use-By' : 'Best-Before';
  if (daysRemaining < 0) {
    if (dtype === 'Use-By') {
      return {
        note: 'Past safety-related Use-By date. Do NOT consume or use in recipes — follow package safety guidance and discard safely.',
        safeForRecipe: false,
      };
    }
    return {
      note: 'Past Best-Before quality date. Quality may have declined; inspect appearance, smell, and packaging before deciding.',
      safeForRecipe: false,
    };
  }
  if (daysRemaining === 0) {
    return {
      note:
        dtype === 'Use-By'
          ? 'Use-By date is TODAY. Cook or consume today only if stored properly and packaging is intact.'
          : 'Best-Before date is today — ideal to prioritize in your next meal.',
      safeForRecipe: true,
    };
  }
  if (daysRemaining === 1) {
    return {
      note: `Expires tomorrow (${dtype}). High priority for cooking or freezing where suitable.`,
      safeForRecipe: true,
    };
  }
  if (daysRemaining <= 3) {
    return {
      note: `Approaching ${dtype} date (${daysRemaining} days left). Plan to use soon.`,
      safeForRecipe: true,
    };
  }
  return {
    note: `Within ${dtype} window (${daysRemaining} days remaining).`,
    safeForRecipe: true,
  };
}

export interface SampleStarterSpec {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchaseOffsetDays: number;
  expiryOffsetDays: number;
  dateType: 'Use-By' | 'Best-Before';
  storageLocation: string;
  notes: string;
}

export const SAMPLE_STARTER_SPECS: readonly SampleStarterSpec[] = [
  { name: 'Bread', category: 'Bakery', quantity: 4, unit: 'pieces', purchaseOffsetDays: -6, expiryOffsetDays: -1, dateType: 'Best-Before', storageLocation: 'Kitchen shelf', notes: 'Whole wheat loaf — check freshness before using.' },
  { name: 'Spinach', category: 'Vegetables', quantity: 250, unit: 'grams', purchaseOffsetDays: -4, expiryOffsetDays: 0, dateType: 'Use-By', storageLocation: 'Refrigerator', notes: 'Fresh baby spinach bunch — prioritize cooking today.' },
  { name: 'Paneer', category: 'Dairy', quantity: 200, unit: 'grams', purchaseOffsetDays: -3, expiryOffsetDays: 1, dateType: 'Use-By', storageLocation: 'Refrigerator', notes: 'Fresh malai paneer block.' },
  { name: 'Bananas', category: 'Fruits', quantity: 4, unit: 'pieces', purchaseOffsetDays: -4, expiryOffsetDays: 1, dateType: 'Best-Before', storageLocation: 'Kitchen shelf', notes: 'Ripe yellow bananas.' },
  { name: 'Milk', category: 'Dairy', quantity: 1, unit: 'litres', purchaseOffsetDays: -3, expiryOffsetDays: 2, dateType: 'Use-By', storageLocation: 'Refrigerator', notes: 'Organic toned milk bottle.' },
  { name: 'Tomatoes', category: 'Vegetables', quantity: 6, unit: 'pieces', purchaseOffsetDays: -4, expiryOffsetDays: 2, dateType: 'Best-Before', storageLocation: 'Refrigerator', notes: 'Vine-ripened red tomatoes.' },
  { name: 'Eggs', category: 'Dairy', quantity: 6, unit: 'pieces', purchaseOffsetDays: -7, expiryOffsetDays: 3, dateType: 'Best-Before', storageLocation: 'Refrigerator', notes: 'Free-range brown eggs.' },
  { name: 'Carrots', category: 'Vegetables', quantity: 5, unit: 'pieces', purchaseOffsetDays: -2, expiryOffsetDays: 7, dateType: 'Best-Before', storageLocation: 'Refrigerator', notes: 'Crunchy orange carrots.' },
  { name: 'Apples', category: 'Fruits', quantity: 5, unit: 'pieces', purchaseOffsetDays: -2, expiryOffsetDays: 10, dateType: 'Best-Before', storageLocation: 'Refrigerator', notes: 'Shimla red apples.' },
  { name: 'Yogurt', category: 'Dairy', quantity: 400, unit: 'grams', purchaseOffsetDays: -1, expiryOffsetDays: 5, dateType: 'Use-By', storageLocation: 'Refrigerator', notes: 'Fresh probiotic curd.' },
  { name: 'Potatoes', category: 'Vegetables', quantity: 6, unit: 'pieces', purchaseOffsetDays: -5, expiryOffsetDays: 18, dateType: 'Best-Before', storageLocation: 'Pantry', notes: 'Dry medium potatoes.' },
  { name: 'Onions', category: 'Vegetables', quantity: 6, unit: 'pieces', purchaseOffsetDays: -5, expiryOffsetDays: 21, dateType: 'Best-Before', storageLocation: 'Pantry', notes: 'Red onions stored in dry basket.' },
  { name: 'Garlic', category: 'Vegetables', quantity: 10, unit: 'pieces', purchaseOffsetDays: -6, expiryOffsetDays: 30, dateType: 'Best-Before', storageLocation: 'Pantry', notes: 'Fresh garlic cloves.' },
  { name: 'Rice', category: 'Grains', quantity: 2, unit: 'kg', purchaseOffsetDays: -15, expiryOffsetDays: 180, dateType: 'Best-Before', storageLocation: 'Pantry', notes: 'Aged basmati rice.' },
  { name: 'Oats', category: 'Grains', quantity: 500, unit: 'grams', purchaseOffsetDays: -10, expiryOffsetDays: 120, dateType: 'Best-Before', storageLocation: 'Pantry', notes: 'Rolled whole grain oats.' },
  { name: 'Chickpeas', category: 'Grains', quantity: 500, unit: 'grams', purchaseOffsetDays: -12, expiryOffsetDays: 150, dateType: 'Best-Before', storageLocation: 'Pantry', notes: 'Dried kabuli chana.' },
];

export function summarizeActiveInventory(active: FoodItem[]) {
  return {
    total_food_items: active.length,
    expiring_today: active.filter((i) => i.days_remaining === 0).length,
    expiring_tomorrow: active.filter((i) => i.days_remaining === 1).length,
    expiring_within_3_days: active.filter((i) => i.days_remaining >= 0 && i.days_remaining <= 3).length,
    expired_items: active.filter((i) => i.days_remaining < 0).length,
  };
}

export function enrichFoodItem(raw: FoodItemRaw, todayIso: string = todayIsoDate()): FoodItem {
  const daysRemaining = calculateDaysRemaining(raw.expiry_date, todayIso);
  const status = classifyExpiryStatus(daysRemaining);
  const { note, safeForRecipe } = getFoodSafetyNote(raw.date_type, daysRemaining);
  let countdown = `${daysRemaining} days left`;
  if (daysRemaining < 0) {
    const abs = Math.abs(daysRemaining);
    countdown = `Expired ${abs} day${abs === 1 ? '' : 's'} ago`;
  } else if (daysRemaining === 0) {
    countdown = 'Expires today';
  } else if (daysRemaining === 1) {
    countdown = '1 day left';
  }

  return {
    ...raw,
    days_remaining: daysRemaining,
    expiry_status: status,
    countdown_text: countdown,
    safety_note: note,
    safe_for_recipe: safeForRecipe,
  };
}

export function estimateWeightKg(quantity: number, unit: string): number {
  const factor = DEFAULT_UNIT_WEIGHT_KG[(unit || '').toLowerCase()] ?? 0.2;
  return Math.round(Math.max(0, Number(quantity)) * factor * 1000) / 1000;
}

export function convertQuantity(quantity: number, fromUnit: string, toUnit: string): number | null {
  const u1 = (fromUnit || '').toLowerCase().trim();
  const u2 = (toUnit || '').toLowerCase().trim();
  if (u1 === u2) return Number(quantity);
  if (u1 in MASS_FACTORS && u2 in MASS_FACTORS) {
    return (Number(quantity) * MASS_FACTORS[u1]) / MASS_FACTORS[u2];
  }
  if (u1 in VOL_FACTORS && u2 in VOL_FACTORS) {
    return (Number(quantity) * VOL_FACTORS[u1]) / VOL_FACTORS[u2];
  }
  return null;
}

export function normalizeIngredientName(name: string): string {
  const cleaned = (name || '').trim().toLowerCase();
  return INGREDIENT_ALIASES[cleaned] ?? cleaned;
}

export function validateFoodItemInput(input: {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchase_date: string;
  expiry_date: string;
  storage_location: string;
  date_type: string;
  allow_pre_expired_override?: boolean;
}): { ok: boolean; error: string } {
  const name = (input.name || '').trim();
  if (name.length < 2 || name.length > 100) {
    return { ok: false, error: 'Food name must be between 2 and 100 characters.' };
  }
  if (!(FOOD_CATEGORIES as readonly string[]).includes(input.category)) {
    return { ok: false, error: 'Please select a valid food category.' };
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return { ok: false, error: 'Quantity must be greater than zero.' };
  }
  if (!(QUANTITY_UNITS as readonly string[]).includes(input.unit)) {
    return { ok: false, error: 'Please select a valid measurement unit.' };
  }
  if (!(STORAGE_LOCATIONS as readonly string[]).includes(input.storage_location)) {
    return { ok: false, error: 'Please select a valid storage location.' };
  }
  if (!(DATE_TYPES as readonly string[]).includes(input.date_type)) {
    return { ok: false, error: "Date type must be 'Use-By' or 'Best-Before'." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.purchase_date) || !/^\d{4}-\d{2}-\d{2}$/.test(input.expiry_date)) {
    return { ok: false, error: 'Invalid date format (expected YYYY-MM-DD).' };
  }
  if (input.expiry_date < input.purchase_date && !input.allow_pre_expired_override) {
    return {
      ok: false,
      error:
        'Expiry date cannot be earlier than purchase date unless the documented exception box is checked.',
    };
  }
  return { ok: true, error: '' };
}

function urgencyPoints(daysRemaining: number): number {
  if (daysRemaining < 0) return 0;
  if (daysRemaining === 0) return 1.0;
  if (daysRemaining === 1) return 0.9;
  if (daysRemaining <= 3) return 0.7;
  if (daysRemaining <= 7) return 0.35;
  return 0.1;
}

function dietScore(recipeDiet: string, userDiet: string): number {
  const allowed = DIET_COMPATIBILITY[userDiet || 'Any'] ?? DIET_COMPATIBILITY.Any;
  if (allowed.has(recipeDiet)) {
    return userDiet === recipeDiet || userDiet === 'Any' ? 1.0 : 0.9;
  }
  return 0;
}

export function scoreRecipes(params: {
  recipes: RecipeRecord[];
  activeInventory: FoodItem[];
  userDiet: string;
  favoriteIds: Set<number>;
  searchQuery?: string;
  category?: string;
  dietaryFilter?: string;
  maxCookingTime?: number;
  onlyCookableNow?: boolean;
  favoritesOnly?: boolean;
}): ScoredRecipe[] {
  const {
    recipes,
    activeInventory,
    userDiet,
    favoriteIds,
    searchQuery = '',
    category = 'All',
    dietaryFilter = 'User Preference',
    maxCookingTime = 120,
    onlyCookableNow = false,
    favoritesOnly = false,
  } = params;

  const effectiveDiet = dietaryFilter === 'User Preference' ? userDiet : dietaryFilter;

  // Strictly exclude expired items (days_remaining < 0, Expired status, or !safe_for_recipe)
  const usableByName = new Map<string, FoodItem[]>();
  for (const item of activeInventory) {
    if (
      item.days_remaining < 0 ||
      item.expiry_status === 'Expired' ||
      !item.safe_for_recipe ||
      item.quantity <= 0
    ) {
      continue;
    }
    const norm = normalizeIngredientName(item.name);
    const arr = usableByName.get(norm) ?? [];
    arr.push(item);
    usableByName.set(norm, arr);
  }
  for (const arr of usableByName.values()) {
    arr.sort((a, b) => a.days_remaining - b.days_remaining);
  }

  const cleanedQuery = searchQuery.trim().toLowerCase();
  const results: ScoredRecipe[] = [];

  for (const recipe of recipes) {
    if (category !== 'All' && recipe.category !== category) continue;
    if (recipe.cooking_time > maxCookingTime) continue;
    if (effectiveDiet !== 'All') {
      const allowed = DIET_COMPATIBILITY[effectiveDiet] ?? DIET_COMPATIBILITY.Any;
      if (!allowed.has(recipe.dietary_category)) continue;
    }
    if (favoritesOnly && !favoriteIds.has(recipe.id)) continue;

    if (cleanedQuery) {
      const haystack = `${recipe.name} ${recipe.category} ${recipe.description} ${recipe.ingredients
        .map((i) => i.name)
        .join(' ')}`.toLowerCase();
      if (!haystack.includes(cleanedQuery)) continue;
    }

    const reqIngs = recipe.ingredients.filter((i) => !i.is_optional);
    const evalIngs = reqIngs.length > 0 ? reqIngs : recipe.ingredients;

    const available: ScoredRecipe['available_ingredients'] = [];
    const missing: ScoredRecipe['missing_ingredients'] = [];
    const urgentUsed: ScoredRecipe['urgent_ingredients'] = [];

    let coverageSum = 0;
    let urgencySum = 0;
    let matchedRequired = 0;

    for (const ing of recipe.ingredients) {
      const norm = normalizeIngredientName(ing.name);
      const batches = usableByName.get(norm);
      if (batches && batches.length > 0) {
        const best = batches[0];
        const conv = convertQuantity(best.quantity, best.unit, ing.unit);
        const covRatio = conv !== null ? Math.min(1, conv / Math.max(ing.quantity, 1e-6)) : best.quantity > 0 ? 0.75 : 0;
        const sufficient = conv !== null ? conv + 1e-6 >= ing.quantity : best.quantity > 0;

        available.push({
          ingredient_name: ing.name,
          required_qty: ing.quantity,
          required_unit: ing.unit,
          available_qty: best.quantity,
          available_unit: best.unit,
          days_remaining: best.days_remaining,
          expiry_status: best.expiry_status,
          countdown_text: best.countdown_text,
          quantity_sufficient: sufficient,
          is_optional: ing.is_optional,
          food_item_id: best.id,
        });

        if (
          best.days_remaining >= 0 &&
          best.days_remaining <= 3 &&
          best.safe_for_recipe &&
          best.expiry_status !== 'Expired'
        ) {
          urgentUsed.push({
            ingredient_name: ing.name,
            days_remaining: best.days_remaining,
            countdown_text: best.countdown_text,
          });
        }
        if (!ing.is_optional) {
          matchedRequired += 1;
          coverageSum += covRatio;
          urgencySum += urgencyPoints(best.days_remaining);
        }
      } else {
        missing.push({
          ingredient_name: ing.name,
          required_qty: ing.quantity,
          required_unit: ing.unit,
          is_optional: ing.is_optional,
        });
      }
    }

    const missingRequired = missing.filter((m) => !m.is_optional);
    if (onlyCookableNow && missingRequired.length > 0) continue;

    const reqTotal = Math.max(evalIngs.length, 1);
    const matchRatio = coverageSum / reqTotal;
    const matchPct = Math.round((matchedRequired / reqTotal) * 1000) / 10;
    const avgUrgency = matchedRequired > 0 ? urgencySum / matchedRequired : 0;
    const maxUrgency = urgentUsed.reduce((mx, u) => Math.max(mx, urgencyPoints(u.days_remaining)), 0);
    const expiryUrgencyComp = matchedRequired > 0 ? Math.min(1, 0.55 * avgUrgency + 0.45 * maxUrgency) : 0;
    const dietComp = dietScore(recipe.dietary_category, userDiet);

    const recScore =
      Math.round((50 * matchRatio + 30 * expiryUrgencyComp + 20 * dietComp) * 10) / 10;

    results.push({
      ...recipe,
      recommendation_score: recScore,
      ingredient_match_pct: matchPct,
      expiry_urgency_score: Math.round(expiryUrgencyComp * 1000) / 10,
      diet_match_score: Math.round(dietComp * 1000) / 10,
      available_ingredients: available,
      missing_ingredients: missing,
      missing_required_count: missingRequired.length,
      urgent_ingredients: urgentUsed,
      is_favorite: favoriteIds.has(recipe.id),
    });
  }

  results.sort((a, b) => {
    if (b.recommendation_score !== a.recommendation_score) {
      return b.recommendation_score - a.recommendation_score;
    }
    if (a.missing_required_count !== b.missing_required_count) {
      return a.missing_required_count - b.missing_required_count;
    }
    if (b.urgent_ingredients.length !== a.urgent_ingredients.length) {
      return b.urgent_ingredients.length - a.urgent_ingredients.length;
    }
    return a.cooking_time - b.cooking_time;
  });

  return results;
}

export function checkShoppingDuplicate(
  activeInventory: FoodItem[],
  itemName: string,
  desiredQty: number,
  desiredUnit: string
): { hasExisting: boolean; isSufficient: boolean; warning: string } {
  const needle = (itemName || '').trim().toLowerCase();
  if (!needle) return { hasExisting: false, isSufficient: false, warning: '' };
  const normNeedle = normalizeIngredientName(needle);

  const relevant = activeInventory.filter(
    (m) =>
      m.days_remaining >= 0 &&
      (normalizeIngredientName(m.name) === normNeedle || m.name.toLowerCase().includes(needle))
  );
  if (relevant.length === 0) {
    return { hasExisting: false, isSufficient: false, warning: '' };
  }

  let totalAvail = 0;
  let comparable = true;
  for (const m of relevant) {
    const conv = convertQuantity(m.quantity, m.unit, desiredUnit);
    if (conv !== null) {
      totalAvail += conv;
    } else {
      comparable = false;
      totalAvail += m.quantity;
    }
  }
  const isSufficient = comparable ? totalAvail >= desiredQty : totalAvail > 0;
  const summary = relevant.map((m) => `${m.quantity} ${m.unit} (${m.countdown_text})`).join(', ');
  let warning = `You already have '${relevant[0].name}' in your pantry: ${summary}.`;
  if (isSufficient) {
    warning += ' Current stock appears sufficient for what you are adding.';
  }
  return { hasExisting: true, isSufficient, warning };
}

export function extractDatesFromText(rawText: string): string[] {
  if (!rawText) return [];
  const upper = rawText.toUpperCase();
  const months: Record<string, string> = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
  };
  const found: string[] = [];
  const pushIfValid = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!found.includes(iso)) found.push(iso);
    }
  };

  for (const m of upper.matchAll(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/g)) {
    pushIfValid(Number(m[1]), Number(m[2]), Number(m[3]));
  }
  for (const m of upper.matchAll(/\b(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2}|\d{2})\b/g)) {
    const y = m[3].length === 4 ? Number(m[3]) : 2000 + Number(m[3]);
    pushIfValid(y, Number(m[2]), Number(m[1]));
  }
  for (const m of upper.matchAll(/\b(0?[1-9]|[12]\d|3[01])\s+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\s+(20\d{2}|\d{2})\b/g)) {
    const y = m[3].length === 4 ? Number(m[3]) : 2000 + Number(m[3]);
    pushIfValid(y, Number(months[m[2].slice(0, 3)]), Number(m[1]));
  }
  return found;
}

export function calculateSustainabilityEstimates(consumedKg: number, discardedKg: number) {
  const cKg = Math.max(0, consumedKg);
  const dKg = Math.max(0, discardedKg);
  const total = cKg + dKg;
  const avoided = Math.round(cKg * 100) / 100;
  return {
    estimated_waste_avoided_kg: avoided,
    estimated_co2_avoided_kg: Math.round(avoided * 2.5 * 100) / 100,
    estimated_water_saved_litres: Math.round(avoided * 1000),
    estimated_money_saved: Math.round(avoided * 150 * 100) / 100,
    consumption_rate_pct: total > 0 ? Math.round((cKg / total) * 1000) / 10 : 0,
  };
}

export function answerCookingAssistantQuery(
  question: string,
  inventory: FoodItem[],
  scoredRecipes: ScoredRecipe[]
): { answer: string; recipes: ScoredRecipe[] } {
  const q = (question || '').trim().toLowerCase();
  if (!q) {
    return {
      answer: 'Ask what you can cook with your pantry, which items to consume first, healthy dinner ideas, or missing ingredients for any recipe.',
      recipes: scoredRecipes.slice(0, 3),
    };
  }

  if (q.includes('consume first') || q.includes('expir') || q.includes('use first') || q.includes('urgent')) {
    const upcoming = inventory
      .filter((i) => i.days_remaining >= 0)
      .sort((a, b) => a.days_remaining - b.days_remaining)
      .slice(0, 5);
    const expired = inventory.filter((i) => i.days_remaining < 0);
    if (inventory.length === 0) {
      return {
        answer: 'Your active inventory is currently empty. Add food items to prioritize expiry order.',
        recipes: [],
      };
    }
    const lines = ['Priority items to consume first (non-expired):'];
    for (const it of upcoming) {
      lines.push(`• ${it.name} (${it.quantity} ${it.unit}) — ${it.countdown_text} (${it.date_type})`);
    }
    if (expired.length > 0) {
      lines.push('');
      lines.push(`Note: ${expired.length} item(s) have passed their recorded date and require a safety check before disposal.`);
    }
    return { answer: lines.join('\n'), recipes: scoredRecipes.slice(0, 3) };
  }

  if (q.includes('missing') || q.includes('need for') || q.includes('ingredients for')) {
    const match = scoredRecipes.find(
      (r) =>
        q.includes(r.name.toLowerCase()) ||
        r.name
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.length > 4 && q.includes(w))
    );
    if (match) {
      const avail = match.available_ingredients.map((a) => a.ingredient_name).join(', ') || 'None';
      const miss = match.missing_ingredients.map((m) => m.ingredient_name).join(', ') || 'None — ready to cook!';
      return {
        answer: `${match.name} (Score ${match.recommendation_score}/100)\n• Available: ${avail}\n• Missing: ${miss}`,
        recipes: [match],
      };
    }
  }

  let pool = scoredRecipes;
  let label = 'your pantry and expiry priorities';
  if (q.includes('healthy')) {
    const h = scoredRecipes.filter((r) => r.category === 'Healthy Meals' || r.calories_est <= 350);
    if (h.length) {
      pool = h;
      label = 'healthy lower-calorie meals matching your pantry';
    }
  } else if (q.includes('dinner')) {
    const d = scoredRecipes.filter((r) => r.category.includes('Dinner') || r.category.includes('Meals'));
    if (d.length) {
      pool = d;
      label = 'dinner recipes matching your pantry';
    }
  } else if (q.includes('breakfast')) {
    const b = scoredRecipes.filter((r) => r.category.includes('Breakfast'));
    if (b.length) {
      pool = b;
      label = 'breakfast recipes matching your pantry';
    }
  }

  const top = pool.slice(0, 4);
  if (top.length === 0) {
    return { answer: 'No matching recipes found for your current filters.', recipes: [] };
  }
  const lines = [`Top recommendations based on ${label}:`];
  top.forEach((r, idx) => {
    const urgent =
      r.urgent_ingredients.length > 0
        ? ` · Prioritizes expiring: ${r.urgent_ingredients.map((u) => u.ingredient_name).join(', ')}`
        : '';
    lines.push(
      `${idx + 1}. ${r.name} — Score ${r.recommendation_score}/100 (${r.ingredient_match_pct}% match · ${r.cooking_time} min)${urgent}`
    );
  });
  return { answer: lines.join('\n'), recipes: top };
}
