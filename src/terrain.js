import { BIOMES, biomeAt, HEIGHT, ROCKS, tileAt, waterDepthAt, WIDTH } from './core/world.js';

const rockIds = Object.keys(ROCKS).filter(id => id !== 'air');
const atlasMaterials = ['loam','shale','granite','basalt','obsidian','crystal'];
const tileWidth = 0.5;
const directions = [
  { dx:0, dy:-1, from:[-.5,-.5], to:[.5,-.5] },
  { dx:1, dy:0, from:[.5,-.5], to:[.5,.5] },
  { dx:0, dy:1, from:[.5,.5], to:[-.5,.5] },
  { dx:-1, dy:0, from:[-.5,.5], to:[-.5,-.5] },
];
const boundaryTile = { rock: 'boundary', ore: null };

export function grit(x,y,salt = 0) {
  let bits = Math.imul(x+971,0x459e017) ^ Math.imul(y+797,0x7f4a7c15) ^ Math.imul(salt+101,0x9e3779b9);
  bits = Math.imul(bits ^ (bits >>> 16),0x85ebca6b);
  bits = Math.imul(bits ^ (bits >>> 13),0xc2b2ae35);
  return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
}

function canvasOf(width,height = width) {
  const target = document.createElement('canvas');
  target.width = width;
  target.height = height;
  return target;
}

function pointOnSide(x,y,side,t,depth) {
  const dir = directions[side];
  return [
    x + dir.from[0] + (dir.to[0]-dir.from[0])*t - dir.dx*depth,
    y + dir.from[1] + (dir.to[1]-dir.from[1])*t - dir.dy*depth,
  ];
}

function corners(x,y,sides,side) {
  const previous = directions[(side+3)%4];
  const next = directions[side];
  const vx = x+Number(next.from[0] > 0);
  const vy = y+Number(next.from[1] > 0);
  const a = sides[(side+3)%4] ? .036+grit(vx,vy,31+previous.dx+3*previous.dy)*.116 : 0;
  const b = sides[side] ? .036+grit(vx,vy,31+next.dx+3*next.dy)*.116 : 0;
  return [x+next.from[0]-previous.dx*a-next.dx*b, y+next.from[1]-previous.dy*a-next.dy*b];
}

function worldTile(state,x,y) {
  if (y > 0 && (x < 0 || x >= WIDTH || y >= HEIGHT)) return boundaryTile;
  return tileAt(state,x,y);
}

