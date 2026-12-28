// Rennspiel – die Bühne: verbindet Strecke, Rennen und Bild. Führt die Kamera, macht Qualm,
// Funken und Gischt und senkt die Grafikstufe, wenn das Handy nicht mitkommt.
//
//   const stage = createStage(canvas)        wirft ohne WebGL 2
//   stage.loadTrack(trackId, light)          baut die Umgebung (auf dem Handy bis etwa 1 s, vorher die
//                                            Ladeanzeige zeigen); dieselbe noch einmal kostet nichts
//   stage.startRace(run, { carId, paint, look })   vor dem ersten Bild eines Laufs, auch beim Neustart;
//                                            look aus state.garage, darf fehlen
//   stage.drawRace(run, dt)                  je Bild nach run.advance(); in der Pause mit dt = 0
//   stage.showCar({ carId, paint, look, part, dt, panel })   Titel und Garage: das Auto auf der
//                                            geladenen Strecke, die Kamera kreist. Mit part (id aus
//                                            LOOKS) zeigt sie dieses Teil. panel: 'bottom' oder
//                                            'right' ist von Bedienfeldern verdeckt, sonst null
//   stage.turnCar(winkel)                    Garage: Auto mit dem Finger drehen
//   stage.setQuality('auto' | 0 bis 5)       Einstellung quality; im Test auch ?stufe=0…5
//   stage.setEffects(an)                     Einstellung effects: Wackeln und Tempo-Unschärfe
//   stage.pace(sekunden)                     je Bild die echte Zeit seit dem letzten, regelt die
//                                            Stufe; nicht nach Pausen und beim Laden
//   stage.resize()                           bei jeder Größenänderung
//   stage.level, stage.rate, stage.stats     Stufe, Bilder je Sekunde, Dreiecke (für Tests)

import { PAINTS } from './config.js';
import { createTrack, pointAt, wrapAngle } from './track.js';
import { SHAPES } from './tracks.js';
import { shownCar, shownGhost } from './race.js';
import { createLook } from './state.js';
import { createWorld } from './world.js';
import { lightOf } from './light.js';
import { LEVELS, colorOf, createRenderer } from './render.js';
import { carSpec } from './model.js';

const FIRST_LEVEL = 4;
const CALM = [8, 20, 60, 180];     // ruhige Sekunden vor der nächsten Stufe, je nachdem wie oft sie schon zu viel war
const MAX_PUFFS = 150;
const SMOKE_RANGE = 70;            // Meter, bis zu denen Gegner qualmen und spritzen
const SPOT = -34;                  // Titel und Garage: Weg vor der Startlinie
/**
 * Kamera je Teil in der Garage: yaw um das Auto (0 vorn, PI hinten), Höhe des Auges, Blickpunkt
 * [Höhe, längs] und wie viel näher sie herangeht.
 */
const VIEWS = {
  finish: { yaw: 0.75, eye: 1.6, at: [0.55, 0.3], near: 0.12 },
  spoiler: { yaw: 2.5, eye: 1.9, at: [0.95, -1.1], near: 0.34 },
  rims: { yaw: 1.2, eye: 0.8, at: [0.42, 0.85], near: 0.42 },
  tint: { yaw: 1.05, eye: 1.55, at: [0.85, 0], near: 0.3 },
  kit: { yaw: 0.8, eye: 1.05, at: [0.45, 0.2], near: 0.2 },
  hood: { yaw: 0.42, eye: 2.2, at: [0.7, 1], near: 0.32 },
  exhaust: { yaw: 2.85, eye: 0.85, at: [0.45, -1.4], near: 0.42 },
  stance: { yaw: 1.5, eye: 0.75, at: [0.5, 0], near: 0.2 },
  stripes: { yaw: 0.85, eye: 2.1, at: [0.55, 0.3], near: 0.12 },
  neon: { yaw: 1.05, eye: 1.5, at: [0.3, 0], near: 0.1 },
};
const PULSE = 1.8;                 // Sekunden je Pulsschlag des Unterbodenlichts, nie unter 1
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const paints = Object.fromEntries(Object.entries(PAINTS).map(([id, { color }]) => [id, colorOf(color)]));

