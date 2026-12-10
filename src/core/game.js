import {visitSite,returnSites,researchBonus} from './expeditions.js';
import { visitContractDepth, returnContract, deliverContract } from './contracts.js';
import { BIOMES, HEIGHT, OLD_HEIGHT, HUB_X, LEGACY_BOTTOM, LEGACY_ORES, ORES, ROCKS, WIDTH, isValidTile, tileAt, tileIndex, waterAt, invalidateWater } from './world.js';

export const METERS_PER_TILE = 4;
export const MAX_LEVEL = 32;
export const LEGACY_RANKS = Object.freeze([1, 2, 4, 6, 8]);

export const UPGRADES = Object.freeze({
  drill: { name: 'Бур', en: 'Drill', cost: [0, 105, 145, 230, 430, 620, 1130, 1620, 1750, 1930, 2150, 2400, 2650, 2920, 3200, 3480, 3780, 4120, 4550, 4950, 12000, 15000, 20000, 26000, 34000, 42000, 52000, 65000, 80000, 95000, 140000, 190000] },
  motor: { name: 'Двигатель', en: 'Motor', cost: [0, 85, 110, 155, 300, 430, 720, 970, 1080, 1200, 1330, 1470, 1650, 1840, 2040, 2250, 2480, 2710, 2970, 3250, 8050, 12050, 17400, 24100, 32150, 41550, 52250, 64300, 80400, 100500, 123950, 150750] },
  battery: { name: 'Аккумулятор', en: 'Battery', cost: [0, 95, 130, 190, 360, 480, 770, 1030, 1140, 1260, 1400, 1560, 1740, 1930, 2130, 2360, 2590, 2840, 3100, 3390, 8400, 12600, 18200, 25200, 33600, 43400, 54600, 67200, 84000, 105000, 129500, 157500] },
  cargo: { name: 'Хранилище', en: 'Hopper', cost: [0, 75, 95, 135, 260, 360, 650, 830, 920, 1020, 1130, 1260, 1400, 1550, 1710, 1880, 2080, 2290, 2510, 2750, 6850, 10250, 14800, 20500, 27350, 35350, 44450, 54700, 68400, 85500, 105450, 128250] },
  scanner: { name: 'Разведка', en: 'Survey', cost: [0, 65, 90, 125, 240, 340, 580, 770, 850, 940, 1050, 1170, 1300, 1440, 1600, 1760, 1940, 2140, 2360, 2600, 6250, 9350, 13500, 18700, 24950, 32250, 40550, 49900, 62400, 78000, 96200, 117000] },
});

export const ACHIEVEMENTS = Object.freeze({
  firstSale: { name: 'Первый контракт', en: 'First Contract', reward: 28 },
  fullHold: { name: 'Полный ковш', en: 'Full Hopper', reward: 35 },
  depth72: { name: 'За гранитным порогом', en: 'Beyond Granite', reward: 55 },
  depth176: { name: 'Базальтовые залы', en: 'Basalt Halls', reward: 120 },
  depth312: { name: 'Кромка разлома', en: 'Rift Edge', reward: 250 },
  depth480: { name: 'Кристаллический щит', en: 'Crystal Shield', reward: 420 },
  deepest: { name: 'Рубеж 720 м', en: 'The 720 m Mark', reward: 1100 },
  archivist: { name: 'Атлас первых слоёв', en: 'Upper Strata Collection', reward: 850 },
  prospector: { name: 'Старатель', en: 'Prospector', reward: 300 },
  depth724: { name: 'Гнейсовый пояс', en: 'Gneiss Belt', reward: 560 },
  depth876: { name: 'Оливиновая мантия', en: 'Olivine Mantle', reward: 720 },
  depth1032: { name: 'Эклогитовая бездна', en: 'Eclogite Abyss', reward: 950 },
  core1200: { name: 'На глубине 1200 м', en: 'Down to 1200 m', reward: 2350 },
  depth1204: { name: 'Хромитовые пещеры', en: 'Chromite Caverns', reward: 3200 },
  depth1480: { name: 'Амфиболитовые галереи', en: 'Amphibolite Galleries', reward: 5000 },
  depth1784: { name: 'Пироксенитовый лабиринт', en: 'Pyroxenite Maze', reward: 7500 },
  depth2100: { name: 'Глубинный горизонт', en: 'Deep Horizon', reward: 10000 },
  horizon2400: { name: 'Рубеж 2400 м', en: 'The 2400 m Mark', reward: 25000 },
  masterCatalog: { name: 'Коллекция до 1200 м', en: '1200 m Collection', reward: 1800 },
  horizonCatalog: { name: 'Полная коллекция', en: 'Complete Collection', reward: 38000 },
});

