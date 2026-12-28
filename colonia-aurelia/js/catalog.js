// Colonia Aurelia – alle Gebäude nach Gruppen: Baumenü und Handbuch. Baut nur DOM.
//
//   buildGroups(buildings)       [{ id, name, icon, types }] mit allem, was man bauen kann
//   createBuildMenu(nav)         füllt #tools mit Knöpfen [data-tool] und Gruppen;
//                                { show(tool) }: Gruppe des Werkzeugs öffnen und hinschieben
//   createHandbook({ open })     Inhalt des Handbuchs als Element; open = aufgeklappter Eintrag: ein Gebäude,
//                                eine Gefahr aus HAZARDS, 'raid', 'rank' oder 'stages'
//
// Neues Gebäude: in config.js anlegen, hier in eine Gruppe eintragen, in sprites-city.js zeichnen.
// Was in keiner Gruppe steht, landet bei „Dienste“ und bleibt so in jedem Fall baubar.

import {
  BUILDINGS, GOODS, HAZARDS, HOUSE_LEVELS, MONUMENT_STAGES, RAIDS, RANKS, SETTINGS,
} from './config.js';
import { buildingFacts, NEED_NAMES } from './texts.js';
import { icon } from './icons.js';
import { paintIcon } from './render.js';

/** Immer sichtbar, gleich welche Gruppe offen ist. */
const FIXED = [['look', 'Ansehen'], ['demolish', 'Abriss'], ['road', null]];
const GROUPS = Object.freeze([
  { id: 'homes', name: 'Wohnen', icon: 'home', types: ['house'] },
  { id: 'supply', name: 'Versorgung', icon: 'grain', types: ['well', 'farm', 'granary', 'market', 'reservoir', 'aqueduct', 'fountain'] },
  { id: 'trades', name: 'Betriebe', icon: 'craft', types: ['claypit', 'pottery', 'olivegrove', 'oilpress', 'vineyard', 'winery', 'harbour'] },
  { id: 'services', name: 'Dienste', icon: 'services', types: ['forum', 'temple', 'baths', 'theatre', 'school', 'library', 'senate'] },
  { id: 'safety', name: 'Sicherheit', icon: 'shield', types: ['firehouse', 'prefecture', 'engineer', 'doctor', 'hospital', 'barracks', 'wall'] },
  { id: 'decor', name: 'Schmuck', icon: 'beauty', types: ['garden', 'monument'] },
]);
const FALLBACK = 'services';
/** Kurze Namen für die Knöpfe im Baumenü: Dort passt nur eine Zeile. */
const SHORT = { monument: 'Säule' };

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
  const tool = (type, name = SHORT[type] ?? buildings[type].name) => {
    const button = create('button', 'tool');
    button.type = 'button';
    button.dataset.tool = type;
    button.setAttribute('aria-pressed', String(type === 'look'));
    if (SHORT[type]) button.setAttribute('aria-label', `${buildings[type].name}, ${buildings[type].cost} Denare`);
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

const nameList = (types) => types.map((type) => BUILDINGS[type].name).join(', ');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const settingNote = (id) => `Einstellung „${SETTINGS[id].name}“, ausschaltbar.`;
/** Wer einen Dienst leistet, der eine Gefahr mindert; der wirksamste zuerst. */
const guardsOf = ({ guards }) => Object.keys(guards).sort((a, b) => guards[a] - guards[b])
  .flatMap((service) => Object.keys(BUILDINGS).filter((type) => BUILDINGS[type].service === service));

/** Was die Zahlen aus HAZARDS nicht sagen: Bild, Verlauf und Schaden. */
const DANGER_TEXTS = {
  fire: ({ burnMonths }) => ['ruin', `Eine besetzte Feuerwache verhütet die meisten Brände im Umkreis und löscht den Rest bis zum Monatsende. Ohne sie ist das Gebäude nach ${plural(burnMonths, 'Monat', 'Monaten')} eine Ruine, und das Feuer kann auf angrenzende Gebäude übergreifen. Eine Ruine reißt du kostenlos ab.`],
  collapse: ({ months }) => ['rubble', `Gebäude bekommen Risse, arbeiten aber weiter. Erreicht eine Bauhütte sie, sind sie zum Monatsende repariert. Sonst bleibt nach ${plural(months, 'Monat', 'Monaten')} nur Schutt, den du kostenlos abreißt. Forum, Straßen und Gärten trifft es nie.`],
  plague: ({ months, monthsWithDoctor }) => ['doctor', `In kranken Häusern arbeitet niemand, sie zahlen keine Steuern und verlieren Bewohner. Das dauert ${plural(months, 'Monat', 'Monate')}, mit einem Arzt ${monthsWithDoctor}. Ein Hospital heilt sofort. Ohne beide kann die Seuche auf Nachbarhäuser überspringen.`],
  crime: ({ loot }) => ['prefecture', `Diebe holen bis zu ${loot.max} Denare aus der Kasse, höchstens ${Math.round(loot.share * 100)} % davon. Vor allem einfache Häuser sind betroffen.`],
};

function dangerEntry(id, open) {
  const hazard = HAZARDS[id];
  const [picture, text] = DANGER_TEXTS[id]?.(hazard) ?? ['rubble', ''];
  return entry(picture, hazard.name, settingNote(hazard.setting), [
    create('p', 'field-note', text),
    facts([['Schutz', nameList(guardsOf(hazard))], ['Frühestens', `ab Monat ${hazard.graceMonths}`]]),
  ], open);
}

function raidEntry(open) {
  const { garrison } = BUILDINGS.barracks;
  return entry('barracks', 'Überfälle', settingNote('raids'), [
    create('p', 'field-note', `Späher melden Räuber ${plural(RAIDS.warnMonths, 'Monat', 'Monate')} vorher. Gibt es bei der Ankunft mindestens so viele Soldaten, wie der Angriff stark ist, wird er abgewehrt. Sonst plündern die Räuber die Kasse und zerstören bis zu ${RAIDS.maxDestroyed} Gebäude; Forum, Senat und Monument verschonen sie.`),
    create('p', 'field-note', `Eine Kaserne bildet ${RAIDS.recruits} Soldaten im Monat aus und ist erst nach ${Math.ceil(garrison / RAIDS.recruits)} Monaten voll. Wer erst nach der Warnung baut, hat höchstens ${RAIDS.warnMonths * RAIDS.recruits} Soldaten je Kaserne. Baue also vorher.`),
    create('p', 'field-note', `Eine Mauer hilft nur, wenn sie rundum geschlossen ist; Wasser und Fels zählen mit. Umschließt sie alle Gebäude, ist der Angriff nur noch ${Math.round(RAIDS.wallFactor * 100)} % so stark. Baust du sie über eine Straße, entsteht ein Tor.`),
    facts([['Frühestens', `ab Monat ${RAIDS.graceMonths} und ${RAIDS.minPopulation} Einwohnern`]]),
  ], open);
}

const goodsText = (goods) => Object.entries(goods).map(([good, amount]) => `${amount} ${GOODS[good].name}`);

function rankEntry(open) {
  const list = create('ol', 'levels');
  for (const { name, gift, goals } of RANKS) {
    const li = create('li');
    const wants = [goals.population && `${goals.population} Einwohner`,
      goals.houses && `${goals.houses.count} × ${HOUSE_LEVELS[goals.houses.level].name} oder besser`].filter(Boolean);
    li.append(create('strong', '', name), create('span', '', gift ? ` ${gift} Denare Geschenk` : ''),
      create('span', 'field-note', wants.length ? wants.join(', ') : 'So beginnt jede Stadt'));
    list.append(li);
  }
  return entry('senate', 'Ränge', 'Ein besetzter Senat erhebt deine Stadt.', [
    list, create('p', 'field-note', 'Auf kleinen Karten genügt weniger. Was deine Stadt gerade braucht, steht im Fenster „Ziele“ oder „Stadt“. Ein Rang geht nie verloren.'),
  ], open);
}

function monumentEntry(open) {
  return entry('monument', BUILDINGS.monument.name, `Das große Ziel, ab dem Rang „${RANKS[BUILDINGS.monument.rank].name}“.`, [
    create('p', 'field-note', 'Der Bau nimmt jeden Monat Geld und Waren, noch bevor Häuser und Hafen etwas bekommen. Fehlt etwas, ruht er, und nichts geht verloren.'),
    facts(MONUMENT_STAGES.map(({ name, months, money, goods }) => [`${name}, ${months} Monate`, [`${money} Denare`, ...goodsText(goods)].join(', ')])),
  ], open);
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
  el.append(create('h3', '', 'Gefahren'), ...Object.keys(HAZARDS).map((id) => dangerEntry(id, open === id)), raidEntry(open === 'raid'),
    create('h3', '', 'Aufstieg'), rankEntry(open === 'rank'), monumentEntry(open === 'stages'));
  return el;
}
