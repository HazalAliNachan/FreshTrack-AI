import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysIso,
  answerCookingAssistantQuery,
  calculateDaysRemaining,
  checkShoppingDuplicate,
  classifyExpiryStatus,
  enrichFoodItem,
  extractDatesFromText,
  scoreRecipes,
  validateFoodItemInput,
  type FoodItemRaw,
  type RecipeRecord,
} from './freshtrack';

test('expiry calculation and classification across all 5 states', () => {
  const today = '2026-12-11';
  assert.equal(classifyExpiryStatus(calculateDaysRemaining('2026-12-10', today)), 'Expired');
  assert.equal(classifyExpiryStatus(calculateDaysRemaining('2026-12-11', today)), 'Expires Today');
  assert.equal(classifyExpiryStatus(calculateDaysRemaining('2026-12-12', today)), 'Urgent');
  assert.equal(classifyExpiryStatus(calculateDaysRemaining('2026-12-14', today)), 'Warning');
  assert.equal(classifyExpiryStatus(calculateDaysRemaining('2026-12-20', today)), 'Safe');
});

test('food item date validation enforces purchase <= expiry unless documented override', () => {
  const bad = validateFoodItemInput({
    name: 'Milk',
    category: 'Dairy',
    quantity: 1,
    unit: 'litres',
    purchase_date: '2026-12-11',
    expiry_date: '2026-12-09',
    storage_location: 'Refrigerator',
    date_type: 'Use-By',
  });
  assert.equal(bad.ok, false);

  const allowed = validateFoodItemInput({
    name: 'Milk',
    category: 'Dairy',
    quantity: 1,
    unit: 'litres',
    purchase_date: '2026-12-11',
    expiry_date: '2026-12-09',
    storage_location: 'Refrigerator',
    date_type: 'Use-By',
    allow_pre_expired_override: true,
  });
  assert.equal(allowed.ok, true);
});

test('recipe scoring strictly excludes expired Use-By items and prioritizes urgent safe items', () => {
  const today = '2026-12-11';
  const rawItems: FoodItemRaw[] = [
    {
      id: 1,
      user_id: 1,
      name: 'Paneer',
      category: 'Dairy',
      quantity: 200,
      unit: 'grams',
      purchase_date: '2026-12-05',
      expiry_date: '2026-12-10',
      date_type: 'Use-By',
      storage_location: 'Refrigerator',
      image_path: '',
      notes: '',
      barcode: '',
      status: 'active',
      is_demo_data: 0,
      date_added: today,
    },
    {
      id: 2,
      user_id: 1,
      name: 'Spinach',
      category: 'Vegetables',
      quantity: 250,
      unit: 'grams',
      purchase_date: '2026-12-09',
      expiry_date: today,
      date_type: 'Use-By',
      storage_location: 'Refrigerator',
      image_path: '',
      notes: '',
      barcode: '',
      status: 'active',
      is_demo_data: 0,
      date_added: today,
    },
  ];
  const enriched = rawItems.map((r) => enrichFoodItem(r, today));
  const recipes: RecipeRecord[] = [
    {
      id: 10,
      name: 'Palak Paneer',
      category: 'Indian Lunch',
      dietary_category: 'Vegetarian',
      cooking_time: 30,
      difficulty: 'Medium',
      servings: 2,
      image_path: '',
      description: 'Spinach & paneer curry',
      instructions: 'Cook together.',
      calories_est: 380,
      ingredients: [
        { name: 'Spinach', quantity: 200, unit: 'grams', is_optional: false },
        { name: 'Paneer', quantity: 200, unit: 'grams', is_optional: false },
      ],
    },
  ];

  const scored = scoreRecipes({
    recipes,
    activeInventory: enriched,
    userDiet: 'Vegetarian',
    favoriteIds: new Set<number>(),
  });
  assert.equal(scored.length, 1);
  // Expired Paneer must NOT appear in available_ingredients
  assert.deepEqual(
    scored[0].available_ingredients.map((a) => a.ingredient_name),
    ['Spinach']
  );
  assert.deepEqual(
    scored[0].missing_ingredients.map((m) => m.ingredient_name),
    ['Paneer']
  );
  assert.equal(scored[0].urgent_ingredients[0].ingredient_name, 'Spinach');
});

