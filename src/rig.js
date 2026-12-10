// Coordinates in the original illustration, including the cone and wheel hubs.
const SPRITE_WIDTH = 336;
const SPRITE_HEIGHT = 162;
const ORIGIN_X = 145;
const ORIGIN_Y = 80;
const BODY_WIDTH = 245;
const AUGER_WIDTH = SPRITE_WIDTH - BODY_WIDTH;
const AUGER_TOP = 43;
const AUGER_HEIGHT = 117 - AUGER_TOP;
const FLIGHT_FRAMES = 16;
const TILE_WIDTH = 1.4;
const VERTICAL_PITCH = Math.PI * .456;
const WHEELS = [
  [27,130,12.5], [56,138,10.5], [85,138,10.5], [114,138,10.5],
  [142,138,10.5], [171,138,10.5], [200,137,10.5], [229,130,12.5],
];
const poses = new WeakMap();
const augers = new WeakMap();
const fittings = new WeakMap();
const shadows = new WeakMap();
const FITTING_MARGIN = 20;

const rank = value => Number.isFinite(value) ? Math.max(1,Math.min(32,Math.floor(value))) : 1;
const level = value => value < 2 ? 0 : value < 6 ? 1 : value < 13 ? 2 : 3;

// Cosmetic tiers mirror equipment investment without modifying gameplay or save data.
export function rigVisualProfile(upgrades = {}) {
  const drill = rank(upgrades.drill), motor = rank(upgrades.motor);
  const battery = rank(upgrades.battery), cargo = rank(upgrades.cargo), scanner = rank(upgrades.scanner);
  return {
    drill:level(drill), motor:level(motor), battery:level(battery), cargo:level(cargo), scanner:level(scanner),
    deepChassis:drill>=21, horizonChassis:drill>=30,
    flightRate:3.8+(drill-1)*.135,
    suspension:1-(motor-1)*.018,
    beamReach:1+(scanner-1)*.021,
    lampReach:1+(scanner-1)*.012,
  };
}

