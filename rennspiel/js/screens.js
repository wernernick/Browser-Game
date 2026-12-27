// Rennspiel – füllt die Bildschirme aus index.html. Entscheidet nichts und hört auf nichts:
// Klicks auf [data-action] verarbeitet ui.js.
//
//   showScreen(name | null)       ein Bildschirm oder das Rennen; 'load', 'title', 'garage', 'cups',
//                                 'cup', 'tracks', 'pause', 'result', 'settings', 'trophies',
//                                 'help', 'confirm', 'broken'
//   panelOf(name)                 welcher Teil des Bildes verdeckt ist, für stage.showCar
//   fillTitle(state)              offener Pokal oder der nächste
//   fillGarage(state, carId, tab) auch für Autos, die man noch nicht hat; tab 'paint' | 'tune'
//   fillCups(state)               Pokale mit bestem Platz; der offene lässt sich fortsetzen
//   fillCup(state)                nächstes Rennen und Tabelle des offenen Pokals
//   fillTracks(state, mode, choice)   mode 'single' | 'trial', choice { track, laps, light }
//   fillPause(race)               Text je nach Art des Rennens
//   fillResult(race, result, order, trophies)   nach finishRace(): result ist dessen Rückgabe,
//                                 trophies die ids, bei denen unlockTrophy true meldete
//   fillSettings(state), fillTrophies(state)    nach jeder Änderung neu
//   fillConfirm({ title, text, yes }), fillBroken(title, text), setLoading(text)
//   timeText(sekunden, stellen = 2)             1:04,37

import { CARS, CUPS, DIFFICULTIES, DRIVERS, LIGHTS, PAINTS, PLAYER, RACING, REGIONS, STEERING, TRACKS, TROPHIES, UPGRADES } from './config.js';
import { bestPlace, carStats, isCupOpen, isTrackOpen, ownsCar, recordOf, standings, upgradePrice } from './state.js';
import { createTrack } from './track.js';
import { SHAPES } from './tracks.js';
import { LIGHT_ICONS, fillIcons, trackPath } from './icons.js';

const $ = (id) => document.getElementById(id);
const DRIVE_BEHIND = new Set(['pause', 'confirm']);
const STATS = { top: 'Tempo', accel: 'Zug', grip: 'Haftung', turbo: 'Turbo' };
const RANGE = { from: 0.82, to: 1.32 };          // Anfang und Ende der Balken

/** Element bauen: data für data-…, aria für aria-…, sonst Eigenschaften. */
function make(tag, { data, aria, ...props } = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  Object.assign(el.dataset, data);
  for (const [key, value] of Object.entries(aria ?? {})) el.setAttribute(`aria-${key}`, value);
  el.append(...children.filter((child) => child !== null));
  return el;
}
const icon = (name) => make('i', { data: { icon: name } });
const tag = (name, text) => make('span', {}, icon(name), text);
const amount = (n) => Math.round(n).toLocaleString('de-DE');
const price = (n) => make('span', { className: 'money' }, icon('coin'), amount(n));
const nameOf = (id) => (id === PLAYER ? 'Du' : DRIVERS[id].name);
const laps = (n) => (n === 1 ? '1 Runde' : `${n} Runden`);

export function timeText(seconds, digits = 2) {
  if (seconds === null || !Number.isFinite(seconds)) return '–';
  const unit = 10 ** digits;
  const all = Math.floor(seconds * unit + 1e-6);
  const [rest, minutes] = [Math.floor(all / unit), Math.floor(all / unit / 60)];
  return `${minutes}:${String(rest % 60).padStart(2, '0')},${String(all % unit).padStart(digits, '0')}`;
}

export function showScreen(name) {
  for (const el of document.querySelectorAll('[data-screen]')) el.hidden = el.dataset.screen !== name;
  $('app').dataset.open = name ?? '';
  if (name !== null && !DRIVE_BEHIND.has(name)) $('drive').hidden = true;
  if (name === null) $('drive').hidden = false;
  const body = document.querySelector(`[data-screen="${name}"] .body`);
  if (body) body.scrollTop = 0;
  fillIcons();
}

export function panelOf(name) {
  const wide = innerWidth > innerHeight;
  return name === 'garage' || name === 'title' ? (wide ? 'right' : name === 'garage' ? 'bottom' : null) : null;
}

function fillMoney(state) {
  for (const el of document.querySelectorAll('[data-money]')) el.replaceChildren(icon('coin'), amount(state.money));
}

function done(state) {
  if (state) fillMoney(state);
  fillIcons();
}

// --- Titel und Garage -------------------------------------------------------------------------

export function fillTitle(state) {
  const open = state.cup;
  const next = Object.keys(CUPS).filter((id) => isCupOpen(state, id)).at(-1);
  $('title-cup').textContent = open
    ? `${CUPS[open.id].name} fortsetzen, Rennen ${open.race + 1} von ${CUPS[open.id].races.length}` : `Weiter mit: ${CUPS[next].name}`;
  done();
}

