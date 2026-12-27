// NODEFLOW // INFINITE – Simulations-Engine.
// Kein DOM-Zugriff. Hauptfabrik, Sektoren und Contract-Test-Grid nutzen dieselbe
// Klasse `Simulation`; die Fabrik ergänzt Sektor-Regeln, Boni und Gutschrift.
//
// Regeln
// - Ein Paket fliegt von Zellmitte zu Zellmitte. Erst bei der Ankunft wird die
//   Zielzelle ausgewertet; Bauen, Drehen und Entfernen ist daher jederzeit
//   erlaubt. Fehlt dort ein passender Eingang, verfällt das Paket ('lost').
// - Kein Paket betritt eine Zelle zweimal. Leitungskreise enden dadurch von
//   selbst und können keine Werte aufschaukeln.
// - Bus: nur ein Zubringer (Vorrang: hinten, links, rechts). Ströme vereinen
//   kann nur der Merger.
// - Splitter: abwechselnd auf beide Ausgänge. Ist nur einer angeschlossen,
//   geht alles dorthin.
// - Overclocker: +x % auf die Rate angrenzender Sources und auf das Tempo, mit
//   dem Pakete angrenzende Nodes verlassen.
// - In der Hauptfabrik wirkt je Paket nur eine begrenzte Zahl Amplifier
//   (amplifierLimit), sonst wächst der Ertrag entlang einer Leitung ungebremst.
// - `packet.count` > 1 ist ein Bündel gleicher Pakete. Bündel entstehen bei
//   hohen Raten oder am Paketlimit, damit dabei kein Ertrag verloren geht.
//
// Nutzung
//   const factory = new Factory(state);
//   const stop = startLoop((dt) => { factory.advance(dt); render(factory.sim); });
//   nach performPrestige(): factory.reset(nextState)
//   Sektoren: factory.setActive(n) wechselt die Ansicht; factory.sim ist immer die
//   Simulation des sichtbaren Sektors. Nur sie läuft live, alle anderen Sektoren
//   schreiben ihren gemessenen Ertrag gut. Gekaufte Sektoren und Umbauten erkennt
//   die Engine selbst. Anzeige: factory.sectorRate(n), factory.rulesOf(n).
//   Contract: new Simulation({ grid: { size, nodes }, sourceRate }) bzw. measureGrid()

import {
  DIR_VECTORS, SIDE, GRID, SIM, ECONOMY, NODE_TYPES, AMPLIFIER_MODES, AMPLIFIER_LIMIT,
} from './config.js';
import { earnCredits, getBonuses, sectorRules } from './state.js';

export const STEP = 1 / SIM.tickRate;

const EPS = 1e-9;
const MAX_EVENTS = 256;
const MAX_RUN_SECONDS = 600;
const WINDOW_STEPS = Math.max(1, Math.round(SIM.incomeWindowSeconds * SIM.tickRate));
// Messlauf eines Sektors: einschwingen, bis auch der längste Weg gefüllt ist, dann
// zählen. In 80 s gehen die üblichen Raten (Vielfache von 0,0125/s) glatt auf.
const WARMUP_STEPS = Math.ceil(SIM.maxPacketHops / SIM.packetSpeed * SIM.tickRate);
const MEASURE_STEPS = 80 * SIM.tickRate;
const MEASURE_CHUNK = 40;                // Schritte am Stück
const MEASURE_BUDGET_MS = 3;             // Rechenzeit für Messläufe je advance()
const BUS_PRIORITY = ['back', 'left', 'right'];

/** Verstärkungen je Paket in der Hauptfabrik bei Kantenlänge `size`. */
export const amplifierLimit = (size) => Math.max(0, size - AMPLIFIER_LIMIT.offset);

const clampValue = (v) => Math.min(ECONOMY.maxValue, v);
const positive = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);
const opposite = (dir) => (dir + 2) % 4;

// ---------------------------------------------------------------------------
// Grid auswerten

const inputDirs = (cell) => cell.def.inputs.map((side) => (cell.dir + SIDE[side]) % 4);
const outputDirs = (cell) => cell.def.outputs.map((side) => (cell.dir + SIDE[side]) % 4);

