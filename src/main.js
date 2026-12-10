import { ACHIEVEMENTS, createGame, METERS_PER_TILE, UPGRADES } from './core/game.js';
import { loadGame, saveGame } from './core/save.js';
import { BIOMES, biomeAt, HEIGHT, ORES } from './core/world.js';
import { createAudio } from './audio.js';
import { translator } from './locale.js';
import { createPlatform } from './platform.js';
import { createRenderer } from './render.js';

const $ = id => document.getElementById(id);
const read = key => { try { return localStorage.getItem('nedra.setting.' + key); } catch { return null; } };
const remember = (key, value) => { try { localStorage.setItem('nedra.setting.' + key, value); } catch {} };
const locale = value => value === 'ru' ? 'ru' : 'en';
const nameOf = item => language === 'ru' ? item.name : item.en;
const noDirection = { x: 0, y: 0 };
const movements = {
  ArrowLeft: { x: -1, y: 0 }, KeyA: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 }, KeyD: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 }, KeyW: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }, KeyS: { x: 0, y: 1 },
};
const loaded = loadGame();
const game = createGame(loaded.state);
const audio = createAudio();
const held = new Map();
const resetFocus = new Map();
const drives = [...document.querySelectorAll('[data-drive]')];
const compactControls = matchMedia('(max-width: 600px), (pointer: coarse) and (max-width: 1100px)');
const field = $('field');
const backdrop = $('dialog-backdrop');
const content = $('dialog-content');
const canvas = $('mine');
const materials = new Image();
const rig = new Image();
const ridge = new Image();
const station = new Image();
materials.addEventListener('load',() => {
  if (!renderer) return;
  renderer.setMaterials(materials);
  if (isInField) renderer.draw(game,gameTime,scanUntil);
});
materials.src = new URL('../assets/geology.webp',import.meta.url);
for (const image of [rig,ridge,station]) image.addEventListener('load',() => {
  if (isInField && renderer) renderer.draw(game,gameTime,scanUntil);
});
rig.src = new URL('../assets/rig.webp',import.meta.url);
ridge.src = new URL('../assets/ridge.webp',import.meta.url);
station.src = new URL('../assets/station.webp',import.meta.url);
let renderer;
let platform;
let language = locale(read('language') ?? (navigator.language.startsWith('ru') ? 'ru' : 'en'));
let t = translator(language);
let formatter = new Intl.NumberFormat(language);
let sound = read('sound') !== 'off';
let qualityPref = read('quality') ?? 'auto';
let quality = qualityPref === 'low' || (qualityPref === 'auto' &&
  (navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 4 ||
    matchMedia('(prefers-reduced-motion: reduce)').matches)) ? 'low' : 'high';
let isInField = false;
let modal = null;
let adActive = false;
let sdkPaused = false;
let busy = false;
let frame = 0;
let lastFrame = 0;
let lastDraw = 0;
let gameTime = 0;
let slowFrames = 0;
let scanUntil = 0;
let noticeUntil = 0;
let noticeText;
let saveDirty = loaded.source === 'new' || loaded.recovered;
let saveElapsed = 0;
let saleValue = 0;
let breakAvailableAt = 180;
let previousHud = '';
let saleCount = 0;
let swipe;

audio.enable(sound);
$('energy').setAttribute('aria-labelledby', 'energy-label');
$('cargo').setAttribute('aria-labelledby', 'cargo-label');
$('hull').setAttribute('aria-labelledby', 'hull-label');
for (const id of ['energy','cargo','hull']) $(id).previousElementSibling.id = id + '-label';

function el(tag, label, style) {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  if (style) node.className = style;
  return node;
}

function button(label, action, style = 'secondary', disabled = false, focusId = '') {
  const node = el('button', label, style);
  node.type = 'button';
  node.disabled = disabled || busy || adActive;
  if (focusId) node.dataset.focus = focusId;
  node.addEventListener('click', action);
  return node;
}