function collectScene(state,bounds) {
  const { left,right,top,bottom } = bounds;
  const solid = new Path2D();
  const creases = new Path2D();
  const floor = new Path2D();
  const ceiling = new Path2D();
  const air = new Path2D();
  const seams = new Map();
  const ores = [];
  const cavePoints = [];
  const water = new Path2D();
  const waterEdges = new Path2D();
  const waterGlints = [];
  const waterCaustics = new Path2D();
  let waterTop=Infinity,waterBottom=-Infinity;
  let hasWater=false;
  const overhangs = [];
  const braces = [];
  const columns = right - left + 3;
  const cells = [];
  for (let y = top-1; y <= bottom+1; y++) {
    for (let x = left-1; x <= right+1; x++) cells.push(worldTile(state,x,y));
  }
  const cellAt = (x,y) => cells[(y-top+1)*columns+x-left+1];
  for (let y = top; y <= bottom; y++) {
    const biome = biomeAt(y);
    let interior = 0;
    for (let x = left; x <= right; x++) {
      const tile = cellAt(x,y);
      const neighbors = directions.map(({dx,dy}) => cellAt(x+dx,y+dy).rock === 'air');
      const unbroken = tile.rock !== 'air' && neighbors.every(side => !side);
      if (!unbroken && interior) {
        solid.rect(x-interior-tileWidth,y-tileWidth,interior,1);
        interior = 0;
      }
      if (tile.rock === 'air') {
        const fill=waterDepthAt(state,x,y);
        if (fill>0) {
          const surface=y+.5-fill;
          hasWater=true; waterTop=Math.min(waterTop,surface);waterBottom=Math.max(waterBottom,y+.5);
          if(grit(x,y,114)>.42){
            const px=x-.38+grit(x,y,115)*.35,py=y-.40+grit(x,y,116)*.68;
            const span=.24+grit(x,y,117)*.55;
            waterCaustics.moveTo(px,py);
            waterCaustics.quadraticCurveTo(px+span*.4,py-.06,px+span,py+.03);
          }
          // Extend under beveled walls; the cave clip removes rock pixels.
          water.rect(x-.76,surface,1.52,fill+.26);
          if (fill<1 || (!waterDepthAt(state,x,y-1) && cellAt(x,y-1).rock==='air')) {
            waterEdges.moveTo(x-.76,surface); waterEdges.lineTo(x+.76,surface);
            waterGlints.push({x,y:surface});
          }
        }
        if (neighbors.filter(Boolean).length >= 3 && grit(x,y,14) > .67) cavePoints.push({x,y});
        if (!neighbors[0] && state.removed[y*WIDTH+x] && grit(x,y,76) > .89) braces.push({x,y});
        continue;
      }

      if (tile.ore) {
        const opening = neighbors.reduce((mask,open,side) => open ? mask | (1 << side) : mask,0);
        const dx = (grit(x,y,8)-.5)*.24 + (Number(neighbors[1])-Number(neighbors[3]))*.12;
        const dy = (grit(x,y,5)-.5)*.21 + (Number(neighbors[2])-Number(neighbors[0]))*.12;
        ores.push({x,y,ore:tile.ore,richness:tile.richness,opening,dx,dy,
          rotation:(grit(x,y,9)-.5)*2.37,variant:grit(x,y,58)});
      }
      if (tile.rock === biome.secondary) {
        const points = seams.get(tile.rock) ?? [];
        points.push({x,y});
        seams.set(tile.rock,points);
      }

      if (unbroken) {
        interior += 1;
        continue;
      }

      const vertices = directions.map((_,side) => corners(x,y,neighbors,side));
      solid.moveTo(...vertices[0]);
      for (let side = 0; side < directions.length; side++) {
        const end = vertices[(side+1)%4];
        if (!neighbors[side]) {
          solid.lineTo(...end);
          continue;
        }
        const path = side === 0 ? floor : side === 2 ? ceiling : creases;
        path.moveTo(...vertices[side]);
        // The rough profile is seeded per exposed face and stays attached to the world.
        for (let i = 1; i < 7; i++) {
          const t = i/7+(grit(x,y,101+side*25+i)-.5)*.084;
          const variation = grit(x,y,941+side*17+i);
          const inset = y === 1 && side === 0 ? (variation-.22)*.16 : (variation-.18)*.23;
          const point = pointOnSide(x,y,side,t,inset);
          solid.lineTo(...point);
          path.lineTo(...point);
          if (side === 2 && i === 3 && grit(x,y,63) > .67) {
            const below = cellAt(x,y+1);
            const openSide = cellAt(x+1,y+1).rock === 'air' || cellAt(x-1,y+1).rock === 'air';
            if (below.rock === 'air' && openSide) overhangs.push(point);
          }
        }
        solid.lineTo(...end);
        path.lineTo(...end);
      }
      solid.closePath();
    }
    if (interior) solid.rect(right+1-interior-tileWidth,y-tileWidth,interior,1);
  }
  air.rect(left-1,.35,right-left+2,bottom+1);
  air.addPath(solid);
  return { solid,air,floor,ceiling,creases,seams,ores,cavePoints, water,waterEdges,waterGlints,waterCaustics,waterTop,waterBottom,hasWater,overhangs,braces,bounds };
}

function worldTransform(g,view) {
  g.translate(view.x0,view.y0);
  g.scale(view.size,view.size);
}

