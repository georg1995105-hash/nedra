import {expeditionSites} from './core/expeditions.js';
import { HUB_X, ORES, waterDepthAt } from './core/world.js';
import { drawRig, rigVisualProfile } from './rig.js';
import { clipCave, createTerrain, grit } from './terrain.js';

const TILE = 144; // 1.5× baked ore atlas; geometry remains in 96-unit coordinates
const variants = 8;
const oreIds = Object.keys(ORES);

const mineralForms = {
  lamina: [[-1,-.38],[-.50,-.82],[.55,-.75],[1,-.21],[.72,.59],[-.30,.72],[-.93,.36]],
  nodule: [[-.91,-.20],[-.50,-.83],[.24,-.97],[.48,-.64],[.93,-.33],[1,.36],[.48,.78],[-.30,.91],[-.83,.57]],
  flake: [[-1,-.29],[-.68,-.65],[.19,-.51],[.83,-.96],[1,-.13],[.51,.64],[-.51,.83]],
  barrel: [[-.64,-.91],[.41,-.98],[.91,-.46],[.92,.46],[.38,.86],[-.62,.75],[-.91,.20],[-.91,-.45]],
  prism: [[-.53,-.90],[.24,-1],[.63,-.69],[.64,.72],[.28,.97],[-.37,.94],[-.63,.65],[-.67,-.63]],
  cleaved: [[-.25,-1],[.61,-.54],[.90,-.01],[.48,.72],[-.21,.88],[-.77,.35],[-.93,-.17]],
  tabular: [[-.18,-1],[.32,-.87],[.93,.53],[.71,.78],[-.60,.91],[-.92,.44]],
  crust: [[-.94,.18],[-.70,-.47],[-.09,-.81],[.22,-.52],[.71,-.79],[.95,-.22],[.80,.65],[.08,.88],[-.52,.63]],
};

const mineralProfiles = {
  coal: { form: 'lamina', width: 15, height: 4, grains: 13, vein: 7, sheen: .17 },
  copper: { form: 'nodule', width: 10, height: 8, grains: 12, vein: 3, sheen: .56, metal: true, oxide: '#5e8a68' },
  silver: { form: 'flake', width: 12, height: 6, grains: 11, vein: 3.8, sheen: .84, metal: true },
  gold: { form: 'nodule', width: 10, height: 8, grains: 11, vein: 5.2, sheen: .94, metal: true },
  ruby: { form: 'barrel', width: 9, height: 12, grains: 8, vein: 0, sheen: .63 },
  emerald: { form: 'prism', width: 7, height: 16, grains: 7, vein: 0, sheen: .71 },
  diamond: { form: 'cleaved', width: 13, height: 14, grains: 6, vein: 0, sheen: 1 },
  iridium: { form: 'lamina', width: 14, height: 6, grains: 11, vein: 2.6, sheen: .82, metal: true },
  benitoite: { form: 'tabular', width: 11, height: 13, grains: 7, vein: 0, sheen: .90 },
  sulfur: { form: 'crust', width: 11, height: 8, grains: 16, vein: 0, sheen: .24 },
  rhodium: { form: 'flake', width: 15, height: 7, grains: 9, vein: 2, sheen: .95, metal: true },
  tungsten: { form: 'lamina', width: 11, height: 8, grains: 12, vein: 2, sheen: .70, metal: true },
  platinum: { form: 'nodule', width: 12, height: 7, grains: 10, vein: 1.8, sheen: .94, metal: true },
  palladium: { form: 'flake', width: 9, height: 10, grains: 11, vein: 3.8, sheen: .88, metal: true },
  opal: { form: 'crust', width: 14, height: 11, grains: 7, vein: 0, sheen: .89, oxide: '#c28d9c' },
};

function random(seed) {
  let bits = seed >>> 0;
  return () => {
    bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0;
    return bits / 4294967296;
  };
}

function polygon(g, points, fill, stroke, width = 1) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

function line(g, points, color, width = 1) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

