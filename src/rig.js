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

function clamp01(value) {
  return Math.max(0, Math.min(value, 1));
}

function motion(ctx, visual, time) {
  const activity = visual.drilling ? 1 : visual.progress > 0 ? .54 : 0;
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
  pose.throttle = surfaceIdle ? 0 : pose.throttle + (activity - pose.throttle) * (1 - Math.exp(-delta * 20));
  if (visual.dx && Math.sign(visual.dx) !== pose.facing) {
    pose.facing *= -1;
    pose.pitch *= -1;
  }
  const aim = pitch * pose.facing;
  pose.pitch = surfaceIdle ? 0 : pose.pitch + (aim - pose.pitch) * (1 - Math.exp(-delta * 24));
  pose.flight = (pose.flight + delta * pose.throttle * 3.8) % 1;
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

function bodyAndAuger(ctx, rig, sx, sy, frame) {
  if (frame === 0) {
    ctx.drawImage(rig, 0, 0, SPRITE_WIDTH, SPRITE_HEIGHT);
    return;
  }
  if (!augers.has(rig)) augers.set(rig, makeAuger(rig, sx, sy));
  const auger = augers.get(rig);
  if (!auger) {
    ctx.drawImage(rig, 0, 0, SPRITE_WIDTH, SPRITE_HEIGHT);
    return;
  }
  if (!auger.frames.has(frame)) paintFlightFrame(auger, frame);
  ctx.drawImage(rig, 0, 0, BODY_WIDTH * sx, rig.naturalHeight, 0, 0, BODY_WIDTH, SPRITE_HEIGHT);
  ctx.drawImage(rig, BODY_WIDTH * sx, 0, AUGER_WIDTH * sx, AUGER_TOP * sy, BODY_WIDTH, 0, AUGER_WIDTH, AUGER_TOP);
  const lowerY = AUGER_TOP + AUGER_HEIGHT;
  const lowerHeight = SPRITE_HEIGHT - lowerY;
  ctx.drawImage(rig, BODY_WIDTH * sx, lowerY * sy, AUGER_WIDTH * sx, lowerHeight * sy,
    BODY_WIDTH, lowerY, AUGER_WIDTH, lowerHeight);
  ctx.drawImage(auger.canvas, 0, frame * AUGER_HEIGHT, AUGER_WIDTH, AUGER_HEIGHT,
    BODY_WIDTH, AUGER_TOP, AUGER_WIDTH, AUGER_HEIGHT);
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

export function drawRig(ctx, { x, y, size, visual, time, rig }) {
  const pose = motion(ctx, visual, time);
  const scale = size * TILE_WIDTH / SPRITE_WIDTH;
  const drilling = visual.drilling ? 1 : 0;
  const suspension = Math.sin(time * (drilling ? 53 : 26)) * pose.throttle;
  const thrust = drilling * (-1.6 + Math.sin(time * 61) * 2.4);

  ctx.save();
  ctx.translate(x, y);
  // Soft contact shadow stays on the terrain as the machine pitches into a cut.
  ctx.save();
  ctx.translate(-size * .06, size * .29);
  ctx.scale(size * .59, size * .17);
  const contact = ctx.createRadialGradient(0, 0, .07, 0, 0, 1);
  contact.addColorStop(0, '#0f0b09ba');
  contact.addColorStop(.58, '#0b090788');
  contact.addColorStop(1, '#0b090700');
  ctx.fillStyle = contact;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();

  ctx.rotate(pose.pitch + suspension * .017);
  ctx.scale(scale * pose.facing, scale);
  ctx.translate(-ORIGIN_X + thrust, -ORIGIN_Y + suspension * (drilling ? 2.9 : 1.7));

  if (rig?.naturalWidth) {
    const sx = rig.naturalWidth / SPRITE_WIDTH;
    const sy = rig.naturalHeight / SPRITE_HEIGHT;
    bodyAndAuger(ctx, rig, sx, sy, Math.floor(pose.flight * FLIGHT_FRAMES));
    if (pose.tracks > 0) drawTracks(ctx, rig, sx, sy, pose.tracks);
  } else {
    drawWaitingRig(ctx);
  }
  ctx.restore();
}
