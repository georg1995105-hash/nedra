import {validExpeditions} from './expeditions.js';
import { validContracts } from './contracts.js';
import { ACHIEVEMENTS, LEGACY_RANKS, MAX_LEVEL, METERS_PER_TILE, UPGRADES, createGame, createState } from './game.js';
import { HEIGHT, OLD_HEIGHT, OLD_WIDTH, X_OFFSET, LEGACY_BOTTOM, ORES, WIDTH, isValidTile, tileAt } from './world.js';

export const SAVE_KEY = 'nedra.save';
export const BACKUP_KEY = 'nedra.save.backup';
export const SAVE_VERSION = 4;

const FORMAT = 'nedra';
const MAX_SAVE_LENGTH = 2_000_000;
const READ_POSITION = new WeakMap();

function checksum(serialized) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < serialized.length; index++) {
    hash = Math.imul(hash ^ serialized.charCodeAt(index), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function allowedMap(value, keys, validate) {
  return isRecord(value) && Object.entries(value).every(([key, item]) => Object.hasOwn(keys, key) && validate(item));
}

function validate(state, bottom = HEIGHT - 1) {
  if (!isRecord(state) || !integer(state.seed, 0, 0xffffffff) || !isValidTile(state.x, state.y) || state.y > bottom) return false;
  if (!allowedMap(state.upgrades, UPGRADES, value => integer(value, 1, MAX_LEVEL))) return false;
  if (Object.keys(state.upgrades).length !== Object.keys(UPGRADES).length) return false;
  if (!allowedMap(state.cargo, ORES, value => integer(value, 1))) return false;
  if (!allowedMap(state.discovered, ORES, value => integer(value, 1))) return false;
  if (!allowedMap(state.achievements, ACHIEVEMENTS, value => value === true)) return false;
  if (!isRecord(state.removed) || !Object.entries(state.removed).every(([key, value]) => {
    const index = Number(key);
    return String(index) === key && integer(index, WIDTH, WIDTH * (bottom + 1) - 1) && value === true;
  })) return false;

  if (!integer(state.depthRecord, state.y * METERS_PER_TILE, bottom * METERS_PER_TILE)) return false;
  if (state.depthRecord % METERS_PER_TILE !== 0) return false;
  if (!['credits', 'soldTotal', 'sorties', 'rescues', 'earned'].every(key => integer(state[key], 0))) return false;
  if (!validExpeditions(state.expeditions) || !validContracts(state.contracts)) return false;
  if (typeof state.fieldChargeUsed !== 'boolean' || typeof state.supplyUsed !== 'boolean') return false;

  const game = createGame(state);
  return Number.isFinite(state.energy) && state.energy >= 0 && state.energy <= game.stats.energy
    && Number.isFinite(state.hull) && state.hull >= 0 && state.hull <= game.stats.hull
    && game.cargoCount <= game.stats.capacity
    && tileAt(state, state.x, state.y).rock === 'air';
}

function migration(payload, version) {
  if (version >= 4) return payload;
  if (!isRecord(payload) || !isRecord(payload.upgrades) || !isRecord(payload.removed) || !integer(payload.x,0,OLD_WIDTH-1)) return null;
  const removed = {};
  for (const [key,value] of Object.entries(payload.removed)) {
    const index = Number(key);
    if (!integer(index, OLD_WIDTH, OLD_WIDTH*OLD_HEIGHT-1) || String(index)!==key || value!==true) return null;
    removed[Math.floor(index/OLD_WIDTH)*WIDTH + index%OLD_WIDTH + X_OFFSET] = true;
  }
  const contracts = payload.contracts;
  const shifted = contracts?.active?.kind === 'sector' ? {...contracts,active:{...contracts.active,column:contracts.active.column+X_OFFSET}} : contracts;
  payload = {...payload,x:payload.x+X_OFFSET,removed,...(contracts ? {contracts:shifted} : {})};
  if (version === 3) return payload;
  const upgrades = Object.fromEntries(Object.entries(payload.upgrades).map(([id, level]) => [
    id, integer(level, 1, LEGACY_RANKS.length) ? LEGACY_RANKS[level - 1] : undefined,
  ]));
  const flags = version === 1 ? { fieldChargeUsed: false, supplyUsed: false } : {};
  return { ...payload, ...flags, upgrades };
}

function inspect(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_LENGTH) return {};
  try {
    const envelope = JSON.parse(text);
    if (!isRecord(envelope) || envelope.format !== FORMAT || !integer(envelope.version, 1)) return {};
    const { version, payload } = envelope;
    if (envelope.checksum !== checksum(JSON.stringify({ version, payload }))) return {};
    if (version > SAVE_VERSION) return { incompatible: true };
    const state = migration(payload, version);
    return validate(state, version < 3 ? LEGACY_BOTTOM : version === 3 ? OLD_HEIGHT - 1 : HEIGHT - 1) ? { state } : {};
  } catch {
    return {};
  }
}

export function encodeSave(state) {
  const snapshot = { version: SAVE_VERSION, payload: state };
  return JSON.stringify({ format: FORMAT, ...snapshot, checksum: checksum(JSON.stringify(snapshot)) });
}

export function decodeSave(text) {
  return inspect(text).state ?? null;
}

function localStorageIfAvailable(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadGame(storage) {
  const device = localStorageIfAvailable(storage);
  let primary = null;
  let backup = null;
  try {
    primary = device?.getItem(SAVE_KEY) ?? null;
    backup = device?.getItem(BACKUP_KEY) ?? null;
  } catch {
    // A blocked backing store still permits a fresh session in memory.
  }
  const mainResult = inspect(primary);
  const backupResult = inspect(backup);
  const state = mainResult.state ?? backupResult.state ?? createState();
  const source = mainResult.state ? 'primary' : backupResult.state ? 'backup' : 'new';
  READ_POSITION.set(state, primary);
  return { state, source, recovered: source === 'backup', incompatible: Boolean(mainResult.incompatible || backupResult.incompatible) };
}

export function saveGame(state, storage) {
  const device = localStorageIfAvailable(storage);
  if (!device || !validate(state)) return false;
  try {
    const current = device.getItem(SAVE_KEY);
    if (READ_POSITION.has(state) && READ_POSITION.get(state) !== current) return false;
    const previous = inspect(current);
    if (previous.incompatible || (previous.state && !READ_POSITION.has(state))) return false;
    const backup = device.getItem(BACKUP_KEY);
    if (inspect(backup).incompatible) return false;
    const next = encodeSave(state);
    if (current === next) return true;
    if (previous.state) device.setItem(BACKUP_KEY, current);
    device.setItem(SAVE_KEY, next);
    READ_POSITION.set(state, next);
    return true;
  } catch {
    return false;
  }
}
