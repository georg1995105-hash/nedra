export const OLD_WIDTH = 63;
export const OLD_HEIGHT = 301;
export const WIDTH = 189;
export const X_OFFSET = (WIDTH - OLD_WIDTH) / 2;
export const LEGACY_BOTTOM = 180;
export const HEIGHT = 601;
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
  chromite: { name: 'Хромитовый сланец', en: 'Chromite Schist', drill: 9, time: .98, energy: 7.1, wear: 3.85, color: '#4b605b', material: 'shale' },
  amphibolite: { name: 'Амфиболит', en: 'Amphibolite', drill: 10, time: 1.05, energy: 7.8, wear: 4.15, color: '#53656b', material: 'basalt' },
  pyroxene: { name: 'Пироксенит', en: 'Pyroxenite', drill: 11, time: 1.12, energy: 8.6, wear: 4.5, color: '#786252', material: 'granite' },
  abyss: { name: 'Глубинный массив', en: 'Deep Massif', drill: 12, time: 1.2, energy: 9.5, wear: 4.9, color: '#4d384d', material: 'obsidian' },
});

export const ORES = Object.freeze({
  coal: { name: 'Уголь', en: 'Coal', value: 5, color: '#a09b92' },
  copper: { name: 'Медь', en: 'Copper', value: 12, color: '#e98955' },
  silver: { name: 'Серебро', en: 'Silver', value: 23, color: '#c4dbe8' },
  gold: { name: 'Золото', en: 'Gold', value: 39, color: '#ffc34c' },
  ruby: { name: 'Рубин', en: 'Ruby', value: 65, color: '#e6757a' },
  emerald: { name: 'Изумруд', en: 'Emerald', value: 95, color: '#73e0ac' },
  diamond: { name: 'Алмаз', en: 'Diamond', value: 145, color: '#9ee5ec' },
  iridium: { name: 'Иридий', en: 'Iridium', value: 240, color: '#9caab7' },
  benitoite: { name: 'Бенитоит', en: 'Benitoite', value: 315, color: '#6283fa' },
  sulfur: { name: 'Самородная сера', en: 'Native Sulfur', value: 390, color: '#dce956' },
  rhodium: { name: 'Родий', en: 'Rhodium', value: 610, color: '#e4ddd0' },
  tungsten: { name: 'Вольфрамит', en: 'Wolframite', value: 670, color: '#87918d' },
  platinum: { name: 'Платина', en: 'Platinum', value: 880, color: '#cad1dc' },
  palladium: { name: 'Палладий', en: 'Palladium', value: 1120, color: '#d5c7b5' },
  opal: { name: 'Чёрный опал', en: 'Black Opal', value: 1550, color: '#70c8b8' },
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
  { id: 'eclogite', name: 'Эклогитовая бездна', en: 'Eclogite Abyss', from: 258, to: OLD_HEIGHT - 1, color: '#aa94aa', rock: 'eclogite', secondary: 'peridotite', ores: ['benitoite', 'sulfur', 'iridium', 'rhodium'] },
  { id: 'chromite', name: 'Хромитовые пещеры', en: 'Chromite Caverns', from: 301, to: 369, color: '#8ab5a5', rock: 'chromite', secondary: 'eclogite', ores: ['iridium','tungsten','rhodium','platinum'] },
  { id: 'amphibolite', name: 'Амфиболитовые галереи', en: 'Amphibolite Galleries', from: 370, to: 445, color: '#87a5b9', rock: 'amphibolite', secondary: 'chromite', ores: ['diamond','tungsten','platinum','palladium'] },
  { id: 'pyroxene', name: 'Пироксенитовый лабиринт', en: 'Pyroxenite Maze', from: 446, to: 524, color: '#c3a180', rock: 'pyroxene', secondary: 'amphibolite', ores: ['emerald','platinum','palladium','opal'] },
  { id: 'abyss', name: 'Глубинный горизонт', en: 'Deep Horizon', from: 525, to: HEIGHT - 1, color: '#ba95b2', rock: 'abyss', secondary: 'pyroxene', ores: ['benitoite','palladium','rhodium','opal'] },
]);

const AIR = Object.freeze({ rock: 'air', ore: null, richness: 0 });
const WORLD_CACHE = new Map();
const WATER_CACHE = new Map();
const FLOOD_CACHE = new WeakMap();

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
  x -= X_OFFSET;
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

// New deep strata contain isolated enriched pockets. The original 720 m,
 // central route, ore identity and cave layout stay byte-for-byte unchanged.
function enrichedPocket(seed, x, y, biome) {
  if (y <= LEGACY_BOTTOM || y === biome.from || y === OLD_HEIGHT - 1 || y === HEIGHT - 1 || Math.abs(x - HUB_X) < 4) return 0;
  x -= X_OFFSET;
  const px = Math.floor(x / 8), py = Math.floor(y / 7);
  if (noise(seed, px, py, 41) < .78) return 0;
  const cx = px * 8 + 2 + noise(seed, px, py, 42) * 4;
  const cy = py * 7 + 2 + noise(seed, px, py, 43) * 3;
  const dx = (x - cx) / 2.7, dy = (y - cy) / 2.35;
  if (dx * dx + dy * dy > 1) return 0;
  return noise(seed, x, y, 44) > .64 ? 4 : 3;
}

