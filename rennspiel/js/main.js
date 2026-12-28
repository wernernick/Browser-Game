// Rennspiel – App-Start, Menüwege, Rennablauf, Speichern und Ton.

import { CARS, CUPS, DRIVERS, LOOKS, PAINTS, TRACKS, TROPHIES } from './config.js';
import {
  STORAGE_KEY, abandonCup, addDistance, buyCar, buyLook, buyUpgrade, changeSetting, clearSave, createCupRace, createLook,
  createSingleRace, createTrial, finishRace, isTrackOpen, loadGhost, loadState, lookPrice, myStats, ownsCar, paintCar,
  recordLap, recordOf, saveGhost, saveState, selectCar, setLook, startCup, unlockTrophy,
} from './state.js';
import { SHAPES } from './tracks.js';
import { createRun } from './race.js';
import { createStage } from './stage.js';
import { createHud } from './hud.js';
import { createSound, songFor } from './sound.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import {
  fillBroken, fillConfirm, fillCup, fillCups, fillGarage, fillPause, fillResult, fillSettings, fillTitle, fillTracks,
  fillTrophies, panelOf, setLoading, triedLook,
} from './screens.js';

const STATUS_TEXT = {
  corrupt: 'Der Spielstand war beschädigt. Eine Sicherung wurde angelegt.',
  newer: 'Der Spielstand stammt aus einer neueren Version. Eine Sicherung wurde angelegt.',
  unavailable: 'Speichern ist in diesem Browser nicht möglich.',
};
const AFTER_FINISH = 2.6;        // Sekunden von der Ziellinie bis zum Ergebnis
const GET_READY = 1.2;           // so lange steht das Rennen nach der Pause noch still
const CAR_IDS = Object.keys(CARS);
const PAINTED = new Set(['finish', 'tint', 'stripes', 'rimColor', 'stripeColor', 'neonColor']);   // klingt nach Lack statt nach Werkzeug
/** Einzelrennen und Zeitfahren teilen sich einen Bildschirm. */
const SCREEN_OF = { single: 'tracks', trial: 'tracks' };

const $ = (id) => document.getElementById(id);
const { state, status } = loadState();
const sound = createSound();
const input = createInput($('drive'));
const hud = createHud();
const told = new Set(state.trophies);          // Erfolge, die schon angezeigt wurden
const ghosts = new Map();                      // Geister dieser Sitzung, falls Speichern nicht geht
const choices = { single: { track: 'kai' }, trial: { track: 'kai' } };
/** tried: { part, option }, was am Auto nur anprobiert ist; steht nie im Spielstand. */
const garage = { car: state.car, tab: 'look', part: 'finish', tried: null };

let stage = null;                // null = kein WebGL 2
let screen = 'load';             // null = es wird gefahren
let way = ['title'];             // Weg durch die Menüs, der letzte ist offen
let question = null;             // bei 'confirm': was „Ja“ auslöst
let loaded = null;               // { track, light } der gebauten Umgebung
let race = null;
let run = null;                  // null = kein Rennen offen
let ending = null;               // nach der Ziellinie: { wait, result, order }
let hold = 0;                    // Sekunden bis zum Weiterfahren nach der Pause
let left = false;                // Seite während des Ladens verlassen
let last = null;
let stale = false;               // ein anderer Tab hat inzwischen gespeichert
let saveFailed = false;

/** Die Fahrt steht: Pause samt Unterseiten. */
const frozen = () => run !== null && screen !== null && screen !== 'result';
const quiet = () => document.hidden || frozen() || screen === 'broken';

function persist() {
  if (stale) return;
  const ok = saveState(state);
  if (!ok && !saveFailed) ui.notice(STATUS_TEXT.unavailable);
  saveFailed = !ok;
}

/** Neue Erfolge seit dem letzten Aufruf. */
function freshTrophies() {
  const fresh = state.trophies.filter((id) => !told.has(id));
  fresh.forEach((id) => told.add(id));
  return fresh;
}

function announceTrophies() {
  const fresh = freshTrophies();
  if (fresh.length === 0) return;
  sound.play('trophy');
  ui.notice(`Erfolg: ${fresh.map((id) => TROPHIES[id].name).join(', ')}`);
}

// --- Menüs -----------------------------------------------------------------------------------

const fill = {
  title: () => fillTitle(state),
  cups: () => fillCups(state),
  cup: () => fillCup(state),
  single: () => fillTracks(state, 'single', choices.single),
  trial: () => fillTracks(state, 'trial', choices.trial),
  garage: () => fillGarage(state, garage.car, garage.tab, garage),
  settings: () => fillSettings(state),
  trophies: () => fillTrophies(state),
  pause: () => fillPause(race),
};

function open(name) {
  screen = name;
  ui.show(name);
  input.enabled = name === null;
  sound.pause(quiet());
  draw(0);
}

