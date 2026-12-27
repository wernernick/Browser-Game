// Rennspiel – Fahrgefühl eines Autos. Nur Rechnung: kein DOM, kein WebGL.
// Eingabe { steer: -1 links … 1 rechts, drift, turbo }, dazu { brake, gas: 0 bis 1 } für Gegner.
// Gas läuft von selbst. Drift-Taste: mit Lenken rutscht das Heck und lädt Turbo, ohne Lenken
// bremst sie.
//
// car.setup = createSetup({ stats, grip, steering, assist }) legt fest, wie es fährt:
//   stats     { top, accel, grip, turbo } aus carStats (state.js), Faktoren auf HANDLING
//   grip      Haftung des Wetters (LIGHTS)      steering  Faktor aus STEERING
//   assist    Lenkhilfe: das Auto dreht einen Teil der Kurve von selbst mit. Ohne sie schlägt es
//             entsprechend weiter ein; engste Kurve und Höchsttempo sind mit und ohne gleich.

import { ROAD, locate, pointAt, wrapAngle } from './track.js';

export const STEP = 1 / 120;

export const HANDLING = {
  topSpeed: 62, turboSpeed: 84,             // m/s
  accel: 17, turboAccel: 42, brake: 30, driftDrag: 3,
  turnSlow: 1.7, turnFast: 0.6,             // Drehung in rad/s bei wenig und viel Tempo, mit Lenkhilfe
  steerIn: 3.2, steerOut: 6.5,              // wie schnell die Lenkung einschlägt und zurückgeht (je s)
  steerCurve: 1.25,                          // über 1: beginnt sanft, kurzes Tippen wirkt nur wenig
  settle: 8,                                // wie schnell das Auto der Lenkung folgt
  driftTurn: 1.45,
  grip: 8, driftGrip: 2.6,                  // wie schnell das Auto wieder dorthin rollt, wohin es zeigt
  maxSlip: 0.75,
  curveHelp: 0.3,                           // Anteil der Kurve, den die Lenkhilfe übernimmt
  straighten: 1.2,                          // Lenkhilfe: ohne Lenken dreht sich das Auto sanft zur Straße
  turboUse: 0.3, turboFill: 1.6, turboIdle: 0.02,
  // Ab dieser Krümmung (1/Radius) und Schräglage lädt ein Drift voll; anderswo bremst er stärker
  driftCurve: 0.01, driftSlip: 0.18, driftWaste: 45,
  scrapeDrag: 15, scrapeSpeed: 24,          // an der Planke schleifen bremst bis auf dieses Tempo
  draftSpeed: 0.06, draftAccel: 5,          // voller Windschatten: mehr Höchsttempo und Zug
};

const H = HANDLING;
const PLAIN = { top: 1, accel: 1, grip: 1, turbo: 1 };
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const approach = (v, goal, rate) => v + clamp(goal - v, -rate, rate);

export function createSetup({ stats = PLAIN, grip = 1, steering = 1, assist = true } = {}) {
  const { top, accel, turbo } = stats;
  const hold = stats.grip * grip;
  // Der Anteil, den sonst die Lenkhilfe dreht, kommt ohne sie als mehr Einschlag dazu
  const reach = hold / (assist ? 1 : 1 - H.curveHelp);
  return {
    top: H.topSpeed * top,
    boost: H.topSpeed * top + (H.turboSpeed - H.topSpeed) * turbo,
    accel: H.accel * accel,
    boostAccel: H.accel * accel + (H.turboAccel - H.accel) * turbo,
    fill: H.turboFill * turbo,
    turnSlow: H.turnSlow * reach, turnFast: H.turnFast * reach, grip: H.grip * hold, driftGrip: H.driftGrip * hold,
    steerIn: H.steerIn * steering,
    curveHelp: assist ? H.curveHelp : 0, straighten: assist ? H.straighten : 0,
  };
}