function box(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

// A handful of small, reusable radial sprites avoids creating a gradient for
// every lamp, dust particle, and frame; the cache lives only as long as the canvas.
const lightTextures = new WeakMap();
function radialSprite(g,key,stops) {
  let cache = lightTextures.get(g);
  if (!cache) { cache = new Map(); lightTextures.set(g,cache); }
  if (cache.has(key)) return cache.get(key);
  const canvas = g.canvas.ownerDocument.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64,64,0,64,64,64);
  for (const [offset,color] of stops) gradient.addColorStop(offset,color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,128,128);
  cache.set(key,canvas);
  return canvas;
}
const duskStops = [[0,'#0b141900'],[.16,'#0b141909'],[.39,'#0c161b18'],[.68,'#09111738'],[1,'#070d1255']];
const auraStops = [[0,'#efaa5c56'],[.39,'#efae6730'],[.72,'#e3a26912'],[1,'#e3a26900']];
const lampStops = [[0,'#ffd9a45b'],[.21,'#ffd28c2d'],[1,'#ffd28c00']];
const stationStops = [[0,'#ffb36983'],[1,'#ffb36900']];
const heatStops = [[0,'#ffb65b40'],[.45,'#e6a96715'],[1,'#e6a96700']];
const dustStops = {
  '#ae8763': [[0,'#ae8763'],[1,'#ae876300']],
  '#b78d69': [[0,'#b78d69'],[1,'#b78d6900']],
};

function mineralColor(rgb, shade, reflection = 0) {
  const channel = (shift, light) => Math.round(Math.min(255, ((rgb >>> shift) & 255)*shade + light*reflection));
  return `rgb(${channel(16, 255)},${channel(8, 226)},${channel(0, 187)})`;
}

function mineralVein(g, route, width, rgb, rand) {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  line(g,route,'#15141091',width+3);
  for (let i = 1; i < route.length; i++) {
    const [x,y] = route[i];
    const previous = route[i-1];
    const scale = .31+rand()*.45;
    line(g,[previous,[x,y]],mineralColor(rgb,.55+rand()*.35),width*scale);
    if (i % 2 === 0) {
      const direction = rand() > .5 ? 1 : -1;
      const branch = [[x,y],[x+5,y+7*direction],[x+10+rand()*5,y+(7+rand()*6)*direction]];
      line(g,branch,'#211d19bb',width*.66);
      line(g,branch,mineralColor(rgb,.55+rand()*.35),width*.45);
    }
  }
}

// Rounded native nuggets and angular metallic flakes have a common polished
// surface, unlike transparent gemstone facets. The lighting is pre-rendered
// into the mineral atlas; it adds no per-frame shader or draw calls.
function metalOutline(g, points, rounded) {
  g.beginPath();
  if (rounded) {
    const last = points.at(-1), first = points[0];
    g.moveTo((last[0]+first[0])/2,(last[1]+first[1])/2);
    for (let i=0;i<points.length;i++) {
      const [x,y] = points[i], [nx,ny] = points[(i+1)%points.length];
      g.quadraticCurveTo(x,y,(x+nx)/2,(y+ny)/2);
    }
  } else {
    g.moveTo(...points[0]);
    for (const point of points.slice(1)) g.lineTo(...point);
  }
  g.closePath();
}
function metalGrain(g, light, points, profile, rgb, x, y, width, height, rand) {
  const rounded = profile.form === 'nodule';
  metalOutline(g,points.map(([a,b]) => [a+.65,b+1.35]),rounded);
  g.fillStyle='#0f1011b0';
  g.fill();
  metalOutline(g,points,rounded);
  const polished = g.createLinearGradient(x-width*.48,y-height,x+width*.55,y+height);
  polished.addColorStop(0,mineralColor(rgb,.52));
  polished.addColorStop(.20,mineralColor(rgb,.84));
  polished.addColorStop(.32,mineralColor(rgb,1,.19));
  polished.addColorStop(.43,mineralColor(rgb,.94,.08));
  polished.addColorStop(.63,mineralColor(rgb,.49));
  polished.addColorStop(.83,mineralColor(rgb,.85));
  polished.addColorStop(1,mineralColor(rgb,.60));
  g.fillStyle=polished;
  g.fill();
  g.strokeStyle=mineralColor(rgb,.56);
  g.lineWidth=.65;
  g.stroke();

  g.save();
  g.clip();
  for (let i=0;i<8;i++) {
    const gx=x+(rand()-.5)*width*1.8, gy=y+(rand()-.5)*height*1.6;
    const radius=.35+rand()*.92;
    g.fillStyle= i%3===0 ? '#15141160' : '#fff2c436';
    g.fillRect(gx,gy,radius*1.5,radius);
  }
  if (rounded) {
    // Natural nuggets carry dark pores of varying sizes and irregular rims.
    for (let i=0;i<3;i++) {
      const px=x+(rand()-.5)*width*.85, py=y+(rand()-.5)*height*.85;
      const r=.43+rand()*Math.min(width,height)*.16;
      g.beginPath();g.ellipse(px,py,r,r*.62,rand()*Math.PI,0,Math.PI*2);
      g.fillStyle='#2e251d7a';g.fill();
    }
  }
  g.restore();

  light.save();
  metalOutline(light,points,rounded);
  light.clip();
  light.globalAlpha=profile.sheen*.72;
  const shine = light.createLinearGradient(x-width,y-height,x+width,y+height);
  shine.addColorStop(0,'#fff0c700');
  shine.addColorStop(.29,mineralColor(rgb,.70,.30));
  shine.addColorStop(.39,'#fff9ea');
  shine.addColorStop(.47,'#fef2cc00');
  shine.addColorStop(1,'#fff0c700');
  light.fillStyle=shine;
  light.fillRect(x-width*2,y-height*2,width*4,height*4);
  light.restore();
}

