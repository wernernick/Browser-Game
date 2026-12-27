// Flipper – Physik. Rein rechnend, kein DOM. Gleicher Tisch, gleicher Startwert und
// gleiche Eingaben ergeben denselben Verlauf, unabhängig von der Bildrate.
//
// Nutzung
//   const machine = new Machine(table, difficulty, seed)   wirft bei fehlerhaftem Tisch
//   machine.addBall()                       Kugel an den Abschuss legen
//   machine.advance(dt, { left, right, plunger, nudge })   je Frame, dt in Sekunden
//   for (const e of machine.drainEvents()) …
// Eingabe
//   left, right   true, solange gedrückt
//   plunger       true lädt in PHYSICS.plunger.chargeTime auf, eine Zahl 0 bis 1 ist der
//                 gezogene Weg; false oder 0 lässt los und schießt ab
//   nudge         -1 stößt die Kugel nach links, 1 nach rechts, 0 nichts. Es zählt der
//                 Wechsel; Dauerdrücken ist ein einziger Stoß
// Befehle der Regeln
//   addBall({ auto })     nachlegen; auto schießt von selbst ab. false, wenn schon genug da sind
//   holdHole(id)          die Kugel in diesem Fangloch bleibt liegen, bis …
//   releaseHole(id)       … sie freigegeben wird
//   resetDrops(group)     Fallziele einer Gruppe aufstellen (ohne Angabe: alle)
//   clear()               alle Kugeln wegnehmen, alles auf Anfang (neue Partie)
//
// Zeichnen: balls (x, y, layer, state: ready|free|held), flippers (x, y, angle, length),
// charge (0 bis 1), isDown(id), spinTurns(id) (Umdrehungen), tilted, warnings.
//
// Ereignisse { type, id, group, ball, x, y, speed } und
//   hit       Bumper, Schleuder, Ziel, Fallziel, Rollbahn, Klappe
//   bank      das letzte Fallziel einer Gruppe ist gefallen
//   spin      eine volle Umdrehung
//   ramp      die Kugel hat eine Rampe am Ende verlassen (Linie von Ebene 1 nach 0).
//             Hinauffahren meldet nichts, Zurückrollen zählt nicht
//   caught, ejected, launched, flip, nudge { dir }, warning { count }, tilt
//   wall      kräftiger Aufprall auf Bande oder Bogen, nur für den Ton
//   drain     { left: Kugeln noch im Spiel, held: davon in Fanglöchern }
//   unstuck   eine festhängende Kugel wurde angestoßen; { moved: true }, wenn sie nach
//             mehreren Versuchen zurück an den Abschuss kam
//
// Regeln
// - Kugeln auf verschiedenen Ebenen berühren sich nicht; jedes Bauteil gilt nur auf seiner
//   Ebene. Der Rand des Feldes hält links, rechts und oben auf beiden Ebenen.
// - Tilt sperrt Flipper, Bumper und Schleudern, bis keine Kugel mehr im Spiel ist. Der
//   Abschuss geht weiter, damit nichts hängen bleibt.
// - Bumper, Schleudern und Fanglöcher streuen leicht, gesteuert vom Startwert `seed`.
// - Wer die Kugel auf einem gehobenen Flipper hält, hängt nicht fest.

import { FIELD, PHYSICS as P, PARTS, DIFFICULTIES, RULES } from './config.js';

export const STEP = 1 / P.stepRate;

const R = P.ballRadius;
const RAD = Math.PI / 180;
const CELL = 4;                    // Kantenlänge der Suchkacheln
const REST_SPEED = 8;              // sanftere Berührungen federn nicht
const WALL_SOUND = 60;
const BALL_BOUNCE = 0.9;
const SENSOR_PAUSE = 0.25;         // so lange zählt dieselbe Rollbahn oder Klappe nicht erneut
const GATE_PUSH = 0.05;            // sanftes Hinausschieben aus einer Klappe je Schritt
const AUTO_DELAY = 0.6;
const STUCK_RANGE = 2.5;           // wer in der Zeit nicht so weit kommt, hängt fest
const STUCK_TRIES = 4;             // danach zurück an den Abschuss
const STUCK_MEMORY = 20;           // so lange zählen frühere Versuche mit
const KEEP_LIMIT = 15;             // hält die letzte Kugel nicht länger fest
const SPIN = { perSpeed: 0.06, slow: 1.1, stop: 0.4, loss: 0.04 };
const SCATTER = { angle: 4 * Math.PI / 180, speed: 0.08 };
const MAX_EVENTS = 512;

const SOLID = new Set(['wall', 'arc', 'bumper', 'sling', 'target', 'drop', 'gate']);
const LINES = new Set(['wall', 'sling', 'target', 'drop', 'lane', 'spinner', 'gate', 'ramp']);

