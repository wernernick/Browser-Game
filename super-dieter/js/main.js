// Super Dieter – App-Start, Spielablauf, Speichern und Ton.

import {
  loadState, saveState, startRun, runFor, saveCheckpoint, retryRun, finishRun, isDone,
  changeSetting, buyHat, wearHat, STORAGE_KEY,
} from './state.js';
import { POWERS, ENEMIES, RUSH } from './config.js';
import { Game } from './engine.js';
import { levelById, nextLevel } from './levels.js';
import { loadFont } from './font.js';
import { createRenderer } from './render.js';
import { createRenderer3d } from './render3d.js';
import { createSound } from './sound.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import { createHints } from './hints.js';
import { BOSSES } from './scene.js';
import {
  upcomingLevel, fillTitle, fillLevels, fillHats, fillSettings, fillHud, fillPause, fillLost, fillWon,
  applyControls, movePad, layout, showBanner,
} from './screens.js';

const STATUS_TEXT = {
  corrupt: 'Der Spielstand war beschädigt. Eine Sicherung wurde angelegt.',
  newer: 'Der Spielstand stammt aus einer neueren Version. Eine Sicherung wurde angelegt.',
  unavailable: 'Speichern ist in diesem Browser nicht möglich.',
};
const MAX_DT = 0.1;
const CHEER = 1.4;               // Sekunden Jubel, bis die Siegesanzeige kommt
const SIGH = 0.9;

const { state, status } = loadState();
const sound = createSound();
const input = createInput(document.getElementById('controls'), { onPad: movePad });
const hints = createHints(state);

let game = null;
let screen = 'title';            // null = es wird gespielt
let after = null;                // nach Sieg oder Niederlage: { wait, show() }
let last = null;
let steady = false;              // auch das letzte Bild lief: Nur dann sagt seine Dauer etwas über das Tempo
let stale = false;               // ein anderer Tab hat inzwischen gespeichert
let saveFailed = false;

const playing = () => screen === null && game?.status === 'playing';
/** Das Level steht still, solange die Pause (oder ihre Optionen) offen ist. */
const frozen = () => screen === 'pause' || screen === 'settings';

// --- Darstellung ---------------------------------------------------------------------

/** Jede Darstellung hat ihre eigene Leinwand und entsteht erst, wenn man sie braucht. */
const canvases = { modern: document.getElementById('game3d'), classic: document.getElementById('game') };
const views = {};                // modern: null, wenn das Gerät sie nicht kann
let lost = false;                // die Grafikkarte ist gerade weg
let view = null;