function mineralGrain(g, light, profile, rgb, x, y, width, height, twist, rand) {
  const cos = Math.cos(twist);
  const sin = Math.sin(twist);
  const points = mineralForms[profile.form].map(([u,v]) => {
    const a = u*width*(.72+rand()*.44);
    const b = v*height*(.73+rand()*.46);
    return [x+a*cos-b*sin,y+a*sin+b*cos];
  });
  if (profile.metal) {
    metalGrain(g,light,points,profile,rgb,x,y,width,height,rand);
    return;
  }
  const peak = [x+(rand()-.56)*width*.56,y+(rand()-.69)*height*.52];
  polygon(g,points.map(([a,b]) => [a+.8,b+1.6]),'#181511a8');
  polygon(g,points,mineralColor(rgb,.65+rand()*.25));

  for (let i = 0; i < points.length; i++) {
    const first = points[i];
    const next = points[(i+1)%points.length];
    const vertical = ((first[1]+next[1])/2-y)/Math.max(width,height);
    const shade = .66+rand()*.24+(vertical < -.13 ? .26 : -.07);
    polygon(g,[first,next,peak],mineralColor(rgb,shade));
    if (vertical < -.12) line(g,[first,next],mineralColor(rgb,.92,.15),.9);
    if (vertical < -.035 && rand() < .72) {
      const facet = [first,next,peak.map((value,axis) => value*.43+(first[axis]+next[axis])*.285)];
      light.globalAlpha = profile.sheen*(.18+rand()*.32);
      polygon(light,facet,mineralColor(rgb,.8,.36));
      line(light,[first,next],mineralColor(rgb,.54,.48),.50+rand()*.63);
    }
  }

  for (let grain = 0; grain < 5; grain++) {
    const edge = points[Math.floor(rand()*points.length)];
    const location = peak.map((coordinate,axis) => coordinate+(edge[axis]-coordinate)*rand()*.77);
    const dust = .42+rand()*1.25;
    box(g,location[0],location[1],dust,dust,grain % 2 ? '#0d0e0e48' : '#f7d8aa31');
  }
}

function oreTexture(g, light, id, seed) {
  const rand = random(seed);
  const ore = ORES[id];
  const profile = mineralProfiles[id];
  const rgb = Number.parseInt(ore.color.slice(1),16);
  const slope = (rand()-.54)*.78;
  const side = 40+rand()*15;
  const route = Array.from({length:7},(_,i) => [8+i*12.7,side+(i-3)*slope*8+(rand()-.5)*8]);
  if (profile.vein) mineralVein(g,route,profile.vein,rgb,rand);
  const centerX = 43+rand()*9;
  const centerY = 46+rand()*9;
  const crystalTilt = (rand()-.5)*1.44;
  for (let i = 0; i < profile.grains; i++) {
    const section = Math.floor(rand()*route.length);
    const onVein = route[section];
    const larger = i >= profile.grains-2;
    const scale = larger ? 1.05+rand()*.25 : .28+rand()*.76;
    const spread = larger ? .66 : 1;
    const x = profile.vein ? onVein[0]+(rand()-.5)*11 : centerX+(rand()-rand())*49*spread;
    const y = profile.vein ? onVein[1]+(rand()-.5)*27*spread : centerY+(rand()-rand())*45*spread;
    const width = profile.width*scale;
    const height = profile.height*scale;
    const twist = (profile.vein ? slope : crystalTilt)+(rand()-.5)*1.17;
    mineralGrain(g,light,profile,rgb,x,y,width,height,twist,rand);
    if (profile.oxide && i % 3 === 0) {
      polygon(g,[[x-width,y+1],[x-width*.44,y-height*.36],[x+1,y+height*.39],[x-width*.37,y+height*.41]],profile.oxide+'ae');
    }
  }
}