const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const isPositive = (v) => Number.isFinite(v) && v > 0;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Liste der Fehler eines Tisches, leer = in Ordnung. */
export function checkTable(table) {
  if (!Array.isArray(table?.parts)) return ['parts fehlt'];
  const problems = [];
  const ids = new Set();
  for (const [i, part] of table.parts.entries()) {
    const name = part?.id ?? `Bauteil ${i}`;
    const need = (ok, text) => { if (!ok) problems.push(`${name}: ${text}`); };
    if (!Object.hasOwn(PARTS, part?.type ?? '')) {
      problems.push(`${name}: unbekannter type`);
      continue;
    }
    need(typeof part.id === 'string' && !ids.has(part.id), 'id fehlt oder ist doppelt');
    ids.add(part.id);
    need([undefined, 0, 1].includes(part.layer), 'layer muss 0 oder 1 sein');
    if (LINES.has(part.type)) {
      need(Array.isArray(part.points) && part.points.length >= 2 && part.points.every(isPair), 'points ungültig');
    } else need(isPair(part.pos), 'pos ungültig');
    if (part.type === 'arc' || part.type === 'bumper') need(isPositive(part.radius), 'radius ungültig');
    if (part.type === 'arc') {
      need(part.to > part.from && part.to - part.from <= 360, 'from/to: im Uhrzeigersinn, to > from');
    }
    if (part.type === 'wall' || part.type === 'arc') {
      need(part.bounce === undefined || Object.hasOwn(P.bounce, part.bounce), 'bounce unbekannt');
    }
    if (part.type === 'flipper') {
      need(['left', 'right'].includes(part.side), 'side ungültig');
      need(part.length === undefined || isPositive(part.length), 'length ungültig');
      need(part.rest === undefined || Number.isFinite(part.rest), 'rest ungültig');
      need(part.swing === undefined || isPositive(part.swing), 'swing ungültig');
    }
    if (part.type === 'gate' || part.type === 'ramp') {
      need(isPair(part.dir) && Math.hypot(...part.dir) > 0, 'dir ungültig');
    }
    if (part.type === 'ramp') {
      need(part.from !== part.to && [0, 1].includes(part.from) && [0, 1].includes(part.to), 'from/to: 0 und 1');
    }
    if (part.type === 'hole') {
      need(isPair(part.eject) && Math.hypot(...part.eject) > 0, 'eject ungültig');
      need(part.hold === undefined || (Number.isFinite(part.hold) && part.hold >= 0), 'hold ungültig');
    }
  }
  if (table.parts.filter((p) => p?.type === 'plunger').length !== 1) problems.push('genau ein Abschuss nötig');
  return problems;
}

// --- Formen ------------------------------------------------------------------------

/** Nächster Punkt der Strecke zu (x, y). */
function nearestOnLine(line, x, y) {
  const t = line.len2 === 0 ? 0 : clamp(((x - line.ax) * line.dx + (y - line.ay) * line.dy) / line.len2, 0, 1);
  return [line.ax + line.dx * t, line.ay + line.dy * t];
}

function nearestOnArc(arc, x, y) {
  const angle = Math.atan2(y - arc.y, x - arc.x);
  if (inArc(arc, angle)) return [arc.x + Math.cos(angle) * arc.radius, arc.y + Math.sin(angle) * arc.radius];
  const [a, b] = arc.ends;
  return Math.hypot(x - a[0], y - a[1]) < Math.hypot(x - b[0], y - b[1]) ? a : b;
}

const TURN = 2 * Math.PI;
const inArc = (arc, angle) => (((angle - arc.from) % TURN) + TURN) % TURN <= arc.sweep;

const nearest = (shape, x, y) => (shape.kind === 'line' ? nearestOnLine(shape, x, y) : nearestOnArc(shape, x, y));

/** Kreuzt der Weg der Kugelmitte die Form? 1 oder -1 je nach Seite, sonst 0. */
function crossing(shape, x0, y0, x1, y1) {
  if (shape.kind === 'arc') {
    const before = Math.hypot(x0 - shape.x, y0 - shape.y) - shape.radius;
    const after = Math.hypot(x1 - shape.x, y1 - shape.y) - shape.radius;
    if (before > 0 === after > 0) return 0;
    if (!inArc(shape, Math.atan2(y1 - shape.y, x1 - shape.x))) return 0;
    return after > 0 ? 1 : -1;
  }
  const { ax, ay, dx, dy } = shape;
  const before = dx * (y0 - ay) - dy * (x0 - ax);
  const after = dx * (y1 - ay) - dy * (x1 - ax);
  if (before > 0 === after > 0) return 0;
  const mx = x1 - x0;
  const my = y1 - y0;
  const from = mx * (ay - y0) - my * (ax - x0);
  const to = mx * (ay + dy - y0) - my * (ax + dx - x0);
  if (from > 0 === to > 0) return 0;
  return after > 0 ? 1 : -1;
}

