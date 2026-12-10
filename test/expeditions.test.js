import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,createState,MAX_LEVEL} from '../src/core/game.js';
import {encodeSave,decodeSave} from '../src/core/save.js';
import {expeditionSites,nearestSite} from '../src/core/expeditions.js';
import {BIOMES,HUB_X,WIDTH,HEIGHT,OLD_WIDTH,OLD_HEIGHT,X_OFFSET,tileAt,tileIndex} from '../src/core/world.js';

function run(game,dx,dy){
  assert.ok(game.beginStep({x:dx,y:dy}));
  while(game.step)game.tick(.2);
}
function fixture(seed=42){
  const state=createState(seed);
  for(const key of Object.keys(state.upgrades))state.upgrades[key]=MAX_LEVEL;
  const game=createGame(state);game.refill();return game;
}
function legacyEnvelope(payload){
  const version=3;let hash=0x811c9dc5;
  for(const ch of JSON.stringify({version,payload})) hash=Math.imul(hash^ch.charCodeAt(0),0x01000193);
  return JSON.stringify({format:'nedra',version,payload,checksum:(hash>>>0).toString(16).padStart(8,'0')});
}

test('expanded world has 3x width, 2x depth and preserves old v3 save coordinates, contracts and excavation',()=>{
  assert.equal(WIDTH,OLD_WIDTH*3);assert.equal(HEIGHT-1,(OLD_HEIGHT-1)*2);
  const old=createState(123); old.x=OLD_WIDTH-1;old.y=300;old.depthRecord=1200;
  old.credits=225000;old.upgrades={drill:20,motor:20,cargo:20,battery:20,scanner:20};
  old.achievements={core1200:true,masterCatalog:true};old.removed[OLD_WIDTH*300+old.x]=true;
  old.contracts={serial:0,completed:0,active:{kind:'sector',column:15,target:500,reward:100,progress:0}};
  const state=decodeSave(legacyEnvelope(old));assert.ok(state);
  assert.equal(state.x,old.x+X_OFFSET);assert.equal(state.y,300);assert.equal(state.credits,old.credits);
  assert.deepEqual(state.upgrades,old.upgrades);assert.deepEqual(state.achievements,old.achievements);
  assert.equal(state.contracts.active.column,15+X_OFFSET);
  assert.equal(tileAt(state,state.x,300).rock,'air');
  assert.deepEqual(decodeSave(encodeSave(state)),state);
});

test('permanent discoveries span both extended sides, require safe return and pay exactly once',()=>{
  const game=fixture();const sites=expeditionSites(game.state.seed);
  assert.equal(sites.length,BIOMES.length);
  assert.ok(sites.every(s=>Math.abs(s.x-HUB_X)>31));
  assert.ok(sites.some(s=>s.x<HUB_X)&&sites.some(s=>s.x>HUB_X));
  assert.notDeepEqual(expeditionSites(1),sites);
  const site=sites[0];assert.equal(nearestSite(game.state,1).id,site.id);
  game.state.x=site.x;
  for(let y=1;y<=site.y;y++)run(game,0,1);
  assert.equal(game.state.expeditions[site.id],'sample');
  assert.equal(nearestSite(game.state,1),undefined);
  const snapshot=decodeSave(encodeSave(game.state));assert.equal(snapshot.expeditions[site.id],'sample');
  assert.ok(game.rescue());assert.equal(game.state.expeditions[site.id],undefined);
  game.state.x=site.x;for(let y=1;y<=site.y;y++)run(game,0,1);
  const credits=game.state.credits;
  assert.ok(game.startReturn());while(!game.onSurface)game.tick(.2);
  assert.equal(game.state.expeditions[site.id],'complete');assert.equal(game.state.credits,credits+site.reward);
  for(let y=1;y<=site.y;y++)run(game,0,1);
  assert.ok(game.startReturn());while(!game.onSurface)game.tick(.2);
  assert.equal(game.state.credits,credits+site.reward);
});
test('largest tile indexes support return navigation above 32767 and saves',()=>{
  const game=fixture();game.state.x=WIDTH-4;game.state.y=HEIGHT-1;game.state.depthRecord=(HEIGHT-1)*4;
  for(let y=1;y<HEIGHT;y++)game.state.removed[tileIndex(game.state.x,y)]=true;
  assert.ok(tileIndex(game.state.x,game.state.y)>32767);
  assert.ok(game.startReturn());for(let i=0;i<5000&&!game.onSurface;i++)game.tick(.2);
  assert.ok(game.onSurface);assert.ok(decodeSave(encodeSave(game.state)));
});

test('research upgrades ore sale permanently without changing legacy balance',()=>{
 const game=fixture();game.state.cargo={gold:100};
 assert.equal(game.sellValue,3900);
 game.state.expeditions={site0:'complete',site1:'sample',site2:'complete'};
 assert.equal(game.sellValue,4134);
 assert.equal(game.sell(),4134);
 assert.deepEqual(decodeSave(encodeSave(game.state)).expeditions,game.state.expeditions);
});

test('all 12 remote samples can be surveyed in normal play without rescue or ads',()=>{
 const game=fixture(314159);const sites=expeditionSites(game.state.seed);
 for(const site of sites){
   while(game.state.x!==site.x)run(game,Math.sign(site.x-game.state.x),0);
   while(game.state.y<site.y)run(game,0,1);
   assert.equal(game.state.expeditions[site.id],'sample');
   assert.ok(game.startReturn());
   let iterations=0;while(!game.onSurface&&iterations++<10000)game.tick(.2);
   assert.ok(game.onSurface);assert.equal(game.state.expeditions[site.id],'complete');game.sell();
 }
 assert.equal(game.state.rescues,0);
 assert.equal(Object.values(game.state.expeditions).filter(x=>x==='complete').length,12);
 assert.ok(decodeSave(encodeSave(game.state)));
});
