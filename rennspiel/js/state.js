// Rennspiel – Spielstand: Einstellungen, Garage, Meisterschaft, Bestzeiten, Geister. Kein DOM.
//
// state = { version, lastSavedAt,
//   settings: { difficulty, steering, assist, sound, music, effects, quality },
//     assist   Lenkhilfe (curveHelp und straighten in car.js)
//     effects  Wackeln und Tempo-Unschärfe     quality  'auto' oder Grafikstufe 0–5
//   money, car: carId,                                // gewähltes Auto
//   garage: { carId: { paint, upgrades: { engine, gears, tires, turbo },
//     look: { teil: eintrag },                        // montiert, alle Teile aus LOOKS
//     bought: { teil: [eintrag] } } },                // gekauft, bleibt beim Auto
//   cups: { cupId: { difficulty: bester Platz } },    // nur beendete Pokale
//   records: { trackId: { rev, time, car } },         // beste Runde im Zeitfahren
//   trophies: [id], stats: { races, wins, podiums, meters, driftMeters },
//   cup }                                             // offener Pokal oder null
// cup = { id, difficulty, race (nächstes Rennen, ab 0), points: { fahrerId: Punkte },
//   last: [fahrerId nach Platz im letzten Rennen] }
//
// Ein abgebrochenes Rennen wird nie gewertet und darf beliebig neu gestartet werden, auch im
// Pokal. Darum steht kein laufendes Rennen im Spielstand, und Neuladen bringt keinen Vorteil.
// Geister liegen je Strecke unter eigenem Schlüssel, damit der Spielstand klein bleibt.

import {
  DIFFICULTIES, STEERING, LIGHTS, TRACKS, CARS, FIRST_CAR, UPGRADES, UPGRADE_PRICES, PAINTS,
  LOOKS, PLAYER, DRIVERS, CUPS, RACING, GHOST, TROPHIES,
} from './config.js';

export const SAVE_VERSION = 2;
export const STORAGE_KEY = 'rennspiel-save';
export const BACKUP_KEY = 'rennspiel-backup';
export const ghostKey = (trackId) => `rennspiel-geist-${trackId}`;

/** MIGRATIONS[n] hebt Version n auf n+1. Version 1 ist die erste. */
const MIGRATIONS = {
  // Optisches Tuning kam dazu: Fehlendes ergänzt sanitizeGarage, alle Autos bleiben wie ab Werk.
  1: (raw) => raw,
};

const MAX_COUNT = 1e12;
const MAX_QUALITY = 5;
const LAP_TIME = { min: 10, max: GHOST.maxSeconds };
const RACERS = [PLAYER, ...Object.keys(DRIVERS)];
const CUP_IDS = Object.keys(CUPS);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const num = (v, fallback, min = 0, max = MAX_COUNT) =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const int = (v, fallback, min, max) => Math.floor(num(v, fallback, min, max));
const isLapTime = (v) => typeof v === 'number' && v >= LAP_TIME.min && v <= LAP_TIME.max;
const map = (keys, value) => Object.fromEntries(keys.map((k) => [k, value(k)]));

const LOOK_PARTS = Object.keys(LOOKS);
const isLook = (part, option) => has(LOOKS, part) && has(LOOKS[part].options, option);

/** Vollständiges Aussehen aus beliebigen Angaben; Fehlendes und Unbekanntes ab Werk. Auch für Gegner und Geist. */
export const createLook = (raw) => map(LOOK_PARTS, (part) =>
  (isObject(raw) && isLook(part, raw[part]) ? raw[part] : Object.keys(LOOKS[part].options)[0]));

const newCar = () => ({
  paint: Object.keys(PAINTS)[0], upgrades: map(Object.keys(UPGRADES), () => 0), look: createLook(), bought: {},
});

export function createDefaultState(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    lastSavedAt: now,
    settings: {
      difficulty: 'normal', steering: 'normal', assist: true,
      sound: true, music: true, effects: true, quality: 'auto',
    },
    money: 0,
    car: FIRST_CAR,
    garage: { [FIRST_CAR]: newCar() },
    cups: {},
    records: {},
    trophies: [],
    stats: { races: 0, wins: 0, podiums: 0, meters: 0, driftMeters: 0 },
    cup: null,
  };
}