test('shopping duplicate check, OCR date parser, and cooking assistant', () => {
  const today = '2026-12-11';
  const milk = enrichFoodItem(
    {
      id: 5,
      user_id: 1,
      name: 'Milk',
      category: 'Dairy',
      quantity: 1.5,
      unit: 'litres',
      purchase_date: today,
      expiry_date: addDaysIso(today, 3),
      date_type: 'Use-By',
      storage_location: 'Refrigerator',
      image_path: '',
      notes: '',
      barcode: '',
      status: 'active',
      is_demo_data: 0,
      date_added: today,
    },
    today
  );
  const dup = checkShoppingDuplicate([milk], 'Milk', 1, 'litres');
  assert.equal(dup.hasExisting, true);
  assert.equal(dup.isSufficient, true);

  assert.deepEqual(extractDatesFromText('BEST BEFORE 24 DEC 2026 | EXP 2026-12-30'), [
    '2026-12-30',
    '2026-12-24',
  ]);

  const reply = answerCookingAssistantQuery('Which food items should I consume first?', [milk], []);
  assert.match(reply.answer, /Milk/);
});

test('all 65 recipes and all pantry food items resolve to unique name-matched images', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { resolveRecipeImageUrl, resolveFoodImageUrl, generateRecipeSvgDataUri } = await import('./foodImages');

  const recipes = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'FreshTrack_AI/data/recipes.json'), 'utf8')
  ) as Array<{ name: string; category: string; image_path: string; ingredients: Array<{ name: string }> }>;

  assert.equal(recipes.length, 65);
  const resolvedRecipeUrls = recipes.map((r) => resolveRecipeImageUrl(r));
  assert.equal(new Set(resolvedRecipeUrls).size, 65);

  // Specifically verify highlighted dishes resolve to distinct images
  const omelette = resolveRecipeImageUrl(recipes.find((r) => r.name === 'Egg & Spinach Omelette Wrap')!);
  const garlicToast = resolveRecipeImageUrl(recipes.find((r) => r.name === 'Garlic Butter Spinach Toast')!);
  const curdRice = resolveRecipeImageUrl(recipes.find((r) => r.name === 'South Indian Curd Rice')!);
  assert.equal(new Set([omelette, garlicToast, curdRice]).size, 3);

  // Verify every bundled asset path exists in src/assets/images/
  for (const url of resolvedRecipeUrls) {
    assert.ok(url.startsWith('/src/assets/images/'), `Expected bundled asset path, got: ${url}`);
    const diskPath = path.resolve(process.cwd(), url.slice(1));
    assert.equal(fs.existsSync(diskPath), true, `Missing asset on disk: ${diskPath}`);
  }

  // Verify all 16 seeded pantry items resolve to 16 distinct food images on disk
  const seededFoods = [
    ['Bread', 'Bakery'],
    ['Spinach', 'Vegetables'],
    ['Paneer', 'Dairy'],
    ['Bananas', 'Fruits'],
    ['Milk', 'Dairy'],
    ['Tomatoes', 'Vegetables'],
    ['Eggs', 'Dairy'],
    ['Carrots', 'Vegetables'],
    ['Apples', 'Fruits'],
    ['Yogurt', 'Dairy'],
    ['Potatoes', 'Vegetables'],
    ['Onions', 'Vegetables'],
    ['Garlic', 'Vegetables'],
    ['Rice', 'Grains'],
    ['Oats', 'Grains'],
    ['Chickpeas', 'Grains'],
  ];
  const foodUrls = seededFoods.map(([name, category]) => resolveFoodImageUrl({ name, category, image_path: '' }));
  assert.equal(new Set(foodUrls).size, seededFoods.length);
  for (const url of foodUrls) {
    const diskPath = path.resolve(process.cwd(), url.slice(1));
    assert.equal(fs.existsSync(diskPath), true, `Missing food asset: ${diskPath}`);
  }

  // Verify unknown/custom fallback items and broken recipe fallback never collapse to a shared image
  const customA = resolveFoodImageUrl({ name: 'Fresh Blueberries', category: 'Fruits', image_path: '' });
  const customB = resolveFoodImageUrl({ name: 'Hass Avocado', category: 'Fruits', image_path: '' });
  const customC = resolveFoodImageUrl({ name: 'Wild Salmon', category: 'Seafood', image_path: '' });
  assert.equal(new Set([customA, customB, customC]).size, 3);

  const recFallbackA = generateRecipeSvgDataUri({ name: 'Truffle Mushroom Risotto', category: 'Dinner' });
  const recFallbackB = generateRecipeSvgDataUri({ name: 'Berry & Chia Bowl', category: 'Breakfast' });
  assert.notEqual(recFallbackA, recFallbackB);
  const decodedRecB = decodeURIComponent(recFallbackB.replace('data:image/svg+xml;utf8,', ''));
  assert.ok(decodedRecB.includes('aria-label="Berry &amp; Chia Bowl"'), 'Recipe SVG must XML-escape &');

  const { generateFoodSvgDataUri } = await import('./foodImages');
  const foodCustom = generateFoodSvgDataUri('Fresh Mango & Berry Mix', 'Fruits');
  const decodedFood = decodeURIComponent(foodCustom.replace('data:image/svg+xml;utf8,', ''));
  assert.ok(decodedFood.includes('aria-label="Fresh Mango &amp; Berry Mix"'), 'Food SVG must XML-escape &');

  // Ensure no bundled SVG file contains an unescaped ampersand inside XML attributes
  for (const url of [...resolvedRecipeUrls, ...foodUrls]) {
    if (url.endsWith('.svg')) {
      const content = fs.readFileSync(path.resolve(process.cwd(), url.slice(1)), 'utf8');
      assert.equal(/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;)/.test(content), false, `Unescaped & in SVG: ${url}`);
    }
  }
});

