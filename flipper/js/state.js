// Flipper – Spielstand: Einstellungen, Bestenlisten, Erfolge, offenes Spiel. Kein DOM.
//
// state = { version, lastSavedAt,
//   settings: { difficulty, sound, music, effects },   // effects: Wackeln und Blitze
//   name,                              // zuletzt eingetragener Name
//   trophies: [id],
//   tables: { tableId: { plays, scores: { difficulty: [{ id, name, score, at }] } } },
//   nextScoreId,
//   run }                              // offenes Spiel oder null
// run = { tableId, rev, difficulty, ball (ab 1), current (Spielernummer ab 0),
//   launched, retries, players: [{ score, extraBalls, progress: { Zähler: Zahl } }] }
//   Punkte und Fortschritt werden nur zwischen den Kugeln übernommen (saveBall).
//   launched  die Kugel ist im Spiel; launchBall() beim Abschuss, sofort speichern
//   retries   abgebrochene Kugeln in diesem Spiel, siehe resumeBall()
//   rev       Fassung des Tisches (tables.js); passt sie nicht mehr, verwerfen
//   progress  Fortschritt der Aufgaben, frei von rules.js vergebene Zähler

import { DIFFICULTIES, RULES, HIGHSCORES, TROPHIES } from './config.js';

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'flipper-save';
export const BACKUP_KEY = 'flipper-backup';

/** MIGRATIONS[n] hebt Version n auf n+1. Version 1 ist die erste. */
const MIGRATIONS = {};

const MAX_COUNT = 1e9;
const MAX_COUNTERS = 100;
const DEFAULT_NAME = 'SPIELER';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const num = (v, fallback, min = 0, max = MAX_COUNT) =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const int = (v, fallback, min, max) => Math.floor(num(v, fallback, min, max));
const points = (v) => int(v, 0, 0, RULES.maxScore);

/** Großbuchstaben, Ziffern und . - ! im Arcade-Stil; leer wird zum Ersatznamen. */
export function cleanName(raw, fallback = DEFAULT_NAME) {
  const text = typeof raw === 'string' ? raw.replaceAll('ß', 'SS').toUpperCase() : '';
  return text.replace(/[^A-ZÄÖÜ0-9 .!-]/g, '').trim().slice(0, HIGHSCORES.nameLength).trim() || fallback;
}

export function createDefaultState(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    lastSavedAt: now,
    settings: { difficulty: 'normal', sound: true, music: true, effects: true },
    name: DEFAULT_NAME,
    trophies: [],
    tables: {},
    nextScoreId: 1,
    run: null,
  };
}

const isFlag = (v) => typeof v === 'boolean';
const SETTING_CHECKS = {
  difficulty: (v) => has(DIFFICULTIES, v), sound: isFlag, music: isFlag, effects: isFlag,
};

/** Die Schwierigkeit gilt ab dem nächsten Spiel; ein offenes behält seine. */
export function changeSetting(state, id, value) {
  if (!has(SETTING_CHECKS, id) || !SETTING_CHECKS[id](value)) return false;
  state.settings[id] = value;
  return true;
}

/** true nur beim ersten Mal, für die Anzeige. */
export function unlockTrophy(state, id) {
  if (!has(TROPHIES, id) || state.trophies.includes(id)) return false;
  state.trophies.push(id);
  return true;
}

// ---------------------------------------------------------------------------
// Bestenlisten

const emptyTable = () => ({
  plays: 0, scores: Object.fromEntries(Object.keys(DIFFICULTIES).map((id) => [id, []])),
});

/** Höchste zuerst; bei Gleichstand bleibt der ältere Eintrag vorn. */
const byScore = (a, b) => b.score - a.score || a.id - b.id;

export const scoresOf = (state, tableId, difficulty) =>
  (has(state.tables, tableId) && has(DIFFICULTIES, difficulty)
    ? state.tables[tableId].scores[difficulty] : []);

export const highscore = (state, tableId, difficulty) =>
  scoresOf(state, tableId, difficulty)[0]?.score ?? 0;