function shapesOf(part) {
  const base = { part, layer: part.layer ?? 0 };
  if (part.type === 'bumper') {
    return [{ ...base, kind: 'arc', x: part.pos[0], y: part.pos[1], radius: part.radius, from: 0, sweep: TURN, ends: [] }];
  }
  if (part.type === 'arc') {
    const at = (deg) => [part.pos[0] + Math.cos(deg * RAD) * part.radius, part.pos[1] + Math.sin(deg * RAD) * part.radius];
    return [{
      ...base, kind: 'arc', x: part.pos[0], y: part.pos[1], radius: part.radius,
      from: part.from * RAD, sweep: (part.to - part.from) * RAD, ends: [at(part.from), at(part.to)],
    }];
  }
  return part.points.slice(1).map(([bx, by], i) => {
    const [ax, ay] = part.points[i];
    const dx = bx - ax;
    const dy = by - ay;
    // Auf welcher Seite der Strecke liegt dir? Gleiche Vorzeichen wie crossing().
    const forward = part.dir ? Math.sign(dx * part.dir[1] - dy * part.dir[0]) : 0;
    return { ...base, kind: 'line', ax, ay, dx, dy, len2: dx * dx + dy * dy, forward };
  });
}

/** Punkte entlang der Form, höchstens einen halben Zentimeter auseinander. */
function* samples(shape) {
  const length = shape.kind === 'line' ? Math.sqrt(shape.len2) : shape.sweep * shape.radius;
  const n = Math.ceil(length * 2) + 1;
  for (let i = 0; i <= n; i++) {
    if (shape.kind === 'line') yield [shape.ax + (shape.dx * i) / n, shape.ay + (shape.dy * i) / n];
    else {
      const angle = shape.from + (shape.sweep * i) / n;
      yield [shape.x + Math.cos(angle) * shape.radius, shape.y + Math.sin(angle) * shape.radius];
    }
  }
}

// --- Automat -----------------------------------------------------------------------

export class Machine {
  constructor(table, difficulty = 'normal', seed = 1) {
    const problems = checkTable(table);
    if (problems.length) throw new Error(`Tisch ${table?.id ?? ''}: ${problems.join('; ')}`);
    const level = Object.hasOwn(DIFFICULTIES, difficulty) ? DIFFICULTIES[difficulty] : DIFFICULTIES.normal;
    this.table = table;
    this.gravity = P.gravity * level.gravityFactor;
    this.seed = Number.isFinite(seed) ? seed >>> 0 : 1;
    this.plunger = table.parts.find((p) => p.type === 'plunger');
    this.columns = Math.ceil(FIELD.width / CELL) + 1;
    this.rows = Math.ceil(FIELD.height / CELL) + 1;
    this.cells = [0, 1].map(() => Array.from({ length: this.columns * this.rows }, () => []));
    for (const part of table.parts) {
      if (!LINES.has(part.type) && !SOLID.has(part.type)) continue;
      for (const shape of shapesOf(part)) {
        // Rampenlinien verbinden beide Ebenen, alles andere gilt auf seiner eigenen.
        for (const layer of part.type === 'ramp' ? [0, 1] : [shape.layer]) this.sortIn(shape, layer);
      }
    }
    this.clear();
  }

  /** Alles auf Anfang; der Zufall läuft weiter. */
  clear() {
    this.balls = [];
    this.events = [];
    this.pending = [];             // wartende Kugeln: true = schießt von selbst ab
    this.clock = 0;
    this.rest = 0;
    this.charge = 0;
    this.nextBall = 1;
    this.tilted = false;
    this.warnings = 0;
    this.warningTime = 0;
    this.lastNudge = -Infinity;
    this.nudgeInput = 0;
    this.pressed = { left: false, right: false };
    this.drops = new Map();        // id -> { part, shapes, down, raising }
    this.spinners = new Map();     // id -> { part, rate, turns }
    this.holes = [];
    this.flippers = [];
    this.sensorTime = new Map();   // id -> Zeitpunkt, ab dem wieder gezählt wird
    for (const part of this.table.parts) {
      const layer = part.layer ?? 0;
      if (part.type === 'drop') {
        this.drops.set(part.id, { part, shapes: shapesOf(part), down: false, raising: false });
      } else if (part.type === 'spinner') this.spinners.set(part.id, { part, rate: 0, turns: 0 });
      else if (part.type === 'hole') {
        this.holes.push({ part, layer, x: part.pos[0], y: part.pos[1], ball: null, keep: false, time: 0 });
      } else if (part.type === 'flipper') this.flippers.push(this.createFlipper(part, layer));
    }
  }

