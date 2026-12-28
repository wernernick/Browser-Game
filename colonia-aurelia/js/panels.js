// Colonia Aurelia – Bausteine für Fenster und Anzeigen: Regler, Handel, Ereignisse.
// Baut nur DOM; geändert wird allein, was die Rückrufe des Aufrufers tun.
//
//   createSettingsForm(settings, { running, free, safe, peaceful, onChange })
//       Schwierigkeitsgrad, Ereignisse und alle Regler als { el, refresh(), map }.
//       settings (city.settings oder eine Kopie von state.prefs.city) wird direkt
//       geändert, danach folgt onChange(). running: laufende Stadt, ohne Startkapital.
//       free: zusätzlich Landschaft und Größe; map = { landscape, size } ist die Wahl.
//       safe: Mission ohne Gefahren und Überfälle, peaceful: ohne Überfälle; statt der Regler steht dort ein Hinweis.
//   createTradeForm(city, info, onChange)   { el, refresh(info) }, ändert city.trade
//   renderStock(el, city, info)             Vorräte aus GOODS; Getreide mit Platz im Speicher
//   renderGoalList(el, goals)               Ziele oder Rangbedingungen: [{ label, have, need, done }]
//   renderEvents(el, events, onPick)        Chips aus eventsRunning() (texts.js)
//   createLayerBar(el, onPick)              Leiste zum Einfärben der Karte; onPick(Kennung | null)
//       { set(id | null, city, info) }: zeigt Wahl, Satz und Legende, null blendet sie aus
//   setSwitch(el, on)                       Schalter .switch

import {
  SETTINGS, DIFFICULTIES, FREE, GOODS, TRADE, EVENTS, RULES,
} from './config.js';
import {
  changeSetting, difficultySettings, setTrade,
} from './state.js';
import { icon } from './icons.js';
import { LAYERS, TONES, describeLayer } from './layers.js';

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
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

/** Regler mit eigener Knopfreihe: Hinweis bei „aus“, sonst, und wenn die Mission ihn festlegt. */
const RISKS = {
  hazards: ['Aus: Kein Gebäude brennt ab.', 'Gebäude können abbrennen. Eine Feuerwache in der Nähe schützt sie.', 'In dieser Mission kann nichts abbrennen.'],
  dangers: ['Aus: Keine Einstürze, Seuchen und Diebe.', 'Einstürze, Seuchen und Diebstahl. Bauhütte, Arzt und Präfektur schützen.', 'In dieser Mission bleibt die Stadt davon verschont.'],
  raids: ['Aus: Niemand greift die Stadt an.', 'Räuber greifen an, aber mit Vorwarnung. Kasernen und Mauern schützen.', 'In dieser Mission greift niemand an.'],
};

