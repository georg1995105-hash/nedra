import {expeditionSites,nearestSite,researchBonus} from './core/expeditions.js';
import { ACHIEVEMENTS, createGame, DRILL_CLASS_RANKS, MAX_LEVEL, METERS_PER_TILE, UPGRADES } from './core/game.js?v=1.1.2';
import { activeContract, offersFor, acceptContract, cancelContract } from './core/contracts.js';
import { loadGame, saveGame } from './core/save.js';
import { BIOMES, biomeAt, HEIGHT, HUB_X, ORES, ROCKS, tileAt, waterAt, WIDTH } from './core/world.js';
import { createAudio } from './audio.js';
import { translator } from './locale.js?v=1.1.2';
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
const drive = $('drive');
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
let hand = read('hand') === 'left' ? 'left' : 'right';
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
let lastHud = 0;
let renderCost = 0;
let gameTime = 0;
let slowFrames = 0;
let scanUntil = 0;
let noticeUntil = 0;
let noticeText;
let saveDirty = loaded.source === 'new' || loaded.recovered;
let saveElapsed = 0;
let saleValue = 0;
let balanceBeforeSale = 0;
let saleRewards = [];
// UI labels only: these cannot change the balance, rewards or the v4 save.
const fieldAwards = [];
const payoutKey = 'nedra.pendingSurveyLabel';
let returnAwards = readSurveyLabel();
let creditedBeforeSale = [];
let nextOffer = null;
let breakUnavailable = false;
let breakAvailableAt = 180;
let previousHud = '';
let saleCount = 0;
let swipe;
let surveyCache;

audio.enable(sound);
field.dataset.hand = hand;
$('max-depth').textContent = (HEIGHT-1)*METERS_PER_TILE;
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
  const hidden = !noticeText || now >= noticeUntil;
  if (notice.hidden !== hidden) notice.hidden = hidden;
  if (!hidden) {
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
  if (input.x) drive.dataset.direction = input.x < 0 ? 'left' : 'right';
  else if (input.y) drive.dataset.direction = input.y < 0 ? 'up' : 'down';
  else delete drive.dataset.direction;
}

