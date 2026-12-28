// Colonia Aurelia – Zeichen über Gebäuden: was fehlt wo? Kein DOM.
//
//   houseLacks(info, house)       was dem Haus zum Halten seiner Stufe fehlt
//   findSigns(city, info)         [{ kind, wish, building, count }]
//     Mangel (wish = false): das Gebäude steht still oder das Haus steigt bald ab.
//     Wunsch (wish = true): volles Haus, dem nur das noch zur nächsten Stufe fehlt;
//     je Nachbarschaft und Wunsch nur einmal.
//   bundle(signs, position, distance, mixed)   fasst eng beieinander liegende Zeichen zusammen
//   drawSign(c, sign)             Mitte unten im Ursprung, rund 30 Einheiten hoch
// Mangel ist ein dunkler Schild mit Spitze, Wunsch eine kleine helle Blase; jede
// Ursache hat eine eigene Form. Die Farbe ist nur Beigabe.

import { HOUSE_LEVELS } from './config.js';
import { houseStatus } from './engine.js';
import { GLYPHS } from './icons.js';

const TAU = Math.PI * 2;
const URGENT = ['fire', 'sick', 'cracked'];
const WISH_BLOCK = 6;            // Felder je Nachbarschaft
const COLOR = {
  water: '#2f7fa8', bath: '#2f7fa8', food: '#8a6a14', input: '#96502b', full: '#8a6a14', beauty: '#4c7a2c',
  faith: '#7a3f6d', culture: '#7a3f6d', goods: '#96502b', oil: '#7d7420', wine: '#7a2f4c', running: '#2f7fa8', dry: '#2f7fa8',
  doctor: '#3f7a3c', school: '#38696f', library: '#38696f', sick: '#6f7a1e', cracked: '#8a5a22',
};

export function houseLacks(info, house) {
  const entry = info.buildings.get(house.id);
  if (!entry || entry.burning > 0 || entry.sick > 0) return [];   // Brand und Seuche gehen vor
  const lacks = HOUSE_LEVELS[house.level].needs.filter((need) => !entry.supplies.has(need));
  return entry.connected ? lacks : ['road', ...lacks];
}

export function findSigns(city, info) {
  const signs = [];
  const wishes = new Map();
  for (const building of city.buildings) {
    const entry = info.buildings.get(building.id);
    if (!entry) continue;
    let kind = entry.problem;
    if (kind === 'event') kind = info.events.find((e) => e.target === building.id)?.type ?? 'event';
    if (entry.cracked > 0) kind = 'cracked';   // das Gebäude arbeitet weiter, darum kein `problem`
    if (!kind && building.type === 'house') kind = houseLacks(info, building)[0] ?? null;
    if (kind) {
      signs.push({ kind, wish: false, event: entry.problem === 'event' || URGENT.includes(kind), building, count: 1 });
    } else if (building.type === 'house') {
      const { next, missing } = houseStatus(info, building);
      if (next === null || missing.length === 0 || missing.includes('residents')) continue;
      const key = [missing[0], Math.floor(building.x / WISH_BLOCK), Math.floor(building.y / WISH_BLOCK)].join();
      if (!wishes.has(key)) wishes.set(key, { kind: missing[0], wish: true, building, count: 1 });
    }
  }
  return [...wishes.values(), ...signs];
}

/**
 * position(sign) liefert [x, y] auf dem Bildschirm. Aus nahen Zeichen wird eines mit der
 * Anzahl; mixed: auch aus verschiedenen Ursachen, dann zählt die häufigste. Wünsche
 * weichen Mängeln in der Nähe. Ereignisse und Schäden stehen immer für sich und liegen
 * obenauf. Rückgabe: [{ ...sign, x, y }].
 */
export function bundle(signs, position, distance, mixed) {
  const groups = [];
  const events = [];
  for (const sign of [...signs].sort((a, b) => a.wish - b.wish)) {
    const [x, y] = position(sign);
    if (sign.event) {
      events.push({ x, y, signs: [sign] });
      continue;
    }
    const near = groups.find((g) => (sign.wish || mixed || g.signs[0].kind === sign.kind)
      && Math.hypot(g.x - x, g.y - y) < distance);
    if (near && sign.wish) continue;
    if (near) near.signs.push(sign);
    else groups.push({ x, y, signs: [sign] });
  }
  return [...groups, ...events].map(({ x, y, signs: list }) => {
    const votes = new Map();
    for (const { kind } of list) votes.set(kind, (votes.get(kind) ?? 0) + 1);
    const [kind] = [...votes].sort((a, b) => b[1] - a[1])[0];
    return { ...list.find((s) => s.kind === kind), count: list.length, x, y };
  });
}

const paths = new Map();
function glyph(c, kind, size, color, weight) {
  if (!paths.has(kind)) paths.set(kind, new Path2D(GLYPHS[kind] ?? GLYPHS.event));
  c.save();
  c.scale(size / 24, size / 24);
  c.translate(-12, -12);
  c.strokeStyle = color;
  c.lineWidth = weight;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke(paths.get(kind));
  c.restore();
}

export function drawSign(c, { kind, wish, count }) {
  c.save();
  if (wish) {
    c.fillStyle = 'rgba(255,248,228,.94)';
    c.strokeStyle = 'rgba(70,45,20,.55)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(0, -14, 10, 0.68 * Math.PI, 2.32 * Math.PI);
    c.lineTo(0, 0);
    c.closePath();
    c.fill();
    c.stroke();
    c.translate(0, -14);
    glyph(c, kind, 13.5, '#4a3018', 2.6);
    c.restore();
    return;
  }
  c.fillStyle = COLOR[kind] ?? '#a8301f';
  c.strokeStyle = '#fff';
  c.lineWidth = 2.2;
  c.lineJoin = 'round';
  c.beginPath();
  c.roundRect(-14, -34, 28, 28, 7);
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(-6, -6);
  c.lineTo(0, 1);
  c.lineTo(6, -6);
  c.fill();
  c.stroke();
  c.save();
  c.translate(0, -20);
  glyph(c, kind, 20, '#fff', 2.5);
  c.restore();
  if (count > 1) {
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(14, -33, 9, 0, TAU);
    c.fill();
    c.fillStyle = '#33240f';
    c.font = '700 12px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(count > 99 ? '99' : String(count), 14, -32.5);
  }
  c.restore();
}