const isFlag = (v) => typeof v === 'boolean';
const SETTING_CHECKS = {
  difficulty: (v) => has(DIFFICULTIES, v), steering: (v) => has(STEERING, v), assist: isFlag,
  sound: isFlag, music: isFlag, effects: isFlag,
  quality: (v) => v === 'auto' || (Number.isInteger(v) && v >= 0 && v <= MAX_QUALITY),
};

/** Die Schwierigkeit gilt ab dem nächsten Rennen; ein offener Pokal behält seine. */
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
// Garage

export const ownsCar = (state, carId) => has(state.garage, carId);

export function buyCar(state, carId) {
  if (!has(CARS, carId) || ownsCar(state, carId) || state.money < CARS[carId].price) return false;
  state.money -= CARS[carId].price;
  state.garage[carId] = newCar();
  state.car = carId;
  if (Object.keys(CARS).every((id) => ownsCar(state, id))) unlockTrophy(state, 'fullGarage');
  return true;
}

export function selectCar(state, carId) {
  if (!ownsCar(state, carId)) return false;
  state.car = carId;
  return true;
}

export function paintCar(state, carId, paint) {
  if (!ownsCar(state, carId) || !has(PAINTS, paint)) return false;
  state.garage[carId].paint = paint;
  return true;
}

const hasLook = (car, part, option) => LOOKS[part].options[option].price === 0 || (car.bought[part] ?? []).includes(option);

/** Was der Eintrag noch kostet: 0, wenn er gratis oder schon gekauft ist; null, wenn es ihn oder das Auto nicht gibt. */
export function lookPrice(state, carId, part, option) {
  if (!ownsCar(state, carId) || !isLook(part, option)) return null;
  return hasLook(state.garage[carId], part, option) ? 0 : LOOKS[part].options[option].price;
}

/** Montiert, was gratis oder schon gekauft ist. */
export function setLook(state, carId, part, option) {
  if (lookPrice(state, carId, part, option) !== 0) return false;
  state.garage[carId].look[part] = option;
  return true;
}

/** Kauft und montiert. false, wenn das Geld fehlt oder der Eintrag nichts mehr kostet (dann setLook). */
export function buyLook(state, carId, part, option) {
  const price = lookPrice(state, carId, part, option);
  if (!price || state.money < price) return false;
  state.money -= price;
  (state.garage[carId].bought[part] ??= []).push(option);
  return setLook(state, carId, part, option);
}

/** Preis der nächsten Stufe, null wenn voll ausgebaut oder das Auto fehlt. */
export function upgradePrice(state, carId, upgrade) {
  if (!ownsCar(state, carId) || !has(UPGRADES, upgrade)) return null;
  const step = UPGRADE_PRICES[state.garage[carId].upgrades[upgrade]];
  return step ? Math.round((step.base + step.share * CARS[carId].price) / 100) * 100 : null;
}

export function buyUpgrade(state, carId, upgrade) {
  const price = upgradePrice(state, carId, upgrade);
  if (price === null || state.money < price) return false;
  state.money -= price;
  state.garage[carId].upgrades[upgrade] += 1;
  return true;
}

/** { top, accel, grip, turbo }: Faktoren auf HANDLING, mit Tuning (ohne upgrades: ab Werk). */
export function carStats(carId, upgrades = {}) {
  const { top, accel, grip, turbo } = CARS[carId];
  const stats = { top, accel, grip, turbo };
  for (const [id, { stat, gain }] of Object.entries(UPGRADES)) stats[stat] += gain * (upgrades[id] ?? 0);
  return stats;
}

/** Eine Zahl für die Stärke, um 1. Tempo zählt am meisten. */
export const carStrength = ({ top, accel, grip, turbo }) => 0.5 * top + 0.2 * accel + 0.2 * grip + 0.1 * turbo;

export const myStats = (state) => carStats(state.car, state.garage[state.car].upgrades);

// ---------------------------------------------------------------------------
// Was offen ist

