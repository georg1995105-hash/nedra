import assert from 'node:assert/strict';
import test from 'node:test';
import { ACHIEVEMENTS, METERS_PER_TILE, createGame, createState } from '../src/core/game.js';
import { BACKUP_KEY, SAVE_KEY, SAVE_VERSION, decodeSave, encodeSave, loadGame, saveGame } from '../src/core/save.js';
import { BIOMES, HEIGHT, HUB_X, ORES, ROCKS, WIDTH, tileAt, tileIndex } from '../src/core/world.js';

function press(game, x, y) {
  const { x: beforeX, y: beforeY } = game.state;
  let time = 0.025;
  game.tick(0.025, { x, y });
  while (game.visual.progress > 0) {
    game.tick(0.025);
    time += 0.025;
  }
  return game.state.x !== beforeX || game.state.y !== beforeY ? time : 0;
}

function down(game, rows) {
  for (let row = 0; row < rows; row++) assert.ok(press(game, 0, 1));
}

function up(game, rows) {
  for (let row = 0; row < rows; row++) assert.ok(press(game, 0, -1));
}

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

function withVersion(payload, version) {
  const serialized = JSON.stringify({ version, payload });
  let hash = 0x811c9dc5;
  for (const character of serialized) hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  return JSON.stringify({ format: 'nedra', version, payload, checksum: (hash >>> 0).toString(16).padStart(8, '0') });
}

test('worlds are repeatable, have varied caves and deposits, and seal each drill-tier gate', () => {
  const footprints = new Set();
  for (const seed of [0, 1, 7, 11, 42, 101, 1001, 11111, 1234567, 0xffffffff]) {
    const a = createState(seed);
    const b = createState(seed);
    const counts = {};
    let caves = 0;
    for (let y = 1; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const tile = tileAt(a, x, y);
        assert.equal(tile, tileAt(b, x, y));
        if (tile.rock === 'air') caves++;
        if (tile.ore) counts[tile.ore] = (counts[tile.ore] ?? 0) + tile.richness;
      }
    }
    assert.ok(caves > 1200 && caves < 4200, `seed ${seed}, caves ${caves}`);
    for (const id of Object.keys(ORES)) assert.ok(counts[id] >= 15, `seed ${seed}, mineral ${id}`);
    assert.ok(counts.iridium < counts.diamond, `seed ${seed}, iridium rarity`);
    assert.equal(tileAt(a, HUB_X, HEIGHT - 1).ore, 'iridium');
    for (const [level, biome] of BIOMES.slice(1).entries()) {
      for (let x = 0; x < WIDTH; x++) assert.equal(ROCKS[tileAt(a, x, biome.from).rock].drill, level + 2);
    }
    footprints.add(JSON.stringify([caves, counts]));
  }
  assert.equal(footprints.size, 10);
});

test('one press commits one tile, a held direction travels, and excavation persists', () => {
  const game = createGame(createState(42));
  assert.ok(press(game, 0, 1));
  assert.equal(game.state.y, 1);
  assert.equal(tileAt(game.state, HUB_X, 1).rock, 'air');
  assert.equal(game.state.removed[tileIndex(HUB_X, 1)], true);
  assert.ok(game.drainEvents().some(event => event.type === 'dig' || event.type === 'mine'));
  for (let frame = 0; frame < 60; frame++) game.tick(1 / 60, { x: 0, y: 1 });
  while (game.visual.progress > 0) game.tick(0.025);
  assert.ok(game.state.y >= 3);
  assert.ok(game.state.energy < game.stats.energy);
  assert.ok(game.state.hull < game.stats.hull);
  assert.equal(game.sell(), 0);
  assert.equal(game.buy('scanner'), false);
});

test('a first trip pays for a drill upgrade across representative seeds', () => {
  for (const seed of [0, 1, 7, 42, 11111, 0xffffffff]) {
    const game = createGame(createState(seed));
    down(game, 8);
    assert.ok(game.cargoCount >= 8);
    assert.equal(game.state.depthRecord, 32);
    up(game, 8);
    assert.equal(game.state.energy, game.stats.energy);
    assert.equal(game.state.hull, game.stats.hull);
    assert.ok(game.sell() >= 140);
    assert.ok(game.state.achievements.firstSale);
    assert.equal(game.cargoCount, 0);
    assert.equal(game.buy('drill'), true);
    assert.equal(game.stats.drill, 2);
    assert.equal(game.buy('constructor'), false);
  }
});

test('return routing spends only the cost of the known tunnel and allows cancellation', () => {
  const game = createGame(createState(2));
  down(game, 3);
  assert.ok(press(game, -1, 0));
  down(game, 2);
  const energyBefore = game.state.energy;
  const routeCost = game.returnCost;
  assert.ok(routeCost > 0);
  game.state.energy = routeCost - 0.01;
  assert.equal(game.startReturn(), false);
  game.state.energy = energyBefore;
  assert.ok(game.startReturn());
  game.tick(0.04, { x: 1, y: 0 });
  assert.equal(game.returning, false);
  while (game.visual.progress > 0) game.tick(0.025);
  game.drainEvents();
  game.state.energy = game.returnCost;
  assert.ok(game.startReturn());
  for (let tick = 0; tick < 100 && !game.onSurface; tick++) game.tick(0.025);
  assert.equal(game.onSurface, true);
  assert.equal(game.returning, false);
  assert.equal(game.state.energy, game.stats.energy);
  assert.ok(game.drainEvents().some(event => event.type === 'surface'));
});

