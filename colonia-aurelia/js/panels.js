// Colonia Aurelia – Bausteine für Fenster und Anzeigen: Regler, Handel, Ereignisse.
// Baut nur DOM; geändert wird allein, was die Rückrufe des Aufrufers tun.
//
//   createSettingsForm(settings, { running, free, onChange })
//       Schwierigkeitsgrad, Ereignisse und alle Regler als { el, refresh(), map }.
//       settings (city.settings oder eine Kopie von state.prefs.city) wird direkt
//       geändert, danach folgt onChange(). running: laufende Stadt, ohne Startkapital.
//       free: zusätzlich Landschaft und Größe; map = { landscape, size } ist die Wahl.
//   createTradeForm(city, info, onChange)   { el, refresh(info) }, ändert city.trade
//   renderEvents(el, events, onPick)        Chips aus eventsRunning() (texts.js)
//   setSwitch(el, on)                       Schalter .switch

import {
  SETTINGS, DIFFICULTIES, FREE, GOODS, TRADE, EVENTS,
} from './config.js';
import {
  changeSetting, difficultyOf, difficultySettings, setTrade,
} from './state.js';
import { icon } from './icons.js';

const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
let nextId = 1;

function create(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
const withIcon = (el, name) => {
  el.insertAdjacentHTML('afterbegin', icon(name));
  return el;
};

/** Reihe von Knöpfen, einer davon gewählt. options: [{ value, label }]. */
function choice(title, options, onPick) {
  const el = create('div', 'field');
  const heading = create('span', 'field-title', title);
  heading.id = `field-${nextId++}`;
  const row = create('div', 'choice');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-labelledby', heading.id);
  const note = create('p', 'field-note');
  const buttons = options.map(({ value, label }) => {
    const button = create('button', 'btn', label);
    button.type = 'button';
    button.addEventListener('click', () => onPick(value));
    row.append(button);
    return [value, button];
  });
  el.append(heading, row, note);
  return {
    el,
    set(value, text = '') {
      for (const [v, button] of buttons) button.setAttribute('aria-pressed', String(v === value));
      note.textContent = text;
      note.hidden = text === '';
    },
  };
}

/** Auswahlliste für einen Regler; das iPhone zeigt dafür sein eigenes Rad. */
function select(id, onPick) {
  const { name, description, options } = SETTINGS[id];
  const el = create('label', 'field field-row');
  const text = create('span', '');
  text.append(create('span', 'field-title', name), create('span', 'field-note', description));
  const input = create('select', 'select');
  for (const { value, label } of options) {
    const option = create('option', '', label);
    option.value = String(value);
    input.append(option);
  }
  input.addEventListener('change', () => onPick(options[input.selectedIndex].value));
  el.append(text, input);
  return { el, set(value) { input.selectedIndex = options.findIndex((o) => o.value === value); } };
}

export function createSettingsForm(settings, { running = false, free = false, onChange = () => {} } = {}) {
  const el = create('div', 'form');
  const map = { landscape: Object.keys(FREE.landscapes)[0], size: FREE.sizes[1].value };
  const updates = [];
  const refresh = () => { for (const update of updates) update(); };
  const change = (id, value) => {
    changeSetting(settings, id, value);
    refresh();
    onChange();
  };
  const add = (parent, field, update) => {
    parent.append(field.el);
    updates.push(() => update(field));
  };

  if (free) {
    const landscapes = Object.entries(FREE.landscapes).map(([value, { name }]) => ({ value, label: name }));
    add(el, choice('Landschaft', landscapes, (value) => { map.landscape = value; refresh(); }),
      (field) => field.set(map.landscape, FREE.landscapes[map.landscape].description));
    add(el, choice('Größe der Karte', FREE.sizes, (value) => { map.size = value; refresh(); }),
      (field) => field.set(map.size));
  }

  const grades = Object.entries(DIFFICULTIES).map(([value, { name }]) => ({ value, label: name }));
  const pickGrade = (grade) => {
    const wanted = difficultySettings(grade);
    for (const id of Object.keys(SETTINGS)) {
      if (!(running && id === 'startMoney')) changeSetting(settings, id, wanted[id]);
    }
    refresh();
    onChange();
  };
  // Das Startkapital ist in einer laufenden Stadt längst ausgezahlt und zählt nicht mit.
  const grade = () => (running
    ? Object.keys(DIFFICULTIES).find((id) => difficultyOf({ ...settings, startMoney: difficultySettings(id).startMoney }) === id)
    : difficultyOf(settings)) ?? null;
  add(el, choice('Schwierigkeitsgrad', grades, pickGrade), (field) => {
    const now = grade();
    field.set(now, now === null ? 'Eigene Mischung' : '');
  });
  add(el, choice(SETTINGS.events.name, SETTINGS.events.options, (value) => change('events', value)),
    (field) => field.set(settings.events, settings.events === 'off'
      ? 'Aus: Es passiert nichts Unerwartetes.' : 'Feuer, Dürre, Feste und mehr. Jederzeit umstellbar.'));

  const details = create('details', 'details');
  details.append(create('summary', '', 'Weitere Regler'));
  const list = create('div', 'form');
  details.append(list);
  for (const id of Object.keys(SETTINGS)) {
    if (id === 'events' || (running && id === 'startMoney')) continue;
    add(list, select(id, (value) => change(id, value)), (field) => field.set(settings[id]));
  }
  el.append(details);
  refresh();
  return { el, refresh, map };
}

export function createTradeForm(city, info, onChange = () => {}) {
  const el = create('div', 'form');
  const updates = [];
  let now = info;
  const refresh = (next = now) => {
    now = next;
    for (const update of updates) update();
  };
  const price = (good, side) => {
    const factor = side === 'sell' ? now.events.reduce((f, e) => f * (EVENTS[e.type].effect.trade ?? 1), 1) : 1;
    return decimal.format(TRADE.prices[good][side] * factor);
  };
  for (const [good, { name }] of Object.entries(GOODS)) {
    const field = choice(name, [
      { value: 'buy', label: 'Kaufen' }, { value: 'none', label: 'Nichts' }, { value: 'sell', label: 'Verkaufen' },
    ], (mode) => {
      setTrade(city, good, mode);
      refresh();
      onChange();
    });
    withIcon(field.el.querySelector('.field-title'), good);
    el.append(field.el);
    updates.push(() => {
      const mode = city.trade[good];
      const amount = Math.abs(now.trade.amounts[good] ?? 0);
      const plan = mode === 'none' ? '' : ` Nächster Monat: ${amount} ${mode === 'buy' ? 'kaufen' : 'verkaufen'}.`;
      field.set(mode, `Im Lager ${Math.floor(city.stock[good])}. Kauf ${price(good, 'buy')}, Verkauf ${price(good, 'sell')} Denare je Stück.${plan}`);
    });
  }
  const sum = create('p', 'field-title');
  el.append(sum);
  updates.push(() => {
    const { income, cost } = now.trade;
    sum.textContent = `Zusammen je Monat: +${income} / −${cost} Denare`;
  });
  refresh();
  return { el, refresh };
}

/** onPick(event) beim Antippen: Text zeigen oder zum Gebäude springen. */
export function renderEvents(el, events, onPick) {
  // Nur bei Änderung neu bauen, damit ein Tipp nicht ins Leere geht.
  const key = events.map((e) => `${e.type}${e.months}${e.building?.id ?? ''}`).join();
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.hidden = events.length === 0;
  el.replaceChildren(...events.map((event) => {
    const chip = create('button', `event-chip${event.good ? ' is-good' : ''}`);
    chip.type = 'button';
    chip.append(create('span', '', event.name), create('span', 'event-months', `noch ${event.months} Mon.`));
    chip.addEventListener('click', () => onPick(event));
    return withIcon(chip, event.type);
  }));
}

export const setSwitch = (el, on) => el.setAttribute('aria-checked', String(Boolean(on)));
