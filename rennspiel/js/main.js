// Rennspiel (Prototyp) – verbindet Strecke, Auto, Bild und Eingabe. Passt die Auflösung an
// die Bildrate an. Mit ?stufe=0…5 in der Adresse bleibt die Grafikstufe fest.

import { ROAD, createTrack, pointAt, wrapAngle } from './track.js';
import { STEP, createCar, resetCar, stepCar } from './car.js';
import { createWorld } from './world.js';
import { LEVELS, createRenderer } from './render.js';
import { createInput } from './input.js';

const BEST_KEY = 'rennspiel-prototyp-bestzeit';
const $ = (id) => document.getElementById(id);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const app = $('app');
const track = createTrack();
const car = createCar(track);
car.bestLap = loadBest();
Object.assign(car, { pitch: 0, roll: 0, slope: 0, climb: 0, roadDir: 0 });

let view = null;
let input = null;
let mode = 'menu';                 // menu | drive | broken
let last = null;
let rest = 0;
let before = null;                 // Lage vor dem letzten Rechenschritt, zum Glätten
const camera = { eye: [0, 0, 0], target: [0, 0, 1], up: [0, 1, 0], fov: 1, dir: car.dir, blur: 0, wide: 0, lift: 0, around: 0 };
const puffs = [];
let puffClock = 0;

// --- Grafikstufe nach Bildrate ----------------------------------------------------------------

const fixed = new URLSearchParams(location.search).get('stufe');
const pacing = { level: fixed !== null ? clamp(Number(fixed) || 0, 0, LEVELS.length - 1) : 4, times: [], wait: 1.5, tried: null, best: LEVELS.length - 1, calm: 0, locked: fixed !== null };

function setLevel(n) {
  pacing.level = n;
  pacing.times = [];
  pacing.wait = 0.7;
  view.setQuality(LEVELS[n]);
  layout();
}

/** Entscheidet jede Sekunde: bei Rucklern eine Stufe runter, nach langer Ruhe wieder eine hoch. */
function pace(dt) {
  if (pacing.wait > 0) { pacing.wait -= dt; return; }
  pacing.times.push(dt);
  const total = pacing.times.reduce((a, b) => a + b, 0);
  if (total < 1) return;
  const middle = [...pacing.times].sort((a, b) => a - b)[pacing.times.length >> 1];
  const mean = total / pacing.times.length;
  const { width, height } = $('game');
  $('rate').textContent = `${Math.round(1 / mean)} Bilder/s · ${width}×${height} · Stufe ${pacing.level}`;
  pacing.times = [];
  if (pacing.locked) return;
  if (mean > 1 / 52) {
    pacing.calm = 0;
    // Brachten zwei Stufen weniger nichts, bremst das Gerät selbst (z. B. Stromsparmodus)
    if (pacing.tried && pacing.tried.level - pacing.level >= 2 && middle > pacing.tried.middle * 0.9 && middle < 1 / 27) {
      pacing.locked = true;
      setLevel(pacing.tried.level);
      return;
    }
    pacing.tried ??= { level: pacing.level, middle };
    if (pacing.level > 0) {
      pacing.best = Math.min(pacing.best, pacing.level - 1);
      setLevel(pacing.level - 1);
    }
    return;
  }
  pacing.tried = null;
  pacing.calm += 1;
  const top = LEVELS.findLastIndex((l, i) => i === 0 || LEVELS[i - 1].pixels < (window.devicePixelRatio || 1));
  if (pacing.calm >= 8 && pacing.level < Math.min(pacing.best, top)) {
    pacing.calm = 0;
    setLevel(pacing.level + 1);
  }
}

function layout() {
  if (!view) return;
  const pixels = Math.min(LEVELS[pacing.level].pixels, Math.max(1, window.devicePixelRatio || 1));
  view.resize(app.clientWidth * pixels, app.clientHeight * pixels);
}

// --- Bild ------------------------------------------------------------------------------------------

const POSE = ['x', 'y', 'z', 'dir', 'slip', 'steer', 'wheel', 'speed'];
const pose = () => Object.fromEntries(POSE.map((k) => [k, car[k]]));

/** Auto zwischen zwei Rechenschritten, damit es bei jeder Bildrate gleichmäßig rollt. */
function smooth(t) {
  const out = { ...car };
  if (!before) return out;
  for (const k of POSE) out[k] = before[k] + (k === 'dir' ? wrapAngle(car.dir - before.dir) : car[k] - before[k]) * t;
  return out;
}

