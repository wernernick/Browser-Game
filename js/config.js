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

// ---------------------------------------------------------------------------
// Casino (Logik in casino.js). Gespielt wird mit Chips, 1 Chip = 1 CR.

/** Gewinnlinien: je Walze die Zeile (0 oben … 2 unten). */
const LINES_3X3 = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];
const LINES_5X3 = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
];

/**
 * comebackRate: Anteil jedes Einsatzes, der in den Comeback-Topf fließt. Der Topf
 * zahlt nur aus, was vorher hineinfloss. Deshalb bleibt `rtp` (Auszahlungsquote
 * auf lange Sicht, inkl. Topf) bei jeder Spielweise unter 1: Das Casino kann
 * keine Credits drucken. Beim Ändern von Quoten muss das so bleiben.
 */
export const CASINO = deepFreeze({
  minStake: 10,
  buyShares: [0.1, 0.25, 0.5],   // Anteil der Credits je Chip-Kauf
  comeback: {
    threshold: 0.2,              // zahlt aus, wenn die Chips unter 20 % des Höchststands fallen
    minShare: 0.05,              // … und der Topf mindestens 5 % des Höchststands enthält
  },
  maxGambles: 5,                 // Risiko-Stufen nach einem Slot-Gewinn
  roulette: { comebackRate: 0.02, rtp: 0.993 },
  blackjack: { comebackRate: 0.003, rtp: 0.99, dealerStands: 17, naturalPays: 2.5 },
});

/**
 * Slots. strips: Walzenstreifen, ein Zeichen je Symbol (SLOT_SYMBOLS), jede
 * Position ist gleich wahrscheinlich. pays[symbol][anzahl]: Auszahlung je Linie
 * in Zehnteln des Gesamteinsatzes, gezählt von links. tease: Symbole, bei denen
 * die letzte Walze langsamer ausläuft (reine Anzeige, ändert kein Ergebnis).
 */
export const SLOT_SYMBOLS = deepFreeze({
  C: { icon: 'cherry', name: 'Kirsche' },
  L: { icon: 'lemon', name: 'Zitrone' },
  P: { icon: 'plum', name: 'Pflaume' },
  B: { icon: 'bell', name: 'Glocke' },
  R: { icon: 'bar', name: 'BAR' },
  S: { icon: 'seven', name: 'Sieben' },
  0: { icon: 'zero', name: 'Bit 0' },
  1: { icon: 'one', name: 'Bit 1' },
  W: { icon: 'wave', name: 'Signal' },
  H: { icon: 'cpu', name: 'Chip' },
  Z: { icon: 'bolt', name: 'Blitz' },
  K: { icon: 'kernel', name: 'Kernel' },
  X: { icon: 'wild', name: 'Wild' },
  F: { icon: 'portal', name: 'Portal' },
  '-': { icon: 'blank', name: 'Leer' },
});

export const SLOTS = deepFreeze({
  classic: {
    name: 'Neon Classic', description: '3 Walzen, 5 Linien. Viele kleine Gewinne.',
    risk: 'niedrig', rtp: 0.95, comebackRate: 0.04,
    lines: LINES_3X3,
    strips: ['LCBSCPBRLCLRCPLBCPLCP', 'CBLCPLCPRSLPRCBLCPLBL', 'LPCLPCRBCBLPSLCLPCBPC'],
    pays: { S: { 3: 1000 }, R: { 3: 300 }, B: { 3: 105 }, P: { 3: 45 }, L: { 3: 25 }, C: { 2: 4, 3: 15 } },
    tease: 'SR',
  },
  stream: {
    name: 'Datenstrom', description: '5 Walzen, 10 Linien, Wilds und Freispiele mit ×2.',
    risk: 'mittel', rtp: 0.95, comebackRate: 0.04,
    lines: LINES_5X3,
    strips: [
      'W1H01W0HWK0H1Z01HZ01ZW10KW0F', 'HW10W1ZK1WFHW10ZWH010HZ01X10K',
      '1WKH0FXHZ0H1Z01WZ01WK0WH101W0', '0WZ1HF01Z0K1HW1KW01W0XZH1W0H1',
      'H0WHK01Z01WH01H0Z101KW01WFZW',
    ],
    pays: {
      K: { 3: 60, 4: 400, 5: 5000 }, Z: { 3: 30, 4: 150, 5: 1000 }, H: { 3: 19, 4: 75, 5: 400 },
      W: { 3: 9, 4: 30, 5: 120 }, 1: { 3: 4, 4: 12, 5: 50 }, 0: { 3: 4, 4: 12, 5: 50 },
    },
    wild: 'X',
    /** Zählt überall im Bild. Freispiele lösen keine weiteren Freispiele aus. */
    scatter: { symbol: 'F', pays: { 3: 20, 4: 100, 5: 500 }, free: { 3: 8, 4: 12, 5: 20 }, multiplier: 2 },
    tease: '',
  },
  jackpot: {
    name: 'Kernel Jackpot', description: '1 Linie, seltene Treffer, wachsender Jackpot.',
    risk: 'hoch', rtp: 0.95, comebackRate: 0.04,
    lines: [[1, 1, 1]],
    strips: ['ZH-SHZ-H-Z-RZHZ-SR-KZ-R', 'ZS-R-ZRHK-HZ-HZ-S--HZ-R', 'ZH-Z-ZSH-KSZ-HZ-RH-Z-R-'],
    pays: { K: { 3: 10000 }, S: { 3: 2000 }, R: { 3: 900 }, H: { 3: 380 }, Z: { 2: 30, 3: 150 } },
    /** Anteil jedes Einsatzes für den Jackpot-Topf; drei `symbol` zahlen ihn zusätzlich aus. */
    jackpot: { rate: 0.02, symbol: 'K' },
    tease: 'KSRHZ',
  },
});

