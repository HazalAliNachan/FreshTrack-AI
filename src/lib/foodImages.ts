/**
 * FreshTrack AI - Name-Matched Food & Recipe Image Resolver
 * Ensures every recipe and pantry food item displays a distinct, name-matched
 * image or bespoke SVG artwork rather than repeating a generic fallback image.
 */

export function resolveAssetBaseUrl(relPath: string): string {
  const clean = (relPath || '').replace(/^\/+/, '');
  if (!clean) return '';
  const base =
    (typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
    '/';
  if (base === './') {
    return `./${clean}`;
  }
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${clean}`;
}

const RAW_RECIPE_PHOTO_MAP: Record<string, string> = {
  'kanda batata poha': 'src/assets/images/indian_breakfast_spread_1796991358533.jpg',
  'homestyle palak paneer': 'src/assets/images/paneer_curry_bowl_1796991358831.jpg',
  'roasted carrot & chickpea buddha bowl': 'src/assets/images/vegan_grain_bowl_1796991360617.jpg',
  'apple cinnamon yogurt parfait': 'src/assets/images/healthy_fruit_dessert_1796991360568.jpg',
  'egg & spinach omelette wrap': 'src/assets/images/omelette_wrap_1797077751606.jpg',
  'garlic butter spinach toast': 'src/assets/images/garlic_spinach_toast_1797077751660.jpg',
  'south indian curd rice': 'src/assets/images/south_indian_curd_rice_1797077754344.jpg',
  'green banana spinach smoothie bowl': 'src/assets/images/green_smoothie_bowl_1797077754856.jpg',
  'steamed vegetable & egg protein plate': 'src/assets/images/veg_egg_protein_plate_1797077753633.jpg',
  'high-protein spinach & paneer power bowl': 'src/assets/images/paneer_power_bowl_1797077753819.jpg',
};

export const EXACT_RECIPE_PHOTO_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(RAW_RECIPE_PHOTO_MAP).map(([k, v]) => [k, resolveAssetBaseUrl(v)])
);

const RAW_PYTHON_ASSET_MAP: Record<string, string> = {
  'assets/images/hero_fresh_kitchen.jpg': 'src/assets/images/hero_fresh_kitchen_1796991359826.jpg',
  'assets/images/indian_breakfast_spread.jpg': 'src/assets/images/indian_breakfast_spread_1796991358533.jpg',
  'assets/images/paneer_curry_bowl.jpg': 'src/assets/images/paneer_curry_bowl_1796991358831.jpg',
  'assets/images/vegan_grain_bowl.jpg': 'src/assets/images/vegan_grain_bowl_1796991360617.jpg',
  'assets/images/healthy_fruit_dessert.jpg': 'src/assets/images/healthy_fruit_dessert_1796991360568.jpg',
  'assets/images/omelette_wrap.jpg': 'src/assets/images/omelette_wrap_1797077751606.jpg',
  'assets/images/garlic_spinach_toast.jpg': 'src/assets/images/garlic_spinach_toast_1797077751660.jpg',
  'assets/images/south_indian_curd_rice.jpg': 'src/assets/images/south_indian_curd_rice_1797077754344.jpg',
  'assets/images/green_smoothie_bowl.jpg': 'src/assets/images/green_smoothie_bowl_1797077754856.jpg',
  'assets/images/veg_egg_protein_plate.jpg': 'src/assets/images/veg_egg_protein_plate_1797077753633.jpg',
  'assets/images/paneer_power_bowl.jpg': 'src/assets/images/paneer_power_bowl_1797077753819.jpg',
};

export const PYTHON_ASSET_URL_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(RAW_PYTHON_ASSET_MAP).map(([k, v]) => [k, resolveAssetBaseUrl(v)])
);

export const KNOWN_FOOD_SLUGS: Record<string, string> = {
  bread: 'bread',
  spinach: 'spinach',
  paneer: 'paneer',
  bananas: 'bananas',
  banana: 'bananas',
  milk: 'milk',
  tomatoes: 'tomatoes',
  tomato: 'tomatoes',
  eggs: 'eggs',
  egg: 'eggs',
  carrots: 'carrots',
  carrot: 'carrots',
  apples: 'apples',
  apple: 'apples',
  yogurt: 'yogurt',
  curd: 'yogurt',
  dahi: 'yogurt',
  potatoes: 'potatoes',
  potato: 'potatoes',
  onions: 'onions',
  onion: 'onions',
  garlic: 'garlic',
  rice: 'rice',
  oats: 'oats',
  chickpeas: 'chickpeas',
  chickpea: 'chickpeas',
  lentils: 'lentils',
  lentil: 'lentils',
  'green peas': 'green_peas',
  peas: 'green_peas',
  chicken: 'chicken',
  fish: 'fish',
  pasta: 'pasta',
  cheese: 'cheese',
  butter: 'butter',
  lemon: 'lemon',
  'bell peppers': 'bell_peppers',
  cauliflower: 'cauliflower',
  strawberries: 'berries',
  berries: 'berries',
  blueberries: 'berries',
  avocado: 'avocado',
  mango: 'mango',
  salmon: 'fish',
  broccoli: 'broccoli',
};

export function slugifyFoodName(name: string): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'dish';
}

export function mapAssetUrl(rel: string): string {
  const cleaned = (rel || '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('data:') || cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    return cleaned;
  }
  if (cleaned.startsWith('/src/assets/')) {
    return resolveAssetBaseUrl(cleaned.slice(1));
  }
  if (cleaned.startsWith('./src/assets/') || cleaned.startsWith('/')) {
    return cleaned;
  }
  if (PYTHON_ASSET_URL_MAP[cleaned]) {
    return PYTHON_ASSET_URL_MAP[cleaned];
  }
  if (cleaned.startsWith('assets/images/')) {
    return resolveAssetBaseUrl(`src/${cleaned}`);
  }
  return cleaned;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function escapeXmlAttr(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function encodeSvgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function pickTablePalette(seed: number): [string, string, string, string] {
  const palettes: Array<[string, string, string, string]> = [
    ['#F5F1E8', '#EAE3D4', '#FFFFFF', '#DFD6C5'],
    ['#EEF3EC', '#DFE8DC', '#FAFDF9', '#CBD6C7'],
    ['#F4EFE8', '#E6DDD0', '#FFFDF9', '#D7CBBA'],
    ['#EDF1F0', '#DFE6E4', '#FFFFFF', '#C9D3D0'],
    ['#F7F2E7', '#ECE2CD', '#FFFEFA', '#DDD0B6'],
    ['#F1EFEA', '#E2DFD7', '#FCFCFA', '#CFCAC0'],
  ];
  return palettes[seed % palettes.length];
}

function drawIngredientGarnish(ing: string, cx: number, cy: number, angle: number, seed: number): string {
  const k = ing.toLowerCase();
  if (k.includes('spinach') || k.includes('palak') || k.includes('herb') || k.includes('basil')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><path d="M0,-14 C10,-12 14,0 0,15 C-14,0 -10,-12 0,-14 Z" fill="#2E7D47" stroke="#1E5B31" stroke-width="1"/><path d="M0,-10 L0,13" stroke="#76C288" stroke-width="1.2" opacity="0.7"/></g>`;
  }
  if (k.includes('tomato') || k.includes('rasam') || k.includes('shakshuka')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><circle r="11" fill="#D93829" stroke="#A62115" stroke-width="1.2"/><circle cx="-3" cy="-2" r="2.2" fill="#FCD34D" opacity="0.85"/><circle cx="3" cy="2" r="2" fill="#FCD34D" opacity="0.85"/></g>`;
  }
  if (k.includes('paneer') || k.includes('cheese') || k.includes('tofu')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><rect x="-11" y="-9" width="22" height="18" rx="3.5" fill="#FBF6E8" stroke="#C79A52" stroke-width="1.5"/></g>`;
  }
  if (k.includes('carrot') || k.includes('gajar')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><circle r="10" fill="#F97316" stroke="#C2410C" stroke-width="1.2"/><circle r="4" fill="#FDBA74" opacity="0.85"/></g>`;
  }
  if (k.includes('egg') || k.includes('omelette') || k.includes('bhurji')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><ellipse rx="14" ry="11" fill="#FFFDF7" stroke="#E5DEC9" stroke-width="1.2"/><circle cx="1" cy="0" r="6.2" fill="#F59E0B"/></g>`;
  }
  if (k.includes('banana')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><circle r="10.5" fill="#FDE68A" stroke="#D97706" stroke-width="1.2"/><circle r="7.5" fill="#FEF3C7"/></g>`;
  }
  if (k.includes('apple')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><path d="M-12,4 C-6,-10 6,-10 12,4 Z" fill="#FEF9EB" stroke="#DC2626" stroke-width="2.2"/></g>`;
  }
  if (k.includes('potato') || k.includes('aloo')) {
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><rect x="-10" y="-8" width="20" height="16" rx="5" fill="#F3C774" stroke="#B7791F" stroke-width="1.3"/></g>`;
  }
  if (k.includes('chickpea') || k.includes('chana') || k.includes('pea') || k.includes('bean') || k.includes('rajma')) {
    const fill = k.includes('rajma') || k.includes('kidney') ? '#881337' : k.includes('pea') ? '#3F8F46' : '#D8A657';
    return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><ellipse rx="7.5" ry="6" fill="${fill}"/></g>`;
  }
  return `<g transform="translate(${cx.toFixed(1)},${cy.toFixed(1)}) rotate(${angle.toFixed(1)})"><circle r="${4 + (seed % 3)}" fill="#4A8B82" opacity="0.85"/></g>`;
}

