// Super Dieter – füllt die Bildschirme aus index.html. Entscheidet nichts und hört auf
// nichts: Klicks auf [data-action] verarbeitet ui.js.
//
//   showScreen(name | null)       ein Bildschirm oder das Spiel; zeigt Tasten und Anzeige
//                                 im Spiel und hinter Pause, Sieg und Niederlage
//   fillTitle(state)              offener Lauf oder nächstes Level
//   fillLevels(state), fillHats(state), fillSettings(state)   nach jeder Änderung neu
//   fillHud(game)                 je Frame erlaubt, ändert nur Neues
//   fillPause(level), fillLost(difficultyId)
//   fillWon(level, result, outcome, state)   result aus dem Ereignis, outcome aus finishRun()
//   applyControls(settings)       Größe und Seite der Tasten
//   layout(view)                  Größe von Bild und Tastenfläche; view = createRenderer().
//                                 Nach showScreen(), applyControls() und bei resize aufrufen
//   showBanner(text)              kurze Meldung, verschwindet von selbst
//   formatTime(sekunden)          '1:23,4'

import { WORLDS, HATS, DIFFICULTIES, BUTTON_SCALES, GRAPHICS, LEVEL_LIMITS } from './config.js';
import { LEVELS, MAIN_LEVELS, levelById, levelLabel, levelsOf, nextLevel, isUnlocked } from './levels.js';
import { isDone, gnomeCount, runFor } from './state.js';
import { LOOKS } from './sprites.js';
import { fillIcons, setIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const IN_GAME = new Set([null, 'pause', 'won', 'lost']);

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
const icon = (name, className = '') => {
  const el = make('i', { className });
  setIcon(el, name);
  return el;
};
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

export function formatTime(seconds) {
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const rest = tenths % 600;
  return `${Math.floor(tenths / 600)}:${String(Math.floor(rest / 10)).padStart(2, '0')},${rest % 10}`;
}

export function showScreen(name) {
  for (const el of document.querySelectorAll('[data-screen]')) el.hidden = el.dataset.screen !== name;
  $('app').dataset.screenOpen = name ?? '';
  const playing = IN_GAME.has(name);
  $('hud').hidden = !playing;
  $('controls').hidden = !playing;
  if (name) $('banner').hidden = true;
  fillIcons();
  document.querySelector(`[data-screen="${name}"] .body`)?.scrollTo(0, 0);
}

/** Das erste offene, noch nicht geschaffte Level der Hauptstrecke; am Ende das letzte. */
export const upcomingLevel = (state) =>
  MAIN_LEVELS.find((l) => !isDone(state, l.id) && isUnlocked(state, l.id)) ?? MAIN_LEVELS[MAIN_LEVELS.length - 1];

export function fillTitle(state) {
  const level = levelById(state.run?.levelId);
  const open = level && runFor(state, level);
  $('resume-run').hidden = !open;
  $('play').hidden = Boolean(open);
  if (open) setText($('resume-level'), `${level.name}, ${formatTime(state.run.time)}`);
}

function gnomeRow(found) {
  return Array.from({ length: LEVEL_LIMITS.gnomes }, (_, i) => icon('gnome', found?.[i] ? '' : 'is-missing'));
}

export function fillLevels(state) {
  const next = upcomingLevel(state);
  setText($('levels-gnomes'), `${gnomeCount(state)}/${LEVELS.length * LEVEL_LIMITS.gnomes}`);
  $('level-list').replaceChildren(...WORLDS.filter(({ id }) => levelsOf(id).length > 0).map((world) => {
    const levels = levelsOf(world.id).map((level) => {
      const done = isDone(state, level.id);
      const open = isUnlocked(state, level.id);
      const best = done ? state.levels[level.id] : null;
      const foot = make('span', { className: 'level-foot' });
      if (open) foot.append(...gnomeRow(best?.gnomes));
      else foot.append(icon('lock'));
      foot.append(make('span', {}, best ? formatTime(best.time) : open ? 'neu' : 'gesperrt'));
      const button = make('button', {
        type: 'button', disabled: !open, data: { action: 'level', id: level.id },
        className: `btn level${done ? ' is-done' : ''}${open && !done && level === next ? ' is-next' : ''}`,
      }, make('span', {}, `${levelLabel(level)} ${level.name}`), foot);
      const found = best?.gnomes.filter(Boolean).length ?? 0;
      button.setAttribute('aria-label', `${level.side ? 'Extra' : `Level ${levelLabel(level)}`}, ${level.name}, ${
        !open ? 'gesperrt' : best ? `Bestzeit ${formatTime(best.time)}, ${found} von ${LEVEL_LIMITS.gnomes} Zwergen` : 'neu'}`);
      return button;
    });
    const section = make('section', { className: 'world' }, make('h3', {}, world.name), make('div', { className: 'levels' }, ...levels));
    section.style.setProperty('--tone', (LOOKS[world.id] ?? LOOKS.garden).tiles['#'][1].a);
    return section;
  }));
}

export function fillHats(state) {
  setText($('hats-radishes'), String(state.radishes));
  $('hat-list').replaceChildren(...Object.entries(HATS).map(([id, { name, cost }]) => {
    const owned = state.hats.includes(id);
    const worn = state.hat === id;
    const price = make('span', { className: 'price' });
    if (owned) price.append(worn ? 'aufgesetzt' : 'aufsetzen');
    else price.append(icon('radish'), String(cost));
    const button = make('button', {
      type: 'button', className: 'btn hat', disabled: !owned && state.radishes < cost, data: { action: 'hat', id },
    }, icon(`hat-${id}`), make('span', {}, name), price);
    button.setAttribute('aria-pressed', String(worn));
    return button;
  }));
}

const RESTARTS = {
  checkpoint: 'Ohne Herzen geht es an der letzten Regentonne weiter.',
  start: 'Ohne Herzen beginnt das Level von vorn.',
};

/** Einstellungen: [id, Überschrift, [[Wert, Text], …]] */
const SETTINGS = [
  ['difficulty', 'Schwierigkeit', Object.entries(DIFFICULTIES).map(([id, d]) => [id, d.name])],
  ['music', 'Musik', [[true, 'an'], [false, 'aus']]],
  ['sound', 'Klänge', [[true, 'an'], [false, 'aus']]],
  ['graphics', 'Bild', Object.entries(GRAPHICS).map(([id, { name }]) => [id, name])],
  ['buttonScale', 'Größe der Tasten', BUTTON_SCALES.map((value, i) => [value, ['klein', 'mittel', 'groß'][i]])],
  ['swapSides', 'Springen mit', [[false, 'rechts'], [true, 'links']]],
];

/** modern: false, wenn das Gerät die moderne Darstellung nicht kann. */
export function fillSettings(state, { modern = true } = {}) {
  $('setting-list').replaceChildren(...SETTINGS.map(([id, title, choices]) => {
    const row = make('div', { className: 'choice', role: 'group' }, ...choices.map(([value, text]) => {
      const button = make('button', { type: 'button', className: 'btn', data: { action: 'set', id, value: JSON.stringify(value) } }, text);
      button.setAttribute('aria-pressed', String(state.settings[id] === value));
      return button;
    }));
    row.setAttribute('aria-label', title);
    const box = make('div', { className: 'setting' }, make('p', {}, title), row);
    if (id === 'difficulty') {
      const { hearts, restart } = DIFFICULTIES[state.settings.difficulty];
      box.append(make('p', { className: 'hint' }, `${hearts} Herzen. ${RESTARTS[restart]}${state.run ? ' Gilt ab dem nächsten Levelstart.' : ''}`));
    }
    if (id === 'graphics') {
      if (!modern) row.remove();
      box.append(make('p', { className: 'hint' }, modern ? 'Ruckelt es, hilft „Klassisch“.' : 'Dieses Gerät zeigt nur das klassische Bild.'));
    }
    return box;
  }));
}

export function fillHud(game) {
  const hearts = $('hud-hearts');
  const { hearts: most } = game.difficulty;
  if (hearts.children.length !== most) hearts.replaceChildren(...Array.from({ length: most }, () => make('i')));
  [...hearts.children].forEach((el, i) => setIcon(el, i < game.hearts ? 'heart' : 'heart-empty'));
  const label = `${game.hearts} von ${most} Herzen`;
  if (hearts.getAttribute('aria-label') !== label) hearts.setAttribute('aria-label', label);
  setText($('hud-radishes'), String(game.radishes));
  setText($('hud-gnomes'), `${game.gnomes.filter(Boolean).length}/${game.gnomes.length}`);
  setText($('hud-time'), formatTime(game.time).slice(0, -2));
  $('controls').classList.toggle('has-can', game.power === 'can');
}

export function fillPause(level) {
  setText($('pause-level'), level.name);
}

export function fillLost(difficulty) {
  setText($('lost-text'), DIFFICULTIES[difficulty].restart === 'start'
    ? 'Das Level beginnt von vorn.' : 'Mit vollen Herzen zurück zur letzten Regentonne.');
}

export function fillWon(level, result, outcome, state) {
  const last = !nextLevel(level.id);
  setText($('won-title'), last ? 'Das Gemüse ist gerettet!' : 'Geschafft!');
  setText($('won-level'), level.name);
  const row = $('won-gnomes');
  row.replaceChildren(...gnomeRow(result.gnomes));
  row.setAttribute('aria-label', `${result.gnomes.filter(Boolean).length} von ${result.gnomes.length} Gartenzwergen`);
  const lines = [
    ['Zeit', formatTime(result.time) + (outcome?.newBest ? ' Rekord!' : ''), outcome?.newBest],
    ['Bestzeit', formatTime(state.levels[level.id]?.time ?? result.time)],
    ['Radieschen', `+${result.radishes}`],
  ];
  $('won-stats').replaceChildren(...lines.flatMap(([name, value, fresh]) => [
    make('dt', {}, name), make('dd', { className: fresh ? 'is-new' : '' }, value)]));
  $('won-next').hidden = last;
}

export function applyControls(settings) {
  const controls = $('controls');
  controls.classList.toggle('is-swapped', settings.swapSides);
  controls.style.setProperty('--scale', String(settings.buttonScale));
}

export function layout(view) {
  const [app, hud, stage, controls] = ['app', 'hud', 'stage', 'controls'].map($);
  const portrait = globalThis.matchMedia('(orientation: portrait)').matches;
  if (hud.hidden) {
    stage.style.height = '';
    return view.resize(app.clientWidth, app.clientHeight, false);
  }
  const { paddingTop, paddingBottom } = getComputedStyle(controls);
  const keys = Math.max(...[...controls.children].map((pad) => pad.offsetHeight)) + parseFloat(paddingBottom);
  if (!portrait) {
    stage.style.height = '';
    return view.resize(app.clientWidth, app.clientHeight, false, keys);
  }
  // Hochkant bekommen die Tasten zuerst ihren Platz, das Bild den Rest.
  const room = app.clientHeight - hud.offsetHeight - keys - parseFloat(paddingTop) - 6;
  const size = view.resize(app.clientWidth, room, true);
  stage.style.height = `${size.height + 6}px`;      // samt Rand
  return size;
}

let bannerTimer = 0;
export function showBanner(text, seconds = 2.2) {
  const banner = $('banner');
  setText(banner, text);
  banner.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { banner.hidden = true; }, seconds * 1000);
}
