// Super Dieter – Spielstand: Fortschritt, Einstellungen, angefangener Lauf. Kein DOM.
//
// state = { version, lastSavedAt,
//   settings: { difficulty, sound, music, buttonScale, swapSides, steering, graphics },
//   radishes,                       // Guthaben für Mützen
//   hats: [id], hat,                // gekauft / aufgesetzt
//   levels: { levelId: { time, radishes, gnomes: [bool, bool, bool], clean } },
//                                   // nur geschaffte Level; Bestzeit in Sekunden;
//                                   // clean: einmal ohne Treffer und Sturz geschafft
//   hints: [id],                    // Bewegungen aus HINTS, die keinen Hinweis mehr brauchen
//   run }                           // Stand am letzten Halt, damit ein geschlossener
//                                   // Tab nicht das halbe Level kostet, oder null
// run = { levelId, rev, difficulty, checkpoint, time, hearts, power, radishes,
//   gnomes: [bool, bool, bool], taken: [Feldnummer], hits, valve }
//   rev         Fassung der Karte (levels.js); passt sie nicht mehr, verwerfen
//   checkpoint  Feldnummer (y × Breite + x) der Regentonne, null = Levelanfang
//   taken       schon eingesammelte oder zerbrochene Felder; Gegner kommen wieder
//   hits        Treffer und Stürze seit dem Levelanfang
//   valve       Wasserhahn: true = B ist fest, false = A ist fest

import { DIFFICULTIES, POWERS, HATS, BUTTON_SCALES, STEERINGS, GRAPHICS, HINTS, LEVEL_LIMITS } from './config.js';

export const SAVE_VERSION = 2;
export const STORAGE_KEY = 'super-dieter-save';
export const BACKUP_KEY = 'super-dieter-backup';

/** MIGRATIONS[n] hebt Version n auf n+1. Version 1 ist die erste. */
const MIGRATIONS = {
  // Ausbau: neue Felder ergänzt sanitizeState. In einem offenen Lauf hat niemand Treffer gezählt.
  1: (raw) => (isObject(raw.run) ? { ...raw, run: { ...raw.run, hits: 1 } } : raw),
};

const MAX_COUNT = 1e9;
const MAX_CELL = LEVEL_LIMITS.maxWidth * LEVEL_LIMITS.maxHeight - 1;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const num = (v, fallback, min = 0, max = MAX_COUNT) =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const int = (v, fallback, min, max) => Math.floor(num(v, fallback, min, max));
const noGnomes = () => new Array(LEVEL_LIMITS.gnomes).fill(false);
const gnomeList = (raw) => noGnomes().map((_, i) => Array.isArray(raw) && raw[i] === true);
const isCell = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_CELL;

export function createDefaultState(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    lastSavedAt: now,
    settings: {
      difficulty: 'normal', sound: true, music: true, buttonScale: 1, swapSides: false,
      steering: 'keys', graphics: 'modern',
    },
    radishes: 0,
    hats: ['bobble'],
    hat: 'bobble',
    levels: {},
    hints: [],
    run: null,
  };
}

// ---------------------------------------------------------------------------
// Einstellungen und Mützen

const SETTING_CHECKS = {
  difficulty: (v) => has(DIFFICULTIES, v),
  sound: (v) => typeof v === 'boolean',
  music: (v) => typeof v === 'boolean',
  buttonScale: (v) => BUTTON_SCALES.includes(v),
  swapSides: (v) => typeof v === 'boolean',
  steering: (v) => has(STEERINGS, v),
  graphics: (v) => has(GRAPHICS, v),
};

/** Die Schwierigkeit gilt ab dem nächsten Lauf; ein offener behält seine. */
export function changeSetting(state, id, value) {
  if (!has(SETTING_CHECKS, id) || !SETTING_CHECKS[id](value)) return false;
  state.settings[id] = value;
  return true;
}

export function buyHat(state, id) {
  if (!has(HATS, id) || state.hats.includes(id) || state.radishes < HATS[id].cost) return false;
  state.radishes -= HATS[id].cost;
  state.hats.push(id);
  state.hat = id;
  return true;
}

export function wearHat(state, id) {
  if (!state.hats.includes(id)) return false;
  state.hat = id;
  return true;
}

