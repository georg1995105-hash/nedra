import { BIOMES, biomeAt, HEIGHT, HUB_X, ORES, ROCKS, tileAt, WIDTH } from './core/world.js';

const TILE = 96;
const variants = 8;
const oreIds = Object.keys(ORES);
const rockIds = Object.keys(ROCKS).filter(id => id !== 'air');
const strata = BIOMES.map(biome => biome.rock + '/' + biome.secondary);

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

const index = (x, y) => ((Math.imul(x, 137) ^ Math.imul(y, 391) ^ Math.imul(x * y, 971)) >>> 0) % variants;

function rockTexture(g, rock, seed, background, material) {
  const { color } = ROCKS[rock];
  const rand = random(seed);
  if (material?.naturalWidth) {
    const materialIndex = rockIds.indexOf(rock);
    const section = material.naturalWidth / 3;
    const crop = section * (background ? .90 : .56);
    const x = (materialIndex % 3) * section + 2 + rand() * (section - crop - 4);
    const y = Math.floor(materialIndex / 3) * section + 2 + rand() * (section - crop - 4);
    g.drawImage(material,x,y,crop,crop,0,0,TILE,TILE);
    box(g,0,0,TILE,TILE,background ? '#101317a8' : color + '29');
    return;
  }
  const base = g.createLinearGradient(0, 0, 18, TILE);
  base.addColorStop(0, color);
  base.addColorStop(.55, color);
  base.addColorStop(1, background ? '#211e1a' : '#36302b');
  box(g, 0, 0, TILE, TILE, base);
  for (let i = 0; i < 29; i++) {
    const x = rand() * 114 - 9;
    const y = rand() * 112 - 7;
    const w = 12 + rand() * 40;
    const h = 4 + rand() * 19;
    const shade = rand();
    polygon(g, [[x-w/2,y], [x-w*.24,y-h*.8], [x+w*.31,y-h],
      [x+w*.58,y+h*.15], [x+w*.2,y+h*.65], [x-w*.18,y+h*.7]],
    shade > .48 ? 'rgba(0,0,0,.17)' : 'rgba(226,201,164,.09)',
    'rgba(15,13,12,.23)');
    line(g, [[x-w/2,y], [x-w*.24,y-h*.8], [x+w*.31,y-h]], 'rgba(217,193,162,.15)');
  }
  for (let i = 0; i < 900; i++) {
    const x = rand() * TILE;
    const y = rand() * TILE;
    const size = .35 + rand() * 2.7;
    box(g, x, y, size, size * .67, rand() > .54 ? '#1714134a' : '#f3dab026');
  }
  for (let i = 0; i < 5; i++) {
    const y = rand() * 104 - 4;
    line(g, [[-7,y+6], [21,y+3], [36,y+7], [58,y-4], [81,y-2], [103,y-7]], '#14121145', 2);
    line(g, [[-7,y+7], [21,y+4], [36,y+8], [58,y-3], [81,y-1], [103,y-6]], '#e1cba322', 1);
  }
  if (background) box(g, 0, 0, TILE, TILE, '#11141780');
}

function oreTexture(g, id, seed) {
  const rand = random(seed);
  const ore = ORES[id];
  const crystal = oreIds.indexOf(id) >= 4;
  const glow = g.createRadialGradient(48, 47, 1, 48, 47, 38);
  glow.addColorStop(0, ore.color + '45');
  glow.addColorStop(1, ore.color + '00');
  if (id !== 'coal') box(g, 6, 6, 85, 85, glow);
  line(g, [[5,66], [25,61], [48,47], [65,40], [87,30]], '#161514ad', 5);
  for (let i = 0; i < 11; i++) {
    const x = 14 + rand() * 68;
    const y = 52 - (x - 48) * .48 + (rand() - .5) * 28;
    const w = 3 + rand() * (crystal ? 10 : 9);
    const h = 3 + rand() * (crystal ? 17 : 10);
    const shape = [[x-w,y+3], [x-w*.75,y-h*.45], [x+w*.17,y-h],
      [x+w*.86,y-h*.31], [x+w,y+2], [x-w*.3,y+h*.5]];
    polygon(g, shape, '#191713', '#050505aa', 2);
    g.globalAlpha = .76 + rand() * .24;
    polygon(g, [shape[0], shape[1], shape[2], [x+.5,y-2], shape[5]], id === 'coal' ? '#504c47' : ore.color);
    polygon(g, [shape[2], shape[3], shape[4], shape[5], [x+.5,y-2]], crystal ? ore.color + '72' : ore.color + '55');
    line(g, [shape[1], shape[2], [x+.5,y-2]], id === 'coal' ? '#bcb1a478' : '#fff1cbac', 1.15);
    g.globalAlpha = 1;
  }
}