test('SAMPLE_STARTER_SPECS produces 16 items with expected expiry distribution and KPI summary', async () => {
  const { SAMPLE_STARTER_SPECS, summarizeActiveInventory } = await import('./freshtrack');
  const today = '2026-12-12';
  assert.equal(SAMPLE_STARTER_SPECS.length, 16);

  const enriched = SAMPLE_STARTER_SPECS.map((spec, idx) =>
    enrichFoodItem(
      {
        id: idx + 1,
        user_id: 1,
        name: spec.name,
        category: spec.category,
        quantity: spec.quantity,
        unit: spec.unit,
        purchase_date: addDaysIso(today, spec.purchaseOffsetDays),
        expiry_date: addDaysIso(today, spec.expiryOffsetDays),
        date_type: spec.dateType,
        storage_location: spec.storageLocation,
        image_path: '',
        notes: spec.notes,
        barcode: '',
        status: 'active',
        is_demo_data: 1,
        date_added: today,
      },
      today
    )
  );

  const summary = summarizeActiveInventory(enriched);
  assert.equal(summary.total_food_items, 16);
  assert.equal(summary.expired_items, 1);
  assert.equal(summary.expiring_today, 1);
  assert.equal(summary.expiring_tomorrow, 2);
  assert.equal(summary.expiring_within_3_days, 6);
  assert.equal(enriched.filter((i) => i.expiry_status === 'Safe').length, 9);
});

