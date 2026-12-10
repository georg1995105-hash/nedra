import {BIOMES,HUB_X,WIDTH} from './world.js';

const descriptions = [
  ['Геода','Geode'], ['Окаменелость','Fossil'], ['Древний керн','Ancient Core'],
  ['Кристальный грот','Crystal Grotto'], ['Метеоритный осколок','Meteorite Fragment'],
  ['Редкий геотермальный источник','Geothermal Vent'], ['Затерянная жила','Lost Vein'],
  ['Образец мантии','Mantle Sample'], ['Глубинная геода','Deep Geode'], ['Реликтовый минерал','Relict Mineral'],
  ['Кристалл бездны','Abyss Crystal'], ['Геологический архив','Geological Archive'],
];
const cached = new Map();
function hash(seed,n){let h=(seed^Math.imul(n+1,0x9e3779b1))>>>0;h=Math.imul(h^(h>>>16),0x7feb352d);return (h^(h>>>15))>>>0;}

// Every region has a single permanent survey discovery, far from the old shaft.
// The coordinates are deterministic; the player must actually reach the sample.
export function expeditionSites(seed){
  if(cached.has(seed))return cached.get(seed);
  const sites=BIOMES.map((biome,i)=>{
    const h=hash(seed,i);
    const side=i%2===0?-1:1;
    const x=HUB_X+side*(35+h%44);
    const y=Math.min(biome.to-2,biome.from+Math.max(3,Math.floor((biome.to-biome.from)*(.35+(h%31)/100))));
    const [name,en]=descriptions[i];
    return Object.freeze({id:'site'+i,name,en,x:Math.max(2,Math.min(WIDTH-3,x)),y,rank:i+1,reward:Math.round(80*1.75**i)});
  });
  if(cached.size>=4) cached.delete(cached.keys().next().value);
  cached.set(seed,sites); return sites;
}
export function researchBonus(state) { return Math.min(36,3*Object.values(state.expeditions??{}).filter(value=>value==='complete').length); }
export function nearestSite(state,rank){
  return expeditionSites(state.seed).filter(s=>s.rank<=rank && !state.expeditions?.[s.id])
    .sort((a,b)=>Math.hypot(a.x-state.x,a.y-state.y)-Math.hypot(b.x-state.x,b.y-state.y))[0];
}
export function visitSite(game){
  const state=game.state;
  for(const site of expeditionSites(state.seed)){
    if(state.x!==site.x||state.y!==site.y||state.expeditions?.[site.id])continue;
    (state.expeditions??={})[site.id]='sample';
    game.events.push({type:'siteFound',site});
  }
}
export function returnSites(game,safe){
  const state=game.state;
  if(!state.expeditions)return;
  for(const site of expeditionSites(state.seed)){
    if(state.expeditions[site.id]!=='sample')continue;
    if(!safe){delete state.expeditions[site.id];continue;}
    state.expeditions[site.id]='complete';
    state.credits+=site.reward;state.earned+=site.reward;
    game.events.push({type:'siteDelivered',site});
  }
}
export function validExpeditions(book){
  return book===undefined || (!!book && typeof book==='object'&&!Array.isArray(book)&&Object.entries(book).every(([id,value])=>/^site(?:[0-9]|1[01])$/.test(id)&&['sample','complete'].includes(value)));
}
