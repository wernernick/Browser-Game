// Flipper – füllt die Bildschirme aus index.html. Entscheidet nichts und hört auf nichts:
// Klicks auf [data-action] verarbeitet ui.js.
//
//   showScreen(name | null)     ein Bildschirm oder das Spiel. Hinter Titel, Pause und
//                               Abrechnung bleibt der Tisch sichtbar
//   layout(view, display)       Größe von Anzeige und Tisch, Platz der Stoßtaste. Nach
//                               showScreen(), loadFont() und bei resize aufrufen
//   fillTitle(state, table)     offenes Spiel oder neues
//   fillPlayers(state)          Zahl der Spieler und Schwierigkeit
//   fillScores(state, table, difficulty)   Bestenliste einer Stufe
//   fillTrophies(state), fillSettings(state)   nach jeder Änderung neu
//   fillHelp(table)             Tischplan und Aufgaben; erst nach showScreen('help')
//   fillPause(state, score)     score = Punkte der laufenden Kugel (rules.score)
//   fillBonus(bonus, run, outcome)   Abrechnung nach saveBall(): bonus = { base, factor,
//                               points } aus dem Ereignis oder null bei Tilt, outcome =
//                               Rückgabe von saveBall(), run = state.run danach
//   countBonus(dt)              je Bild; true, solange die Zahl läuft (dazu sound.play('count'))
//   finishBonus()               Zählen abkürzen; false, wenn es schon fertig war
//   fillName(result, name)    Namenseingabe zu einem Eintrag aus finishRun()
//   typeName(char), eraseName()      Tasten und Tastatur; enteredName() liest den Namen
//   fillOver(results, names)    Endstand aller Spieler
//   fillSide(rules, run)        Querformat: Aufgaben und Punktestände; je Bild erlaubt,
//                               ändert nur Neues. Ohne rules leer
//   bestScore(state, table)     Höchststand der gewählten Stufe, für display.draw()
//   showNotice(text)            kurze Meldung, verschwindet von selbst

import { DIFFICULTIES, HIGHSCORES, RULES, TROPHIES } from './config.js';
import { cleanName, highscore, runFor, scoresOf } from './state.js';
import { boothOf, fillIcons, heroSvg, setIcon } from './icons.js';
import { drawPlan } from './render.js';

const $ = (id) => document.getElementById(id);
const WITH_TABLE = new Set([null, 'title', 'pause', 'bonus']);

function make(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'data') Object.assign(el.dataset, value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...children);
  return el;
}
const icon = (name) => {
  const el = make('i');
  setIcon(el, name);
  return el;
};
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const points = (n) => Math.round(n).toLocaleString('de-DE');
const playerName = (i) => `Spieler ${i + 1}`;

export function showScreen(name) {
  for (const el of document.querySelectorAll('[data-screen]')) el.hidden = el.dataset.screen !== name;
  const app = $('app');
  app.dataset.screenOpen = name ?? '';
  app.classList.toggle('is-covered', !WITH_TABLE.has(name));
  if (name) $('notice').hidden = true;
  if (name === 'title' && !$('hero').childElementCount) $('hero').innerHTML = heroSvg();
  fillIcons();
  document.querySelector(`[data-screen="${name}"] .body`)?.scrollTo(0, 0);
}