function follow(shown, dt) {
  const ease = (rate) => 1 - Math.exp(-rate * dt);
  const road = pointAt(track, car.s);
  shown.roadDir = road.dir;
  shown.climb = road.slope;
  car.slope += (-Math.atan(road.slope) * Math.cos(car.dir - road.dir) - car.slope) * ease(12);
  car.pitch += (clamp(-car.accel * 0.0011, -0.018, 0.035) - car.pitch) * ease(7);
  car.roll += (clamp(car.turn * car.speed * 0.0011, -0.055, 0.055) - car.roll) * ease(7);
  Object.assign(shown, { slope: car.slope, pitch: car.pitch, roll: car.roll });

  const portrait = app.clientHeight > app.clientWidth;
  const pull = clamp(car.speed / 80, 0, 1);
  camera.dir = wrapAngle(camera.dir + wrapAngle(shown.dir + shown.slip * 0.55 - camera.dir) * ease(7));
  camera.wide += ((car.boosting ? 1 : 0) - camera.wide) * ease(3);
  const distance = (portrait ? 6.6 : 6.2) + camera.wide * 0.9 + pull * 0.5;
  const height = (portrait ? 2.3 : 2) - camera.wide * 0.15;
  const shake = (car.hit * 0.09 + (Math.abs(car.scrape) ? 0.02 : 0) + pull ** 4 * 0.008 + camera.wide * 0.01) * (mode === 'drive' ? 1 : 0);
  const jolt = () => (Math.random() - 0.5) * 2 * shake;
  const view = camera.dir + camera.around;
  const [s, c] = [Math.sin(view), Math.cos(view)];
  const under = pointAt(track, car.s - distance).y;
  camera.lift += (under - shown.y - camera.lift) * ease(8);
  camera.eye = [shown.x - s * distance + jolt(), shown.y + Math.max(camera.lift, -1.2) + height + jolt(), shown.z - c * distance + jolt()];
  camera.target = [shown.x + s * 9, shown.y + road.slope * 9 + (portrait ? 0.35 : 0.4), shown.z + c * 9];
  const tilt = -car.roll * 0.35;
  camera.up = [c * tilt, 1, -s * tilt];
  const aspect = app.clientWidth / Math.max(1, app.clientHeight);
  const across = (0.92 + pull * 0.2 + camera.wide * 0.16) * (portrait ? 0.78 : 1.12);
  // Blickwinkel über die Breite festlegen, aber senkrecht begrenzen
  camera.fov = clamp(2 * Math.atan(Math.tan(across / 2) / aspect), 0.6, 1.35);
  camera.blur = clamp((car.speed - 35) / 45, 0, 1) * 0.055 + camera.wide * 0.07;
}

function updatePuffs(shown, dt) {
  const [s, c] = [Math.sin(shown.dir), Math.cos(shown.dir)];
  const at = (x, y, z) => [shown.x + x * c + z * s, shown.y + y, shown.z - x * s + z * c];
  puffClock += dt;
  const smoke = car.drifting && Math.abs(car.slip) > 0.12;
  while (puffClock > 0.016) {
    puffClock -= 0.016;
    if (puffs.length > 130) continue;
    if (smoke || (car.speed > 30 && Math.random() < 0.3)) {
      for (const x of [0.8, -0.8]) {
        const strong = smoke ? 0.2 : 0.045;
        puffs.push({ p: at(x + (Math.random() - 0.5) * 0.3, 0.2, -1.6), v: [(Math.random() - 0.5) * 2 + s * car.speed * 0.3, 0.8, (Math.random() - 0.5) * 2 + c * car.speed * 0.3], size: 0.35, grow: smoke ? 3 : 2, life: 0.8, age: 0, color: [0.62, 0.55, 0.48], alpha: strong });
      }
    }
    if (car.boosting) {
      for (const x of [0.56, -0.56]) puffs.push({ p: at(x, 0.34, -2.45), v: [s * car.speed * 0.94, 0, c * car.speed * 0.94], size: 0.13 + Math.random() * 0.07, grow: -0.6, life: 0.1, age: 0, color: [0.35, 0.6, 1.6], alpha: -1 });
    }
    if (car.scrape && car.speed > 8) {
      for (let i = 0; i < 2; i++) puffs.push({ p: at(car.scrape * 1.0, 0.4 + Math.random() * 0.3, Math.random() * 3 - 1.5), v: [s * car.speed * 0.6 + (Math.random() - 0.5) * 6, 2 + Math.random() * 3, c * car.speed * 0.6 + (Math.random() - 0.5) * 6], size: 0.05, grow: 0, life: 0.35, age: 0, color: [2.4, 1.3, 0.4], alpha: -1.5, fall: 14 });
    }
  }
  for (let i = puffs.length - 1; i >= 0; i--) {
    const q = puffs[i];
    q.age += dt;
    if (q.age >= q.life) { puffs.splice(i, 1); continue; }
    q.v[1] -= (q.fall ?? 0) * dt;
    for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt;
    q.size += q.grow * dt;
  }
  return puffs.map((q) => [...q.p, Math.max(0.01, q.size), ...q.color, q.alpha * (1 - q.age / q.life)]);
}

// --- Anzeigen ----------------------------------------------------------------------------------------

