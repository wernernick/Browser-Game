// Colonia Aurelia – eingefärbte Karte: Gefahren, Schutz vor Überfällen und Reichweite der Dienste. Kein DOM.
//
//   LAYERS                        [{ id, name, icon }]: je Gefahr aus HAZARDS, 'raid' und je Dienst einer
//   TONES                         Farbe, Strichzeichen und Name je Einstufung
//   readLayer(city, info, id)     { cells: Set der Felder in Reichweite, marks: [{ building, tone }],
//                                   sources: [tätige Gebäude, die schützen oder den Dienst leisten] }
//   describeLayer(city, info, id) { text, legend: [Einstufung] } für die Leiste
//   hazardTone(entry, id)         Einstufung eines Gebäudes, null = diese Gefahr droht dort nicht
//   hazardOn(city, id)            Ist der Regler dieser Gefahr an?
//   raidOutlook(info)             'won' | 'lost' | null: Reichen die Soldaten heute für den nahenden Angriff?
// Eine neue Gefahr oder ein neuer Dienst in config.js erscheint von selbst; nur Name und Zeichen stehen hier.

import { BUILDINGS, HAZARD_PACE, HAZARDS, SETTINGS } from './config.js';
import { coverageRect } from './engine.js';

const NAMES = {
  water: ['Wasser', 'water'], food: ['Nahrung', 'food'], faith: ['Glaube', 'faith'], tax: ['Steuern', 'money'],
  beauty: ['Schönheit', 'beauty'], bath: ['Baden', 'bath'], culture: ['Schauspiel', 'culture'],
  running: ['Fließendes Wasser', 'running'], school: ['Schule', 'school'], library: ['Bibliothek', 'library'], doctor: ['Arzt', 'doctor'],
};
/**
 * guards: Dienste, die eine Gefahr abwenden (die übrigen in HAZARDS lindern nur); keeper: was man dafür baut;
 * limits: Chance je Monat, ab der sie als mittel oder hoch gilt (ungeschützt, „normal“); hit: laufende Schäden.
 */
const DANGERS = {
  fire: {
    name: 'Brandgefahr', icon: 'fire', guards: ['fire'], keeper: 'Feuerwache', limits: [0.0005, 0.001],
    off: 'Brände sind ausgeschaltet: Hier brennt nichts ab.', hit: ['Ein Gebäude brennt!', 'Gebäude brennen!'],
  },
  collapse: {
    name: 'Einsturzgefahr', icon: 'cracked', guards: ['repair'], keeper: 'Bauhütte', limits: [0.0004, 0.0007],
    off: 'Weitere Gefahren sind ausgeschaltet: Hier stürzt nichts ein.', hit: ['Ein Gebäude hat Risse!', 'Gebäude haben Risse!'],
  },
  plague: {
    name: 'Seuchengefahr', icon: 'sick', guards: ['doctor', 'hospital'], keeper: 'Arzt oder Hospital', limits: [0.0005, 0.0008],
    off: 'Weitere Gefahren sind ausgeschaltet: Hier bricht keine Seuche aus.', hit: ['Ein Haus ist krank!', 'Häuser sind krank!'],
  },
  crime: {
    name: 'Diebstahl', icon: 'theft', guards: ['order'], keeper: 'Präfektur', limits: [0.0006, 0.0014],
    off: 'Weitere Gefahren sind ausgeschaltet: Hier wird nichts gestohlen.', hit: ['', ''],
  },
};
const dangerOf = (id) => DANGERS[id] ?? {
  name: HAZARDS[id].name, icon: 'event', guards: Object.keys(HAZARDS[id].guards), keeper: 'Schutz', limits: [0.0005, 0.001],
  off: 'Diese Gefahr ist ausgeschaltet.', hit: ['Ein Gebäude ist betroffen!', 'Gebäude sind betroffen!'],
};

const defs = Object.values(BUILDINGS);
const provides = (def, service) => def.service === service || def.extra === service;
const providersOf = (service) => defs.filter((def) => provides(def, service));
// Was nur vor Gefahren schützt, steht schon bei der Gefahr. Der Arzt ist zugleich ein Bedürfnis der Häuser.
const covered = new Set(Object.keys(HAZARDS).flatMap((id) => dangerOf(id).guards).filter((id) => id !== 'doctor'));
const services = [...new Set(defs.flatMap((def) => [def.service, def.extra]).filter((id) => id && !covered.has(id)))];

export const LAYERS = Object.freeze([
  ...Object.keys(HAZARDS).map((id) => ({ id, name: dangerOf(id).name, icon: dangerOf(id).icon })),
  { id: 'raid', name: 'Überfälle', icon: 'raid' },
  ...services.map((id) => {
    const [name, icon] = NAMES[id] ?? [providersOf(id)[0].name, 'layers'];
    return { id, name, icon };
  }),
].map(Object.freeze));

