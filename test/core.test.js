import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { ACHIEVEMENTS, LEGACY_RANKS, MAX_LEVEL, METERS_PER_TILE, createGame, createState } from '../src/core/game.js';
import { BACKUP_KEY, SAVE_KEY, SAVE_VERSION, decodeSave, encodeSave, loadGame, saveGame } from '../src/core/save.js';
import { BIOMES, HEIGHT, OLD_WIDTH, OLD_HEIGHT, X_OFFSET, HUB_X, LEGACY_BOTTOM, LEGACY_ORES, ORES, ROCKS, WIDTH, tileAt, tileIndex } from '../src/core/world.js';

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
  const legacyHashes = [
    [0, '5ac8b288dbc690b6d498d73cf32a770d9f035664e74894509e1bd1d4197c79b4'],
    [1, '956b98a721300ed9ef40b904f34e7933d54b60436d9069f3012d4e42eb88627c'],
    [7, '05a43e2deca8364a989f0637a0885db4a49dfa5740df3d4942cee57a5c6d7c49'],
    [11, '1bda0ac986d373c6caae74cb6ca63131a299a58b8a7ae2087f805135710175a7'],
    [42, '2f236de593a06c15335cd0289c5f47fc1ec704f140a4cf0e0a1880a15b24b5fa'],
    [101, '7551ff550fc170b2a953872cd1a30ac712dfaf04b336df742c353c0873311699'],
    [1001, '6ca9dc661032a8775d17807bcd11681b3194437a31def3d120e37864e7f7937c'],
    [11111, 'f4179c42331da66d5d2b1718da7be491eb500215ed3aa641bb7bdb04a316d19a'],
    [1234567, 'd9ed5f1ee9621f0fca9e25e5d4a1004d48c0174768d489fe3f84c2ad685a1f6b'],
    [0xffffffff, '24a5052bfe5c4807b4b67c4c1445b30e8a446b6261b88c67ea7c178fecbbbec8'],
  ];
  const footprints = new Set();
  for (const [seed, legacyHash] of legacyHashes) {
    const a = createState(seed);
    const b = createState(seed);
    const counts = {};
    const legacy = [];
    let caves = 0;
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const tile = tileAt(a, x, y);
        assert.equal(tile, tileAt(b, x, y));
        if (y <= LEGACY_BOTTOM && x>=X_OFFSET && x<X_OFFSET+OLD_WIDTH) legacy.push(tile);
        if (y > 0 && tile.rock === 'air') caves++;
        if (tile.ore) counts[tile.ore] = (counts[tile.ore] ?? 0) + tile.richness;
      }
    }
    assert.equal(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'), legacyHash);
    assert.ok(caves > WIDTH*HEIGHT*.15 && caves < WIDTH*HEIGHT*.50, `seed ${seed}, caves ${caves}`);
    for (const id of Object.keys(ORES)) assert.ok(counts[id] >= 15, `seed ${seed}, mineral ${id}`);
    assert.ok(counts.iridium > 0 && counts.diamond > 0);
    assert.deepEqual(tileAt(a, HUB_X, LEGACY_BOTTOM), { rock: tileAt(a, HUB_X, LEGACY_BOTTOM).rock, ore: 'iridium', richness: 3 });
    assert.equal(tileAt(a, HUB_X, HEIGHT - 1).ore, 'opal');
    for (const [level, biome] of BIOMES.slice(1).entries()) {
      for (let x = 0; x < WIDTH; x++) assert.equal(ROCKS[tileAt(a, x, biome.from).rock].drill, level + 2);
    }
    footprints.add(JSON.stringify([caves, counts]));
  }
  assert.equal(footprints.size, 10);
});

