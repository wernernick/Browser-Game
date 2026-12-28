// Colonia Aurelia – Spielzustand und Speicherstand.
// Kein DOM. Ohne Offline-Fortschritt: die Stadt ruht, solange das Spiel zu ist.
//
// state = { version, lastSavedAt, speed, completed: {levelId: beste Monate},
//           prefs: { sound, guide, city: <settings für die nächste Stadt> },
//           city, parked }
// city  = null (keine Mission offen) oder
//   { levelId, money, month, monthProgress (0..1), won, nextId,
//     map: { size, terrain },            // terrain: size² Zeichen, siehe TERRAIN
//     stock: { grain, clay, pottery },
//     trade: { grain, clay, pottery },   // je 'none' | 'buy' | 'sell'
//     settings: { patience, … },         // Regler, siehe SETTINGS
//     seed, nextEvent,                   // Zufall und Monat des nächsten Ereignisses (0 = offen)
//     events: [{ type, until, target }], // laufend bis vor Monat `until`; target: Gebäude-id | null
//     raids: { next, coming: { from, arrives, strength } | null, repelled },   // siehe RAIDS; next wie nextEvent
//     rank,                              // Index in RANKS, sinkt nie
//     offerHazards, offerDangers,        // alte Stadt: Regler noch einmal anbieten, danach false
//     buildings: [{ id, type, x, y, level, residents, progress, burning, cracked, sick }] }
//   x, y = linke obere Ecke. level/residents gelten für Häuser;
//   level zählt beim Monument die fertigen Abschnitte, residents in Kasernen Soldaten. progress:
//   bei Betrieben Fortschritt 0..1, bei Häusern Monate mit Mangel. Pflegt die Engine,
//   ebenso seed, nextEvent und events.
//   burning = Monate, die es schon brennt (0 = kein Brand); ebenso cracked
//   (Risse) und sick (Seuche). Schäden beginnen nur mit afflict() oder ignite().
// parked = die gerade nicht offene Stadt: Mission und freies Spiel haben je einen
//   Platz, damit eine Mission die freie Stadt nicht löscht (startLevel, switchCity).

import {
  TERRAIN, MAP, ECONOMY, TIME, BUILDINGS, HOUSE_LEVELS, GOODS,
  TRADE_MODES, SETTINGS, DIFFICULTIES, EVENTS, HAZARDS, COMBINED, RAIDS, RANKS, MONUMENT_STAGES,
  FREE_LEVEL_ID, UNDO,
} from './config.js';

export const SAVE_VERSION = 4;
export const STORAGE_KEY = 'colonia-aurelia-save';
export const BACKUP_KEY = 'colonia-aurelia-backup';

/** MIGRATIONS[n] hebt Version n auf n+1. */
const MIGRATIONS = {
  // Städte von vor den Ereignissen laufen ohne sie weiter; einschalten geht jederzeit.
  1: (raw) => (isObject(raw.city)
    ? { ...raw, city: { ...raw.city, settings: { events: 'off' } } } : raw),
  // Städte von vor den Bränden bleiben davon verschont; einschalten geht jederzeit.
  // Für die nächste Stadt gilt die Vorgabe des bisher gewählten Schwierigkeitsgrads.
  2: (raw) => withNewSettings(raw, ['hazards'], 'offerHazards'),
  // Ebenso weitere Gefahren und Überfälle, auch wenn Brände schon eingeschaltet sind.
  3: (raw) => withNewSettings(raw, ['dangers', 'raids'], 'offerDangers'),
};

/** Neue Regler: in vorhandenen Städten 'off' samt Merker `offer` für das einmalige Angebot, in der Vorgabe wie der passende Schwierigkeitsgrad. */
function withNewSettings(raw, ids, offer) {
  const off = Object.fromEntries(ids.map((id) => [id, 'off']));
  const quiet = (city) => (isObject(city)
    ? { ...city, [offer]: true, settings: { ...(isObject(city.settings) ? city.settings : {}), ...off } } : city);
  const next = { ...raw, city: quiet(raw.city), parked: quiet(raw.parked) };
  if (isObject(raw.prefs) && isObject(raw.prefs.city)) {
    const chosen = raw.prefs.city;
    // Verglichen wird nur, was dieser Stand schon kannte.
    const fits = Object.keys(DIFFICULTIES).map(difficultySettings)
      .find((preset) => Object.keys(SETTINGS).every((id) => !has(chosen, id) || preset[id] === chosen[id]))
      ?? difficultySettings('normal');
    // Wer Brände bewusst abgestellt hat, will auch sonst eine ruhige Stadt.
    const added = chosen.hazards === 'off' ? off : Object.fromEntries(ids.map((id) => [id, fits[id]]));
    next.prefs = { ...raw.prefs, city: { ...chosen, ...added } };
  }
  return next;
}