// ---------------------------------------------------------------------------
// Läufe

/** level: { id, rev } aus levels.js. Ersetzt einen angefangenen Lauf. */
export function startRun(state, level) {
  const { difficulty } = state.settings;
  state.run = {
    levelId: level.id, rev: level.rev, difficulty,
    checkpoint: null, time: 0, hearts: DIFFICULTIES[difficulty].hearts, power: null,
    radishes: 0, gnomes: noGnomes(), taken: [], hits: 0, valve: false,
  };
  return state.run;
}

/** Der offene Lauf, falls er zu genau dieser Karte gehört, sonst null. */
export const runFor = (state, level) =>
  (state.run && state.run.levelId === level?.id && state.run.rev === level.rev ? state.run : null);

/**
 * Merkt den Stand an einer Regentonne. progress: { checkpoint, time, hearts,
 * power, radishes, gnomes, taken, hits, valve } aus der Engine; wird kopiert.
 * Fehlt hits, hat niemand gezählt: Dann gilt der Lauf nicht als „ohne Kratzer“.
 */
export function saveCheckpoint(state, progress) {
  if (!state.run) return false;
  const hits = progress.hits ?? Math.max(1, state.run.hits);
  const run = sanitizeRun({ ...state.run, ...progress, hits });
  if (!run) return false;
  state.run = run;
  return true;
}

/**
 * Alle Herzen verloren. Weiter mit vollen Herzen am letzten Halt; die Uhr läuft
 * durch, Eingesammeltes seit dem Halt ist weg. Bei restart 'start' beginnt das
 * Level samt Uhr von vorn. time: Laufzeit laut Engine. Rückgabe: der Lauf oder null.
 */
export function retryRun(state, time) {
  const { run } = state;
  if (!run) return null;
  const { hearts, restart } = DIFFICULTIES[run.difficulty];
  if (restart === 'start') {
    state.run = {
      ...run, checkpoint: null, time: 0, hearts, power: null,
      radishes: 0, gnomes: noGnomes(), taken: [], hits: 0, valve: false,
    };
  } else {
    state.run = { ...run, hearts, time: Math.max(run.time, num(time, 0)), hits: Math.max(1, run.hits) };
  }
  return state.run;
}

export function abandonRun(state) {
  state.run = null;
}

/**
 * Bucht ein geschafftes Level und schließt den Lauf. result: { time, radishes,
 * gnomes, hits }. Rückgabe { first, newBest, newGnomes } für die Siegesanzeige, oder
 * null ohne offenen Lauf (schützt vor doppeltem Buchen).
 */
export function finishRun(state, { time, radishes, gnomes, hits }) {
  if (!state.run) return null;
  const { levelId } = state.run;
  const old = has(state.levels, levelId) ? state.levels[levelId] : null;
  const result = sanitizeLevel({ time, radishes, gnomes, clean: hits === 0 });
  state.levels[levelId] = {
    time: Math.min(old?.time ?? Infinity, result.time),
    radishes: Math.max(old?.radishes ?? 0, result.radishes),
    gnomes: result.gnomes.map((found, i) => found || Boolean(old?.gnomes[i])),
    clean: result.clean || old?.clean === true,
  };
  state.radishes = Math.min(MAX_COUNT, state.radishes + result.radishes);
  state.run = null;
  return {
    first: old === null,
    newBest: old !== null && result.time < old.time,
    newGnomes: result.gnomes.filter((found, i) => found && !old?.gnomes[i]).length,
  };
}

export const isDone = (state, levelId) => has(state.levels, levelId);

/** Medaillen eines Levels: { gnomes, time, clean }. level.par: Zielzeit in Sekunden, darf fehlen. */
export function medalsOf(state, level) {
  const best = has(state.levels, level?.id) ? state.levels[level.id] : null;
  return {
    gnomes: best !== null && best.gnomes.every(Boolean),
    time: best !== null && best.time <= (level.par ?? 0),
    clean: best !== null && best.clean,
  };
}

/** Alle gefundenen Gartenzwerge. */
export const gnomeCount = (state) =>
  Object.values(state.levels).reduce((sum, l) => sum + l.gnomes.filter(Boolean).length, 0);