function createModern() {
  const canvas = canvases.modern;
  let modern = null;
  try {
    modern = createRenderer3d(canvas);
  } catch (error) {
    console.error(error);
  }
  if (!modern) return null;
  // iOS nimmt Seiten manchmal den Grafikspeicher weg. Bis er zurück ist, springt das klassische Bild ein.
  canvas.addEventListener('webglcontextlost', () => { lost = true; chooseView(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; chooseView(); });
  const level = new URLSearchParams(location.search).get('stufe');       // nur für Tests
  if (level !== null) modern.setLevel(Number(level));
  return modern;
}

/** Nimmt die gewünschte Darstellung, sonst die klassische. Das Spiel merkt davon nichts. */
function chooseView() {
  if (state.settings.graphics === 'modern' && views.modern === undefined) views.modern = createModern();
  const kind = state.settings.graphics === 'modern' && views.modern && !lost ? 'modern' : 'classic';
  if (kind === 'classic') views.classic ??= createRenderer(canvases.classic);
  if (view === views[kind]) return;
  view = views[kind];
  for (const [id, canvas] of Object.entries(canvases)) canvas.hidden = id !== kind;
  steady = false;
  layout(view);
  if (game) view.enter(game);
}

const showSettings = () => fillSettings(state, { modern: views.modern !== null });

function persist() {
  if (stale) return;
  const ok = saveState(state);
  if (!ok && !saveFailed) showBanner(STATUS_TEXT.unavailable, 4);
  saveFailed = !ok;
}

/**
 * Uhr, Herzen und Treffer mitspeichern: Verlassen und Zurückkommen darf nichts verbessern. Der Wasserhahn
 * bleibt, wie er am Halt war, denn dort geht es weiter.
 */
function persistRun() {
  if (game?.status === 'playing') saveCheckpoint(state, { time: game.time, hearts: game.hearts, hits: game.hits });
  persist();
}

function open(name) {
  screen = name;
  ui.show(name);
  input.enabled = name === null;
  layout(view);
  sound.pause(document.hidden || (Boolean(game) && frozen()));
}

function begin(level, run) {
  game = new Game(level, run);
  after = null;
  open(null);
  view.enter(game);
  hints.enter();
  fillHud(game);
  sound.music(level.world);
  showBanner(level.name);
}

function start(level) {
  startRun(state, level);
  persist();
  begin(level, state.run);
}

function openMenu(name) {
  game = null;
  after = null;
  if (name === 'title') fillTitle(state);
  if (name === 'levels') fillLevels(state);
  if (name === 'hats') fillHats(state);
  if (name === 'settings') showSettings();
  open(name);
  sound.music('title');
}

function pause() {
  if (!playing()) return;
  persistRun();
  fillPause(game.level);
  open('pause');
}

const actions = {
  play() {
    const level = upcomingLevel(state);
    if (isDone(state, level.id)) openMenu('levels');     // alles geschafft: aussuchen
    else start(level);
  },
  'resume-run': () => {
    const level = levelById(state.run?.levelId);
    const run = level && runFor(state, level);
    if (run) begin(level, run);
    else openMenu('title');
  },
  level({ id }) {
    const level = levelById(id);
    const run = runFor(state, level);
    // Ein offener Lauf geht am Halt weiter, außer die Schwierigkeit wurde seither geändert.
    if (run && run.checkpoint !== null && run.difficulty === state.settings.difficulty) begin(level, run);
    else start(level);
  },
  levels: () => openMenu('levels'),
  hats: () => openMenu('hats'),
  help: () => openMenu('help'),
  settings() {
    if (!game) {
      openMenu('settings');
      return;
    }
    showSettings();
    open('settings');
  },
  back() {
    if (game) open('pause');
    else openMenu('title');
  },
  pause,
  resume: () => open(null),
  restart: () => start(game.level),
  again: () => start(game.level),
  next: () => start(nextLevel(game.level.id) ?? game.level),
  retry: () => begin(game.level, state.run),
  quit: () => openMenu('levels'),
  hat({ id }) {
    const bought = buyHat(state, id);
    if (!bought && !wearHat(state, id)) return;
    if (bought) sound.play('power');
    persist();
    fillHats(state);
  },
  set({ id, value }) {
    if (!changeSetting(state, id, JSON.parse(value))) return;
    applyControls(state.settings);
    chooseView();
    sound.set(state.settings);
    sound.unlock();              // war beides aus, gibt es noch keinen Ton
    persist();
    showSettings();
  },
};
for (const [name, run] of Object.entries(actions)) {
  actions[name] = (data) => {
    sound.play('tap');
    run(data);
  };
}

const ui = createUI(actions, {
  touched: () => sound.unlock(),
  escape() {
    if (playing()) pause();
    else if (screen === 'pause') open(null);
    else if (['levels', 'hats', 'help', 'settings'].includes(screen)) actions.back();
  },
});

// --- Ablauf ------------------------------------------------------------------------

const REACTIONS = {
  checkpoint({ progress }) {
    saveCheckpoint(state, progress);
    persist();
    showBanner('Regentonne! Hier geht es weiter.');
  },
  power: ({ power }) => showBanner(POWERS[power].text),
  rush: () => showBanner(RUSH.text),
  locked() {
    const boss = game.enemies.find((e) => BOSSES.has(e.type));
    showBanner(`Das Tor ist zu. Erst muss ${ENEMIES[boss.type].name} weg.`);
  },
  boss({ enemy }) {
    sound.music('boss');
    if (enemy === 'plough') showBanner('Frostfräse 9000! Kürbisse helfen. Stampfer nur, wenn sie benommen ist.', 5);
  },
  defeat({ enemy }) {
    if (BOSSES.has(enemy)) sound.music(game.level.world);
  },
  won({ result }) {
    const { level } = game;
    const outcome = finishRun(state, result);
    persist();
    sound.music(null);
    after = {
      wait: CHEER,
      show() {
        fillWon(level, result, outcome, state);
        open('won');
      },
    };
  },
  lost() {
    const { difficulty } = state.run;
    retryRun(state, game.time);
    persist();
    sound.music(null);
    after = {
      wait: SIGH,
      show() {
        fillLost(difficulty);
        open('lost');
      },
    };
  },
};

function play(dt) {
  const before = game.time;
  game.advance(dt, input.read());
  if (game.time !== before) input.taken();
  const events = game.drainEvents();
  view.handle(events);
  sound.handle(events);
  for (const event of events) REACTIONS[event.type]?.(event);
  hints.update(game, events, dt);
  fillHud(game);
}

function frame(now) {
  requestAnimationFrame(frame);
  const passed = last === null ? 0 : Math.max(0, (now - last) / 1000);
  const dt = Math.min(MAX_DT, passed);
  const runs = last !== null && !frozen();
  last = now;
  if (runs && steady) view.pace?.(passed);
  steady = runs;
  if (playing()) play(dt);
  else if (after) {
    after.wait -= dt;
    if (after.wait <= 0) {
      const { show } = after;
      after = null;
      show();
    }
  }
  if (game) view.draw(game, frozen() ? 0 : dt, { hat: state.hat });
  else view.drawTitle(dt, { hat: state.hat });
}

function resized() {
  layout(view);
  // In der Pause folgt die Kamera nicht: Dieter nach dem Drehen neu ins Bild holen.
  if (game && !playing()) view.enter(game);
}

await loadFont();
applyControls(state.settings);
sound.set(state.settings);
chooseView();
openMenu('title');
if (STATUS_TEXT[status]) showBanner(STATUS_TEXT[status], 6);
new ResizeObserver(resized).observe(document.getElementById('app'));
addEventListener('resize', resized);
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    persist();
    sound.pause(true);
  } else if (stale) {
    location.reload();
  } else {
    last = null;
    sound.pause(Boolean(game) && frozen());
  }
});
// Ein verdeckter Tab hat beim Verstecken schon gespeichert.
addEventListener('pagehide', (event) => {
  if (!document.hidden) persistRun();
  // Der Browser kann die Seite eingefroren aufheben. Bis zur Rückkehr kann der Spielstand
  // weitergelaufen sein: dann nichts Altes speichern, sondern neu laden.
  if (event.persisted) stale = true;
});
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY && document.hidden) stale = true;
});

globalThis.dieter = { state, get view() { return view; }, get game() { return game; } };   // nur für Tests