// ---------------------------------------------------------------------------
// Endlos-Ausbau (Logik in expansions.js): Sektoren und Forschung.

/**
 * Sektor 1 ist die bisherige Fabrik und bleibt unverändert. Ab Sektor 2 läuft je
 * ein weiteres Raster parallel. Freischaltpreis, Baupreise und Ertrag wachsen
 * geometrisch: unlockCost × unlockGrowth^(n−2) usw.
 */
export const SECTORS = deepFreeze({
  unlockCost: 2e10, unlockGrowth: 6,
  yieldFactor: 130, yieldGrowth: 5,      // Faktor auf den Ertrag des Sektors (vor Ausgleich)
  priceFactor: 1000, priceGrowth: 5,     // Faktor auf Baukosten und Upgrades im Sektor
  /**
   * Ausgleich der Modulregeln, damit jeder Sektor ähnlich viel bringt: Der
   * Ertragsfaktor wird durch die Stärke seiner Regeln relativ zu dieser Referenz
   * geteilt. perAmp = Wertzuwachs je erlaubter Verstärkung.
   */
  balance: { freeCells: 36, ampLimit: 4, perAmp: 4.4, noOverclocker: 0.75, noMerger: 0.3 },
  names: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Sigma', 'Omega'],
});

/**
 * Regel-Module der Sektoren. Ein neues Modul = ein neuer Eintrag am Ende.
 * size: Kantenlänge. blocked: gesperrte Felder. sourceRate/sourceValue: Faktor.
 * ampLimit: Verstärkungen je Paket. banned: nicht baubare Node-Typen.
 */
export const SECTOR_MODULES = deepFreeze([
  { id: 'debris', name: 'Störfelder', description: 'Gesperrte Felder zwingen zu Umwegen.', size: 7, blocked: 9 },
  { id: 'voltage', name: 'Hochspannung', description: 'Halb so viele Pakete, dreifacher Grundwert.', size: 6, sourceRate: 0.5, sourceValue: 3 },
  { id: 'nomerge', name: 'Einbahnnetz', description: 'Kein Merger: jede Quelle braucht ihren eigenen Weg.', size: 6, banned: ['merger'], sourceRate: 2 },
  { id: 'heat', name: 'Hitzestau', description: 'Keine Overclocker, dafür schnellere Sources.', size: 6, banned: ['overclocker'], sourceRate: 1.5 },
  { id: 'longline', name: 'Langstrecke', description: 'Mehr Verstärkungen je Paket, aber wenig Platz.', size: 7, blocked: 12, ampLimit: 6 },
  { id: 'burst', name: 'Kurzschluss', description: 'Nur zwei Verstärkungen, dafür dreifaches Tempo.', size: 5, sourceRate: 3, ampLimit: 2 },
]);

/** Forschung: dauerhaft, bezahlt mit CR, übersteht den Reboot. maxLevel null = endlos. */
export const RESEARCH = deepFreeze({
  yield:   { name: 'Protokoll-Optimierung', description: '+10 % Ertrag in allen Sektoren', cost: 1e9, growth: 1.5, perLevel: 0.1, maxLevel: null },
  speed:   { name: 'Glasfaser',             description: '+2 % Produktionstempo',          cost: 5e9, growth: 1.8, perLevel: 0.02, maxLevel: 25 },
  offline: { name: 'Notstrom',              description: '+1 h Offline-Deckel',            cost: 2e9, growth: 2.5, perLevel: 3600, maxLevel: 12 },
});

/** Kernels wachsen ab softCapRatio × PRESTIGE.threshold nur noch mit diesem Exponenten. */
export const KERNEL_SOFTCAP = Object.freeze({ ratio: 1e4, exponent: 0.25 });
