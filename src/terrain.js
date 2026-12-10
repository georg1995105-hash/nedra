import { BIOMES, biomeAt, HEIGHT, ORES, ROCKS, tileAt, WIDTH } from './core/world.js';

const rockIds = Object.keys(ROCKS).filter(id => id !== 'air');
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
  const a = sides[(side+3)%4] ? .075 : 0;
  const b = sides[side] ? .075 : 0;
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
  const braces = [];
  const columns = right - left + 3;
  const cells = [];
  for (let y = top-1; y <= bottom+1; y++) {
    for (let x = left-1; x <= right+1; x++) cells.push(worldTile(state,x,y));
  }
  const cellAt = (x,y) => cells[(y-top+1)*columns+x-left+1];
  for (let y = top; y <= bottom; y++) {
    const biome = biomeAt(y);
    for (let x = left; x <= right; x++) {
      const tile = cellAt(x,y);
      const neighbors = directions.map(({dx,dy}) => cellAt(x+dx,y+dy).rock === 'air');
      if (tile.rock === 'air') {
        if (neighbors.filter(Boolean).length >= 3 && grit(x,y,14) > .67) cavePoints.push({x,y});
        if (!neighbors[0] && state.removed[y*WIDTH+x] && grit(x,y,76) > .89) braces.push({x,y});
        continue;
      }

      if (tile.ore) ores.push({x,y,ore:tile.ore,richness:tile.richness,exposed:neighbors.some(Boolean)});
      if (tile.rock === biome.secondary) {
        const points = seams.get(tile.rock) ?? [];
        points.push({x,y});
        seams.set(tile.rock,points);
      }

      if (neighbors.every(side => !side)) {
        solid.rect(x-tileWidth,y-tileWidth,1,1);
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
        }
        solid.lineTo(...end);
        path.lineTo(...end);
      }
      solid.closePath();
    }
  }
  air.rect(left-1,.35,right-left+2,bottom+1);
  air.addPath(solid);
  return { solid,air,floor,ceiling,creases,seams,ores,cavePoints,braces,bounds };
}

function worldTransform(g,view) {
  g.translate(view.x0,view.y0);
  g.scale(view.size,view.size);
}

function materialSurface(image,rock,row) {
  const sampleSize = 288;
  const surface = canvasOf(sampleSize*2);
  const c = surface.getContext('2d',{alpha:false});
  const section = image?.naturalWidth/3;
  if (section) {
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) {
        c.save();
        c.translate(x ? sampleSize*2 : 0,y ? sampleSize*2 : 0);
        c.scale(x ? -1 : 1,y ? -1 : 1);
        c.drawImage(image,(row%3)*section+3,Math.floor(row/3)*section+3,
          section-6,section-6,0,0,sampleSize,sampleSize);
        c.restore();
      }
    }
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
    pattern.setTransform({a:sample,d:sample,e:xShift+i*.49,f:yShift+i*.218});
    return [id,pattern];
  }));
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

function traceDeposits(g,scene,view,atlas) {
  const {visual,state} = view.game;
  const radius = view.scanning ? view.game.stats.scanRadius : 2;
  for (const found of scene.ores) {
    const {x,y,ore,richness,exposed} = found;
    const distance = Math.hypot(x-visual.x,y-visual.y);
    const maxDistance = exposed ? 3.75 : radius;
    const tutorial = state.depthRecord < 8 && Math.abs(state.x-x) < 1.1 && y <= 2;
    if (distance > maxDistance + .35 && !tutorial) continue;
    const alpha = tutorial ? .86 : Math.min(1,Math.max(0,(maxDistance+.36-distance)*1.8));
    const variety = Math.floor(grit(x,y,58)*8);
    const spriteScale = richness > 1 ? 1.17 : .91;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x+(grit(x,y,8)-.5)*.29,y+(grit(x,y,5)-.5)*.22);
    // Offset and rotate the material instead of centering every deposit on a grid cell.
    g.rotate((grit(x,y,9)-.5)*1.85);
    g.drawImage(atlas.surface,variety*96,atlas.rows.get(ore)*96,96,96,
      -spriteScale/2,-spriteScale/2,spriteScale,spriteScale);
    if (view.detail && ore !== 'coal' && richness > 1 && distance < 2.45) {
      const flare = Math.sin(view.time*2.7+variety*3);
      if (flare > .92) {
        const size = (flare-.92)*.55;
        g.fillStyle = '#fff4d2c2';
        g.fillRect(.04-size/2,-.07,size,.015);
        g.fillRect(.04,-.07-size/2,.015,size);
      }
    }
    g.restore();
  }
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