function translate() {
  t = translator(language);
  formatter = new Intl.NumberFormat(language);
  document.documentElement.lang = language;
  document.title = t('brand') + ' · ' + (language === 'ru' ? 'NEDRA' : 'Mining Expedition');
  for (const item of document.querySelectorAll('[data-t]')) item.textContent = t(item.dataset.t);
  for (const item of document.querySelectorAll('[data-label]')) item.setAttribute('aria-label', t(item.dataset.label));
  $('title-heading').replaceChildren(t('brand'), el('span', '.'));
  $('language-title').textContent = language === 'ru' ? 'EN' : 'RU';
  $('language-title').setAttribute('aria-label', language === 'ru' ? 'Switch to English' : 'Переключить на русский');
  $('start').textContent = t(game.state.depthRecord ? 'continue' : 'start');
  field.setAttribute('aria-label', t('brand'));
  previousHud = '';
  if (isInField) { updateHud(); renderDialog(); }
}

function toggleLanguage() {
  language = language === 'ru' ? 'en' : 'ru';
  remember('language', language);
  translate();
}

function toast(key, fields) {
  noticeText = { key, fields };
  noticeUntil = performance.now() + 3300;
  updateNotice();
}

function updateNotice(now = performance.now()) {
  const notice = $('notice');
  notice.hidden = !noticeText || now >= noticeUntil;
  if (!notice.hidden) {
    const message = t(noticeText.key, noticeText.fields);
    if (notice.textContent !== message) notice.textContent = message;
  }
}

function flush() {
  if (!saveDirty || loaded.incompatible) return;
  if (saveGame(game.state)) {
    saveDirty = false;
    saveElapsed = 0;
  } else if (noticeText?.key !== 'saveError' || performance.now() >= noticeUntil) {
    toast('saveError');
  }
}

function gameplayActive() {
  return isInField && !modal && !adActive && !sdkPaused && !document.hidden;
}

function syncActivity() {
  const canPlay = gameplayActive();
  audio.setActive(isInField && !adActive && !sdkPaused && !document.hidden && modal !== 'pause');
  if (canPlay) {
    platform?.gameplayStart();
    if (!frame) {
      lastFrame = 0;
      frame = requestAnimationFrame(loop);
    }
  } else {
    platform?.gameplayStop();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = 0;
    clearControls();
    audio.engine(false,false);
    flush();
  }
}

function updateDrive() {
  const input = [...held.values()].at(-1) ?? noDirection;
  for (const node of drives) node.setAttribute('aria-pressed', String(node.dataset.drive === `${input.x},${input.y}`));
}

function clearControls() {
  held.clear();
  swipe = null;
  updateDrive();
}

function useInput(key, direction) {
  if (!gameplayActive()) return;
  const prior = held.get(key);
  if (prior?.x === direction.x && prior?.y === direction.y) return;
  held.delete(key);
  held.set(key,direction);
  game.tick(.001,direction);
  audio.unlock();
  updateDrive();
}

function release(key) {
  if (held.delete(key)) updateDrive();
}

function haptic(duration) {
  try {
    if (sound && quality !== 'low') navigator.vibrate?.(duration);
  } catch {}
}

function consumeEvents() {
  for (const event of game.drainEvents()) {
    if (event.type !== 'blocked') saveDirty = true;
    switch (event.type) {
      case 'mine':
        renderer?.burst(event,game.visual);
        toast('mineToast', { name: nameOf(ORES[event.ore]), units: event.units });
        haptic(15);
        audio.cue(event.type);
        break;
      case 'blocked': {
        const messages = { drill: 'needDrill', cargo: 'full', energy: 'noEnergy', hull: 'noHull', edge: 'edge' };
        if (event.reason !== 'cargo' || !compactControls.matches) {
          toast(messages[event.reason] ?? 'edge', { level: event.required });
        }
        audio.cue('blocked');
        break;
      }
      case 'surface': toast('surfaced'); audio.cue('surface'); flush(); break;
      case 'rescue': toast('rescued', { value: event.lost }); flush(); break;
      case 'achievement': toast('unlocked', { name: nameOf(ACHIEVEMENTS[event.id]), value: event.reward }); audio.cue('achievement'); break;
      case 'dig': renderer?.burst(event,game.visual); audio.cue(event.type); break;
      case 'upgrade': case 'sale': audio.cue(event.type); break;
    }
  }
}