const time = (t) => (t === null ? '–:––,–' : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')},${Math.floor((t * 10) % 10)}`);

function setText(id, text) {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}

function drawMap() {
  const xs = track.samples.map((p) => -p.x);
  const zs = track.samples.map((p) => -p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  $('map').setAttribute('viewBox', `${x0 - 45} ${z0 - 45} ${x1 - x0 + 90} ${z1 - z0 + 90}`);
  const path = `M${track.samples.filter((_, i) => i % 5 === 0).map((p) => `${-p.x | 0} ${-p.z | 0}`).join('L')}Z`;
  for (const line of $('map').querySelectorAll('path')) line.setAttribute('d', path);
}

function showNumbers(shown) {
  setText('speed', String(Math.round(car.speed * 3.6)));
  setText('time', time(car.progress < 0 ? 0 : car.lapTime));
  setText('best', time(car.bestLap));
  setText('lap', `Runde ${car.lap}`);
  $('turbo').style.transform = `scaleX(${car.turbo.toFixed(3)})`;
  app.classList.toggle('is-boosting', car.boosting);
  $('dot').setAttribute('transform', `translate(${(-shown.x).toFixed(1)} ${(-shown.z).toFixed(1)})`);
}

function loadBest() {
  try {
    const value = Number(localStorage.getItem(BEST_KEY));
    return value > 5 && Number.isFinite(value) ? value : null;
  } catch { return null; }
}

function saveBest() {
  try { localStorage.setItem(BEST_KEY, String(car.bestLap)); } catch { /* privater Modus */ }
}

let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('is-on'), 2600);
}

// --- Ablauf ---------------------------------------------------------------------------------------------

function setMode(next) {
  mode = next;
  app.dataset.mode = next;
  input?.clear();
  rest = 0;
  before = null;
}

function restart() {
  resetCar(track, car, track.length - 14);
  Object.assign(car, { progress: -14, lap: 1, lapTime: 0, lastLap: null, turbo: 0.4 });
  puffs.length = 0;
  camera.dir = car.dir;
  setMode('drive');
}

function frame(now) {
  if (mode === 'broken') return;
  requestAnimationFrame(frame);
  if (document.hidden) { last = null; return; }
  const dt = last === null ? 0 : (now - last) / 1000;
  last = now;
  const step = Math.min(0.1, Math.max(0, dt));
  if (mode === 'drive') {
    rest += step;
    const wanted = input.read();
    while (rest >= STEP) {
      rest -= STEP;
      before = pose();
      const old = car.bestLap;
      if (stepCar(track, car, wanted)) {
        const record = old === null || car.lastLap < old;
        if (record) saveBest();
        toast(record ? `Neue Bestzeit ${time(car.lastLap)}` : `Runde ${time(car.lastLap)}`);
      }
    }
  }
  const shown = smooth(rest / STEP);
  follow(shown, step);
  view.draw({ car: shown, camera, puffs: updatePuffs(shown, mode === 'drive' ? step : 0) });
  showNumbers(shown);
  if (dt > 0 && dt < 0.5) pace(dt);
}

function fail(title, text) {
  mode = 'broken';
  app.dataset.mode = 'broken';
  $('broken-title').textContent = title;
  $('broken-text').textContent = text;
}

function start() {
  try {
    view = createRenderer($('game'), createWorld(track));
  } catch (error) {
    console.error(error);
    fail('3D geht hier nicht', 'Dieses Spiel braucht WebGL 2. Auf dem iPhone ist es ab iOS 15 dabei; ein Update von iOS oder ein anderer Browser hilft meist.');
    return;
  }
  input = createInput($('drive'));
  $('game').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail('Das Bild wurde unterbrochen', 'Das Handy hat dem Spiel den Grafikspeicher entzogen. Lade es neu, die Bestzeit bleibt.');
  });
  $('play').addEventListener('click', () => setMode('drive'));
  $('restart').addEventListener('click', restart);
  $('pause').addEventListener('click', () => { if (mode === 'drive') openMenu(); });
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    if (mode === 'drive') openMenu();
    else if (mode === 'menu') setMode('drive');
  });
  const leave = () => { input.clear(); if (mode === 'drive') openMenu(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  window.addEventListener('blur', () => input.clear());
  window.addEventListener('pagehide', leave);
  new ResizeObserver(layout).observe(app);
  drawMap();
  setLevel(pacing.level);
  pacing.wait = 1.5;
  app.dataset.mode = 'menu';
  requestAnimationFrame(frame);
}

function openMenu() {
  $('menu-title').textContent = 'Pause';
  $('play').textContent = 'Weiterfahren';
  $('restart').hidden = false;
  setMode('menu');
}

$('reload').addEventListener('click', () => location.reload());
globalThis.rennspiel = { car, track, ROAD, pacing, camera, toMode: setMode };   // nur für Tests
// Erst die Ladeanzeige zeigen, dann rechnen
requestAnimationFrame(() => setTimeout(start, 30));