/** Höhere Gebäude-IDs gelten als beschädigt. */
const MAX_ID = 1e9;
const MAX_SEED = 2 ** 32;
/** So weit voraus darf ein gespeichertes Ereignis höchstens liegen (Monate). */
const EVENT_HORIZON = 60;
const RAID_HORIZON = 120;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
function num(v, fallback, min = 0, max = ECONOMY.maxValue) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
const int = (v, fallback, min, max) => Math.floor(num(v, fallback, min, max));

export function createDefaultState(now = Date.now()) {
  return {
    version: SAVE_VERSION, lastSavedAt: now, speed: 1, completed: {},
    prefs: { sound: true, guide: true, city: createSettings() },
    city: null, parked: null,
  };
}

// ---------------------------------------------------------------------------
// Einstellungen

/** Vollständige, gültige Regler. Unbekannte Zahlen rasten auf der nächsten Stufe ein. */
export function createSettings(raw = {}) {
  const from = isObject(raw) ? raw : {};
  return Object.fromEntries(Object.entries(SETTINGS).map(([id, { options, default: standard }]) => {
    const wanted = has(from, id) ? from[id] : standard;
    const values = options.map((o) => o.value);
    if (values.includes(wanted)) return [id, wanted];
    if (typeof standard !== 'number' || !Number.isFinite(wanted)) return [id, standard];
    return [id, values.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a))];
  }));
}

export const difficultySettings = (id) =>
  createSettings(has(DIFFICULTIES, id) ? DIFFICULTIES[id].settings : {});

/** Passender Schwierigkeitsgrad oder null (eigene Mischung). */
export function difficultyOf(settings) {
  return Object.keys(DIFFICULTIES).find((id) => Object.entries(difficultySettings(id))
    .every(([key, value]) => settings[key] === value)) ?? null;
}

/** Ändert einen Regler, in city.settings oder state.prefs.city. */
export function changeSetting(settings, id, value) {
  if (!has(SETTINGS, id) || !SETTINGS[id].options.some((o) => o.value === value)) return false;
  settings[id] = value;
  return true;
}

export function setTrade(city, good, mode) {
  if (!has(GOODS, good) || !TRADE_MODES.includes(mode)) return false;
  city.trade[good] = mode;
  return true;
}

// ---------------------------------------------------------------------------
// Karte

const inside = (size, x, y) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size;

/** Gelände-Definition von Feld x,y oder null außerhalb der Karte. */
export const terrainAt = (city, x, y) =>
  (inside(city.map.size, x, y) ? TERRAIN[city.map.terrain[y * city.map.size + x]] : null);

function setTerrain(city, x, y, char) {
  const i = y * city.map.size + x;
  city.map.terrain = city.map.terrain.slice(0, i) + char + city.map.terrain.slice(i + 1);
}

/** Beliebiger Text wird zu genau size² gültigen Zeichen (Rest: Wiese). */
function cleanTerrain(raw, size) {
  const text = typeof raw === 'string' ? raw : '';
  let out = '';
  for (let i = 0; i < size * size; i++) out += has(TERRAIN, text[i]) ? text[i] : '.';
  return out;
}

const covers = (b, x, y) => {
  const { size } = BUILDINGS[b.type];
  return x >= b.x && y >= b.y && x < b.x + size && y < b.y + size;
};

/** Straße im weiteren Sinn: auch Tor und Kreuzung mit Aquädukt gehören zum Straßennetz. */
export const isRoad = (type) => has(BUILDINGS, type) && Boolean(BUILDINGS[type].carries?.includes('road'));

export const buildingAt = (city, x, y) => city.buildings.find((b) => covers(b, x, y)) ?? null;