function deposit(seed, x, y, biome) {
  const originalX = x; x -= X_OFFSET;
  const patchX = Math.floor((x + Math.floor(y / 3)) / 5);
  const patchY = Math.floor((y + (x % 3)) / 4);
  const vein = noise(seed, patchX, patchY, 20);
  const scatter = noise(seed, x, y, 21);
  if (scatter < (vein > 0.76 ? 0.53 : 0.12)) {
    const grade = noise(seed, patchX, patchY, 22) * 0.72 + noise(seed, x, y, 23) * 0.28;
    const index = grade < 0.38 ? 0 : grade < 0.70 ? 1 : grade < 0.88 ? 2 : 3;
    return {
      ore: biome.ores[Math.min(index, biome.ores.length - 1)],
      richness: enrichedPocket(seed, originalX, y, biome) || (noise(seed, x, y, 24) > 0.79 ? 2 : 1),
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
  if (x === HUB_X && y === OLD_HEIGHT - 1) return { ore: 'rhodium', richness: 3 };
  if (x === HUB_X && y === HEIGHT - 1) return { ore: 'opal', richness: 3 };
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
      const rock = !gate && noise(seed, x-X_OFFSET, y, 30) < 0.32 ? biome.secondary : biome.rock;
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

// Seeded original reservoir volume. This is the only source of water.
function initialWaterAt(state,x,y) {
  if (!isValidTile(x,y) || y<12 || (y>218 && (y<OLD_HEIGHT || y>445))) return false;
  if (tileAt({seed:state.seed},x,y).rock !== 'air') return false;
  let cache=WATER_CACHE.get(state.seed);
  if (!cache) {
    if (WATER_CACHE.size>=2) WATER_CACHE.delete(WATER_CACHE.keys().next().value);
    cache=new Map(); WATER_CACHE.set(state.seed,cache);
  }
  const index=tileIndex(x,y);
  if (cache.has(index)) return cache.get(index);
  x -= X_OFFSET;
  const section=Math.floor(y/8), sector=Math.floor(x/12);
  let wet=false;
  for(let sy=section-1;sy<=section+1&&!wet;sy++) {
    for(let sx=sector-1;sx<=sector+1&&!wet;sx++) {
      if(noise(state.seed,sx,sy,11)<.48 || noise(state.seed,sx,sy,55)<.55) continue;
      const cx=sx*12+3+noise(state.seed,sx,sy,12)*6;
      const cy=sy*8+2+noise(state.seed,sx,sy,13)*5;
      const radius=3.5+noise(state.seed,sx,sy,14)*3.8;
      const tilt=noise(state.seed,sx,sy,15)-.5;
      // Leave the main shaft and all established upgrade gates unaffected.
      if(Math.abs(cx-(HUB_X-X_OFFSET))<radius+2 || y<Math.ceil(cy+.35)) continue;
      const dx=(x-cx)/radius,dy=(y-cy+tilt*(x-cx))/(1.5+noise(state.seed,sx,sy,16)*2.9);
      wet=dx*dx+dy*dy<.83+noise(state.seed,x,y,17)*.23;
    }
  }
  cache.set(index,wet);
  return wet;
}

// A component stores row counts instead of rewriting every water depth after
// each new block. Excavation merges adjacent components; the common waterline
// is recomputed from total volume, preserving conservation and avoiding O(n²)
// rescans in a large, long-running mine.
function floodMemo(state){
  let memo=FLOOD_CACHE.get(state);
  if(!memo){memo=new Map();FLOOD_CACHE.set(state,memo);}
  return memo;
}
function addCell(memo,component,index){
  if(component.cells.has(index))return;
  component.cells.add(index);memo.set(index,component);
  const y=Math.floor(index/WIDTH);
  component.rows.set(y,(component.rows.get(y)??0)+1);
}
function mergeComponents(memo,a,b){
  if(a===b)return a;
  if(a.cells.size<b.cells.size)[a,b]=[b,a];
  for(const index of b.cells)addCell(memo,a,index);
  a.volume+=b.volume;a.levels=null;
  return a;
}
function openComponent(state,x,y,memo){
  const start=tileIndex(x,y);
  if(memo.has(start))return memo.get(start);
  const queue=[start],seen=new Set(queue),touching=new Set();
  let component={cells:new Set(),rows:new Map(),volume:0,levels:null};
  for(let head=0;head<queue.length;head++){
    const index=queue[head],cx=index%WIDTH,cy=Math.floor(index/WIDTH);
    const known=memo.get(index);
    if(known){touching.add(known);continue;}
    addCell(memo,component,index);
    if(initialWaterAt(state,cx,cy))component.volume++;
    for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
      const nx=cx+dx,ny=cy+dy;
      if(ny===0||!isValidTile(nx,ny)||tileAt(state,nx,ny).rock!=='air')continue;
      const next=tileIndex(nx,ny);
      if(!seen.has(next)){seen.add(next);queue.push(next);}
    }
  }
  for(const neighbor of touching)if(neighbor!==component)component=mergeComponents(memo,component,neighbor);
  return component;
}
export function invalidateWater(state,x,y) {
  const memo=FLOOD_CACHE.get(state);
  if(!memo)return;
  if(!isValidTile(x,y)){FLOOD_CACHE.delete(state);return;}
  if(y>0)openComponent(state,x,y,memo);
}
export function waterDepthAt(state,x,y) {
  if(!isValidTile(x,y)||y===0||tileAt(state,x,y).rock!=='air')return 0;
  const component=openComponent(state,x,y,floodMemo(state));
  if(component.volume===0)return 0;
  if(!component.levels){
    const levels=new Map();let volume=component.volume;
    for(const row of [...component.rows.keys()].sort((a,b)=>b-a)){
      const count=component.rows.get(row);
      levels.set(row,Math.min(1,volume/count));volume=Math.max(0,volume-count);
      if(!volume)break;
    }
    component.levels=levels;
  }
  return component.levels.get(y)??0;
}
export function waterAt(state,x,y){return waterDepthAt(state,x,y)>.35;}