/** Zustandslose Sicht auf das Grid. Ungültige Nodes werden übergangen. */
class Topology {
  constructor(grid) {
    const size = Number.isInteger(grid?.size) ? grid.size : 0;
    this.size = Math.min(GRID.maxSize, Math.max(0, size));
    this.cells = new Array(this.size * this.size).fill(null);
    this.list = [];

    for (const node of Array.isArray(grid?.nodes) ? grid.nodes : []) {
      if (!node || !Object.hasOwn(NODE_TYPES, node.type)) continue;
      const { x, y } = node;
      if (!Number.isInteger(x) || !Number.isInteger(y) || !this.inside(x, y) || this.at(x, y)) continue;
      const def = NODE_TYPES[node.type];
      const cell = {
        node, def, x, y,
        type: node.type,
        dir: Number.isInteger(node.dir) ? ((node.dir % 4) + 4) % 4 : 0,
        level: Math.min(def.maxLevel, Math.max(1, Math.floor(positive(node.level, 1)))),
        boost: 1,
        inputs: [],    // absolute Richtungen mit Eingang
        feeders: [],   // davon tatsächlich angeschlossen
        links: [],     // absolute Richtungen mit angeschlossenem Ausgang
      };
      cell.inputs = inputDirs(cell);
      this.cells[y * this.size + x] = cell;
      this.list.push(cell);
    }

    for (const cell of this.list) {
      cell.feeders = this.findFeeders(cell);
      for (const dir of cell.feeders) this.neighbor(cell, dir).links.push(opposite(dir));
      if (cell.type === 'overclocker') continue;
      for (let dir = 0; dir < 4; dir++) {
        const other = this.neighbor(cell, dir);
        if (other?.type === 'overclocker') {
          cell.boost += other.def.boost + other.def.boostPerLevel * (other.level - 1);
        }
      }
    }
    // Feste Reihenfolge der Ausgänge (front vor right), unabhängig von der Baureihenfolge.
    for (const cell of this.list) {
      cell.links = outputDirs(cell).filter((dir) => cell.links.includes(dir));
    }
  }

  inside(x, y) { return x >= 0 && y >= 0 && x < this.size && y < this.size; }

  at(x, y) { return this.inside(x, y) ? this.cells[y * this.size + x] : null; }

  neighbor(cell, dir) {
    return this.at(cell.x + DIR_VECTORS[dir].x, cell.y + DIR_VECTORS[dir].y);
  }

  /** Führt mindestens eine Leitung von einer Source bis zu einem Core? */
  hasSourceToCore() {
    const reached = new Set(this.list.filter((cell) => cell.type === 'source'));
    for (const cell of reached) {              // wächst beim Durchlaufen, je Zelle nur einmal
      if (cell.type === 'core') return true;
      for (const dir of cell.links) reached.add(this.neighbor(cell, dir));
    }
    return false;
  }

  findFeeders(cell) {
    const isFed = (dir) => {
      const other = this.neighbor(cell, dir);
      return other !== null && outputDirs(other).includes(opposite(dir));
    };
    if (cell.type !== 'bus') return cell.inputs.filter(isFed);
    return BUS_PRIORITY.map((side) => (cell.dir + SIDE[side]) % 4).filter(isFed).slice(0, 1);
  }
}

// ---------------------------------------------------------------------------
// Hilfen für den Paketfluss

/** Gleitender Durchschnitt pro Sekunde über SIM.incomeWindowSeconds. */
class RollingRate {
  constructor() { this.buckets = new Float64Array(WINDOW_STEPS); this.index = 0; }

  push(amount) {
    this.buckets[this.index] = amount;
    this.index = (this.index + 1) % WINDOW_STEPS;
  }

  /** Setzt den Durchschnitt, als wäre das ganze Fenster mit dieser Rate gelaufen. */
  fill(perSecond) { this.buckets.fill(perSecond * STEP); }

  // Jedes Mal neu summiert: laufendes Addieren/Abziehen driftet bei großen Werten.
  get perSecond() {
    let sum = 0;
    for (const v of this.buckets) sum += v;
    return clampValue(sum / (WINDOW_STEPS * STEP));
  }
}

// Besuchte Zellen als 64-Bit-Maske in zwei Integern (das Grid ist höchstens 8×8).
function markVisited(packet, x, y) {
  const bit = y * 8 + x;
  if (bit < 32) packet.seenLo |= 1 << bit;
  else packet.seenHi |= 1 << (bit - 32);
}
function hasVisited(packet, x, y) {
  const bit = y * 8 + x;
  return ((bit < 32 ? packet.seenLo >>> bit : packet.seenHi >>> (bit - 32)) & 1) === 1;
}