export const bestPlace = (state, cupId) =>
  Math.min(Infinity, ...Object.values(has(state.cups, cupId) ? state.cups[cupId] : {}));

export function isCupOpen(state, cupId) {
  const i = CUP_IDS.indexOf(cupId);
  return i === 0 || (i > 0 && bestPlace(state, CUP_IDS[i - 1]) <= RACING.podium);
}

export const isTrackOpen = (state, trackId) =>
  CUP_IDS.some((id) => isCupOpen(state, id) && CUPS[id].races.some((r) => r.track === trackId));

// ---------------------------------------------------------------------------
// Rennen
//
// race = { mode: 'single' | 'cup' | 'trial', track, laps, light, difficulty, strength,
//   prize, cup?: { id, race }, done }. Steht nicht im Spielstand. Zum Neustarten dasselbe race
// weiterverwenden, solange done false ist.

/** Einzelrennen: die Gegner sind etwa so stark wie das eigene Auto. null, wenn gesperrt. */
export function createSingleRace(state, trackId, { laps = RACING.defaultLaps, light } = {}) {
  if (!isTrackOpen(state, trackId)) return null;
  const count = int(laps, RACING.defaultLaps, RACING.minLaps, RACING.maxLaps);
  const strength = carStrength(myStats(state));
  return {
    mode: 'single', track: trackId, laps: count, light: has(LIGHTS, light) ? light : TRACKS[trackId].light,
    difficulty: state.settings.difficulty, strength,
    prize: Math.round(RACING.singlePrize * strength * (count / RACING.defaultLaps)), done: false,
  };
}

/** Zeitfahren: allein, ohne Rundenzahl, immer im Licht der Strecke, damit Zeiten vergleichbar sind. */
export function createTrial(state, trackId) {
  if (!isTrackOpen(state, trackId)) return null;
  return {
    mode: 'trial', track: trackId, laps: Infinity, light: TRACKS[trackId].light,
    difficulty: state.settings.difficulty, strength: 0, prize: 0, done: false,
  };
}

/** Beginnt einen Pokal; ersetzt einen offenen (vorher nachfragen). */
export function startCup(state, cupId) {
  if (!has(CUPS, cupId) || !isCupOpen(state, cupId)) return false;
  state.cup = {
    id: cupId, difficulty: state.settings.difficulty, race: 0, points: map(RACERS, () => 0), last: [...RACERS],
  };
  return true;
}

export function abandonCup(state) {
  state.cup = null;
}

/** Das nächste Rennen des offenen Pokals oder null. */
export function createCupRace(state) {
  if (!state.cup) return null;
  const { id, race, difficulty } = state.cup;
  const cup = CUPS[id];
  const { track, laps, light } = cup.races[race];
  return {
    mode: 'cup', track, laps, light: light ?? TRACKS[track].light, difficulty,
    strength: cup.strength, prize: cup.prize, cup: { id, race }, done: false,
  };
}

/** Tabelle: [{ id, points }], bei Gleichstand entscheidet das letzte Rennen. */
export const standings = (cup) => RACERS
  .map((id) => ({ id, points: cup.points[id] }))
  .sort((a, b) => b.points - a.points || cup.last.indexOf(a.id) - cup.last.indexOf(b.id));

const isOrder = (order) =>
  Array.isArray(order) && order.length === RACERS.length && RACERS.every((id) => order.includes(id));

/** Gefahrene Meter mitzählen, auch nach abgebrochenen Rennen und im Zeitfahren. */
export function addDistance(state, meters, driftMeters = 0) {
  count(state, { meters: num(meters, 0), driftMeters: num(driftMeters, 0) });
}

function count(state, gains) {
  for (const [id, gain] of Object.entries(gains)) state.stats[id] = Math.min(MAX_COUNT, state.stats[id] + gain);
  checkCounts(state);
}

function checkCounts(state) {
  for (const [id, trophy] of Object.entries(TROPHIES)) {
    if (trophy.count && state.stats[trophy.count] >= trophy.goal) unlockTrophy(state, id);
  }
}