const share = (value) => Math.min(100, Math.max(4, ((value - RANGE.from) / (RANGE.to - RANGE.from)) * 100));

export function fillGarage(state, carId, tab = 'paint') {
  const [car, mine] = [CARS[carId], ownsCar(state, carId)];
  const own = mine ? state.garage[carId] : null;
  const ids = Object.keys(CARS);
  $('car-name').textContent = car.name;
  $('car-state').textContent = mine ? (state.car === carId ? 'Dein Auto' : 'In der Garage') : `${ids.indexOf(carId) + 1} von ${ids.length}`;
  $('car-text').textContent = car.text;
  const [plain, tuned] = [carStats(carId), carStats(carId, own?.upgrades)];
  $('car-stats').replaceChildren(...Object.entries(STATS).flatMap(([id, name]) => {
    const [base, more] = [make('i'), make('i')];
    base.style.width = `${share(plain[id])}%`;
    more.style.width = `${Math.max(0, share(tuned[id]) - share(plain[id]))}%`;
    return [make('span', { textContent: name }), make('div', { className: 'meter' }, base, more)];
  }));

  for (const el of [$('tabs'), $('paints'), $('tuning')]) el.hidden = !mine;
  if (mine) {
    for (const button of $('tabs').children) {
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(button.dataset.id === tab));
    }
    $('paints').hidden = tab !== 'paint';
    $('tuning').hidden = tab !== 'tune';
    $('paints').replaceChildren(...Object.entries(PAINTS).map(([id, { name, color }]) => {
      const button = make('button', { title: name, data: { action: 'paint', id }, aria: { label: name, pressed: own.paint === id } });
      button.style.setProperty('--paint', color);
      return button;
    }));
    $('tuning').replaceChildren(...Object.entries(UPGRADES).map(([id, { name, stat }]) => {
      const cost = upgradePrice(state, carId, id);
      const pips = make('span', { className: 'pips' }, ...[0, 1, 2].map((i) => make('i', { className: i < own.upgrades[id] ? 'is-on' : '' })));
      return make('button', { data: { action: 'upgrade', id }, disabled: cost === null || cost > state.money, aria: { label: `${name}, Stufe ${own.upgrades[id]} von 3${cost === null ? '' : `, ${amount(cost)}`}` } },
        make('span', {}, name, make('small', { textContent: STATS[stat] === name ? '' : ` ${STATS[stat]}` })), pips, cost === null ? make('span', { className: 'money', textContent: 'Voll' }) : price(cost));
    }));
  }

  const main = $('car-main');
  main.disabled = false;
  if (!mine) {
    const missing = car.price - state.money;
    main.dataset.action = 'car-buy';
    main.disabled = missing > 0;
    main.replaceChildren(...(missing > 0 ? [`Kostet ${amount(car.price)}, dir fehlen ${amount(missing)}`] : ['Kaufen für ', price(car.price)]));
  } else {
    main.dataset.action = state.car === carId ? 'back' : 'car-select';
    main.textContent = state.car === carId ? 'Fertig' : 'Dieses Auto fahren';
  }
  done(state);
}

// --- Meisterschaft -------------------------------------------------------------------------------

export function fillCups(state) {
  $('cups').replaceChildren(...Object.entries(CUPS).map(([id, cup]) => {
    const [open, running, best] = [isCupOpen(state, id), state.cup?.id === id, bestPlace(state, id)];
    const before = Object.keys(CUPS)[Object.keys(CUPS).indexOf(id) - 1];
    const places = Object.entries(DIFFICULTIES).filter(([level]) => state.cups[id]?.[level])
      .map(([level, { name }]) => `${name}: Platz ${state.cups[id][level]}`).join(', ');
    return make('button', { className: `card${open ? '' : ' is-locked'}${running ? ' is-on' : ''}`, disabled: !open, data: { action: running ? 'show' : 'cup-start', id: running ? 'cup' : id } },
      make('h3', {}, icon(open ? 'cup' : 'lock'), cup.name, make('span', { className: 'right', textContent: running ? 'Fortsetzen' : best === 1 ? 'Gewonnen' : '' })),
      make('p', { textContent: cup.races.map((r) => TRACKS[r.track].name).join(', ') }),
      open ? make('div', { className: 'tags' }, tag('coin', `bis ${amount(cup.prize)} je Rennen, ${amount(cup.bonus)} für den Sieg`), places ? tag('star', places) : null)
        : make('p', { textContent: `Öffnet sich mit einem Platz auf dem Treppchen im ${CUPS[before].name}.` }));
  }));
  done(state);
}