function currentTask() {
  const { state, stats } = game;
  if (game.returning) return ['ascending', 'ascendingHelp'];
  if (!game.onSurface && (game.cargoCount >= stats.capacity || state.energy <= game.returnCost + stats.energy * .14 || state.hull < 4)) return ['returnTask', 'returnHelp'];
  if (!state.soldTotal) return game.cargoCount ? ['sellTask','sellHelp'] : ['firstTask','firstHelp'];
  if (state.depthRecord < 72) return ['upgradeTask','upgradeHelp'];
  const target = [...BIOMES.slice(1).map(b => b.from * METERS_PER_TILE), (HEIGHT-1)*METERS_PER_TILE].find(depth => depth > state.depthRecord);
  return target ? ['deepTask','deepHelp',{ value: target }] : ['completeTask','completeHelp'];
}

function updateHud() {
  const { state, stats } = game;
  const scanActive = gameTime < scanUntil;
  const displayed = [state.y,Math.ceil(state.energy),Math.ceil(state.hull),game.cargoCount,state.credits,
    state.depthRecord,state.soldTotal,game.returning,game.onSurface,scanActive,quality,language];
  const signature = displayed.join('|');
  if (signature === previousHud) return;
  previousHud = signature;
  const zone = biomeAt(state.y);
  $('region').textContent = nameOf(zone);
  $('depth').textContent = `${formatter.format(state.y * METERS_PER_TILE)} ${t('meter')}`;
  $('credits').textContent = formatter.format(state.credits);
  for (const [label, raw, max] of [
    ['energy',state.energy,stats.energy],['hull',state.hull,stats.hull],['cargo',game.cargoCount,stats.capacity],
  ]) {
    const current = Math.ceil(Math.max(0,raw));
    const metric = $(label);
    metric.textContent = `${current}/${max}`;
    metric.setAttribute('aria-valuenow', current);
    metric.setAttribute('aria-valuemax', max);
    metric.toggleAttribute('data-low', label === 'cargo' ? current >= max : current < max * .22);
    $(label + '-bar').style.transform = `scaleX(${Math.min(1,raw / max)})`;
  }
  $('scale-position').style.top = `${1+state.y / (HEIGHT-1)*96}%`;
  $('scan').setAttribute('aria-pressed', String(scanActive));
  $('scan-legend').hidden = !scanActive;
  $('scan-legend').textContent = t('scanTip');
  $('brief-scan').hidden = !scanActive;
  $('brief-scan').textContent = t('scanTip');
  const [title, help, detail] = currentTask();
  $('brief-label').textContent = t('task');
  $('brief-title').textContent = t(title,detail);
  $('brief-detail').textContent = t(help);
}

function loop(now) {
  frame = 0;
  if (!gameplayActive()) return;
  const rawDelta = lastFrame ? (now - lastFrame) / 1000 : 0;
  const delta = Math.min(.05,rawDelta);
  lastFrame = now;
  gameTime += delta;
  saveElapsed += delta;
  game.tick(delta, [...held.values()].at(-1) ?? noDirection);
  consumeEvents();
  if (saveElapsed >= 2.5) { saveElapsed = 0; flush(); }
  updateHud();
  updateNotice(now);
  const visual = game.visual;
  audio.engine(visual.drilling, visual.progress > 0);
  const drawInterval = quality === 'low' ? 1000/31 : visual.progress > 0 ? 0 : 1000/31;
  if (now - lastDraw >= drawInterval) {
    lastDraw = now;
    renderer.draw(game,gameTime,scanUntil);
  }
  if (qualityPref === 'auto' && quality === 'high' && rawDelta > 0) {
    slowFrames = rawDelta > .031 ? slowFrames + 1 : Math.max(0, slowFrames - .33);
    if (slowFrames > 48) { quality = 'low'; renderer.resize(quality); }
  }
  frame = requestAnimationFrame(loop);
}

function setModal(value, opener) {
  if (adActive) return;
  if (!modal && value) resetFocus.set('modal', opener ?? document.activeElement);
  const old = modal;
  modal = value;
  backdrop.hidden = !modal;
  for (const element of field.children) if (element !== backdrop) element.inert = Boolean(modal);
  syncActivity();
  renderDialog(old !== modal);
  if (!modal && old) resetFocus.get('modal')?.focus();
}

