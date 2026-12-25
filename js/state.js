// NODEFLOW // INFINITE – Spielzustand, Persistenz, Offline-Ertrag, Prestige.
// Kein DOM-Zugriff. Alle Zeitstempel in Millisekunden (Date.now()).
// Fliegende Pakete sind flüchtig: sie gehören der Engine und werden nicht gespeichert.

import {
  GRID, ECONOMY, NODE_TYPES, AMPLIFIER_MODES, OFFLINE, PRESTIGE,
  META_UPGRADES, REWARD_TYPES, CONTRACTS,
} from './config.js';
import { createCasino, sanitizeCasino } from './casino.js';

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'nodeflow-infinite-save';
export const BACKUP_KEY = 'nodeflow-infinite-backup';

/**
 * Migrationen: MIGRATIONS[n] hebt einen Spielstand von Version n auf n+1.
 * Noch leer, da Version 1 die erste ist.
 */
const MIGRATIONS = {};

// ---------------------------------------------------------------------------
// Zustand erzeugen und prüfen

export function createDefaultState(now = Date.now()) {
  return {
    version: SAVE_VERSION,
    createdAt: now,
    lastSavedAt: now,
    credits: ECONOMY.startCredits,
    grid: { size: GRID.startSize, nodes: [] },   // nodes: {x, y, type, dir, level, mode?}
    unlockedModes: ['x2'],
    kernels: 0,                                  // ausgebbar
    meta: Object.fromEntries(Object.keys(META_UPGRADES).map((k) => [k, 0])),
    contracts: {
      completed: {},                             // id -> Anzahl
      bonuses: Object.fromEntries(Object.keys(REWARD_TYPES).map((k) => [k, 0])),
      offers: [],                                // Instanzen aus contracts.js
      nextOfferAt: now,
    },
    casino: createCasino(),                      // Chips und laufende Runde, siehe casino.js
    stats: {
      runCredits: 0,
      lifetimeCredits: 0,
      totalKernels: 0,                           // je verdient, bestimmt den Multiplikator
      reboots: 0,
      incomeRate: 0,                             // CR/s laut Engine, Basis für Offline
    },
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);

/** Endliche Zahl in [min, max], sonst fallback. */
function num(v, fallback, min = 0, max = ECONOMY.maxValue) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
const int = (v, fallback, min, max) => Math.floor(num(v, fallback, min, max));

function sanitizeNodes(raw, size, unlockedModes) {
  if (!Array.isArray(raw)) return [];
  const taken = new Set();
  const nodes = [];
  for (const n of raw) {
    if (!isObject(n) || !has(NODE_TYPES, n.type)) continue;
    const { x, y } = n;
    if (!Number.isInteger(x) || !Number.isInteger(y)) continue;
    if (x < 0 || y < 0 || x >= size || y >= size || taken.has(`${x},${y}`)) continue;
    taken.add(`${x},${y}`);
    const node = {
      x, y, type: n.type,
      dir: int(n.dir, 0, 0, 3),
      level: int(n.level, 1, 1, NODE_TYPES[n.type].maxLevel),
    };
    if (n.type === 'amplifier') node.mode = unlockedModes.includes(n.mode) ? n.mode : 'x2';
    nodes.push(node);
  }
  return nodes;
}

/**
 * Baut aus beliebigen Daten einen gültigen Zustand. Ungültige Felder fallen
 * einzeln auf den Standardwert zurück. Wirft nie.
 */
export function sanitizeState(raw, now = Date.now()) {
  const state = createDefaultState(now);
  if (!isObject(raw)) return state;

  state.createdAt = num(raw.createdAt, now);
  state.lastSavedAt = num(raw.lastSavedAt, now);
  state.credits = num(raw.credits, state.credits);
  state.kernels = int(raw.kernels, 0);

  if (Array.isArray(raw.unlockedModes)) {
    state.unlockedModes = Object.keys(AMPLIFIER_MODES)
      .filter((m) => m === 'x2' || raw.unlockedModes.includes(m));
  }
  if (isObject(raw.grid)) {
    state.grid.size = int(raw.grid.size, GRID.startSize, GRID.startSize, GRID.maxSize);
    state.grid.nodes = sanitizeNodes(raw.grid.nodes, state.grid.size, state.unlockedModes);
  }
  if (isObject(raw.meta)) {
    for (const [id, def] of Object.entries(META_UPGRADES)) {
      state.meta[id] = int(raw.meta[id], 0, 0, def.maxLevel);
    }
  }
  if (isObject(raw.contracts)) {
    const c = raw.contracts;
    if (isObject(c.completed)) {
      state.contracts.completed = Object.fromEntries(
        Object.entries(c.completed)
          .map(([id, n]) => [id, int(n, 0, 0)])
          .filter(([, n]) => n > 0),
      );
    }
    if (isObject(c.bonuses)) {
      for (const [type, def] of Object.entries(REWARD_TYPES)) {
        state.contracts.bonuses[type] = num(c.bonuses[type], 0, 0, def.max);
      }
    }
    if (Array.isArray(c.offers)) {
      // Nur Grundform; die inhaltliche Prüfung macht contracts.js.
      state.contracts.offers = c.offers
        .filter((o) => isObject(o) && typeof o.id === 'string')
        .slice(0, CONTRACTS.maxOffers);
    }
    state.contracts.nextOfferAt = num(c.nextOfferAt, now, 0, now + CONTRACTS.cooldownSeconds * 1000);
  }
  state.casino = sanitizeCasino(raw.casino);     // fehlt in älteren Spielständen
  if (isObject(raw.stats)) {
    for (const key of Object.keys(state.stats)) state.stats[key] = num(raw.stats[key], 0);
    state.stats.totalKernels = Math.floor(state.stats.totalKernels);
    state.stats.reboots = Math.floor(state.stats.reboots);
  }
  return state;
}

// ---------------------------------------------------------------------------
// Persistenz

/** localStorage kann schon beim Zugriff werfen (privater Modus, blockierte Cookies). */
function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function backup(storage, text) {
  try { storage.setItem(BACKUP_KEY, text); } catch { /* Speicher voll: ignorieren */ }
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
    // Ein gültiger Stand hat immer Version und Grid; alles andere gilt als beschädigt.
    if (!isObject(raw) || !Number.isInteger(raw.version) || raw.version < 1 || !isObject(raw.grid)) {
      backup(storage, text);
      return fresh('corrupt');
    }
    if (raw.version > SAVE_VERSION) {
      backup(storage, text);
      return { state: sanitizeState(raw, now), status: 'newer' };
    }
    while (raw.version < SAVE_VERSION) {
      const migrate = MIGRATIONS[raw.version];
      if (!migrate) throw new Error('Keine Migration vorhanden');
      raw = { ...migrate(raw), version: raw.version + 1 };
    }
    return { state: sanitizeState(raw, now), status: 'loaded' };
  } catch {
    backup(storage, text);
    return fresh('corrupt');
  }
}

