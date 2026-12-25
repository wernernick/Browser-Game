// NODEFLOW // INFINITE – zentrale Balancing-Werte und Definitionen.
// Diese Datei enthält nur Daten: keine DOM-Zugriffe, keine Imports.

/** Richtungen im Uhrzeigersinn. y wächst nach unten. */
export const DIR = Object.freeze({ N: 0, E: 1, S: 2, W: 3 });
export const DIR_VECTORS = Object.freeze([
  Object.freeze({ x: 0, y: -1 }),
  Object.freeze({ x: 1, y: 0 }),
  Object.freeze({ x: 0, y: 1 }),
  Object.freeze({ x: -1, y: 0 }),
]);

/** Ports relativ zur Blickrichtung `dir`: absolute Seite = (dir + SIDE) % 4. */
export const SIDE = Object.freeze({ front: 0, right: 1, back: 2, left: 3 });

export const GRID = Object.freeze({
  startSize: 4,
  maxSize: 8,
  /** Preis für die Erweiterung AUF diese Kantenlänge. */
  expansionCost: Object.freeze({ 5: 2000, 6: 100000, 7: 5000000, 8: 250000000 }),
});

export const SIM = Object.freeze({
  tickRate: 20,              // feste Simulationsschritte pro Sekunde
  maxFrameDt: 0.25,          // dt-Clamping pro Frame in Sekunden
  packetSpeed: 2,            // Zellen pro Sekunde (ohne Boni)
  maxPackets: 600,           // Obergrenze gleichzeitig fliegender Pakete
  maxPacketHops: 64,         // Schutz gegen Leitungskreise
  incomeWindowSeconds: 10,   // Mittelungsfenster für CR/s (Offline-Basis)
});

export const ECONOMY = Object.freeze({
  startCredits: 100,
  refundRatio: 1,            // volle Erstattung: kein Softlock beim Umbauen
  maxValue: 1e300,
});

/**
 * Node-Definitionen.
 * cost: Preis des ersten Exemplars; jedes weitere kostet × costGrowth.
 * Ausnahme: die erste Source und der erste Core sind gratis (priceAt in state.js).
 * upgradeCost: Preis Level 1→2; danach × upgradeGrowth.
 */
export const NODE_TYPES = Object.freeze({
  source: Object.freeze({
    name: 'Source', description: 'Erzeugt kontinuierlich Datenpakete.',
    cost: 15, costGrowth: 1.6, upgradeCost: 40, upgradeGrowth: 2.2, maxLevel: 10,
    inputs: Object.freeze([]), outputs: Object.freeze(['front']), rotatable: true,
    rate: 1,                 // Pakete/Sek. auf Level 1
    ratePerLevel: 0.5,
    value: 1,                // CR je Paket
  }),
  bus: Object.freeze({
    name: 'Bus', description: 'Leitet Pakete in eine Richtung weiter.',
    cost: 2, costGrowth: 1.12, upgradeCost: 0, upgradeGrowth: 1, maxLevel: 1,
    inputs: Object.freeze(['back', 'left', 'right']), outputs: Object.freeze(['front']), rotatable: true,
  }),
  splitter: Object.freeze({
    name: 'Splitter', description: 'Verteilt Pakete abwechselnd auf zwei Ausgänge.',
    cost: 40, costGrowth: 1.5, upgradeCost: 0, upgradeGrowth: 1, maxLevel: 1,
    inputs: Object.freeze(['back']), outputs: Object.freeze(['front', 'right']), rotatable: true,
  }),
  merger: Object.freeze({
    name: 'Merger', description: 'Führt Datenströme zu einem zusammen.',
    cost: 40, costGrowth: 1.5, upgradeCost: 0, upgradeGrowth: 1, maxLevel: 1,
    inputs: Object.freeze(['back', 'left', 'right']), outputs: Object.freeze(['front']), rotatable: true,
  }),
  amplifier: Object.freeze({
    name: 'Amplifier', description: 'Erhöht den Wert durchlaufender Pakete.',
    cost: 100, costGrowth: 2.5, upgradeCost: 250, upgradeGrowth: 4, maxLevel: 5,
    inputs: Object.freeze(['back']), outputs: Object.freeze(['front']), rotatable: true,
  }),
  overclocker: Object.freeze({
    name: 'Overclocker', description: 'Beschleunigt die vier angrenzenden Nodes.',
    cost: 250, costGrowth: 2.5, upgradeCost: 400, upgradeGrowth: 3, maxLevel: 5,
    inputs: Object.freeze([]), outputs: Object.freeze([]), rotatable: false,
    boost: 0.25,             // +25 % auf Level 1; mehrere Overclocker addieren sich
    boostPerLevel: 0.1,
  }),
  core: Object.freeze({
    name: 'Core', description: 'Sammelt Pakete und schreibt Credits gut.',
    cost: 50, costGrowth: 3, upgradeCost: 500, upgradeGrowth: 4, maxLevel: 5,
    inputs: Object.freeze(['front', 'right', 'back', 'left']), outputs: Object.freeze([]), rotatable: false,
    valuePerLevel: 0.25,     // +25 % Ertrag je Level über 1
  }),
});