export function createSettingsForm(settings, { running = false, free = false, safe = false, peaceful = false, onChange = () => {} } = {}) {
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
  // Eine laufende Mission ohne Gefahren bleibt es auch bei anderem Schwierigkeitsgrad.
  const barred = (id) => (safe && Object.hasOwn(RISKS, id)) || (peaceful && id === 'raids');
  const fixed = (id) => running && (id === 'startMoney' || barred(id));
  const pickGrade = (grade) => {
    const wanted = difficultySettings(grade);
    for (const id of Object.keys(SETTINGS)) {
      if (!fixed(id)) changeSetting(settings, id, wanted[id]);
    }
    refresh();
    onChange();
  };
  // Das Startkapital ist in einer laufenden Stadt längst ausgezahlt; was feststeht, zählt nicht mit.
  const grade = () => Object.keys(DIFFICULTIES).find((name) => {
    const preset = difficultySettings(name);
    return Object.keys(SETTINGS).every((id) => fixed(id) || settings[id] === preset[id]);
  }) ?? null;
  add(el, choice('Schwierigkeitsgrad', grades, pickGrade), (field) => {
    const now = grade();
    field.set(now, now === null ? 'Eigene Mischung' : '');
  });
  add(el, choice(SETTINGS.events.name, SETTINGS.events.options, (value) => change('events', value)),
    (field) => field.set(settings.events, settings.events === 'off'
      ? 'Aus: Es passiert nichts Unerwartetes.' : 'Feuer, Dürre, Feste und mehr. Jederzeit umstellbar.'));

  for (const [id, [off, on, never]] of Object.entries(RISKS)) {
    if (barred(id)) {
      const field = create('div', 'field');
      field.append(create('span', 'field-title', SETTINGS[id].name), create('p', 'field-note', never));
      el.append(field);
    } else {
      add(el, choice(SETTINGS[id].name, SETTINGS[id].options, (value) => change(id, value)),
        (field) => field.set(settings[id], settings[id] === 'off' ? off : on));
    }
  }

  const details = create('details', 'details');
  details.append(create('summary', '', 'Weitere Regler'));
  const list = create('div', 'form');
  details.append(list);
  for (const id of Object.keys(SETTINGS)) {
    if (id === 'events' || Object.hasOwn(RISKS, id) || (running && id === 'startMoney')) continue;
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
  const key = events.map((e) => `${e.type}${e.months}${e.building?.id ?? ''}${e.note ?? ''}`).join();
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.hidden = events.length === 0;
  el.replaceChildren(...events.map((event) => {
    const chip = create('button', `event-chip${event.good ? ' is-good' : ''}${event.type === 'raid' ? ' is-raid' : ''}`);
    chip.type = 'button';
    chip.append(create('span', '', event.name));
    const note = event.note ?? `noch ${event.months} Mon.`;
    if (note) chip.append(create('span', 'event-months', note));
    chip.addEventListener('click', () => onPick(event));
    return withIcon(chip, event.type);
  }));
}

export function renderStock(el, city, info) {
  el.replaceChildren(...Object.entries(GOODS).flatMap(([good, { name }]) => {
    const space = good === 'grain' ? info.grainCapacity : RULES.goodsCapacity;
    return [withIcon(create('dt', '', ` ${name}`), good), create('dd', '', `${number.format(Math.floor(city.stock[good] ?? 0))} / ${number.format(space)}`)];
  }));
}

export function renderGoalList(el, goals) {
  el.replaceChildren(...goals.map((g) => {
    const li = create('li', g.done ? 'is-done' : '');
    li.append(create('span', '', g.label), create('span', '', `${number.format(g.have)} / ${number.format(g.need)}${g.done ? ' ✓' : ''}`));
    return li;
  }));
}

export function createLayerBar(el, onPick) {
  const row = create('div', 'layer-row');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Karte einfärben nach');
  const buttons = LAYERS.map(({ id, name, icon: sign }) => {
    const button = withIcon(create('button', 'btn', name), sign);
    button.type = 'button';
    button.addEventListener('click', () => onPick(id));
    row.append(button);
    return [id, button];
  });
  const text = create('p', 'layer-text');
  const legend = create('ul', 'legend');
  const close = create('button', 'btn');
  close.type = 'button';
  close.setAttribute('aria-label', 'Karte normal zeigen');
  close.innerHTML = icon('close');
  close.addEventListener('click', () => onPick(null));
  const body = create('div', 'layer-body');
  body.append(text, legend);
  const foot = create('div', 'layer-foot');
  foot.append(body, close);
  el.replaceChildren(row, foot);
  /** Dieselben Striche wie auf der Karte (render.js). */
  const swatch = ({ color, glyph }) => {
    const lines = glyph.map((stroke) => `M${stroke.map(([x, y]) => `${x} ${y}`).join('L')}`).join('');
    return `<svg viewBox="-16 -16 32 32" aria-hidden="true"><rect x="-15" y="-15" width="30" height="30" rx="6" fill="${color}"/><path d="${lines}" fill="none" stroke="#1d120a" stroke-width="9" stroke-linecap="round"/><path d="${lines}" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/></svg>`;
  };
  let shown = null;
  return {
    set(id, city, info) {
      el.hidden = id === null;
      if (id === null) { shown = null; return; }
      for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === id));
      const now = describeLayer(city, info, id);
      text.textContent = now.text;
      legend.replaceChildren(...now.legend.map((tone) => {
        const li = create('li', '', TONES[tone].name);
        li.insertAdjacentHTML('afterbegin', swatch(TONES[tone]));
        return li;
      }));
      // Nur bei neuer Wahl hinschieben, sonst rutschte die Reihe jeden Monat unter dem Finger weg.
      if (shown !== id) buttons.find(([key]) => key === id)?.[1].scrollIntoView({ block: 'nearest', inline: 'center' });
      shown = id;
    },
  };
}

export const setSwitch = (el, on) => el.setAttribute('aria-checked', String(Boolean(on)));