const CHECK = [[[-9, 0], [-2, 7], [10, -7]]];
const CROSS = [[[-7, -7], [7, 7]], [[7, -7], [-7, 7]]];
const BANG = [[[0, -10], [0, 2]], [[0, 9], [0, 9.1]]];
/** glyph: Striche um die Mitte des Gebäudes, damit es nicht allein an der Farbe hängt. */
export const TONES = Object.freeze({
  guarded: { name: 'geschützt', color: '#3fa7c4', glyph: CHECK },
  hit: { name: 'betroffen', color: '#d23a28', glyph: [] },
  low: { name: 'geringe Gefahr', color: '#e3c95a', glyph: [] },
  mid: { name: 'mittlere Gefahr', color: '#ee8f3a', glyph: [[[-6, 0], [6, 0]]] },
  high: { name: 'hohe Gefahr', color: '#d23a28', glyph: BANG },
  walled: { name: 'hinter der Mauer', color: '#3fa7c4', glyph: CHECK },
  open: { name: 'für Angreifer erreichbar', color: '#ee7a3a', glyph: CROSS },
  reached: { name: 'versorgt', color: '#3fa7c4', glyph: CHECK },
  missed: { name: 'nicht erreicht', color: '#ee7a3a', glyph: CROSS },
});

export function hazardTone(entry, id) {
  if (!entry) return null;
  const { field } = HAZARDS[id];
  if (field && entry[field] > 0) return 'hit';
  const chance = entry.chances?.[id] ?? 0;
  if (chance <= 0) return null;
  const { guards, limits } = dangerOf(id);
  if (guards.some((service) => entry.reachedBy.has(service))) return 'guarded';
  return chance < limits[0] ? 'low' : chance < limits[1] ? 'mid' : 'high';
}

export const hazardOn = (city, id) => {
  const { setting } = HAZARDS[id];
  return HAZARD_PACE[city.settings?.[setting] ?? SETTINGS[setting].default] > 0;
};
const raidsOn = (city) => (city.settings?.raids ?? SETTINGS.raids.default) !== 'off';

export const raidOutlook = (info) => (info.raid ? (info.defence >= info.raid.attack ? 'won' : 'lost') : null);

export function readLayer(city, info, id) {
  const { size } = city.map;
  const cells = new Set();
  const marks = [];
  const isHazard = Object.hasOwn(HAZARDS, id);
  const wanted = isHazard ? dangerOf(id).guards : [id];
  const sources = city.buildings.filter((b) => (id === 'raid' ? BUILDINGS[b.type]?.garrison > 0
    : wanted.some((service) => provides(BUILDINGS[b.type] ?? {}, service)) && info.buildings.get(b.id)?.active));
  for (const b of id === 'raid' ? [] : sources) {
    const { x0, y0, x1, y1 } = coverageRect(b.type, b.x, b.y);
    for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++) cells.add(y * size + x);
    }
  }
  for (const building of city.buildings) {
    const def = BUILDINGS[building.type];
    const entry = info.buildings.get(building.id);
    if (!def || !entry) continue;
    if (isHazard) {
      const tone = hazardTone(entry, id);
      if (tone) marks.push({ building, tone });
    } else if (id === 'raid') {
      if (def.placeable && !def.carries && !def.blocks) marks.push({ building, tone: info.exposed.has(building.id) ? 'open' : 'walled' });
    } else if (building.type === 'house') {
      marks.push({ building, tone: entry.reachedBy.has(id) ? 'reached' : 'missed' });
    }
  }
  return { cells, marks, sources };
}

const count = (marks, ...tones) => marks.filter((m) => tones.includes(m.tone)).length;

export function describeLayer(city, info, id) {
  const { marks, sources } = readLayer(city, info, id);
  if (Object.hasOwn(HAZARDS, id)) {
    const { off, hit, keeper } = dangerOf(id);
    if (!hazardOn(city, id)) return { text: off, legend: [] };
    const hits = count(marks, 'hit');
    const now = hits === 0 ? '' : `${hits === 1 ? hit[0] : `${hits} ${hit[1]}`} `;
    const open = count(marks, 'mid', 'high');
    return {
      text: now + (open > 0 ? `${open === 1 ? 'Ein Gebäude ist' : `${open} Gebäude sind`} gefährdet, hier fehlt Schutz: ${keeper}.` : now ? 'Die übrigen sind kaum gefährdet.' : 'Kein Gebäude ist ernsthaft gefährdet.'),
      legend: [...(hits ? ['hit'] : []), 'guarded', 'low', 'mid', 'high'],
    };
  }
  if (id === 'raid') {
    if (!raidsOn(city)) return { text: 'Überfälle sind ausgeschaltet.', legend: [] };
    const open = count(marks, 'open');
    const walls = open === 0 ? 'Die Mauer schützt alle Gebäude.' : open === marks.length ? 'Keine geschlossene Mauer.' : `Ohne Mauerschutz: ${open} von ${marks.length}.`;
    return {
      text: `${info.raid ? `Angriff ${info.raid.attack}, Soldaten ${info.defence}.` : `Soldaten: ${info.defence}.`} ${walls}`,
      legend: ['walled', 'open'],
    };
  }
  const names = providersOf(id).map(({ name }) => name);
  return {
    text: sources.length === 0 ? `Nicht in Betrieb: ${names.join(', ')}.`
      : `${names.join(', ')}: ${count(marks, 'reached')} von ${marks.length} Wohnhäusern erreicht.`,
    legend: ['reached', 'missed'],
  };
}