/**
 * Wertet ein beendetes Rennen sofort im Ziel, danach speichern. order: alle acht
 * Fahrer-ids nach Platz ('player' bist du). Rückgabe { place, prize, cup } oder null, wenn das
 * Rennen schon gewertet ist oder nicht zum offenen Pokal passt.
 * cup = { table, over, place, bonus, opened: cupId | null }; nach dem letzten Rennen ist over
 * true und state.cup null.
 */
export function finishRace(state, race, order) {
  if (race.done || race.mode === 'trial' || !isOrder(order)) return null;
  const open = state.cup;
  if (race.mode === 'cup' && (!open || open.id !== race.cup.id || open.race !== race.cup.race)) return null;
  race.done = true;
  const place = order.indexOf(PLAYER) + 1;
  const prize = Math.round(race.prize * RACING.prizeByPlace[place - 1] * DIFFICULTIES[race.difficulty].prize);
  earn(state, prize);
  count(state, { races: 1, wins: Number(place === 1), podiums: Number(place <= RACING.podium) });
  return { place, prize, cup: race.mode === 'cup' ? advanceCup(state, order) : null };
}

function earn(state, amount) {
  state.money = Math.min(RACING.maxMoney, state.money + amount);
}

function advanceCup(state, order) {
  const { cup } = state;
  order.forEach((id, i) => { cup.points[id] += RACING.cupPoints[i]; });
  cup.last = [...order];
  cup.race += 1;
  const table = standings(cup);
  const place = table.findIndex((row) => row.id === PLAYER) + 1;
  if (cup.race < CUPS[cup.id].races.length) return { table, over: false, place, bonus: 0, opened: null };

  const next = CUP_IDS[CUP_IDS.indexOf(cup.id) + 1] ?? null;
  const wasOpen = next !== null && isCupOpen(state, next);
  const places = (state.cups[cup.id] ??= {});
  places[cup.difficulty] = Math.min(places[cup.difficulty] ?? place, place);
  const bonus = place <= RACING.podium
    ? Math.round(CUPS[cup.id].bonus * RACING.prizeByPlace[place - 1] * DIFFICULTIES[cup.difficulty].prize) : 0;
  earn(state, bonus);
  if (CUP_IDS.every((id) => bestPlace(state, id) === 1)) unlockTrophy(state, 'allCups');
  if (CUP_IDS.every((id) => state.cups[id]?.hard === 1)) unlockTrophy(state, 'hardCups');
  state.cup = null;
  return { table, over: true, place, bonus, opened: next !== null && !wasOpen && isCupOpen(state, next) ? next : null };
}

// ---------------------------------------------------------------------------
// Bestzeiten und Geister

/** Beste Runde der Strecke in ihrer heutigen Fassung: { rev, time, car } oder null. */
export const recordOf = (state, trackId) =>
  (has(state.records, trackId) && state.records[trackId].rev === TRACKS[trackId].rev ? state.records[trackId] : null);

/** Runde im Zeitfahren eintragen. true bei neuer Bestzeit; dann saveState und saveGhost. */
export function recordLap(state, trackId, time) {
  if (!has(TRACKS, trackId) || !isLapTime(time)) return false;
  const old = recordOf(state, trackId);
  if (old && old.time <= time) return false;
  state.records[trackId] = { rev: TRACKS[trackId].rev, time, car: state.car };
  return true;
}

/**
 * ghost = { rev, time, car, paint, look, frames }. frames: ganze Zahlen hintereinander, je Aufnahme
 * (GHOST.rate je Sekunde, die erste bei 0): Weg ab Start in cm, Abstand quer in cm, Richtung
 * der Nase gegenüber der Straße in Tausendstel rad.
 */
export function saveGhost(state, trackId, frames, storage = defaultStorage()) {
  const record = recordOf(state, trackId);
  if (!record || !storage) return false;
  const { paint, look } = state.garage[record.car];
  const ghost = { ...record, paint, look, frames };
  try {
    storage.setItem(ghostKey(trackId), JSON.stringify(ghost));
    return true;
  } catch {
    return false;
  }
}