test('all thirty-two ranks expose their actual improvement and never require inaccessible rock', () => {
  const statsOf = {
    drill: 'drillSpeed', motor: 'speedFactor', battery: 'energy', cargo: 'capacity', scanner: 'scanRadius',
  };
  const geologicRanks = [1, 2, 4, 6, 8, 11, 14, 17, 21, 24, 27, 30];
  for (const [id, stat] of Object.entries(statsOf)) {
    const game = createGame(createState(317));
    game.state.credits = 10_000_000;
    let oldCost = 0;
    let oldDepth = 0;
    for (let rank = 2; rank <= MAX_LEVEL; rank++) {
      const quote = game.upgradeQuote(id);
      assert.equal(quote.nextLevel, rank);
      assert.equal(quote.max, MAX_LEVEL);
      assert.ok(quote.cost > oldCost);
      assert.ok(quote.requiredDepth >= oldDepth);
      assert.ok(quote.nextStats[stat] > game.stats[stat]);
      if (id === 'motor') assert.ok(quote.nextStats.energyFactor < game.stats.energyFactor);
      if (id === 'drill') {
        assert.equal(quote.nextStats.drill, geologicRanks.filter(unlock => unlock <= rank).length);
        assert.ok(quote.requiredDepth <= BIOMES[game.stats.drill - 1].to * METERS_PER_TILE);
      }
      if (quote.requiredDepth > 0) {
        game.state.depthRecord = quote.requiredDepth - METERS_PER_TILE;
        const locked = game.upgradeQuote(id);
        assert.deepEqual(locked.nextStats, quote.nextStats);
        assert.equal(locked.available, false);
        assert.equal(game.buy(id), false);
      }
      game.state.depthRecord = quote.requiredDepth;
      assert.ok(game.buy(id));
      assert.deepEqual(game.stats, quote.nextStats);
      oldCost = quote.cost;
      oldDepth = quote.requiredDepth;
    }
    assert.deepEqual(game.upgradeQuote(id), {
      id, level: MAX_LEVEL, nextLevel: null, max: MAX_LEVEL, cost: null, requiredDepth: null, available: false, nextStats: null,
    });
  }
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

test('rescue keeps the most valuable half of the cargo and liquidates the remainder', () => {
  const game = createGame(createState(1));
  down(game, 8);
  const { credits, discovered, depthRecord, earned, removed } = game.state;
  const cargo = { ...game.state.cargo };
  const before = game.cargoCount;
  game.state.energy = 0;
  assert.equal(press(game, 0, -1), 0);
  assert.ok(game.drainEvents().some(event => event.type === 'blocked' && event.reason === 'energy'));
  assert.ok(game.rescue());
  assert.equal(game.state.energy, game.stats.energy);
  assert.equal(game.state.hull, game.stats.hull);
  assert.equal(game.state.x, HUB_X);
  assert.equal(game.state.y, 0);
  const compensation = Object.entries(cargo).reduce((total, [ore, units]) => {
    return total + (units - (game.state.cargo[ore] ?? 0)) * Math.floor(ORES[ore].value / 3);
  }, 0);
  assert.ok(compensation > 0);
  assert.equal(game.state.credits, credits + compensation);
  assert.equal(game.state.earned, earned + compensation);
  assert.equal(game.state.soldTotal, 0);
  assert.equal(game.state.achievements.firstSale, undefined);
  assert.equal(game.state.discovered, discovered);
  assert.equal(game.state.depthRecord, depthRecord);
  assert.equal(game.state.removed, removed);
  assert.equal(game.cargoCount, Math.ceil(before / 2));
  assert.deepEqual(game.drainEvents().find(event => event.type === 'rescue'), {
    type: 'rescue', x: HUB_X, y: 0, lost: before - game.cargoCount, value: game.sellValue, compensation,
  });
  assert.ok(game.sell() > 0);
  assert.equal(game.rescue(), false);
});

test('exhausting starter ore through rescues and optional purchases still permits the next drill', () => {
  const game = createGame(createState(1));
  const surfaceCredits = game.state.credits;
  const lastRow = BIOMES[0].to;
  let compensation = 0;
  for (let x = 0; x < WIDTH; x++) {
    for (let y = 1; y <= lastRow; y++) {
      if (game.onSurface) {
        while (game.state.x !== x) assert.ok(press(game, Math.sign(x - game.state.x), 0));
        down(game, y - 1);
      }
      const hold = game.cargoCount;
      down(game, 1);
      if (game.cargoCount > hold || y === lastRow) {
        assert.ok(game.rescue());
        compensation += game.drainEvents().find(event => event.type === 'rescue').compensation;
      }
    }
  }
  for (let y = 1; y <= lastRow; y++) {
    for (let x = 0; x < WIDTH; x++) assert.equal(tileAt(game.state, x, y).ore, null);
  }
  assert.ok(game.state.rescues > 100);
  assert.ok(compensation > 0);
  assert.equal(game.state.credits, surfaceCredits + compensation);
  assert.equal(game.state.achievements.firstSale, undefined);
  assert.equal(game.drillRecoveryQuote(), 0);
  assert.ok(game.sell() > 0);
  assert.ok(game.upgradeQuote('drill').available);
  for (let rank = 2; rank <= 3; rank++) {
    for (const id of ['motor', 'battery', 'cargo', 'scanner']) assert.ok(game.buy(id));
  }
  game.state.credits = 52; // simulate previous investments after exhausting expanded starter zone
  assert.equal(game.buy('drill'), false);
  assert.equal(game.drillRecoveryQuote(), 53);
  const earned = game.state.earned;
  assert.ok(game.recoverDrill());
  assert.equal(game.stats.drill, 2);
  assert.equal(game.state.credits, 0);
  assert.equal(game.state.earned, earned);
  assert.equal(game.recoverDrill(), false);
  down(game, lastRow + 1);
  assert.equal(game.state.y, BIOMES[1].from);
});

test('drill recovery requires a reached barrier and insufficient remaining ore', () => {
  const game = createGame(createState(1));
  assert.equal(game.drillRecoveryQuote(), 0);
  game.state.depthRecord = BIOMES[0].to * METERS_PER_TILE;
  assert.ok(game.state.credits < game.upgradeQuote('drill').cost);
  assert.equal(game.drillRecoveryQuote(), 0);
  assert.equal(game.recoverDrill(), false);
  game.state.upgrades.drill = 17;
  game.state.depthRecord = (HEIGHT - 1) * METERS_PER_TILE;
  assert.ok(game.upgradeQuote('drill').cost);
  assert.equal(game.drillRecoveryQuote(), 0);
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
  const legacy = { ...state, x:state.x-X_OFFSET };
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

test('legacy deep mines, inventory, rewards and exact capacity survive the rank expansion', () => {
  const store = storage();
  const prior = createState(42);
  prior.upgrades = { drill: 5, motor: 4, battery: 5, cargo: 3, scanner: 2 };
  prior.y = LEGACY_BOTTOM;
  prior.depthRecord = LEGACY_BOTTOM * METERS_PER_TILE;
  prior.energy = 409.125;
  prior.hull = 87.6;
  prior.credits = 5167;
  prior.cargo = { silver: 2, iridium: 3 };
  prior.discovered = Object.fromEntries(LEGACY_ORES.map(id => [id, 14]));
  prior.achievements = { firstSale: true, deepest: true, archivist: true };
  prior.fieldChargeUsed = true;
  for (let y = 1; y <= LEGACY_BOTTOM; y++) prior.removed[tileIndex(HUB_X, y)] = true;
  store.setItem(SAVE_KEY, withVersion({...prior,x:prior.x-X_OFFSET,removed:Object.fromEntries(Object.keys(prior.removed).map(k=>[Math.floor(k/WIDTH)*OLD_WIDTH+(k%WIDTH)-X_OFFSET,true]))}, 2));
  const session = loadGame(store);
  const mapped = Object.fromEntries(Object.entries(prior.upgrades).map(([id, rank]) => [id, LEGACY_RANKS[rank - 1]]));
  assert.deepEqual(session.state, { ...prior, upgrades: mapped });
  const game = createGame(session.state);
  assert.equal(game.stats.drill, 5);
  assert.equal(game.stats.hull, 132);
  assert.equal(game.stats.energy, 690);
  assert.equal(game.stats.capacity, 30);
  assert.equal(game.stats.scanRadius, 4);
  assert.equal(tileAt(game.state, HUB_X, LEGACY_BOTTOM).rock, 'air');
  assert.equal(press(game, 0, 1), 0);
  assert.ok(game.drainEvents().some(event => event.reason === 'drill' && event.required === 11));
  assert.ok(game.startReturn());
  for (let frame = 0; frame < 250 && !game.onSurface; frame++) game.tick(.2);
  assert.ok(game.onSurface);
  assert.equal(game.sell(), 766);
  assert.equal(game.state.credits, 5167 + 766);
  assert.equal(game.state.achievements.deepest, true);
  assert.equal(game.state.achievements.core1200, undefined);
  assert.equal(game.state.achievements.masterCatalog, undefined);
  assert.ok(game.buy('drill'));
  assert.equal(game.state.upgrades.drill, 9);
  assert.ok(saveGame(game.state, store));
  assert.equal(JSON.parse(store.getItem(SAVE_KEY)).version, SAVE_VERSION);
  assert.deepEqual(loadGame(store).state, game.state);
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
  let stalledSales = 0;
  for (let trip = 1; trip <= 150; trip++) {
    while (game.buy('drill')) {
      // Save for access to new rock before buying optional equipment.
    }
    const deepestRow = game.state.depthRecord / METERS_PER_TILE;
    if (game.stats.energy < 98 + deepestRow * (deepestRow>300?5:1)) game.buy('battery');
    if (game.stats.hull < 67 + deepestRow * (deepestRow>300?1.4:.50)) game.buy('motor');
    if (game.stats.capacity < 16 + deepestRow * (deepestRow>300?.55:.31)) game.buy('cargo');

    function travel(x, y) {
      const rock = ROCKS[tileAt(game.state, game.state.x + x, game.state.y + y).rock];
      const reserve = game.returnCost + game.energyCost(ROCKS.air) + 1;
      if (game.state.energy < reserve + game.energyCost(rock)) return false;
      const duration = press(game, x, y);
      time += duration;
      return duration > 0;
    }

    if (stalledSales > 0) {
      const direction = stalledSales % 2 ? 1 : -1;
      const approach = Math.min(20, 2 + stalledSales);
      for (let step = 0; step < approach; step++) {
        if (!travel(direction, 0)) break;
      }
    }
    for (let branch = 0; branch < 4; branch++) {
      while (game.state.y < HEIGHT - 1 && game.cargoCount < game.stats.capacity && travel(0, 1)) {
        // Prefer a new depth; choose another branch at the rock or energy limit.
      }
      if (game.cargoCount >= game.stats.capacity || game.state.y >= HEIGHT - 1) break;
      const survey = bestLateralSurvey(game);
      if (!survey) break;
      for (let step = 0; step < survey.backtrack; step++) {
        if (!travel(0, -1)) break;
      }
      let advanced = false;
      for (let step = 0; step < survey.steps && game.cargoCount < game.stats.capacity; step++) {
        if (!travel(survey.dx, 0)) break;
        advanced = true;
      }
      if (!advanced) break;
    }
    assert.ok(game.state.y > 0, `seed ${seed}, trip ${trip}`);
    assert.ok(game.startReturn(), `seed ${seed}, stranded trip ${trip}`);
    for (let frame = 0; frame < 6000 && !game.onSurface; frame++) {
      game.tick(0.025);
      time += 0.025;
    }
    assert.ok(game.onSurface, `seed ${seed}, exceeded return time`);
    stalledSales = game.sell() ? 0 : stalledSales + 1;
    game.drainEvents();
    if (time <= 300) shortSession = { time, ranks: { ...game.state.upgrades }, depth: game.state.depthRecord };
    if (game.state.achievements.horizon2400) return { game, trip, time, shortSession };
  }
  assert.fail(`seed ${seed}, progression stopped at ${game.state.depthRecord} m`);
}

test('short and full progression work without ads or rescue across independent worlds', context => {
  for (const seed of [1, 42, 101, 1234567]) {
    const { game, trip, time, shortSession } = completeExpeditions(seed);
    assert.ok(shortSession.ranks.drill >= 4 && shortSession.depth >= 176);
    assert.ok(Object.values(shortSession.ranks).every(rank => rank <= 10));
    assert.ok(time <= 180 * 60);
    assert.equal(game.state.depthRecord, (HEIGHT - 1) * METERS_PER_TILE);
    assert.equal(game.state.rescues, 0);
    assert.equal(game.state.achievements.deepest, true);
    for (const id of ['iridium', 'benitoite', 'sulfur']) assert.ok(game.state.discovered[id] > 0);
    context.diagnostic(`seed ${seed}: ${trip} trips, ${Math.round(time)}s to 2400m; ${shortSession.depth}m and drill rank ${shortSession.ranks.drill} by ${Math.round(shortSession.time)}s`);
  }
});

test('full workshop progression after deep horizon',context=>{
 const {game, time:priorTime,trip:priorTrips}=completeExpeditions(42);
 let time=priorTime;
 for(let trip=1;trip<=180;trip++){
  for (const id of Object.keys(game.state.upgrades)) while(game.buy(id)){}
  if(Object.values(game.state.upgrades).every(r=>r===MAX_LEVEL)){
    assert.equal(game.state.rescues,0);assert.ok(game.state.achievements.horizon2400);assert.ok(game.state.achievements.horizonCatalog);
    context.diagnostic('Max workshop after '+(priorTrips+trip)+' trips, '+Math.round(time)+' simulated active seconds');return;
  }
  function travel(dx,dy){
   if(!Number.isFinite(game.returnCost))return false;
   const rock=ROCKS[tileAt(game.state,game.state.x+dx,game.state.y+dy).rock];
   if(game.state.energy<game.returnCost+game.energyCost(ROCKS.air)+game.energyCost(rock)+2)return false;
   const elapsed=press(game,dx,dy);time+=elapsed;return elapsed>0;
  }
  // Alternate deeper lateral branches. Existing shafts speed up repeat trips.
  if(trip%3===0){
   const offset=Math.min(75,Math.ceil(trip/3)*3)*(trip%2?1:-1);
   const column=HUB_X+offset;
   while(game.state.x!==column&&travel(Math.sign(column-game.state.x),0)){}
  }
  while(game.state.y<HEIGHT-1&&game.cargoCount<game.stats.capacity&&travel(0,1)){}
  for(let branch=0;branch<5&&game.cargoCount<game.stats.capacity;branch++){
   const survey=bestLateralSurvey(game);if(!survey)break;
   for(let step=0;step<survey.backtrack;step++)if(!travel(0,-1))break;
   let advanced=false;
   for(let step=0;step<survey.steps&&game.cargoCount<game.stats.capacity;step++){
     if(!travel(survey.dx,0))break;advanced=true;
   }
   if(!advanced)break;
  }
  assert.ok(game.startReturn());while(!game.onSurface){game.tick(.2);time+=.2;}
  game.sell();game.drainEvents();
 }
 assert.fail('Failed to max workshop: '+JSON.stringify(game.state.upgrades));
});