function fittingArt(ctx, profile) {
  const key = `${profile.drill}${profile.motor}${profile.battery}${profile.cargo}${profile.scanner}${+profile.deepChassis}${+profile.horizonChassis}`;
  let cached = fittings.get(ctx);
  if (cached?.key === key) return cached.canvas;
  const canvas = ctx.canvas.ownerDocument.createElement('canvas');
  canvas.width = SPRITE_WIDTH+FITTING_MARGIN*2;
  canvas.height = SPRITE_HEIGHT+FITTING_MARGIN*2;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.translate(FITTING_MARGIN,FITTING_MARGIN);
  // Paint once per equipment tier change, not once per frame.
  const steel = g.createLinearGradient(0,0,0,130);
  steel.addColorStop(0,'#969d9a'); steel.addColorStop(.52,'#50595b'); steel.addColorStop(1,'#242c2d');
  const panel = (x,y,w,h,fill='#515a5b') => {
    g.beginPath(); g.roundRect(x,y,w,h,2); g.fillStyle=fill; g.fill();
    g.strokeStyle='#1d2425'; g.lineWidth=1.6; g.stroke();
    g.strokeStyle='#f4e3c34f'; g.lineWidth=1; g.beginPath(); g.moveTo(x+3,y+2); g.lineTo(x+w-3,y+2); g.stroke();
  };
  const bolt = (x,y) => {
    g.fillStyle='#22292a'; g.beginPath();g.arc(x,y,2.3,0,Math.PI*2);g.fill();
    g.fillStyle='#b1b6ae';g.beginPath();g.arc(x-.5,y-.6,1.25,0,Math.PI*2);g.fill();
  };

  if (profile.battery) {
    // Protected auxiliary cells above the engine hood.
    panel(31,12,64,15,steel);
    if (profile.battery>1) {
      panel(33,profile.battery===3?-11:-3,60,profile.battery===3?24:16,'#394c50');
      g.fillStyle='#203335';g.fillRect(38,profile.battery===3?-8:0,48,3);
    }
    for (let i=0;i<profile.battery;i++) {
      panel(37+i*18,14,14,11,'#25383d');
      g.fillStyle='#76c5b0';g.fillRect(40+i*18,17,7,3);
    }
    bolt(34,22);bolt(91,22);
  }
  if (profile.cargo) {
    // External hopper brackets and increasingly robust rear storage.
    const rear = 8-profile.cargo*8;
    const span = 16+profile.cargo*8;
    panel(rear,44,span,45,'#494e45');
    panel(rear+4,49,span-8,33,'#aea17a');
    for (let i=0;i<profile.cargo;i++) {
      g.fillStyle='#343c39';g.fillRect(rear+6,53+i*7,span-12,2.7);
    }
    bolt(rear+6,81);
    if (profile.cargo>1) {
      panel(rear,41,span,8,'#303a3c');
      g.fillStyle='#e9bd70';g.fillRect(rear+5,43,9,3);
    }
  }
  if (profile.motor) {
    // Reinforced track rail; leaves the existing animated wheel hubs unobscured.
    panel(18,105,216,8+profile.motor,steel);
    for (let i=0;i<profile.motor+2;i++) bolt(27+i*194/(profile.motor+1),109);
    if (profile.motor===3) {
      panel(26,35,57,5,'#8d9896');
      panel(26,70,57,5,'#8d9896');
    }
    if (profile.motor>1) {
      panel(92,90,102,13,'#354347');
      g.fillStyle='#bca46d';g.fillRect(97,94,89,2);
      for (let i=0;i<profile.motor;i++) bolt(105+i*36,98);
    }
  }
  if (profile.drill) {
    // Replace the worn collar with harder metal and add graded locking bands.
    panel(221,48,12,56,steel);bolt(227,55);bolt(227,97);
    for (let i=0;i<profile.drill;i++) {
      const x=237+i*7;
      g.beginPath();g.moveTo(x,47+i*3);g.lineTo(x+3,50+i*2);g.lineTo(x+3,106-i*3);g.lineTo(x,111-i*3);g.closePath();
      g.fillStyle=i===2?'#c3d3cc':'#88918c';g.fill();
      g.strokeStyle='#2d3435';g.lineWidth=.8;g.stroke();
    }
    if (profile.drill>1) {
      // Hydraulic bracket changes the machine's silhouette while leaving the
      // rotating conical flights unobstructed.
      const tip=profile.drill===3?305:278;
      g.beginPath();g.moveTo(231,46);g.lineTo(240,31);g.lineTo(tip,42);
      g.lineTo(tip-3,47);g.lineTo(248,40);g.lineTo(238,52);g.closePath();
      g.fillStyle='#7f918f';g.fill();g.strokeStyle='#243135';g.stroke();
      g.beginPath();g.moveTo(231,109);g.lineTo(240,123);g.lineTo(tip,111);
      g.lineTo(tip-3,106);g.lineTo(248,115);g.lineTo(238,103);g.closePath();
      g.fillStyle='#526468';g.fill();g.stroke();
      if (profile.drill===3) {
        panel(255,32,22,7,'#c1b78f');panel(255,116,22,7,'#c1b78f');
      }
    }
  }
  if (profile.scanner) {
    // Roof-mounted survey transceiver with a physical dish rather than a HUD decoration.
    panel(183,21,25,12,'#4b6269');panel(186,18,19,4,steel);
    g.strokeStyle='#a5b7b6';g.lineWidth=2;g.beginPath();g.moveTo(197,18);g.lineTo(197,9);g.stroke();
    for (let i=0;i<profile.scanner;i++) {
      g.fillStyle=i===2?'#c1f4df':'#74c7c2';g.fillRect(187+i*6,25,4,3);
    }
    if (profile.scanner>1) {
      g.strokeStyle='#93aba9';g.lineWidth=2;g.beginPath();g.moveTo(197,9);g.lineTo(197,-5);g.stroke();
      g.beginPath();g.arc(197,-5,profile.scanner===3?12:8,Math.PI*.05,Math.PI*.95);g.stroke();
      g.fillStyle='#e1ecdc';g.fillRect(196,-9,2,5);
    }
  }
  if(profile.deepChassis){
    // Deep exploration model: reinforced cabin, armored skid and twin cooling loops.
    const trim=profile.horizonChassis?'#dec28a':'#8da9a6';
    panel(88,27,76,58,'#35464a');panel(94,32,64,17,'#213235');
    g.fillStyle=trim;g.fillRect(97,35,58,3);g.fillRect(97,44,58,2);
    for(let i=0;i<4;i++){ panel(99+i*14,57,10,18,'#536362');bolt(104+i*14,78); }
    panel(12,99,220,8,'#3a494d');
    g.fillStyle=trim;g.fillRect(20,100,204,2);
    if(profile.horizonChassis){panel(74,18,103,9,'#6b634d');g.fillStyle='#f2dab0';g.fillRect(86,20,74,2);}
  }
  fittings.set(ctx,{key,canvas});
  return canvas;
}