const refresh = () => fill[way.at(-1)]?.();

function go(...path) {
  way = path;
  question = null;
  garage.tried = null;
  refresh();
  open(SCREEN_OF[way.at(-1)] ?? way.at(-1));
  if (screen === 'tracks') $('tracks').querySelector('.is-on')?.scrollIntoView({ block: 'nearest' });
}

function ask(text, yes) {
  question = yes;
  fillConfirm(text);
  open('confirm');
}

function openMenu(...path) {
  run = null;
  race = null;
  ending = null;
  hold = 0;
  sound.park();
  sound.music('menu');
  go(...path);
}

function fail(title, text) {
  run = null;
  sound.park();
  sound.music(null);
  fillBroken(title, text);
  open('broken');
}

const imageLost = () => fail('Das Bild wurde unterbrochen', 'Das Handy hat dem Spiel den Grafikspeicher entzogen. Lade es neu, dein Spielstand bleibt.');

// --- Rennen ----------------------------------------------------------------------------------

/** Baut die Umgebung, wenn nötig hinter der Ladeanzeige. false, wenn das Bild verloren ging. */
async function load({ track, light }) {
  if (loaded?.track === track && loaded.light === light) return true;
  setLoading(`${TRACKS[track].name} wird gebaut …`);
  open('load');
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  if (screen === 'broken') return false;
  try {
    stage.loadTrack(track, light);
  } catch (error) {
    console.error(error);
    imageLost();
    return false;
  }
  loaded = { track, light };
  last = null;                   // die Ladezeit zählt nicht als Bild
  return true;
}

async function begin(next) {
  if (!next) {
    sound.play('no');
    return;
  }
  left = false;
  if (!await load(next)) return;
  race = next;
  startRun();
  if (left) pause();
}

/** Der Geist zur Bestzeit; ohne Speicher der aus dieser Sitzung. */
function ghostFor(track) {
  const saved = loadGhost(state, track);
  if (saved) return saved;
  const own = ghosts.get(track);
  return own && own.time === recordOf(state, track)?.time ? own : null;
}

function startRun() {
  const { steering, assist } = state.settings;
  const trial = race.mode === 'trial';
  run = createRun(race, {
    shape: SHAPES[race.track], stats: myStats(state), steering, assist, ghost: trial ? ghostFor(race.track) : null,
  });
  ending = null;
  hold = 0;
  sound.park();
  const { paint, look } = state.garage[state.car];
  stage.startRace(run, { carId: state.car, paint, look });
  hud.start(run, { trial, best: trial ? recordOf(state, race.track)?.time : null });
  open(null);
  sound.music(songFor(race));
}

/** Gefahrene Meter gutschreiben, auch bei abgebrochenen Rennen. */
function countDistance() {
  const { meters, driftMeters } = run.takeDistance();
  addDistance(state, meters, driftMeters);
}

function leaveRun() {
  countDistance();
  persist();
}

/** Im Ziel: sofort werten und speichern, erst dann feiern. */
function score({ order, trophies }) {
  countDistance();
  const result = finishRace(state, race, order);
  if (result) trophies.forEach((id) => unlockTrophy(state, id));
  persist();
  if (result) ending = { wait: AFTER_FINISH, result, order };
  else openMenu(...menuAfter(race));
}

function trialLap({ time, frames }) {
  countDistance();
  const { track } = race;
  const record = recordLap(state, track, time);
  persist();
  if (!record || !frames) return;
  const { car } = recordOf(state, track);
  const { paint, look } = state.garage[car];
  // Das Aussehen als Kopie: Der Geist soll beim Umbauen nicht mitwechseln
  ghosts.set(track, { time, car, paint, look: createLook(look), frames });
  if (!stale) saveGhost(state, track, frames);
  run.setGhost(ghostFor(track));
}

function showResult() {
  const { result, order } = ending;
  const fresh = freshTrophies();
  ending = null;
  sound.park();
  sound.music('menu');
  if (fresh.length > 0) sound.play('trophy');
  fillResult(race, result, order, fresh);
  open('result');
}

function pause() {
  if (screen !== null) return;
  if (ending) {
    showResult();                // schon gewertet, da gibt es nichts anzuhalten
    return;
  }
  leaveRun();
  go('pause');
}

function resume() {
  open(null);
  if (run.phase !== 'racing') return;
  hold = GET_READY;
  hud.toast('Gleich geht es weiter …');
}

/** Wohin es nach einem Rennen oder Abbruch geht. */
function menuAfter({ mode }) {
  if (mode !== 'cup') return ['title', mode];
  return state.cup ? ['title', 'cups', 'cup'] : ['title', 'cups'];
}

// --- Knöpfe ----------------------------------------------------------------------------------

