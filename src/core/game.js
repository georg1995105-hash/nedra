import { HEIGHT, HUB_X, ORES, ROCKS, WIDTH, isValidTile, tileAt, tileIndex } from './world.js';

export const METERS_PER_TILE = 4;
export const MAX_LEVEL = 5;

export const UPGRADES = Object.freeze({
  drill: { name: 'Бур', en: 'Drill', cost: [0, 105, 375, 1050, 2750] },
  motor: { name: 'Двигатель', en: 'Motor', cost: [0, 85, 265, 730, 1690] },
  battery: { name: 'Аккумулятор', en: 'Battery', cost: [0, 95, 320, 840, 1800] },
  cargo: { name: 'Хранилище', en: 'Hopper', cost: [0, 75, 230, 620, 1480] },
  scanner: { name: 'Разведка', en: 'Survey', cost: [0, 65, 215, 580, 1350] },
});

export const ACHIEVEMENTS = Object.freeze({
  firstSale: { name: 'Первый контракт', en: 'First Contract', reward: 28 },
  fullHold: { name: 'Полный ковш', en: 'Full Hopper', reward: 35 },
  depth72: { name: 'За гранитным порогом', en: 'Beyond Granite', reward: 55 },
  depth176: { name: 'Базальтовые залы', en: 'Basalt Halls', reward: 120 },
  depth312: { name: 'Кромка разлома', en: 'Rift Edge', reward: 250 },
  depth480: { name: 'Кристаллический щит', en: 'Crystal Shield', reward: 420 },
  deepest: { name: 'До самого ядра', en: 'The Deepest Point', reward: 1100 },
  archivist: { name: 'Полная коллекция', en: 'Complete Collection', reward: 850 },
  prospector: { name: 'Старатель', en: 'Prospector', reward: 300 },
});