/**
 * Hauptfabrik: Ein Paket wird höchstens (Kantenlänge − offset) Mal verstärkt,
 * weitere Amplifier lassen es unverändert (4×4: 2, 8×8: 6). Contract-Test-Grids
 * sind unbegrenzt. Abfragen über amplifierLimit(size) aus engine.js.
 */
export const AMPLIFIER_LIMIT = Object.freeze({ offset: 2 });

/**
 * Amplifier-Betriebsarten (node.mode).
 * Effektiver Faktor bzw. Summand = base + perLevel × (level − 1).
 */
export const AMPLIFIER_MODES = Object.freeze({
  x2:  Object.freeze({ label: '×2', op: 'mul', base: 2, perLevel: 0.25, unlockCost: 0 }),
  add: Object.freeze({ label: '+X', op: 'add', base: 3, perLevel: 2,    unlockCost: 400 }),
  x3:  Object.freeze({ label: '×3', op: 'mul', base: 3, perLevel: 0.35, unlockCost: 2500 }),
});

export const OFFLINE = Object.freeze({
  efficiency: 0.5,           // Anteil der Online-Rate
  maxEfficiency: 0.9,
  capSeconds: 4 * 3600,
  maxCapSeconds: 24 * 3600,
  minReportSeconds: 60,      // darunter keine Offline-Übersicht
});

export const PRESTIGE = Object.freeze({
  threshold: 1e10,           // Credits im Lauf, ab denen ein Reboot möglich ist
  baseKernels: 5,            // Kernels insgesamt bei lifetimeCredits = threshold
  exponent: 0.5,
  multiplierPerKernel: 0.05, // zählt alle je verdienten Kernels
});

/** Meta-Upgrades, bezahlt mit Kernels. Kosten = floor(cost × growth^level). */
export const META_UPGRADES = Object.freeze({
  income:  Object.freeze({ name: 'Datenkompression', description: '+25 % Ertrag',              cost: 2, growth: 1.8, maxLevel: 20, perLevel: 0.25 }),
  speed:   Object.freeze({ name: 'Taktfrequenz',     description: '+10 % Produktionstempo',    cost: 3, growth: 2,   maxLevel: 10, perLevel: 0.1 }),
  seed:    Object.freeze({ name: 'Startkapital',     description: '+500 CR nach dem Reboot',   cost: 1, growth: 2,   maxLevel: 10, perLevel: 500 }),
  offline: Object.freeze({ name: 'Standby-Puffer',   description: '+2 h Offline-Deckel',       cost: 2, growth: 2,   maxLevel: 8,  perLevel: 7200 }),
  daemon:  Object.freeze({ name: 'Hintergrunddienst', description: '+5 % Offline-Rate',        cost: 3, growth: 2,   maxLevel: 8,  perLevel: 0.05 }),
});

/** Dauerhafte Contract-Boni (Summe aller Rewards je Art, gedeckelt). */
export const REWARD_TYPES = Object.freeze({
  income:   Object.freeze({ label: 'Ertrag',           max: 1e6 }),
  speed:    Object.freeze({ label: 'Produktionstempo', max: 1 }),
  offline:  Object.freeze({ label: 'Offline-Rate',     max: 0.25 }),
  discount: Object.freeze({ label: 'Baukosten-Rabatt', max: 0.3 }),
});

