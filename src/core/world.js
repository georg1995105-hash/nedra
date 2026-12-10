export const WIDTH = 63;
export const LEGACY_BOTTOM = 180;
export const HEIGHT = 301;
export const HUB_X = Math.floor(WIDTH / 2);

export const ROCKS = Object.freeze({
  air: { name: 'Пустота', en: 'Open ground', drill: 0, time: 0.19, energy: 0.48, wear: 0, color: '#26231f' },
  loam: { name: 'Суглинок', en: 'Loam', drill: 1, time: 0.29, energy: 1.65, wear: 0.45, color: '#684735' },
  shale: { name: 'Сланец', en: 'Shale', drill: 1, time: 0.40, energy: 2.15, wear: 0.75, color: '#535657' },
  granite: { name: 'Гранит', en: 'Granite', drill: 2, time: 0.49, energy: 2.65, wear: 1.05, color: '#655c59' },
  basalt: { name: 'Базальт', en: 'Basalt', drill: 3, time: 0.57, energy: 3.30, wear: 1.60, color: '#414248' },
  obsidian: { name: 'Обсидиан', en: 'Obsidian', drill: 4, time: 0.67, energy: 4.05, wear: 2.05, color: '#433548' },
  crystal: { name: 'Кварцит', en: 'Quartzite', drill: 5, time: 0.74, energy: 4.70, wear: 2.65, color: '#395957' },
  gneiss: { name: 'Гнейс', en: 'Gneiss', drill: 6, time: 0.79, energy: 5.20, wear: 2.90, color: '#746153', material: 'granite' },
  peridotite: { name: 'Перидотит', en: 'Peridotite', drill: 7, time: 0.85, energy: 5.75, wear: 3.20, color: '#59634a', material: 'basalt' },
  eclogite: { name: 'Эклогит', en: 'Eclogite', drill: 8, time: 0.91, energy: 6.35, wear: 3.55, color: '#545067', material: 'obsidian' },
});

export const ORES = Object.freeze({
  coal: { name: 'Уголь', en: 'Coal', value: 5, color: '#a09b92' },
  copper: { name: 'Медь', en: 'Copper', value: 12, color: '#e98955' },
  silver: { name: 'Серебро', en: 'Silver', value: 23, color: '#c4dbe8' },
  gold: { name: 'Золото', en: 'Gold', value: 39, color: '#ffc34c' },
  ruby: { name: 'Рубин', en: 'Ruby', value: 65, color: '#e6757a' },
  emerald: { name: 'Изумруд', en: 'Emerald', value: 95, color: '#73e0ac' },
  diamond: { name: 'Алмаз', en: 'Diamond', value: 145, color: '#9ee5ec' },
  iridium: { name: 'Иридий', en: 'Iridium', value: 240, color: '#d3b9fa' },
  benitoite: { name: 'Бенитоит', en: 'Benitoite', value: 315, color: '#6283fa' },
  sulfur: { name: 'Самородная сера', en: 'Native Sulfur', value: 390, color: '#dce956' },
  rhodium: { name: 'Родий', en: 'Rhodium', value: 610, color: '#f49bd6' },
});

export const LEGACY_ORES = Object.freeze(['coal', 'copper', 'silver', 'gold', 'ruby', 'emerald', 'diamond', 'iridium']);

export const BIOMES = Object.freeze([
  { id: 'foothills', name: 'Предгорье', en: 'Foothills', from: 0, to: 17, color: '#9d7553', rock: 'loam', secondary: 'shale', ores: ['coal', 'copper', 'silver'] },
  { id: 'granite', name: 'Гранитный пояс', en: 'Granite Belt', from: 18, to: 43, color: '#7d8886', rock: 'granite', secondary: 'shale', ores: ['copper', 'silver', 'gold', 'ruby'] },
  { id: 'basalt', name: 'Базальтовые залы', en: 'Basalt Halls', from: 44, to: 77, color: '#a67b61', rock: 'basalt', secondary: 'granite', ores: ['silver', 'gold', 'ruby', 'emerald'] },
  { id: 'rift', name: 'Чёрный разлом', en: 'Black Rift', from: 78, to: 119, color: '#a286a1', rock: 'obsidian', secondary: 'basalt', ores: ['gold', 'ruby', 'emerald', 'diamond'] },
  { id: 'crystal', name: 'Кристаллический щит', en: 'Crystal Shield', from: 120, to: LEGACY_BOTTOM, color: '#76a99b', rock: 'crystal', secondary: 'obsidian', ores: ['ruby', 'emerald', 'diamond', 'iridium'] },
  { id: 'gneiss', name: 'Гнейсовый пояс', en: 'Gneiss Belt', from: 181, to: 218, color: '#ba9472', rock: 'gneiss', secondary: 'crystal', ores: ['diamond', 'benitoite', 'diamond', 'iridium'] },
  { id: 'mantle', name: 'Оливиновая мантия', en: 'Olivine Mantle', from: 219, to: 257, color: '#a7b575', rock: 'peridotite', secondary: 'gneiss', ores: ['benitoite', 'sulfur', 'iridium', 'sulfur'] },
  { id: 'eclogite', name: 'Эклогитовая бездна', en: 'Eclogite Abyss', from: 258, to: HEIGHT - 1, color: '#aa94aa', rock: 'eclogite', secondary: 'peridotite', ores: ['benitoite', 'sulfur', 'iridium', 'rhodium'] },
]);