/**
 * Kann `type` mit linker oberer Ecke x,y gebaut werden? null = ja, sonst
 * 'unknown' | 'outside' | 'single' (gibt es schon) | 'rank' (Rang zu niedrig) | 'occupied' |
 * 'terrain' | 'water' (nicht am Wasser) | 'money'.
 */
export function buildProblem(city, type, x, y) {
  if (!has(BUILDINGS, type) || !BUILDINGS[type].placeable) return 'unknown';
  const def = BUILDINGS[type];
  const { size } = city.map;
  if (!inside(size, x, y) || !inside(size, x + def.size - 1, y + def.size - 1)) return 'outside';
  if (def.single && city.buildings.some((b) => b.type === type)) return 'single';
  if ((city.rank ?? 0) < def.rank) return 'rank';
  let adjacent = !def.nextTo;
  for (let dy = 0; dy < def.size; dy++) {
    for (let dx = 0; dx < def.size; dx++) {
      const cx = x + dx;
      const cy = y + dy;
      const other = buildingAt(city, cx, cy);
      if (other && !combinedType(type, other.type)) return 'occupied';
      if (!def.on.includes(terrainAt(city, cx, cy).id)) return 'terrain';
      adjacent ||= [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .some(([ox, oy]) => terrainAt(city, cx + ox, cy + oy)?.id === def.nextTo);
    }
  }
  if (!adjacent) return 'water';
  return city.money < def.cost ? 'money' : null;
}

const newBuilding = (city, type, x, y) => ({
  id: city.nextId++, type, x, y, level: 0, residents: 0, progress: 0, burning: 0, cracked: 0, sick: 0,
});

/** Was aus zwei gekreuzten Bauteilen wird, oder null. */
const combinedType = (a, b) => Object.keys(COMBINED)
  .find((id) => a !== b && COMBINED[id].of.includes(a) && COMBINED[id].of.includes(b)) ?? null;

/** Ersetzt ein Gebäude an seinem Listenplatz. Rückgabe: die Umkehrung für remember(). */
function replaceBuilding(city, old, next) {
  const swap = (from, to) => {
    const index = city.buildings.indexOf(from);
    if (index >= 0) city.buildings[index] = to;
  };
  swap(old, next);
  return () => swap(next, old);
}

/**
 * Baut und bezahlt. Rückgabe: das neue Gebäude oder null (Grund: buildProblem).
 * Auf einer Kreuzung (COMBINED) ersetzt das gemeinsame Bauteil das vorhandene.
 * stroke: gleiches Objekt für alle Felder eines Zugs, dann nimmt undo() sie zusammen zurück.
 */
export function placeBuilding(city, type, x, y, stroke = null) {
  if (buildProblem(city, type, x, y)) return null;
  const { cost } = BUILDINGS[type];
  city.money -= cost;
  const other = buildingAt(city, x, y);
  const building = newBuilding(city, other ? combinedType(type, other.type) : type, x, y);
  if (other) {
    remember(city, stroke, cost, replaceBuilding(city, other, building));
    return building;
  }
  city.buildings.push(building);
  remember(city, stroke, cost, () => {
    city.buildings = city.buildings.filter((b) => b.id !== building.id);
  });
  return building;
}

/** Erstattung beim Abriss; brennend oder mit Rissen ist ein Gebäude nichts mehr wert. */
export const refundValue = (building) =>
  (building.burning > 0 || building.cracked > 0 ? 0 : Math.floor(BUILDINGS[building.type].cost * ECONOMY.refundRatio));

/**
 * Reißt das Gebäude auf x,y ab, oder rodet Wald (kostet Geld). Von einer Kreuzung bleibt
 * COMBINED.leaves stehen. stroke wie oben.
 */
export function demolish(city, x, y, stroke = null) {
  const building = buildingAt(city, x, y);
  if (building) {
    const index = city.buildings.indexOf(building);
    const refund = refundValue(building);
    city.money = Math.min(ECONOMY.maxValue, city.money + refund);
    if (has(COMBINED, building.type)) {
      const left = newBuilding(city, COMBINED[building.type].leaves, x, y);
      remember(city, stroke, -refund, replaceBuilding(city, building, left));
      return true;
    }
    city.buildings.splice(index, 1);
    // An die alte Stelle zurück: die Reihenfolge entscheidet über Arbeiter und Vorräte.
    remember(city, stroke, -refund, () => city.buildings.splice(index, 0, building));
    return true;
  }
  const cost = terrainAt(city, x, y)?.clearCost;
  if (cost === undefined || city.money < cost) return false;
  const before = city.map.terrain[y * city.map.size + x];
  city.money -= cost;
  setTerrain(city, x, y, '.');
  remember(city, stroke, cost, () => setTerrain(city, x, y, before));
  return true;
}

const canSuffer = (hazardId, type) => Boolean(HAZARDS[hazardId].field) && has(HAZARDS[hazardId].rates, type);
const monthsOf = ({ months, burnMonths }) => months ?? burnMonths;
const isDamaged = (b) => Object.values(HAZARDS).some(({ field }) => field && b[field] > 0);

/**
 * Lässt einen Schaden aus HAZARDS beginnen, auch beim Übergreifen. false, wenn der Typ ihn nicht
 * kennt, schon ein Schaden da ist oder das Haus leer steht. Danach gibt es nichts mehr
 * rückgängig zu machen, sonst brächte undo() den vollen Kaufpreis zurück.
 */
export function afflict(city, building, hazardId) {
  if (!has(HAZARDS, hazardId) || !canSuffer(hazardId, building.type) || isDamaged(building)) return false;
  if (building.type === 'house' && !(building.residents > 0)) return false;
  building[HAZARDS[hazardId].field] = 1;
  histories.delete(city);
  return true;
}

export const ignite = (city, building) => afflict(city, building, 'fire');

/** Auf jedem Feld des Gebäudes bleibt `rest`, Bewohner sind fort. Auch danach kein Rückgängig. */
function wreck(city, building, rest) {
  const index = city.buildings.indexOf(building);
  if (index < 0) return false;
  const { size } = BUILDINGS[building.type];
  const pieces = Array.from({ length: size * size }, (_, i) =>
    newBuilding(city, rest, building.x + (i % size), building.y + Math.floor(i / size)));
  city.buildings.splice(index, 1, ...pieces);
  histories.delete(city);
  return true;
}

/** Abgebrannt: Ruinen. Eingestürzt oder von Räubern zerstört: Schutt. */
export const burnDown = (city, building) => wreck(city, building, 'ruin');
export const collapse = (city, building) => wreck(city, building, 'rubble');

// ---------------------------------------------------------------------------
// Rückgängig: nur für die laufende Sitzung, wird nicht gespeichert.

const histories = new WeakMap();     // city -> [{ stroke, month, money, reverts: [fn] }]

/** money: was das Zurücknehmen der Kasse bringt (negativ: kostet). */
function remember(city, stroke, money, revert) {
  if (!histories.has(city)) histories.set(city, []);
  const steps = histories.get(city);
  const last = steps.at(-1);
  if (stroke !== null && last?.stroke === stroke) {
    last.money += money;
    last.month = city.month;
    last.reverts.push(revert);
    return;
  }
  steps.push({ stroke, month: city.month, money, reverts: [revert] });
  if (steps.length > UNDO.maxSteps) steps.shift();
}

/** Was undo() zurücknähme: { count, money } oder null (nichts da oder zu lange her). */
export function undoInfo(city) {
  const step = histories.get(city)?.at(-1);
  if (!step || city.month - step.month > UNDO.maxMonths) return null;
  return { count: step.reverts.length, money: step.money };
}

/**
 * Nimmt den letzten Bau- oder Abrissschritt zum vollen Preis zurück. Die Kasse
 * darf dabei ins Minus gehen. Rückgabe wie undoInfo().
 */
export function undo(city) {
  const info = undoInfo(city);
  if (!info) return null;
  for (const revert of histories.get(city).pop().reverts.reverse()) revert();
  city.money = Math.min(ECONOMY.maxValue, city.money + info.money);
  return info;
}

// ---------------------------------------------------------------------------
// Missionen

export const isFree = (city) => city?.levelId === FREE_LEVEL_ID;

/** Stadt des freien Spiels (free = true) oder der Mission, offen oder abgelegt; sonst null. */
export const cityOf = (state, free) =>
  [state.city, state.parked].find((c) => c && isFree(c) === free) ?? null;

/** Tauscht offene und abgelegte Stadt. false ohne abgelegte Stadt. */
export function switchCity(state) {
  if (!state.parked) return false;
  [state.city, state.parked] = [state.parked, state.city];
  return true;
}

/**
 * level: { id, size, terrain, money?, safe?, peaceful? } aus levels.js; safe = ohne Brände, Gefahren
 * und Überfälle (Einführung), peaceful = nur ohne Überfälle; freies Spiel hat die id
 * FREE_LEVEL_ID. settings: Regler, sonst die zuletzt gewählten. Ersetzt die Stadt
 * derselben Art; die andere (Mission oder freies Spiel) bleibt abgelegt erhalten.
 */
export function startLevel(state, level, settings = state.prefs.city) {
  const free = level?.id === FREE_LEVEL_ID;
  if (state.city && isFree(state.city) !== free) state.parked = state.city;
  const rules = createSettings(settings);
  state.prefs.city = { ...rules };
  if (level?.safe === true) Object.assign(rules, { hazards: 'off', dangers: 'off', raids: 'off' });
  if (level?.peaceful === true) rules.raids = 'off';
  const size = int(level?.size, MAP.defaultSize, MAP.minSize, MAP.maxSize);
  state.city = {
    levelId: String(level?.id ?? FREE_LEVEL_ID),
    money: Math.round(num(level?.money, ECONOMY.startMoney) * rules.startMoney),
    month: 0,
    monthProgress: 0,
    won: false,
    nextId: 1,
    map: { size, terrain: cleanTerrain(level?.terrain, size) },
    stock: Object.fromEntries(Object.keys(GOODS).map((k) => [k, 0])),
    trade: Object.fromEntries(Object.keys(GOODS).map((k) => [k, 'none'])),
    settings: rules,
    seed: Math.floor(Math.random() * MAX_SEED),
    nextEvent: 0,
    events: [],
    raids: { next: 0, coming: null, repelled: 0 },
    rank: 0,
    offerHazards: false,
    offerDangers: false,
    buildings: [],
  };
  return state.city;
}

/** Merkt den Sieg und die beste Monatszahl. Die Stadt bleibt zum Weiterbauen. */
export function recordVictory(state) {
  const { city } = state;
  if (!city || city.won) return false;
  city.won = true;
  const best = has(state.completed, city.levelId) ? state.completed[city.levelId] : Infinity;
  state.completed[city.levelId] = Math.min(best, city.month);
  return true;
}

// ---------------------------------------------------------------------------
// Prüfen beim Laden

/** Höchstens ein Schaden je Gebäude, der erste zählt. */
function sanitizeDamage(b) {
  const damage = {};
  for (const [id, hazard] of Object.entries(HAZARDS)) {
    if (!hazard.field) continue;
    const months = canSuffer(id, b.type) && !isDamaged(damage) ? int(b[hazard.field], 0, 0, monthsOf(hazard)) : 0;
    damage[hazard.field] = months;
  }
  return damage;
}

function sanitizeRaids(raw, month) {
  const from = isObject(raw) ? raw : {};
  const next = int(from.next, 0, 0, month + RAID_HORIZON);
  const c = from.coming;
  const valid = isObject(c) && RAIDS.sides.includes(c.from) && Number.isInteger(c.arrives)
    && c.arrives > month && c.arrives <= month + RAIDS.warnMonths;
  return {
    next,
    coming: valid ? { from: c.from, arrives: c.arrives, strength: int(c.strength, 1, 1, RAIDS.strength.max) } : null,
    repelled: int(from.repelled, 0),
  };
}

function sanitizeBuildings(raw, size) {
  const list = [];
  if (!Array.isArray(raw)) return list;
  const taken = new Set();
  const ids = new Set();
  const singles = new Set();
  let free = 1;
  for (const b of raw) {
    if (!isObject(b) || !has(BUILDINGS, b.type) || singles.has(b.type)) continue;
    const { size: s, single } = BUILDINGS[b.type];
    if (!inside(size, b.x, b.y) || !inside(size, b.x + s - 1, b.y + s - 1)) continue;
    const cells = [];
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) cells.push((b.y + dy) * size + b.x + dx);
    if (cells.some((c) => taken.has(c))) continue;
    cells.forEach((c) => taken.add(c));
    if (single) singles.add(b.type);
    let { id } = b;
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID || ids.has(id)) {
      while (ids.has(free)) free++;
      id = free;
    }
    ids.add(id);
    const levels = { house: HOUSE_LEVELS.length - 1, monument: MONUMENT_STAGES.length };
    const level = has(levels, b.type) ? int(b.level, 0, 0, levels[b.type]) : 0;
    const room = b.type === 'house' ? HOUSE_LEVELS[level].capacity : BUILDINGS[b.type].garrison;
    list.push({
      id, type: b.type, x: b.x, y: b.y, level,
      residents: int(b.residents, 0, 0, room),
      progress: num(b.progress, 0),
      ...sanitizeDamage(b),
    });
  }
  return list;
}