function actionRow(...actions) {
  const row = el('div',null,'actions');
  row.append(...actions);
  content.append(row);
}

function addRow(label, help, action) {
  const row = el('div',null,'row');
  const text = el('div');
  text.append(el('strong',label),el('small',help));
  row.append(text);
  if (action) row.append(action);
  content.append(row);
}

function openBase() {
  setModal(game.onSurface ? 'base' : 'aid',$('base'));
}

function sell(multiplier) {
  saleValue = game.sell(multiplier);
  if (!saleValue) return;
  saleCount += 1;
  consumeEvents();
  flush();
  updateHud();
  setModal('sale');
  // The result screen has no rewarded action and gameplay is already paused.
  if (multiplier === 1 && saleCount >= 3 && gameTime >= breakAvailableAt && platform?.canInterstitial()) {
    saleCount = 0;
    breakAvailableAt = gameTime + 180;
    void platform.interstitial();
  }
}

async function reward(type) {
  if (busy || !platform?.canReward()) return;
  busy = true;
  renderDialog();
  let granted = false;
  try { granted = await platform.rewarded(); }
  finally { busy = false; }
  if (!granted) toast('rewardUnavailable');
  else if (type === 'sell') sell(2);
  else {
    if (type === 'energy') game.restockEnergy();
    if (type === 'supplies') game.rewardSupplies();
    consumeEvents();
    flush();
    toast('rewarded');
  }
  updateHud();
  renderDialog();
}