test('rescue keeps credits, collection, terrain and half the hold when a rig is stranded', () => {
  const game = createGame(createState(1));
  down(game, 8);
  const { credits, discovered, depthRecord, removed } = game.state;
  const before = game.cargoCount;
  game.state.energy = 0;
  assert.equal(press(game, 0, -1), 0);
  assert.ok(game.drainEvents().some(event => event.type === 'blocked' && event.reason === 'energy'));
  assert.ok(game.rescue());
  assert.equal(game.state.energy, game.stats.energy);
  assert.equal(game.state.hull, game.stats.hull);
  assert.equal(game.state.x, HUB_X);
  assert.equal(game.state.y, 0);
  assert.equal(game.state.credits, credits);
  assert.equal(game.state.discovered, discovered);
  assert.equal(game.state.depthRecord, depthRecord);
  assert.equal(game.state.removed, removed);
  assert.equal(game.cargoCount, Math.ceil(before / 2));
  assert.ok(game.sell() > 0);
  assert.equal(game.rescue(), false);
});

test('advertising rewards can be applied once per sortie and use real inventory and credits', () => {
  const game = createGame(createState(7));
  down(game, 8);
  const before = game.state.energy;
  assert.ok(game.restockEnergy() > 0);
  assert.ok(game.state.energy > before && game.state.energy <= game.stats.energy);
  assert.equal(game.restockEnergy(), 0);
  const copper = game.state.cargo.copper;
  assert.ok(game.rewardSupplies() > 0);
  assert.ok(game.state.cargo.copper > copper);
  assert.equal(game.rewardSupplies(), 0);
  up(game, 8);
  const value = game.sellValue;
  const credits = game.state.credits;
  assert.equal(game.sell(3), 0);
  assert.equal(game.sell(2), value * 2);
  assert.equal(game.state.credits, credits + value * 2 + ACHIEVEMENTS.firstSale.reward);
  assert.equal(game.sell(2), 0);
});

test('a rewarded supply drop during a dig preserves the ore if it fills the hopper', () => {
  const game = createGame(createState(1));
  down(game, 8);
  up(game, 1);
  assert.ok(press(game, 1, 0));
  assert.ok(press(game, -1, 0));
  down(game, 2);
  assert.equal(game.cargoCount, 10);
  game.tick(0.025, { x: 0, y: 1 });
  assert.equal(game.visual.drilling, true);
  assert.equal(game.rewardSupplies(), 2);
  while (game.visual.progress > 0) game.tick(0.025);
  assert.equal(game.state.y, 9);
  assert.equal(tileAt(game.state, HUB_X, 10).ore, 'silver');
  assert.equal(game.cargoCount, game.stats.capacity);
  assert.deepEqual(decodeSave(encodeSave(game.state)), game.state);
});

test('saves restore the exact session, return path and previous valid snapshot', () => {
  const store = storage();
  const game = createGame(loadGame(store).state);
  game.state.seed = 1234567;
  down(game, 5);
  assert.ok(saveGame(game.state, store));
  const previous = structuredClone(game.state);
  down(game, 2);
  assert.ok(saveGame(game.state, store));
  assert.deepEqual(loadGame(store).state, game.state);
  assert.deepEqual(decodeSave(encodeSave(game.state)), game.state);
  const loaded = createGame(loadGame(store).state);
  assert.equal(loaded.returnCost, game.returnCost);
  assert.ok(loaded.startReturn());
  for (let frame = 0; frame < 100 && !loaded.onSurface; frame++) loaded.tick(0.025);
  assert.equal(loaded.onSurface, true);
  const invalid = JSON.parse(store.getItem(SAVE_KEY));
  invalid.version++;
  store.setItem(SAVE_KEY, JSON.stringify(invalid));
  const fallback = loadGame(store);
  assert.equal(fallback.recovered, true);
  assert.equal(fallback.incompatible, false);
  assert.deepEqual(fallback.state, previous);
  assert.ok(saveGame(fallback.state, store));
  assert.equal(loadGame(store).source, 'primary');
});

test('legacy saves migrate and a verified newer save is preserved in either slot', () => {
  const store = storage();
  const state = createState(12);
  const legacy = { ...state };
  delete legacy.fieldChargeUsed;
  delete legacy.supplyUsed;
  store.setItem(SAVE_KEY, withVersion(legacy, 1));
  const loaded = loadGame(store);
  assert.deepEqual(loaded.state, state);
  assert.ok(saveGame(loaded.state, store));
  assert.equal(JSON.parse(store.getItem(SAVE_KEY)).version, SAVE_VERSION);
  const future = withVersion(state, SAVE_VERSION + 1);
  for (const key of [BACKUP_KEY, SAVE_KEY]) {
    store.setItem(key, future);
    const session = loadGame(store);
    assert.equal(session.incompatible, true);
    assert.equal(saveGame(session.state, store), false);
    assert.equal(store.getItem(key), future);
  }
});