export function layout(view, display) {
  const app = $('app');
  const [hud, stage, nudge] = ['hud', 'stage', 'nudge'].map($);
  const portrait = globalThis.matchMedia('(orientation: portrait)').matches;
  const inner = (el) => {
    const { paddingLeft, paddingRight, paddingTop, paddingBottom } = getComputedStyle(el);
    return [el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight), el.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)];
  };
  app.classList.toggle('is-portrait', portrait);
  // Im Querformat bekommen die Spalten daneben mindestens so viel, dass alles lesbar bleibt.
  const [width, height] = inner(app);
  if (portrait) {
    app.style.removeProperty('--side');
    display.resize(inner(hud)[0] - $('pause-button').offsetWidth - 8);
  } else {
    const side = Math.floor(Math.max(168, Math.min(206, width * 0.276), (width - height * 1.04) / 2));
    app.style.setProperty('--side', `${side}px`);
    display.resize(Math.min(side - 12, 420));
  }
  const room = portrait ? [width, height - hud.offsetHeight] : [width - 2 * parseFloat(app.style.getPropertyValue('--side')), height];
  const size = view.resize(room[0], room[1], portrait);
  stage.style.width = `${size.width}px`;
  stage.style.height = `${size.height}px`;
  if (portrait) {
    // Stoßtaste mitten auf der Schürze, nie kleiner als ein Finger
    const { left, top, width: wide, height: high } = view.apron;
    const h = Math.max(44, Math.min(56, high - 6));
    const w = Math.max(116, Math.min(170, wide * 0.5));
    Object.assign(nudge.style, { left: `${left + (wide - w) / 2}px`, top: `${Math.min(size.height - h, top + (high - h) / 2 + 1)}px`, width: `${w}px`, height: `${h}px` });
    stage.append(nudge);
  } else {
    nudge.removeAttribute('style');
    $('side-right').prepend(nudge);
  }
  return size;
}

// --- Titel, Spielerzahl, Listen --------------------------------------------------------------

export function fillTitle(state, table) {
  const run = runFor(state, table);
  $('resume-run').hidden = !run;
  $('play').classList.toggle('btn-main', !run);
  if (!run) return;
  const { balls } = DIFFICULTIES[run.difficulty];
  setText($('resume-text'), `Kugel ${Math.min(run.ball, balls)} von ${balls}${run.players.length > 1
    ? `, ${playerName(run.current)}` : `, ${points(run.players[0].score)} Punkte`}`);
}

function choice(action, options, chosen, title) {
  const row = make('div', { className: 'choice', role: 'group' }, ...options.map(([id, value, text]) => {
    const button = make('button', { type: 'button', className: 'btn', data: { action, id, value: JSON.stringify(value) } }, text);
    button.setAttribute('aria-pressed', String(value === chosen));
    return button;
  }));
  row.setAttribute('aria-label', title);
  return row;
}
const difficultyChoice = (action, chosen) =>
  choice(action, Object.entries(DIFFICULTIES).map(([id, d]) => ['difficulty', id, d.name]), chosen, 'Schwierigkeit');

function difficultyText(id) {
  const { balls, extraBalls } = DIFFICULTIES[id];
  const pace = { easy: 'Ruhiges Tempo', normal: 'Volles Tempo', pro: 'Steiler Tisch' }[id] ?? '';
  return `${pace}, ${balls} Kugeln${extraBalls ? ' und Zusatzkugeln' : ', keine Zusatzkugeln'}.`;
}

export function fillPlayers(state) {
  $('player-count').replaceChildren(...Array.from({ length: RULES.maxPlayers }, (_, i) => {
    const button = make('button', { type: 'button', className: 'btn count', data: { action: 'start', id: String(i + 1) } },
      make('b', {}, String(i + 1)), make('span', { className: 'heads' }, ...Array.from({ length: i + 1 }, () => icon('person'))));
    button.setAttribute('aria-label', i ? `${i + 1} Spieler` : 'Ein Spieler');
    return button;
  }));
  $('player-difficulty').replaceChildren(difficultyChoice('set', state.settings.difficulty),
    make('p', { className: 'hint' }, difficultyText(state.settings.difficulty)));
  $('players-warning').hidden = !state.run;
}