/** Ändert den Namen eines Eintrags und schlägt ihn beim nächsten Mal wieder vor. */
export function renameScore(state, scoreId, name) {
  for (const { scores } of Object.values(state.tables)) {
    const entry = Object.values(scores).flat().find((e) => e.id === scoreId);
    if (!entry) continue;
    entry.name = cleanName(name, entry.name);
    state.name = entry.name;
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Offenes Spiel

/** table: { id, rev } aus tables.js. Ersetzt ein offenes Spiel. */
export function startRun(state, table, playerCount = 1) {
  state.run = {
    tableId: table.id, rev: table.rev, difficulty: state.settings.difficulty,
    ball: 1, current: 0, launched: false, retries: 0,
    players: Array.from({ length: int(playerCount, 1, 1, RULES.maxPlayers) },
      () => ({ score: 0, extraBalls: 0, progress: {} })),
  };
  return state.run;
}

/** Das offene Spiel, falls es zu genau diesem Tisch gehört, sonst null. */
export const runFor = (state, table) =>
  (state.run && state.run.tableId === table?.id && state.run.rev === table.rev ? state.run : null);

/** Darf in dieser Kugel noch eine Zusatzkugel dazukommen? earned: darin schon verdiente. */
export function canEarnExtraBall(run, earned = 0) {
  return DIFFICULTIES[run.difficulty].extraBalls
    && run.players[run.current].extraBalls + earned < RULES.maxExtraBalls;
}

/** Beim Abschuss aufrufen (nicht beim Kugelretter) und danach speichern. */
export function launchBall(state) {
  if (!state.run || isOver(state.run)) return false;
  state.run.launched = true;
  return true;
}

/**
 * Nach dem Laden eines offenen Spiels, danach speichern. Wurde mitten in einer
 * Kugel geschlossen, verfallen deren Punkte. Sie wird RULES.freeRetries-mal je
 * Spiel wiederholt, danach gilt sie als verloren: so lohnt sich Neuladen nicht.
 * Rückgabe: 'ready' (Kugel liegt bereit) | 'again' (wird wiederholt) |
 * 'lost' (zählt als verloren, die nächste liegt bereit) | 'over' (dann finishRun).
 */
export function resumeBall(state) {
  const { run } = state;
  if (!run) return null;
  if (isOver(run)) return 'over';
  if (!run.launched) return 'ready';
  if (run.retries < RULES.freeRetries) {
    run.retries += 1;
    run.launched = false;
    return 'again';
  }
  const { score, progress } = run.players[run.current];
  return saveBall(state, { score, progress }) === 'over' ? 'over' : 'lost';
}

/**
 * Eine Kugel ist verloren und abgerechnet (auch der Bonus). result:
 * { score: neuer Gesamtstand, progress, earned?: verdiente Zusatzkugeln }.
 * Rückgabe: 'extra' (derselbe Spieler noch einmal) | 'next' | 'over' (danach
 * finishRun) | null, wenn keine Kugel im Spiel war (z. B. doppelter Aufruf).
 */
export function saveBall(state, { score, progress, earned = 0 }) {
  const { run } = state;
  if (!run || !run.launched || isOver(run)) return null;
  run.launched = false;
  const player = run.players[run.current];
  player.score = Math.max(player.score, points(score));
  player.progress = sanitizeProgress(progress);
  for (let n = int(earned, 0, 0, RULES.maxExtraBalls); n > 0 && canEarnExtraBall(run); n--) {
    player.extraBalls += 1;
  }
  if (player.extraBalls > 0) {
    player.extraBalls -= 1;
    return 'extra';
  }
  run.current += 1;
  if (run.current >= run.players.length) {
    run.current = 0;
    run.ball += 1;
  }
  return isOver(run) ? 'over' : 'next';
}

export const isOver = (run) => run.ball > DIFFICULTIES[run.difficulty].balls;

export function abandonRun(state) {
  state.run = null;
}

/**
 * Schließt ein beendetes Spiel ab und trägt die Punkte sofort ein, damit bei der
 * Namenseingabe nichts verloren gehen kann; danach renameScore(). Rückgabe je
 * Spieler { player, score, rank, scoreId }, rank ab 1 oder null; sonst null.
 */
export function finishRun(state, now = Date.now()) {
  const { run } = state;
  if (!run || !isOver(run)) return null;
  if (!has(state.tables, run.tableId)) state.tables[run.tableId] = emptyTable();
  const table = state.tables[run.tableId];
  const list = table.scores[run.difficulty];
  const solo = run.players.length === 1;
  const results = run.players.map(({ score }, i) => {
    const id = state.nextScoreId++;
    if (score > 0) list.push({ id, name: solo ? state.name : `SPIEL. ${i + 1}`, score, at: now });
    return { player: i, score, id };
  });
  list.sort(byScore);
  list.length = Math.min(list.length, HIGHSCORES.entries);
  table.plays = Math.min(MAX_COUNT, table.plays + 1);
  state.run = null;
  return results.map(({ player, score, id }) => {
    const index = list.findIndex((e) => e.id === id);
    return { player, score, rank: index < 0 ? null : index + 1, scoreId: index < 0 ? null : id };
  });
}

// ---------------------------------------------------------------------------
// Prüfen beim Laden

function sanitizeProgress(raw) {
  if (!isObject(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).slice(0, MAX_COUNTERS));
}

function sanitizeRun(raw) {
  if (!isObject(raw) || typeof raw.tableId !== 'string' || !Number.isInteger(raw.rev)) return null;
  if (!Array.isArray(raw.players) || raw.players.length === 0) return null;
  const difficulty = has(DIFFICULTIES, raw.difficulty) ? raw.difficulty : 'normal';
  const players = raw.players.slice(0, RULES.maxPlayers).map((p) => ({
    score: points(p?.score),
    extraBalls: int(p?.extraBalls, 0, 0, DIFFICULTIES[difficulty].extraBalls ? RULES.maxExtraBalls : 0),
    progress: sanitizeProgress(p?.progress),
  }));
  const ball = int(raw.ball, 1, 1, DIFFICULTIES[difficulty].balls + 1);
  const over = ball > DIFFICULTIES[difficulty].balls;
  return {
    tableId: raw.tableId, rev: raw.rev, difficulty, ball,
    current: over ? 0 : int(raw.current, 0, 0, players.length - 1),
    launched: !over && raw.launched === true,
    retries: int(raw.retries, 0),
    players,
  };
}

/** Listen aller Tische; doppelte oder ungültige ids werden neu vergeben. */
function sanitizeTables(raw) {
  const tables = {};
  const ids = new Set();
  const fresh = [];
  for (const [tableId, source] of Object.entries(isObject(raw) ? raw : {})) {
    if (!isObject(source)) continue;
    const table = emptyTable();
    table.plays = int(source.plays, 0);
    for (const difficulty of Object.keys(DIFFICULTIES)) {
      const list = isObject(source.scores) ? source.scores[difficulty] : null;
      for (const e of Array.isArray(list) ? list : []) {
        const score = points(e?.score);
        if (score === 0) continue;
        const entry = { id: e.id, name: cleanName(e.name), score, at: num(e.at, 0, 0, Number.MAX_SAFE_INTEGER) };
        if (Number.isInteger(e.id) && e.id >= 1 && e.id <= MAX_COUNT && !ids.has(e.id)) ids.add(e.id);
        else fresh.push(entry);
        table.scores[difficulty].push(entry);
      }
    }
    tables[tableId] = table;
  }
  let next = 1;
  for (const id of ids) next = Math.max(next, id + 1);
  for (const entry of fresh) entry.id = next++;
  for (const { scores } of Object.values(tables)) {
    for (const list of Object.values(scores)) {
      list.sort(byScore);
      list.length = Math.min(list.length, HIGHSCORES.entries);
    }
  }
  return { tables, next };
}

/** Baut aus beliebigen Daten einen gültigen Zustand. Wirft nie. */
export function sanitizeState(raw, now = Date.now()) {
  const state = createDefaultState(now);
  if (!isObject(raw)) return state;
  state.lastSavedAt = num(raw.lastSavedAt, now, 0, Number.MAX_SAFE_INTEGER);
  if (isObject(raw.settings)) {
    for (const id of Object.keys(SETTING_CHECKS)) changeSetting(state, id, raw.settings[id]);
  }
  state.name = cleanName(raw.name);
  if (Array.isArray(raw.trophies)) for (const id of raw.trophies) unlockTrophy(state, id);
  const { tables, next } = sanitizeTables(raw.tables);
  state.tables = tables;
  state.nextScoreId = Math.max(next, int(raw.nextScoreId, 1, 1));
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