function createAtlas(kind, keys, painter) {
  const surface = document.createElement('canvas');
  surface.width = variants * TILE;
  surface.height = keys.length * TILE;
  const g = surface.getContext('2d');
  for (const [row, key] of keys.entries()) {
    for (let col = 0; col < variants; col++) {
      g.save();
      g.translate(col * TILE, row * TILE);
      g.beginPath();
      g.rect(0, 0, TILE, TILE);
      g.clip();
      painter(g, key, (row + 1) * 21979 + col * 317, kind);
      g.restore();
    }
  }
  return { surface, rows: new Map(keys.map((key, row) => [key, row])) };
}

function blit(g, atlas, id, variation, x, y, width, height = width) {
  g.drawImage(atlas.surface, variation * TILE, atlas.rows.get(id) * TILE, TILE, TILE, x, y, width, height);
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
    const light = g.createRadialGradient(x+8,y,0,x+8,y,34);
    light.addColorStop(0, '#ffb36983');
    light.addColorStop(1, '#ffb36900');
    box(g, x-25, y-35, 70, 70, light);
    box(g, x+5, y-4, 8, 3, '#ffe2a8');
  }
  if (Math.sin(time * 2.4) > .25) box(g, -12, -141, 4, 3, '#e59467');
  line(g, [[-244,0],[195,0]], '#4a4034', 5);
  g.restore();
}

function drill(g, x, y, size, visual, time, rig) {
  const jig = visual.drilling ? Math.sin(time * 83) * 1.1 : 0;
  const flip = visual.dx < 0 ? -1 : 1;
  g.save();
  g.translate(x, y + jig);
  g.scale(size / 100, size / 100);
  if (!visual.dx && visual.dy && (visual.drilling || visual.y > .05)) {
    g.rotate((visual.dy > 0 ? 1 : -1) * .77);
  }
  g.scale(flip, 1);
  g.fillStyle = '#0909089c';
  g.beginPath();
  g.ellipse(-5, 21, 43, 7, 0, 0, Math.PI * 2);
  g.fill();
  if (rig?.naturalWidth) {
    g.drawImage(rig,-48,-28,103,50);
    g.restore();
    return;
  }
  const iron = g.createLinearGradient(0,-14,0,22);
  iron.addColorStop(0,'#a49d88');
  iron.addColorStop(.25,'#4e4c42');
  iron.addColorStop(.58,'#262928');
  iron.addColorStop(1,'#615a4b');
  polygon(g, [[-41,9],[-33,0],[22,0],[32,9],[26,21],[-34,21],[-42,15]], iron, '#181918', 2.6);
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.arc(-33+i*9,11,4.2,0,Math.PI*2);
    g.fillStyle = i % 2 ? '#514f43' : '#6e6551';
    g.fill();
    g.strokeStyle = '#262725';
    g.lineWidth = 1.3;
    g.stroke();
  }
  for (let i = 0; i < 12; i++) line(g, [[-37+i*5.7,18],[-34+i*5.7,21]], '#ad9f7780', 1);
  const paint = g.createLinearGradient(0,-29,0,17);
  paint.addColorStop(0,'#efc477');
  paint.addColorStop(.43,'#c38d45');
  paint.addColorStop(1,'#71502a');
  polygon(g, [[-35,3],[-38,-12],[-28,-18],[-11,-18],[-4,-28],[12,-28],[26,-20],[28,-11],[35,-8],[34,6]], paint, '#3b3023', 2);
  polygon(g, [[-28,-17],[-12,-17],[-12,-5],[-31,-5]], '#4e4b40', '#252b2a');
  for (let i = 0; i < 4; i++) line(g, [[-28,-14+i*2],[-15,-14+i*2]], '#91816b', .8);
  polygon(g, [[-1,-25],[12,-25],[22,-18],[21,-11],[-3,-11]], '#2e4144', '#463c29', 1.6);
  polygon(g, [[1,-24],[10,-24],[17,-20],[4,-15],[-1,-15]], '#78908a80');
  line(g, [[7,-25],[7,-12]], '#6d6653', 1);
  line(g, [[-31,-2],[23,-2],[27,-5]], '#ebbc69aa', 1);
  box(g, 25,-10,8,4,'#ffecb6');
  box(g, -35,-8,3,4,'#d79665');
  polygon(g, [[29,-5],[39,-5],[53,3],[39,13],[29,13]], iron, '#241f19', 1.6);
  for (let i = 0; i < 4; i++) {
    const phase = visual.drilling ? (time * 29) % 1 : 0;
    const offset = (i + phase) * 4;
    line(g, [[32+offset,-5+offset*.35],[37+offset,3],[32+offset,12-offset*.35]], '#c6b799', 1.7);
  }
  g.restore();
}

