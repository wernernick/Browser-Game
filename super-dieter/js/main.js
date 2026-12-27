// Super Dieter – App-Start, Spielablauf, Speichern und Ton.

import {
  loadState, saveState, startRun, runFor, saveCheckpoint, retryRun, finishRun, isDone,
  changeSetting, buyHat, wearHat, STORAGE_KEY,
} from './state.js';
import { POWERS } from './config.js';
import { Game } from './engine.js';
import { levelById, nextLevel } from './levels.js';
import { loadFont } from './font.js';
import { createRenderer } from './render.js';
import { createSound } from './sound.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import {
  upcomingLevel, fillTitle, fillLevels, fillHats, fillSettings, fillHud, fillPause, fillLost, fillWon,
  applyControls, layout, showBanner,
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
const view = createRenderer(document.getElementById('game'));
const sound = createSound();
const input = createInput(document.getElementById('controls'));

let game = null;
let screen = 'title';            // null = es wird gespielt
let after = null;                // nach Sieg oder Niederlage: { wait, show() }
let last = null;
let stale = false;               // ein anderer Tab hat inzwischen gespeichert
let saveFailed = false;

const playing = () => screen === null && game?.status === 'playing';
/** Das Level steht still, solange die Pause (oder ihre Optionen) offen ist. */
const frozen = () => screen === 'pause' || screen === 'settings';

function persist() {
  if (stale) return;
  const ok = saveState(state);
  if (!ok && !saveFailed) showBanner(STATUS_TEXT.unavailable, 4);
  saveFailed = !ok;
}

/** Uhr und Herzen mitspeichern: Verlassen und Zurückkommen darf nichts verbessern. */
function persistRun() {
  if (game?.status === 'playing') saveCheckpoint(state, { time: game.time, hearts: game.hearts });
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
  if (name === 'settings') fillSettings(state);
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
    fillSettings(state);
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
    sound.set(state.settings);
    sound.unlock();              // war beides aus, gibt es noch keinen Ton
    persist();
    fillSettings(state);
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
  locked: () => showBanner('Das Tor ist zu. Erst muss Blitzblank 3000 weg.'),
  boss: () => sound.music('boss'),
  defeat({ enemy }) {
    if (enemy === 'boss') sound.music(game.level.world);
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
  fillHud(game);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0 : Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
  last = now;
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