function amplify(value, cell) {
  const mode = Object.hasOwn(AMPLIFIER_MODES, cell.node.mode ?? '')
    ? AMPLIFIER_MODES[cell.node.mode] : AMPLIFIER_MODES.x2;
  const amount = mode.base + mode.perLevel * (cell.level - 1);
  return clampValue(mode.op === 'mul' ? value * amount : value + amount);
}

// ---------------------------------------------------------------------------
// Simulation

export class Simulation {
  /**
   * grid: { size, nodes } wie in state.grid. Die Engine liest es bei jedem
   *   advance()/run() neu und verändert es nie; Änderungen müssen nicht
   *   gemeldet werden.
   * sourceRate: ersetzt NODE_TYPES.source.rate (Contracts).
   * rateFactor, sourceValue: Faktoren auf Rate und Paketwert aller Sources (Sektoren).
   * amplifierLimit: höchste Zahl Verstärkungen je Paket (Standard: unbegrenzt).
   * recordEvents: false für reine Messläufe.
   */
  constructor({
    grid = null, sourceRate, speedMultiplier = 1, incomeMultiplier = 1,
    rateFactor = 1, sourceValue = 1, amplifierLimit: ampLimit = Infinity, recordEvents = true,
  } = {}) {
    this.rateFactor = rateFactor;
    this.sourceValue = sourceValue;
    this.amplifierLimit = ampLimit;
    this.grid = grid;
    this.sourceRate = positive(sourceRate, NODE_TYPES.source.rate);
    this.speedMultiplier = speedMultiplier;
    this.incomeMultiplier = incomeMultiplier;
    this.recordEvents = recordEvents;
    this.reset();
  }

  /** Entfernt alle Pakete und Messwerte. Das Grid bleibt. */
  reset() {
    this.packets = [];
    this.events = [];
    this.nodeState = new WeakMap();   // Node-Objekt -> { pending, balance }
    this.accumulator = 0;
    this.nextId = 1;
    this.ticks = 0;
    this.totals = { packets: 0, credits: 0, lost: 0, minValue: Infinity, maxValue: 0 };
    this.creditRate = new RollingRate();
    this.packetRate = new RollingRate();
    this.topology = new Topology(this.grid);
  }

  /** Gemittelte Ankünfte am Core je Sekunde. */
  get packetsPerSecond() { return this.packetRate.perSecond; }
  get creditsPerSecond() { return this.creditRate.perSecond; }

  /**
   * Pro Frame mit der vergangenen Zeit in Sekunden aufrufen. dt wird auf
   * SIM.maxFrameDt begrenzt; längere Pausen sind Sache der Offline-Berechnung.
   * Rückgabe: in diesem Aufruf verdiente Credits.
   */
  advance(dt) {
    this.accumulator += Math.min(SIM.maxFrameDt, positive(dt, 0));
    const steps = Math.floor(this.accumulator / STEP + EPS);
    this.accumulator = Math.max(0, this.accumulator - steps * STEP);
    return this.runSteps(steps);
  }

  /** Rechnet ohne Bildschirmtakt sofort durch (Contract-Prüfung). */
  run(seconds) {
    return this.runSteps(Math.round(Math.min(MAX_RUN_SECONDS, positive(seconds, 0)) / STEP));
  }

  runSteps(steps) {
    this.topology = new Topology(this.grid);
    let earned = 0;
    for (let i = 0; i < steps; i++) earned += this.step();
    return clampValue(earned);
  }

  step() {
    this.ticks += 1;
    this.arrived = { packets: 0, credits: 0 };
    this.movePackets();
    this.emitPackets();

    const { packets, credits } = this.arrived;
    this.totals.packets += packets;
    this.totals.credits = clampValue(this.totals.credits + credits);
    this.packetRate.push(packets);
    this.creditRate.push(credits);
    return credits;
  }

  stateOf(cell) {
    let s = this.nodeState.get(cell.node);
    if (!s) this.nodeState.set(cell.node, s = { pending: 0, balance: 0 });
    return s;
  }