/** Speichert und setzt lastSavedAt. Gibt false zurück, wenn das nicht ging. */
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

// ---------------------------------------------------------------------------
// Boni

/** Einzige Quelle für alle Multiplikatoren – Engine und UI lesen nur hier. */
export function getBonuses(state) {
  const meta = (id) => state.meta[id] * META_UPGRADES[id].perLevel;
  const contract = state.contracts.bonuses;
  return {
    incomeMultiplier:
      (1 + state.stats.totalKernels * PRESTIGE.multiplierPerKernel) *
      (1 + meta('income')) * (1 + contract.income),
    speedMultiplier: (1 + meta('speed')) * (1 + contract.speed),
    costMultiplier: 1 - contract.discount,
    offlineEfficiency: Math.min(OFFLINE.maxEfficiency,
      OFFLINE.efficiency + meta('daemon') + contract.offline),
    offlineCapSeconds: Math.min(OFFLINE.maxCapSeconds, OFFLINE.capSeconds + meta('offline')),
    startCredits: ECONOMY.startCredits + meta('seed'),
  };
}

// ---------------------------------------------------------------------------
// Wirtschaft und Grid-Aktionen (Hauptfabrik)

/** Gutschrift. Der Aufrufer (Engine) wendet incomeMultiplier vorher selbst an. */
export function earnCredits(state, amount) {
  if (!(amount > 0)) return;
  const add = (v) => Math.min(ECONOMY.maxValue, v + amount);
  state.credits = add(state.credits);
  state.stats.runCredits = add(state.stats.runCredits);
  state.stats.lifetimeCredits = add(state.stats.lifetimeCredits);
}

