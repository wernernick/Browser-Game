// NODEFLOW // INFINITE – Aufträge (Contracts): Angebote, Test-Grid, Prüfung.
// Kein DOM-Zugriff. Zeitstempel in Millisekunden (Date.now()).
//
// Nutzung (UI)
//   refreshContracts(state, now)         regelmäßig aufrufen (z. B. 1×/s); true = Liste geändert
//   state.contracts.offers               aktuelle Angebote; contractStatus() für Timer/Sperre
//   const grid = createTestGrid(offer)   Test-Grid mit den festen Nodes
//   placeTestNode / removeTestNode / rotateTestNode / setTestMode (offer, grid, x, y, …)
//   createTestSimulation(offer, grid)    Live-Ansicht (engine.Simulation)
//   checkSolution(offer, grid)           prüfen ohne Folgen
//   submitContract(state, id, grid, now) prüfen und bei Erfolg Reward verbuchen
// Das Test-Grid gehört nicht zum Spielstand; es kostet keine Credits.

import {
  NODE_TYPES, AMPLIFIER_MODES, REWARD_TYPES, CONTRACTS, CONTRACT_TEMPLATES, CONTRACT_SERIES,
} from './config.js';
import { completeContract } from './state.js';
import { Simulation, measureGrid } from './engine.js';

const SERIES_ID = /^series-(\d{1,9})$/;
const GRID_SIZES = [3, 4];
const EPS = 1e-6;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const positive = (v) => Number.isFinite(v) && v > 0;
const inGrid = (size, x, y) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size;
const nodeAt = (nodes, x, y) => nodes.find((n) => n.x === x && n.y === y) ?? null;

// ---------------------------------------------------------------------------
// Angebote prüfen

function isValidGoal(goal) {
  if (!isObject(goal) || !['rate', 'value', 'both'].includes(goal.type)) return false;
  if (!positive(goal.target) || !Number.isFinite(goal.tolerance) || goal.tolerance < 0) return false;
  // Eine Toleranz ab dem Ziel würde auch ein leeres Grid bestehen lassen.
  if (goal.tolerance >= goal.target) return false;
  return goal.type !== 'both' || positive(goal.value);
}

function isValidFixed(fixed, size) {
  if (!Array.isArray(fixed)) return false;
  const taken = new Set();
  for (const n of fixed) {
    if (!isObject(n) || !has(NODE_TYPES, n.type) || !inGrid(size, n.x, n.y)) return false;
    if (!Number.isInteger(n.dir) || n.dir < 0 || n.dir > 3 || taken.has(`${n.x},${n.y}`)) return false;
    taken.add(`${n.x},${n.y}`);
  }
  return fixed.some((n) => n.type === 'source') && fixed.some((n) => n.type === 'core');
}

/** Vollständige Prüfung eines (evtl. aus dem Spielstand stammenden) Angebots. */
export function isValidOffer(offer) {
  if (!isObject(offer) || typeof offer.id !== 'string' || typeof offer.name !== 'string') return false;
  const { gridSize, maxNodes, sourceRate, allowed, amplifierModes, reward } = offer;
  if (!GRID_SIZES.includes(gridSize) || !Number.isInteger(maxNodes) || maxNodes < 1) return false;
  if (!positive(sourceRate) || !isValidGoal(offer.goal) || !isValidFixed(offer.fixed, gridSize)) return false;
  if (!Array.isArray(allowed) || allowed.length === 0 || !allowed.every((t) => has(NODE_TYPES, t))) return false;
  if (allowed.includes('amplifier')
    && !(Array.isArray(amplifierModes) && amplifierModes.length > 0
      && amplifierModes.every((m) => has(AMPLIFIER_MODES, m)))) return false;
  return isObject(reward) && has(REWARD_TYPES, reward.type) && positive(reward.amount);
}