const ENERGY = [78, 142, 255, 430, 690];
const HULL = [76, 91, 109, 132, 160];
const CAPACITY = [12, 19, 30, 45, 65];
const SCAN_RADIUS = [2, 4, 6, 8, 11];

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
    this.autoRoute = [];
  }

  get stats() {
    const { battery, cargo, drill, motor, scanner } = this.state.upgrades;
    return {
      energy: ENERGY[battery - 1],
      hull: HULL[motor - 1],
      capacity: CAPACITY[cargo - 1],
      drill,
      motor,
      scanner,
      scanRadius: SCAN_RADIUS[scanner - 1],
    };
  }

  get onSurface() {
    return this.state.y === 0 && (!this.step || this.step.y === 0);
  }

  get cargoCount() {
    return Object.values(this.state.cargo).reduce((total, units) => total + units, 0);
  }

  get sellValue() {
    return Object.entries(this.state.cargo).reduce((total, [ore, units]) => total + ORES[ore].value * units, 0);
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
    this.returnPath ??= this.findReturnPath();
    return this.returnPath === false ? Infinity : this.returnPath.length * this.energyCost(ROCKS.air);
  }

  get returning() {
    return this.autoRoute.length > 0;
  }

  startReturn() {
    if (this.state.y === 0 || this.state.energy + 1e-8 < this.returnCost) return false;
    this.step = null;
    this.autoRoute = this.returnPath.slice();
    return true;
  }

  cancelReturn() {
    this.autoRoute = [];
  }

  findReturnPath() {
    const start = tileIndex(this.state.x, this.state.y);
    const queue = [start];
    const predecessor = new Int16Array(WIDTH * HEIGHT);
    predecessor.fill(-1);
    predecessor[start] = start;
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      const x = current % WIDTH;
      const y = Math.floor(current / WIDTH);
      if (y === 0) {
        const path = [];
        for (let tile = current; tile !== start; tile = predecessor[tile]) path.push(tile);
        return path.reverse();
      }
      for (const [nx, ny] of [[x, y - 1], [x - 1, y], [x + 1, y], [x, y + 1]]) {
        if (!isValidTile(nx, ny) || tileAt(this.state, nx, ny).rock !== 'air') continue;
        const next = tileIndex(nx, ny);
        if (predecessor[next] !== -1) continue;
        predecessor[next] = current;
        queue.push(next);
      }
    }
    return false;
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

  energyCost(rock) {
    const { motor, drill } = this.state.upgrades;
    const efficiency = 1 - (motor - 1) * 0.065;
    const efficiencyOnSoftRock = rock.drill ? 1 - Math.min(3, drill - rock.drill) * 0.09 : 1;
    return rock.energy * efficiency * efficiencyOnSoftRock;
  }

  beginStep(direction) {
    if (!direction.x && !direction.y) return false;
    this.lastDirection = direction;
    const x = this.state.x + direction.x;
    const y = this.state.y + direction.y;
    if (!isValidTile(x, y)) return this.block('edge', x, y);
    const tile = tileAt(this.state, x, y);
    const rock = ROCKS[tile.rock];
    const { drill, motor } = this.state.upgrades;
    if (rock.drill > drill) return this.block('drill', x, y, rock.drill);
    if (tile.ore && this.cargoCount >= this.stats.capacity) return this.block('cargo', x, y);
    const surface = y === 0 && this.state.y === 0;
    const energy = surface ? 0 : this.energyCost(rock);
    const hull = rock.wear * (1 - (motor - 1) * 0.06) * (1 - Math.min(3, Math.max(0, drill - rock.drill)) * 0.12);
    if (this.state.energy + 1e-8 < energy) return this.block('energy', x, y);
    if (this.state.hull + 1e-8 < hull) return this.block('hull', x, y);
    const duration = rock.time / (1 + (motor - 1) * 0.09 + Math.max(0, drill - rock.drill) * 0.08 * Number(rock.drill > 0));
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
    if (y * METERS_PER_TILE > this.state.depthRecord) {
      this.state.depthRecord = y * METERS_PER_TILE;
      this.events.push({ type: 'depth', depth: this.state.depthRecord });
      this.awardDepth();
    }
    if (y === 0 && previousY > 0) {
      this.state.sorties++;
      this.refill();
      this.events.push({ type: 'surface', x, y, value: this.sellValue });
    }
  }

  collect(ore, units) {
    this.state.cargo[ore] = (this.state.cargo[ore] ?? 0) + units;
    this.state.discovered[ore] = (this.state.discovered[ore] ?? 0) + units;
    if (this.cargoCount >= this.stats.capacity) this.award('fullHold');
    if (Object.keys(this.state.discovered).length === Object.keys(ORES).length) this.award('archivist');
  }

  awardDepth() {
    const { depthRecord } = this.state;
    if (depthRecord >= 72) this.award('depth72');
    if (depthRecord >= 176) this.award('depth176');
    if (depthRecord >= 312) this.award('depth312');
    if (depthRecord >= 480) this.award('depth480');
    if (depthRecord >= (HEIGHT - 1) * METERS_PER_TILE) this.award('deepest');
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
    this.state.cargo = {};
    this.state.credits += value;
    this.state.earned += value;
    this.events.push({ type: 'sale', value, multiplier });
    this.award('firstSale');
    if (this.state.soldTotal >= 100) this.award('prospector');
    return value;
  }

  upgradeQuote(id) {
    if (!Object.hasOwn(UPGRADES, id)) return null;
    const level = this.state.upgrades[id];
    const cost = UPGRADES[id].cost[level] ?? null;
    const available = this.onSurface && cost !== null && this.state.credits >= cost;
    return { id, level, nextLevel: cost === null ? null : level + 1, max: MAX_LEVEL, cost, available };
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

  rescue() {
    if (this.state.y === 0) return false;
    const initialCargo = this.cargoCount;
    let keep = Math.ceil(initialCargo / 2);
    const kept = {};
    for (const [ore, units] of Object.entries(this.state.cargo).sort(([a], [b]) => ORES[b].value - ORES[a].value)) {
      if (keep === 0) break;
      kept[ore] = Math.min(keep, units);
      keep -= kept[ore];
    }
    this.state.cargo = kept;
    this.state.x = HUB_X;
    this.state.y = 0;
    this.state.rescues++;
    this.step = null;
    this.returnPath = undefined;
    this.cancelReturn();
    this.lastBlocked = '';
    this.refill();
    this.events.push({ type: 'rescue', x: HUB_X, y: 0, lost: initialCargo - this.cargoCount, value: this.sellValue });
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