function renderDialog(moveFocus = false) {
  if (!modal) return;
  const focusKey = document.activeElement?.dataset.focus;
  const scroll = moveFocus ? 0 : content.scrollTop;
  const titles = {
    base: ['depot','depotTitle'], aid: ['aid','aidTitle'], rescue: ['aid','rescueTitle'],
    sale: ['report','saleTitle'], log: ['journalSection','mineralCollection'], pause: ['settings','settingsTitle'],
  };
  $('dialog-section').textContent = t(titles[modal][0]);
  $('dialog-title').textContent = t(titles[modal][1]);
  $('close').disabled = adActive || busy;
  content.replaceChildren();
  if (adActive) {
    content.append(el('p',t('video')));
    return;
  }
  if (noticeText && ['rewarded','rewardUnavailable','saveError'].includes(noticeText.key) &&
      performance.now() < noticeUntil) {
    const feedback = el('p',t(noticeText.key,noticeText.fields),'dialog-feedback');
    feedback.setAttribute('role','status');
    content.append(feedback);
  }
  if (modal === 'base') {
    content.append(el('p',t('workshopBalance',{value:formatter.format(game.state.credits)}),'workshop-balance'));
    content.append(el('p',t('depotHelp')));
    const manifest = el('div',null,'cargo-list');
    for (const [id, units] of Object.entries(game.state.cargo)) {
      const item = el('span');
      const dot = el('i',null,'mineral-dot');
      dot.style.backgroundColor = ORES[id].color;
      item.append(dot,`${nameOf(ORES[id])} ×${units}`);
      manifest.append(item);
    }
    if (game.cargoCount) {
      content.append(manifest);
      const sale = button(t('sell',{ value: formatter.format(game.sellValue) }),() => sell(1),'primary',false,'sell');
      actionRow(sale,...(platform?.canReward() ? [button(t('double'),() => void reward('sell'),'secondary',false,'double')] : []));
    } else content.append(el('p',t('empty')));
    content.append(el('h3',t('workshop')));
    for (const [id, definition] of Object.entries(UPGRADES)) {
      const quote = game.upgradeQuote(id);
      addRow(`${nameOf(definition)} · ${t('level',quote)}`,t(id+'Info'),
        button(quote.cost === null ? t('maximum') : `${t('improve')} · ${formatter.format(quote.cost)}`,() => {
          game.buy(id); consumeEvents(); updateHud(); flush(); renderDialog();
        },'secondary',!quote.available,id));
    }
  }
  if (modal === 'aid') {
    const returnCost = game.returnCost;
    const canReturn = Number.isFinite(returnCost) && game.state.energy + 1e-8 >= returnCost;
    content.append(el('p',canReturn ? t('reserve',{ value: Math.ceil(returnCost) }) : t('noRoute')));
    actionRow(button(t('returnAuto'),() => { if (game.startReturn()) setModal(null); },'primary',!canReturn,'auto-return'),
      button(t('rescue'),() => setModal('rescue'),'secondary',false,'rescue'));
    if (platform?.canReward()) {
      const rewards = [];
      if (game.state.energy < game.stats.energy*.9 && !game.state.fieldChargeUsed) {
        rewards.push(button(t('rewardEnergy'),() => void reward('energy'),'secondary',false,'reward-energy'));
      }
      if (game.cargoCount < game.stats.capacity && !game.state.supplyUsed) {
        rewards.push(button(t('rewardSupplies'),() => void reward('supplies'),'secondary',false,'reward-supplies'));
      }
      if (rewards.length) actionRow(...rewards);
    }
  }
  if (modal === 'rescue') {
    content.append(el('p',t('rescueHelp')));
    actionRow(button(t('rescueNow'),() => {
      if (game.rescue()) { consumeEvents(); updateHud(); renderer.draw(game,gameTime,scanUntil); setModal('base'); }
    },'primary',false,'rescue-now'), button(t('cancel'),() => setModal('aid')));
  }
  if (modal === 'sale') {
    content.append(el('p',t('saleText',{ value: formatter.format(saleValue) })));
    actionRow(button(t('workshop'),() => setModal('base'),'primary'),button(t('leave'),() => setModal(null)));
  }
  if (modal === 'log') {
    content.append(el('p',t('journalStats',{
      depth: game.state.depthRecord, sorties: game.state.sorties,
      found: Object.keys(game.state.discovered).length, total: Object.keys(ORES).length,
    })));
    for (const [id, definition] of Object.entries(ORES)) {
      const found = game.state.discovered[id];
      const sample = el('span','◆', found ? 'achievement-done' : '');
      if (found) sample.style.color = definition.color;
      addRow(found ? nameOf(definition) : '—', found ? t('mineralValue',{ value: definition.value, found }) : t('unknown'),sample);
    }
    content.append(el('h3',t('achievements')));
    for (const [id, definition] of Object.entries(ACHIEVEMENTS)) {
      addRow(nameOf(definition),`+${definition.reward}`,el('span',game.state.achievements[id] ? '✓' : '○','achievement-done'));
    }
  }
  if (modal === 'pause') {
    const settings = { auto: 'auto', low: 'low', high: 'detailed' };
    content.append(el('p',t('keyHelp')));
    addRow(t('sound'),'',button(t(sound ? 'on' : 'off'),() => {
      sound = !sound; remember('sound',sound ? 'on' : 'off'); audio.enable(sound); renderDialog();
    },'secondary',false,'sound'));
    addRow(t('graphics'),'',button(t(settings[qualityPref] ?? 'auto'),() => {
      const variants = ['auto','low','high'];
      qualityPref = variants[(variants.indexOf(qualityPref)+1)%variants.length];
      quality = qualityPref === 'low' ? 'low' : 'high';
      remember('quality',qualityPref); slowFrames = 0; resize(); renderDialog();
    },'secondary',false,'quality'));
    addRow(t('language'),'',button(language === 'ru' ? 'Русский' : 'English',toggleLanguage,'secondary',false,'language'));
    actionRow(button(t('resume'),() => setModal(null),'primary'),button(t('titleMenu'),exit));
  }
  content.scrollTop = scroll;
  if (moveFocus) $('close').focus();
  else if (focusKey) content.querySelector(`[data-focus="${focusKey}"]`)?.focus({ preventScroll: true });
}

function resize() {
  if (!isInField || !renderer) return;
  renderer.resize(quality);
  renderer.draw(game,gameTime,scanUntil);
}

function scan() {
  if (!gameplayActive()) return;
  scanUntil = gameTime < scanUntil ? gameTime : gameTime + 5.2;
  if (gameTime < scanUntil) audio.cue('scan');
  updateHud();
}