  movePackets() {
    const queue = this.packets;
    this.packets = [];
    this.alive = queue.length;
    for (const packet of queue) packet.time = STEP;

    // Splitter hängen abgespaltene Pakete mit ihrer Restzeit an die Queue an.
    for (let i = 0; i < queue.length; i++) {
      const packet = queue[i];
      let flying = true;
      while (flying) {
        const needed = (1 - packet.progress) / packet.speed;
        if (needed > packet.time) {
          packet.progress += packet.time * packet.speed;
          break;
        }
        packet.time -= needed;
        packet.progress = 1;
        flying = this.arrive(packet, queue);   // endet, da keine Zelle doppelt besucht wird
      }
      if (flying) this.packets.push(packet);
      else this.alive -= 1;
    }
  }

  /** Verarbeitet die Ankunft in der Zielzelle. false = Paket ist verbraucht. */
  arrive(packet, queue) {
    const x = packet.x + DIR_VECTORS[packet.dir].x;
    const y = packet.y + DIR_VECTORS[packet.dir].y;
    const cell = this.topology.at(x, y);
    if (!cell || !cell.inputs.includes(opposite(packet.dir))) return this.lose(packet, x, y);

    if (cell.type === 'core') {
      this.deliver(packet, cell);
      return false;
    }
    packet.hops += 1;
    markVisited(packet, x, y);
    if (cell.type === 'amplifier') {
      if (packet.amps < this.amplifierLimit) {
        packet.amps += 1;
        packet.value = amplify(packet.value, cell);
        this.emitEvent('amplify', x, y, { value: packet.value });
      } else {
        this.emitEvent('saturated', x, y, { value: packet.value });
      }
    }

    const open = packet.hops >= SIM.maxPacketHops ? [] : cell.links.filter((dir) =>
      !hasVisited(packet, x + DIR_VECTORS[dir].x, y + DIR_VECTORS[dir].y));
    if (open.length === 0) return this.lose(packet, x, y);

    let dir = open[0];
    if (open.length === 2) {
      const s = this.stateOf(cell);            // balance = Pakete vorne minus rechts
      let first = Math.min(packet.count, Math.max(0, Math.ceil((packet.count - s.balance) / 2)));
      if (first > 0 && first < packet.count) {
        if (this.alive < SIM.maxPackets) {
          const part = { ...packet, id: this.nextId++, count: packet.count - first };
          this.launch(part, cell, open[1]);
          queue.push(part);
          this.alive += 1;
          s.balance += 2 * first - packet.count;
          packet.count = first;
          this.launch(packet, cell, open[0]);
          return true;
        }
        // Am Limit bleibt das Bündel ganz; die Bilanz gleicht es später aus.
        first = s.balance <= 0 ? packet.count : 0;
      }
      s.balance += 2 * first - packet.count;
      if (first === 0) dir = open[1];
    }
    this.launch(packet, cell, dir);
    return true;
  }

  /** Schickt ein Paket von `cell` aus in Richtung `dir` auf den Weg. */
  launch(packet, cell, dir) {
    packet.x = cell.x;
    packet.y = cell.y;
    packet.dir = dir;
    packet.progress = 0;
    packet.speed = SIM.packetSpeed * positive(this.speedMultiplier, 1) * cell.boost;
  }

  deliver(packet, cell) {
    const value = clampValue(packet.value * (1 + cell.def.valuePerLevel * (cell.level - 1)));
    const credits = clampValue(value * packet.count * positive(this.incomeMultiplier, 1));
    this.arrived.packets += packet.count;
    this.arrived.credits = clampValue(this.arrived.credits + credits);
    this.totals.minValue = Math.min(this.totals.minValue, value);
    this.totals.maxValue = Math.max(this.totals.maxValue, value);
    this.emitEvent('deliver', cell.x, cell.y, { credits, count: packet.count });
  }

  lose(packet, x, y) {
    this.totals.lost += packet.count;
    this.emitEvent('lost', x, y, { count: packet.count });
    return false;
  }

  sourceRateOf(cell) {
    return (this.sourceRate + cell.def.ratePerLevel * (cell.level - 1))
      * this.rateFactor * cell.boost * positive(this.speedMultiplier, 1);
  }