/** Entfernt ungültige und doppelte Angebote. true, wenn etwas entfernt wurde. */
export function pruneOffers(state) {
  const seen = new Set();
  const before = state.contracts.offers.length;
  state.contracts.offers = state.contracts.offers.filter((offer) => {
    if (!isValidOffer(offer) || seen.has(offer.id)) return false;
    seen.add(offer.id);
    return true;
  }).slice(0, CONTRACTS.maxOffers);
  return state.contracts.offers.length !== before;
}

// ---------------------------------------------------------------------------
// Angebote erzeugen

function curatedOffer(template) {
  const { unlockAt, ...offer } = template;
  return structuredClone(offer);
}

/** Dreht eine feste Node `turns` × 90° im Uhrzeigersinn. Spiegeln wäre beim Splitter falsch. */
function rotate(node, size, turns) {
  let { x, y } = node;
  for (let i = 0; i < turns; i++) [x, y] = [size - 1 - y, x];
  return { x, y, type: node.type, dir: (node.dir + turns) % 4 };
}

/**
 * Serienauftrag Nummer n (0, 1, 2, …). Deterministisch; `bonuses` sorgt nur
 * dafür, dass gedeckelte Belohnungen durch Ertrag ersetzt werden.
 */
export function createSeriesOffer(n, bonuses = {}) {
  const { families, sourceRates, rewards, incomeGrowth, incomeMax } = CONTRACT_SERIES;
  const round = Math.floor(n / families.length);
  const family = families[n % families.length];
  const sourceRate = sourceRates[round % sourceRates.length];
  const turns = (round + n) % 4;

  const { type, rateFactor, tolerance = 0 } = family.goal;
  const value = family.variants?.[round % family.variants.length];
  const goal = type === 'value'
    ? { type, target: value, tolerance }
    : { type, target: rateFactor * sourceRate, tolerance, ...(type === 'both' && { value }) };

  let reward = { ...rewards[n % rewards.length] };
  if ((bonuses[reward.type] ?? 0) >= REWARD_TYPES[reward.type].max - EPS) reward = { ...rewards[0] };
  if (reward.type === 'income') {
    reward.amount = Math.min(incomeMax, Math.round((reward.amount + incomeGrowth * round) * 100) / 100);
  }

  return {
    id: `series-${n}`,
    name: `${family.name} ${round + 1}`,
    gridSize: family.gridSize,
    sourceRate,
    maxNodes: family.maxNodes,
    allowed: [...family.allowed],
    ...(family.amplifierModes && { amplifierModes: [...family.amplifierModes] }),
    fixed: family.fixed.map((node) => rotate(node, family.gridSize, turns)),
    goal,
    reward,
  };
}

function nextSeriesNumber(contracts) {
  let next = 0;
  for (const id of [...Object.keys(contracts.completed), ...contracts.offers.map((o) => o.id)]) {
    const match = SERIES_ID.exec(id);
    if (match) next = Math.max(next, Number(match[1]) + 1);
  }
  return next;
}

const isDone = (contracts, id) => Object.hasOwn(contracts.completed, id);

/** Nächstes Angebot oder null, falls erst ein Meilenstein erreicht werden muss. */
function nextOffer(state) {
  const c = state.contracts;
  const curated = CONTRACT_TEMPLATES.find((t) =>
    state.stats.lifetimeCredits >= t.unlockAt
    && !isDone(c, t.id) && !c.offers.some((o) => o.id === t.id));
  if (curated) return curatedOffer(curated);
  const solved = CONTRACT_TEMPLATES.filter((t) => isDone(c, t.id)).length;
  if (solved < CONTRACTS.curatedBeforeRepeat) return null;
  return createSeriesOffer(nextSeriesNumber(c), c.bonuses);
}

/**
 * Räumt ungültige Angebote ab und legt nach Ablauf des Cooldowns höchstens
 * ein neues an. Rückgabe: true, wenn sich die Liste geändert hat.
 */