export function createRenderer(canvas, { materials, rig, ridge }) {
  const g = canvas.getContext('2d', { alpha: false });
  if (!g) throw new Error('Canvas 2D context unavailable');
  let rocks;
  let caves;
  function setMaterials(image) {
    rocks = createAtlas(false,[...rockIds,...strata],(ctx,key,seed) => {
      const [major,minor] = key.split('/');
      rockTexture(ctx,major,seed,false,image);
      if (!minor) return;
      const rand = random(seed*3);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-2,33+rand()*19);
      ctx.lineTo(15,27+rand()*10);
      ctx.lineTo(31,30+rand()*21);
      ctx.lineTo(45,11+rand()*15);
      ctx.lineTo(64,14+rand()*22);
      ctx.lineTo(96,2+rand()*13);
      ctx.lineTo(101,65+rand()*29);
      ctx.lineTo(66,78+rand()*9);
      ctx.lineTo(44,59+rand()*23);
      ctx.lineTo(22,79+rand()*17);
      ctx.lineTo(-2,88+rand()*13);
      ctx.closePath();
      ctx.clip();
      ctx.globalAlpha = .84;
      rockTexture(ctx,minor,seed,false,image);
      ctx.restore();
    });
    caves = createAtlas(true,rockIds,(ctx,id,seed) => rockTexture(ctx,id,seed,true,image));
  }
  setMaterials(materials);
  const ores = createAtlas(false, oreIds, oreTexture);
  const motes = [];
  let width = 1, height = 1, dpr = 1, size = 60;
  let nextPuff = 0;
  let quality = 'high';
  let camera = null;
  let lastTime = 0;

  function resize(mode = quality) {
    quality = mode;
    const bounds = canvas.getBoundingClientRect();
    width = Math.max(1, bounds.width);
    height = Math.max(1, bounds.height);
    dpr = quality === 'low' ? 1 : Math.min(devicePixelRatio || 1, 1.65, Math.sqrt(2700000 / (width * height)));
    size = Math.round(Math.max(38, Math.min(83, width / (width < 560 ? 8.6 : 16), height / (height < 470 ? 5.2 : 8.6))));
    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    camera = null;
  }

  function draw(game, time, scanUntil = 0) {
    const { state, visual } = game;
    const delta = Math.min(.05, Math.max(time - lastTime, 0));
    lastTime = time;
    const detail = quality === 'high';
    camera ??= { x: visual.x, y: visual.y };
    if (Math.abs(camera.x - visual.x) + Math.abs(camera.y - visual.y) > 6) {
      camera.x = visual.x;
      camera.y = visual.y;
      motes.length = 0;
    }
    camera.x += (visual.x - camera.x) * (1 - Math.exp(-11 * delta));
    camera.y += (visual.y - camera.y) * (1 - Math.exp(-11 * delta));
    const x0 = Math.round(width * .50 - camera.x * size);
    const y0 = Math.round(height * (width <= 600 ? .46 : .47) - camera.y * size);
    const px = x0 + visual.x * size;
    const py = y0 + visual.y * size;
    const ground = y0 + size / 2;

    g.setTransform(dpr,0,0,dpr,0,0);
    box(g,0,0,width,height,'#16191a');
    if (ground > 0) {
      sky(g,width,ground,camera.x*size,size,detail,ridge);
      station(g,x0+HUB_X*size,ground-1,size,time);
    }

    const startX = Math.floor((-x0) / size - .5);
    const endX = Math.ceil((width - x0) / size + .5);
    const startY = Math.max(1, Math.floor((-y0) / size - .5));
    const endY = Math.ceil((height - y0) / size + .5);
    const scanning = scanUntil > time;
    for (let y = startY; y <= endY; y++) {
      const biome = biomeAt(y);
      for (let x = startX; x <= endX; x++) {
        const xx = x0 + (x-.5) * size;
        const yy = y0 + (y-.5) * size;
        const variation = index(x,y);
        const tile = tileAt(state,x,y);
        const boundary = x < 0 || x >= WIDTH || y >= HEIGHT;
        const rock = boundary ? biome.rock : tile.rock;
        if (rock === 'air') {
          blit(g,caves,biome.rock,variation,xx,yy,size+.5);
          continue;
        }
        const material = rock === biome.secondary ? biome.rock + '/' + rock : rock;
        blit(g,rocks,material,variation,xx,yy,size+.5);
        const distance = Math.hypot(x-visual.x,y-visual.y);
        const visibleOre = tile.ore && (distance < 2.45 ||
          (scanning && distance <= game.stats.scanRadius));
        if (visibleOre) blit(g,ores,tile.ore,variation,xx,yy,size+.5);
        if (boundary) { box(g,xx,yy,size+.5,size+.5,'#1213157f'); continue; }
        if (y === 1 || tileAt(state,x,y-1).rock === 'air') {
          polygon(g,[[xx,yy],[xx+size,yy],[xx+size,yy+size*.09],[xx+size*.75,yy+size*.16],
            [xx+size*.54,yy+size*.09],[xx+size*.27,yy+size*.15],[xx,yy+size*.1]], '#e6c6a337');
          line(g,[[xx,yy+1],[xx+size*.28,yy+2],[xx+size*.54,yy+1],[xx+size*.76,yy+3],[xx+size,yy+1]],'#e5c7a687',y === 1 ? 2 : 1);
        }
        if (x > 0 && tileAt(state,x-1,y).rock === 'air') box(g,xx,yy,4,size,'#c4a88f35');
        if (x < WIDTH-1 && tileAt(state,x+1,y).rock === 'air') box(g,xx+size-5,yy,5,size,'#100e0d70');
        if (y+1 < HEIGHT && tileAt(state,x,y+1).rock === 'air') box(g,xx,yy+size-5,size,5,'#100e0db0');
        if (visual.drilling && visual.targetX === x && visual.targetY === y) {
          line(g, [[xx+size*.17,yy+size*.59],[xx+size*.40,yy+size*.31],[xx+size*.51,yy+size*.50],[xx+size*.76,yy+size*.34]], '#181512cb', 1+visual.progress*3);
        }
      }
    }
    if (ground < height) {
      const light = g.createRadialGradient(px,py,0,px,py, Math.max(width,height)*.77);
      light.addColorStop(0,'#11151700');
      light.addColorStop(.16,'#11151718');
      light.addColorStop(.44,'#11151775');
      light.addColorStop(1,'#0d1013dc');
      box(g,0,Math.max(0,ground),width,height,light);
      const beamX = px + (visual.dx || .05)*size*1.05;
      const beamY = py + visual.dy*size*.85;
      const beam = g.createRadialGradient(beamX,beamY,0,beamX,beamY,size*2.35);
      beam.addColorStop(0,'#ffc06c52');
      beam.addColorStop(.3,'#f3bf6532');
      beam.addColorStop(1,'#eeb35e00');
      g.globalCompositeOperation = 'screen';
      box(g,beamX-size*2.4,beamY-size*2.4,size*4.8,size*4.8,beam);
      g.globalCompositeOperation = 'source-over';
    }

    if (scanning) {
      const radius = game.stats.scanRadius * size;
      g.beginPath();
      g.arc(px,py,radius,0,2*Math.PI);
      g.strokeStyle = '#edd7aa75';
      g.lineWidth = 1;
      g.setLineDash([6,8]);
      g.stroke();
      g.setLineDash([]);
      for (let y = startY; y <= endY; y++) {
        for (let x = startX; x <= endX; x++) {
          if (Math.hypot(x-visual.x,y-visual.y) > game.stats.scanRadius) continue;
          const tile = tileAt(state,x,y);
          if (!tile.ore) continue;
          const cx = x0 + x * size, cy = y0 + y * size;
          polygon(g,[[cx,cy-8],[cx+8,cy],[cx,cy+8],[cx-8,cy]],'#24211c', ORES[tile.ore].color, 1.8);
          if (tile.richness > 1) box(g,cx-1,cy-1,2,2,ORES[tile.ore].color);
        }
      }
    }

    if (visual.drilling && time > nextPuff) {
      nextPuff = time + (detail ? .036 : .09);
      motes.push({ x: visual.x + visual.dx*.61, y: visual.y + visual.dy*.61, dx: -visual.dx*.9+(Math.random()-.5), dy: -visual.dy*.5+(Math.random()-.57), life: .42, spark: Math.random() > .51 });
    }
    for (let i = motes.length-1; i >= 0; i--) {
      const p = motes[i];
      p.life -= delta;
      if (p.life <= 0) { motes.splice(i,1); continue; }
      p.x += p.dx * delta; p.y += p.dy * delta; p.dy += 1.1 * delta;
      g.globalAlpha = p.life * (p.spark ? 2 : 1.3);
      if (p.spark) line(g,[[x0+p.x*size,y0+p.y*size],[x0+(p.x-p.dx*.06)*size,y0+(p.y-p.dy*.06)*size]],'#ffca75',1.55);
      else {
        g.beginPath();
        g.arc(x0+p.x*size,y0+p.y*size,2+(1-p.life)*6,0,Math.PI*2);
        g.fillStyle = '#ad9175';
        g.fill();
      }
    }
    g.globalAlpha = 1;
    drill(g,px,py + (visual.y < .5 ? size*.26*(1-visual.y*2) : 0),size*.92,visual,time,rig);
  }

  return { resize, draw, setMaterials };
}