test('parallel stale tabs and storage errors do not replace a newer snapshot', () => {
  const store = storage();
  const first = createGame(loadGame(store).state);
  assert.ok(saveGame(first.state, store));
  const second = createGame(loadGame(store).state);
  down(first, 3);
  assert.ok(saveGame(first.state, store));
  down(second, 2);
  assert.equal(saveGame(second.state, store), false);
  assert.equal(loadGame(store).state.y, 3);
  const blocked = {
    getItem: () => { throw new Error('Storage disabled'); },
    setItem: () => { throw new Error('Storage disabled'); },
  };
  const inMemory = loadGame(blocked);
  assert.equal(inMemory.source, 'new');
  assert.equal(saveGame(inMemory.state, blocked), false);
});

function bestLateralSurvey(game) {
  let best = null;
  const { x, y } = game.state;
  for (const dx of [-1, 1]) {
    for (let backtrack = 0; backtrack <= Math.min(18, y - 2); backtrack++) {
      let units = 0;
      let value = 0;
      for (let steps = 1; steps <= 27; steps++) {
        const tile = tileAt(game.state, x + dx * steps, y - backtrack);
        if (ROCKS[tile.rock].drill > game.stats.drill) break;
        if (tile.ore) {
          units += tile.richness;
          value += tile.richness * ORES[tile.ore].value;
        }
        const fillsHopper = units >= game.stats.capacity - game.cargoCount;
        const score = value / (steps + backtrack * 0.37 + 3);
        if (score > 0 && (fillsHopper || steps >= 4) && (!best || score > best.score)) {
          best = { dx, backtrack, steps, score };
        }
        if (fillsHopper) break;
      }
    }
  }
  return best;
}

function completeExpeditions(seed) {
  const game = createGame(createState(seed));
  let time = 0;
  let shortSession = null;
  for (let trip = 1; trip <= 60; trip++) {
    const { drill, cargo, battery, motor } = game.state.upgrades;
    if (battery < drill) game.buy('battery');
    if (cargo < drill) game.buy('cargo');
    if (motor + 1 < drill) game.buy('motor');
    for (const id of ['drill', 'battery', 'cargo', 'motor']) game.buy(id);

    function travel(x, y) {
      const rock = ROCKS[tileAt(game.state, game.state.x + x, game.state.y + y).rock];
      const reserve = game.returnCost + game.energyCost(ROCKS.air) + 1;
      if (game.state.energy < reserve + game.energyCost(rock)) return false;
      const duration = press(game, x, y);
      time += duration;
      return duration > 0;
    }

    while (game.state.y < HEIGHT - 1 && game.cargoCount < game.stats.capacity && travel(0, 1)) {
      // Prefer a new depth; plan a side branch once the drill tier or reserve requires it.
    }
    if (game.cargoCount < game.stats.capacity && game.state.y < HEIGHT - 1) {
      const survey = bestLateralSurvey(game);
      if (survey) {
        for (let step = 0; step < survey.backtrack; step++) {
          if (!travel(0, -1)) break;
        }
        for (let step = 0; step < survey.steps && game.cargoCount < game.stats.capacity; step++) {
          if (!travel(survey.dx, 0)) break;
        }
      }
    }
    assert.ok(game.state.y > 0, `seed ${seed}, trip ${trip}`);
    assert.ok(game.startReturn(), `seed ${seed}, stranded trip ${trip}`);
    for (let frame = 0; frame < 3000 && !game.onSurface; frame++) {
      game.tick(0.025);
      time += 0.025;
    }
    assert.ok(game.onSurface, `seed ${seed}, exceeded return time`);
    game.sell();
    game.drainEvents();
    if (time <= 300) shortSession = { time, drill: game.stats.drill, depth: game.state.depthRecord };
    if (game.state.achievements.deepest) return { game, trip, time, shortSession };
  }
  assert.fail(`seed ${seed}, progression stopped at ${game.state.depthRecord} m`);
}

test('short and full progression work without ads or rescue across independent worlds', context => {
  for (const seed of [1, 101, 1234567]) {
    const { game, trip, time, shortSession } = completeExpeditions(seed);
    assert.ok(shortSession.drill >= 2 && shortSession.depth >= 72);
    assert.ok(time <= 45 * 60);
    assert.equal(game.state.depthRecord, (HEIGHT - 1) * METERS_PER_TILE);
    assert.equal(game.state.rescues, 0);
    assert.ok(game.state.discovered.iridium > 0);
    context.diagnostic(`seed ${seed}: ${trip} trips, ${Math.round(time)}s to 720m; ${shortSession.depth}m by ${Math.round(shortSession.time)}s`);
  }
});