export function refreshContracts(state, now = Date.now()) {
  let changed = pruneOffers(state);
  const c = state.contracts;
  // Zurückgestellte Uhr darf den Timer nicht über einen Cooldown hinaus verlängern.
  c.nextOfferAt = Math.min(c.nextOfferAt, now + CONTRACTS.cooldownSeconds * 1000);
  if (state.stats.lifetimeCredits < CONTRACTS.unlockLifetimeCredits) return changed;
  if (c.offers.length >= CONTRACTS.maxOffers || now < c.nextOfferAt) return changed;
  const offer = nextOffer(state);
  if (offer) {
    c.offers.push(offer);
    c.nextOfferAt = now + CONTRACTS.cooldownSeconds * 1000;
    changed = true;
  }
  return changed;
}

/**
 * Für die Anzeige. waitingFor: Lifetime-Credits des nächsten Meilensteins,
 * wenn ohne ihn kein neuer Auftrag kommt, sonst null.
 */
export function contractStatus(state, now = Date.now()) {
  const unlocked = state.stats.lifetimeCredits >= CONTRACTS.unlockLifetimeCredits;
  const full = state.contracts.offers.length >= CONTRACTS.maxOffers;
  let waitingFor = unlocked ? null : CONTRACTS.unlockLifetimeCredits;
  if (unlocked && !full && !nextOffer(state)) {
    const upcoming = CONTRACT_TEMPLATES.find((t) => t.unlockAt > state.stats.lifetimeCredits
      && !isDone(state.contracts, t.id));
    waitingFor = upcoming?.unlockAt ?? null;
  }
  return {
    unlocked,
    full,
    waitingFor,
    secondsToNext: Math.max(0, Math.ceil((state.contracts.nextOfferAt - now) / 1000)),
  };
}

// ---------------------------------------------------------------------------
// Texte

const format = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

export function describeGoal(offer) {
  const { type, target, value } = offer.goal;
  const limit = `mit max. ${offer.maxNodes} Nodes`;
  if (type === 'value') return `Jedes Paket am Core exakt ${format(target)} CR wert, ${limit}`;
  const rate = `Exakt ${format(target)} Pakete/Sek. am Core`;
  if (type === 'both') return `${rate}, je ${format(value)} CR, ${limit}`;
  return `${rate}, ${limit}`;
}

export function describeReward(reward) {
  const sign = reward.type === 'discount' ? '' : '+';
  return `${sign}${format(reward.amount * 100)} % ${REWARD_TYPES[reward.type].label}`;
}

// ---------------------------------------------------------------------------
// Test-Grid

const isFixed = (offer, x, y) => nodeAt(offer.fixed, x, y) !== null;
const testNode = ({ x, y, type, dir }) => ({ x, y, type, dir, level: 1 });

/** Neues Test-Grid mit den festen Nodes. */
export function createTestGrid(offer) {
  return { size: offer.gridSize, nodes: offer.fixed.map(testNode) };
}

/** Selbst platzierte Nodes (ohne die festen). */
export function playerNodes(offer, grid) {
  return grid.nodes.filter((n) => !isFixed(offer, n.x, n.y));
}

export function placeTestNode(offer, grid, x, y, type, dir = 0, mode) {
  if (!inGrid(offer.gridSize, x, y) || nodeAt(grid.nodes, x, y)) return false;
  if (!offer.allowed.includes(type) || playerNodes(offer, grid).length >= offer.maxNodes) return false;
  const node = testNode({ x, y, type, dir: Number.isInteger(dir) ? ((dir % 4) + 4) % 4 : 0 });
  if (type === 'amplifier') {
    node.mode = offer.amplifierModes.includes(mode) ? mode : offer.amplifierModes[0];
  }
  grid.nodes.push(node);
  return true;
}

export function removeTestNode(offer, grid, x, y) {
  const node = nodeAt(grid.nodes, x, y);
  if (!node || isFixed(offer, x, y)) return false;
  grid.nodes.splice(grid.nodes.indexOf(node), 1);
  return true;
}

export function rotateTestNode(offer, grid, x, y) {
  const node = nodeAt(grid.nodes, x, y);
  if (!node || isFixed(offer, x, y) || !NODE_TYPES[node.type].rotatable) return false;
  node.dir = (node.dir + 1) % 4;
  return true;
}