function createOreAtlas() {
  const surface = document.createElement('canvas');
  surface.width = variants * TILE;
  const reflectionRow = oreIds.length * TILE;
  surface.height = 2 * reflectionRow;
  const g = surface.getContext('2d');
  const tile = document.createElement('canvas');
  const reflected = document.createElement('canvas');
  tile.width = reflected.width = TILE;
  tile.height = reflected.height = TILE;
  const mineral = tile.getContext('2d');
  const light = reflected.getContext('2d');
  for (const [row, id] of oreIds.entries()) {
    for (let col = 0; col < variants; col++) {
      mineral.resetTransform(); light.resetTransform();
      mineral.clearRect(0,0,TILE,TILE);
      light.clearRect(0,0,TILE,TILE);
      mineral.scale(TILE/96,TILE/96); light.scale(TILE/96,TILE/96);
      oreTexture(mineral,light,id,(row+1)*21979+col*317);
      g.drawImage(tile,col*TILE,row*TILE);
      g.drawImage(reflected,col*TILE,row*TILE+reflectionRow);
    }
  }
  return { surface, reflectionRow, variants, size:TILE, rows:new Map(oreIds.map((id,row) => [id,row])) };
}

function sky(g, width, ground, pos, tile, detail, ridge) {
  if (ridge?.naturalWidth) {
    const aspect = ridge.naturalWidth / ridge.naturalHeight;
    const imageW = Math.max(width*1.22,ground*aspect);
    const imageH = imageW/aspect;
    const shift = Math.max(0,Math.min(imageW-width,(imageW-width)/2+(pos-HUB_X*tile)*.105));
    g.save();
    g.beginPath();
    g.rect(0,0,width,ground);
    g.clip();
    g.drawImage(ridge,-shift,ground-imageH,imageW,imageH);
    g.restore();
    return;
  }
  const gradient = g.createLinearGradient(0, 0, 0, Math.max(130, ground));
  gradient.addColorStop(0, '#1e2936');
  gradient.addColorStop(.58, '#777a87');
  gradient.addColorStop(1, '#be9274');
  box(g, 0, 0, width, ground + 1, gradient);
  const haze = g.createRadialGradient(width*.70,ground*.48,0,width*.70,ground*.48,width*.49);
  haze.addColorStop(0, '#ecb68e64');
  haze.addColorStop(1, '#ecb68e00');
  box(g, 0, 0, width, ground, haze);
  for (let layer = 0; layer < 3; layer++) {
    const points = [];
    const step = .69 * tile;
    const phase = pos * (.16 + layer * .12);
    const start = Math.floor(phase / step) - 2;
    const horizon = ground * (.69 + layer * .11);
    for (let i = start; i < start + width / step + 5; i++) {
      const relief = Math.sin(i * .49 + layer) * .45 + Math.sin(i * 1.73 - layer) * .17 + Math.cos(i * 2.8) * .09;
      const x = i * step - phase;
      const y = horizon + relief * Math.min(140, ground * .55);
      points.push([x, y]);
    }
    polygon(g, [...points, [width,ground], [0,ground]], ['#656875','#484957','#31373e'][layer]);
    if (detail && layer < 2) {
      for (let i = 1; i < points.length - 1; i++) {
        const [x,y] = points[i];
        if (y > horizon) continue;
        const [rx,ry] = points[i+1];
        polygon(g, [[x,y], [rx,ry], [rx-9,ry+8], [x+6,y+11], [x-10,y+19]], '#b0b0b43a');
      }
    }
  }
}