function spend(state, cost) {
  if (state.credits < cost) return false;
  state.credits -= cost;
  return true;
}

export const getNode = (state, x, y) =>
  state.grid.nodes.find((n) => n.x === x && n.y === y) ?? null;

const countType = (state, type) => state.grid.nodes.filter((n) => n.type === type).length;

function priceAt(state, type, owned) {
  // Die erste Source und der erste Core sind gratis, damit man auch mit 0 CR
  // (z. B. alles verkauft, dann Grid erweitert) immer wieder produzieren kann.
  if (owned === 0 && (type === 'source' || type === 'core')) return 0;
  const def = NODE_TYPES[type];
  return Math.floor(def.cost * def.costGrowth ** owned * getBonuses(state).costMultiplier);
}

/** Preis des nächsten Exemplars. */
export const nodeCost = (state, type) => priceAt(state, type, countType(state, type));

export function upgradeCost(state, node) {
  const def = NODE_TYPES[node.type];
  if (node.level >= def.maxLevel) return null;
  return Math.floor(def.upgradeCost * def.upgradeGrowth ** (node.level - 1)
    * getBonuses(state).costMultiplier);
}

/** Erstattung beim Entfernen: Preis des letzten Exemplars plus Upgrades. */
export function refundValue(state, node) {
  const def = NODE_TYPES[node.type];
  let total = priceAt(state, node.type, countType(state, node.type) - 1);
  for (let lvl = 1; lvl < node.level; lvl++) {
    total += Math.floor(def.upgradeCost * def.upgradeGrowth ** (lvl - 1)
      * getBonuses(state).costMultiplier);
  }
  return Math.floor(total * ECONOMY.refundRatio);
}

export function placeNode(state, x, y, type, dir = 0, mode = 'x2') {
  const { size, nodes } = state.grid;
  if (!has(NODE_TYPES, type)) return false;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) return false;
  if (getNode(state, x, y) || !spend(state, nodeCost(state, type))) return false;
  const node = { x, y, type, dir: int(dir, 0, 0, 3), level: 1 };
  if (type === 'amplifier') node.mode = state.unlockedModes.includes(mode) ? mode : 'x2';
  nodes.push(node);
  return true;
}

export function removeNode(state, x, y) {
  const node = getNode(state, x, y);
  if (!node) return false;
  state.credits = Math.min(ECONOMY.maxValue, state.credits + refundValue(state, node));
  state.grid.nodes.splice(state.grid.nodes.indexOf(node), 1);
  return true;
}

export function rotateNode(state, x, y) {
  const node = getNode(state, x, y);
  if (!node || !NODE_TYPES[node.type].rotatable) return false;
  node.dir = (node.dir + 1) % 4;
  return true;
}

export function upgradeNode(state, x, y) {
  const node = getNode(state, x, y);
  if (!node) return false;
  const cost = upgradeCost(state, node);
  if (cost === null || !spend(state, cost)) return false;
  node.level += 1;
  return true;
}

export function unlockMode(state, mode) {
  if (!has(AMPLIFIER_MODES, mode) || state.unlockedModes.includes(mode)) return false;
  if (!spend(state, AMPLIFIER_MODES[mode].unlockCost)) return false;
  state.unlockedModes.push(mode);
  return true;
}

export function setMode(state, x, y, mode) {
  const node = getNode(state, x, y);
  if (node?.type !== 'amplifier' || !state.unlockedModes.includes(mode)) return false;
  node.mode = mode;
  return true;
}

export function expansionCost(state) {
  return GRID.expansionCost[state.grid.size + 1] ?? null;
}

/** Erweitert nach rechts und unten; vorhandene Koordinaten bleiben gültig. */
export function expandGrid(state) {
  const cost = expansionCost(state);
  if (cost === null || state.grid.size >= GRID.maxSize || !spend(state, cost)) return false;
  state.grid.size += 1;
  return true;
}