function sanitizeEvents(raw, month, buildings) {
  const list = [];
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!isObject(e) || !has(EVENTS, e.type) || list.some((known) => known.type === e.type)) continue;
    if (!Number.isInteger(e.until) || e.until <= month || e.until > month + EVENT_HORIZON) continue;
    const { targets } = EVENTS[e.type];
    const hit = targets && buildings.find((b) => b.id === e.target && targets.includes(b.type));
    if (targets && !hit) continue;
    list.push({ type: e.type, until: e.until, target: hit ? hit.id : null });
  }
  return list;
}

function sanitizeCity(raw) {
  if (!isObject(raw) || !isObject(raw.map) || typeof raw.levelId !== 'string') return null;
  const size = int(raw.map.size, MAP.defaultSize, MAP.minSize, MAP.maxSize);
  const buildings = sanitizeBuildings(raw.buildings, size);
  const stock = isObject(raw.stock) ? raw.stock : {};
  const trade = isObject(raw.trade) ? raw.trade : {};
  const month = int(raw.month, 0, 0);
  return {
    levelId: raw.levelId,
    money: num(raw.money, 0, -ECONOMY.maxValue),   // Schulden durch Unterhalt erlaubt
    month,
    monthProgress: num(raw.monthProgress, 0, 0, 1),
    won: raw.won === true,
    nextId: buildings.reduce((max, b) => Math.max(max, b.id + 1),
      Number.isInteger(raw.nextId) && raw.nextId >= 1 && raw.nextId <= MAX_ID ? raw.nextId : 1),
    map: { size, terrain: cleanTerrain(raw.map.terrain, size) },
    stock: Object.fromEntries(Object.keys(GOODS).map((k) => [k, num(stock[k], 0)])),
    trade: Object.fromEntries(Object.keys(GOODS)
      .map((k) => [k, TRADE_MODES.includes(trade[k]) ? trade[k] : 'none'])),
    settings: createSettings(raw.settings),
    seed: int(raw.seed, 1, 0, MAX_SEED - 1),
    nextEvent: int(raw.nextEvent, 0, 0, month + EVENT_HORIZON),
    events: sanitizeEvents(raw.events, month, buildings),
    raids: sanitizeRaids(raw.raids, month),
    rank: int(raw.rank, 0, 0, RANKS.length - 1),
    offerHazards: raw.offerHazards === true,
    offerDangers: raw.offerDangers === true,
    buildings,
  };
}