function applySettings() {
  sound.set(state.settings);
  stage.setEffects(state.settings.effects);
  run?.setControls(state.settings);
}

function turnGarage(step) {
  garage.car = CAR_IDS[(CAR_IDS.indexOf(garage.car) + step + CAR_IDS.length) % CAR_IDS.length];
  garage.tried = null;
  refresh();
}

/** Nach einem Kauf oder einer Wahl in der Garage. */
function changed(ok, name) {
  sound.play(ok ? name : 'no');
  if (!ok) return;
  persist();
  refresh();
  announceTrophies();
}

/** Eigenes und Gratis-Teile sind sofort montiert, alles andere nur anprobiert, bis man es kauft. */
function pickLook(part, option) {
  const { car } = garage;
  if (lookPrice(state, car, part, option) > 0) {
    garage.tried = { part, option };
    sound.play('tap');
    refresh();
    return;
  }
  // Eine Farbe gilt dem Teil daneben: Was dort anprobiert ist, bleibt am Auto
  if (!LOOKS[part]?.colorOf) garage.tried = null;
  changed(setLook(state, car, part, option), PAINTED.has(part) ? 'paint' : 'tune');
}

function purchaseLook() {
  const { car, tried } = garage;
  const ok = tried !== null && buyLook(state, car, tried.part, tried.option);
  if (ok) garage.tried = null;
  changed(ok, 'buy');
}

function openCup(id) {
  if (!startCup(state, id)) return;
  persist();
  go('title', 'cups', 'cup');
}

const actions = {
  show({ id }) {
    if (id === 'garage') garage.car = state.car;
    if (id === 'cups' && state.cup) go('title', 'cups', 'cup');
    else go(...way, id);
  },
  back: () => go(...way.slice(0, -1)),

  'cup-start': ({ id }) => {
    if (!state.cup) {
      openCup(id);
      return;
    }
    ask({ title: 'Neuen Pokal beginnen?', text: `Der offene ${CUPS[state.cup.id].name} wird dabei aufgegeben.`, yes: 'Neu beginnen' }, () => openCup(id));
  },
  'cup-race': () => begin(createCupRace(state)),
  'cup-abandon': () => ask({ title: 'Pokal aufgeben?', text: 'Die Punkte dieses Pokals gehen verloren, dein Preisgeld behältst du.', yes: 'Aufgeben' }, () => {
    abandonCup(state);
    persist();
    go('title', 'cups');
  }),

  track({ id }) {
    choices[way.at(-1)] = { ...choices[way.at(-1)], track: id, light: undefined };
    refresh();
  },
  laps({ value }) {
    choices.single.laps = JSON.parse(value);
    refresh();
  },
  light({ value }) {
    choices.single.light = JSON.parse(value);
    refresh();
  },
  start() {
    const { track, laps, light } = choices[way.at(-1)];
    begin(way.at(-1) === 'trial' ? createTrial(state, track) : createSingleRace(state, track, { laps, light }));
  },

  'car-prev': () => turnGarage(-1),
  'car-next': () => turnGarage(1),
  'car-buy'() {
    garage.tried = null;
    changed(buyCar(state, garage.car), 'buy');
  },
  'car-select': () => changed(selectCar(state, garage.car), 'tap'),
  tab({ id }) {
    garage.tab = id;
    garage.tried = null;
    refresh();
  },
  part({ id }) {
    garage.part = id;
    garage.tried = null;
    refresh();
  },
  look: ({ id, value }) => pickLook(JSON.parse(value), id),
  'look-buy': purchaseLook,
  paint: ({ id }) => changed(paintCar(state, garage.car, id), 'paint'),
  upgrade: ({ id }) => changed(buyUpgrade(state, garage.car, id), 'tune'),

  pause,
  resume,
  restart: startRun,
  quit() {
    const path = menuAfter(race);
    openMenu(...path);
    announceTrophies();
  },
  'reset-car': () => run?.reset(),

  next: () => openMenu(...menuAfter(race)),
  again: () => begin(createSingleRace(state, race.track, race)),

  set({ id, value }) {
    if (!changeSetting(state, id, JSON.parse(value))) return;
    applySettings();
    if (id === 'quality') stage.setQuality(state.settings.quality);
    sound.unlock();              // war beides aus, gibt es noch keinen Ton
    persist();
    refresh();
    draw(0);
  },
  'clear-save': () => ask({ title: 'Von vorn beginnen?', text: 'Autos, Preisgeld, Pokale, Bestzeiten und Einstellungen werden gelöscht.', yes: 'Alles löschen' }, () => {
    clearSave();
    stale = true;                // beim Verlassen nicht noch einmal speichern
    location.reload();
  }),
  confirm: () => question?.(),
  cancel: () => go(...way),
  reload: () => location.reload(),
};
const ownSound = new Set(['car-buy', 'car-select', 'look', 'look-buy', 'paint', 'upgrade', 'cup-race', 'start']);
const tapped = Object.fromEntries(Object.entries(actions).map(([name, act]) => [name, (data) => {
  if (!ownSound.has(name)) sound.play('tap');
  act(data);
}]));