function materialSurface(image,rock,row) {
  const sampleSize = 480;
  const surface = canvasOf(sampleSize);
  const c = surface.getContext('2d',{alpha:false});
  const section = image?.naturalWidth/3;
  if (section) {
    const feather = 88;
    const stride = sampleSize+feather;
    const source = canvasOf(stride).getContext('2d',{willReadFrequently:true});
    source.drawImage(image,(row%3)*section+3,Math.floor(row/3)*section+3,
      section-6,section-6,0,0,stride,stride);
    const raw = source.getImageData(0,0,stride,stride).data;
    const tile = c.createImageData(sampleSize,sampleSize);
    // Blend wrapped edges without mirror symmetry or a sharp material seam.
    const weight = Array.from({length:feather},(_,i) => {
      const t = i/(feather-1);
      return t*t*(3-2*t);
    });
    for (let y = 0; y < sampleSize; y++) {
      const v = weight[y] ?? 1;
      for (let x = 0; x < sampleSize; x++) {
        const u = weight[x] ?? 1;
        const sourcePixel = (y*stride+x)*4;
        const right = x < feather ? sourcePixel+sampleSize*4 : sourcePixel;
        const bottom = y < feather ? stride*sampleSize*4 : 0;
        const target = (y*sampleSize+x)*4;
        for (let channel = 0; channel < 3; channel++) {
          const upper = raw[sourcePixel+channel]*u+raw[right+channel]*(1-u);
          const lower = raw[sourcePixel+bottom+channel]*u+raw[right+bottom+channel]*(1-u);
          tile.data[target+channel] = upper*v+lower*(1-v);
        }
        tile.data[target+3] = 255;
      }
    }
    // Recover fine stone grain softened by the feathering pass. A small
    // wrapped unsharp kernel runs once per material, not during play.
    const data=tile.data;
    const original=new Uint8ClampedArray(data);
    for (let y=0;y<sampleSize;y++) {
      const up=((y+sampleSize-1)%sampleSize)*sampleSize;
      const down=((y+1)%sampleSize)*sampleSize;
      for (let x=0;x<sampleSize;x++) {
        const left=(x+sampleSize-1)%sampleSize;
        const right=(x+1)%sampleSize;
        const center=(y*sampleSize+x)*4;
        for(let channel=0;channel<3;channel++){
          const average=(original[(up+x)*4+channel]+original[(down+x)*4+channel]+original[(y*sampleSize+left)*4+channel]+original[(y*sampleSize+right)*4+channel])/4;
          data[center+channel]=original[center+channel]+.48*(original[center+channel]-average);
        }
      }
    }
    c.putImageData(tile,0,0);
  } else {
    c.fillStyle = ROCKS[rock].color;
    c.fillRect(0,0,surface.width,surface.height);
    for (let i = 0; i < 4300; i++) {
      const x = grit(i,row,1)*surface.width;
      const y = grit(i,row,2)*surface.height;
      const space = grit(i,row,3);
      c.fillStyle = space < .52 ? '#0d0e1028' : '#f5d6aa20';
      c.fillRect(x,y,1+space*9,1+space*2);
    }
  }
  return surface;
}

function patternSet(g,surfaces,sample,xShift,yShift) {
  return Object.fromEntries(rockIds.map((id,i) => {
    const pattern = g.createPattern(surfaces[id],'repeat');
    // Geological structure is expressed in its scale, not just its hue.
    const [sx,sy] = {
      loam:[.95,.83], shale:[1.8,.64], granite:[1.14,1.05], basalt:[1.03,.93],
      obsidian:[1.32,.95], crystal:[1.13,1.17], gneiss:[1.9,.85],
      peridotite:[.94,.95], eclogite:[1.12,.98], chromite:[1.8,.73], amphibolite:[.95,1.2], pyroxene:[1.22,.87], abyss:[1.4,1.05],
    }[id];
    pattern.setTransform({a:sample*sx,d:sample*sy,e:xShift+i*.49,f:yShift+i*.218});
    return [id,pattern];
  }));
}

