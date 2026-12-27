// Flipper – App-Start, Spielablauf, Speichern und Ton.

import { TROPHIES } from './config.js';
import {
  loadState, saveState, startRun, runFor, resumeBall, launchBall, saveBall, finishRun, abandonRun,
  renameScore, changeSetting, unlockTrophy, createDefaultState, STORAGE_KEY,
} from './state.js';
import { Machine } from './engine.js';
import { Rules } from './rules.js';
import { TABLES } from './tables.js';
import { loadFont } from './font.js';
import { createRenderer } from './render.js';
import { createDisplay } from './display.js';
import { createSound, songFor } from './sound.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';
import {
  layout, fillTitle, fillPlayers, fillScores, fillTrophies, fillSettings, fillHelp, fillPause,
  fillBonus, countBonus, finishBonus, fillName, typeName, eraseName, enteredName, fillOver, fillSide,
  bestScore, showNotice,
} from './screens.js';

const STATUS_TEXT = {
  corrupt: 'Der Spielstand war beschädigt. Eine Sicherung wurde angelegt.',
  newer: 'Der Spielstand stammt aus einer neueren Version. Eine Sicherung wurde angelegt.',
  unavailable: 'Speichern ist in diesem Browser nicht möglich.',
};
const RESUME_TEXT = {
  again: 'Die unterbrochene Kugel wird einmal wiederholt.',
  lost: 'Die unterbrochene Kugel zählt als verloren.',
};
const MAX_DT = 0.1;
const SIGH = 1.1;                // Sekunden vom Verlust der Kugel bis zur Abrechnung
const GET_READY = 1.5;           // so lange steht das Spiel nach der Pause noch still
const NO_NAME = createDefaultState().name;
const OVER_TABLE = new Set([null, 'title', 'pause', 'bonus']);     // Tisch ist zu sehen

const $ = (id) => document.getElementById(id);
const { state, status } = loadState();
const [table] = TABLES;
const view = createRenderer($('world'), table);
const display = createDisplay($('display'));
const sound = createSound(table);
const input = createInput($('app'), $('nudge'));

let machine = null;              // null = kein Spiel offen
let rules = null;
let run = null;                  // für die Anzeige; nach der Kugel der Stand davor
let bonus = null;                // Ereignis 'bonus' dieser Kugel, fehlt nach Tilt
let screen = 'title';            // null = es wird gespielt
let home = 'title';              // dorthin führt „Zurück“
let after = null;                // nach dem Verlust der Kugel: { wait, show() }
let hold = 0;                    // Sekunden bis zum Weiterspielen nach der Pause
let results = null;              // Endstand aus finishRun() und dazu …
let names = [];
let entries = [];                // … Plätze, für die noch ein Name fehlt
let last = null;
let stale = false;               // ein anderer Tab hat inzwischen gespeichert
let saveFailed = false;

const playing = () => screen === null && after === null;
/** Pause samt ihren Unterseiten: Die Kugel steht still. */
const frozen = () => rules !== null && !rules.over && screen !== null;

function persist() {
  if (stale) return;
  const ok = saveState(state);
  if (!ok && !saveFailed) showNotice(STATUS_TEXT.unavailable);
  saveFailed = !ok;
}

function applySettings() {
  view.effects = state.settings.effects;
  display.effects = state.settings.effects;
  sound.set(state.settings);
}

function open(name) {
  screen = name;
  ui.show(name);
  input.enabled = name === null;
  layout(view, display);
  sound.pause(document.hidden || frozen());
}

function openHome() {
  if (home === 'title') fillTitle(state, table);
  if (home === 'pause') fillPause(state, rules.score);
  open(home);
}

function openTitle() {
  machine = null;
  rules = null;
  run = null;
  after = null;
  home = 'title';
  view.reset();
  display.clear();
  fillSide(null);
  openHome();
  sound.music('title');
}

// --- Kugel und Spiel -------------------------------------------------------------------

