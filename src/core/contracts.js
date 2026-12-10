import { BIOMES, HEIGHT, HUB_X, ORES, ROCKS, WIDTH, tileAt } from './world.js';

const STEP_METERS = 4;
const LIMIT = 1_000_000;
const isInt = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const validObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validContracts(book) {
  if (book === undefined) return true; // saves from releases before contracts
  if (!validObject(book) || !isInt(book.serial, 0, LIMIT) ||
      !isInt(book.completed, 0, book.serial)) return false;
  const active = book.active;
  if (active === null) return true;
  if (!validObject(active) || !['survey','sector','ore','haul'].includes(active.kind) ||
      !isInt(active.reward, 1, 1_000_000)) return false;
  if (active.kind === 'survey' || active.kind === 'sector') {
    return active.ore === undefined &&
      isInt(active.target, STEP_METERS, (HEIGHT - 1) * STEP_METERS) &&
      active.target % STEP_METERS === 0 &&
      isInt(active.progress, 0, active.target) && active.progress % STEP_METERS === 0 &&
      (active.kind === 'survey' ? active.column === undefined :
        isInt(active.column,0,WIDTH-1) && active.column !== HUB_X &&
        [0,active.target].includes(active.progress));
  }
  return isInt(active.target, 1, 48) && isInt(active.progress, 0, active.target) &&
    (active.kind === 'ore' ? Object.hasOwn(ORES, active.ore) : active.ore === undefined);
}

export function ensureContracts(state) {
  return state.contracts ??= { serial: 0, completed: 0, active: null };
}

function choose(seed, serial, salt) {
  let n = (seed ^ Math.imul(serial + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca77)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  return (n ^ (n >>> 15)) >>> 0;
}

// Only used when the player opens the contract board, never during animation.
export function offersFor(game) {
  const {state,stats} = game;
  const serial = state.contracts?.serial ?? 0;
  const top = BIOMES[stats.drill - 1];
  const recordRow = state.depthRecord / STEP_METERS;
  const accessible = Math.min(top.to, Math.max(5, recordRow + 4));
  // Sample the reachable claim within the known depth range. Even if some
  // strata have run out, a contract will never request a wholly depleted ore.
  const available = {};
  let total = 0;
  for (let y = 1; y <= accessible; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const tile = tileAt(state,x,y);
      if (!tile.ore || ROCKS[tile.rock].drill > stats.drill) continue;
      available[tile.ore] = (available[tile.ore] ?? 0) + tile.richness;
      total += tile.richness;
    }
  }
  // Previously explored routes are generally cheaper. For early expeditions,
  // target a conservative depth from a full battery and known drill tier.
  const surveyRow = Math.max(1,Math.min(accessible,
    recordRow >= 5 ? Math.max(3, Math.floor(recordRow * (0.65 + (choose(state.seed,serial,1)%26)/100))) :
      Math.max(3, Math.floor(stats.energy / 12)),
    Math.max(1,Math.floor(stats.energy / (ROCKS[top.rock].energy + ROCKS.air.energy) * .45))));
  const surveyDepth = surveyRow*STEP_METERS;
  const board = [{kind:'survey',target:surveyDepth,reward:Math.min(380,12+Math.ceil(surveyDepth*.26)),progress:0}];
  const distance = 4+choose(state.seed,serial,5)%Math.min(70,stats.drill*6+4);
  const side = choose(state.seed,serial,6)%2 ? -1 : 1;
  const sectorDepth = Math.max(STEP_METERS,Math.floor(surveyRow*.6)*STEP_METERS);
  board.push({kind:'sector',column:HUB_X+distance*side,target:sectorDepth,
    reward:Math.min(1800,20+distance*9+Math.ceil(sectorDepth*1.15)),progress:0});
  if (total > 0) {
    const target = Math.min(total,48,Math.max(4,Math.floor(stats.capacity*.55)) + choose(state.seed,serial,2)%3);
    board.push({kind:'haul',target,reward:Math.round(10+target*(3+stats.drill)),progress:0});
  }
  const candidates = Object.keys(ORES).filter(id => available[id] >= 2);
  if (candidates.length) {
    // Favor the known strata but vary orders with each completed/cancelled run.
    const ranked = candidates.sort((a,b) => ORES[b].value-ORES[a].value);
    const ore = ranked[choose(state.seed,serial,3)%Math.min(4,ranked.length)];
    const target = Math.min(available[ore], 12, Math.max(2, Math.floor(stats.capacity*.25)), 2+stats.drill+choose(state.seed,serial,4)%3);
    board.push({kind:'ore',ore,target,reward:Math.ceil(10+ORES[ore].value*target*.22),progress:0});
  }
  return board;
}

export function activeContract(state) { return state.contracts?.active ?? null; }

export function acceptContract(game, kind) {
  if (!game.onSurface || game.cargoCount || activeContract(game.state) || (game.state.contracts?.completed ?? 0) >= LIMIT) return false;
  const contract = offersFor(game).find(offer => offer.kind === kind);
  if (!contract) return false;
  ensureContracts(game.state).active = contract;
  game.events.push({type:'contractAccepted'});
  return true;
}

export function cancelContract(game) {
  if (!game.onSurface || !activeContract(game.state)) return false;
  const book = ensureContracts(game.state);
  book.active = null;
  book.serial = Math.min(LIMIT,book.serial+1);
  game.events.push({type:'contractCancelled'});
  return true;
}

function complete(game) {
  const book = game.state.contracts;
  const active = book.active;
  if (!active || active.progress < active.target || book.completed >= LIMIT) return false;
  book.active = null;
  book.serial = Math.min(LIMIT,book.serial+1);
  book.completed++;
  game.state.credits += active.reward;
  game.state.earned += active.reward;
  game.events.push({type:'contractCompleted',kind:active.kind,reward:active.reward});
  return true;
}

export function visitContractDepth(game, depth) {
  const active = activeContract(game.state);
  if (active?.kind === 'survey') active.progress = Math.max(active.progress,Math.min(active.target,depth));
  if (active?.kind === 'sector' && depth >= active.target &&
      (active.column < HUB_X ? game.state.x <= active.column : game.state.x >= active.column)) active.progress = active.target;
}

export function returnContract(game, safe) {
  const active = activeContract(game.state);
  if (!active || !['survey','sector'].includes(active.kind)) return;
  if (safe && complete(game)) return;
  // A rescue or early return is not a successful survey.
  active.progress = 0;
}

export function deliverContract(game, cargo) {
  const active = activeContract(game.state);
  if (!active || ['survey','sector'].includes(active.kind)) return;
  const supplied = active.kind === 'ore' ? (cargo[active.ore] ?? 0) :
    Object.values(cargo).reduce((sum,units) => sum+units,0);
  active.progress = Math.min(active.target,active.progress+supplied);
  complete(game);
}