function tintedMaterial(source,color,rock) {
  const surface = canvasOf(source.width);
  const g = surface.getContext('2d',{alpha:false});
  g.drawImage(source,0,0);
  g.globalCompositeOperation = 'color';
  g.globalAlpha = .72;
  g.fillStyle = color;
  g.fillRect(0,0,surface.width,surface.height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  const size = surface.width;
  // This detail is baked once into a repeating atlas, never generated per frame.
  // Gneiss has folded alternating light and dark laminae; the seams repeat cleanly.
  if (rock === 'gneiss') {
    const band = size/12;
    for (let row = -1; row <= 12; row++) {
      const y0 = row * band;
      for (const [offset,width,fill] of [[0,5,'#211b1664'],[5,2,'#cebc9852'],[12,1.2,'#e9d8b747']]) {
        g.beginPath();
        for (let x=0;x<=size;x+=8) {
          const angle = x/size*Math.PI*2;
          const y = y0+offset+Math.sin(angle*2+row*.52)*8+Math.sin(angle*3)*4;
          x === 0 ? g.moveTo(x,y) : g.lineTo(x,y);
        }
        g.strokeStyle=fill;
        g.lineWidth=width;
        g.stroke();
      }
    }
  } else {
    // Olivine grains in peridotite, dark green pyroxene and garnet in eclogite.
    const palette = ({
      peridotite:['#9a9e5342','#6c764e4b','#212e2480','#b8ac6440'],
      chromite:['#1b333659','#90a09640','#587b6b64','#c4bca836'],
      amphibolite:['#465d6c76','#9bb7ba44','#28383c80','#d5d4c045'],
      pyroxene:['#8d775d56','#695b3b72','#d5ac7560','#4d4a3c5c'],
      abyss:['#70496274','#9b829b4b','#1b243481','#d5b9a338'],
      eclogite:['#764d655a','#263c354b','#a35c6760','#87968030'],
    })[rock];
    for (let i=0;i<580;i++) {
      const x=grit(i,13,1)*size, y=grit(i,13,2)*size;
      const r=1+grit(i,13,3)*(rock==='amphibolite'?6:rock==='pyroxene'?5:4);
      const angle=grit(i,13,4)*Math.PI;
      g.fillStyle=palette[Math.floor(grit(i,13,5)*palette.length)];
      // Render wraparound only near the repeating edge.
      const xs=x<r?[x,x+size]:x>size-r?[x,x-size]:[x];
      const ys=y<r?[y,y+size]:y>size-r?[y,y-size]:[y];
      for (const tx of xs) for (const ty of ys) {
        g.beginPath();
        g.ellipse(tx,ty,r,r*.53,angle,0,Math.PI*2);
        g.fill();
      }
    }
  }
  return surface;
}

function blendStamp() {
  const surface = canvasOf(128);
  const g = surface.getContext('2d');
  const feather = g.createRadialGradient(64,64,11,64,64,64);
  feather.addColorStop(0,'#000f');
  feather.addColorStop(.42,'#000e');
  feather.addColorStop(.73,'#0007');
  feather.addColorStop(1,'#0000');
  g.fillStyle = feather;
  g.fillRect(0,0,128,128);
  return surface;
}

function bandHeight(x,cut,weight = 1) {
  return cut + weight*(Math.sin(x*.29+cut*.71)*.32 + Math.sin(x*.105+cut*.31)*.62 +
    Math.sin(x*.72+cut)*.105 + Math.sin(x*1.6-cut*.2)*.036);
}

function segmentPath(left,right,cut,offset = 0) {
  const path = new Path2D();
  path.moveTo(left,bandHeight(left,cut)+offset);
  for (let x = left+.38; x <= right+.4; x += .38) path.lineTo(x,bandHeight(x,cut)+offset);
  return path;
}

function drawDeposit(g,found,atlas,opacity,reflection = false) {
  const {size,surface,rows,variants,reflectionRow} = atlas;
  const {x,y,dx,dy,ore,richness,rotation,variant} = found;
  const scale = .78 + .23*Math.min(3,richness) + (richness > 3 ? .10 : 0);
  g.save();
  g.globalAlpha = opacity;
  g.translate(x+dx,y+dy);
  g.rotate(rotation);
  g.drawImage(surface,Math.floor(variant*variants)*size,rows.get(ore)*size+(reflection ? reflectionRow : 0),size,size,
    -scale/2,-scale/2,scale,scale);
  g.restore();
}

function traceDeposits(g,scene,view,atlas) {
  const {visual,state} = view.game;
  const radius = view.scanning ? Math.min(view.game.stats.scanRadius,6) : 2.8;
  for (const found of scene.ores) {
    const {x,y,opening} = found;
    const distance = Math.hypot(x-visual.x,y-visual.y);
    const maxDistance = opening ? 5.1 : radius;
    const tutorial = state.depthRecord < 8 && Math.abs(state.x-x) < 1.1 && y <= 2;
    if (distance > maxDistance + .35 && !tutorial) continue;
    const alpha = tutorial ? 1 : Math.max(.42, Math.min(1, (maxDistance+.5-distance)*1.8));
    drawDeposit(g,found,atlas,alpha);
  }
}

function reflectionAt(found,lamp,state) {
  if (!found.opening || Math.hypot(found.x-lamp.x,found.y-lamp.y) > lamp.reach+.6) return 0;
  let strength = 0;
  for (const [side,face] of directions.entries()) {
    if (!(found.opening & (1 << side))) continue;
    const dx = found.x+face.dx*.44-lamp.x;
    const dy = found.y+face.dy*.44-lamp.y;
    const along = dx*lamp.dx+dy*lamp.dy;
    if (along <= .06 || along >= lamp.reach || dx*face.dx+dy*face.dy >= -.035) continue;
    const across = Math.abs(dx*lamp.dy-dy*lamp.dx);
    const width = .20+along*.42;
    if (across >= width) continue;

    // Sample the intervening tunnel so polished faces behind a wall stay dark.
    const distance = Math.hypot(dx,dy);
    const step = .27/distance;
    let blocked = false;
    for (let t = step; t < 1-step*.38; t += step) {
      const x = Math.round(lamp.x+dx*t), y = Math.round(lamp.y+dy*t);
      if (x === found.x && y === found.y) continue;
      if (worldTile(state,x,y).rock !== 'air') {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      const power = (1-across/width)**1.4 * (1-along/lamp.reach)**.75;
      strength = Math.max(strength,power);
    }
  }
  return strength;
}

function strataFill(g,scene,patterns) {
  const {left,right,top,bottom} = scene.bounds;
  const minX = left-1, span = right-left+2;
  g.fillStyle = patterns[biomeAt(top).rock];
  g.fillRect(minX,top-1,span,bottom-top+2);

  for (const biome of BIOMES) {
    if (biome.from < top+.8 || biome.from > bottom+1.6) continue;
    const cut = biome.from-.5;
    for (const [offset,weight] of [[-.31,.21],[-.16,.33],[.02,.52],[.20,1]]) {
      const band = segmentPath(minX,right+1,cut,offset);
      band.lineTo(right+1.4,bottom+1.5);
      band.lineTo(minX,bottom+1.5);
      band.closePath();
      g.globalAlpha = weight;
      g.fillStyle = patterns[biome.rock];
      g.fill(band);
    }
  }
  g.globalAlpha = 1;
}

function sedimentPaths({left,right,top,bottom}) {
  const start = Math.floor((top-2)/2.45);
  const detail = new Path2D(), shade = new Path2D(), bright = new Path2D();
  for (let row = start; row <= bottom/2.45+1; row++) {
    const y = row*2.45 + grit(row,0,13)*.9;
    detail.addPath(segmentPath(left-1,right+1,y));
    shade.addPath(segmentPath(left-1,right+1,y,.16));
    if (row % 3 === 0) bright.addPath(segmentPath(left-1,right+1,y,-.066));
  }
  return { detail,shade,bright };
}

function drawSediment(g,scene) {
  const {detail,shade,bright} = scene.sediment ??= sedimentPaths(scene.bounds);
  g.lineWidth = .13;
  g.strokeStyle = '#1f191823';
  g.stroke(shade);
  g.lineWidth = .045;
  g.strokeStyle = '#d7bc9227';
  g.stroke(detail);
  g.lineWidth = .095;
  g.strokeStyle = '#c9ab7f1a';
  g.stroke(bright);
}

function caveHazeStamp(color) {
  const stamp = canvasOf(112);
  const c = stamp.getContext('2d');
  const haze = c.createRadialGradient(52,52,2,56,56,56);
  haze.addColorStop(0,color+'48');
  haze.addColorStop(.47,color+'1d');
  haze.addColorStop(1,color+'00');
  c.fillStyle=haze;
  c.fillRect(0,0,112,112);
  return stamp;
}

function drawCave(g,scene,view,backdrop,hazeStamps) {
  const {left,right,top,bottom} = scene.bounds;
  const biome = biomeAt(Math.round(view.game.visual.y));
  g.save();
  worldTransform(g,view);
  g.clip(scene.air,'evenodd');
  const texture = backdrop[biome.rock];
  texture.setTransform({
    a:.019,d:.023,e:-view.x0/view.size*.12-2,f:-view.y0/view.size*.13+.18,
  });
  const minX = left-1, wide = right-left+2;
  g.fillStyle = texture;
  g.fillRect(minX,Math.max(.5,top-1),wide,bottom-top+3);
  g.fillStyle = '#101719a8';
  g.fillRect(minX,Math.max(.5,top-1),wide,bottom-top+3);
  for (const {x,y} of scene.cavePoints) {
    const radius = 1.64+grit(x,y,92);
    g.drawImage(hazeStamps[biome.id],x-.28-radius,y+.41-radius,radius*2,radius*2);
  }
  if (view.detail) {
    for (const [x,y] of scene.overhangs) {
      const variation = grit(Math.round(x),Math.round(y),63);
      const length = .24+variation*.49;
      const width = .12+variation*.17;
      const form = new Path2D();
      form.moveTo(x-width,y-.18);
      form.lineTo(x-width*.73,y+length*.20);
      form.lineTo(x-width*.29,y+length*.39);
      form.lineTo(x+width*.22,y+length*.91);
      form.lineTo(x+width*.49,y+length*.59);
      form.lineTo(x+width*.59,y+length*.34);
      form.lineTo(x+width,y-.19);
      form.closePath();
      const stone = g.createLinearGradient(x,y-.15,x+width,y+length);
      stone.addColorStop(0,'#0c1416d8');
      stone.addColorStop(.52,'#202a29c7');
      stone.addColorStop(1,'#21303274');
      g.fillStyle = stone;
      g.fill(form);
    }
  }
  g.restore();
}

function drawWater(g,scene,view) {
  if (!scene.hasWater) return;
  const {left,right,top,bottom}=scene.bounds;
  g.save();
  worldTransform(g,view);
  g.clip(scene.air,'evenodd');
  g.save();
  g.clip(scene.water);
  const tint=(() => {
    const grad=g.createLinearGradient(0,scene.waterTop,0,scene.waterBottom);
    grad.addColorStop(0,'#258d9a9c');grad.addColorStop(.18,'#13657ba8');
    grad.addColorStop(.7,'#12485bb8');grad.addColorStop(1,'#092a3cc2');
    return grad;
  })();
  g.fillStyle=tint;g.fillRect(left-1,top-1,right-left+3,bottom-top+3);
  g.globalAlpha=.36+Math.sin(view.time*1.5)*.12;
  g.strokeStyle='#8ed6cf';g.lineWidth=.018;g.stroke(scene.waterCaustics);
  g.globalAlpha=1;
  g.restore();
  g.strokeStyle='#81e3dd98';g.lineWidth=.032;g.stroke(scene.waterEdges);
  if(view.detail) {
    g.strokeStyle='#c7f6e5b5';g.lineWidth=.016;
    g.beginPath();
    for(const {x,y} of scene.waterGlints){
      const offset=Math.sin(x*7+view.time*1.6)*.18;
      const len=.12+grit(x,Math.round(y),118)*.28;
      g.moveTo(x-.26+offset,y+.055);g.quadraticCurveTo(x-.26+offset+len*.5,y+.075,x-.26+offset+len,y+.055);
    }
    g.stroke();
  }
  g.restore();
}

function drawBevels(g,scene,view) {
  g.save();
  worldTransform(g,view);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.save();
  g.clip(scene.air,'evenodd');
  for (const [line,width,color] of [
    [scene.ceiling,.32,'#080d1160'],[scene.ceiling,.16,'#080d116d'],
    [scene.creases,.25,'#080e114f'],[scene.creases,.11,'#080e1148'],
    [scene.floor,.18,'#090e114b'],
  ]) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke(line);
  }
  g.restore();
  g.save();
  g.clip(scene.solid);
  for (const [line,width,color] of [
    [scene.floor,.22,'#ac94771e'],[scene.floor,.072,'#e1c49b40'],
    [scene.ceiling,.18,'#0c0d0f49'],[scene.creases,.13,'#c1ad911b'],
  ]) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke(line);
  }
  g.restore();
  for (const {x,y} of scene.braces) {
    const nx = x + (grit(x,y,31)-.5)*.42, ny = y-.34;
    const glow = g.createRadialGradient(nx,ny+.025,0,nx,ny+.05,.78);
    glow.addColorStop(0,'#ffd7a282');
    glow.addColorStop(.29,'#e1a05b49');
    glow.addColorStop(1,'#c3875000');
    g.fillStyle = glow;
    g.fillRect(nx-.8,ny-.8,1.6,1.6);
    g.fillStyle = '#3a3127';
    g.fillRect(nx-.075,ny-.039,.15,.082);
    g.fillStyle = '#f3cc94';
    g.fillRect(nx-.041,ny-.017,.082,.021);
  }
  g.restore();
}