function station(g, screenX, ground, size, time) {
  g.save();
  g.translate(screenX, ground);
  g.scale(size / 92, size / 92);
  line(g, [[-360,-35],[-65,-123],[43,-128],[340,-58]], '#231f1e', 2.8);
  line(g, [[-360,-29],[-64,-116],[43,-120],[340,-51]], '#2e2925', 1.1);
  polygon(g, [[-70,1],[-46,-114],[23,-118],[57,1]], '#333131', '#272525', 5);
  polygon(g, [[-55,1],[-36,-109],[11,-111],[38,1]], '#47433c');
  for (let y = -100; y < 0; y += 14) {
    line(g, [[-48+y*-.09,y],[30+y*.16,y]], '#766653', 2.5);
    line(g, [[-47+y*-.09,y],[32+y*.15,y+13]], '#252525', 3.2);
  }
  polygon(g, [[-57,-120],[-45,-134],[23,-138],[34,-122]], '#49392e', '#292423', 3);
  box(g, -184, -46, 118, 47, '#52463b');
  polygon(g, [[-191,-47],[-179,-63],[-82,-62],[-62,-46]], '#373538', '#24272a', 2);
  for (let x = -178; x < -66; x += 7) line(g, [[x,-45],[x,1]], '#221c1e55');
  box(g, -158, -36, 20, 15, '#261f1c');
  box(g, -155, -33, 14, 9, '#e1a45e');
  box(g, -113, -38, 22, 38, '#282721');
  box(g, -110, -34, 3, 10, '#b59462');
  box(g, 60, -26, 83, 27, '#514f47');
  line(g, [[63,-26],[144,-26]], '#97816a', 2);
  for (let x = 64; x < 145; x += 8) line(g, [[x,-25],[x,-1]], '#332c23', 1.4);
  for (const [x,y] of [[-60,-49], [44,-62], [127,-37]]) {
    line(g, [[x,0],[x,y],[x+9,y-4]], '#3a302a', 2.9);
    g.drawImage(radialSprite(g,'station',stationStops),x-26,y-34,68,68);
    box(g, x+5, y-4, 8, 3, '#ffe2a8');
  }
  if (Math.sin(time * 2.4) > .25) box(g, -12, -141, 4, 3, '#e59467');
  line(g, [[-244,0],[195,0]], '#4a4034', 5);
  g.restore();
}

function surfaceStation(g,screenX,ground,size,time,image) {
  if (!image?.naturalWidth) {
    station(g,screenX,ground,size,time);
    return;
  }
  const span = size*6.05;
  const height = span*image.naturalHeight/image.naturalWidth;
  const x = screenX-span*.435, y = ground-height+size*.06;
  g.drawImage(image,x,y,span,height);
  for (const [ox,oy,power] of [[.205,.745,.67],[.35,.67,1],[.52,.675,.83],[.961,.777,.77],[.382,.064,.47]]) {
    const lampX = x+ox*span, lampY = y+oy*height;
    const radius = size*power;
    g.drawImage(radialSprite(g,'stationLamp',lampStops),lampX-radius,lampY-radius,radius*2,radius*2);
  }
}

function aimAt(visual) {
  if (visual.dx) return { x:visual.dx,y:0 };
  if (visual.y < .05 && !visual.drilling) return { x:1,y:0 };
  return { x:.13,y:visual.dy || 1 };
}

function ambientLight(g,view,px,py,aim) {
  const {ground,width,height,size} = view;
  const underground = Math.max(0,ground);
  if (ground >= height) return;
  // Fit the cached falloff around the actual vehicle position, including corners.
  const radius = Math.max(Math.hypot(width,height)*.58,px,width-px,py,height-py);
  g.save();
  g.beginPath();g.rect(0,underground,width,height-underground);g.clip();
  g.drawImage(radialSprite(g,'dusk',duskStops),px-radius,py-radius,radius*2,radius*2);
  const reach = size*1.95*view.profile.lampReach, ax = px+aim.x*size*.52, ay = py+aim.y*size*.50;
  g.globalCompositeOperation = 'screen';
  g.drawImage(radialSprite(g,'aura',auraStops),ax-reach,ay-reach,reach*2,reach*2);
  g.restore();
}

function beamTexture() {
  const surface = document.createElement('canvas');
  surface.width = 224;
  surface.height = 144;
  const g = surface.getContext('2d');
  const beam = g.createImageData(surface.width,surface.height);
  for (let x = 0; x < surface.width; x++) {
    const reach = x/(surface.width-1);
    const width = .035+reach*.67;
    const falloff = (1-reach)**1.37*Math.min(1,reach*13);
    for (let y = 0; y < surface.height; y++) {
      const cross = (y/surface.height*2-1)/width;
      const center = Math.exp(-cross*cross*5.2);
      const edge = Math.exp(-cross*cross*1.35);
      const index = (y*surface.width+x)*4;
      beam.data[index] = 255;
      beam.data[index+1] = 206-reach*27;
      beam.data[index+2] = 145-reach*22;
      beam.data[index+3] = (center*107+edge*53)*falloff;
    }
  }
  g.putImageData(beam,0,0);
  return surface;
}

