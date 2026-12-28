// Rennspiel – ein Rennen oder Zeitfahren von der Aufstellung bis ins Ziel. Nur Rechnung.
// Gleiches race, gleiche Optionen und gleiche Eingaben ergeben denselben Verlauf, unabhängig
// von der Bildrate.
//
//   const run = createRun(race, { shape, stats, steering, assist, ghost })
//     race von createSingleRace, createCupRace oder createTrial; shape der Verlauf (track.js);
//     stats von myStats; steering eine id aus STEERING; ghost von loadGhost oder null
//   run.advance(dt, { steer, drift, turbo })     je Bild, dt in Sekunden; in der Pause weglassen
//   for (const e of run.drainEvents()) …
//   run.setControls({ steering, assist })         geänderte Einstellung sofort übernehmen
//   run.reset()                                  zurück auf die Straße (kostet Zeit)
//
// Zustand: phase 'countdown' | 'racing' | 'finished', countdown (Sekunden), time (Rennzeit),
//   cars [{ id, carId, paint, look, x, y, z, dir, speed, …, place, lap, draft }], cars[0] bist du,
//   order (alle ids nach Platz), track, laps, ghost (Haltung wie ein Auto oder null).
//   shownCar(run, i) und shownGhost(run) liefern die Haltung zwischen zwei Rechenschritten:
//   nur damit zeichnen, sonst ruckelt es.
//   takeDistance() → { meters, driftMeters } seit dem letzten Aufruf, für addDistance.
//
// Ereignisse { type, car: id, … }:
//   count { number }   3, 2, 1        go                      place { place }  nur für dich
//   lap { lap, time, best, frames }   Runde lap ist gefahren; best: deine beste in diesem Lauf;
//                      frames nur im Zeitfahren: Aufnahme für saveGhost, null bei über 180 s
//   hit { speed }      Planke         bump { other, speed }   Berührung zweier Autos
//   drift { on }       turbo { on }   draft { on }            nur für dich
//   wrongWay { on }    nur für dich   reset
//   finish { place, order, trophies } du bist im Ziel; order für finishRace, trophies für
//                      unlockTrophy. Gegner melden finish { place } beim Zieleinlauf.
// Nach dem Ziel ist phase 'finished'; alle rollen weiter, dein Auto lenkt dann von selbst.

import { CARS, DRIVERS, DIFFICULTIES, GHOST, LIGHTS, PLAYER, STEERING, TRACKS } from './config.js';
import { carStrength } from './state.js';
import { STEP, createCar, createSetup, placeCar, stepCar } from './car.js';
import { ROAD, createTrack, pointAt, wayBetween, wrapAngle, wrapWay } from './track.js';
import { createLine, createMind, driveCar } from './ai.js';

const MAX_FRAME = 0.1;
const COUNTDOWN = 3;
const GRID = { first: 8, gap: 6.5, side: 3.4 };
export const GRID_LENGTH = GRID.first + 8 * GRID.gap;
const TRIAL_RUN_UP = 120;          // Anlauf vor der ersten fliegenden Runde
const HALF = { length: 2.25, width: 0.98 };
const BUMP = { bounce: 0.35, side: 0.5, loud: 2, again: 0.5 };
const DRAFT = { from: 4, to: 34, width: 2.2, speed: 34, build: 1.1, fade: 1.8 };
const BAND = { reach: 160, most: 0.025 };   // Gummiband: höchstens 2,5 % mehr oder weniger Tempo
const STUCK_TIME = 3;
const WRONG_ANGLE = 1.9;
// Draufgänger sind auf der Linie schneller, das gleicht drop aus
const EVEN = { from: 1.022, drop: 0.042 };
// Tagesform: gleichmäßig verteilt von best bis worst, damit das Feld sich auseinanderzieht
const FORM = { best: 1, worst: 0.94 };
const POSE = ['x', 'y', 'z', 'speed', 'slip', 'steer', 'wheel'];
const MAX_EVENTS = 256;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Werte eines Gegners: Eigenart seines Autos (halb), auf die Stärke des Rennens gebracht. */
function rivalStats(driver, race) {
  const { top, accel, grip, turbo } = CARS[driver.car];
  const own = { top, accel, grip, turbo };
  const scale = race.strength * (EVEN.from - EVEN.drop * driver.style);
  return Object.fromEntries(Object.entries(own).map(([k, v]) => [k, scale * (0.5 + (0.5 * v) / carStrength(own))]));
}

