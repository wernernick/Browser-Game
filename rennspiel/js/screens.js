// Rennspiel – füllt die Bildschirme aus index.html. Entscheidet nichts und hört auf nichts:
// Klicks auf [data-action] verarbeitet ui.js.
//
//   showScreen(name | null)       ein Bildschirm oder das Rennen; 'load', 'title', 'garage', 'cups',
//                                 'cup', 'tracks', 'pause', 'result', 'settings', 'trophies',
//                                 'help', 'confirm', 'broken'
//   panelOf(name)                 welcher Teil des Bildes verdeckt ist, für stage.showCar
//   fillTitle(state)              offener Pokal oder der nächste
//   fillGarage(state, carId, tab, { part, tried })   auch für Autos, die man noch nicht hat;
//                                 tab 'look' | 'tune'; part: gewähltes Teil aus LOOKS, tried
//                                 { part, option } oder null: was nur anprobiert ist
//   triedLook(state, carId, tried)   Aussehen mit dem Anprobierten, für stage.showCar
//   fillCups(state)               Pokale mit bestem Platz; der offene lässt sich fortsetzen
//   fillCup(state)                nächstes Rennen und Tabelle des offenen Pokals
//   fillTracks(state, mode, choice)   mode 'single' | 'trial', choice { track, laps, light }
//   fillPause(race)               Text je nach Art des Rennens
//   fillResult(race, result, order, trophies)   nach finishRace(): result ist dessen Rückgabe,
//                                 trophies die ids, bei denen unlockTrophy true meldete
//   fillSettings(state), fillTrophies(state)    nach jeder Änderung neu
//   fillConfirm({ title, text, yes }), fillBroken(title, text), setLoading(text)
//   timeText(sekunden, stellen = 2)             1:04,37

import { CARS, CUPS, DIFFICULTIES, DRIVERS, LIGHTS, LOOKS, PAINTS, PLAYER, RACING, REGIONS, STEERING, TRACKS, TROPHIES, UPGRADES } from './config.js';
import { bestPlace, carStats, createLook, isCupOpen, isTrackOpen, lookPrice, ownsCar, recordOf, standings, upgradePrice } from './state.js';
import { createTrack } from './track.js';
import { SHAPES } from './tracks.js';
import { LIGHT_ICONS, fillIcons, trackPath } from './icons.js';
import { hasStripes } from './model.js';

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

/** Teile der Reihe; Farben stehen bei ihrem Teil (colorOf). */
const PARTS = Object.keys(LOOKS).filter((id) => !LOOKS[id].colorOf);

export function triedLook(state, carId, tried = null) {
  const look = createLook(state.garage[carId]?.look);
  return tried ? createLook({ ...look, [tried.part]: tried.option }) : look;
}

const swatch = (data, name, color, pressed) => {
  const button = make('button', { title: name, data, aria: { label: name, pressed } });
  button.style.setProperty('--paint', color);
  return button;
};

/** Hat das Teil mit diesem Aussehen etwas zum Umfärben? */
const hasColor = (carId, part, look) => part === 'rims' || (part === 'stripes' && hasStripes(carId, look)) || (part === 'neon' && look.neon !== 'stock');

function fillLooks(state, carId, part, tried) {
  const own = state.garage[carId];
  const shown = triedLook(state, carId, tried);
  const row = $('look-parts');
  const at = row.scrollLeft;
  row.replaceChildren(...PARTS.map((id) => make('button', {
    data: { action: 'part', id }, aria: { pressed: id === part },
  }, icon(id === 'finish' ? 'paint' : id), id === 'finish' ? 'Lack' : LOOKS[id].name)));
  // Die Reihe bleibt, wo sie war; nur ein verdecktes Teil rückt ins Bild
  row.scrollLeft = at;
  const chosen = row.querySelector('[aria-pressed="true"]');
  const [left, right] = [chosen.offsetLeft, chosen.offsetLeft + chosen.offsetWidth];
  if (left < row.scrollLeft + 30) row.scrollLeft = left - 40;
  else if (right > row.scrollLeft + row.clientWidth - 30) row.scrollLeft = right - row.clientWidth + 40;

  const [color] = Object.entries(LOOKS).find(([, { colorOf }]) => colorOf === part) ?? [];
  const colors = part === 'finish' ? Object.entries(PAINTS).map(([id, { name, color: hex }]) => swatch({ action: 'paint', id }, name, hex, own.paint === id))
    : color && hasColor(carId, part, shown) ? Object.entries(LOOKS[color].options).map(([id, { name, color: hex }]) => swatch({ action: 'look', id, value: JSON.stringify(color) }, `${LOOKS[color].name}: ${name}`, hex, shown[color] === id))
      : [];
  $('look-colors').hidden = colors.length === 0;
  const from = $('look-colors').scrollLeft;
  $('look-colors').replaceChildren(...colors);
  $('look-colors').scrollLeft = from;

  $('look-options').replaceChildren(...Object.entries(LOOKS[part].options).map(([id, { name }]) => {
    const [cost, mounted] = [lookPrice(state, carId, part, id), own.look[part] === id];
    const note = cost > 0 ? price(cost) : make('small', {}, icon('check'), mounted ? 'Montiert' : 'Gehört dir');
    return make('button', {
      className: mounted ? 'is-mounted' : '', data: { action: 'look', id, value: JSON.stringify(part) },
      aria: { pressed: shown[part] === id, label: `${name}, ${cost > 0 ? `${amount(cost)}, anprobieren` : mounted ? 'montiert' : 'gehört dir'}` },
    }, make('span', { textContent: name }), note);
  }));
}

export function fillGarage(state, carId, tab = 'look', { part = 'finish', tried = null } = {}) {
  const looking = tab !== 'tune';
  if (!PARTS.includes(part)) part = 'finish';
  if (tried && !(tried.part === part && lookPrice(state, carId, part, tried.option) > 0)) tried = null;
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

  for (const el of [$('tabs'), $('looks'), $('tuning')]) el.hidden = !mine;
  $('looks').parentElement.classList.toggle('is-looking', mine && looking);
  // Beim Aussehen zählt der Platz: Text und Werte stehen beim Tuning
  for (const el of [$('car-text'), $('car-stats')]) el.hidden = mine && looking;
  if (mine) {
    for (const button of $('tabs').children) {
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String((button.dataset.id === 'tune') !== looking));
    }
    $('looks').hidden = !looking;
    $('tuning').hidden = looking;
    if (looking) fillLooks(state, carId, part, tried);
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
  } else if (tried && looking) {
    const cost = lookPrice(state, carId, part, tried.option);
    const missing = cost - state.money;
    main.dataset.action = 'look-buy';
    main.disabled = missing > 0;
    main.replaceChildren(...(missing > 0 ? [`Dir fehlen ${amount(missing)}`] : ['Kaufen für ', price(cost)]));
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