export function clipCave(g,scene,view) {
  const transform = g.getTransform();
  worldTransform(g,view);
  g.clip(scene.air,'evenodd');
  g.setTransform(transform);
}

export function createTerrain(g,material,oreAtlas) {
  const mask = canvasOf(1);
  const blend = mask.getContext('2d');
  const stamp = blendStamp();
  const hazeStamps = Object.fromEntries(BIOMES.map(biome => [biome.id,caveHazeStamp(biome.color)]));
  const seamCache = canvasOf(1);
  const cachedSeams = seamCache.getContext('2d');
  let primary, secondary, backdrop;
  let previousState, sceneKey, scene;
  let cachedScene, cachedScale, cacheBounds;
  let maskScale = 1;

  function setMaterials(image) {
    const samples = Object.fromEntries(atlasMaterials.map((rock,row) => [rock,materialSurface(image,rock,row)]));
    const surfaces = Object.fromEntries(rockIds.map(rock => {
      const { material,color } = ROCKS[rock];
      return [rock,material ? tintedMaterial(samples[material],color,rock) : samples[rock]];
    }));
    primary = patternSet(g,surfaces,.0119,-.4,-.13);
    secondary = patternSet(blend,surfaces,.0094,.21,1.27);
    backdrop = patternSet(g,surfaces,.013,.2,1.14);
    cachedScene = null;
  }
  setMaterials(material);

  function resize(width,height,dpr=1,quality='high') {
    // The old 600px overlay softened secondary rock across high-DPI phones.
    // Keep the detailed overlay at device scale where the bounded cache permits.
    maskScale = quality === 'high' ? Math.min(dpr,1,900/width,850/height) : Math.min(1,768/width,600/height);
    cachedScene = null;
  }

  function prepareSeams(view) {
    const scale = view.size*maskScale;
    if (cachedScene === scene && cachedScale === scale) return cacheBounds;
    cachedScene = scene;
    cachedScale = scale;
    cacheBounds = null;
    if (!scene.seams.size) return null;
    const {left,right,top,bottom} = scene.bounds;
    const x0=left-2, y0=top-2;
    const width=Math.ceil((right-left+5)*scale), height=Math.ceil((bottom-top+5)*scale);
    for (const surface of [mask,seamCache]) {
      if (surface.width!==width) surface.width=width;
      if (surface.height!==height) surface.height=height;
    }
    cachedSeams.resetTransform();
    cachedSeams.clearRect(0,0,width,height);
    cachedSeams.globalAlpha=.83;
    for (const [rock,points] of scene.seams) {
      blend.resetTransform();
      blend.clearRect(0,0,width,height);
      blend.setTransform(scale,0,0,scale,-x0*scale,-y0*scale);
      for (const {x,y} of points) {
        const nx=(grit(x,y,2)-.5)*.70, ny=(grit(x,y,3)-.5)*.55;
        const wide=.82+grit(x,y,4)*.68, thin=.52+grit(x,y,5)*.43;
        blend.drawImage(stamp,x+nx-wide/2,y+ny-thin/2,wide,thin);
      }
      blend.globalCompositeOperation='source-in';
      blend.fillStyle=secondary[rock];
      blend.fillRect(x0,y0,width/scale,height/scale);
      blend.globalCompositeOperation='source-over';
      cachedSeams.drawImage(mask,0,0);
    }
    cachedSeams.globalAlpha=1;
    cacheBounds={x:x0,y:y0,width:width/scale,height:height/scale};
    return cacheBounds;
  }

  function draw(view) {
    const {width,height,size,x0,y0,game} = view;
    const bounds = {
      left: Math.floor(-x0/size-1),
      right: Math.ceil((width-x0)/size+1),
      top: Math.max(1,Math.floor(-y0/size-1)),
      bottom: Math.ceil((height-y0)/size+1),
    };
    const { state } = game;
    const key = [bounds.left,bounds.right,bounds.top,bounds.bottom,state.seed,state.x,state.y,state.rescues].join(',');
    if (key !== sceneKey || state !== previousState) {
      sceneKey = key;
      previousState = state;
      scene = collectScene(state,bounds);
    }
    drawCave(g,scene,view,backdrop,hazeStamps);
    drawWater(g,scene,view);

    // Masked secondary rock seams are stored in world coordinates, so camera
    // motion does not require rebuilding every stamp every frame.
    const overlay = prepareSeams(view);
    g.save();
    worldTransform(g,view);
    g.clip(scene.solid);
    strataFill(g,scene,primary);
    if (overlay) g.drawImage(seamCache,overlay.x,overlay.y,overlay.width,overlay.height);
    drawSediment(g,scene);
    traceDeposits(g,scene,view,oreAtlas);
    g.restore();
    drawBevels(g,scene,view);
    return scene;
  }

  function reflectDeposits(view,scene,lamp) {
    let painting = false;
    for (const found of scene.ores) {
      const power = reflectionAt(found,lamp,view.game.state);
      if (power < .04) continue;
      if (!painting) {
        painting = true;
        g.save();
        worldTransform(g,view);
        g.clip(scene.solid);
        g.globalCompositeOperation = 'screen';
      }
      drawDeposit(g,found,oreAtlas,Math.min(1,power*1.28),true);
    }
    if (painting) g.restore();
  }

  return { draw,reflectDeposits,resize,setMaterials };
}