const REQUIRED_DEPTH = [0, 0, 20, 48, 80, 120, 176, 240, 312, 380, 480, 580, 680, 756, 876, 940, 1000, 1052, 1100, 1160, 1200, 1204, 1352, 1476, 1480, 1652, 1780, 1784, 1960, 2096, 2100, 2352];
const ENERGY = [78, 142, 192, 255, 339, 430, 545, 690, 780, 880, 985, 1090, 1200, 1320, 1450, 1585, 1725, 1880, 2040, 2210, 2450, 2700, 2950, 3220, 3500, 3790, 4100, 4430, 4780, 5150, 5550, 6000];
const HULL = [76, 91, 100, 109, 120, 132, 145, 160, 174, 190, 207, 225, 244, 264, 285, 308, 333, 360, 389, 420, 455, 490, 530, 575, 625, 680, 740, 805, 875, 950, 1030, 1120];
const CAPACITY = [12, 19, 24, 30, 37, 45, 54, 65, 73, 81, 90, 99, 108, 118, 128, 139, 150, 162, 174, 188, 200, 214, 228, 244, 260, 278, 296, 316, 337, 359, 382, 406];
const SCAN_RADIUS = [2, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35];
// The old rank thresholds retain their exact mechanical values.
const DRILL_POWER = [1, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.33, 5.66, 6, 6.33, 6.66, 7, 7.33, 7.66, 8, 8.35, 8.72, 9.12, 9.20, 9.45, 9.66, 10, 10.32, 10.66, 11, 11.32, 11.66, 12, 12.35, 12.75];
export const DRILL_CLASS_RANKS = Object.freeze(BIOMES.map((_, index) => DRILL_POWER.findIndex((power,i) => power >= index + 1 && (index < 8 || i >= 20)) + 1));
const MOTOR_TUNING = [0, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.32, 4.63, 4.98, 5.33, 5.67, 6, 6.34, 6.67, 7, 7.28, 7.58, 7.9, 8.10, 8.30, 8.50, 8.70, 8.90, 9.10, 9.30, 9.50, 9.70, 9.90, 10.10, 10.30];
const DEPTH_ACHIEVEMENTS = [
  ...BIOMES.slice(1).map(biome => {
    const depth = biome.from * METERS_PER_TILE;
    return [depth, `depth${depth}`];
  }),
  [LEGACY_BOTTOM * METERS_PER_TILE, 'deepest'],
  [(OLD_HEIGHT - 1) * METERS_PER_TILE, 'core1200'],
  [(HEIGHT - 1) * METERS_PER_TILE, 'horizon2400'],
].sort(([a], [b]) => a - b);

function statsFor(upgrades) {
  const { battery, cargo, drill, motor, scanner } = upgrades;
  const drillPower = DRILL_POWER[drill - 1];
  const tuning = MOTOR_TUNING[motor - 1];
  const speedFactor = 1 + tuning * 0.09;
  return {
    energy: ENERGY[battery - 1],
    hull: HULL[motor - 1],
    capacity: CAPACITY[cargo - 1],
    drill: Math.min(drill <= 20 ? 8 : DRILL_CLASS_RANKS.length, Math.floor(drillPower)),
    drillPower,
    drillSpeed: speedFactor + (drillPower - 1) * 0.08,
    motor,
    scanner,
    scanRadius: SCAN_RADIUS[scanner - 1],
    speedFactor,
    tunnelSpeedFactor: speedFactor * (1 + Math.max(0, motor - 8) * 0.026),
    energyFactor: 1 - tuning * 0.065,
    wearFactor: 1 - tuning * 0.06,
  };
}