  emitPackets() {
    const due = [];
    for (const cell of this.topology.list) {
      if (cell.type !== 'source') continue;
      const s = this.stateOf(cell);
      s.pending += this.sourceRateOf(cell) * STEP;
      // Ohne Anschluss wartet höchstens ein Paket, damit kein Schwall entsteht.
      if (cell.links.length === 0) s.pending = Math.min(1, s.pending);
      else if (s.pending + EPS >= 1) due.push({ cell, s });
    }
    // Am Paketlimit kommt der größte Rückstand zuerst; so verhungert keine Source.
    if (this.packets.length + due.length > SIM.maxPackets) due.sort((a, b) => b.s.pending - a.s.pending);
    for (const { cell, s } of due) {
      if (this.packets.length >= SIM.maxPackets) break;
      const count = Math.floor(s.pending + EPS);
      s.pending -= count;
      const packet = { id: this.nextId++, value: cell.def.value * this.sourceValue, count, hops: 0, amps: 0, time: 0, seenLo: 0, seenHi: 0 };
      markVisited(packet, cell.x, cell.y);
      this.launch(packet, cell, cell.links[0]);
      this.packets.push(packet);
      this.emitEvent('emit', cell.x, cell.y, { count });
    }
  }

  // --- Schnittstelle für die UI ---------------------------------------------

  emitEvent(type, x, y, data) {
    if (this.recordEvents && this.events.length < MAX_EVENTS) this.events.push({ type, x, y, ...data });
  }

  /**
   * Ereignisse seit dem letzten Abruf, für Pulse und Hervorhebungen:
   * 'emit' {count}, 'amplify' {value}, 'saturated' {value} (Limit erreicht, ohne
   * Wirkung), 'deliver' {credits, count}, 'lost' {count},
   * jeweils mit x, y. 'lost' kann knapp außerhalb des Grids liegen.
   */
  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }

  /**
   * Ruft fn(id, x, y, value, count) je Paket auf. x, y sind Zellkoordinaten
   * (ganzzahlig = Zellmitte), zwischen den Simulationsschritten geglättet.
   */
  forEachPacket(fn) {
    for (const p of this.packets) {
      const t = Math.min(1, p.progress + p.speed * this.accumulator);
      fn(p.id, p.x + DIR_VECTORS[p.dir].x * t, p.y + DIR_VECTORS[p.dir].y * t, p.value, p.count);
    }
  }

  /**
   * Anschlüsse eines Nodes für die Anzeige, oder null. Liest das aktuelle Grid.
   * inputs/outputs: absolute Richtungen (DIR) mit aktiver Verbindung.
   */
  nodeInfo(x, y) {
    const cell = new Topology(this.grid).at(x, y);
    if (!cell) return null;
    return {
      boost: cell.boost,
      rate: cell.type === 'source' ? this.sourceRateOf(cell) : 0,
      inputs: [...cell.feeders],
      outputs: [...cell.links],
    };
  }
}

// ---------------------------------------------------------------------------
// Hauptfabrik

/** Regeln eines Sektors. Sektor 1 ist die Hauptfabrik; ihr Limit wächst mit dem Raster. */
function rulesFor(state, n, grid) {
  if (n === 1) {
    return {
      sourceRate: 1, sourceValue: 1, yieldFactor: 1, banned: [], blocked: [],
      amplifierLimit: amplifierLimit(grid.size),
    };
  }
  return sectorRules(state, n);
}

/** Erkennt Umbauten: gleiche Signatur = gleicher Ertrag. */
const signatureOf = (grid) => `${grid.size}|${grid.nodes.map((n) =>
  `${n.x},${n.y},${n.type},${n.dir},${n.level},${n.mode ?? ''}`).join(';')}`;

/**
 * Ein Sektor der Fabrik. `base` ist sein Ertrag in CR/s ohne globale Boni; weil
 * Tempo und Ertrag linear eingehen, genügt eine Messung je Aufbau.
 */
class Sector {
  constructor(state, n, grid) {
    this.n = n;
    this.grid = grid;
    this.rules = rulesFor(state, n, grid);
    this.sim = this.createSim(true);
    this.base = null;            // null = noch unbekannt
    this.signature = null;       // Aufbau, zu dem `base` genau gemessen ist
    this.job = null;             // laufender Messlauf
    this.owed = 0;               // Ertrag-Sekunden (× Boni), solange base unbekannt ist
  }

  createSim(recordEvents) {
    const { sourceRate, sourceValue, yieldFactor, amplifierLimit: limit } = this.rules;
    return new Simulation({
      grid: this.grid, rateFactor: sourceRate, sourceValue, amplifierLimit: limit,
      incomeMultiplier: yieldFactor, recordEvents,
    });
  }

  get measured() { return this.signature !== null && this.job === null; }

  /** Übernimmt das aktuelle Raster (Sektor 1 kann wachsen). */
  sync(grid) {
    this.grid = grid;
    if (this.n === 1) this.rules.amplifierLimit = amplifierLimit(grid.size);
    this.sim.grid = grid;
    this.sim.amplifierLimit = this.rules.amplifierLimit;
  }

