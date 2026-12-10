import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, createState } from '../src/core/game.js';
import { activeContract, offersFor, acceptContract, cancelContract, validContracts } from '../src/core/contracts.js';
import { decodeSave, encodeSave, loadGame, saveGame, SAVE_KEY } from '../src/core/save.js';
import { HUB_X, WIDTH } from '../src/core/world.js';

function move(game, x, y) {
  const before = [game.state.x,game.state.y];
  game.tick(.01,{x,y});
  while (game.step) game.tick(.2);
  return before[0] !== game.state.x || before[1] !== game.state.y;
}
function descend(game,depth) {
  while (game.state.y < depth/4) assert.ok(move(game,0,1));
}
function ascend(game) {
  while (game.state.y > 0) assert.ok(move(game,0,-1));
}
function storage() {
  const values = new Map();
  return {getItem:key => values.get(key) ?? null,setItem:(key,value) => values.set(key,value)};
}

test('contracts are optional, deterministic, rotate orders, and skip depleted deposits', () => {
  const game = createGame(createState(42));
  const board = offersFor(game);
  assert.equal(activeContract(game.state),null);
  assert.deepEqual(offersFor(game),board);
  assert.deepEqual(board.map(item => item.kind),['survey','sector','haul','ore']);
  const orders = new Set();
  for (let index=0;index<12;index++) {
    orders.add(JSON.stringify(offersFor(game)));
    assert.ok(acceptContract(game,'haul'));
    assert.equal(acceptContract(game,'ore'),false);
    assert.ok(cancelContract(game));
  }
  assert.ok(orders.size > 3);
  assert.equal(game.state.contracts.serial,12);
  assert.equal(game.state.contracts.completed,0);
  const oldCredits = game.state.credits;
  assert.equal(oldCredits,24);
  for(let y=1;y<=5;y++) for(let x=0;x<WIDTH;x++) game.state.removed[y*WIDTH+x] = true;
  assert.deepEqual(offersFor(game).map(item => item.kind),['survey','sector']);
});

test('survey bonus requires reaching target and safely returning, not a rescue', () => {
  const game = createGame(createState(42));
  assert.ok(acceptContract(game,'survey'));
  const survey = activeContract(game.state);
  const {target,reward} = survey;
  descend(game,target-4);
  assert.equal(survey.progress,target-4);
  ascend(game);
  assert.equal(survey.progress,0);
  game.sell();
  descend(game,target);
  assert.equal(survey.progress,target);
  assert.ok(game.rescue());
  assert.equal(survey.progress,0);
  assert.equal(game.state.contracts.completed,0);
  game.sell();
  descend(game,target);
  const beforeReturn = game.state.credits;
  ascend(game);
  assert.equal(activeContract(game.state),null);
  assert.equal(game.state.contracts.completed,1);
  assert.equal(game.state.credits,beforeReturn+reward);
  assert.equal(game.drainEvents().filter(event => event.type === 'contractCompleted').length,1);
  game.sell();
  assert.equal(game.state.contracts.completed,1);
});

test('haul progress is recorded at sale and bonus is paid once', () => {
  const game = createGame(createState(42));
  assert.ok(acceptContract(game,'haul'));
  const active = activeContract(game.state);
  descend(game,8);
  assert.equal(active.progress,0);
  assert.ok(game.cargoCount > 0);
  assert.equal(cancelContract(game),false);
  ascend(game);
  const first = game.cargoCount;
  assert.ok(first < active.target);
  assert.ok(game.sell() > 0);
  assert.equal(active.progress,first);
  // Continue through the already excavated tunnel and collect more deposits.
  descend(game,40);
  assert.ok(game.cargoCount >= active.target-first);
  ascend(game);
  const prior = game.state.credits;
  const value = game.sell();
  assert.equal(game.state.credits,prior+value+active.reward);
  assert.equal(game.state.contracts.completed,1);
  assert.equal(activeContract(game.state),null);
  assert.equal(game.sell(),0);
  assert.equal(game.state.credits,prior+value+active.reward);
});

test('old saves stay unchanged, active assignments round trip, invalid data is rejected', () => {
  const prior = createState(42);
  assert.deepEqual(decodeSave(encodeSave(prior)),prior);
  const store = storage();
  store.setItem(SAVE_KEY,encodeSave(prior));
  const initial = loadGame(store);
  const game = createGame(initial.state);
  assert.ok(acceptContract(game,'survey'));
  descend(game,4);
  assert.ok(saveGame(game.state,store));
  const reopened = loadGame(store);
  assert.deepEqual(reopened.state.contracts,game.state.contracts);
  assert.ok(validContracts(reopened.state.contracts));
  reopened.state.contracts.active.progress = -1;
  assert.equal(decodeSave(encodeSave(reopened.state)),null);
  reopened.state.contracts.active.progress = 4;
  reopened.state.contracts.completed = 99;
  assert.equal(decodeSave(encodeSave(reopened.state)),null);
});

test('specific ore contract counts only matching sale and accepts a fresh assignment at base', () => {
  const game = createGame(createState(42));
  const ore = offersFor(game).find(item=>item.kind==='ore');
  assert.ok(acceptContract(game,'ore'));
  // Simulate actual sale path with a preloaded cargo manifest to verify
  // accounting independent of procedural world route.
  const other = ore.ore === 'coal' ? 'copper' : 'coal';
  game.state.cargo = {[other]:2};
  assert.equal(acceptContract(game,'survey'),false);
  game.sell();
  assert.equal(activeContract(game.state).progress,0);
  game.state.cargo = {[ore.ore]:ore.target};
  const before = game.state.credits;
  const sale = game.sell(2);
  assert.equal(game.state.credits,before+sale+ore.reward);
  assert.equal(game.state.contracts.completed,1);
  assert.ok(acceptContract(game,'survey'));
});

test('sector assignment requires lateral exploration, not the central drill shaft', () => {
  const game = createGame(createState(42));
  assert.ok(acceptContract(game,'sector'));
  const sector = activeContract(game.state);
  descend(game,sector.target);
  assert.equal(sector.progress,0);
  ascend(game);
  assert.equal(sector.progress,0);
  // Surface travel costs no battery; then drill into the requested sector.
  while (game.state.x !== sector.column) assert.ok(move(game,Math.sign(sector.column-game.state.x),0));
  descend(game,sector.target);
  assert.equal(sector.progress,sector.target);
  assert.ok(Math.abs(game.state.x-HUB_X)>=4);
  const credits = game.state.credits;
  ascend(game);
  assert.equal(game.state.credits,credits+sector.reward);
  assert.equal(game.state.contracts.completed,1);
});
