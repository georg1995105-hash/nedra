import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame,createState} from '../src/core/game.js';
import {HUB_X,HEIGHT,WIDTH,tileAt,tileIndex,waterAt,waterDepthAt,invalidateWater} from '../src/core/world.js';
import {encodeSave,decodeSave} from '../src/core/save.js';

function findLake(seed) {
  const state=createState(seed);
  for(let y=12;y<200;y++)for(let x=1;x<WIDTH-1;x++){
    if(waterAt(state,x,y)&&[[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dy])=>tileAt(state,x+dx,y+dy).rock==='air'&&!waterAt(state,x+dx,y+dy))) return {state,x,y};
  }
  throw Error('No lake');
}
test('water fills connected cavities bottom-up, has shared levels and conserves volume after excavation',()=>{
  for(const seed of [1,42,12345]){
    const state=createState(seed);let volume=0,opening=null;
    for(let y=1;y<HEIGHT;y++)for(let x=0;x<WIDTH;x++){
      const depth=waterDepthAt(state,x,y);if(!depth)continue;
      volume+=depth;
      assert.equal(tileAt(state,x,y).rock,'air');
      if(y+1<HEIGHT&&tileAt(state,x,y+1).rock==='air')assert.equal(waterDepthAt(state,x,y+1),1,'water cannot float over open lower passage');
      if(x+1<WIDTH&&tileAt(state,x+1,y).rock==='air')assert.equal(waterDepthAt(state,x+1,y),depth,'connected row has one water level');
      if(!opening&&y+1<HEIGHT&&tileAt(state,x,y+1).rock!=='air')opening={x,y:y+1};
    }
    assert.ok(volume>20&&volume<WIDTH*HEIGHT*.15);assert.ok(opening);
    state.removed[tileIndex(opening.x,opening.y)]=true;
    invalidateWater(state);
    assert.ok(waterDepthAt(state,opening.x,opening.y)>0,'water flows into newly opened lower cell');
    let after=0;
    for(let y=1;y<HEIGHT;y++)for(let x=0;x<WIDTH;x++)after+=waterDepthAt(state,x,y);
    assert.ok(Math.abs(volume-after)<1e-6,'water volume is conserved');
    const restored={...state,removed:{...state.removed}};
    assert.equal(waterDepthAt(restored,opening.x,opening.y),waterDepthAt(state,opening.x,opening.y));
  }
});
test('entering natural water slows movement but preserves energy, cargo and saved world',()=>{
 const {state,x,y}=findLake(42);
 const [dx,dy]=[[-1,0],[1,0],[0,-1],[0,1]].find(([dx,dy])=>tileAt(state,x+dx,y+dy).rock==='air'&&!waterAt(state,x+dx,y+dy));
 state.x=x+dx;state.y=y+dy;state.depthRecord=state.y*4;
 const game=createGame(state);const before=state.energy;
 assert.ok(game.beginStep({x:-dx,y:-dy}));
 assert.ok(game.step.duration>.19/game.stats.tunnelSpeedFactor);
 assert.equal(game.step.energy,game.energyCost({drill:0,energy:.48}));
 while(game.step)game.tick(.15);
 assert.ok(game.drainEvents().some(e=>e.type==='water'));
 assert.ok(state.energy<before);
 const restored=decodeSave(encodeSave(state));
 assert.equal(waterAt(restored,x,y),true);
 assert.deepEqual(restored.cargo,state.cargo);
});

test('incremental flooding after connected excavations matches a clean reload',()=>{
 const {state,x,y}=findLake(42);
 for(let row=y;row<y+8;row++)for(let col=x-2;col<=x+2;col++){
   if(tileAt(state,col,row).rock==='air')continue;
   state.removed[tileIndex(col,row)]=true;invalidateWater(state,col,row);
   const fresh={...state,removed:{...state.removed}};
   for(let cy=y-4;cy<=y+9;cy++)for(let cx=x-5;cx<=x+5;cx++){
      assert.equal(waterDepthAt(state,cx,cy),waterDepthAt(fresh,cx,cy));
   }
 }
});