const AIR = Object.freeze({ rock: 'air', ore: null, richness: 0 });
const WORLD_CACHE = new Map();

export function biomeAt(y) {
  return BIOMES.find(biome => y <= biome.to) ?? BIOMES.at(-1);
}

export function isValidTile(x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;
}

export function tileIndex(x, y) {
  return y * WIDTH + x;
}

function noise(seed, x, y, salt) {
  let bits = seed ^ Math.imul(x + 99, 0x9e3779b1) ^ Math.imul(y + 99, 0x85ebca77) ^ Math.imul(salt, 0xc2b2ae3d);
  bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
}

function chamber(seed, x, y) {
  const section = Math.floor(y / 8);
  const sector = Math.floor(x / 12);
  for (let sy = section - 1; sy <= section + 1; sy++) {
    for (let sx = sector - 1; sx <= sector + 1; sx++) {
      if (noise(seed, sx, sy, 11) < 0.48) continue;
      const cx = sx * 12 + 3 + noise(seed, sx, sy, 12) * 6;
      const cy = sy * 8 + 2 + noise(seed, sx, sy, 13) * 5;
      const radius = 3.5 + noise(seed, sx, sy, 14) * 3.8;
      const tilt = noise(seed, sx, sy, 15) - 0.5;
      const dx = (x - cx) / radius;
      const dy = (y - cy + tilt * (x - cx)) / (1.5 + noise(seed, sx, sy, 16) * 2.9);
      if (dx * dx + dy * dy < 0.83 + noise(seed, x, y, 17) * 0.23) return true;
    }
  }
  return false;
}

function deposit(seed, x, y, biome) {
  const patchX = Math.floor((x + Math.floor(y / 3)) / 5);
  const patchY = Math.floor((y + (x % 3)) / 4);
  const vein = noise(seed, patchX, patchY, 20);
  const scatter = noise(seed, x, y, 21);
  if (scatter < (vein > 0.76 ? 0.53 : 0.12)) {
    const grade = noise(seed, patchX, patchY, 22) * 0.72 + noise(seed, x, y, 23) * 0.28;
    const index = grade < 0.38 ? 0 : grade < 0.70 ? 1 : grade < 0.88 ? 2 : 3;
    return {
      ore: biome.ores[Math.min(index, biome.ores.length - 1)],
      richness: noise(seed, x, y, 24) > 0.79 ? 2 : 1,
    };
  }
  return { ore: null, richness: 0 };
}

function guaranteedDeposit(x, y, biome) {
  if (x === HUB_X) {
    if (y === 2 || y === 4) return { ore: 'copper', richness: 2 };
    if (y === 6 || y === 8) return { ore: 'silver', richness: 2 };
    if (y === 10) return { ore: 'silver', richness: 1 };
  }
  if (x === HUB_X - 1 && y === 3) return { ore: 'coal', richness: 2 };
  if (x === HUB_X + 1 && y === 7) return { ore: 'copper', richness: 2 };
  if (x === HUB_X && y === LEGACY_BOTTOM) return { ore: 'iridium', richness: 3 };
  if (x === HUB_X && y === HEIGHT - 1) return { ore: 'rhodium', richness: 3 };
  if (biome.from > 0 && y > biome.from && Math.abs(x - HUB_X) <= 1) {
    const depth = y - biome.from;
    if (depth % 10 === 2 && x === HUB_X) return { ore: biome.ores[1], richness: 2 };
    if (depth % 10 === 5 && x === HUB_X - 1) return { ore: biome.ores[2], richness: 2 };
    if (depth % 10 === 8 && x === HUB_X + 1) return { ore: biome.ores[3], richness: 2 };
  }
  return null;
}

function generateRow(seed, y) {
  if (y === 0) return Array(WIDTH).fill(AIR);
  const biome = biomeAt(y);
  const gate = y === biome.from;
  const row = [];
  for (let x = 0; x < WIDTH; x++) {
    const guaranteed = guaranteedDeposit(x, y, biome);
    if (!gate && !guaranteed && y >= 5 && chamber(seed, x, y)) {
      row.push(AIR);
    } else {
      const rock = !gate && noise(seed, x, y, 30) < 0.32 ? biome.secondary : biome.rock;
      row.push(Object.freeze({ rock, ...(guaranteed ?? deposit(seed, x, y, biome)) }));
    }
  }
  return row;
}

export function tileAt(state, x, y) {
  if (!isValidTile(x, y) || state.removed?.[tileIndex(x, y)] === true) return AIR;
  if (!WORLD_CACHE.has(state.seed)) {
    if (WORLD_CACHE.size >= 2) WORLD_CACHE.delete(WORLD_CACHE.keys().next().value);
    WORLD_CACHE.set(state.seed, []);
  }
  const rows = WORLD_CACHE.get(state.seed);
  rows[y] ??= generateRow(state.seed, y);
  return rows[y][x];
}