function headlight(g,view,scene,px,py,aim,beam) {
  const {size,game} = view;
  const x = px + aim.x*size*.38;
  const y = py + aim.y*size*.38 - (aim.y === 0 ? size*.195 : 0);
  const distance = size*(game.visual.drilling ? 2.45 : 3.27)*view.profile.beamReach;
  const angle = Math.atan2(aim.y,aim.x);
  const inMine = game.visual.y > .26;
  g.save();
  if (inMine) clipCave(g,scene,view);
  g.translate(x,y);
  g.rotate(angle);
  g.globalCompositeOperation = 'screen';
  g.drawImage(beam,-size*.025,-distance*.59,distance,distance*1.18);
  if (inMine && view.detail) {
    for (let i = 0; i < 10; i++) {
      const along = (grit(i,307,5)+view.time*(.035+grit(i,19,4)*.03))%1;
      const across = (grit(i,519,6)-.5)*along*distance*.69 + Math.sin(view.time*1.4+i)*size*.04;
      g.globalAlpha = Math.sin(along*Math.PI)*(.19+grit(i,11,8)*.22);
      g.fillStyle = '#ffdbac';
      g.beginPath();
      g.arc(along*distance,across,.45+grit(i,15,12)*1.12,0,Math.PI*2);
      g.fill();
    }
  }
  g.restore();
  return {
    x: (x-view.x0)/size,
    y: (y-view.y0)/size,
    dx: Math.cos(angle),
    dy: Math.sin(angle),
    reach: distance/size,
  };
}

function fracture(g,view) {
  const visual = view.game.visual;
  if (!visual.drilling || visual.progress < .1) return;
  const {x0,y0,size,time} = view;
  const {targetX:x,targetY:y,progress,dx,dy} = visual;
  const cx = x0+(x-dx*.29)*size, cy = y0+(y-dy*.31)*size;
  const root = size*(.14+progress*.29);
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (let i = 0; i < 6; i++) {
    const angle = i*Math.PI/3+grit(x,y,180+i)*.59;
    const len = root*(.49+grit(x,y,160+i)*.58);
    const x2 = cx + Math.cos(angle)*len;
    const y2 = cy + Math.sin(angle)*len;
    const points = [[cx,cy],[cx+(x2-cx)*.41-2,cy+(y2-cy)*.38+1],[x2,y2]];
    line(g,points,'#130f0dd7',1+progress*2.35);
    line(g,points.map(([x,y]) => [x,y+1.6]),'#f2c08a47',.8+progress*.48);
  }
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = .64+Math.sin(time*47)*.30;
  g.drawImage(radialSprite(g,'fracture',heatStops),cx-size*.61,cy-size*.61,size*1.22,size*1.22);
  g.restore();
}

function survey(g,view,scene,px,py) {
  if (!view.scanning) return;
  const {game,time,size,x0,y0} = view;
  const scanRadius = game.stats.scanRadius;
  const radius = scanRadius * size;
  g.save();
  g.beginPath();
  g.arc(px,py,radius,0,2*Math.PI);
  g.strokeStyle = '#e8d0a079';
  g.lineWidth = 1;
  g.setLineDash([6,8]);
  g.lineDashOffset = -time*9;
  g.stroke();
  g.setLineDash([]);
  for (const {x,y,ore,richness} of scene.ores) {
    if (Math.hypot(x-game.visual.x,y-game.visual.y) > scanRadius) continue;
    const cx = x0+x*size, cy = y0+y*size;
    const color = ORES[ore].color;
    const mark = richness > 1 ? 8 : 6;
    polygon(g,[[cx,cy-mark],[cx+mark,cy],[cx,cy+mark],[cx-mark,cy]],'#0a1012cf',color,1.45);
    if (richness > 1) box(g,cx-1,cy-1,2,2,color);
  }
  g.restore();
}

function spawnDebris(particles,x,y,dx,dy,count,kind,color,limit) {
  for (let i = 0; i < count; i++) {
    const spread = Math.random()-.5;
    const impulse = .35+Math.random()*1.75;
    const life = kind === 'dust' ? .64+Math.random()*.55 : .24+Math.random()*.59;
    particles.push({
      x:x + (Math.random()-.5)*.24,
      y:y + (Math.random()-.5)*.19,
      dx:(-dx*impulse-dy*spread*2.5)*(kind === 'dust' ? .32 : 1),
      dy:(-dy*impulse+dx*spread*2.5-.3)*(kind === 'dust' ? .45 : 1),
      life, fullLife:life, kind, color,
      size:.45+Math.random()*2.9,
      spin:(Math.random()-.5)*11,
      angle:Math.random()*6.3,
    });
  }
  if (particles.length > limit) particles.splice(0,particles.length-limit);
}