  createFlipper(part, layer) {
    const { length, rest, swing } = { ...P.flipper, ...part };
    const left = part.side === 'left';
    const down = left ? rest : 180 - rest;
    return {
      id: part.id, side: part.side, layer, x: part.pos[0], y: part.pos[1], length, radius: P.flipper.radius,
      down: down * RAD, up: (left ? down - swing : down + swing) * RAD, angle: down * RAD, speed: 0, raised: false,
    };
  }

  sortIn(shape, layer) {
    const reach = R + 1;
    const cells = this.cells[layer];
    const found = new Set();
    for (const [x, y] of samples(shape)) {
      for (let cy = Math.floor((y - reach) / CELL); cy <= Math.floor((y + reach) / CELL); cy++) {
        for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) {
          if (cx >= 0 && cy >= 0 && cx < this.columns && cy < this.rows) found.add(cy * this.columns + cx);
        }
      }
    }
    for (const index of found) cells[index].push(shape);
  }

  /** Formen in der Nähe der Kugel. */
  near(ball) {
    const cx = clamp(Math.floor(ball.x / CELL), 0, this.columns - 1);
    const cy = clamp(Math.floor(ball.y / CELL), 0, this.rows - 1);
    return this.cells[ball.layer][cy * this.columns + cx];
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2 ** 32;
  }

  emit(type, body = null, data = {}) {
    if (this.events.length >= MAX_EVENTS) return;
    this.events.push({ type, ball: body?.id ?? null, x: body?.x ?? null, y: body?.y ?? null, ...data });
  }

  /** Kein Rückstoß ist wie der andere, sonst liefe die Kugel ewig dieselbe Runde. */
  scatter(ball) {
    const angle = (2 * this.random() - 1) * SCATTER.angle;
    const factor = 1 + (2 * this.random() - 1) * SCATTER.speed;
    const { vx, vy } = ball;
    ball.vx = (vx * Math.cos(angle) - vy * Math.sin(angle)) * factor;
    ball.vy = (vx * Math.sin(angle) + vy * Math.cos(angle)) * factor;
    this.limit(ball);
  }

  report(type, part, ball, speed, data = {}) {
    this.emit(type, ball, { id: part.id, group: part.group ?? null, speed, ...data });
  }

  /** Ereignisse seit dem letzten Abruf. */
  drainEvents() {
    const { events } = this;
    this.events = [];
    return events;
  }

  // --- Befehle und Abfragen ------------------------------------------------------------

  get ballCount() { return this.balls.length + this.pending.length; }

  addBall({ auto = false } = {}) {
    if (this.ballCount >= RULES.maxBallsInPlay) return false;
    this.pending.push(auto === true);
    this.serve();
    return true;
  }

  holdHole(id) { return this.setKeep(id, true); }

  releaseHole(id) { return this.setKeep(id, false); }

  setKeep(id, keep) {
    const hole = this.holes.find((h) => h.part.id === id);
    if (!hole) return false;
    hole.keep = keep;
    return true;
  }

  /** Liegt gerade eine Kugel darauf, steht das Ziel erst auf, wenn sie weg ist. */
  resetDrops(group) {
    for (const drop of this.drops.values()) {
      if (group === undefined || drop.part.group === group) drop.raising = drop.down;
    }
  }

  isDown(id) { return this.drops.get(id)?.down ?? false; }

  spinTurns(id) { return this.spinners.get(id)?.turns ?? 0; }

  // --- Ablauf ----------------------------------------------------------------------------

  advance(dt, input) {
    if (!(dt > 0)) return;
    this.rest += Math.min(P.maxFrameDt, dt);
    while (this.rest >= STEP - 1e-9) {
      this.rest = Math.max(0, this.rest - STEP);
      this.step(input);
    }
  }

  /** Genau ein Rechenschritt. */
  step(input) {
    this.clock += STEP;
    this.readNudge(input);
    this.moveFlippers(input);
    this.serve();
    this.updatePlunger(input);
    this.updateHoles();
    this.updateParts();
    for (const ball of this.balls) if (ball.state === 'free') this.move(ball);
    for (let pass = 0; pass < 2; pass++) {
      for (const ball of this.balls) {
        if (ball.state !== 'free') continue;
        this.hitShapes(ball);
        this.hitFlippers(ball);
        this.hitBorder(ball);
      }
      this.hitBalls();
    }
    for (const ball of this.balls) if (ball.state === 'free') this.stayInside(ball);
    this.stallFlippers();
    for (const ball of [...this.balls]) {
      if (ball.state !== 'free') continue;
      this.passSensors(ball);
      if (this.fallInHole(ball) || this.returnToPlunger(ball)) continue;
      if (ball.y > FIELD.height) this.drain(ball);
      else this.checkStuck(ball);
    }
  }

  move(ball) {
    ball.px = ball.x;
    ball.py = ball.y;
    ball.vy += this.gravity * STEP;
    const keep = 1 - P.drag * STEP;
    ball.vx *= keep;
    ball.vy *= keep;
    this.limit(ball);
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
  }

  limit(ball) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed <= P.maxSpeed) return;
    ball.vx *= P.maxSpeed / speed;
    ball.vy *= P.maxSpeed / speed;
  }

  // --- Stoßen und Tilt ----------------------------------------------------------------------

  readNudge(input) {
    const wanted = Math.sign(Number(input?.nudge)) || 0;
    const pushed = wanted !== 0 && wanted !== this.nudgeInput;
    this.nudgeInput = wanted;
    if (this.warnings > 0) {
      this.warningTime -= STEP;
      if (this.warningTime <= 0) {
        this.warnings -= 1;
        this.warningTime = RULES.tiltDecay;
      }
    }
    const rolling = this.balls.filter((ball) => ball.state === 'free');
    if (!pushed || this.tilted || rolling.length === 0) return;
    for (const ball of rolling) {
      ball.vx += wanted * P.nudge;
      ball.vy -= P.nudge / 2;
    }
    this.emit('nudge', null, { dir: wanted });
    const hard = this.clock - this.lastNudge < P.nudgeCalm;
    this.lastNudge = this.clock;
    if (!hard) return;
    this.warnings += 1;
    this.warningTime = RULES.tiltDecay;
    if (this.warnings <= RULES.tiltWarnings) this.emit('warning', null, { count: this.warnings });
    else {
      this.tilted = true;
      this.emit('tilt');
    }
  }

  // --- Flipper ----------------------------------------------------------------------------------

  moveFlippers(input) {
    for (const side of ['left', 'right']) {
      const pressed = input?.[side] === true && !this.tilted;
      if (pressed && !this.pressed[side]) this.emit('flip', null, { side });
      this.pressed[side] = pressed;
    }
    for (const f of this.flippers) {
      f.raised = this.pressed[f.side];
      const target = f.raised ? f.up : f.down;
      const reach = (f.raised ? P.flipper.upSpeed : P.flipper.downSpeed) * RAD * STEP;
      f.before = f.angle;
      f.angle += clamp(target - f.angle, -reach, reach);
      f.speed = (f.angle - f.before) / STEP;
    }
  }

  /** Mittellinie eines Flippers als Strecke. */
  lineOf(f) {
    const dx = Math.cos(f.angle) * f.length;
    const dy = Math.sin(f.angle) * f.length;
    return { ax: f.x, ay: f.y, dx, dy, len2: f.length * f.length };
  }

  hitFlippers(ball) {
    for (const f of this.flippers) {
      if (f.layer !== ball.layer) continue;
      const reach = f.radius + R;
      if (Math.abs(ball.x - f.x) > f.length + reach || Math.abs(ball.y - f.y) > f.length + reach) continue;
      const [qx, qy] = nearestOnLine(this.lineOf(f), ball.x, ball.y);
      const surface = [-f.speed * (qy - f.y), f.speed * (qx - f.x)];
      if (this.push(ball, qx, qy, reach, P.bounce.flipper, surface) === null) continue;
      if (f.raised) ball.cradled = this.clock;
    }
  }

  /** Klemmt eine Kugel zwischen Flipper und Bauteil, bleibt der Flipper stehen. */
  stallFlippers() {
    for (const f of this.flippers) {
      if (f.speed === 0) continue;
      const line = this.lineOf(f);
      const jammed = this.balls.some((ball) => {
        if (ball.state !== 'free' || ball.layer !== f.layer) return false;
        const [qx, qy] = nearestOnLine(line, ball.x, ball.y);
        return Math.hypot(ball.x - qx, ball.y - qy) < f.radius + R - 0.3;
      });
      if (!jammed) continue;
      f.angle = f.before;
      f.speed = 0;
    }
  }

  // --- Zusammenstöße ------------------------------------------------------------------------------

  /**
   * Schiebt die Kugel aus dem Punkt (qx, qy) heraus und lässt sie abprallen.
   * Rückgabe: Aufpralltempo (0 = berührt nur), null = keine Berührung.
   */
  push(ball, qx, qy, reach, bounce, surface = null, kick = 0) {
    let nx = ball.x - qx;
    let ny = ball.y - qy;
    const distance = Math.hypot(nx, ny);
    if (distance >= reach) return null;
    if (distance < 1e-9) {
      nx = 0;
      ny = -1;
    } else {
      nx /= distance;
      ny /= distance;
    }
    ball.x += nx * (reach - distance);
    ball.y += ny * (reach - distance);
    const speed = (ball.vx - (surface?.[0] ?? 0)) * nx + (ball.vy - (surface?.[1] ?? 0)) * ny;
    if (speed >= 0) return 0;
    const change = -speed * (1 + (-speed < REST_SPEED ? 0 : bounce)) + kick;
    ball.vx += nx * change;
    ball.vy += ny * change;
    this.limit(ball);
    return -speed;
  }

  hitShapes(ball) {
    for (const shape of this.near(ball)) {
      const { part } = shape;
      if (!SOLID.has(part.type)) continue;
      if (part.type === 'gate') {
        this.leanOnGate(ball, shape);
        continue;
      }
      if (part.type === 'drop' && this.isDown(part.id)) continue;
      const [qx, qy] = nearest(shape, ball.x, ball.y);
      const distance = Math.hypot(ball.x - qx, ball.y - qy);
      if (distance >= R) continue;
      this.touch(ball, part, qx, qy);
    }
  }

  touch(ball, part, qx, qy) {
    const distance = Math.hypot(ball.x - qx, ball.y - qy) || 1;
    const impact = -(ball.vx * (ball.x - qx) + ball.vy * (ball.y - qy)) / distance;
    if (part.type === 'bumper') {
      const kick = this.tilted ? 0 : P.bumperKick;
      this.push(ball, qx, qy, R, P.bounce.rubber / 2, null, kick);
      if (impact <= 0 || this.tilted) return;
      this.scatter(ball);
      this.report('hit', part, ball, impact);
    } else if (part.type === 'sling') {
      const fires = impact >= P.slingTrigger && !this.tilted;
      this.push(ball, qx, qy, R, P.bounce.rubber / 2, null, fires ? P.slingKick : 0);
      if (!fires) return;
      this.scatter(ball);
      this.report('hit', part, ball, impact);
    } else if (part.type === 'target' || part.type === 'drop') {
      this.push(ball, qx, qy, R, P.bounce.metal);
      if (impact < P.targetTrigger) return;
      this.report('hit', part, ball, impact);
      if (part.type === 'drop') this.knockDown(part, ball);
    } else {
      this.push(ball, qx, qy, R, P.bounce[part.bounce ?? 'wall']);
      if (impact >= WALL_SOUND) this.report('wall', part, ball, impact);
    }
  }

  knockDown(part, ball) {
    const drop = this.drops.get(part.id);
    drop.down = true;
    drop.raising = false;
    if (part.group === undefined) return;
    const bank = [...this.drops.values()].filter((d) => d.part.group === part.group);
    if (bank.every((d) => d.down)) this.emit('bank', ball, { id: part.id, group: part.group });
  }

  /** Von hinten hält die Klappe. Rollt eine Kugel darin zurück, wird sie sanft vorgeschoben. */
  leanOnGate(ball, shape) {
    const side = Math.sign(shape.dx * (ball.y - shape.ay) - shape.dy * (ball.x - shape.ax));
    if (side !== shape.forward) return;
    const [qx, qy] = nearestOnLine(shape, ball.x, ball.y);
    const distance = Math.hypot(ball.x - qx, ball.y - qy);
    if (distance >= R || distance < 1e-9) return;
    const nx = (ball.x - qx) / distance;
    const ny = (ball.y - qy) / distance;
    const speed = ball.vx * nx + ball.vy * ny;
    if (speed >= 0) return;
    const bounce = -speed < REST_SPEED ? 0 : P.bounce.metal;
    ball.vx -= nx * speed * (1 + bounce);
    ball.vy -= ny * speed * (1 + bounce);
    const out = Math.min(R - distance, GATE_PUSH);
    ball.x += nx * out;
    ball.y += ny * out;
  }

  hitBorder(ball) {
    if (ball.x < R) this.push(ball, 0, ball.y, R, P.bounce.wall);
    if (ball.x > FIELD.width - R) this.push(ball, FIELD.width, ball.y, R, P.bounce.wall);
    if (ball.y < R) this.push(ball, ball.x, 0, R, P.bounce.wall);
  }

  hitBalls() {
    const { balls } = this;
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) this.collide(balls[i], balls[j]);
    }
  }

  collide(a, b) {
    if (a.layer !== b.layer || a.state === 'held' || b.state === 'held') return;
    if (a.state === 'ready' && b.state === 'ready') return;
    let nx = b.x - a.x;
    let ny = b.y - a.y;
    const distance = Math.hypot(nx, ny);
    if (distance >= 2 * R) return;
    if (distance < 1e-9) {
      nx = 0;
      ny = 1;
    } else {
      nx /= distance;
      ny /= distance;
    }
    // Eine Kugel am Abschuss weicht nicht aus.
    const shareA = a.state === 'ready' ? 0 : b.state === 'ready' ? 1 : 0.5;
    const shareB = 1 - shareA;
    const overlap = 2 * R - distance;
    a.x -= nx * overlap * shareA;
    a.y -= ny * overlap * shareA;
    b.x += nx * overlap * shareB;
    b.y += ny * overlap * shareB;
    const speed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (speed < 0) {
      const change = -speed * (1 + (-speed < REST_SPEED ? 0 : BALL_BOUNCE));
      a.vx -= nx * change * shareA;
      a.vy -= ny * change * shareA;
      b.vx += nx * change * shareB;
      b.vy += ny * change * shareB;
      this.limit(a);
      this.limit(b);
    }
    // Wer an einer gehaltenen oder wartenden Kugel lehnt, hängt auch nicht fest.
    const cradled = a.state === 'ready' || b.state === 'ready' ? this.clock : Math.max(a.cradled, b.cradled);
    a.cradled = cradled;
    b.cradled = cradled;
  }

  /** Letzte Sicherung: Der Weg eines Schritts führt nie durch ein festes Bauteil. */
  stayInside(ball) {
    ball.x = clamp(ball.x, R * 0.5, FIELD.width - R * 0.5);
    ball.y = Math.max(ball.y, R * 0.5);
    for (const shape of this.near(ball)) {
      const { part } = shape;
      if (!SOLID.has(part.type) || (part.type === 'drop' && this.isDown(part.id))) continue;
      const side = crossing(shape, ball.px, ball.py, ball.x, ball.y);
      if (side === 0 || (part.type === 'gate' && side === shape.forward)) continue;
      ball.x = ball.px;
      ball.y = ball.py;
      ball.vx *= -0.5;
      ball.vy *= -0.5;
      return;
    }
  }

  // --- Linien, die nur zählen -------------------------------------------------------------------------

  passSensors(ball) {
    for (const shape of this.near(ball)) {
      const { part } = shape;
      if (part.type !== 'lane' && part.type !== 'spinner' && part.type !== 'gate' && part.type !== 'ramp') continue;
      const side = crossing(shape, ball.px, ball.py, ball.x, ball.y);
      if (side === 0) continue;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (part.type === 'ramp') {
        if (this.changeLayer(ball, part, side === shape.forward, speed)) return;
      } else if (part.type === 'spinner') {
        const spinner = this.spinners.get(part.id);
        const across = Math.abs(ball.vx * shape.dy - ball.vy * shape.dx) / Math.sqrt(shape.len2);
        spinner.rate = Math.max(spinner.rate, across * SPIN.perSpeed);
        ball.vx *= 1 - SPIN.loss;
        ball.vy *= 1 - SPIN.loss;
      } else if (this.clock >= (this.sensorTime.get(part.id) ?? 0)) {
        this.sensorTime.set(part.id, this.clock + SENSOR_PAUSE);
        this.report('hit', part, ball, speed);
      }
    }
  }

  /** Eine Auffahrt (0 nach 1) geht auch rückwärts, ein Ausgang (1 nach 0) nicht. */
  changeLayer(ball, part, forward, speed) {
    if (forward && ball.layer === part.from) {
      ball.layer = part.to;
      if (part.from === 1) this.report('ramp', part, ball, speed);
      return true;
    }
    if (!forward && part.from === 0 && ball.layer === 1) {
      ball.layer = 0;
      return true;
    }
    return false;
  }

  updateParts() {
    for (const spinner of this.spinners.values()) {
      if (spinner.rate === 0) continue;
      const before = Math.floor(spinner.turns);
      spinner.turns += spinner.rate * STEP;
      if (Math.floor(spinner.turns) > before) {
        const [a, b] = [spinner.part.points[0], spinner.part.points.at(-1)];
        this.report('spin', spinner.part, { id: null, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }, spinner.rate);
      }
      spinner.rate *= 1 - SPIN.slow * STEP;
      if (spinner.rate < SPIN.stop) spinner.rate = 0;
    }
    for (const drop of this.drops.values()) {
      if (!drop.raising) continue;
      const covered = this.balls.some((ball) => ball.layer === (drop.part.layer ?? 0)
        && drop.shapes.some((shape) => {
          const [qx, qy] = nearestOnLine(shape, ball.x, ball.y);
          return Math.hypot(ball.x - qx, ball.y - qy) < R + 0.5;
        }));
      if (covered) continue;
      drop.down = false;
      drop.raising = false;
    }
  }

  // --- Abschuss -----------------------------------------------------------------------------------------

  createBall(auto) {
    const [x, y] = this.plunger.pos;
    return {
      id: this.nextBall++, x, y, px: x, py: y, vx: 0, vy: 0, layer: this.plunger.layer ?? 0,
      state: 'ready', auto, time: 0, cradled: -Infinity, skipHole: null,
      anchorX: x, anchorY: y, anchorTime: this.clock, tries: 0, stuckAt: -Infinity,
    };
  }

  /** Legt die nächste wartende Kugel bereit, sobald der Platz frei ist. */
  serve() {
    if (this.pending.length === 0) return;
    const [x, y] = this.plunger.pos;
    if (this.balls.some((b) => b.state !== 'held' && Math.hypot(b.x - x, b.y - y) < 2 * R)) return;
    this.balls.push(this.createBall(this.pending.shift()));
  }

  updatePlunger(input) {
    const ball = this.balls.find((b) => b.state === 'ready');
    if (!ball) {
      this.charge = 0;
      return;
    }
    if (ball.auto) {
      ball.time += STEP;
      if (ball.time >= AUTO_DELAY) this.launch(ball, 0.85 + 0.15 * this.random());
      return;
    }
    const pull = input?.plunger;
    if (pull === true) this.charge = Math.min(1, this.charge + STEP / P.plunger.chargeTime);
    else if (pull > 0) this.charge = Math.min(1, Number(pull));
    else if (this.charge > 0) this.launch(ball, this.charge);
  }

  launch(ball, power) {
    const { minSpeed, maxSpeed } = P.plunger;
    this.charge = 0;
    ball.state = 'free';
    ball.auto = false;
    ball.vx = 0;
    ball.vy = -(minSpeed + (maxSpeed - minSpeed) * power);
    this.settle(ball);
    this.report('launched', this.plunger, ball, -ball.vy);
  }

  /** War der Abschuss zu schwach, liegt die Kugel wieder bereit. */
  returnToPlunger(ball) {
    const [x, y] = this.plunger.pos;
    if (ball.layer !== (this.plunger.layer ?? 0) || ball.vy < 0) return false;
    if (Math.abs(ball.x - x) > 2 * R || ball.y < y || ball.py > y + R) return false;
    if (this.balls.some((b) => b.state === 'ready')) return false;
    Object.assign(ball, { x, y, vx: 0, vy: 0, state: 'ready', auto: false, time: 0 });
    return true;
  }

  // --- Fanglöcher ----------------------------------------------------------------------------------------

  fallInHole(ball) {
    for (const hole of this.holes) {
      const distance = Math.hypot(ball.x - hole.x, ball.y - hole.y);
      if (ball.skipHole === hole) {
        if (distance > P.hole.radius + R) ball.skipHole = null;
        continue;
      }
      if (hole.ball || hole.layer !== ball.layer || distance > P.hole.radius) continue;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > P.hole.maxSpeed) continue;
      hole.ball = ball;
      hole.time = 0;
      Object.assign(ball, { x: hole.x, y: hole.y, vx: 0, vy: 0, state: 'held' });
      this.report('caught', hole.part, ball, speed);
      return true;
    }
    return false;
  }

  updateHoles() {
    const allHeld = this.pending.length === 0 && this.balls.every((b) => b.state === 'held');
    for (const hole of this.holes) {
      if (!hole.ball) continue;
      hole.time += STEP;
      if (hole.time < (hole.part.hold ?? P.hole.hold)) continue;
      if (hole.keep && !this.tilted && !(allHeld && hole.time >= KEEP_LIMIT)) continue;
      const { ball } = hole;
      hole.ball = null;
      [ball.vx, ball.vy] = hole.part.eject;
      this.scatter(ball);
      ball.state = 'free';
      ball.skipHole = hole;
      this.settle(ball);
      this.report('ejected', hole.part, ball, Math.hypot(ball.vx, ball.vy));
    }
  }

  // --- Verlust und Festhängen --------------------------------------------------------------------------------

  drain(ball) {
    this.balls.splice(this.balls.indexOf(ball), 1);
    const held = this.balls.filter((b) => b.state === 'held').length;
    this.emit('drain', ball, { left: this.ballCount, held });
    if (this.ballCount > 0) return;
    this.tilted = false;
    this.warnings = 0;
  }

  settle(ball) {
    ball.anchorX = ball.x;
    ball.anchorY = ball.y;
    ball.anchorTime = this.clock;
  }

  checkStuck(ball) {
    if (Math.hypot(ball.x - ball.anchorX, ball.y - ball.anchorY) > STUCK_RANGE) {
      this.settle(ball);
      return;
    }
    if (this.clock - ball.cradled < 0.1) this.settle(ball);
    if (this.clock - ball.anchorTime < P.stuckTime) return;
    ball.anchorTime = this.clock;
    ball.tries = this.clock - ball.stuckAt < STUCK_MEMORY ? ball.tries + 1 : 1;
    ball.stuckAt = this.clock;
    if (ball.tries > STUCK_TRIES) {
      this.balls.splice(this.balls.indexOf(ball), 1);
      this.pending.push(false);
      this.emit('unstuck', ball, { moved: true });
      return;
    }
    const side = this.random() < 0.5 ? -1 : 1;
    ball.vx = side * (30 + 30 * this.random()) * ball.tries;
    ball.vy = -(40 + 30 * this.random()) * ball.tries;
    this.emit('unstuck', ball, { moved: false });
  }
}