/** Startreihenfolge und Tagesform der Gegner: fest je Rennen, aber von Rennen zu Rennen anders. */
function createField(race) {
  let seed = 7 + (race.cup?.race ?? 0) * 31;
  for (const letter of `${race.track}${race.light}${race.cup?.id ?? ''}`) seed = (seed * 33 + letter.charCodeAt(0)) >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [list[i], list[k]] = [list[k], list[i]];
    }
    return list;
  };
  const ids = Object.keys(DRIVERS);
  const forms = shuffle(ids.map((_, i) => FORM.best + (FORM.worst - FORM.best) * (i / (ids.length - 1))));
  return shuffle(ids.map((id, i) => ({ id, form: forms[i] })));
}

export function createRun(race, { shape, stats, steering = 'normal', assist = true, ghost = null } = {}) {
  const track = createTrack(shape);
  const trial = race.mode === 'trial';
  const weather = LIGHTS[race.light]?.grip ?? 1;
  const line = createLine(track);
  const events = [];
  const minds = [];
  let rest = 0;
  let clock = 0;
  let distance = { meters: 0, driftMeters: 0 };
  let frames = [];
  let clean = true;
  let wasLast = false;
  let stuck = 0;
  let wrong = 0;
  let finishers = [];
  const contacts = new Map();      // Zeit der letzten gemeldeten Berührung je Paar

  const run = {
    track, laps: race.laps, phase: trial ? 'racing' : 'countdown', countdown: trial ? 0 : COUNTDOWN, time: 0,
    cars: [], order: [], ghost: null,
    advance, step, reset, drainEvents, takeDistance, setGhost, setControls,
    get blend() { return rest / STEP; },
  };
  addCars();
  setGhost(ghost);
  return run;

  function emit(type, car, data = {}) {
    if (events.length < MAX_EVENTS) events.push({ type, car: car.id, ...data });
  }

  function drainEvents() { return events.splice(0); }

  function takeDistance() {
    const out = distance;
    distance = { meters: 0, driftMeters: 0 };
    return out;
  }

  // --- Aufstellung -----------------------------------------------------------------------

  function addCar(id, setup, more, s, side, pace) {
    const car = Object.assign(createCar(track, setup), more, { id, place: 1, finished: null, wins: 0, total: s });
    placeCar(track, car, s, side);
    car.baseTop = setup.top;
    car.baseBoost = setup.boost;
    car.before = poseOf(car);
    run.cars.push(car);
    minds.push(createMind(more.style ?? 0.5, run.cars.length, pace));
    return car;
  }

  function ownSetup(controls) {
    return createSetup({ stats, grip: weather, steering: STEERING[controls.steering]?.factor ?? 1, assist: controls.assist });
  }

  function setControls(controls) { run.cars[0].setup = ownSetup(controls); }

  function addCars() {
    const own = ownSetup({ steering, assist });
    if (trial) {
      const car = addCar(PLAYER, own, {}, -TRIAL_RUN_UP, 0);
      car.turbo = 0;
      run.order = [PLAYER];
      return;
    }
    const slot = (n) => [-(GRID.first + n * GRID.gap), n % 2 ? -GRID.side : GRID.side];
    addCar(PLAYER, own, {}, ...slot(7));
    createField(race).forEach(({ id, form }, n) => {
      const driver = DRIVERS[id];
      const pace = (DIFFICULTIES[race.difficulty]?.speed ?? 1) * (TRACKS[race.track]?.pace ?? 1) * form;
      const setup = createSetup({ stats: rivalStats(driver, race), grip: weather });
      setup.top *= pace;
      setup.boost *= pace;
      addCar(id, setup, { carId: driver.car, paint: driver.paint, look: driver.look, style: driver.style }, ...slot(n), pace);
    });
    rank();
  }

  // --- Ablauf ------------------------------------------------------------------------------

  function advance(dt, input) {
    if (!(dt > 0)) return;
    rest += Math.min(MAX_FRAME, dt);
    while (rest >= STEP - 1e-9) {
      rest = Math.max(0, rest - STEP);
      step(input ?? {});
    }
  }

  function step(input) {
    clock += STEP;
    for (const car of run.cars) car.before = poseOf(car);
    if (run.phase === 'countdown') {
      const before = Math.ceil(run.countdown - 1e-9);
      if (run.countdown === COUNTDOWN) emit('count', run.cars[0], { number: COUNTDOWN });
      run.countdown = Math.max(0, run.countdown - STEP);
      const now = Math.ceil(run.countdown - 1e-9);
      if (now > 0) {
        if (now < before) emit('count', run.cars[0], { number: now });
        return;
      }
      run.countdown = 0;
      run.phase = 'racing';
      emit('go', run.cars[0]);
    }
    if (run.phase === 'racing') run.time += STEP;
    const [me] = run.cars;
    const old = { drifting: me.drifting, boosting: me.boosting, scrape: me.scrape };
    if (!trial) for (const car of run.cars) updateDraft(car);
    run.cars.forEach((car, i) => {
      const lap = stepCar(track, car, i === 0 && run.phase === 'racing' ? input : drive(car, i));
      if (car.impact > 2) emit('hit', car, { speed: car.impact });
      if (lap) finishLap(car);
    });
    if (!trial) separate();
    if (run.phase !== 'racing') { rank(); return; }

    distance.meters += me.speed * STEP;
    if (me.drifting) distance.driftMeters += me.speed * STEP;
    if (me.drifting !== old.drifting) emit('drift', me, { on: me.drifting });
    if (me.boosting !== old.boosting) emit('turbo', me, { on: me.boosting });
    if (me.scrape !== 0) clean = false;
    watchPlayer(me, input);
    if (trial) {
      record(me);
      updateGhost(me);
    } else {
      watchRivals();
      rank();
    }
  }

  function drive(car, i) {
    if (i > 0 && run.phase === 'racing') {
      // Kaum merklich: wer weit vor dir liegt, lässt etwas nach, wer weit hinten liegt, holt auf
      const lead = clamp((car.total - run.cars[0].total) / BAND.reach, -1, 1);
      car.setup.top = car.baseTop * (1 - lead * BAND.most);
      car.setup.boost = car.baseBoost * (1 - lead * BAND.most);
    }
    const input = driveCar(track, line, car, minds[i], run.cars, clock);
    if (car.finished !== null || run.phase === 'finished') {
      input.turbo = false;
      if (car.speed > 38) input.gas = 0;
      if (car.speed > 42) input.brake = true;
    }
    return input;
  }

  function finishLap(car) {
    const me = car === run.cars[0];
    if (run.phase === 'finished' || car.finished !== null) return;
    const data = { lap: car.laps, time: car.lastLap, best: car.bestLap };
    if (trial) {
      data.frames = car.lastLap <= GHOST.maxSeconds ? frames : null;
      frames = [];
    }
    if (me) emit('lap', car, data);
    if (trial || car.laps < run.laps) return;
    // Bruchteil des Schritts abziehen, damit ein Fotofinish stimmt
    car.finished = run.time - car.lapTime;
    finishers.push(car);
    finishers.sort((a, b) => a.finished - b.finished);
  }

  /** Plätze nach Zieleinlauf und Weg. Meldet das Ziel, sobald alle Autos dieses Schritts gefahren sind. */
  function rank() {
    const [me] = run.cars;
    const [place, done] = [me.place, run.phase === 'finished'];
    if (done) return;
    const list = [...run.cars].sort((a, b) => (a.finished ?? Infinity) - (b.finished ?? Infinity) || b.total - a.total);
    list.forEach((car, i) => { car.place = i + 1; });
    run.order = list.map((car) => car.id);
    if (run.phase !== 'racing') return;
    for (const car of finishers.splice(0)) if (car !== me) emit('finish', car, { place: car.place });
    if (me.place !== place) emit('place', me, { place: me.place });
    if (run.laps > 1 && me.lap === run.laps && me.place === run.cars.length) wasLast = true;
    if (me.finished === null) return;
    run.phase = 'finished';
    const trophies = me.place === 1 ? [clean && 'cleanRace', wasLast && 'comeback'].filter(Boolean) : [];
    emit('finish', me, { place: me.place, order: [...run.order], trophies });
  }

  // --- Autos untereinander -----------------------------------------------------------------------

  function updateDraft(car) {
    let behind = false;
    if (car.speed > DRAFT.speed) {
      behind = run.cars.some((other) => {
        if (other === car || other.speed < DRAFT.speed || Math.abs(other.side - car.side) > DRAFT.width) return false;
        const gap = wayBetween(track, car.s, other.s);
        return gap > DRAFT.from && gap < DRAFT.to;
      });
    }
    const was = car.draft;
    car.draft = clamp(car.draft + (behind ? DRAFT.build : -DRAFT.fade) * STEP, 0, 1);
    if (car !== run.cars[0]) return;
    if (was < 0.5 && car.draft >= 0.5) emit('draft', car, { on: true });
    if (was >= 0.5 && car.draft < 0.5) emit('draft', car, { on: false });
  }

  /** Halbe Ausdehnung längs und quer zur Straße; schräg stehende Autos sind breiter. */
  function extent(car) {
    const angle = car.dir - track.samples[car.index].dir;
    const [s, c] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
    return [HALF.length * c + HALF.width * s, HALF.width * c + HALF.length * s];
  }

  /** Schiebt überlappende Autos auseinander, gerechnet längs und quer zur Straße. */
  function separate() {
    const { cars } = run;
    const moved = new Set();
    for (let pass = 0; pass < 6; pass++) {
      let touched = false;
      for (let i = 0; i < cars.length; i++) {
        for (let k = i + 1; k < cars.length; k++) {
          const [a, b] = [cars[i], cars[k]];
          const way = wayBetween(track, a.s, b.s);
          if (Math.abs(way) > 8) continue;
          // Innen in der Kurve ist ein Meter Strecke kürzer als in der Straßenmitte
          const scale = 1 - ((a.side + b.side) / 2) * track.samples[a.index].curve;
          const along = way * scale;
          const [la, wa] = extent(a);
          const [lb, wb] = extent(b);
          const across = b.side - a.side;
          const deepLong = la + lb - Math.abs(along);
          const deepSide = wa + wb - Math.abs(across);
          if (deepLong <= 0 || deepSide <= 0) continue;
          touched = true;
          moved.add(a);
          moved.add(b);
          if (deepSide < deepLong * 0.8) pushSide(a, b, across, deepSide, pass);
          else pushLong(a, b, along, deepLong / scale, pass);
        }
      }
      if (!touched) break;
    }
    for (const car of moved) settle(car);
  }

  function pushSide(a, b, across, deep, pass) {
    const sign = Math.sign(across) || 1;
    // Wer an der Planke steht, weicht nicht: den Rest nimmt der andere
    const roomA = Math.max(0, ROAD.limit + sign * a.side);
    const roomB = Math.max(0, ROAD.limit - sign * b.side);
    let moveA = Math.min(deep / 2 + 0.005, roomA);
    const moveB = Math.min(deep - moveA + 0.01, roomB);
    moveA = Math.min(deep - moveB + 0.01, roomA);
    a.side -= sign * moveA;
    b.side += sign * moveB;
    if (moveA + moveB < deep) pushLong(a, b, wayBetween(track, a.s, b.s), 0.1, pass);
    if (pass > 0) return;
    const [va, vb] = [a, b].map((car) => Math.sin(car.dir + car.slip - track.samples[car.index].dir) * car.speed);
    const closing = (va - vb) * sign;
    if (closing <= 0) return;
    // Quer gerichtetes Tempo tauschen: das ändert die Fahrtrichtung, nicht die Nase
    const change = closing * (0.5 + BUMP.side / 2);
    a.slip = clamp(a.slip - (sign * change) / Math.max(10, a.speed), -0.6, 0.6);
    b.slip = clamp(b.slip + (sign * change) / Math.max(10, b.speed), -0.6, 0.6);
    if (closing > BUMP.loud) report(a, b, closing);
  }

  function pushLong(a, b, along, deep, pass) {
    const [front, back] = along > 0 ? [b, a] : [a, b];
    front.s = wrapWay(track, front.s + deep / 2 + 0.005);
    back.s = wrapWay(track, back.s - deep / 2 - 0.005);
    front.total += deep / 2 + 0.005;
    back.total -= deep / 2 + 0.005;
    if (pass > 0) return;
    const closing = back.speed - front.speed;
    if (closing <= 0) return;
    const change = closing * (0.5 + BUMP.bounce / 2);
    back.speed = Math.max(0, back.speed - change);
    front.speed += change;
    if (closing > BUMP.loud) report(back, front, closing);
  }

  /** Eine Berührung zählt je Paar höchstens alle BUMP.again Sekunden. */
  function report(a, b, speed) {
    const pair = [a.id, b.id].sort().join();
    if (clock - (contacts.get(pair) ?? -1) > BUMP.again) emit('bump', a, { other: b.id, speed });
    contacts.set(pair, clock);
  }

  /** Nach dem Schieben: Ort in der Welt aus Weg und Abstand quer. */
  function settle(car) {
    car.side = clamp(car.side, -ROAD.limit, ROAD.limit);
    const p = pointAt(track, car.s, car.side);
    Object.assign(car, { x: p.x, y: p.y, z: p.z, index: Math.round((car.s / track.length) * track.count) % track.count });
  }

  // --- Falsche Richtung, Festhängen, Zurücksetzen ------------------------------------------------------

  function watchPlayer(car, input) {
    const angle = Math.abs(wrapAngle(car.dir - track.samples[car.index].dir));
    const was = wrong > 0.5;
    wrong = angle > WRONG_ANGLE ? Math.min(1, wrong + STEP) : 0;
    if (wrong > 0.5 !== was) emit('wrongWay', car, { on: wrong > 0.5 });
    const waiting = car.braking || input.drift === true;
    stuck = car.speed < 2 && !waiting ? stuck + STEP : 0;
    if (stuck > STUCK_TIME) reset();
  }

  /** Hängt ein Gegner hinter einem stehenden Auto fest, kommt er auf einem freien Platz weiter. */
  function watchRivals() {
    for (const car of run.cars.slice(1)) {
      car.stuck = car.speed < 4 ? (car.stuck ?? 0) + STEP : 0;
      if (car.stuck > STUCK_TIME && putBack(car, [4.5, -4.5, 0])) car.stuck = 0;
    }
  }

  /** Stellt ein Auto rollend auf den nächsten freien Platz kurz hinter sich. */
  function putBack(car, sides) {
    for (let back = 4; back < 200; back += 6) {
      for (const side of sides) {
        const free = run.cars.every((o) => o === car
          || Math.abs(wayBetween(track, car.s - back, o.s)) > 7 || Math.abs(o.side - side) > 2.6);
        if (!free) continue;
        const { total } = car;
        placeCar(track, car, car.s - back, side, 12);
        car.total = total - back;
        car.before = poseOf(car);
        return true;
      }
    }
    return false;
  }

  /** Setzt dich zurück auf die Straße. */
  function reset() {
    if (run.phase !== 'racing') return false;
    const [me] = run.cars;
    if (!putBack(me, [0, -4.5, 4.5])) return false;
    stuck = 0;
    if (wrong > 0.5) emit('wrongWay', me, { on: false });
    wrong = 0;
    emit('reset', me);
    return true;
  }

  // --- Geist ----------------------------------------------------------------------------------------------

  /** Nimmt die laufende Runde auf, genau zu den Zeiten 0, 1/rate, 2/rate, … */
  function record(car) {
    if (car.total < 0) return;
    if (frames.length / 3 > GHOST.maxSeconds * GHOST.rate) return;
    const at = frames.length / 3 / GHOST.rate;
    if (car.lapTime < at) return;
    const late = car.lapTime - at;
    const angle = wrapAngle(car.dir - pointAt(track, car.s).dir);
    const way = car.total - car.laps * track.length - car.speed * late;
    frames.push(Math.round(way * 100), Math.round(car.side * 100), Math.round(angle * 1000));
  }

  /** ghost von loadGhost, auch mitten im Lauf nach einer neuen Bestzeit. null: keiner. */
  function setGhost(next) {
    run.ghost = next && trial
      ? { id: 'ghost', carId: next.car, paint: next.paint, look: next.look, time: next.time, frames: next.frames, visible: false, ...poseOf(run.cars[0]) } : null;
    if (run.ghost) run.ghost.before = null;
  }

  function updateGhost(car) {
    const { ghost: other } = run;
    if (!other) return;
    const count = other.frames.length / 3;
    const f = car.lapTime * GHOST.rate;
    const seen = car.total >= 0 && count > 1 && car.lapTime <= other.time;
    other.before = seen && other.visible ? poseOf(other) : null;
    other.visible = seen;
    if (!seen) return;
    const i = Math.min(count - 2, Math.floor(f));
    const t = f - i;                          // hinter der letzten Aufnahme geradeaus weiter
    const value = (k) => {
      const at = (n) => other.frames[clamp(n, 0, count - 1) * 3 + k];
      if (t > 1 || i === 0 || i >= count - 2) return at(i) + (at(i + 1) - at(i)) * t;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
    };
    const s = value(0) / 100;
    const p = pointAt(track, s, clamp(value(1) / 100, -ROAD.limit, ROAD.limit));
    const speed = clamp((other.frames[(i + 1) * 3] - other.frames[i * 3]) / 100 * GHOST.rate, 0, 120);
    Object.assign(other, { x: p.x, y: p.y, z: p.z, dir: wrapAngle(p.dir + value(2) / 1000), speed, s: wrapWay(track, s) });
    other.wheel = (other.wheel ?? 0) + (speed * STEP) / 0.34;
    // Beim Sprung auf eine neue Runde nicht quer über die Karte zeichnen
    if (other.before && Math.hypot(other.before.x - other.x, other.before.z - other.z) > 5) other.before = null;
    other.before ??= poseOf(other);
  }
}

function poseOf(car) {
  const pose = { dir: car.dir };
  for (const k of POSE) pose[k] = car[k] ?? 0;
  return pose;
}

function between(car, t) {
  const { before } = car;
  const out = { ...car };
  if (!before) return out;
  for (const k of POSE) out[k] = before[k] + ((car[k] ?? 0) - before[k]) * t;
  out.dir = wrapAngle(before.dir + wrapAngle(car.dir - before.dir) * t);
  return out;
}

/** Auto i, wie es gerade zu zeichnen ist. */
export const shownCar = (run, i) => between(run.cars[i], run.blend);

/** Der Geist oder null, wenn keiner fährt. */
export const shownGhost = (run) => (run.ghost?.visible ? between(run.ghost, run.blend) : null);