function showDebris(g,particles,view,delta) {
  const {x0,y0,size} = view;
  for (let i = particles.length-1; i >= 0; i--) {
    const particle = particles[i];
    particle.life -= delta;
    if (particle.life <= 0) { particles.splice(i,1); continue; }
    particle.x += particle.dx*delta;
    particle.y += particle.dy*delta;
    particle.dy += delta*(particle.kind === 'dust' ? -.045 : 2);
    particle.angle += particle.spin*delta;
    const remaining = particle.life/particle.fullLife;
    const x = x0+particle.x*size, y = y0+particle.y*size;
    if (particle.kind === 'spark') {
      g.globalAlpha = remaining*.94;
      line(g,[[x,y],[x-particle.dx*size*.078,y-particle.dy*size*.078]],particle.color,particle.size*.49+.45);
    } else if (particle.kind === 'dust') {
      const radius = (2.35+particle.size*1.3)*(1.79-remaining)*size/67;
      g.globalAlpha = remaining*.30;
      g.drawImage(radialSprite(g,'dust-'+particle.color,dustStops[particle.color]??dustStops['#ae8763']),
        x-radius,y-radius,radius*2,radius*2);
    } else {
      g.globalAlpha = Math.min(1,remaining*1.8);
      const shard = particle.size*size/65;
      g.save();
      g.translate(x,y);
      g.rotate(particle.angle);
      polygon(g,[[-shard,0],[.12*shard,-shard],[shard,.15*shard],[0,.78*shard]],particle.color,'#251d1880',.58);
      g.restore();
    }
  }
  g.globalAlpha = 1;
}