/** Der Geist zur gespeicherten Bestzeit oder null (keiner da, beschädigt, andere Runde). */
export function loadGhost(state, trackId, storage = defaultStorage()) {
  const record = recordOf(state, trackId);
  if (!record || !storage) return null;
  try {
    const { rev, time, car, paint, look, frames } = JSON.parse(storage.getItem(ghostKey(trackId)));
    const valid = rev === record.rev && time === record.time && car === record.car && has(PAINTS, paint)
      && Array.isArray(frames) && frames.length % 3 === 0
      && Math.abs(frames.length / 3 - time * GHOST.rate) <= 2 && frames.every(Number.isSafeInteger);
    return valid ? { rev, time, car, paint, look: createLook(look), frames } : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Prüfen beim Laden

function sanitizeGarage(raw) {
  const garage = { [FIRST_CAR]: newCar() };
  if (!isObject(raw)) return garage;
  for (const carId of Object.keys(CARS)) {
    if (!has(raw, carId) || !isObject(raw[carId])) continue;
    const { paint, upgrades, look, bought } = raw[carId];
    const car = newCar();
    if (has(PAINTS, paint)) car.paint = paint;
    for (const id of Object.keys(UPGRADES)) car.upgrades[id] = int(upgrades?.[id], 0, 0, UPGRADE_PRICES.length);
    for (const part of LOOK_PARTS) {
      const list = isObject(bought) && Array.isArray(bought[part]) ? bought[part] : [];
      const mine = Object.keys(LOOKS[part].options).filter((id) => LOOKS[part].options[id].price > 0 && list.includes(id));
      if (mine.length) car.bought[part] = mine;
    }
    for (const [part, option] of Object.entries(createLook(look))) if (hasLook(car, part, option)) car.look[part] = option;
    garage[carId] = car;
  }
  return garage;
}

function sanitizeCups(raw) {
  const cups = {};
  for (const id of CUP_IDS) {
    if (!isObject(raw) || !isObject(raw[id])) continue;
    const places = Object.entries(raw[id])
      .filter(([d, p]) => has(DIFFICULTIES, d) && Number.isInteger(p) && p >= 1 && p <= RACERS.length);
    if (places.length) cups[id] = Object.fromEntries(places);
  }
  return cups;
}

function sanitizeRecords(raw) {
  const records = {};
  for (const id of Object.keys(TRACKS)) {
    const r = isObject(raw) ? raw[id] : null;
    if (isObject(r) && r.rev === TRACKS[id].rev && isLapTime(r.time) && has(CARS, r.car)) {
      records[id] = { rev: r.rev, time: r.time, car: r.car };
    }
  }
  return records;
}

function sanitizeCup(raw, state) {
  if (!isObject(raw) || !has(CUPS, raw.id) || !isCupOpen(state, raw.id) || !isObject(raw.points)) return null;
  const { races } = CUPS[raw.id];
  if (!Number.isInteger(raw.race) || raw.race < 0 || raw.race >= races.length) return null;
  return {
    id: raw.id,
    difficulty: has(DIFFICULTIES, raw.difficulty) ? raw.difficulty : 'normal',
    race: raw.race,
    points: map(RACERS, (id) => int(raw.points[id], 0, 0, RACING.cupPoints[0] * raw.race)),
    last: isOrder(raw.last) ? [...raw.last] : [...RACERS],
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
  state.money = int(raw.money, 0, 0, RACING.maxMoney);
  state.garage = sanitizeGarage(raw.garage);
  selectCar(state, raw.car);
  state.cups = sanitizeCups(raw.cups);
  state.records = sanitizeRecords(raw.records);
  if (Array.isArray(raw.trophies)) for (const id of raw.trophies) unlockTrophy(state, id);
  for (const id of Object.keys(state.stats)) state.stats[id] = num(raw.stats?.[id], 0);
  state.cup = sanitizeCup(raw.cup, state);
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

/** Löscht Spielstand und Geister (Einstellungen → von vorn beginnen). */
export function clearSave(storage = defaultStorage()) {
  try {
    for (const key of [STORAGE_KEY, ...Object.keys(TRACKS).map(ghostKey)]) storage?.removeItem(key);
  } catch { /* nichts zu tun */ }
}