function start() {
  if (isInField || adActive) return;
  isInField = true;
  field.hidden = false;
  $('title-screen').hidden = true;
  renderer ??= createRenderer(canvas,{ materials,rig,ridge,station });
  resize();
  updateHud();
  if (loaded.recovered) toast('recovered');
  else if (loaded.incompatible) toast('incompatible');
  syncActivity();
  audio.unlock();
  $('base').focus({ preventScroll: true });
}

function exit() {
  setModal(null);
  isInField = false;
  field.hidden = true;
  $('title-screen').hidden = false;
  syncActivity();
  translate();
  $('start').focus();
}

$('start').addEventListener('click',start);
$('language-title').addEventListener('click',toggleLanguage);
$('base').addEventListener('click',openBase);
$('scan').addEventListener('click',scan);
$('log').addEventListener('click',() => setModal('log',$('log')));
$('pause').addEventListener('click',() => setModal('pause',$('pause')));
$('close').addEventListener('click',() => { if (!busy) setModal(null); });
window.addEventListener('resize',resize);
window.addEventListener('blur',clearControls);
window.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',syncActivity);
window.addEventListener('keydown', event => {
  if (!isInField || sdkPaused || adActive || event.altKey || event.ctrlKey || event.metaKey) return;
  if (modal && event.key === 'Tab') {
    const tabbable = [...backdrop.querySelectorAll('button:not(:disabled)')];
    const edge = event.shiftKey ? tabbable[0] : tabbable.at(-1);
    if (event.target === edge && tabbable.length) {
      event.preventDefault();
      (event.shiftKey ? tabbable.at(-1) : tabbable[0]).focus();
    }
    return;
  }
  if (event.code === 'Escape') {
    event.preventDefault();
    if (!event.repeat && !busy) setModal(modal ? null : 'pause',$('pause'));
  } else if (movements[event.code] && !modal) {
    event.preventDefault();
    if (!event.repeat) useInput(event.code,movements[event.code]);
  } else if (!event.repeat && !modal) {
    if (event.code === 'KeyE') openBase();
    if (event.code === 'KeyC') scan();
    if (event.code === 'KeyJ') setModal('log',$('log'));
  }
});
window.addEventListener('keyup',event => release(event.code));

for (const node of drives) {
  const [x,y] = node.dataset.drive.split(',').map(Number);
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !gameplayActive()) return;
    event.preventDefault();
    node.setPointerCapture(event.pointerId);
    useInput(event.pointerId,{ x,y });
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    node.addEventListener(type,event => release(event.pointerId));
  }
  node.addEventListener('keydown',event => {
    if (!['Space','Enter'].includes(event.code) || event.repeat) return;
    event.preventDefault();
    useInput('drive-'+event.code,{ x,y });
  });
  node.addEventListener('keyup',event => release('drive-'+event.code));
  node.addEventListener('blur',() => { release('drive-Space'); release('drive-Enter'); });
}

canvas.addEventListener('pointerdown',event => {
  if (event.button !== 0 || swipe || !gameplayActive()) return;
  canvas.setPointerCapture(event.pointerId);
  swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointermove',event => {
  if (swipe?.id !== event.pointerId) return;
  const x = event.clientX-swipe.x;
  const y = event.clientY-swipe.y;
  if (Math.max(Math.abs(x),Math.abs(y)) < 14) release(event.pointerId);
  else useInput(event.pointerId, Math.abs(x) > Math.abs(y) ? { x:Math.sign(x), y:0 } : { x:0, y:Math.sign(y) });
});
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  canvas.addEventListener(type,event => { if (swipe?.id === event.pointerId) swipe = null; release(event.pointerId); });
}

translate();
const fetchConfig = fetch(new URL('../platform.json',import.meta.url), { signal: AbortSignal.timeout(4500) })
  .then(response => response.ok ? response.json() : {}).catch(() => ({}));
platform = await createPlatform(await fetchConfig,{
  setAdActive(active) {
    adActive = active;
    syncActivity();
    renderDialog();
  },
  setPlatformPaused(paused) {
    sdkPaused = paused;
    syncActivity();
  },
  onAdAvailabilityChanged() { renderDialog(); },
}).catch(() => createPlatform());
if (!read('language') && !isInField) {
  language = platform.language;
  translate();
}
void platform.ready();
syncActivity();