function clearControls() {
  held.clear();
  for (const [id,node] of drivePointers) {
    if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
  }
  drivePointers.clear();
  drive.removeAttribute('data-active');
  if (swipe && canvas.hasPointerCapture(swipe.id)) canvas.releasePointerCapture(swipe.id);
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

// Reload between surfacing and selling: retain only the last survey label for
// this tab. Ignore mismatched/old labels, including after a backup restore.
function payoutStamp() {
  const { seed, sorties, rescues, soldTotal, earned, contracts } = game.state;
  return [seed,sorties,rescues,soldTotal,earned,contracts?.completed].join(':');
}

function readSurveyLabel() {
  if (!game.onSurface || loaded.source !== 'primary') return [];
  try {
    const label = JSON.parse(sessionStorage.getItem(payoutKey));
    if (label?.stamp === payoutStamp() && Number.isSafeInteger(label.reward) &&
        label.reward > 0 && label.reward <= game.state.earned) {
      return [{type:'contractCompleted',kind:'survey',reward:label.reward}];
    }
  } catch { /* A blocked session store does not affect the save or gameplay. */ }
  return [];
}

function rememberSurveyLabel(reward) {
  try {
    if (reward) sessionStorage.setItem(payoutKey,JSON.stringify({stamp:payoutStamp(),reward}));
    else sessionStorage.removeItem(payoutKey);
  } catch { /* Keep the in-memory receipt if session storage is disabled. */ }
}

function consumeEvents() {
  const events = game.drainEvents();
  for (const event of events) {
    if (event.type !== 'blocked') saveDirty = true;
    switch (event.type) {
      case 'mine':
        renderer?.burst(event,game.visual);
        toast('mineToast', { name: nameOf(ORES[event.ore]), units: event.units });
        haptic(15);
        audio.cue(event.type);
        break;
      case 'blocked': {
        // Holding Up one frame past the surface must not erase the payout.
        if (event.reason === 'edge' && game.onSurface &&
            noticeText?.key === 'contractCompleted' && performance.now() < noticeUntil) break;
        const messages = { drill: 'needDrill', cargo: 'full', energy: 'noEnergy', hull: 'noHull', edge: 'edge' };
        if (event.reason !== 'cargo' || !compactControls.matches) {
          toast(messages[event.reason] ?? 'edge', { level: event.required });
        }
        audio.cue('blocked');
        break;
      }
      case 'surface':
        returnAwards = fieldAwards.splice(0);
        rememberSurveyLabel(null);
        toast('surfaced'); audio.cue('surface'); flush(); break;
      case 'rescue':
        returnAwards = fieldAwards.splice(0);
        rememberSurveyLabel(null);
        toast(event.compensation ? 'rescuedWithSalvage' : 'rescued', {
          value: event.lost, credits: formatter.format(event.compensation),
        }); flush(); break;
      case 'achievement':
        if (!game.onSurface) fieldAwards.push(event);
        toast('unlocked', { name: nameOf(ACHIEVEMENTS[event.id]), value: event.reward }); audio.cue('achievement'); break;
      case 'water': audio.cue('water'); break;
      case 'dig': renderer?.burst(event,game.visual); audio.cue(event.type); break;
      case 'siteFound': toast('siteFound',{name:nameOf(event.site)}); audio.cue('achievement'); flush(); break;
      case 'siteDelivered':
        returnAwards.push({ type:event.type, site:event.site, reward:event.site.reward });
        if (noticeText?.key !== 'contractCompleted') toast('siteDelivered',{name:nameOf(event.site),value:formatter.format(event.site.reward)});
        audio.cue('achievement'); flush(); break;
      case 'contractAccepted': toast('contractAccepted'); flush(); break;
      case 'contractCancelled': toast('contractCancelled'); flush(); break;
      case 'contractCompleted':
        if (event.kind === 'survey' || event.kind === 'sector') {
          returnAwards.push(event);
          rememberSurveyLabel(event.reward);
        }
        toast('contractCompleted',{value:formatter.format(event.reward)}); audio.cue('achievement'); flush(); break;
      case 'upgrade': case 'sale': audio.cue(event.type); break;
    }
  }
  return events;
}

function sectorOffset(state, contract) {
  const dx = contract.column < HUB_X ? Math.min(0,contract.column-state.x) : Math.max(0,contract.column-state.x);
  const dy = Math.max(0,contract.target/METERS_PER_TILE-state.y);
  return {dx,dy};
}

function contractTask(contract) {
  const {state} = game;
  const {kind, target, progress, reward} = contract;
  const fields = {target:formatter.format(target),value:formatter.format(reward)};
  if (kind === 'survey' || kind === 'sector') {
    if (progress >= target) return ['surveyReady','surveyReturn',fields];
    if (kind === 'survey') {
      return ['surveyTask','surveyHelp',{...fields,progress:formatter.format(progress)}];
    }
    const {dx,dy} = sectorOffset(state,contract);
    const route = [dx && (dx<0?'← ':'→ ')+formatter.format(Math.abs(dx)*METERS_PER_TILE)+' '+t('meter'),
      dy && '↓ '+formatter.format(dy*METERS_PER_TILE)+' '+t('meter')].filter(Boolean).join(' · ');
    return ['sectorTask','surveyHelp',{...fields,route}];
  }
  const inCargo = kind === 'ore' ? (state.cargo[contract.ore] ?? 0) : game.cargoCount;
  if (progress + inCargo >= target) return ['deliveryReady','deliveryReturn',fields];
  return ['deliveryTask','deliveryHelp',{
    ...fields, name:kind === 'ore' ? nameOf(ORES[contract.ore]) : t('shipment'),
    total:progress+inCargo, progress, inCargo,
  }];
}

function currentTask() {
  const { state, stats } = game;
  if (game.returning) return ['ascending', 'ascendingHelp'];
  if (game.onSurface && game.cargoCount) return ['deliverTask','deliverHelp'];
  if (!game.onSurface && (game.cargoCount >= stats.capacity || state.energy <= game.returnCost + stats.energy * .14 || state.hull < 4)) return ['returnTask', 'returnHelp'];
  // An early return resets survey progress. Don't suggest selling for a drill
  // until the chosen objective is met, unless the rig needs to turn back.
  const contract = activeContract(state);
  if (contract) return contractTask(contract);
  const firstControls = compactControls.matches ? 'firstHelpTouch' : 'firstHelp';
  if (!state.soldTotal && !game.cargoCount) return ['firstTask',firstControls];
  if (stats.drill < 2) {
    const cost = game.upgradeQuote('drill').cost;
    const saleBonus = state.achievements.firstSale ? 0 : ACHIEVEMENTS.firstSale.reward;
    const shortfall = Math.max(0,cost-state.credits-game.sellValue-saleBonus);
    if (game.cargoCount && !shortfall) return ['sellTask',saleBonus ? 'firstSaleHelp' : 'sellHelp',{bonus:saleBonus}];
    if (game.onSurface && state.credits >= cost) return ['drillTask','drillHelp'];
    return shortfall ? ['collectTask','collectHelp',{ value: formatter.format(shortfall) }] : ['sellTask','sellHelp'];
  }
  if (state.depthRecord < 72) return ['upgradeTask','upgradeHelp'];
  const nextBiome = BIOMES.find(biome => biome.from * METERS_PER_TILE > state.depthRecord);
  const nextRock = nextBiome && ROCKS[nextBiome.rock];
  if (nextRock && nextBiome.from * METERS_PER_TILE - state.depthRecord <= 16 && nextRock.drill > stats.drill) {
    const drill = game.upgradeQuote('drill');
    const level = DRILL_CLASS_RANKS[nextRock.drill-1];
    return ['strataTask',drill.available ? 'strataWorkshop' : 'strataSurvey',{ rock:nameOf(nextRock), level }];
  }
  const bottom = (HEIGHT-1)*METERS_PER_TILE;
  if (state.depthRecord < bottom) return ['deepTask','deepHelp',{ value:nextBiome ? nextBiome.from * METERS_PER_TILE : bottom }];
  if (!state.achievements.horizonCatalog) return ['completeTask','completeHelp'];
  if (Object.values(state.upgrades).some(rank => rank < MAX_LEVEL)) return ['maxWorkshopTask','maxWorkshopHelp'];
  if (expeditionSites(state.seed).some(s=>state.expeditions?.[s.id]!=='complete')) return ['expeditionTask','expeditionHelp'];
  return ['allGoalsTask','journalHelp'];
}

function surveyMessage() {
  const {state,stats} = game;
  const range = stats.scanRadius;
  const contract = activeContract(state);
  const key = `${state.x},${state.y},${state.soldTotal},${range},${stats.drill},${language},${state.contracts?.serial ?? ''},${contract?.kind ?? ''},${contract?.progress ?? ''},${JSON.stringify(state.expeditions??{})}`;
  if (surveyCache?.key === key) return surveyCache.message;
  let best = null;
  let score = 0;
  let contractMatch = false;
  for (let y = Math.max(1,state.y-range); y < Math.min(HEIGHT,state.y+range+1); y++) {
    for (let x = Math.max(0,state.x-range); x < Math.min(WIDTH,state.x+range+1); x++) {
      const dx = x-state.x, dy = y-state.y;
      const distance = Math.hypot(dx,dy);
      if (distance > range) continue;
      const tile = tileAt(state,x,y);
      if (!tile.ore || ROCKS[tile.rock].drill > stats.drill) continue;
      const matches = contract?.kind === 'ore' && contract.ore === tile.ore && contract.progress < contract.target;
      const value = ORES[tile.ore].value*tile.richness/(1+distance*.09);
      if (contractMatch && !matches || matches === contractMatch && value <= score) continue;
      score = value;
      contractMatch = matches;
      best = {dx,dy,distance,ore:tile.ore,richness:tile.richness};
    }
  }
  let message = t('scanTip');
  if (best) {
    const bearing = ['→','↘','↓','↙','←','↖','↑','↗'];
    const index = (Math.round(Math.atan2(best.dy,best.dx)*4/Math.PI)+8)%8;
    message = t('surveyDeposit',{
      name:nameOf(ORES[best.ore]), arrow:bearing[index], distance:Math.ceil(best.distance*METERS_PER_TILE),
    });
    if (best.richness >= 3) message += ' · '+t('richDeposit',{units:best.richness});
    if (contractMatch) message += ' · '+t('contractRequestedOre');
  }
  if (contract?.kind === 'sector' && contract.progress < contract.target) {
    const {dx,dy} = sectorOffset(state,contract);
    const bearing = ['→','↘','↓','↙','←','↖','↑','↗'];
    const index = (Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8;
    message += ' · '+t('contractBearing',{arrow:bearing[index],distance:Math.ceil(Math.hypot(dx,dy)*METERS_PER_TILE)});
  }
  const site = nearestSite(state,stats.drill);
  if(site && state.soldTotal>0 && contract?.kind !== 'sector'){
    const dx=site.x-state.x,dy=site.y-state.y;
    const arrows=['→','↘','↓','↙','←','↖','↑','↗'];
    const index=(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8;
    message += ' · '+t('siteBearing',{arrow:arrows[index],distance:Math.ceil(Math.hypot(dx,dy)*METERS_PER_TILE)});
  }
  surveyCache = {key,message};
  return message;
}

function updateHud() {
  const { state, stats } = game;
  const contract = activeContract(state);
  const scanActive = gameTime < scanUntil;
  const inWater = waterAt(state,state.x,state.y);
  const displayed = [state.y,inWater,Math.ceil(state.energy),Math.ceil(state.hull),game.cargoCount,state.credits,
    state.depthRecord,state.soldTotal,state.upgrades.drill,game.returning,game.onSurface,
    scanActive,scanActive || contract?.kind === 'sector' ? state.x : null,
    contract?.kind,contract?.progress,state.contracts?.serial,compactControls.matches,quality,language];
  const signature = displayed.join('|');
  if (signature === previousHud) return;
  previousHud = signature;
  const zone = biomeAt(state.y);
  $('region').textContent = nameOf(zone);
  $('water-status').hidden=!inWater;
  $('water-status').textContent='· '+t('waterZone');
  $('region').parentElement.toggleAttribute('data-water',inWater);
  $('depth').textContent = `${formatter.format(state.y * METERS_PER_TILE)} ${t('meter')}`;
  $('credits').textContent = formatter.format(state.credits);
  for (const [label, raw, max] of [
    ['energy',state.energy,stats.energy],['hull',state.hull,stats.hull],['cargo',game.cargoCount,stats.capacity],
  ]) {
    const current = Math.ceil(Math.max(0,raw));
    const metric = $(label);
    const ratio = `${current}/${max}`;
    metric.textContent = compactControls.matches && ratio.length > 7 ? current : ratio;
    metric.setAttribute('aria-valuenow', current);
    metric.setAttribute('aria-valuemax', max);
    metric.toggleAttribute('data-low', label === 'cargo' ? current >= max : current < max * .22);
    $(label + '-bar').style.transform = `scaleX(${Math.min(1,raw / max)})`;
  }
  $('scale-position').style.top = `${1+state.y / (HEIGHT-1)*96}%`;
  $('scan').setAttribute('aria-pressed', String(scanActive));
  $('scan-legend').hidden = !scanActive;
  const [title, help, detail] = currentTask();
  $('brief-scan').hidden = !scanActive || ['returnTask','deliverTask','ascending','sellTask','surveyReady','deliveryReady'].includes(title);
  if (scanActive) {
    const hint = surveyMessage();
    $('scan-legend').textContent = hint;
    $('brief-scan').textContent = hint;
  }
  $('brief').hidden = ['deepTask','allGoalsTask'].includes(title) && !scanActive;
  $('brief-label').textContent = t('task');
  $('brief-title').textContent = t(['deepTask','allGoalsTask'].includes(title) && scanActive ? 'scan' : title,detail);
  $('brief-detail').textContent = t(help,detail);
  const base = $('base');
  const action = game.returning ? 'stop' : game.onSurface ? (game.cargoCount ? 'sell' : 'workshop') : 'climb';
  const label = { stop:'stopClimb',sell:'deliver',workshop:'workshop',climb:'climb' };
  base.dataset.action = action;
  base.disabled = !game.onSurface && state.y === 0;
  if (action === 'stop') base.removeAttribute('aria-haspopup');
  else base.setAttribute('aria-haspopup','dialog');
  $('base-label').textContent = t(label[action]);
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
  // Telemetry is human-readable at 15 Hz; movement and drawing remain independent.
  if (now-lastHud >= 64) { lastHud=now; updateHud(); updateNotice(now); }
  const visual = game.visual;
  audio.engine(visual.drilling, visual.progress > 0);
  const drawInterval = quality === 'low' ? 1000/31 : visual.progress > 0 ? 0 : 1000/31;
  if (now - lastDraw >= drawInterval) {
    lastDraw = now;
    const started = performance.now();
    renderer.draw(game,gameTime,scanUntil);
    const cost = performance.now()-started;
    renderCost = renderCost ? renderCost*.9+cost*.1 : cost;
  }
  if (qualityPref === 'auto' && quality === 'high' && rawDelta > 0) {
    slowFrames = rawDelta > .031 || renderCost > 20 ? slowFrames + 1 : Math.max(0, slowFrames - .5);
    if (slowFrames > 20) { quality = 'low'; renderCost=0; renderer.resize(quality); }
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
  updateHud(); // Commit the latest telemetry before opening a paused dialog.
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
  text.append(el('strong',label));
  if (help) text.append(el('small',help));
  row.append(text);
  if (action) row.append(action);
  content.append(row);
}

function upgradeEffect(id,next) {
  const current = game.stats;
  if (id === 'drill' && next.drill > current.drill) {
    const rock = Object.values(ROCKS).find(rock => rock.drill === next.drill);
    if (rock) return t('rockAccess',{ rock:nameOf(rock) });
  }
  const growth = (key,unit,factor = 1) => t('statGrowth',{
    unit:t(unit), now:formatter.format(current[key]*factor), next:formatter.format(next[key]*factor),
  });
  const speed = (key,unit) => t('speedGrowth',{
    unit:t(unit), value:formatter.format((next[key]/current[key]-1)*100),
  });
  if (id === 'drill' && next.drillSpeed > current.drillSpeed) return speed('drillSpeed','drillSpeed');
  if (id === 'battery') return growth('energy','energy');
  if (id === 'cargo') return growth('capacity','cargo');
  if (id === 'scanner' && next.scanRadius > current.scanRadius) return growth('scanRadius','radius',METERS_PER_TILE);
  if (id === 'scanner' && next.scanDuration > current.scanDuration) return growth('scanDuration','scanDuration');
  if (id === 'motor' && next.hull > current.hull) return growth('hull','hull');
  if (id === 'motor' && next.speedFactor > current.speedFactor) return speed('speedFactor','driveSpeed');
  return t(id+'Info');
}

function openBase() {
  if (game.returning) {
    game.cancelReturn();
    updateHud();
    return;
  }
  if (game.state.y === 0 && !game.onSurface) return;
  setModal(game.onSurface ? 'base' : 'aid',$('base'));
}

function sell(multiplier) {
  balanceBeforeSale = game.state.credits;
  saleValue = game.sell(multiplier);
  if (!saleValue) return;
  saleCount += 1;
  breakUnavailable = false;
  // Use credits actually awarded by the game. A survey paid on return is
  // already in the balance and must not be added to the sale a second time.
  saleRewards = consumeEvents().filter(event => event.type === 'achievement' || event.type === 'contractCompleted');
  creditedBeforeSale = returnAwards.splice(0);
  rememberSurveyLabel(null);
  // Generate at most one suggestion per receipt, never in the HUD/animation loop.
  const {state} = game;
  nextOffer = state.upgrades.drill >= 2 && state.depthRecord >= 72 && !activeContract(state)
    ? offersFor(game).find(offer => offer.kind === 'sector') : null;
  flush();
  updateHud();
  setModal('sale');
  // The result screen has no rewarded action and gameplay is already paused.
  if (multiplier === 1 && saleCount >= 3 && gameTime >= breakAvailableAt && platform?.canInterstitial()) {
    saleCount = 0;
    breakAvailableAt = gameTime + 180;
    void showBreak();
  }
}

async function showBreak() {
  let shown = false;
  try { shown = await platform.interstitial(); }
  catch { /* An unsupported ad provider must not interrupt a settled sale. */ }
  if (!shown && modal === 'sale') {
    breakUnavailable = true;
    renderDialog();
  }
}

function awardName(event) {
  if (event.type === 'achievement') return nameOf(ACHIEVEMENTS[event.id]);
  if (event.type === 'siteDelivered') return nameOf(event.site);
  return t(event.kind === 'survey' || event.kind === 'sector' ? 'surveyBonus' : 'orderBonus');
}

function showPaidAwards(awards) {
  if (!awards.length) return;
  const items = awards.map(event => t('paidItem',{name:awardName(event),value:formatter.format(event.reward)}));
  content.append(el('p',t('alreadyPaid',{items:items.join(' · ')}),'paid-awards'));
}

function saleLines(value, rewards, balance, preview = false) {
  const lines = el('dl',null,'sale-lines');
  const entry = (label,value,plus = true) => {
    lines.append(el('dt',label),el('dd',t('creditAmount',{value:(plus ? '+' : '')+formatter.format(value)})));
  };
  if (!preview) entry(t('beforeSale'),balanceBeforeSale,false);
  entry(t('oreSale'),value);
  for (const event of rewards) entry(awardName(event),event.reward);
  entry(t(preview ? 'afterSale' : 'balance'),balance,false);
  content.append(lines);
}

function saleReceipt() {
  showPaidAwards(creditedBeforeSale);
  saleLines(saleValue,saleRewards,game.state.credits);
  const drill = game.upgradeQuote('drill');
  if (drill.level === 1) {
    content.append(el('p',t(drill.available ? 'drillReady' : 'drillShort',{
      value:formatter.format(drill.available ? drill.cost : drill.cost-game.state.credits),
    })));
  }
  if (breakUnavailable) {
    const notice = el('p',t('breakUnavailable'),'dialog-feedback');
    notice.setAttribute('role','status');
    content.append(notice);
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

function contractDetails(contract) {
  if (!contract) return '';
  const args = { target:formatter.format(contract.target), progress:formatter.format(contract.progress),
    ore:contract.ore ? nameOf(ORES[contract.ore]) : '',
    side:contract.column < HUB_X ? t('contractWest') : t('contractEast'),
    distance:formatter.format(Math.abs((contract.column ?? HUB_X)-HUB_X)*METERS_PER_TILE) };
  return t(contract.kind === 'survey' ? 'contractSurveyGoal' :
    contract.kind === 'sector' ? 'contractSectorGoal' :
    contract.kind === 'ore' ? 'contractOreGoal' : 'contractHaulGoal',args);
}

function contractSummary(offer) {
  const active = activeContract(game.state);
  if (!active && offer) {
    addRow(t('optionalContract',{value:formatter.format(offer.reward)}),contractDetails(offer),
      button(t('contractTake'),() => {
        if (acceptContract(game,offer.kind)) { consumeEvents(); setModal(null); }
      },'secondary',false,'suggested-contract'));
    return;
  }
  const title = active ? contractDetails(active) : t('contractNone');
  const progress = active ? t('contractProgress',{progress:formatter.format(active.progress),target:formatter.format(active.target)}) : '';
  addRow(t('contracts'),[title,progress].filter(Boolean).join(' · '),
    button(t('contractOpen'),() => setModal('contracts'),'secondary',false,'contracts'));
}

function expeditionSummary(){
  const {state,stats}=game;
  const sites=expeditionSites(state.seed);
  const completed=sites.filter(s=>state.expeditions?.[s.id]==='complete').length;
  content.append(el('h3',t('expeditionTitle',{done:completed,total:sites.length})));
  content.append(el('p',t('expeditionHelp')));
  content.append(el('p',t('researchBonus',{bonus:researchBonus(state)}),'workshop-balance'));
  for(const site of sites){
    const status=state.expeditions?.[site.id];
    if(!status && site.rank>stats.drill)continue;
    const details=t('siteLocation',{depth:site.y*METERS_PER_TILE,distance:Math.abs(site.x-HUB_X)*METERS_PER_TILE,side:site.x<HUB_X?t('contractWest'):t('contractEast'),value:formatter.format(site.reward)});
    addRow(nameOf(site),status==='complete'?t('siteComplete'):status==='sample'?t('siteReturn'):details,el('span',status==='complete'?'✓':status==='sample'?'◈':'◇','achievement-done'));
  }
}

function renderDialog(moveFocus = false) {
  if (!modal) return;
  const focusKey = document.activeElement?.dataset.focus;
  const scroll = moveFocus ? 0 : content.scrollTop;
  const titles = {
    base: ['depot','depotTitle'], aid: ['aid','aidTitle'], rescue: ['aid','rescueTitle'],
    sale: ['report','saleTitle'], log: ['journalSection','mineralCollection'], pause: ['settings','settingsTitle'],
    contracts:['depot','contracts'],
  };
  $('dialog-section').textContent = t(titles[modal][0]);
  $('dialog-title').textContent = t(titles[modal][1]);
  $('close').disabled = adActive || busy;
  content.replaceChildren();
  if (adActive) {
    content.append(el('p',t('video')));
    return;
  }
  if (noticeText && !(['base','sale'].includes(modal) && noticeText.key === 'contractCompleted') &&
      ['rewarded','rewardUnavailable','saveError','contractAccepted','contractCancelled','contractCompleted'].includes(noticeText.key) &&
      performance.now() < noticeUntil) {
    const feedback = el('p',t(noticeText.key,noticeText.fields),'dialog-feedback');
    feedback.setAttribute('role','status');
    content.append(feedback);
  }
  if (modal === 'base') {
    content.append(el('p',t('workshopBalance',{value:formatter.format(game.state.credits)}),'workshop-balance'));
    showPaidAwards(returnAwards);
    let projectedBalance;
    const preview = game.cargoCount && !game.state.achievements.firstSale;
    if (!preview) content.append(el('p',t('depotHelp')));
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
      if (preview) {
        // Reuse the real sale on an isolated JSON snapshot. Includes one-time
        // achievements and eligible delivery bonuses, not just ore revenue.
        const quote = createGame(JSON.parse(JSON.stringify(game.state)));
        const value = quote.sell();
        projectedBalance = quote.state.credits;
        saleLines(value,quote.drainEvents().filter(event => event.type !== 'sale'),projectedBalance,true);
      }
      const sale = button(preview ? t('sellOre') : t('sell',{ value: formatter.format(game.sellValue) }),() => sell(1),'primary',false,'sell');
      actionRow(sale,...(platform?.canReward() ? [button(t('double'),() => void reward('sell'),'secondary',false,'double')] : []));
    } else content.append(el('p',t('empty')));
    contractSummary();
    content.append(el('h3',t('workshop')));
    const recovery = game.drillRecoveryQuote();
    for (const [id, definition] of Object.entries(UPGRADES)) {
      const quote = game.upgradeQuote(id);
      const help = quote.nextStats ? upgradeEffect(id,quote.nextStats) : t(id+'Info');
      const label = `${nameOf(definition)} · ${t('level',quote)}/${quote.max}`;
      if (id === 'drill' && recovery) {
        addRow(label,t('drillRecovery',{ value:formatter.format(recovery) }),button(t('fundedUpgrade'),() => {
          game.recoverDrill(); consumeEvents(); updateHud(); flush(); renderDialog();
        },'secondary',false,id));
        continue;
      }
      let unlock = '';
      if (quote.requiredDepth > game.state.depthRecord) {
        unlock = t('unlockDepth',{ depth:formatter.format(quote.requiredDepth) });
      } else if (quote.cost > game.state.credits) {
        if (preview && quote.cost <= projectedBalance) unlock = t('availableAfterSale');
        else unlock = t(preview ? 'shortAfterSale' : 'needCredits',{
          value:formatter.format(quote.cost-(projectedBalance ?? game.state.credits)),
        });
      }
      addRow(label,[help,unlock].filter(Boolean).join(' · '),
        button(quote.cost === null ? t('maximum') : `${t('improve')} · ${formatter.format(quote.cost)}`,() => {
          game.buy(id); consumeEvents(); updateHud(); flush(); renderDialog();
        },id === 'drill' && quote.level === 1 && quote.available ? 'primary' : 'secondary',!quote.available,id));
    }
    expeditionSummary();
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
    saleReceipt();
    const drill = game.upgradeQuote('drill');
    const firstUpgrade = drill.level === 1 && drill.available;
    if (!firstUpgrade) contractSummary(nextOffer);
    const workshop = button(t(firstUpgrade ? 'drillWorkshop' : 'workshop'),() => {
      setModal('base');
      if (firstUpgrade) content.querySelector('[data-focus="drill"]').focus();
    },'primary',false,'workshop');
    const actions = [workshop,button(t('leave'),() => setModal(null),'secondary',false,'leave')];
    if (nextOffer) actions.push(button(t('contracts'),() => setModal('contracts'),'secondary',false,'contracts'));
    actionRow(...actions);
    if (firstUpgrade) contractSummary();
  }
  if (modal === 'contracts') {
    const active = activeContract(game.state);
    content.append(el('p',t('contractIntro')));
    content.append(el('p',t('contractCount',{value:formatter.format(game.state.contracts?.completed ?? 0)}),'workshop-balance'));
    if (active) {
      const progress = t('contractProgress',{progress:formatter.format(active.progress),target:formatter.format(active.target)});
      addRow(contractDetails(active),`${progress} · ${t('contractReward',{value:formatter.format(active.reward)})}`,
        button(t('contractAbandon'),() => {
          if (cancelContract(game)) { consumeEvents(); updateHud(); renderDialog(); }
        },'secondary',!game.onSurface,'contract-abandon'));
      if (!['survey','sector'].includes(active.kind)) {
        const waiting = active.kind === 'ore' ? (game.state.cargo[active.ore] ?? 0) : game.cargoCount;
        if (waiting) content.append(el('p',t('contractInCargo',{value:formatter.format(waiting)})));
      }
      content.append(el('p',t(active.kind === 'survey' ? 'contractSurveyRule' : active.kind === 'sector' ? 'contractSectorRule' : 'contractDeliveryRule')));
    } else if (!game.onSurface || game.cargoCount) {
      content.append(el('p',t('contractAtBase')));
    } else {
      for (const offer of offersFor(game)) {
        addRow(contractDetails(offer),t('contractReward',{value:formatter.format(offer.reward)}),
          button(t('contractTake'),() => {
            if (acceptContract(game,offer.kind)) { consumeEvents(); updateHud(); renderDialog(); }
          },'secondary',false,'contract-'+offer.kind));
      }
    }
    actionRow(button(t('leave'),() => setModal(null),'primary',false,'contract-leave'));
  }
  if (modal === 'log') {
    contractSummary();
    expeditionSummary();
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
    actionRow(button(t('resume'),() => setModal(null),'primary'));
    content.append(el('p',t('keyHelp')));
    if (compactControls.matches) {
      addRow(t('hand'),'',button(t(hand === 'left' ? 'leftHand' : 'rightHand'),() => {
        hand = hand === 'left' ? 'right' : 'left';
        field.dataset.hand = hand;
        remember('hand',hand);
        renderDialog();
      },'secondary',false,'hand'));
    }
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
    actionRow(button(t('titleMenu'),exit));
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
  scanUntil = gameTime < scanUntil ? gameTime : gameTime + (game.stats.scanDuration ?? 5.2);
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
const journalButton = $('log');
let journalTouch = null;
let journalOpenedTouch = null;
// A touch pointerup opens the journal before the browser's compatibility click.
// Consume only the follow-up click from that exact gesture, which may retarget the close button.
document.addEventListener('click',event => {
  if (!journalOpenedTouch) return;
  const recent = performance.now()-journalOpenedTouch.time < 500;
  const samePointer = event.pointerId === journalOpenedTouch.id || (event.pointerId == null && event.sourceCapabilities?.firesTouchEvents);
  journalOpenedTouch = null;
  if (recent && samePointer) { event.preventDefault(); event.stopImmediatePropagation(); }
},true);
journalButton.addEventListener('pointerdown',event => {
  if (event.pointerType !== 'touch' || !gameplayActive()) return;
  journalTouch = {id:event.pointerId,x:event.clientX,y:event.clientY};
  journalButton.setPointerCapture(event.pointerId);
});
journalButton.addEventListener('pointercancel',() => { journalTouch = null; });
journalButton.addEventListener('pointerup',event => {
  if (event.pointerType !== 'touch') return;
  const start = journalTouch;
  journalTouch = null;
  if (start?.id !== event.pointerId || Math.hypot(event.clientX-start.x,event.clientY-start.y)>14) return;
  const rect = journalButton.getBoundingClientRect();
  if (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom) return;
  if (gameplayActive()) {
    journalOpenedTouch = {id:event.pointerId,time:performance.now()};
    setModal('log',journalButton);
  }
});
journalButton.addEventListener('click',event => {
  if (event.pointerType === 'touch') return;
  if (gameplayActive()) setModal('log',journalButton);
});
$('pause').addEventListener('click',() => setModal('pause',$('pause')));
$('close').addEventListener('click',() => { if (!busy) setModal(null); });
window.addEventListener('resize',() => {
  clearControls();
  if (isInField) { updateHud(); resize(); }
  if (modal === 'pause') renderDialog();
});
window.addEventListener('blur',clearControls);
window.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',() => {
  // Coming back to a live drill (including auto-climb) needs an explicit
  // resume. Existing station dialogs, ad playback and SDK pauses own their
  // own lifecycle; visibility alone must not dismiss them.
  if (document.hidden && isInField && !modal && !adActive) setModal('pause',$('pause'));
  else syncActivity();
});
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

const drivePointers = new Map();
for (const node of drive.querySelectorAll('[data-drive]')) {
  const [x,y] = node.dataset.drive.split(',').map(Number);
  const direction = {x,y};
  node.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !gameplayActive()) return;
    event.preventDefault();
    node.setPointerCapture(event.pointerId);
    drivePointers.set(event.pointerId,node);
    drive.setAttribute('data-active','');
    useInput(event.pointerId,direction);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    node.addEventListener(type,event => {
      drivePointers.delete(event.pointerId);
      release(event.pointerId);
      if (!drivePointers.size) drive.removeAttribute('data-active');
    });
  }
  node.addEventListener('keydown',event => {
    if (!['Space','Enter'].includes(event.code) || event.repeat) return;
    event.preventDefault();
    useInput('drive-'+event.code,direction);
  });
  node.addEventListener('keyup',event => release('drive-'+event.code));
  node.addEventListener('blur',() => { release('drive-Space'); release('drive-Enter'); });
}

canvas.addEventListener('pointerdown',event => {
  if (event.button !== 0 || event.pointerType === 'touch' || swipe || !gameplayActive()) return;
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