function clamp01(value) {
  return Math.max(0, Math.min(value, 1));
}

function motion(ctx, visual, time, profile) {
  let activity = visual.drilling ? 1 : visual.progress > 0 ? .54 : 0;
  const surfaceIdle = visual.y === 0 && activity === 0;
  const pitch = visual.dx || surfaceIdle ? 0 : visual.dy * VERTICAL_PITCH;
  let pose = poses.get(ctx);
  if (!pose) {
    pose = {
      facing: visual.dx < 0 ? -1 : 1,
      pitch,
      time, x: visual.x, y: visual.y, throttle: 0, flight: 0, tracks: 0,
    };
    poses.set(ctx, pose);
  }
  const delta = Math.min(.05, Math.max(0, time - pose.time));
  const distance = Math.min(.24, Math.hypot(visual.x - pose.x, visual.y - pose.y));
  if (distance>.001 && !visual.drilling) activity=.54;
  pose.throttle += (activity - pose.throttle) * (1 - Math.exp(-delta * 20));
  if (visual.dx && Math.sign(visual.dx) !== pose.facing) {
    pose.facing *= -1;
    pose.pitch *= -1;
  }
  const aim = pitch * pose.facing;
  pose.pitch += (aim - pose.pitch) * (1 - Math.exp(-delta * 24));
  pose.flight = (pose.flight + delta * pose.throttle * profile.flightRate) % 1;
  pose.tracks += distance * 157 + (visual.drilling ? delta * 21 : 0);
  pose.time = time;
  pose.x = visual.x;
  pose.y = visual.y;
  return pose;
}

function makeAuger(rig, sx, sy) {
  const canvas = rig.ownerDocument.createElement('canvas');
  canvas.width = AUGER_WIDTH;
  canvas.height = AUGER_HEIGHT * FLIGHT_FRAMES;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(rig, BODY_WIDTH * sx, AUGER_TOP * sy, AUGER_WIDTH * sx, AUGER_HEIGHT * sy,
    0, 0, AUGER_WIDTH, AUGER_HEIGHT);
  try {
    const source = ctx.getImageData(0, 0, AUGER_WIDTH, AUGER_HEIGHT);
    return { canvas, ctx, source, frames: new Set([0]) };
  } catch {
    return null;
  }
}

function radiusAt(x) {
  return 36 - Math.max(0, x) * .367;
}

function sampleFlight(x, y, offset) {
  const fromX = Math.round(x + offset);
  const axis = ORIGIN_Y - AUGER_TOP;
  if (fromX < 0 || fromX >= AUGER_WIDTH) return -1;
  const fromY = Math.round(axis + (y - axis) * radiusAt(fromX) / radiusAt(x));
  if (fromY < 0 || fromY >= AUGER_HEIGHT) return -1;
  return (fromY * AUGER_WIDTH + fromX) * 4;
}