// ---------------------------------------------------------------------------
// Prüfen beim Laden

function sanitizeLevel(raw) {
  return {
    time: num(raw.time, MAX_COUNT),
    radishes: int(raw.radishes, 0),
    gnomes: gnomeList(raw.gnomes),
    clean: raw.clean === true,
  };
}

function sanitizeRun(raw) {
  if (!isObject(raw) || typeof raw.levelId !== 'string' || !Number.isInteger(raw.rev)) return null;
  const difficulty = has(DIFFICULTIES, raw.difficulty) ? raw.difficulty : 'normal';
  const { hearts } = DIFFICULTIES[difficulty];
  return {
    levelId: raw.levelId, rev: raw.rev, difficulty,
    checkpoint: isCell(raw.checkpoint) ? raw.checkpoint : null,
    time: num(raw.time, 0),
    hearts: int(raw.hearts, hearts, 1, hearts),
    power: has(POWERS, raw.power) ? raw.power : null,
    radishes: int(raw.radishes, 0),
    gnomes: gnomeList(raw.gnomes),
    taken: Array.isArray(raw.taken) ? [...new Set(raw.taken.filter(isCell))] : [],
    hits: int(raw.hits, 0),
    valve: raw.valve === true,
  };
}

/** Baut aus beliebigen Daten einen gültigen Zustand. Wirft nie. */
export function sanitizeState(raw, now = Date.now()) {
  const state = createDefaultState(now);
  if (!isObject(raw)) return state;
  state.lastSavedAt = num(raw.lastSavedAt, now, 0, Number.MAX_SAFE_INTEGER);
  if (isObject(raw.settings)) {
    for (const id of Object.keys(SETTING_CHECKS)) changeSetting(state, id, raw.settings[id]);
  }
  state.radishes = int(raw.radishes, 0);
  if (Array.isArray(raw.hats)) {
    state.hats = Object.keys(HATS).filter((id) => id === 'bobble' || raw.hats.includes(id));
  }
  wearHat(state, raw.hat);
  if (isObject(raw.levels)) {
    state.levels = Object.fromEntries(Object.entries(raw.levels)
      .filter(([, level]) => isObject(level)).map(([id, level]) => [id, sanitizeLevel(level)]));
  }
  if (Array.isArray(raw.hints)) state.hints = Object.keys(HINTS).filter((id) => raw.hints.includes(id));
  state.run = sanitizeRun(raw.run);
  return state;
}

// ---------------------------------------------------------------------------
// Persistenz

/** Schon der Zugriff auf localStorage kann werfen (privater Modus). */
function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function backup(storage, text) {
  try { storage.setItem(BACKUP_KEY, text); } catch { /* Speicher voll */ }
}

/**
 * Lädt den Spielstand. Wirft nie.
 * status: 'new' | 'loaded' | 'corrupt' | 'newer' | 'unavailable'
 * Bei 'corrupt' und 'newer' liegt der Originaltext unter BACKUP_KEY.
 */
export function loadState(storage = defaultStorage(), now = Date.now()) {
  const fresh = (status) => ({ state: createDefaultState(now), status });
  if (!storage) return fresh('unavailable');
  let text;
  try { text = storage.getItem(STORAGE_KEY); } catch { return fresh('unavailable'); }
  if (text === null || text === undefined) return fresh('new');
  try {
    let raw = JSON.parse(text);
    if (!isObject(raw) || !Number.isInteger(raw.version) || raw.version < 1) throw new Error('Format');
    let status = 'loaded';
    if (raw.version > SAVE_VERSION) {
      backup(storage, text);
      status = 'newer';
    }
    while (raw.version < SAVE_VERSION) {
      raw = { ...MIGRATIONS[raw.version](raw), version: raw.version + 1 };
    }
    return { state: sanitizeState(raw, now), status };
  } catch {
    backup(storage, text);
    return fresh('corrupt');
  }
}

/** Speichert und setzt lastSavedAt. false, wenn das nicht ging. */
export function saveState(state, storage = defaultStorage(), now = Date.now()) {
  state.lastSavedAt = now;
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage = defaultStorage()) {
  try { storage?.removeItem(STORAGE_KEY); } catch { /* nichts zu tun */ }
}