/** Verbucht den Reward eines gelösten Contracts und startet ggf. den Cooldown. */
export function completeContract(state, contract, now = Date.now()) {
  const c = state.contracts;
  const index = c.offers.findIndex((o) => o.id === contract?.id);
  if (index === -1) return false;             // verhindert doppeltes Einlösen
  const [offer] = c.offers.splice(index, 1);
  const { type, amount } = offer.reward ?? {};
  if (has(REWARD_TYPES, type)) {
    c.bonuses[type] = Math.min(REWARD_TYPES[type].max, c.bonuses[type] + num(amount, 0));
  }
  c.completed[offer.id] = (has(c.completed, offer.id) ? c.completed[offer.id] : 0) + 1;
  c.nextOfferAt = now + CONTRACTS.cooldownSeconds * 1000;
  return true;
}

// ---------------------------------------------------------------------------
// Offline-Ertrag

/**
 * Berechnet den Ertrag seit lastSavedAt, ohne den Zustand zu ändern.
 * Zurückgestellte Uhr ergibt 0.
 */
export function computeOffline(state, now = Date.now()) {
  const { offlineEfficiency, offlineCapSeconds } = getBonuses(state);
  const elapsedSeconds = Math.max(0, (now - state.lastSavedAt) / 1000) || 0;
  const countedSeconds = Math.min(elapsedSeconds, offlineCapSeconds);
  const earned = Math.min(ECONOMY.maxValue,
    Math.floor(state.stats.incomeRate * countedSeconds * offlineEfficiency));
  return {
    elapsedSeconds,
    countedSeconds,
    capped: elapsedSeconds > offlineCapSeconds,
    efficiency: offlineEfficiency,
    earned,
    show: elapsedSeconds >= OFFLINE.minReportSeconds && earned > 0,
  };
}

/**
 * Schreibt den Offline-Ertrag gut und setzt lastSavedAt, damit er nur einmal
 * zählt. Direkt danach saveState() aufrufen.
 */
export function applyOffline(state, now = Date.now()) {
  const report = computeOffline(state, now);
  earnCredits(state, report.earned);
  state.lastSavedAt = now;
  return report;
}

// ---------------------------------------------------------------------------
// Prestige (System-Reboot)

/**
 * Kernels, die ein Reboot jetzt bringt:
 *   floor(baseKernels × (lifetimeCredits / threshold) ^ exponent) − bereits verdiente
 * Erst ab `threshold` Credits im laufenden Durchgang. Die Lifetime-Basis
 * verhindert, dass viele Mini-Reboots sich lohnen.
 */
export function kernelGain(state) {
  if (state.stats.runCredits < PRESTIGE.threshold) return 0;
  const total = Math.floor(
    PRESTIGE.baseKernels * (state.stats.lifetimeCredits / PRESTIGE.threshold) ** PRESTIGE.exponent);
  return Math.max(0, total - state.stats.totalKernels);
}

export const canPrestige = (state) => kernelGain(state) > 0;

/**
 * Liefert den Zustand nach dem Reboot (null, wenn nicht möglich). Fabrik,
 * Credits, Grid, Modi und Casino-Chips werden zurückgesetzt; Kernels, Meta-Upgrades,
 * Contracts und Lifetime-Statistik bleiben. Die Engine muss danach neu
 * aufgesetzt werden, damit keine alten Pakete weiterfliegen.
 */
export function performPrestige(state, now = Date.now()) {
  const gain = kernelGain(state);
  if (gain <= 0) return null;
  const next = createDefaultState(now);
  next.createdAt = state.createdAt;
  next.kernels = state.kernels + gain;
  next.meta = { ...state.meta };
  next.contracts = structuredClone(state.contracts);
  next.stats.lifetimeCredits = state.stats.lifetimeCredits;
  next.stats.totalKernels = state.stats.totalKernels + gain;
  next.stats.reboots = state.stats.reboots + 1;
  next.credits = getBonuses(next).startCredits;
  return next;
}

export function metaUpgradeCost(state, id) {
  const def = META_UPGRADES[id];
  if (!def || state.meta[id] >= def.maxLevel) return null;
  return Math.floor(def.cost * def.growth ** state.meta[id]);
}

export function buyMetaUpgrade(state, id) {
  const cost = has(META_UPGRADES, id) ? metaUpgradeCost(state, id) : null;
  if (cost === null || state.kernels < cost) return false;
  state.kernels -= cost;
  state.meta[id] += 1;
  return true;
}