export function fillCup(state) {
  const { cup } = state;
  if (!cup) return;
  const { name, races } = CUPS[cup.id];
  const { track, laps: count, light = TRACKS[track].light } = races[cup.race];
  $('cup-title').textContent = name;
  $('cup-next').replaceChildren(
    make('p', { textContent: `Rennen ${cup.race + 1} von ${races.length}, ${DIFFICULTIES[cup.difficulty].name}` }),
    make('h3', { textContent: TRACKS[track].name }), plan(track),
    make('div', { className: 'tags' }, tag('flag', laps(count)), tag(LIGHT_ICONS[light], LIGHTS[light].name)));
  $('cup-table').replaceChildren(table(standings(cup).map(({ id, points }) => ({ id, points }))));
  done(state);
}

/** Tabelle aus Zeilen { id, gain?, points? }. */
function table(rows) {
  const [gains, points] = ['gain', 'points'].map((key) => rows.some((row) => row[key] !== undefined));
  const head = gains || points ? [make('tr', {}, make('th'), make('th'), gains ? make('th', { className: 'num', textContent: 'Punkte' }) : null, points ? make('th', { className: 'num', textContent: 'Gesamt' }) : null)] : [];
  return make('table', {}, ...head, ...rows.map(({ id, gain, points: sum }, i) => make('tr', { className: id === PLAYER ? 'is-me' : '' },
    make('td', { textContent: `${i + 1}` }),
    make('td', {}, nameOf(id), id === PLAYER ? null : make('span', { className: 'soft', textContent: `  ${CARS[DRIVERS[id].car].name}` })),
    gains ? make('td', { className: 'num', textContent: `+${gain}` }) : null,
    points ? make('td', { className: 'num', textContent: `${sum}` }) : null)));
}

// --- Strecken ----------------------------------------------------------------------------------------

const plans = new Map();
function plan(trackId) {
  if (!plans.has(trackId)) {
    const track = createTrack(SHAPES[trackId]);
    const { path, box, size } = trackPath(track, 20);
    const [{ x, z }] = track.samples;
    plans.set(trackId, `<svg class="plan" viewBox="${box}" aria-hidden="true"><path d="${path}" stroke-width="${size * 0.035}"/><circle cx="${-x}" cy="${-z}" r="${size * 0.05}"/></svg>`);
  }
  const holder = make('div');
  holder.innerHTML = plans.get(trackId);
  return holder.firstChild;
}

/** Reihe von Knöpfen, einer davon gewählt. */
function choice(label, action, options, value, id = null) {
  return make('div', { className: 'choice' }, make('span', { textContent: label }),
    make('div', { role: 'group', aria: { label } }, ...options.map(([key, name, sign]) => make('button', {
      data: { action, ...(id ? { id } : {}), value: JSON.stringify(key) }, aria: { pressed: key === value },
    }, sign ? icon(sign) : null, name))));
}

export function fillTracks(state, mode, { track, laps: count = RACING.defaultLaps, light } = {}) {
  const trial = mode === 'trial';
  $('tracks-title').textContent = trial ? 'Zeitfahren' : 'Einzelrennen';
  $('tracks').replaceChildren(...Object.entries(TRACKS).map(([id, { name, region, light: own }]) => {
    const open = isTrackOpen(state, id);
    const record = recordOf(state, id);
    const cup = Object.values(CUPS).find((c) => c.races.some((r) => r.track === id));
    return make('button', { className: `card${open ? '' : ' is-locked'}${id === track ? ' is-on' : ''}`, disabled: !open, data: { action: 'track', id }, aria: { pressed: id === track } },
      plan(id), make('h3', {}, open ? null : icon('lock'), name),
      open ? make('div', { className: 'tags' }, tag(LIGHT_ICONS[own], REGIONS[region].name), tag('watch', record ? timeText(record.time) : 'noch keine Zeit'))
        : make('p', { textContent: `Öffnet sich mit dem ${cup.name}.` }));
  }));
  const day = light ?? TRACKS[track]?.light;
  $('track-options').replaceChildren(...(trial ? [make('p', { className: 'tags', textContent: 'Fliegende Runden, allein gegen deinen Geist.' })] : [
    choice('Runden', 'laps', Array.from({ length: RACING.maxLaps }, (_, i) => [i + 1, `${i + 1}`]), count),
    choice('Licht', 'light', Object.entries(LIGHTS).map(([id, { name }]) => [id, name.replace('Abendsonne', 'Abend'), LIGHT_ICONS[id]]), day),
  ]));
  done(state);
}

// --- Pause und Ergebnis --------------------------------------------------------------------------------

export function fillPause(race) {
  const { name } = TRACKS[race.track];
  $('pause-text').textContent = race.mode === 'cup' ? `${CUPS[race.cup.id].name}, ${name}` : name;
  $('quit-text').textContent = race.mode === 'trial' ? 'Zeitfahren beenden' : 'Rennen abbrechen';
  done();
}