  /** Startet einen Messlauf, falls der Aufbau seit der letzten Messung geändert wurde. */
  checkLayout() {
    const signature = signatureOf(this.grid);
    if (signature === (this.job ? this.job.signature : this.signature)) return;
    this.job = null;
    if (signature === this.signature) return;
    if (new Topology(this.grid).hasSourceToCore()) {
      this.job = { signature, sim: this.createSim(false), steps: 0, before: 0 };
    } else {
      this.base = 0;             // kein Weg zum Core: Messung unnötig
      this.signature = signature;
      this.sim.reset();
    }
  }

  /** Rechnet ein Stück des Messlaufs. */
  measureChunk() {
    const { job } = this;
    const target = job.steps < WARMUP_STEPS ? WARMUP_STEPS : WARMUP_STEPS + MEASURE_STEPS;
    const steps = Math.min(MEASURE_CHUNK, target - job.steps);
    const earned = job.sim.runSteps(steps);
    if (job.steps >= WARMUP_STEPS) job.before += earned;
    job.steps += steps;
    if (job.steps < WARMUP_STEPS + MEASURE_STEPS) return;

    this.base = clampValue(job.before / (MEASURE_STEPS * STEP));
    this.signature = job.signature;
    // Der Messlauf ist eingeschwungen: Beim Öffnen des Sektors fließt es sofort.
    this.sim = job.sim;
    this.sim.recordEvents = true;
    this.job = null;
  }

  finishMeasuring() {
    this.checkLayout();
    while (this.job) this.measureChunk();
  }
}

/** Alle Sektoren: wendet Regeln und Boni an, schreibt Credits und incomeRate. */
export class Factory {
  constructor(state) { this.reset(state); }

  /** Nach Laden oder performPrestige() mit dem neuen Zustand aufrufen. */
  reset(state) {
    this.state = state;
    this.sectors = new Map();
    this.active = 1;
    this.nextCheck = 0;
    this.savedRest = 0;
    this.syncSectors();
    // Den sichtbaren Sektor sofort messen, die übrigen nach und nach in advance().
    // Bis dahin steht für sie der Rest der gespeicherten Rate.
    const saved = state.stats.incomeRate;
    this.setActive(1);
    this.savedRest = Math.max(0, saved - this.sectorRate(1));
  }

  /** Simulation des sichtbaren Sektors. */
  get sim() { return this.sectors.get(this.active).sim; }

  /** Regeln von Sektor n wie von sectorRules(), für Sektor 1 entsprechend; sonst null. */
  rulesOf(n = this.active) { return this.sectors.get(n)?.rules ?? null; }

  /** Ertrag von Sektor n in CR/s mit allen Boni; null, solange er noch gemessen wird. */
  sectorRate(n) {
    const sector = this.sectors.get(n);
    if (!sector) return 0;
    if (n === this.active) {
      return sector.sim.topology.hasSourceToCore() ? sector.sim.creditsPerSecond : 0;
    }
    return sector.base === null ? null : clampValue(sector.base * this.boost());
  }

  /** Macht Sektor n sichtbar. false, wenn er nicht freigeschaltet ist. */
  setActive(n) {
    this.syncSectors();
    const next = this.sectors.get(n);
    if (!next) return false;
    const previous = this.sectors.get(this.active);
    if (previous !== next) {
      // Bis zur neuen Messung gilt nach einem Umbau der zuletzt beobachtete Ertrag.
      const rate = this.sectorRate(this.active);
      previous.checkLayout();
      if (previous.job) previous.base = clampValue(rate / this.boost());
    }
    this.active = n;

    if (next.base === null) next.finishMeasuring();
    this.payOwed(next);
    next.job = null;             // ab jetzt zählt die laufende Simulation
    const { sim } = next;
    sim.accumulator = 0;
    sim.drainEvents();
    sim.runSteps(0);             // liest das aktuelle Raster ein
    sim.creditRate.fill(clampValue(next.base * this.boost()));
    return true;
  }

  /** Globale Boni als ein Faktor: Tempo erhöht Paketrate, Ertrag den Paketwert. */
  boost() {
    const { speedMultiplier, incomeMultiplier } = getBonuses(this.state);
    return clampValue(speedMultiplier * incomeMultiplier);
  }

