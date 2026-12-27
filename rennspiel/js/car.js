// Rennspiel (Prototyp) – Fahrgefühl. Nur Rechnung: kein DOM, kein WebGL.
// Eingabe { steer: -1 links … 1 rechts, drift, turbo }. Gas läuft von selbst.
// Drift-Taste: mit Lenken rutscht das Heck und lädt Turbo, ohne Lenken bremst sie.

import { ROAD, locate, pointAt, wrapAngle } from './track.js';

export const STEP = 1 / 120;

export const HANDLING = {
  topSpeed: 62, turboSpeed: 80,             // m/s
  accel: 17, turboAccel: 24, brake: 30, driftDrag: 4,
  turnSlow: 1.7, turnFast: 0.54,            // Drehung in rad/s bei wenig und viel Tempo
  steerIn: 3.6, steerOut: 6.5,              // wie schnell die Lenkung einschlägt und zurückgeht (je s)
  steerCurve: 1.2,                          // über 1: beginnt sanft, kurzes Tippen wirkt nur wenig
  settle: 8,                                // wie schnell das Auto der Lenkung folgt
  driftTurn: 1.45,
  grip: 8, driftGrip: 1.9,                  // wie schnell das Auto wieder dorthin rollt, wohin es zeigt
  maxSlip: 0.75,
  curveHelp: 0.55,                          // Anteil der Kurve, den das Auto von selbst mitlenkt
  straighten: 1.9,                          // ohne Lenken dreht es sich sanft zur Straße
  turboUse: 0.3, turboFill: 0.55, turboIdle: 0.02,
};

const H = HANDLING;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const approach = (v, goal, rate) => v + clamp(goal - v, -rate, rate);

export function createCar(track) {
  const car = {
    x: 0, y: 0, z: 0, dir: 0, speed: 0, slip: 0, turn: 0, steer: 0,
    drifting: false, boosting: false, braking: false, turbo: 0.4, wheel: 0, accel: 0,
    index: 0, s: 0, side: 0, hit: 0, scrape: 0,
    lap: 1, lapTime: 0, lastLap: null, bestLap: null, progress: 0,
  };
  resetCar(track, car, track.length - 14);
  car.progress = -14;
  return car;
}

export function resetCar(track, car, s = car.s) {
  const p = pointAt(track, s, 0);
  Object.assign(car, { x: p.x, y: p.y, z: p.z, dir: p.dir, speed: 0, slip: 0, turn: 0, steer: 0, hit: 0 });
  Object.assign(car, locate(track, car.x, car.z));
}

/** Ein Rechenschritt. slip ist der Winkel zwischen Fahrtrichtung und Nase. */
export function stepCar(track, car, input) {
  const dt = STEP;
  const wish = clamp(input.steer || 0, -1, 1);
  // Gegenlenken geht so schnell wie Loslassen, damit das Auto fangbar bleibt
  const easing = wish === 0 || wish * car.steer < 0 ? H.steerOut : H.steerIn;
  car.steer = approach(car.steer, wish, easing * dt);
  // Links und rechts sind aus Sicht des Fahrers; die Richtung wächst nach links.
  const steer = -Math.sign(car.steer) * Math.abs(car.steer) ** H.steerCurve;
  const road = pointAt(track, car.s);
  const pace = clamp(car.speed / H.topSpeed, 0, 1);

  const key = input.drift === true;
  car.drifting = key && car.speed > 16 && (Math.abs(car.steer) > 0.25 || Math.abs(car.slip) > 0.15);
  car.braking = key && !car.drifting;
  car.boosting = input.turbo === true && car.turbo > 0 && !car.braking;
  car.turbo = clamp(car.turbo + dt * (car.boosting ? -H.turboUse
    : H.turboIdle + (car.drifting ? H.turboFill * Math.abs(car.slip) : 0)), 0, 1);

  // Tempo
  const before = car.speed;
  const top = car.boosting ? H.turboSpeed : H.topSpeed;
  if (car.braking && (wish === 0 || car.speed > 12)) car.speed = Math.max(0, car.speed - H.brake * dt);
  else if (car.speed < top) car.speed += (car.boosting ? H.turboAccel : H.accel) * (1 - (car.speed / top) ** 2) * dt + 0.2 * dt;
  else car.speed -= 9 * dt;
  car.speed -= road.slope * 6 * dt;
  car.speed -= Math.abs(car.slip) * (car.drifting ? H.driftDrag : 9) * dt;

  // Drehen
  const heading = wrapAngle(road.dir - car.dir);
  const agility = H.turnSlow + (H.turnFast - H.turnSlow) * pace;
  let goal = steer * agility * Math.min(1, car.speed / 8) * (car.drifting ? H.driftTurn : 1);
  goal += road.curve * car.speed * H.curveHelp;
  if (wish === 0) goal += clamp(heading, -0.5, 0.5) * H.straighten * Math.min(1, car.speed / 8);
  if (Math.abs(heading) > 1.4) goal += Math.sign(heading) * 1.5;
  car.turn += (goal - car.turn) * Math.min(1, H.settle * dt);
  car.dir = wrapAngle(car.dir + car.turn * dt);
  car.slip = clamp((car.slip - car.turn * dt) * Math.exp(-(car.drifting ? H.driftGrip : H.grip) * dt), -H.maxSlip, H.maxSlip);

  const way = car.dir + car.slip;
  car.x += Math.sin(way) * car.speed * dt;
  car.z += Math.cos(way) * car.speed * dt;
  car.wheel += (car.speed * dt) / 0.34;

  // Leitplanke
  const last = car.s;
  Object.assign(car, locate(track, car.x, car.z, car.index));
  car.hit = Math.max(0, car.hit - dt * 3);
  car.scrape = 0;
  if (Math.abs(car.side) > ROAD.limit) {
    const wall = Math.sign(car.side);
    const p = pointAt(track, car.s, wall * ROAD.limit);
    const into = Math.sin(way - p.dir) * wall;
    car.x = p.x;
    car.z = p.z;
    car.side = wall * ROAD.limit;
    car.scrape = wall;
    if (into > 0) {
      const impact = into * car.speed;
      if (impact > 5) car.hit = Math.min(1, impact / 25);
      car.speed *= 1 - Math.min(0.4, into * 0.75);
      // Entlang der Planke weiter, Nase leicht zurück zur Straße
      const out = p.dir - wall * (0.012 + Math.min(0.1, into * 0.25));
      car.dir = wrapAngle(car.dir + wrapAngle(out - car.dir) * 0.6);
      car.slip = clamp(wrapAngle(out - car.dir), -H.maxSlip, H.maxSlip);
      car.turn = 0;
    }
    car.speed *= 1 - 0.25 * dt;
  }
  car.speed = Math.max(0, car.speed);
  car.accel = (car.speed - before) / dt;
  car.y = pointAt(track, car.s).y;

  // Runden: nur wer die ganze Strecke gefahren ist, bekommt eine Zeit
  let moved = car.s - last;
  if (moved < -track.length / 2) moved += track.length;
  if (moved > track.length / 2) moved -= track.length;
  const from = car.progress;
  car.progress += moved;
  car.lapTime += dt;
  if (from < 0 && car.progress >= 0) car.lapTime = 0;
  if (car.progress < track.length) return false;
  car.progress -= track.length;
  car.lastLap = car.lapTime;
  car.bestLap = car.bestLap === null ? car.lapTime : Math.min(car.bestLap, car.lapTime);
  car.lapTime = 0;
  car.lap += 1;
  return true;
}