/** Baut aus beliebigen Daten einen gültigen Zustand. Wirft nie. */
export function sanitizeState(raw, now = Date.now()) {
  const state = createDefaultState(now);
  if (!isObject(raw)) return state;
  state.lastSavedAt = num(raw.lastSavedAt, now, 0, Number.MAX_SAFE_INTEGER);
  state.speed = TIME.speeds.includes(raw.speed) ? raw.speed : 1;
  if (isObject(raw.completed)) {
    state.completed = Object.fromEntries(Object.entries(raw.completed)
      .filter(([, m]) => Number.isFinite(m) && m >= 0));
  }
  if (isObject(raw.prefs)) {
    state.prefs.sound = raw.prefs.sound !== false;
    state.prefs.guide = raw.prefs.guide !== false;
    state.prefs.city = createSettings(raw.prefs.city);
  }
  state.city = sanitizeCity(raw.city);
  state.parked = sanitizeCity(raw.parked);
  // Je Art nur eine Stadt; die offene geht vor.
  if (state.city && state.parked && isFree(state.city) === isFree(state.parked)) state.parked = null;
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
    const state = sanitizeState(raw, now);
    // Eine vorhandene, aber unlesbare Stadt nicht stillschweigend verlieren.
    const lost = (raw.city != null && !state.city) || (raw.parked != null && !state.parked);
    if (lost) backup(storage, text);
    return { state, status: lost ? 'corrupt' : status };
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