  syncSectors() {
    const grids = [[1, this.state.grid], ...(this.state.sectors ?? []).map((s) => [s.n, s])];
    const known = new Set(grids.map(([n]) => n));
    for (const n of this.sectors.keys()) if (!known.has(n)) this.sectors.delete(n);
    for (const [n, grid] of grids) {
      if (!this.sectors.has(n)) this.sectors.set(n, new Sector(this.state, n, grid));
      this.sectors.get(n).sync(grid);
    }
    if (!this.sectors.has(this.active)) {
      this.active = 1;
      this.setActive(1);
    }
  }

  advance(dt) {
    this.syncSectors();
    const { state, sim } = this;
    const { speedMultiplier, incomeMultiplier } = getBonuses(state);
    sim.speedMultiplier = speedMultiplier;
    sim.incomeMultiplier = clampValue(incomeMultiplier * this.rulesOf().yieldFactor);
    let earned = sim.advance(dt);

    this.measureInBackground();
    const time = Math.min(SIM.maxFrameDt, positive(dt, 0));
    const boost = this.boost();
    let rate = this.sectorRate(this.active);
    let others = 0;
    let unknown = false;
    for (const sector of this.sectors.values()) {
      if (sector.n === this.active) continue;
      if (sector.base === null) {
        sector.owed += time * boost;
        unknown = true;
        continue;
      }
      const perSecond = clampValue(sector.base * boost);
      others = clampValue(others + perSecond);
      earned = clampValue(earned + perSecond * time);
    }
    earnCredits(state, earned);

    if (!unknown) this.savedRest = 0;
    rate = clampValue(rate + Math.max(others, this.savedRest));
    state.stats.incomeRate = rate;
    return earned;
  }

  /** Misst geänderte Sektoren außerhalb der Ansicht, ohne den Frame zu blockieren. */
  measureInBackground() {
    const hidden = [...this.sectors.values()].filter((s) => s.n !== this.active);
    if (hidden.length === 0) return;
    this.nextCheck = (this.nextCheck + 1) % hidden.length;
    hidden[this.nextCheck].checkLayout();

    const end = performance.now() + MEASURE_BUDGET_MS;
    for (const sector of hidden) {
      if (sector.base === null && !sector.job) sector.checkLayout();
      while (sector.job) {
        sector.measureChunk();
        if (sector.job && performance.now() >= end) return;
      }
      this.payOwed(sector);
    }
  }

  /** Schreibt nach, was ein Sektor bis zum Ende seiner ersten Messung verdient hat. */
  payOwed(sector) {
    if (sector.base === null || sector.owed === 0) return;
    earnCredits(this.state, clampValue(sector.base * sector.owed));
    sector.owed = 0;
  }
}

// ---------------------------------------------------------------------------
// Contract-Messung und Frame-Schleife

/**
 * Misst ein Grid im eingeschwungenen Zustand, ohne Boni und ohne es zu ändern.
 * rate = Pakete/Sek. am Core; minValue/maxValue = CR je Paket (0 ohne Ankunft).
 * Die Rate ist exakt, wenn rate × seconds ganzzahlig ist, sonst fehlt oder
 * überzählt je Strom höchstens ein Paket im Messfenster.
 */
export function measureGrid(grid, { sourceRate, warmup = 20, seconds = 20 } = {}) {
  const sim = new Simulation({ grid, sourceRate, recordEvents: false });
  sim.run(warmup);
  sim.totals = { packets: 0, credits: 0, lost: 0, minValue: Infinity, maxValue: 0 };
  const start = sim.ticks;
  sim.run(seconds);
  const measured = (sim.ticks - start) * STEP;
  const { packets, credits, lost, minValue, maxValue } = sim.totals;
  const perSecond = (n) => (measured > 0 ? n / measured : 0);
  return {
    rate: perSecond(packets),
    creditsPerSecond: perSecond(credits),
    lostRate: perSecond(lost),
    minValue: packets > 0 ? minValue : 0,
    maxValue,
  };
}

/** Ruft onFrame(dt in Sekunden) je Bildschirm-Frame auf. Rückgabe: Stopp-Funktion. */
export function startLoop(onFrame) {
  let last = null;
  let handle = 0;
  const frame = (now) => {
    handle = requestAnimationFrame(frame);   // zuerst, damit ein Fehler die Schleife nicht beendet
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    onFrame(dt);
  };
  handle = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(handle);
}