export const CONTRACTS = Object.freeze({
  maxOffers: 3,
  cooldownSeconds: 300,        // Abstand zwischen zwei neuen Aufträgen
  unlockLifetimeCredits: 250,
  curatedBeforeRepeat: 3,      // so viele kuratierte Lösungen, bis Serienaufträge kommen
  warmupSeconds: 20,           // Einschwingzeit vor der Messung
  measureSeconds: 20,          // Messfenster der Prüfung
});

/** Alle Teile einer Vorlage samt Untervorlagen einfrieren. */
function deepFreeze(value) {
  if (value !== null && typeof value === 'object') Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

const source = (x, y, dir = DIR.E) => ({ x, y, type: 'source', dir });
const core = (x, y) => ({ x, y, type: 'core', dir: DIR.N });

/**
 * Kuratierte Aufträge, jeder einmalig, in Reihenfolge ihrer Meilensteine.
 * unlockAt = Lifetime-Credits, ab denen der Auftrag angeboten werden kann.
 * goal.type: 'rate'  = Pakete/Sek. am Core (target ± tolerance),
 *            'value' = CR je Paket (jedes ankommende Paket, exakt target),
 *            'both'  = Rate wie 'rate' und zusätzlich goal.value je Paket.
 * maxNodes zählt nur selbst platzierte Nodes, nicht die in `fixed`.
 * sourceRate ersetzt im Test-Grid NODE_TYPES.source.rate.
 * amplifierModes: im Test-Grid wählbar, unabhängig von den Freischaltungen.
 */
export const CONTRACT_TEMPLATES = deepFreeze([
  {
    id: 'link-up', name: 'Erste Verbindung', unlockAt: 250,
    gridSize: 3, sourceRate: 2, maxNodes: 3, allowed: ['bus'],
    fixed: [source(0, 1), core(2, 1)],
    goal: { type: 'rate', target: 2, tolerance: 0.1 },
    reward: { type: 'income', amount: 0.05 },
  },
  {
    id: 'twin-feed', name: 'Doppelspeisung', unlockAt: 500,
    gridSize: 3, sourceRate: 2, maxNodes: 4, allowed: ['bus', 'merger'],
    fixed: [source(0, 0), source(0, 2), core(2, 1)],
    goal: { type: 'rate', target: 4, tolerance: 0.2 },
    reward: { type: 'speed', amount: 0.03 },
  },
  {
    id: 'boost-six', name: 'Signalverstärkung', unlockAt: 1000,
    gridSize: 4, sourceRate: 2, maxNodes: 4, allowed: ['bus', 'amplifier'],
    fixed: [source(0, 1), core(3, 1)],
    goal: { type: 'value', target: 6, tolerance: 0 },
    amplifierModes: ['x2', 'x3'],
    reward: { type: 'discount', amount: 0.02 },
  },
  {
    id: 'overclock', name: 'Übertaktung', unlockAt: 3000,
    gridSize: 3, sourceRate: 2, maxNodes: 2, allowed: ['bus', 'overclocker'],
    fixed: [source(0, 1), core(2, 1)],
    goal: { type: 'rate', target: 2.5, tolerance: 0.1 },
    reward: { type: 'income', amount: 0.08 },
  },
  {
    id: 'order', name: 'Reihenfolge zählt', unlockAt: 8000,
    gridSize: 3, sourceRate: 2, maxNodes: 3, allowed: ['bus', 'amplifier'],
    fixed: [source(0, 0), core(2, 2)],
    goal: { type: 'value', target: 8, tolerance: 0 },
    amplifierModes: ['x2', 'add'],
    reward: { type: 'offline', amount: 0.03 },
  },
  {
    id: 'throttle', name: 'Drossel', unlockAt: 20000,
    gridSize: 4, sourceRate: 2, maxNodes: 3, allowed: ['bus', 'splitter'],
    fixed: [source(0, 1), core(3, 1)],
    goal: { type: 'rate', target: 1, tolerance: 0.1 },
    reward: { type: 'speed', amount: 0.05 },
  },
  {
    id: 'quarter', name: 'Viertellast', unlockAt: 60000,
    gridSize: 4, sourceRate: 2, maxNodes: 4, allowed: ['bus', 'splitter'],
    fixed: [source(0, 0), core(3, 0)],
    goal: { type: 'rate', target: 0.5, tolerance: 0.1 },
    reward: { type: 'discount', amount: 0.03 },
  },
  {
    id: 'triple', name: 'Dreifachkette', unlockAt: 150000,
    gridSize: 4, sourceRate: 2, maxNodes: 5, allowed: ['bus', 'amplifier'],
    fixed: [source(0, 0), core(3, 3)],
    goal: { type: 'value', target: 24, tolerance: 0 },
    amplifierModes: ['x2', 'add', 'x3'],
    reward: { type: 'income', amount: 0.15 },
  },
  {
    id: 'mixer', name: 'Mischpult', unlockAt: 400000,
    gridSize: 4, sourceRate: 2, maxNodes: 6, allowed: ['bus', 'merger', 'amplifier'],
    fixed: [source(0, 0), source(0, 2), core(3, 3)],
    goal: { type: 'both', target: 4, tolerance: 0.2, value: 5 },
    amplifierModes: ['x2', 'add'],
    reward: { type: 'income', amount: 0.2 },
  },
]);

/**
 * Serienaufträge (endlos, contracts.js skaliert sie). Je Durchgang wechseln
 * Source-Rate, Drehung des Grids und Zielwert. rateFactor × sourceRate = Zielrate.
 * variants: Zielwerte, die nacheinander drankommen.
 */
export const CONTRACT_SERIES = deepFreeze({
  sourceRates: [2, 3, 4, 6, 8],
  families: [
    {
      name: 'Durchsatz', gridSize: 3, maxNodes: 4, allowed: ['bus', 'merger'],
      fixed: [source(0, 0), source(0, 2), core(2, 1)],
      goal: { type: 'rate', rateFactor: 2, tolerance: 0.2 },
    },
    {
      name: 'Drossel', gridSize: 4, maxNodes: 3, allowed: ['bus', 'splitter'],
      fixed: [source(0, 1), core(3, 1)],
      goal: { type: 'rate', rateFactor: 0.5, tolerance: 0.1 },
    },
    {
      name: 'Doppeltakt', gridSize: 3, maxNodes: 3, allowed: ['bus', 'overclocker'],
      fixed: [source(0, 1), core(2, 1)],
      goal: { type: 'rate', rateFactor: 1.5, tolerance: 0.1 },
    },
    {
      name: 'Wertkette', gridSize: 4, maxNodes: 5, allowed: ['bus', 'amplifier'],
      fixed: [source(0, 0), core(3, 3)],
      goal: { type: 'value' }, amplifierModes: ['x2', 'add', 'x3'],
      variants: [15, 12, 21, 18, 24, 9],
    },
    {
      name: 'Viertellast', gridSize: 4, maxNodes: 4, allowed: ['bus', 'splitter'],
      fixed: [source(0, 0), core(3, 0)],
      goal: { type: 'rate', rateFactor: 0.25, tolerance: 0.1 },
    },
    {
      name: 'Mischpult', gridSize: 4, maxNodes: 6, allowed: ['bus', 'merger', 'amplifier'],
      fixed: [source(0, 0), source(0, 2), core(3, 3)],
      goal: { type: 'both', rateFactor: 2, tolerance: 0.2 }, amplifierModes: ['x2', 'add', 'x3'],
      variants: [8, 12, 5, 9, 6],
    },
  ],
  /** Belohnungen im Wechsel; ist ein Bonus am Deckel, gibt es stattdessen Ertrag. */
  rewards: [
    { type: 'income', amount: 0.05 },
    { type: 'speed', amount: 0.02 },
    { type: 'income', amount: 0.05 },
    { type: 'discount', amount: 0.01 },
    { type: 'income', amount: 0.05 },
    { type: 'offline', amount: 0.01 },
  ],
  /** Ertrags-Belohnung wächst je vollem Durchgang aller Familien … */
  incomeGrowth: 0.01,
  /** … bis zu diesem Höchstwert. */
  incomeMax: 0.25,
});
