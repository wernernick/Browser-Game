// NODEFLOW // INFINITE – Endlos-Ausbau: Sektor-Regeln, Forschung, Kernel-Formel.
// Nur reine Funktionen: kein DOM, kein Spielzustand, keine Änderung an Daten.
//
// Nutzung
//   sectorSpec(n, ids)     Regeln und Preise von Sektor n (n >= 2), deterministisch.
//                          ids: beim Kauf gespeicherte Module; gekaufte Sektoren
//                          über sectorRules() aus state.js abfragen.
//   researchCost(id, lvl)  Preis der nächsten Stufe oder null (Deckel erreicht)
//   researchBonuses(lvls)  { incomeMultiplier, speedMultiplier, offlineCapSeconds }
//   kernelTotal(lifetime)  insgesamt verdiente Kernels
// Im Sektor gilt: Baukosten × priceFactor, Ertrag × yieldFactor, Gesperrtes ist
// nicht bebaubar. Sources: Rate × sourceRate, Paketwert × sourceValue.

import {
  ECONOMY, NODE_TYPES, PRESTIGE, SECTORS, SECTOR_MODULES, RESEARCH, KERNEL_SOFTCAP,
  AMPLIFIER_LIMIT,
} from './config.js';

const clamp = (v) => Math.min(ECONOMY.maxValue, v);

/** Kleiner deterministischer Zufall (mulberry32). */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isConnected(size, blocked) {
  const free = size * size - blocked.size;
  let start = 0;
  while (blocked.has(start)) start++;
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const i = queue.pop();
    const x = i % size;
    const next = [x > 0 ? i - 1 : -1, x < size - 1 ? i + 1 : -1, i - size, i + size];
    for (const j of next) {
      if (j < 0 || j >= size * size || seen.has(j) || blocked.has(j)) continue;
      seen.add(j);
      queue.push(j);
    }
  }
  return seen.size === free;
}

/** `count` gesperrte Felder; die freien bleiben zusammenhängend. */
function blockedCells(size, count, seed) {
  const next = random(seed);
  const blocked = new Set();
  for (let tries = 0; blocked.size < count && tries < 1000; tries++) {
    const i = Math.floor(next() * size * size);
    if (blocked.has(i)) continue;
    blocked.add(i);
    if (!isConnected(size, blocked)) blocked.delete(i);
  }
  return [...blocked].sort((a, b) => a - b).map((i) => ({ x: i % size, y: Math.floor(i / size) }));
}

/**
 * Module von Sektor n: erst jedes einzeln, danach Paare verschiedener Module,
 * deren Zusammenstellung sich von Runde zu Runde verschiebt.
 */
function modulesOf(n) {
  const count = SECTOR_MODULES.length;
  const i = n - 2;
  const first = SECTOR_MODULES[i % count];
  if (i < count) return [first];
  const offset = 1 + (Math.floor(i / count) - 1) % (count - 1);
  return [first, SECTOR_MODULES[(i % count + offset) % count]];
}

/** Wie ertragreich die Regeln eines Sektors sind, 1 = Referenzsektor. */
function strength({ freeCells, sourceRate, sourceValue, amplifierLimit, banned }) {
  const ref = SECTORS.balance;
  return sourceRate * sourceValue
    * (freeCells / ref.freeCells)
    * ref.perAmp ** (amplifierLimit - ref.ampLimit)
    * (banned.includes('overclocker') ? ref.noOverclocker : 1)
    * (banned.includes('merger') ? ref.noMerger : 1);
}

/** Module zu gespeicherten ids, oder null wenn die Liste nicht (mehr) passt. */
function modulesById(ids) {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 2) return null;
  const modules = ids.map((id) => SECTOR_MODULES.find((m) => m.id === id));
  return modules.every(Boolean) && new Set(ids).size === ids.length ? modules : null;
}

export function sectorSpec(n, ids) {
  if (!Number.isInteger(n) || n < 2) return null;
  const modules = modulesById(ids) ?? modulesOf(n);
  const size = Math.max(...modules.map((m) => m.size));
  const product = (key) => modules.reduce((v, m) => v * (m[key] ?? 1), 1);
  const limits = modules.filter((m) => m.ampLimit !== undefined).map((m) => m.ampLimit);
  const blocked = Math.max(0, ...modules.map((m) => m.blocked ?? 0));
  const step = n - 2;
  const scale = (base, growth) => clamp(base * growth ** step);
  const name = SECTORS.names[(n - 1) % SECTORS.names.length];
  const round = Math.floor((n - 1) / SECTORS.names.length);
  const rules = {
    size,
    blocked: blockedCells(size, blocked, n),
    banned: [...new Set(modules.flatMap((m) => m.banned ?? []))].filter((t) => Object.hasOwn(NODE_TYPES, t)),
    sourceRate: product('sourceRate'),
    sourceValue: product('sourceValue'),
    amplifierLimit: limits.length ? Math.min(...limits) : size - AMPLIFIER_LIMIT.offset,
  };
  const power = strength({ ...rules, freeCells: size * size - rules.blocked.length });
  return {
    n,
    name: round ? `Sektor ${name} ${round + 1}` : `Sektor ${name}`,
    modules: modules.map(({ id, name: title, description }) => ({ id, name: title, description })),
    ...rules,
    unlockCost: scale(SECTORS.unlockCost, SECTORS.unlockGrowth),
    yieldFactor: clamp(scale(SECTORS.yieldFactor, SECTORS.yieldGrowth) / power),
    priceFactor: scale(SECTORS.priceFactor, SECTORS.priceGrowth),
  };
}

export function researchCost(id, level) {
  const def = Object.hasOwn(RESEARCH, id) ? RESEARCH[id] : null;
  if (!def || (def.maxLevel !== null && level >= def.maxLevel)) return null;
  return Math.floor(clamp(def.cost * def.growth ** level));
}

export function researchBonuses(levels = {}) {
  const total = (id) => {
    const level = Number.isFinite(levels[id]) ? Math.max(0, Math.floor(levels[id])) : 0;
    const { maxLevel, perLevel } = RESEARCH[id];
    return Math.min(level, maxLevel ?? level) * perLevel;
  };
  return {
    incomeMultiplier: 1 + total('yield'),
    speedMultiplier: 1 + total('speed'),
    offlineCapSeconds: total('offline'),      // zusätzlich zum bisherigen Deckel
  };
}

/**
 * Wie bisher baseKernels × (lifetime / threshold)^exponent, ab dem Softcap
 * flacher, damit die Sektor-Erträge den Multiplikator nicht sprengen.
 */
export function kernelTotal(lifetimeCredits) {
  if (!(lifetimeCredits > 0)) return 0;
  const ratio = lifetimeCredits / PRESTIGE.threshold;
  const { ratio: cap, exponent } = KERNEL_SOFTCAP;
  const capped = Math.min(ratio, cap) ** PRESTIGE.exponent;
  const beyond = ratio > cap ? (ratio / cap) ** exponent : 1;
  return Math.floor(PRESTIGE.baseKernels * capped * beyond);
}