const dateOf = (at) => (at > 0 ? new Date(at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');

export function fillScores(state, table, difficulty = state.settings.difficulty) {
  $('score-tabs').replaceChildren(difficultyChoice('scores-of', difficulty));
  const list = scoresOf(state, table.id, difficulty);
  $('score-list').replaceChildren(...Array.from({ length: HIGHSCORES.entries }, (_, i) => {
    const entry = list[i];
    return make('li', { className: entry ? '' : 'is-empty' }, make('span', { className: 'rank' }, String(i + 1)),
      make('span', { className: 'who' }, entry?.name ?? '--------'),
      make('span', { className: 'when' }, entry ? dateOf(entry.at) : ''),
      make('span', { className: 'points' }, entry ? points(entry.score) : '0'));
  }));
}

export function fillTrophies(state) {
  const all = Object.entries(TROPHIES);
  setText($('trophy-count'), `${all.filter(([id]) => state.trophies.includes(id)).length}/${all.length}`);
  $('trophy-list').replaceChildren(...all.map(([id, { name, text }]) => {
    const won = state.trophies.includes(id);
    return make('li', { className: won ? 'is-won' : '' }, icon(won ? 'cup' : 'lock'),
      make('div', {}, make('b', {}, name), make('p', {}, text, make('span', { className: 'sr-only' }, won ? ' Geschafft.' : ' Noch offen.'))));
  }));
}

const ON_OFF = (id) => [[id, true, 'an'], [id, false, 'aus']];
export function fillSettings(state) {
  const rows = [['music', 'Musik'], ['sound', 'Klänge'], ['effects', 'Blitze und Wackeln']];
  $('setting-list').replaceChildren(
    make('div', { className: 'setting' }, make('p', {}, 'Schwierigkeit'), difficultyChoice('set', state.settings.difficulty),
      make('p', { className: 'hint' }, `${difficultyText(state.settings.difficulty)}${state.run ? ' Gilt ab dem nächsten Spiel.' : ''}`)),
    ...rows.map(([id, title]) => make('div', { className: 'setting setting-row' }, make('p', {}, title), choice('set', ON_OFF(id), state.settings[id], title))),
  );
}

// --- Anleitung ------------------------------------------------------------------------------------

const PLACES = {
  'ramp-left': 'die linke Rampe', 'ramp-right': 'die rechte Rampe', ducks: 'die Enten', scooters: 'die Autoscooter', lottery: 'die Losbude',
};
export function fillHelp(table) {
  $('mission-help').replaceChildren(...table.missions.map(({ id, name, text, start }, i) => {
    const { tone } = boothOf(id);
    const item = make('li', {}, make('span', { className: 'number' }, String(i + 1)),
      make('div', {}, make('b', {}, name), make('p', {}, `Start: ${start.hits > 1 ? `${start.hits}-mal` : 'einmal'} ${PLACES[start.group] ?? start.group} treffen. ${text}`)));
    item.style.setProperty('--tone', tone);
    return item;
  }));
  const box = $('plan').parentElement;
  drawPlan($('plan'), table, Math.min(210, Math.max(120, box.clientWidth)));
}

// --- Im Spiel ---------------------------------------------------------------------------------------

function standings(run, score) {
  return run.players.map((player, i) => {
    const row = make('li', { className: i === run.current ? 'is-current' : '' }, make('span', {}, playerName(i)),
      make('span', { className: 'points' }, points(i === run.current && score !== undefined ? score : player.score)));
    return row;
  });
}

export function fillPause(state, score) {
  const { run } = state;
  $('pause-standings').replaceChildren(...(run ? standings(run, score) : []));
  setText($('pause-note'), !run?.launched ? 'Beim Verlassen bleibt das Spiel gespeichert.'
    : run.retries < RULES.freeRetries ? 'Beim Verlassen wird diese Kugel später einmal wiederholt.'
      : 'Beim Verlassen zählt diese Kugel als verloren.');
}

let sideKey = '';
export function fillSide(rules, run) {
  const key = !rules || !run ? '' : JSON.stringify([rules.table.missions.map(({ id }) => rules.missionState(id)),
    rules.mission && [rules.mission.hits, Math.ceil(rules.mission.left)], run.current, run.ball,
    run.players.map((p) => p.score), run.players.length > 1 ? rules.score : 0]);
  if (key === sideKey) return;
  sideKey = key;
  if (!key) {
    $('missions').replaceChildren();
    $('standings').replaceChildren();
    return;
  }
  $('missions').replaceChildren(...rules.table.missions.map(({ id, name, goal }) => {
    const state = rules.missionState(id);
    const { icon: sign, tone } = boothOf(id);
    const text = state === 'active' ? `${rules.mission.hits}/${goal.hits}, ${Math.ceil(rules.mission.left)} s` : '';
    const item = make('li', { className: `is-${state}` }, icon(sign), make('span', {}, name), make('span', { className: 'points' }, text));
    item.style.setProperty('--tone', tone);
    return item;
  }));
  $('standings').replaceChildren(...(run.players.length > 1 ? standings(run, rules.score) : []));
}

let noticeTimer = 0;
export function showNotice(text, seconds = 3.5) {
  const notice = $('notice');
  setText(notice, text);
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, seconds * 1000);
}

// --- Abrechnung ------------------------------------------------------------------------------------------

let count = null;                  // { points, time }
const COUNT_TIME = 1.2;

export function fillBonus(bonus, run, outcome) {
  setText($('bonus-title'), bonus ? 'Bonus' : 'Tilt!');
  $('bonus-sum').hidden = !bonus;
  $('bonus-tilt').hidden = Boolean(bonus);
  setText($('bonus-base'), points(bonus?.base ?? 0));
  setText($('bonus-factor'), `×${bonus?.factor ?? 1}`);
  count = bonus ? { points: bonus.points, time: 0 } : null;
  setText($('bonus-points'), '0');
  const many = run?.players.length > 1;
  $('bonus-standings').replaceChildren(...(run && many ? standings(run) : []));
  const ball = run && outcome !== 'over' ? `Kugel ${run.ball}` : '';
  setText($('bonus-next'), outcome === 'over' ? 'Zum Endstand'
    : outcome === 'extra' ? 'Zusatzkugel spielen' : many ? `${playerName(run.current)}, ${ball}` : `Weiter mit ${ball}`);
}

export function countBonus(dt) {
  if (!count) return false;
  count.time += dt;
  const part = Math.min(1, count.time / COUNT_TIME);
  setText($('bonus-points'), points(count.points * part));
  if (part >= 1) count = null;
  return true;
}

export function finishBonus() {
  if (!count) return false;
  countBonus(COUNT_TIME);
  return true;
}

// --- Namenseingabe und Endstand ----------------------------------------------------------------------------

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ0123456789.-!'];
let entered = '';

function drawName() {
  $('name-slots').replaceChildren(...Array.from({ length: HIGHSCORES.nameLength }, (_, i) =>
    make('span', { className: i === entered.length ? 'is-next' : '' }, entered[i] ?? '')));
  $('name-slots').setAttribute('aria-label', entered ? `Name: ${entered}` : 'Noch kein Name');
}

export function fillName(result, name) {
  entered = cleanName(name, '');
  setText($('name-rank'), result.rank === 1 ? 'Höchststand!' : `Platz ${result.rank}`);
  setText($('name-player'), `${playerName(result.player)}: ${points(result.score)} Punkte`);
  if (!$('letters').childElementCount) {
    $('letters').replaceChildren(...LETTERS.map((c) => make('button', { type: 'button', className: 'key', data: { action: 'letter', id: c } }, c)),
      make('button', { type: 'button', className: 'key key-wide', ariaLabel: 'Leerzeichen', data: { action: 'letter', id: ' ' } }, 'Leer'),
      make('button', { type: 'button', className: 'key key-wide', ariaLabel: 'Löschen', data: { action: 'erase' } }, icon('erase')));
  }
  drawName();
}

export function typeName(char) {
  const allowed = char.length === 1 && cleanName(`X${char}X`, '').length === 3;     // auch Leerzeichen
  if (!allowed || entered.length >= HIGHSCORES.nameLength) return false;
  entered += char.toUpperCase();
  drawName();
  return true;
}
export function eraseName() {
  entered = entered.slice(0, -1);
  drawName();
}
export const enteredName = () => cleanName(entered);

export function fillOver(results, names = []) {
  const best = Math.max(...results.map((r) => r.score));
  const many = results.length > 1;
  const winners = results.filter((r) => r.score === best);
  setText($('over-title'), !many ? 'Spiel vorbei' : winners.length > 1 ? 'Unentschieden!' : `${playerName(winners[0].player)} gewinnt!`);
  $('over-list').replaceChildren(...results.map(({ player, score, rank }) => make('li', { className: many && score === best ? 'is-current' : '' },
    make('span', {}, names[player] ?? playerName(player), make('small', {}, rank ? `Platz ${rank}` : 'nicht in der Liste')),
    make('span', { className: 'points' }, points(score)))));
}

export const bestScore = (state, table) => highscore(state, table.id, state.settings.difficulty);