export function createStage(canvas) {
  const view = createRenderer(canvas);
  const camera = { eye: [0, 0, 0], target: [0, 0, 1], up: [0, 1, 0], fov: 1, dir: 0, blur: 0, wide: 0, lift: 0, around: 0 };
  const pacing = { level: FIRST_LEVEL, times: [], sum: 0, wait: 1.5, tried: null, failed: LEVELS.map(() => 0), slow: 0, calm: 0, locked: false, rate: 0 };
  let loaded = null;               // { id, light, track }
  let own = { carId: 'nordwind', paint: 'kupfer', look: createLook() };
  let looks = [];                  // je Auto im Rennen; look aus run kann fehlen
  let focus = null;                // Garage: das Teil, auf das die Kamera sieht
  let near = 0;                    // 0 ganzes Auto, 1 ganz am Teil
  const spot = [0.55, 1.55, 0];    // Höhe des Blickpunkts, Höhe des Auges, Blickpunkt längs
  let held = false;                // das Auto wurde mit dem Finger gedreht
  let lean = new Map();            // Nicken, Neigen und Steigung je Auto, weich nachgeführt
  let puffs = [];
  let puffClock = 0;
  let clock = 0;
  let orbit = 0.7;
  let effects = true;

  const portrait = () => canvas.clientHeight > canvas.clientWidth;

  function loadTrack(id, light) {
    if (loaded?.id === id && loaded.light === light) return;
    const track = createTrack(SHAPES[id]);
    view.setWorld(createWorld(track, { light }));
    loaded = { id, light, track };
    puffs = [];
  }

  // --- Autos ------------------------------------------------------------------------------

  /** Ergänzt die Haltung aus race.js um alles, was nur das Bild braucht. */
  function dress(car, { carId, paint, look }, dt, key = car.id) {
    const road = pointAt(loaded.track, car.s);
    const slope = -Math.atan(road.slope) * Math.cos(car.dir - road.dir);
    if (!lean.has(key)) lean.set(key, { slope, pitch: 0, roll: 0 });
    const soft = lean.get(key);
    soft.slope += (slope - soft.slope) * ease(12, dt);
    soft.pitch += (clamp(-(car.accel ?? 0) * 0.0011, -0.018, 0.035) - soft.pitch) * ease(7, dt);
    soft.roll += (clamp((car.turn ?? 0) * car.speed * 0.0011, -0.055, 0.055) - soft.roll) * ease(7, dt);
    return { ...car, ...soft, carId, look, color: paints[paint] ?? paints.kupfer, roadDir: road.dir, climb: road.slope };
  }

  function startRace(run, { carId, paint, look }) {
    own = { carId, paint, look: createLook(look) };
    looks = run.cars.map((car, i) => (i === 0 ? own.look : createLook(car.look)));
    view.prepare(carId, true, own.look);
    run.cars.forEach((car, i) => { if (i > 0) view.prepare(car.carId, false, looks[i]); });
    // Allein auf der Strecke: der Geist kommt spätestens nach der ersten Bestzeit
    if (run.cars.length === 1) view.prepare(carId, false, own.look);
    if (run.ghost) view.prepare(run.ghost.carId ?? carId, false, createLook(run.ghost.look));
    view.warmUp([own, ...run.cars.slice(1).map((car, i) => ({ carId: car.carId, look: looks[i + 1] }))]);
    lean = new Map();
    puffs = [];
    const [me] = run.cars;
    Object.assign(camera, { dir: me.dir, wide: 0, lift: 0, around: 0, blur: 0 });
    pacing.wait = Math.max(pacing.wait, 1);
  }

  function drawRace(run, dt) {
    clock += dt;
    const cars = run.cars.map((car, i) => dress(shownCar(run, i), i === 0 ? own : { ...car, look: looks[i] }, dt));
    const spirit = shownGhost(run);
    const ghost = spirit && dress({ speed: 0, ...spirit }, { carId: spirit.carId ?? own.carId, look: createLook(run.ghost?.look) }, dt, 'geist');
    follow(run, cars[0], dt);
    view.draw({ cars, camera, ghost, puffs: updatePuffs(cars, dt), time: clock, neon: neonNow(own.look) });
  }

  // --- Kamera -----------------------------------------------------------------------------

  function follow(run, car, dt) {
    const { track } = loaded;
    const tall = portrait();
    const road = pointAt(track, car.s);
    const pull = clamp(car.speed / 80, 0, 1);
    camera.dir = wrapAngle(camera.dir + wrapAngle(car.dir + car.slip * 0.55 - camera.dir) * ease(7, dt));
    camera.wide += ((car.boosting ? 1 : 0) - camera.wide) * ease(3, dt);
    // Am Start schwenkt die Kamera hinter das Auto, im Ziel langsam daran vorbei
    if (run.phase === 'countdown') {
      const t = clamp((run.countdown - 0.9) / 2.1, 0, 1);
      camera.around = 0.85 * t * t * (3 - 2 * t);
    } else if (run.phase === 'finished') camera.around = Math.min(2.5, camera.around + dt * 0.45);
    else camera.around += -camera.around * ease(6, dt);
    const distance = (tall ? 6.6 : 6.2) + camera.wide * 0.9 + pull * 0.5;
    const height = (tall ? 2.3 : 2) - camera.wide * 0.15;
    const shake = effects && dt > 0 ? (car.hit ?? 0) * 0.09 + (car.scrape ? 0.02 : 0) + pull ** 4 * 0.008 + camera.wide * 0.01 : 0;
    const jolt = () => (Math.random() - 0.5) * 2 * shake;
    const dir = camera.dir + camera.around;
    const [s, c] = [Math.sin(dir), Math.cos(dir)];
    const behind = pointAt(track, car.s - distance).y;
    camera.lift += (behind - car.y - camera.lift) * ease(8, dt);
    camera.eye = [car.x - s * distance + jolt(), car.y + Math.max(camera.lift, -1.2) + height + jolt(), car.z - c * distance + jolt()];
    camera.target = [car.x + s * 9, car.y + road.slope * 9 + (tall ? 0.35 : 0.4), car.z + c * 9];
    const tilt = -car.roll * 0.35;
    camera.up = [c * tilt, 1, -s * tilt];
    lens((0.92 + pull * 0.2 + camera.wide * 0.16) * (tall ? 0.78 : 1.12), 0.6, 1.35);
    camera.blur = effects ? clamp((car.speed - 35) / 45, 0, 1) * 0.055 + camera.wide * 0.07 : 0;
  }

  /** Blickwinkel über die Breite festlegen, aber senkrecht begrenzen. */
  function lens(across, min, max) {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    camera.fov = clamp(2 * Math.atan(Math.tan(across / 2) / aspect), min, max);
  }

  /** Pulsieren atmet nur sanft; sind die Effekte aus, leuchtet es ruhig. */
  const neonNow = (look) => (look.neon === 'pulse' && effects ? 0.62 + 0.38 * Math.sin((clock / PULSE) * 2 * Math.PI) : 1);

  function showCar({ carId, paint, look, part = null, dt = 0, panel = null }) {
    clock += dt;
    const aim = VIEWS[part] ?? null;
    if (aim !== focus) {
      focus = aim;
      held = false;
    }
    // Hinschwenken, bis jemand das Auto selbst dreht; ohne Teil kreist die Kamera
    if (aim && !held) orbit += wrapAngle(aim.yaw - orbit) * ease(5, dt);
    else if (!aim) orbit += dt * 0.16;
    near += ((aim?.near ?? 0) - near) * ease(5, dt);
    [aim?.at[0] ?? 0.55, aim?.eye ?? 1.55, aim?.at[1] ?? 0].forEach((v, i) => { spot[i] += (v - spot[i]) * ease(5, dt); });
    const s = loaded.track.length + SPOT;
    const p = pointAt(loaded.track, s, -1.4);
    const car = dress({ x: p.x, y: p.y, z: p.z, dir: p.dir, s, slip: 0, steer: 0.25, wheel: 0, speed: 0, turn: 0, accel: 0, hit: 0, braking: false }, { carId, paint, look: createLook(look) }, 1, 'garage');
    const tall = portrait();
    const distance = (tall ? 7.6 : panel ? 8 : 6.6) * (1 - near);
    const [x, z] = [Math.sin(orbit + p.dir), Math.cos(orbit + p.dir)];
    const middle = [car.x + Math.sin(p.dir) * spot[2], car.z + Math.cos(p.dir) * spot[2]];
    camera.eye = [middle[0] + x * distance, car.y + spot[1], middle[1] + z * distance];
    // Das Auto in den freien Teil des Bildes rücken
    const across = panel === 'right' ? 2 * (1 - near) : 0;
    camera.target = [middle[0] + z * across, car.y + spot[0] - (panel === 'bottom' ? (1.5 + 0.35 * Math.min(1, near * 8)) * (1 - near) : 0), middle[1] - x * across];
    camera.up = [0, 1, 0];
    camera.blur = 0;
    lens(tall ? 0.72 : 0.95, 0.45, 1.25);
    view.draw({ cars: [car], camera, time: clock, neon: neonNow(car.look) });
  }

  // --- Qualm, Gischt, Funken, Turbo ---------------------------------------------------------

  function puffsOf(car, spray, tint, strength) {
    const { tail: [tx], back, wheels, pipes, width } = car.spec;
    const [s, c] = [Math.sin(car.dir), Math.cos(car.dir)];
    const at = (x, y, z) => [car.x + x * c + z * s, car.y + y, car.z - x * s + z * c];
    const wild = (k) => (Math.random() - 0.5) * k;
    const smoke = car.drifting && Math.abs(car.slip) > 0.12;
    if (smoke || (car.speed > 30 && Math.random() < (spray ? 0.55 : 0.3) * strength)) {
      for (const x of [wheels[2].x, wheels[3].x]) {
        const drops = spray && !smoke;
        puffs.push({
          p: at(x + wild(0.3), 0.2, wheels[2].z - 0.3), v: [wild(2) + s * car.speed * (drops ? 0.55 : 0.3), drops ? 1.5 : 0.8, wild(2) + c * car.speed * (drops ? 0.55 : 0.3)],
          size: 0.35, grow: smoke ? 3 : drops ? 2.6 : 2, life: drops ? 0.55 : 0.8, age: 0, color: tint, alpha: (smoke ? 0.2 : drops ? 0.13 : 0.045) * strength,
        });
      }
    }
    if (car.boosting) {
      for (const [x, y] of pipes) {
        puffs.push({ p: at(x, y, back - 0.2), v: [s * car.speed * 0.94, 0, c * car.speed * 0.94], size: 0.13 + Math.random() * 0.07, grow: -0.6, life: 0.1, age: 0, color: [0.35, 0.6, 1.6], alpha: -1 });
      }
    }
    if (car.scrape && car.speed > 8) {
      for (let i = 0; i < 2; i++) {
        puffs.push({ p: at(car.scrape * width, 0.4 + Math.random() * 0.3, wild(3)), v: [s * car.speed * 0.6 + wild(6), 2 + Math.random() * 3, c * car.speed * 0.6 + wild(6)], size: 0.05, grow: 0, life: 0.35, age: 0, color: [2.4, 1.3, 0.4], alpha: -1.5, fall: 14 });
      }
    }
    // Nachts leuchten die Rücklichter in die Nässe hinein
    if (lightOf(loaded.light).lamps > 0 && strength < 1 && Math.random() < 0.5) {
      for (const x of [tx, -tx]) puffs.push({ p: at(x, car.spec.tail[1], back - 0.1), v: [s * car.speed, 0, c * car.speed], size: 0.3, grow: 0, life: 0.05, age: 0, color: [1.6, 0.08, 0.04], alpha: car.braking ? -0.5 : -0.16 });
    }
  }

  function updatePuffs(cars, dt) {
    puffClock = Math.min(0.1, puffClock + dt);
    const light = lightOf(loaded.light);
    const bright = light.lamps > 0 ? (light.rain ? 0.6 : 0.2) : 1;
    const tint = (light.rain ? [0.6, 0.64, 0.7] : [0.62, 0.55, 0.48]).map((v) => v * bright);
    const near = cars.filter((car, i) => i === 0 || (Math.hypot(car.x - cars[0].x, car.z - cars[0].z) < SMOKE_RANGE))
      .map((car) => ({ ...car, spec: carSpec(car.carId, car.look) }));
    while (puffClock > 0.016) {
      puffClock -= 0.016;
      near.forEach((car, i) => { if (puffs.length < MAX_PUFFS - (i === 0 ? 0 : 40)) puffsOf(car, light.rain > 0, tint, i === 0 ? 1 : 0.6); });
    }
    puffs = puffs.filter((q) => {
      q.age += dt;
      if (q.age >= q.life) return false;
      q.v[1] -= (q.fall ?? 0) * dt;
      for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt;
      q.size += q.grow * dt;
      return true;
    });
    return puffs.map((q) => [...q.p, Math.max(0.01, q.size), ...q.color, q.alpha * (1 - q.age / q.life)]);
  }

  // --- Grafikstufe ----------------------------------------------------------------------------

  function setLevel(n) {
    Object.assign(pacing, { level: n, times: [], sum: 0, slow: 0, calm: 0, wait: 0.7 });
    view.setQuality(LEVELS[n]);
    resize();
  }

  function setQuality(value) {
    const fixed = new URLSearchParams(globalThis.location?.search ?? '').get('stufe');
    const wish = fixed !== null ? Number(fixed) || 0 : value;
    const auto = wish === 'auto';
    Object.assign(pacing, { locked: !auto, tried: null, failed: LEVELS.map(() => 0) });
    setLevel(auto ? FIRST_LEVEL : clamp(Math.round(Number(wish)) || 0, 0, LEVELS.length - 1));
  }

  /**
   * Entscheidet jede Sekunde. Runter geht es erst, wenn zwei Sekunden nacheinander viele
   * Bilder zu spät kommen: einzelne Hänger liegen nicht an der Grafik. Nach ruhiger Zeit geht es
   * wieder hoch; eine Stufe, die mehrmals zu viel war, bekommt immer längere Pausen.
   */
  function pace(dt) {
    if (!(dt > 0) || dt > 0.5) return;
    if (pacing.wait > 0) { pacing.wait -= dt; return; }
    pacing.times.push(dt);
    pacing.sum += dt;
    if (pacing.sum < 1) return;
    const middle = [...pacing.times].sort((a, b) => a - b)[pacing.times.length >> 1];
    const late = pacing.times.filter((t) => t > 1 / 56).length / pacing.times.length;
    pacing.rate = Math.round(pacing.times.length / pacing.sum);
    pacing.times = [];
    pacing.sum = 0;
    if (pacing.locked) return;
    if (pacing.rate < 52) {
      pacing.calm = 0;
      pacing.slow = late > 0.1 ? pacing.slow + 1 : 0;
      if (pacing.slow < 2) return;
      // Brachten zwei Stufen weniger nichts, bremst das Gerät selbst (z. B. Stromsparmodus)
      // Erst Stufe 0 beweist das: ein langsames Handy springt sonst auch dort nur zwischen ganzen Bildern
      if (pacing.tried && pacing.tried.level - pacing.level >= 2 && middle > pacing.tried.middle * 0.9 && middle < 1 / 27) {
        if (pacing.level > 0) {
          pacing.failed[pacing.level] += 1;
          setLevel(0);
        } else {
          pacing.locked = true;
          setLevel(pacing.tried.level);
        }
        return;
      }
      pacing.tried ??= { level: pacing.level, middle };
      if (pacing.level > 0) {
        pacing.failed[pacing.level] += 1;
        setLevel(pacing.level - 1);
      }
      return;
    }
    pacing.slow = 0;
    pacing.tried = null;
    pacing.calm += 1;
    const dense = globalThis.devicePixelRatio || 1;
    let top = 0;
    LEVELS.forEach((l, i) => { if (i === 0 || LEVELS[i - 1].pixels < dense) top = i; });
    const next = pacing.level + 1;
    if (next <= top && pacing.failed[next] < CALM.length && pacing.calm >= CALM[pacing.failed[next]]) setLevel(next);
  }

  function resize() {
    const pixels = Math.min(LEVELS[pacing.level].pixels, Math.max(1, globalThis.devicePixelRatio || 1));
    view.resize(canvas.clientWidth * pixels, canvas.clientHeight * pixels);
  }

  setQuality('auto');
  return {
    loadTrack, startRace, drawRace, showCar, setQuality, pace, resize,
    turnCar(angle) {
      orbit += angle;
      held = true;
    },
    setEffects(on) { effects = on === true; },
    get level() { return pacing.level; },
    get rate() { return pacing.rate; },
    get stats() { return view.stats; },
    get track() { return loaded?.track ?? null; },
  };
}
