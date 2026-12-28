// Colonia Aurelia – alle Gebäude nach Gruppen: Baumenü und Handbuch. Baut nur DOM.
//
//   buildGroups(buildings)       [{ id, name, icon, types }] mit allem, was man bauen kann
//   createBuildMenu(nav)         füllt #tools mit Knöpfen [data-tool] und Gruppen;
//                                { show(tool) }: Gruppe des Werkzeugs öffnen und hinschieben
//   createHandbook({ open })     Inhalt des Handbuchs als Element; open = aufgeklappter Typ
//
// Neues Gebäude: in config.js anlegen, hier in eine Gruppe eintragen, in sprites.js zeichnen.
// Was in keiner Gruppe steht, landet bei „Dienste“ und bleibt so in jedem Fall baubar.
// Gedacht ist: Öl- und Weinbetriebe -> trades; Schule, Bibliothek, Senat -> services;
// Präfektur, Baumeister, Arzt, Hospital, Kaserne, Mauer -> safety; Aquädukt, Brunnenhaus -> supply; Monument -> decor.

import { BUILDINGS, HOUSE_LEVELS, HAZARDS } from './config.js';
import { buildingFacts, NEED_NAMES } from './texts.js';
import { icon } from './icons.js';
import { paintIcon } from './render.js';

/** Immer sichtbar, gleich welche Gruppe offen ist. */
const FIXED = [['look', 'Ansehen'], ['demolish', 'Abriss'], ['road', null]];
const GROUPS = Object.freeze([
  { id: 'homes', name: 'Wohnen', icon: 'home', types: ['house'] },
  { id: 'supply', name: 'Versorgung', icon: 'grain', types: ['well', 'farm', 'granary', 'market'] },
  { id: 'trades', name: 'Betriebe', icon: 'craft', types: ['claypit', 'pottery', 'harbour'] },
  { id: 'services', name: 'Dienste', icon: 'services', types: ['forum', 'temple', 'baths', 'theatre'] },
  { id: 'safety', name: 'Sicherheit', icon: 'shield', types: ['firehouse'] },
  { id: 'decor', name: 'Schmuck', icon: 'beauty', types: ['garden'] },
]);
const FALLBACK = 'services';

function create(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function buildGroups(buildings = BUILDINGS) {
  const can = (type) => buildings[type]?.placeable;
  const known = new Set([...FIXED.map(([type]) => type), ...GROUPS.flatMap((g) => g.types)]);
  const rest = Object.keys(buildings).filter((type) => can(type) && !known.has(type));
  return GROUPS.map((g) => ({ ...g, types: [...g.types.filter(can), ...(g.id === FALLBACK ? rest : [])] }))
    .filter((g) => g.types.length > 0);
}

export function createBuildMenu(nav, buildings = BUILDINGS) {
  const tool = (type, name = buildings[type].name) => {
    const button = create('button', 'tool');
    button.type = 'button';
    button.dataset.tool = type;
    button.setAttribute('aria-pressed', String(type === 'look'));
    const picture = create('canvas');
    picture.dataset.paint = type;
    paintIcon(picture, type);
    button.append(picture, create('span', 'tool-name', name), create('span', 'tool-cost', buildings[type]?.cost ?? ''));
    return button;
  };
  const fixed = create('div', 'tools-fixed');
  fixed.append(...FIXED.map(([type, name]) => tool(type, name ?? undefined)));

  const tabs = create('div', 'tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Gebäudegruppen');
  const list = create('div', 'tools-list');
  // Zeigt am Rand an, dass es weitergeht.
  const more = () => {
    const [x, y] = [list.scrollWidth - list.clientWidth - list.scrollLeft, list.scrollHeight - list.clientHeight - list.scrollTop];
    list.classList.toggle('has-more', x > 4 || y > 4);
  };
  list.addEventListener('scroll', more, { passive: true });
  new ResizeObserver(more).observe(list);

  const groups = buildGroups(buildings).map((group) => {
    const tab = create('button', 'tab');
    tab.type = 'button';
    tab.dataset.group = group.id;
    tab.innerHTML = icon(group.icon);
    tab.append(create('span', '', group.name));
    const panel = create('div', 'tools-group');
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', group.name);
    panel.append(...group.types.map((type) => tool(type)));
    tab.addEventListener('click', () => open(group.id));
    tabs.append(tab);
    list.append(panel);
    return { ...group, tab, panel };
  });
  function open(id) {
    for (const g of groups) {
      g.panel.hidden = g.id !== id;
      g.tab.setAttribute('aria-pressed', String(g.id === id));
    }
    list.scrollTo(0, 0);
    more();
  }
  nav.replaceChildren(tabs, fixed, list);
  open(groups[0].id);
  return {
    show(type) {
      const group = groups.find((g) => g.types.includes(type));
      if (!group) return;
      if (group.panel.hidden) open(group.id);
      group.panel.querySelector(`[data-tool="${CSS.escape(type)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    },
  };
}

function facts(rows) {
  const el = create('dl', 'rows');
  for (const [term, value] of rows) el.append(create('dt', '', term), create('dd', '', value));
  return el;
}

/** Aufklappbarer Eintrag mit Bild. */
function entry(type, title, summary, content, open) {
  const el = create('details', 'entry');
  el.open = open;
  const head = create('summary');
  const picture = create('canvas');
  paintIcon(picture, type, 44);
  const text = create('span', 'entry-text');
  text.append(create('strong', '', title), create('span', 'field-note', summary));
  head.append(picture, text);
  el.append(head, ...content);
  return el;
}

function houseTable() {
  const el = create('ol', 'levels');
  let before = [];
  for (const { name, capacity, needs } of HOUSE_LEVELS) {
    const fresh = needs.filter((need) => !before.includes(need)).map((need) => NEED_NAMES[need] ?? need);
    before = needs;
    const li = create('li');
    li.append(create('strong', '', name), create('span', '', ` bis ${capacity} Bewohner`),
      create('span', 'field-note', fresh.length ? `Braucht zusätzlich: ${fresh.join(', ')}` : 'Braucht nur eine Straße'));
    el.append(li);
  }
  return el;
}

export function createHandbook({ open = null } = {}) {
  const el = create('div', 'handbook');
  const types = [{ id: 'roads', name: 'Wege', types: ['road'] }, ...buildGroups()];
  for (const group of types) {
    el.append(create('h3', '', group.name));
    for (const type of group.types) {
      const def = BUILDINGS[type];
      const content = [facts(buildingFacts(type))];
      if (type === 'house') content.push(houseTable());
      el.append(entry(type, def.name, def.description, content, type === open));
    }
  }
  const { burnMonths } = HAZARDS.fire;
  el.append(create('h3', '', 'Gefahren'), entry('ruin', 'Wenn es brennt', 'Nur, wenn „Gefahren“ eingeschaltet ist.', [
    create('p', 'field-note', `Eine besetzte Feuerwache verhütet die meisten Brände im Umkreis und löscht den Rest bis zum Monatsende. Dazu müssen Wache und Gebäude am selben Straßennetz liegen. Auch ein Brunnen in der Nähe senkt die Gefahr etwas. Ohne Feuerwache ist das Gebäude nach ${burnMonths} Monaten eine Ruine, und das Feuer kann auf angrenzende Gebäude übergreifen. Eine Ruine reißt du kostenlos ab.`),
  ], open === 'ruin'));
  return el;
}