/** Legt die nächste Kugel des offenen Spiels an den Abschuss. */
function newBall() {
  run = state.run;
  machine ??= new Machine(table, run.difficulty, Math.floor(Math.random() * 2 ** 32));
  machine.clear();
  rules = new Rules(table, machine, run);
  rules.start();
  bonus = null;
  after = null;
  hold = 0;
  view.reset();
  display.clear();
  if (run.players.length > 1) display.say(`Spieler ${run.current + 1}`);
  open(null);
}

function startGame(playerCount) {
  machine = null;
  startRun(state, table, playerCount);
  persist();
  newBall();
}

/** Alle Kugeln sind gespielt: Punkte eintragen und speichern, dann nach Namen fragen. */
function finishGame() {
  const solo = state.run.players.length === 1;
  results = finishRun(state);
  names = results.map(() => undefined);
  if (solo && state.name !== NO_NAME) names[0] = state.name;
  entries = results.filter((result) => result.rank !== null);
  persist();
}

function askNames() {
  if (entries.length === 0) {
    home = 'over';
    fillOver(results, names);
    open('over');
    return;
  }
  const solo = results.length === 1;
  fillName(entries[0], solo && state.name !== NO_NAME ? state.name : '');
  open('name');
}

function endBall() {
  // Die Anzeige bleibt bis zur nächsten Kugel beim Stand vor der Abrechnung.
  run = structuredClone(state.run);
  const current = state.run;
  const outcome = saveBall(state, rules.result);
  if (outcome === 'over') finishGame();
  else persist();
  after = {
    wait: SIGH,
    show() {
      fillBonus(bonus, current, outcome);
      open('bonus');
    },
  };
}

function pause() {
  if (!playing()) return;
  machine.charge = 0;            // ein halb gezogener Abschuss soll nicht losgehen
  home = 'pause';
  openHome();
}

function resume() {
  open(null);
  if (!machine.balls.some((ball) => ball.state === 'free')) return;
  hold = GET_READY;
  showNotice('Gleich geht es weiter …', GET_READY);
}

const actions = {
  play() {
    fillPlayers(state);
    open('players');
  },
  start: ({ id }) => startGame(Number(id)),
  again: () => startGame(results.length),
  'resume-run': () => {
    if (!runFor(state, table)) {
      openTitle();
      return;
    }
    const outcome = resumeBall(state);
    if (outcome === 'over') {
      finishGame();
      askNames();
      return;
    }
    persist();
    newBall();
    if (RESUME_TEXT[outcome]) showNotice(RESUME_TEXT[outcome]);
  },
  scores() {
    fillScores(state, table);
    open('scores');
  },
  'scores-of': ({ value }) => fillScores(state, table, JSON.parse(value)),
  trophies() {
    fillTrophies(state);
    open('trophies');
  },
  settings() {
    fillSettings(state);
    open('settings');
  },
  help() {
    open('help');
    fillHelp(table);
  },
  set({ id, value }) {
    if (!changeSetting(state, id, JSON.parse(value))) return;
    applySettings();
    sound.unlock();              // war beides aus, gibt es noch keinen Ton
    persist();
    if (screen === 'players') fillPlayers(state);
    else fillSettings(state);
  },
  back: openHome,
  pause,
  resume,
  restart: () => actions.play(),
  quit: openTitle,
  'bonus-next': () => {
    if (finishBonus()) return;   // erst fertig zählen
    if (state.run) newBall();
    else {
      sound.play('over');
      askNames();
    }
  },
  letter: ({ id }) => typeName(id),
  erase: eraseName,
  'name-done': () => {
    const { player, scoreId } = entries.shift();
    const name = enteredName();
    const usual = state.name;
    // Wer zu mehreren nichts eintippt, bleibt „SPIEL. 2“; der übliche Name gehört zum Einzelspiel.
    if (results.length === 1 || name !== NO_NAME) {
      renameScore(state, scoreId, name);
      names[player] = name;
    }
    if (results.length > 1) state.name = usual;
    persist();
    askNames();
  },
};
const silent = new Set(['restart', 'bonus-next']);     // klingen anders oder rufen weiter
const tapped = Object.fromEntries(Object.entries(actions).map(([name, act]) => [name, (data) => {
  if (!silent.has(name)) sound.play('tap');
  act(data);
}]));