function randomSeed() {
  return Math.floor(Math.random() * 4294967296);
}

export function createState(seed = randomSeed()) {
  return {
    seed: seed >>> 0,
    x: HUB_X,
    y: 0,
    energy: ENERGY[0],
    hull: HULL[0],
    credits: 24,
    cargo: {},
    upgrades: Object.fromEntries(Object.keys(UPGRADES).map(id => [id, 1])),
    discovered: {},
    removed: {},
    depthRecord: 0,
    soldTotal: 0,
    sorties: 0,
    rescues: 0,
    earned: 0,
    achievements: {},
    fieldChargeUsed: false,
    supplyUsed: false,
  };
}

function controls(direction) {
  const x = Math.abs(direction.x ?? 0);
  const y = Math.abs(direction.y ?? 0);
  if (x === 0 && y === 0) return { x: 0, y: 0 };
  if (x >= y) return { x: Math.sign(direction.x), y: 0 };
  return { x: 0, y: Math.sign(direction.y) };
}

export class Game {
  constructor(state = createState()) {
    this.state = state;
    this.events = [];
    this.step = null;
    this.lastBlocked = '';
    this.lastDirection = { x: 0, y: 1 };
    this.returnPath = undefined;
    this.returnDistance = null;
    this.autoRoute = [];
  }

  get stats() {
    return statsFor(this.state.upgrades);
  }

  get onSurface() {
    return this.state.y === 0 && (!this.step || this.step.y === 0);
  }

  get cargoCount() {
    return Object.values(this.state.cargo).reduce((total, units) => total + units, 0);
  }

  get sellValue() {
    const marketValue = Object.entries(this.state.cargo).reduce((total, [ore, units]) => total + ORES[ore].value * units, 0);
    return marketValue + Math.floor(marketValue*researchBonus(this.state)/100);
  }

  get visual() {
    const { x, y } = this.state;
    const { x: dx, y: dy } = this.lastDirection;
    if (!this.step) return { x, y, targetX: x, targetY: y, progress: 0, drilling: false, dx, dy };
    const progress = Math.min(1, this.step.elapsed / this.step.duration);
    const eased = this.step.tile.rock === 'air' ? progress : progress ** 2.4;
    return {
      x: x + dx * eased,
      y: y + dy * eased,
      targetX: this.step.x,
      targetY: this.step.y,
      progress,
      drilling: this.step.tile.rock !== 'air',
      dx,
      dy,
    };
  }

  get returnCost() {
    if (this.state.y === 0) return 0;
    const distance = this.returnDistances()[tileIndex(this.state.x,this.state.y)];
    return distance < 0 ? Infinity : distance * this.energyCost(ROCKS.air);
  }

  get returning() {
    return this.autoRoute.length > 0;
  }

  startReturn() {
    if (this.state.y === 0 || this.state.energy + 1e-8 < this.returnCost) return false;
    this.step = null;
    this.autoRoute = this.findReturnPath();
    return true;
  }

  cancelReturn() {
    this.autoRoute = [];
  }

  // Maintain exact shortest distances from all surface cells. Excavation only
  // opens routes, so relax the affected component instead of searching the
  // whole expanded mine at every movement/HUD refresh.
  returnDistances() {
    if (this.returnDistance) return this.returnDistance;
    const distance = new Int32Array(WIDTH * HEIGHT);
    distance.fill(-1);
    const queue = [];
    for (let x=0;x<WIDTH;x++) { distance[x]=0;queue.push(x); }
    this.returnDistance=distance;
    this.relaxRoutes(queue);
    return distance;
  }

  adjacent(index) {
    const x=index%WIDTH, y=Math.floor(index/WIDTH);
    return [y>0?index-WIDTH:-1,x>0?index-1:-1,x<WIDTH-1?index+1:-1,y<HEIGHT-1?index+WIDTH:-1];
  }