test('expired Best-Before items like Bread are strictly excluded from recipe match and Prioritizes highlights', () => {
  const today = '2026-12-12';
  const expiredBread = enrichFoodItem(
    {
      id: 101,
      user_id: 1,
      name: 'Bread',
      category: 'Bakery',
      quantity: 4,
      unit: 'pieces',
      purchase_date: '2026-12-06',
      expiry_date: '2026-12-11',
      date_type: 'Best-Before',
      storage_location: 'Kitchen shelf',
      image_path: '',
      notes: '',
      barcode: '',
      status: 'active',
      is_demo_data: 1,
      date_added: today,
    },
    today
  );
  const freshSpinach = enrichFoodItem(
    {
      id: 102,
      user_id: 1,
      name: 'Spinach',
      category: 'Vegetables',
      quantity: 250,
      unit: 'grams',
      purchase_date: '2026-12-08',
      expiry_date: today,
      date_type: 'Use-By',
      storage_location: 'Refrigerator',
      image_path: '',
      notes: '',
      barcode: '',
      status: 'active',
      is_demo_data: 1,
      date_added: today,
    },
    today
  );

  const toastRecipe: RecipeRecord = {
    id: 99,
    name: 'Garlic Butter Spinach Toast',
    category: 'Snacks',
    dietary_category: 'Vegetarian',
    cooking_time: 12,
    difficulty: 'Easy',
    servings: 2,
    image_path: '',
    description: 'Toasted bread with garlic spinach',
    instructions: 'Toast and serve.',
    calories_est: 280,
    ingredients: [
      { name: 'Bread', quantity: 4, unit: 'pieces', is_optional: false },
      { name: 'Spinach', quantity: 150, unit: 'grams', is_optional: false },
    ],
  };

  const scored = scoreRecipes({
    recipes: [toastRecipe],
    activeInventory: [expiredBread, freshSpinach],
    userDiet: 'Any',
    favoriteIds: new Set<number>(),
  });

  assert.equal(scored.length, 1);
  assert.equal(scored[0].ingredient_match_pct, 50);
  assert.deepEqual(scored[0].available_ingredients.map((a) => a.ingredient_name), ['Spinach']);
  assert.deepEqual(scored[0].missing_ingredients.map((m) => m.ingredient_name), ['Bread']);
  assert.deepEqual(scored[0].urgent_ingredients.map((u) => u.ingredient_name), ['Spinach']);
  assert.ok(scored[0].urgent_ingredients.every((u) => u.days_remaining >= 0));
});

test('standalone localStore & apiFetch fallback seed 16 groceries and 65 recipes without a backend', async () => {
  const { apiFetch, isStandaloneLocalMode, resetApiModeForTests } = await import('./api');
  const { resetStandaloneStorageForTests } = await import('./localStore');

  resetStandaloneStorageForTests();
  resetApiModeForTests(false);

  // Simulate static SPA host returning 200 text/html index.html for /api/auth/session
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('<!doctype html><html><body>SPA</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    })) as typeof fetch;

  try {
    const session = await apiFetch<{
      authenticated: boolean;
      user: { full_name: string };
      unread_notifications: number;
    }>('/api/auth/session');
    assert.equal(session.authenticated, true);
    assert.equal(session.user.full_name, 'My Kitchen');
    assert.equal(isStandaloneLocalMode(), true);

    const dash = await apiFetch<{
      kpis: { total_food_items: number; expired_items: number; expiring_today: number };
      active_items: Array<{ name: string }>;
    }>('/api/dashboard');
    assert.equal(dash.kpis.total_food_items, 16);
    assert.equal(dash.active_items.length, 16);

    const recResp = await apiFetch<{ recipes: Array<{ id: number; name: string }> }>('/api/recipes');
    assert.equal(recResp.recipes.length, 65);

    // Clear inventory persists cleanly across subsequent calls
    await apiFetch('/api/inventory/clear', { method: 'POST' });
    const afterClear = await apiFetch<{ items: unknown[] }>('/api/inventory');
    assert.equal(afterClear.items.length, 0);

    // Load sample groceries restores all 16 items
    await apiFetch('/api/inventory/import-sample', { method: 'POST' });
    const afterImport = await apiFetch<{ items: unknown[] }>('/api/inventory');
    assert.equal(afterImport.items.length, 16);

    // Validation error still rejects bad dates
    await assert.rejects(
      () =>
        apiFetch('/api/inventory', {
          method: 'POST',
          body: JSON.stringify({
            name: 'Fresh Mango',
            category: 'Fruits',
            quantity: 2,
            unit: 'pieces',
            purchase_date: '2026-12-12',
            expiry_date: '2026-12-10',
            storage_location: 'Refrigerator',
            date_type: 'Use-By',
          }),
        }),
      /Expiry date cannot be earlier/
    );
  } finally {
    globalThis.fetch = originalFetch;
    resetApiModeForTests(false);
    resetStandaloneStorageForTests();
  }
});