export function fillResult(race, result, order, trophies = []) {
  const { place, prize, cup } = result;
  const words = ['Gewonnen!', 'Starker zweiter Platz', 'Auf dem Treppchen'];
  $('result-place').textContent = `${place}.`;
  $('result-place').parentElement.classList.toggle('is-top', place === 1);
  $('result-title').textContent = words[place - 1] ?? 'Im Ziel';
  $('result-text').textContent = cup ? `${CUPS[race.cup.id].name}, Rennen ${race.cup.race + 1} von ${CUPS[race.cup.id].races.length}` : `${TRACKS[race.track].name}, ${laps(race.laps)}`;
  const line = (sign, text, more = null, fresh = false) => make('div', { className: fresh ? 'is-new' : '' }, icon(sign), text, more);
  $('result-gains').replaceChildren(...[
    line('coin', 'Preisgeld', price(prize)),
    cup?.over ? line('cup', `Pokal: Platz ${cup.place}`, cup.bonus ? price(cup.bonus) : null, cup.place <= RACING.podium) : null,
    cup?.over && cup.place > RACING.podium ? line('restart', 'Fürs Treppchen fehlt noch etwas. Den Pokal kannst du neu beginnen.') : null,
    cup?.opened ? line('flag', `Offen: ${CUPS[cup.opened].name}`, null, true) : null,
    ...trophies.map((id) => line('star', `Erfolg: ${TROPHIES[id].name}`, null, true)),
  ].filter(Boolean));
  $('result-table').replaceChildren(table(cup
    ? cup.table.map(({ id, points }) => ({ id, points, gain: RACING.cupPoints[order.indexOf(id)] }))
    : order.map((id) => ({ id }))));
  // Ein gewertetes Pokalrennen lässt sich nicht wiederholen
  $('result-again').hidden = race.mode === 'cup';
  $('result-next').textContent = cup && !cup.over ? 'Nächstes Rennen' : 'Weiter';
  done();
}

// --- Übrige ---------------------------------------------------------------------------------------------

export function fillSettings(state) {
  const { settings } = state;
  const names = (list) => Object.entries(list).map(([id, { name }]) => [id, name]);
  const onOff = [[true, 'An'], [false, 'Aus']];
  const set = (id, label, options) => choice(label, 'set', options, settings[id], id);
  $('settings').replaceChildren(
    set('difficulty', state.cup ? 'Gegner (gilt nicht im offenen Pokal)' : 'Gegner', names(DIFFICULTIES)),
    set('steering', 'Lenkung', names(STEERING)),
    set('assist', 'Lenkhilfe: dreht in Kurven etwas mit', onOff),
    set('sound', 'Klänge', onOff),
    set('music', 'Musik', onOff),
    set('effects', 'Wackeln und Tempo-Unschärfe', onOff),
    set('quality', 'Grafik: Auto senkt sich bei Rucklern selbst', [['auto', 'Auto'], [1, 'Sparsam'], [3, 'Mittel'], [5, 'Schön']]),
    make('div', { className: 'choice' }, make('span', { textContent: 'Spielstand' }), make('button', { className: 'btn', data: { action: 'clear-save' }, textContent: 'Von vorn beginnen' })),
  );
  done();
}

export function fillTrophies(state) {
  const { stats } = state;
  const all = Object.entries(TROPHIES);
  $('trophy-count').textContent = `${state.trophies.length} von ${all.length}`;
  $('trophies').replaceChildren(...all.map(([id, { name, text, count, goal }]) => {
    const won = state.trophies.includes(id);
    const part = count && !won && goal > 1 ? Math.min(100, (stats[count] / goal) * 100) : null;
    const bar = part === null ? null : make('div', { className: 'meter' }, make('i'));
    if (bar) bar.firstChild.style.width = `${part}%`;
    return make('div', { className: `card trophy${won ? '' : ' is-locked'}` }, icon(won ? 'star' : 'lock'), make('h3', { textContent: name }), make('p', { textContent: text }), bar);
  }));
  const rows = [['Rennen', amount(stats.races)], ['Siege', amount(stats.wins)], ['Treppchen', amount(stats.podiums)],
    ['Gefahren', `${amount(stats.meters / 1000)} km`], ['Gedriftet', `${amount(stats.driftMeters / 1000)} km`]];
  $('totals').replaceChildren(...rows.flatMap(([name, value]) => [make('dt', { textContent: name }), make('dd', { textContent: value })]));
  done();
}

export function fillConfirm({ title, text, yes }) {
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = yes;
}

export function fillBroken(title, text) {
  $('broken-title').textContent = title;
  $('broken-text').textContent = text;
}

export const setLoading = (text) => { $('load-text').textContent = text; };