function drawSediment(g,scene) {
  const {left,right,top,bottom} = scene.bounds;
  const start = Math.floor((top-2)/2.45);
  const detail = new Path2D(), shade = new Path2D(), bright = new Path2D();
  for (let row = start; row <= bottom/2.45+1; row++) {
    const y = row*2.45 + grit(row,0,13)*.9;
    detail.addPath(segmentPath(left-1,right+1,y));
    shade.addPath(segmentPath(left-1,right+1,y,.16));
    if (row % 3 === 0) bright.addPath(segmentPath(left-1,right+1,y,-.066));
  }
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

function drawCave(g,scene,view,backdrop) {
  const {left,right,top,bottom} = scene.bounds;
  const biome = biomeAt(Math.round(view.game.visual.y));
  g.save();
  worldTransform(g,view);
  const texture = backdrop[biome.rock];
  texture.setTransform({
    a:.019,d:.023,e:-view.x0/view.size*.12-2,f:-view.y0/view.size*.13+.18,
  });
  const minX = left-1, wide = right-left+2;
  g.fillStyle = texture;
  g.fillRect(minX,Math.max(.5,top-1),wide,bottom-top+3);
  g.fillStyle = '#101719ca';
  g.fillRect(minX,Math.max(.5,top-1),wide,bottom-top+3);
  for (const {x,y} of scene.cavePoints) {
    const snoot = grit(x,y,92);
    const haze = g.createRadialGradient(x-.43,y+.34,.06,x-.28,y+.41,1.64+snoot);
    haze.addColorStop(0,biome.color+'48');
    haze.addColorStop(.47,biome.color+'1d');
    haze.addColorStop(1,biome.color+'00');
    g.fillStyle = haze;
    g.fillRect(x-3,y-2.6,6,5);
    if (!view.detail) continue;
    const needle = new Path2D();
    needle.moveTo(x-.86,y-1.09);
    needle.lineTo(x-.60,y-.18-snoot*.52);
    needle.lineTo(x-.43,y-1.13);
    needle.moveTo(x+.13,y-1.27);
    needle.lineTo(x+.37,y-.23-snoot*.48);
    needle.lineTo(x+.56,y-1.17);
    g.fillStyle = '#0c1415ad';
    g.fill(needle);
  }
  g.restore();
}

function drawBevels(g,scene,view) {
  g.save();
  worldTransform(g,view);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const strokes = [
    [scene.floor,.19,'#110f0d7a'], [scene.ceiling,.23,'#0c1012ae'], [scene.creases,.15,'#0e111378'],
    [scene.floor,.083,'#ae8b605e'], [scene.ceiling,.055,'#bba49129'], [scene.creases,.037,'#baa18445'],
    [scene.floor,.026,'#dfc09074'],
  ];
  for (const [line,width,color] of strokes) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke(line);
  }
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
  let primary, secondary, backdrop;
  let previousState, sceneKey, scene;
  let maskScale = 1;

  function setMaterials(image) {
    const surfaces = Object.fromEntries(rockIds.map((rock,row) => [rock,materialSurface(image,rock,row)]));
    primary = patternSet(g,surfaces,.0087,-.4,-.13);
    secondary = patternSet(blend,surfaces,.0068,.21,1.27);
    backdrop = patternSet(g,surfaces,.013,.2,1.14);
  }
  setMaterials(material);

  function resize(width,height) {
    maskScale = Math.min(1,768/width,600/height);
    mask.width = Math.ceil(width*maskScale);
    mask.height = Math.ceil(height*maskScale);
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
    drawCave(g,scene,view,backdrop);

    const transform = g.getTransform();
    g.save();
    worldTransform(g,view);
    g.clip(scene.solid);
    strataFill(g,scene,primary);
    for (const [rock,points] of scene.seams) {
      blend.resetTransform();
      blend.clearRect(0,0,mask.width,mask.height);
      blend.setTransform(maskScale,0,0,maskScale,0,0);
      worldTransform(blend,view);
      for (const {x,y} of points) {
        const nx = (grit(x,y,2)-.5)*.70;
        const ny = (grit(x,y,3)-.5)*.55;
        const wide = .82 + grit(x,y,4)*.68;
        const thin = .52 + grit(x,y,5)*.43;
        blend.drawImage(stamp,x+nx-wide/2,y+ny-thin/2,wide,thin);
      }
      blend.globalCompositeOperation = 'source-in';
      blend.fillStyle = secondary[rock];
      blend.fillRect(bounds.left-1,bounds.top-1,bounds.right-bounds.left+2,bounds.bottom-bounds.top+2);
      blend.globalCompositeOperation = 'source-over';
      g.setTransform(transform);
      g.globalAlpha = .83;
      g.drawImage(mask,0,0,mask.width,mask.height,0,0,mask.width/maskScale,mask.height/maskScale);
      g.globalAlpha = 1;
      worldTransform(g,view);
    }
    drawSediment(g,scene);
    traceDeposits(g,scene,view,oreAtlas);
    g.restore();
    drawBevels(g,scene,view);
    return scene;
  }

  return { draw,resize,setMaterials };
}