/** Größte Drehung in rad/s bei diesem Tempo, ohne Drift und Lenkhilfe. */
export const agility = (setup, speed) =>
  setup.turnSlow + (setup.turnFast - setup.turnSlow) * clamp(speed / H.topSpeed, 0, 1);

export function createCar(track, setup = createSetup()) {
  const car = {
    setup,
    x: 0, y: 0, z: 0, dir: 0, speed: 0, slip: 0, turn: 0, steer: 0,
    drifting: false, boosting: false, braking: false, turbo: 0.4, wheel: 0, accel: 0, draft: 0,
    index: 0, s: 0, side: 0, hit: 0, impact: 0, scrape: 0,
    lap: 1, lapTime: 0, lastLap: null, bestLap: null,
    total: 0, laps: 0,              // Meter seit der Startlinie (davor negativ), volle Runden
  };
  placeCar(track, car, -14, 0);
  car.total = -14;
  return car;
}

/** Setzt das Auto gerade auf die Straße. Runde und gefahrener Weg bleiben. */
export function placeCar(track, car, s = car.s, side = 0, speed = 0) {
  const p = pointAt(track, s, side);
  Object.assign(car, {
    x: p.x, y: p.y, z: p.z, dir: p.dir, speed, slip: 0, turn: 0, steer: 0, hit: 0, impact: 0, scrape: 0,
    drifting: false, boosting: false, braking: false, accel: 0,
  });
  Object.assign(car, locate(track, car.x, car.z));
}

/** Wie viel ein Drift bringt (0 bis 1): voll in engen Kurven und in Richtung der Kurve, sonst nichts. */
const driftGain = (curve, car) => clamp((-Math.sign(curve) * car.slip) / H.driftSlip, 0, 1)
  * clamp((2 * Math.abs(curve)) / H.driftCurve - 1, 0, 1);

/**
 * Ein Rechenschritt. slip ist der Winkel zwischen Nase und Fahrtrichtung. true, wenn dabei
 * eine Runde voll wurde; lastLap ist dann auf Bruchteile des Schritts genau.
 */
export function stepCar(track, car, input) {
  const dt = STEP;
  const { setup } = car;
  const wish = clamp(Number(input.steer) || 0, -1, 1);
  // Gegenlenken geht so schnell wie Loslassen, damit das Auto fangbar bleibt
  const easing = wish === 0 || wish * car.steer < 0 ? H.steerOut : setup.steerIn;
  car.steer = approach(car.steer, wish, easing * dt);
  // Links und rechts sind aus Sicht des Fahrers; die Richtung wächst nach links.
  const steer = -Math.sign(car.steer) * Math.abs(car.steer) ** H.steerCurve;
  const road = pointAt(track, car.s);
  const heading = wrapAngle(road.dir - car.dir);

  const key = input.drift === true;
  const sliding = Math.abs(car.steer) > 0.25 || Math.abs(car.slip) > 0.15;
  car.drifting = key && car.speed > 16 && sliding;
  car.braking = input.brake === true || (key && !car.drifting && (wish === 0 || car.speed > 12));
  car.boosting = input.turbo === true && car.turbo > 0 && !car.braking;
  const gain = car.drifting ? driftGain(road.curve, car) : 0;
  car.turbo = clamp(car.turbo + dt * (car.boosting ? -H.turboUse
    : H.turboIdle + (car.drifting ? setup.fill * gain : 0)), 0, 1);

  // Tempo
  const before = car.speed;
  const pull = 1 + H.draftSpeed * car.draft;
  const top = (car.boosting ? setup.boost : setup.top) * pull;
  const gas = clamp(input.gas ?? 1, 0, 1);
  if (car.braking) car.speed = Math.max(0, car.speed - H.brake * dt);
  else if (car.speed < top) {
    const power = (car.boosting ? setup.boostAccel : setup.accel) + H.draftAccel * car.draft;
    car.speed += gas * (power * (1 - (car.speed / top) ** 2) + 0.2) * dt;
  } else car.speed -= 9 * dt;
  car.speed -= road.slope * Math.cos(heading) * 6 * dt;
  car.speed -= Math.abs(car.slip) * (car.drifting ? H.driftDrag + H.driftWaste * (1 - gain) : 9) * dt;

  // Drehen
  const roll = Math.min(1, car.speed / 8);
  let goal = steer * agility(setup, car.speed) * roll * (car.drifting ? H.driftTurn : 1);
  goal += road.curve * car.speed * setup.curveHelp * Math.max(0, Math.cos(heading));
  if (wish === 0) goal += clamp(heading, -0.5, 0.5) * setup.straighten * roll;
  if (Math.abs(heading) > 1.4) goal += Math.sign(heading) * 1.5;      // niemand bleibt verkehrt herum stehen
  car.turn += (goal - car.turn) * Math.min(1, H.settle * dt);
  car.dir = wrapAngle(car.dir + car.turn * dt);
  const grip = car.drifting ? setup.driftGrip : setup.grip;
  car.slip = clamp((car.slip - car.turn * dt) * Math.exp(-grip * dt), -H.maxSlip, H.maxSlip);

  const way = car.dir + car.slip;
  car.x += Math.sin(way) * car.speed * dt;
  car.z += Math.cos(way) * car.speed * dt;
  car.wheel += (car.speed * dt) / 0.34;

  const last = car.s;
  Object.assign(car, locate(track, car.x, car.z, car.index));
  touchBarrier(track, car);
  car.speed = Math.max(0, car.speed);
  car.accel = (car.speed - before) / dt;
  car.y = pointAt(track, car.s).y;
  return countWay(track, car, last);
}