export function createRenderer(canvas,{ materials,rig,ridge,station:headframe }) {
  const g = canvas.getContext('2d',{alpha:false});
  if (!g) throw new Error('Canvas 2D context unavailable');
  const ores = createOreAtlas();
  const beam = beamTexture();
  const terrain = createTerrain(g,materials,ores);
  const particles = [];
  let width = 1, height = 1, dpr = 1, size = 56;
  let quality = 'high';
  let camera = null;
  let lastTime = 0;
  let nextPuff = 0;
  let fittedRanks = null;
  let profile = rigVisualProfile();

  function equipment(upgrades) {
    const { drill, motor, battery, cargo, scanner } = upgrades;
    if (!fittedRanks || drill!==fittedRanks.drill || motor!==fittedRanks.motor ||
      battery!==fittedRanks.battery || cargo!==fittedRanks.cargo || scanner!==fittedRanks.scanner) {
      fittedRanks = {drill,motor,battery,cargo,scanner};
      profile = rigVisualProfile(fittedRanks);
    }
    return profile;
  }

  function resize(mode = quality) {
    quality = mode;
    const bounds = canvas.getBoundingClientRect();
    width = Math.max(1,bounds.width);
    height = Math.max(1,bounds.height);
    // Detailed mode preserves native mobile sharpness within the existing pixel budget.
    const maxDpr = quality === 'low' ? 1 : 1.9;
    dpr = Math.min(devicePixelRatio || 1,maxDpr,Math.sqrt(2700000/(width*height)));
    const columns = width < 610 ? 7.25 : 14.3;
    size = Math.round(Math.max(38,Math.min(96,width/columns,height/(height < 470 ? 4.85 : 8.15))));
    canvas.width = Math.ceil(width*dpr);
    canvas.height = Math.ceil(height*dpr);
    terrain.resize(width,height,dpr,quality);
    camera = null;
  }

  function burst(event,visual) {
    const detail = quality === 'high';
    const limit = detail ? 72 : 36;
    const {x,y,tile,ore} = event;
    const ox = x-visual.dx*.33, oy = y-visual.dy*.35;
    spawnDebris(particles,ox,oy,visual.dx,visual.dy,detail ? 8 : 5,
      'chip',ore ? ORES[ore].color : '#ac8968',limit);
    spawnDebris(particles,ox,oy,visual.dx,visual.dy,detail ? 4 : 2,'dust','#ae8763',limit);
    if (tile.rock !== 'loam' || ore) {
      spawnDebris(particles,ox,oy,visual.dx,visual.dy,detail ? 5 : 3,'spark',ore ? ORES[ore].color : '#ffd28c',limit);
    }
  }

  function draw(game,time,scanUntil = 0) {
    const {visual} = game;
    const delta = Math.min(.09,Math.max(time-lastTime,0));
    lastTime = time;
    const aim = aimAt(visual);
    const detail = quality === 'high';
    camera ??= {x:visual.x,y:visual.y};
    if (Math.abs(camera.x-visual.x)+Math.abs(camera.y-visual.y) > 5.5) {
      camera = {x:visual.x,y:visual.y};
      particles.length = 0;
    }
    const follow = 1-Math.exp(-11*delta);
    camera.x += (visual.x+aim.x*.19-camera.x)*follow;
    camera.y += (visual.y+aim.y*.13-camera.y)*follow;
    const x0 = Math.round(width*.50-camera.x*size);
    const y0 = Math.round(height*(width < 610 ? .47 : .48)-camera.y*size);
    const px = x0+visual.x*size, py = y0+visual.y*size;
    const ground = y0+size*.54;
    const profile = equipment(game.state.upgrades);
    const view = {width,height,size,x0,y0,ground,time,detail,game,profile,scanning:scanUntil > time};

    g.setTransform(dpr,0,0,dpr,0,0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'low';
    box(g,0,0,width,height,'#151c22');
    if (ground > 0) {
      sky(g,width,ground+size*.065,camera.x*size,size,detail,ridge);
      surfaceStation(g,x0+HUB_X*size,ground-1,size,time,headframe);
    }
    const scene = terrain.draw(view);
    ambientLight(g,view,px,py,aim);
    const rigY = py+size*.16*(1-Math.min(1,visual.y*2));
    const light = headlight(g,view,scene,px,rigY,aim,beam);
    terrain.reflectDeposits(view,scene,light);
    fracture(g,view);
    if (visual.drilling && time > nextPuff) {
      nextPuff = time+(detail ? .050 : .105);
      const cx = visual.x+aim.x*.69, cy = visual.y+aim.y*.68;
      const color = grit(Math.floor(time*100),game.state.y) > .44 ? '#ffcc84' : '#ffe4ba';
      spawnDebris(particles,cx,cy,aim.x,aim.y,detail ? 2 : 1,'spark',color,detail ? 72 : 36);
      if (detail || Math.floor(time*10)%2) {
        spawnDebris(particles,cx,cy,aim.x,aim.y,1,'dust','#b78d69',detail ? 72 : 36);
      }
    }
    showDebris(g,particles,view,delta);
    survey(g,view,scene,px,py);
    for(const site of expeditionSites(game.state.seed)){
      if(game.state.expeditions?.[site.id] || site.rank>game.stats.drill) continue;
      const distance=Math.hypot(site.x-visual.x,site.y-visual.y);
      if(distance>1.5 && (!view.scanning||distance>game.stats.scanRadius))continue;
      const cx=x0+site.x*size,cy=y0+site.y*size;
      if(cx<0||cy<0||cx>width||cy>height)continue;
      const r=size*.23;
      g.save();g.strokeStyle='#f9d78f';g.fillStyle='#2b2418e8';g.lineWidth=2;
      g.beginPath();g.arc(cx,cy,r,0,Math.PI*2);g.fill();g.stroke();
      polygon(g,[[cx,cy-r*.65],[cx+r*.55,cy],[cx,cy+r*.65],[cx-r*.55,cy]],'#f8d897','#fff1c3',1);
      g.restore();
    }
    drawRig(g,{x:px,y:rigY,size,visual,time,rig,profile});
    // Tiny bubbles are confined to the submerged part of the cavity, not
    // painted over rock. No particle system allocation is needed.
    if (waterDepthAt(game.state,game.state.x,game.state.y)>.35) {
      g.save();g.translate(x0,y0);g.scale(size,size);g.clip(scene.water);g.clip(scene.air,'evenodd');
      g.strokeStyle='#bbdfdf85';g.lineWidth=.016;
      for(let i=0;i<5;i++){
        const lift=(time*.42+i*.19)%1;
        const bx=visual.x-.20+Math.sin(i*2.1+time*1.6)*.17;
        const by=visual.y+.1-lift*.8;
        g.beginPath();g.arc(bx,by,.019+i*.007,0,Math.PI*2);g.stroke();
      }
      g.restore();
    }
  }

  return {resize,draw,burst,setMaterials:terrain.setMaterials};
}