function paintFlightFrame(auger, index) {
  const { ctx, source, frames } = auger;
  const frame = ctx.createImageData(AUGER_WIDTH, AUGER_HEIGHT);
  const original = source.data;
  frame.data.set(original);
  const phase = index / FLIGHT_FRAMES;
  const blend = phase * phase * (3 - 2 * phase);
  for (let x = 1; x < AUGER_WIDTH - 1; x++) {
    const pitch = 23 - x * .145;
    const inset = clamp01(Math.min(x - 1, (AUGER_WIDTH - 2 - x) * .7) / 8);
    for (let y = 0; y < AUGER_HEIGHT; y++) {
      const target = (y * AUGER_WIDTH + x) * 4;
      if (original[target + 3] < 96) continue;
      const a = sampleFlight(x, y, pitch * phase);
      const b = sampleFlight(x, y, pitch * (phase - 1));
      const first = a >= 0 ? original[a + 3] / 255 * (1 - blend) * inset : 0;
      const second = b >= 0 ? original[b + 3] / 255 * blend * inset : 0;
      for (let channel = 0; channel < 3; channel++) {
        const pixel = original[target + channel];
        frame.data[target + channel] = pixel +
          first * ((original[a + channel] ?? pixel) - pixel) +
          second * ((original[b + channel] ?? pixel) - pixel);
      }
    }
  }
  ctx.putImageData(frame, 0, AUGER_HEIGHT * index);
  frames.add(index);
}

function bodyAndAuger(ctx, rig, sx, sy, frame, drillTier) {
  if (frame === 0 && drillTier < 2) {
    ctx.drawImage(rig, 0, 0, SPRITE_WIDTH, SPRITE_HEIGHT);
    return;
  }
  // Higher-class cones are visibly longer and thicker. Mechanical reach still
  // follows the game's tile model, not the decorative silhouette.
  const coneWidth = AUGER_WIDTH * (drillTier === 3 ? 1.18 : drillTier === 2 ? 1.09 : 1);
  const coneHeight = AUGER_HEIGHT * (drillTier === 3 ? 1.16 : drillTier === 2 ? 1.08 : 1);
  const coneTop = AUGER_TOP-(coneHeight-AUGER_HEIGHT)*.5;
  if (frame && !augers.has(rig)) augers.set(rig, makeAuger(rig, sx, sy));
  const auger = frame ? augers.get(rig) : null;
  if (auger && !auger.frames.has(frame)) paintFlightFrame(auger, frame);
  ctx.drawImage(rig, 0, 0, BODY_WIDTH * sx, rig.naturalHeight, 0, 0, BODY_WIDTH, SPRITE_HEIGHT);
  ctx.drawImage(rig, BODY_WIDTH * sx, 0, AUGER_WIDTH * sx, AUGER_TOP * sy, BODY_WIDTH, 0, AUGER_WIDTH, AUGER_TOP);
  const lowerY = AUGER_TOP + AUGER_HEIGHT;
  const lowerHeight = SPRITE_HEIGHT - lowerY;
  ctx.drawImage(rig, BODY_WIDTH * sx, lowerY * sy, AUGER_WIDTH * sx, lowerHeight * sy,
    BODY_WIDTH, lowerY, AUGER_WIDTH, lowerHeight);
  if (auger) ctx.drawImage(auger.canvas, 0, frame * AUGER_HEIGHT, AUGER_WIDTH, AUGER_HEIGHT,
    BODY_WIDTH, coneTop, coneWidth, coneHeight);
  else ctx.drawImage(rig,BODY_WIDTH*sx,AUGER_TOP*sy,AUGER_WIDTH*sx,AUGER_HEIGHT*sy,
    BODY_WIDTH,coneTop,coneWidth,coneHeight);
}

function drawTracks(ctx, rig, sx, sy, travel) {
  for (const [x, y, radius] of WHEELS) {
    const diameter = radius * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(travel / radius * .62);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(rig, (x - radius) * sx, (y - radius) * sy, diameter * sx, diameter * sy,
      -radius, -radius, diameter, diameter);
    ctx.restore();
  }

  const pitch = 15;
  const phase = travel % pitch;
  ctx.beginPath();
  for (let i = 0; i < 13; i++) {
    const top = 33 + i * pitch + phase;
    const bottom = 40 + i * pitch - phase;
    ctx.moveTo(top, 105);
    ctx.lineTo(top + 6, 105.4);
    ctx.moveTo(bottom, 154.7);
    ctx.lineTo(bottom + 6, 155.2);
  }
  ctx.strokeStyle = '#b1a08869';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}