  relaxRoutes(queue) {
    const distance=this.returnDistance;
    for(let head=0;head<queue.length;head++){
      const current=queue[head],nextDistance=distance[current]+1;
      for(const next of this.adjacent(current)){
        if(next<0 || (distance[next]>=0 && distance[next]<=nextDistance))continue;
        if(tileAt(this.state,next%WIDTH,Math.floor(next/WIDTH)).rock!=='air')continue;
        distance[next]=nextDistance;queue.push(next);
      }
    }
  }

  openRoute(x,y) {
    if(!this.returnDistance)return;
    const index=tileIndex(x,y),dist=this.returnDistance;
    let best=Infinity;
    for(const next of this.adjacent(index))if(next>=0&&dist[next]>=0)best=Math.min(best,dist[next]+1);
    if(Number.isFinite(best)){dist[index]=best;this.relaxRoutes([index]);}
  }

  findReturnPath() {
    const distance=this.returnDistances();
    let current=tileIndex(this.state.x,this.state.y);
    if(distance[current]<0)return false;
    const path=[];
    while(distance[current]>0){
      const next=this.adjacent(current).find(n=>n>=0&&distance[n]===distance[current]-1);
      if(next===undefined)return false;
      path.push(next);current=next;
    }
    return path;
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  tick(dt, direction = { x: 0, y: 0 }) {
    const input = controls(direction);
    if (input.x || input.y) {
      if (this.returning) {
        this.cancelReturn();
        this.step = null;
      }
    } else {
      this.lastBlocked = '';
    }
    let remaining = Number.isFinite(dt) ? Math.min(0.20, Math.max(0, dt)) : 0;
    while (remaining > 0) {
      if (!this.step && !this.beginStep(this.returning ? this.autoDirection() : input)) break;
      const elapsed = Math.min(remaining, this.step.duration - this.step.elapsed);
      this.step.elapsed += elapsed;
      remaining -= elapsed;
      if (this.step.elapsed >= this.step.duration - 1e-8) this.finishStep();
    }
  }

  autoDirection() {
    const next = this.autoRoute[0];
    return { x: next % WIDTH - this.state.x, y: Math.floor(next / WIDTH) - this.state.y };
  }

  energyCost(rock, stats = this.stats) {
    const efficiencyOnSoftRock = rock.drill ? 1 - Math.min(3, stats.drillPower - rock.drill) * 0.09 : 1;
    return rock.energy * stats.energyFactor * efficiencyOnSoftRock;
  }

  beginStep(direction) {
    if (!direction.x && !direction.y) return false;
    this.lastDirection = direction;
    const x = this.state.x + direction.x;
    const y = this.state.y + direction.y;
    if (!isValidTile(x, y)) return this.block('edge', x, y);
    const tile = tileAt(this.state, x, y);
    const rock = ROCKS[tile.rock];
    const stats = this.stats;
    if (rock.drill > stats.drill) return this.block('drill', x, y, DRILL_CLASS_RANKS[rock.drill - 1]);
    if (tile.ore && this.cargoCount >= stats.capacity) return this.block('cargo', x, y);
    const surface = y === 0 && this.state.y === 0;
    const energy = surface ? 0 : this.energyCost(rock, stats);
    const sparePower = Math.max(0, stats.drillPower - rock.drill);
    const hull = rock.wear * stats.wearFactor * (1 - Math.min(3, sparePower) * 0.12);
    if (this.state.energy + 1e-8 < energy) return this.block('energy', x, y);
    if (this.state.hull + 1e-8 < hull) return this.block('hull', x, y);
    const speed = rock.drill ? stats.speedFactor + sparePower * 0.08 : stats.tunnelSpeedFactor;
    const submerged = waterAt(this.state,x,y);
    const duration = rock.time / speed * (submerged ? Math.max(1.12,1.48-(stats.motor-1)*.018) : 1);
    this.lastBlocked = '';
    this.step = { x, y, tile, energy, hull, duration, elapsed: 0 };
    return true;
  }

  block(reason, x, y, required) {
    const token = `${reason}:${x}:${y}`;
    if (token !== this.lastBlocked) {
      this.lastBlocked = token;
      this.events.push({ type: 'blocked', reason, x, y, required });
    }
    return false;
  }

  finishStep() {
    const { x, y, tile, energy, hull } = this.step;
    const previousY = this.state.y;
    const wasWater = waterAt(this.state,this.state.x,this.state.y);
    this.step = null;
    if (tile.ore && this.cargoCount >= this.stats.capacity) {
      this.block('cargo', x, y);
      return;
    }
    this.state.x = x;
    this.state.y = y;
    this.state.energy = Math.max(0, this.state.energy - energy);
    this.state.hull = Math.max(0, this.state.hull - hull);
    this.returnPath = undefined;
    if (this.returning && this.autoRoute[0] === tileIndex(x, y)) this.autoRoute.shift();
    if (tile.rock !== 'air') {
      this.state.removed[tileIndex(x, y)] = true;
      this.openRoute(x,y);
      invalidateWater(this.state,x,y);
      if (tile.ore) {
        const units = Math.min(tile.richness, this.stats.capacity - this.cargoCount);
        this.collect(tile.ore, units);
        this.events.push({ type: 'mine', x, y, tile, ore: tile.ore, units });
      } else {
        this.events.push({ type: 'dig', x, y, tile });
      }
    } else {
      this.events.push({ type: 'move', x, y });
    }
    visitContractDepth(this, y * METERS_PER_TILE);
    visitSite(this);
    if (y * METERS_PER_TILE > this.state.depthRecord) {
      this.state.depthRecord = y * METERS_PER_TILE;
      this.events.push({ type: 'depth', depth: this.state.depthRecord });
      this.awardDepth();
    }
    if (!wasWater && waterAt(this.state,x,y)) this.events.push({type:'water',x,y});
    if (y === 0 && previousY > 0) {
      this.state.sorties++;
      this.refill();
      this.events.push({ type: 'surface', x, y, value: this.sellValue });
      returnContract(this, true);
      returnSites(this,true);
    }
  }

  collect(ore, units) {
    this.state.cargo[ore] = (this.state.cargo[ore] ?? 0) + units;
    this.state.discovered[ore] = (this.state.discovered[ore] ?? 0) + units;
    if (this.cargoCount >= this.stats.capacity) this.award('fullHold');
    const { discovered } = this.state;
    if (LEGACY_ORES.every(id => discovered[id] > 0)) this.award('archivist');
    if (Object.keys(ORES).slice(0,11).every(id => discovered[id] > 0)) this.award('masterCatalog');
    if (Object.keys(ORES).every(id => discovered[id] > 0)) this.award('horizonCatalog');
  }

  awardDepth() {
    for (const [depth, id] of DEPTH_ACHIEVEMENTS) {
      if (this.state.depthRecord < depth) break;
      this.award(id);
    }
  }

  award(id) {
    if (this.state.achievements[id]) return;
    this.state.achievements[id] = true;
    const { reward } = ACHIEVEMENTS[id];
    this.state.credits += reward;
    this.state.earned += reward;
    this.events.push({ type: 'achievement', id, reward });
  }

  refill() {
    this.state.energy = this.stats.energy;
    this.state.hull = this.stats.hull;
    this.state.fieldChargeUsed = false;
    this.state.supplyUsed = false;
  }

  sell(multiplier = 1) {
    if (!this.onSurface || (multiplier !== 1 && multiplier !== 2)) return 0;
    const value = this.sellValue * multiplier;
    if (!value) return 0;
    this.state.soldTotal += this.cargoCount;
    const cargo = this.state.cargo;
    this.state.cargo = {};
    this.state.credits += value;
    this.state.earned += value;
    this.events.push({ type: 'sale', value, multiplier });
    this.award('firstSale');
    if (this.state.soldTotal >= 100) this.award('prospector');
    deliverContract(this, cargo);
    return value;
  }

  upgradeQuote(id) {
    if (!Object.hasOwn(UPGRADES, id)) return null;
    const level = this.state.upgrades[id];
    const cost = UPGRADES[id].cost[level] ?? null;
    const nextLevel = cost === null ? null : level + 1;
    const requiredDepth = REQUIRED_DEPTH[level] ?? null;
    const available = this.onSurface && cost !== null && this.state.credits >= cost && this.state.depthRecord >= requiredDepth;
    const nextStats = nextLevel === null ? null : statsFor({ ...this.state.upgrades, [id]: nextLevel });
    return { id, level, nextLevel, max: MAX_LEVEL, cost, requiredDepth, available, nextStats };
  }

  buy(id) {
    const quote = this.upgradeQuote(id);
    if (!quote?.available) return false;
    this.state.credits -= quote.cost;
    this.state.upgrades[id]++;
    this.refill();
    this.events.push({ type: 'upgrade', id, level: quote.nextLevel });
    return true;
  }

  drillRecoveryQuote() {
    if (!this.onSurface || this.cargoCount) return 0;
    const { drill } = this.stats;
    const barrier = BIOMES[drill]?.from;
    const { cost, requiredDepth } = this.upgradeQuote('drill');
    const { credits, depthRecord } = this.state;
    if (barrier === undefined || cost === null || depthRecord < (barrier - 1) * METERS_PER_TILE ||
        depthRecord < requiredDepth || credits >= cost) return 0;

    const shortfall = cost - credits;
    let remainingValue = 0;
    for (let y = 1; y < barrier; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const tile = tileAt(this.state, x, y);
        if (!tile.ore || ROCKS[tile.rock].drill > drill) continue;
        remainingValue += ORES[tile.ore].value * tile.richness;
        if (remainingValue >= shortfall) return 0;
      }
    }
    return shortfall;
  }