export function generateRecipeSvgDataUri(recipe: {
  name: string;
  category?: string;
  ingredients?: Array<{ name: string }>;
}): string {
  const ingNames = (recipe.ingredients ?? []).map((i) => i.name);
  const seed = hashSeed(`${recipe.name}|${recipe.category || ''}|${ingNames.join(',')}`);
  const [bg1, bg2, plateCol, rimCol] = pickTablePalette(seed);
  const nLow = recipe.name.toLowerCase();
  const ings = ingNames.length > 0 ? ingNames : ['Spinach', 'Tomatoes', 'Onions'];

  let sauceMain = '#C97D32';
  let sauceHi = '#E6A353';
  if (nLow.includes('spinach') || nLow.includes('palak') || nLow.includes('green')) {
    sauceMain = '#2F6F44';
    sauceHi = '#499B62';
  } else if (nLow.includes('tomato') || nLow.includes('shakshuka') || nLow.includes('rajma')) {
    sauceMain = '#C53A26';
    sauceHi = '#E3644B';
  } else if (nLow.includes('dal') || nLow.includes('lentil') || nLow.includes('khichdi') || nLow.includes('oats')) {
    sauceMain = '#D9922B';
    sauceHi = '#F2BE54';
  } else if (nLow.includes('carrot') || nLow.includes('halwa')) {
    sauceMain = '#D95F18';
    sauceHi = '#F98B38';
  } else if (nLow.includes('kheer') || nLow.includes('milk') || nLow.includes('curd')) {
    sauceMain = '#F7F1E3';
    sauceHi = '#FFFDF8';
  }

  const garnishes: string[] = [];
  const count = Math.max(8, Math.min(14, ings.length * 2 + 4));
  for (let i = 0; i < count; i += 1) {
    const ang = (i * 137.5 + (seed % 60)) % 360;
    const rad = 38 + ((i * 23 + seed) % 66);
    const gx = 400 + Math.cos((ang * Math.PI) / 180) * rad * 1.15;
    const gy = 252 + Math.sin((ang * Math.PI) / 180) * rad * 0.72;
    garnishes.push(drawIngredientGarnish(ings[i % ings.length], gx, gy, (ang + i * 25) % 360, seed + i));
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500" role="img" aria-label="${escapeXmlAttr(recipe.name)}">
    <defs><linearGradient id="rb-${seed}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="800" height="500" fill="url(#rb-${seed})"/>
    <ellipse cx="400" cy="268" rx="188" ry="148" fill="#000000" opacity="0.09"/>
    <circle cx="400" cy="252" r="170" fill="${plateCol}" stroke="${rimCol}" stroke-width="5"/>
    <circle cx="400" cy="252" r="138" fill="${sauceMain}" opacity="0.88"/>
    <ellipse cx="388" cy="240" rx="95" ry="74" fill="${sauceHi}" opacity="0.45"/>
    ${garnishes.join('')}
  </svg>`;
  return encodeSvgDataUri(svg);
}

export function generateFoodSvgDataUri(name: string, category = ''): string {
  const seed = hashSeed(`${name}|${category}`);
  const [bg1, bg2] = pickTablePalette(seed);
  const n = (name || '').trim().toLowerCase();
  const cat = (category || '').trim().toLowerCase();

  let art = '';
  if (n.includes('berr') || n.includes('strawberr') || n.includes('blueberr')) {
    const bCol = n.includes('blue') ? '#2563EB' : '#E11D48';
    const bStr = n.includes('blue') ? '#1E3A8A' : '#881337';
    art = `<ellipse cx="200" cy="300" rx="102" ry="22" fill="#000000" opacity="0.09"/><circle cx="154" cy="236" r="40" fill="${bCol}" stroke="${bStr}" stroke-width="4"/><circle cx="242" cy="236" r="40" fill="${bCol}" stroke="${bStr}" stroke-width="4"/><circle cx="198" cy="184" r="42" fill="${bCol}" stroke="${bStr}" stroke-width="4"/><path d="M180,142 L198,126 L216,142" fill="#22C55E" stroke="#15803D" stroke-width="3"/>`;
  } else if (n.includes('avocado')) {
    art = `<ellipse cx="200" cy="308" rx="92" ry="22" fill="#000000" opacity="0.09"/><path d="M200,112 C236,112 268,186 268,238 C268,278 238,300 200,300 C162,300 132,278 132,238 C132,186 164,112 200,112 Z" fill="#166534" stroke="#14532D" stroke-width="4"/><path d="M200,126 C228,126 254,190 254,236 C254,268 230,286 200,286 C170,286 146,268 146,236 C146,190 172,126 200,126 Z" fill="#BEF264"/><circle cx="200" cy="238" r="30" fill="#78350F" stroke="#451A03" stroke-width="3"/>`;
  } else if (n.includes('mango') || n.includes('orange') || n.includes('lemon')) {
    const cFill = n.includes('lemon') ? '#FACC15' : n.includes('orange') ? '#FB923C' : '#F59E0B';
    const cStr = n.includes('lemon') ? '#CA8A04' : '#C2410C';
    art = `<ellipse cx="200" cy="296" rx="95" ry="22" fill="#000000" opacity="0.09"/><ellipse cx="200" cy="212" rx="82" ry="64" fill="${cFill}" stroke="${cStr}" stroke-width="4"/><path d="M200,148 C218,128 242,136 226,156 Z" fill="#22C55E" stroke="#15803D" stroke-width="3"/>`;
  } else if (n.includes('salmon') || n.includes('fish') || cat === 'seafood') {
    art = `<ellipse cx="200" cy="292" rx="115" ry="22" fill="#000000" opacity="0.09"/><path d="M112,188 Q205,146 288,186 L278,248 Q200,278 112,240 Z" fill="#F08A6C" stroke="#B44D31" stroke-width="4"/><path d="M148,175 L154,244 M192,168 L198,252 M238,174 L242,248" stroke="#FFE6DE" stroke-width="5" opacity="0.7"/>`;
  } else if (n.includes('broccoli') || n.includes('spinach') || cat === 'vegetables') {
    art = `<ellipse cx="200" cy="306" rx="92" ry="22" fill="#000000" opacity="0.09"/><path d="M178,215 L222,215 L212,292 L188,292 Z" fill="#65A30D" stroke="#365314" stroke-width="4"/><circle cx="152" cy="196" r="42" fill="#16A34A" stroke="#14532D" stroke-width="4"/><circle cx="248" cy="196" r="42" fill="#16A34A" stroke="#14532D" stroke-width="4"/><circle cx="200" cy="162" r="48" fill="#22C55E" stroke="#14532D" stroke-width="4"/>`;
  } else if (n.includes('cheese') || n.includes('butter') || cat === 'dairy') {
    art = `<ellipse cx="200" cy="296" rx="105" ry="22" fill="#000000" opacity="0.09"/><path d="M112,244 L288,244 L288,186 L192,146 L112,186 Z" fill="#FDE047" stroke="#CA8A04" stroke-width="4"/><circle cx="176" cy="210" r="12" fill="#FEF08A"/><circle cx="232" cy="218" r="9" fill="#FEF08A"/>`;
  } else {
    const accentMap: Record<string, [string, string]> = {
      fruits: ['#E11D48', '#881337'],
      vegetables: ['#2E8B57', '#14532D'],
      dairy: ['#F5E6C8', '#B48A4E'],
      grains: ['#D9A441', '#92621A'],
      bakery: ['#C97D32', '#7C4412'],
      meat: ['#DC6B54', '#9A3412'],
      beverages: ['#0D9488', '#134E4A'],
      'frozen food': ['#38BDF8', '#0369A1'],
    };
    const [fill, stroke] = accentMap[cat] ?? ['#4A8B82', '#183B37'];
    const hueShift = (seed % 32) - 16;
    art = `<ellipse cx="200" cy="298" rx="92" ry="22" fill="#000000" opacity="0.09"/><circle cx="200" cy="214" r="96" fill="#FFFFFF" stroke="#DDE3DF" stroke-width="4"/><g transform="translate(200,214) rotate(${hueShift})"><circle r="54" fill="${fill}" stroke="${stroke}" stroke-width="4"/><path d="M0,-54 C18,-76 40,-66 24,-46 Z" fill="#92DE64" stroke="#183B37" stroke-width="3"/></g>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400" role="img" aria-label="${escapeXmlAttr(name)}">
    <defs><linearGradient id="fb-${seed}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient></defs>
    <rect width="400" height="400" fill="url(#fb-${seed})"/>
    ${art}
  </svg>`;
  return encodeSvgDataUri(svg);
}

export function resolveRecipeImageUrl(recipe: {
  name: string;
  category?: string;
  image_path?: string | null;
  ingredients?: Array<{ name: string }>;
}): string {
  const exact = EXACT_RECIPE_PHOTO_MAP[(recipe.name || '').trim().toLowerCase()];
  if (exact) return exact;

  const mapped = mapAssetUrl(recipe.image_path || '');
  // Never allow legacy over-broad shared JPG paths on recipes that don't match them
  if (
    mapped &&
    (mapped.startsWith('data:') || mapped.includes('/recipes/'))
  ) {
    return mapped;
  }

  return generateRecipeSvgDataUri(recipe);
}

export function resolveFoodImageUrl(item: {
  name: string;
  category?: string;
  image_path?: string | null;
}): string {
  const mapped = mapAssetUrl(item.image_path || '');
  if (mapped) return mapped;

  const key = (item.name || '').trim().toLowerCase();
  const knownSlug = KNOWN_FOOD_SLUGS[key];
  if (knownSlug) {
    return resolveAssetBaseUrl(`src/assets/images/foods/${knownSlug}.svg`);
  }
  return generateFoodSvgDataUri(item.name, item.category || '');
}