function drawWaitingRig(ctx) {
  ctx.fillStyle = '#25231f';
  ctx.beginPath();
  ctx.moveTo(26, 102);
  ctx.arcTo(250, 102, 250, 158, 23);
  ctx.arcTo(250, 158, 2, 158, 23);
  ctx.arcTo(2, 158, 2, 102, 23);
  ctx.arcTo(2, 102, 250, 102, 23);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ae7539';
  ctx.beginPath();
  ctx.moveTo(6, 104);
  ctx.lineTo(18, 19);
  ctx.lineTo(102, 18);
  ctx.lineTo(112, 3);
  ctx.lineTo(177, 3);
  ctx.lineTo(195, 43);
  ctx.lineTo(241, 44);
  ctx.lineTo(249, 102);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#434b4c';
  ctx.fillRect(119, 22, 58, 34);
  ctx.fillStyle = '#776b61';
  ctx.beginPath();
  ctx.moveTo(248, 44);
  ctx.lineTo(333, 77);
  ctx.lineTo(250, 112);
  ctx.closePath();
  ctx.fill();
}

function contactTexture(ctx) {
  if (shadows.has(ctx)) return shadows.get(ctx);
  const canvas = ctx.canvas.ownerDocument.createElement('canvas');
  canvas.width=canvas.height=64;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const contact = g.createRadialGradient(32,32,2.24,32,32,32);
  contact.addColorStop(0,'#0f0b09ba');
  contact.addColorStop(.58,'#0b090788');
  contact.addColorStop(1,'#0b090700');
  g.fillStyle=contact;g.fillRect(0,0,64,64);
  shadows.set(ctx,canvas);
  return canvas;
}

export function drawRig(ctx, { x, y, size, visual, time, rig, profile = rigVisualProfile() }) {
  const pose = motion(ctx, visual, time, profile);
  const scale = size * TILE_WIDTH / SPRITE_WIDTH;
  const drilling = visual.drilling ? 1 : 0;
  const suspension = Math.sin(time * (drilling ? 53 : 26)) * pose.throttle * profile.suspension;
  const thrust = drilling * (-1.6 + Math.sin(time * 61) * 2.4);

  ctx.save();
  ctx.translate(x, y);
  // Soft contact shadow stays on the terrain as the machine pitches into a cut.
  const contact = contactTexture(ctx);
  if (contact) {
    ctx.save();
    // Align contact with the tracks on horizontal and vertical cuts.
    ctx.rotate(pose.pitch);
    ctx.drawImage(contact,-size*.65,size*.12,size*1.18,size*.34);
    ctx.restore();
  }

  ctx.rotate(pose.pitch + suspension * .017);
  ctx.scale(scale * pose.facing, scale);
  ctx.translate(-ORIGIN_X + thrust, -ORIGIN_Y + suspension * (drilling ? 2.9 : 1.7));

  if (rig?.naturalWidth) {
    const sx = rig.naturalWidth / SPRITE_WIDTH;
    const sy = rig.naturalHeight / SPRITE_HEIGHT;
    bodyAndAuger(ctx, rig, sx, sy, Math.floor(pose.flight * FLIGHT_FRAMES),profile.drill);
    if (pose.tracks > 0 && pose.throttle > .025) drawTracks(ctx, rig, sx, sy, pose.tracks);
  } else {
    drawWaitingRig(ctx);
  }
  if (profile.drill || profile.motor || profile.battery || profile.cargo || profile.scanner) {
    const overlay = fittingArt(ctx,profile);
    if (overlay) ctx.drawImage(overlay,-FITTING_MARGIN,-FITTING_MARGIN);
  }
  ctx.restore();
}