  recoverDrill() {
    const shortfall = this.drillRecoveryQuote();
    if (!shortfall) return false;
    this.state.credits += shortfall;
    if (this.buy('drill')) return true;
    this.state.credits -= shortfall;
    return false;
  }

  rescue() {
    if (this.state.y === 0) return false;
    const initialCargo = this.cargoCount;
    let keep = Math.ceil(initialCargo / 2);
    let compensation = 0;
    const kept = {};
    for (const [ore, units] of Object.entries(this.state.cargo).sort(([a], [b]) => ORES[b].value - ORES[a].value)) {
      const retained = Math.min(keep, units);
      if (retained) kept[ore] = retained;
      keep -= retained;
      compensation += (units - retained) * Math.floor(ORES[ore].value / 3);
    }
    this.state.cargo = kept;
    this.state.credits += compensation;
    this.state.earned += compensation;
    this.state.x = HUB_X;
    this.state.y = 0;
    this.state.rescues++;
    this.step = null;
    this.returnPath = undefined;
    this.cancelReturn();
    this.lastBlocked = '';
    this.refill();
    this.events.push({ type: 'rescue', x: HUB_X, y: 0, lost: initialCargo - this.cargoCount, value: this.sellValue, compensation });
    returnContract(this, false);
    returnSites(this,false);
    return true;
  }

  restockEnergy() {
    const { energy } = this.stats;
    if (this.state.y === 0 || this.state.fieldChargeUsed || this.state.energy >= energy * 0.9) return 0;
    const amount = Math.min(energy - this.state.energy, Math.ceil(energy * 0.40));
    this.state.energy += amount;
    this.state.fieldChargeUsed = true;
    this.events.push({ type: 'reward', reward: 'energy', amount });
    return amount;
  }

  rewardSupplies() {
    const amount = Math.min(2, this.stats.capacity - this.cargoCount);
    if (this.state.y === 0 || this.state.supplyUsed || amount <= 0) return 0;
    this.state.supplyUsed = true;
    this.collect('copper', amount);
    this.events.push({ type: 'reward', reward: 'supplies', amount, ore: 'copper' });
    return amount;
  }
}

export function createGame(state) {
  return new Game(state);
}