const ui = createUI(tapped, {
  touched: () => sound.unlock(),
  escape() {
    if (playing()) pause();
    else if (screen === 'pause') resume();
    else if (['players', 'scores', 'trophies', 'settings', 'help'].includes(screen)) openHome();
  },
  typed(key) {
    if (screen !== 'name') return false;
    if (key === 'Backspace') eraseName();
    else if (key === 'Enter') tapped['name-done']();
    else return typeName(key);
    return true;
  },
});

// --- Ablauf ------------------------------------------------------------------------

function play(dt) {
  const { balls } = machine;
  input.aim(balls.some((b) => b.state === 'ready' && !b.auto), balls.some((b) => b.state !== 'ready'));
  const before = machine.clock;
  machine.advance(dt, input.read());
  if (machine.clock !== before) input.taken();
  const physics = machine.drainEvents();
  rules.update(physics);
  const news = rules.drainEvents();

  sound.handle(physics);
  sound.handle(news);
  view.handle(physics);
  view.handleRules(news);
  display.handle([...physics.filter((e) => e.type === 'tilt' || e.type === 'warning'), ...news]);

  if (!state.run.launched && physics.some((e) => e.type === 'launched')) {
    launchBall(state);
    persist();
  }
  bonus = news.find((e) => e.type === 'bonus') ?? bonus;
  const won = news.filter((e) => e.type === 'trophy' && unlockTrophy(state, e.id));
  if (won.length > 0) {
    persist();
    showNotice(`Erfolg: ${won.map((e) => TROPHIES[e.id].name).join(', ')}`);
    sound.play('trophy');
  }
  if (rules.over) endBall();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0 : Math.min(MAX_DT, Math.max(0, (now - last) / 1000));
  last = now;
  const still = frozen() || hold > 0;
  if (hold > 0 && screen === null) hold -= dt;
  else if (playing()) play(dt);
  else if (after) {
    // Übrige Bewegung läuft bis zur Abrechnung aus; Punkte gibt es keine mehr.
    machine.advance(dt, null);
    machine.drainEvents();
    after.wait -= dt;
    if (after.wait <= 0) {
      const { show } = after;
      after = null;
      show();
    }
  } else if (screen === 'bonus' && countBonus(dt)) sound.play('count');

  if (!OVER_TABLE.has(screen)) return;
  const pace = still ? 0 : dt;
  if (rules) {
    view.draw(pace, machine, rules);
    display.draw(pace, { run, rules, machine });
    fillSide(rules, run);
    if (!frozen()) sound.music(songFor(rules));
  } else {
    view.draw(dt);
    display.draw(dt, { best: bestScore(state, table) });
  }
}

const resized = () => layout(view, display);

await loadFont();
applySettings();
const outdated = state.run !== null && !runFor(state, table);
if (outdated) {
  abandonRun(state);
  persist();
}
openTitle();
if (STATUS_TEXT[status]) showNotice(STATUS_TEXT[status], 6);
else if (outdated) showNotice('Der Tisch wurde überarbeitet. Das offene Spiel passt nicht mehr und wurde beendet.', 6);
new ResizeObserver(resized).observe($('app'));
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    sound.pause(true);
  } else if (stale) {
    location.reload();
  } else {
    last = null;
    sound.pause(frozen());
  }
});
addEventListener('blur', pause);
// Gespeichert wird bei jeder Änderung sofort. Der Browser kann die Seite eingefroren
// aufheben: Bis zur Rückkehr kann der Spielstand weitergelaufen sein, dann neu laden.
addEventListener('pagehide', (event) => { if (event.persisted) stale = true; });
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY && document.hidden) stale = true;
});