/** Leitplanke: hält das Auto auf der Straße. impact ist das Tempo des Aufpralls in diesem Schritt. */
function touchBarrier(track, car) {
  const dt = STEP;
  car.hit = Math.max(0, car.hit - dt * 3);
  car.impact = 0;
  car.scrape = 0;
  if (Math.abs(car.side) <= ROAD.limit) return;
  const wall = Math.sign(car.side);
  const p = pointAt(track, car.s, wall * ROAD.limit);
  const into = Math.sin(car.dir + car.slip - p.dir) * wall;
  car.x = p.x;
  car.z = p.z;
  car.side = wall * ROAD.limit;
  car.scrape = wall;
  if (into > 0) {
    car.impact = into * car.speed;
    if (car.impact > 5) car.hit = Math.min(1, car.impact / 25);
    car.speed *= 1 - Math.min(0.45, into * 0.9);
    // Entlang der Planke weiter, Nase leicht zurück zur Straße
    const out = p.dir - wall * (0.012 + Math.min(0.1, into * 0.25));
    car.dir = wrapAngle(car.dir + wrapAngle(out - car.dir) * 0.6);
    car.slip = clamp(wrapAngle(out - car.dir), -H.maxSlip, H.maxSlip);
    car.turn = 0;
  }
  if (car.speed > H.scrapeSpeed) car.speed = Math.max(H.scrapeSpeed, car.speed - H.scrapeDrag * dt);
}

/** Zählt Weg und Runden. Zurückrollen über die Linie bringt keine zweite Runde. */
function countWay(track, car, last) {
  let moved = car.s - last;
  if (moved < -track.length / 2) moved += track.length;
  if (moved > track.length / 2) moved -= track.length;
  const from = car.total;
  car.total += moved;
  car.lapTime += STEP;
  const line = car.laps * track.length;
  const late = (over) => (moved > 0 ? (over / moved) * STEP : 0);   // Zeit seit der Linie
  if (car.laps === 0 && from < 0 && car.total >= 0) car.lapTime = late(car.total);
  if (car.total < line + track.length) return false;
  const rest = late(car.total - line - track.length);
  car.lastLap = car.lapTime - rest;
  car.bestLap = car.bestLap === null ? car.lastLap : Math.min(car.bestLap, car.lastLap);
  car.lapTime = rest;
  car.laps += 1;
  car.lap = car.laps + 1;
  return true;
}