const ui = createUI(tapped, {
  touched() {
    sound.pause(quiet());        // nach der Rückkehr spielt Musik erst mit der ersten Berührung
    sound.unlock();
  },
  escape() {
    if (screen === null) pause();
    else if (screen === 'pause') resume();
    else if (screen === 'confirm') actions.cancel();
    else if (!['load', 'broken', 'result'].includes(screen) && way.length > 1) actions.back();
  },
  turned: (angle) => stage.turnCar(angle),
});

// --- Ablauf ----------------------------------------------------------------------------------

function drive(dt) {
  if (hold > 0) {
    hold -= dt;
    return 0;
  }
  run.advance(dt, input.read());
  const events = run.drainEvents();
  hud.handle(events);
  sound.handle(events, run);
  for (const event of events) {
    if (event.car !== 'player') continue;
    if (event.type === 'finish') score(event);
    else if (event.type === 'lap' && race.mode === 'trial') trialLap(event);
  }
  return dt;
}

function draw(dt) {
  if (!loaded || screen === 'load' || screen === 'broken') return;
  if (run) {
    stage.drawRace(run, dt);
    if (screen === null) hud.draw(run);
    return;
  }
  const inGarage = screen === 'garage';
  const carId = inGarage ? garage.car : state.car;
  const mine = ownsCar(state, carId);
  stage.showCar({
    carId, dt, panel: panelOf(screen),
    paint: mine ? state.garage[carId].paint : shopPaint(carId),
    look: triedLook(state, carId, inGarage ? garage.tried : null),
    part: inGarage && mine && garage.tab === 'look' ? garage.part : null,
  });
}

/** Autos im Laden zeigen den Lack ihres Fahrers, sonst den ersten. */
const shopPaint = (carId) => Object.values(DRIVERS).find(({ car }) => car === carId)?.paint ?? Object.keys(PAINTS)[0];

function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0 : Math.max(0, (now - last) / 1000);
  last = now;
  if (screen !== null && !['title', 'garage', 'result'].includes(screen)) return;
  stage.pace(dt);                // vor dem Zeichnen: eine neue Größe leert das Bild
  let moved = Math.min(0.1, dt);
  if (screen === null) moved = drive(moved);
  else if (run) {
    run.advance(moved, null);    // hinter dem Ergebnis rollen alle aus
    run.drainEvents();
  }
  draw(moved);
  if (screen !== null || !run) return;
  sound.drive(run, { carId: state.car, light: race.light });
  if (!ending) return;
  ending.wait -= dt;
  if (ending.wait <= 0) showResult();
}

function resized() {
  if (screen === 'broken') return;
  stage.resize();
  draw(0);
}

async function start() {
  try {
    stage = createStage($('game'));
  } catch (error) {
    console.error(error);
    fail('3D geht hier nicht', 'Dieses Spiel braucht WebGL 2. Auf dem iPhone ist es ab iOS 15 dabei; ein Update von iOS oder ein anderer Browser hilft meist.');
    return;
  }
  $('game').addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    imageLost();
  });
  applySettings();
  if (state.settings.quality !== 'auto') stage.setQuality(state.settings.quality);
  // Die Strecke des nächsten Pokalrennens liegt bereit und dient als Hintergrund
  const next = createCupRace(state);
  if (next && isTrackOpen(state, next.track)) choices.single.track = next.track;
  if (!await load(next ?? { track: 'kai', light: TRACKS.kai.light })) return;
  openMenu('title');
  if (STATUS_TEXT[status]) ui.notice(STATUS_TEXT[status]);
  new ResizeObserver(resized).observe($('app'));
  requestAnimationFrame(frame);
}

/** Seite verlassen: alles loslassen, Rennen anhalten, Ton aus. */
function leave() {
  left = true;
  input.clear();
  pause();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    leave();
    sound.pause(true);
  } else if (stale) {
    location.reload();
  } else {
    last = null;
  }
});
addEventListener('blur', leave);
// Gespeichert wird bei jeder Änderung sofort. Der Browser kann die Seite eingefroren
// aufheben: Bis zur Rückkehr kann der Spielstand weitergelaufen sein, dann neu laden.
addEventListener('pagehide', (event) => {
  leave();
  sound.pause(true);
  if (event.persisted) stale = true;
});
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY && document.hidden) stale = true;
});

globalThis.rennspiel = { state, get stage() { return stage; }, get run() { return run; }, get race() { return race; } };   // nur für Tests
start();