export function setTestMode(offer, grid, x, y, mode) {
  const node = nodeAt(grid.nodes, x, y);
  if (node?.type !== 'amplifier' || !offer.amplifierModes?.includes(mode)) return false;
  node.mode = mode;
  return true;
}

export function createTestSimulation(offer, grid) {
  return new Simulation({ grid, sourceRate: offer.sourceRate });
}

// ---------------------------------------------------------------------------
// Prüfung

/**
 * Regelverstöße der selbst platzierten Nodes, als deutsche Sätze.
 */
function ruleErrors(offer, placed) {
  const errors = [];
  const taken = new Set();
  if (placed.length > offer.maxNodes) errors.push(`Zu viele Nodes: ${placed.length} von ${offer.maxNodes}.`);
  for (const n of placed) {
    const key = `${n.x},${n.y}`;
    if (!inGrid(offer.gridSize, n.x, n.y) || taken.has(key)) errors.push('Ein Node liegt ungültig.');
    taken.add(key);
    if (!offer.allowed.includes(n.type)) {
      errors.push(`${NODE_TYPES[n.type]?.name ?? 'Unbekannter Node'} ist hier nicht erlaubt.`);
    } else if (n.type === 'amplifier' && !offer.amplifierModes.includes(n.mode)) {
      errors.push('Diese Amplifier-Art ist hier nicht erlaubt.');
    }
  }
  return errors;
}

/**
 * Prüft eine Lösung in frischer Simulation, ohne etwas zu ändern. Feste Nodes
 * kommen immer aus dem Angebot, alle Nodes zählen als Level 1.
 * Rückgabe: { solved, errors, used, rate, minValue, maxValue }.
 */
export function checkSolution(offer, grid) {
  const result = { solved: false, errors: [], used: 0, rate: 0, minValue: 0, maxValue: 0 };
  if (!isValidOffer(offer) || !Array.isArray(grid?.nodes) || !grid.nodes.every(isObject)) {
    result.errors.push('Auftrag oder Test-Grid ist ungültig.');
    return result;
  }
  const placed = playerNodes(offer, grid);
  result.used = placed.length;
  result.errors = ruleErrors(offer, placed);
  if (result.errors.length > 0) return result;

  const nodes = [...offer.fixed, ...placed].map((n) => ({ ...testNode(n), mode: n.mode }));
  const { rate, minValue, maxValue } = measureGrid({ size: offer.gridSize, nodes }, {
    sourceRate: offer.sourceRate,
    warmup: CONTRACTS.warmupSeconds,
    seconds: CONTRACTS.measureSeconds,
  });
  Object.assign(result, { rate, minValue, maxValue });

  const { type, target, tolerance, value } = offer.goal;
  const matches = (wanted, slack) =>
    Math.abs(minValue - wanted) <= slack + EPS && Math.abs(maxValue - wanted) <= slack + EPS;
  if (rate === 0) {
    result.errors.push('Am Core kommt kein Paket an.');
    return result;
  }
  if (type !== 'value' && Math.abs(rate - target) > tolerance + EPS) {
    result.errors.push(`Rate ${format(rate)} statt ${format(target)} Pakete/Sek.`);
  }
  const wanted = type === 'value' ? target : value;
  if (type !== 'rate' && !matches(wanted, type === 'value' ? tolerance : 0)) {
    const seen = minValue === maxValue ? format(minValue) : `${format(minValue)} bis ${format(maxValue)}`;
    result.errors.push(`Paketwert ${seen} statt ${format(wanted)} CR.`);
  }
  result.solved = result.errors.length === 0;
  return result;
}

/**
 * Prüft die Lösung zum Angebot `id` und verbucht bei Erfolg den Reward
 * (einmalig, state.completeContract). Ergebnis wie checkSolution, dazu `reward`.
 * Danach saveState() aufrufen.
 */
export function submitContract(state, id, grid, now = Date.now()) {
  const offer = state.contracts.offers.find((o) => o?.id === id);
  const result = checkSolution(offer, grid);
  result.reward = null;
  if (result.solved && completeContract(state, offer, now)) result.reward = offer.reward;
  return result;
}
