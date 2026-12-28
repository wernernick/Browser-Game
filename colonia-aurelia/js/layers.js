// Colonia Aurelia – eingefärbte Karte: Brandgefahr und Reichweite der Dienste. Kein DOM.
//
//   LAYERS                        [{ id, name, icon }]: 'fire' und je Dienst einer, aus BUILDINGS
//   TONES                         Farbe, Strichzeichen und Name je Einstufung
//   readLayer(city, info, id)     { cells: Set der Felder in Reichweite, marks: [{ building, tone }],
//                                   sources: [tätige Gebäude, die den Dienst leisten] }
//   describeLayer(city, info, id) { text, legend: [Einstufung] } für die Leiste
// Ein neuer Dienst in config.js erscheint von selbst; nur Name und Zeichen stehen hier.

import { BUILDINGS, HAZARD_PACE, SETTINGS } from './config.js';
import { coverageRect, serviceReach } from './engine.js';

const NAMES = {
  water: ['Wasser', 'water'], food: ['Nahrung', 'food'], faith: ['Glaube', 'faith'], tax: ['Steuern', 'money'],
  beauty: ['Schönheit', 'beauty'], bath: ['Baden', 'bath'], culture: ['Schauspiel', 'culture'],
};
const providerOf = (service) => Object.values(BUILDINGS).find((def) => def.service === service);
const services = [...new Set(Object.values(BUILDINGS).map((def) => def.service).filter(Boolean))];

export const LAYERS = Object.freeze([
  { id: 'fire', name: 'Brandgefahr', icon: 'fire' },
  ...services.filter((id) => id !== 'fire').map((id) => {
    const [name, icon] = NAMES[id] ?? [providerOf(id).name, 'layers'];
    return { id, name, icon };
  }),
].map(Object.freeze));

const CHECK = [[[-9, 0], [-2, 7], [10, -7]]];
const CROSS = [[[-7, -7], [7, 7]], [[7, -7], [-7, 7]]];
const BANG = [[[0, -10], [0, 2]], [[0, 9], [0, 9.1]]];
/** glyph: Striche um die Mitte des Gebäudes, damit es nicht allein an der Farbe hängt. */
export const TONES = Object.freeze({
  guarded: { name: 'Feuerwache in Reichweite', color: '#3fa7c4', glyph: CHECK },
  burning: { name: 'brennt', color: '#d23a28', glyph: [] },
  low: { name: 'geringe Gefahr', color: '#e3c95a', glyph: [] },
  mid: { name: 'mittlere Gefahr', color: '#ee8f3a', glyph: [[[-6, 0], [6, 0]]] },
  high: { name: 'hohe Gefahr', color: '#d23a28', glyph: BANG },
  reached: { name: 'versorgt', color: '#3fa7c4', glyph: CHECK },
  missed: { name: 'nicht erreicht', color: '#ee7a3a', glyph: CROSS },
});

/** Chance je Monat, ab der eine Gefahr als mittel oder hoch gilt (ungeschützt, „normal“). */
const LIMITS = [0.0005, 0.001];

/** Einstufung eines Gebäudes; null, wenn dort nichts brennen kann. entry = info.buildings.get(id). */
export function fireTone(entry) {
  if (!entry || (entry.fireChance <= 0 && !(entry.burning > 0))) return null;
  if (entry.burning > 0) return 'burning';
  if (entry.guarded) return 'guarded';
  return entry.fireChance < LIMITS[0] ? 'low' : entry.fireChance < LIMITS[1] ? 'mid' : 'high';
}

export const hazardsOn = (city) => HAZARD_PACE[city.settings?.hazards ?? SETTINGS.hazards.default] > 0;

export function readLayer(city, info, id) {
  const { size } = city.map;
  const cells = new Set();
  const sources = city.buildings.filter((b) => BUILDINGS[b.type]?.service === id && info.buildings.get(b.id)?.active);
  for (const b of sources) {
    const { x0, y0, x1, y1 } = coverageRect(b.type, b.x, b.y);
    for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++) cells.add(y * size + x);
    }
  }
  const marks = [];
  if (id === 'fire') {
    for (const building of city.buildings) {
      const tone = fireTone(info.buildings.get(building.id));
      if (tone) marks.push({ building, tone });
    }
  } else {
    const reached = serviceReach(city, info, id);
    for (const building of city.buildings) {
      if (building.type === 'house') marks.push({ building, tone: reached.has(building.id) ? 'reached' : 'missed' });
    }
  }
  return { cells, marks, sources };
}

export function describeLayer(city, info, id) {
  if (id === 'fire') {
    if (!hazardsOn(city)) return { text: 'Gefahren sind ausgeschaltet: Hier brennt nichts ab.', legend: [] };
    const exposed = city.buildings.filter((b) => ['mid', 'high'].includes(fireTone(info.buildings.get(b.id)))).length;
    const fires = info.fires === 0 ? '' : info.fires === 1 ? 'Ein Gebäude brennt! ' : `${info.fires} Gebäude brennen! `;
    return {
      text: fires + (exposed === 0 ? (fires ? 'Die übrigen sind kaum gefährdet.' : 'Kein Gebäude ist ernsthaft gefährdet.')
        : `Ohne Feuerwache in der Nähe gefährdet: ${exposed}.`),
      legend: ['guarded', 'low', 'mid', 'high'],
    };
  }
  const { marks, sources } = readLayer(city, info, id);
  const { name } = providerOf(id);
  const missed = marks.filter((m) => m.tone === 'missed').length;
  return {
    text: sources.length === 0 ? `Nicht in Betrieb: ${name}.`
      : `${name}: ${marks.length - missed} von ${marks.length} Wohnhäusern erreicht.`,
    legend: ['reached', 'missed'],
  };
}
