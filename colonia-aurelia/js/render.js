// Colonia Aurelia – isometrische Karte auf <canvas>. Kein Spielzustand wird
// verändert. Drei Ebenen übereinander: Ruhendes (Boden, Bäume, Gebäude) in <canvas>,
// Figuren und Belebtes, Zeichen und Markierungen. Je Bild wird nur die mittlere
// erneuert, und auch dort nur die Kästchen der Figuren. Ruhendes wird bei einem Umbau
// nur an den geänderten Feldern neu gemalt.
//
// Nutzung
//   const view = createRenderer(canvas)
//   view.resize()                     nach Größenänderung der Zeichenfläche
//   view.setCity(city)                beim Öffnen einer Mission: Kamera setzen
//   view.tick(dt)                     je Frame, dt in Spielsekunden (0 = Pause);
//                                     true = neu zeichnen. Auch bei Pause aufrufen: Nach
//                                     dem Zoomen wird das Bild so wieder scharf
//   view.draw(city, { info, selected, ghost, coverage })
//       info      analyze(city): Zeichen und Figuren. Nach jeder Änderung an der Stadt ein
//                 neues Objekt übergeben; am gleichen erkennt draw(), dass nichts neu ist
//       selected  Gebäude {type, x, y} mit Rahmen
//       ghost     {type, x, y, ok}: Vorschau beim Bauen (ok=false: rot)
//       coverage  coverageRect(...): eingefärbter Wirkungsbereich
//       layer     Kennung aus layers.js: Karte nach Gefahr, Schutz oder Dienst einfärben
//   view.cellAt(clientX, clientY)     Bodenfeld {x, y} oder null
//   view.pick(clientX, clientY)       wie cellAt, trifft aber auch Dächer und Wände
//   view.panBy(dx, dy)                Verschieben in CSS-Pixeln
//   view.zoomAt(factor, clientX, clientY)
//   view.centerOn(x, y)
//   view.cellSize                     Maß für die Tippgenauigkeit in CSS-Pixeln
//   paintIcon(canvas, type)           Gebäude, 'demolish' oder 'look' als Knopf-Bild
// Nach panBy/zoomAt/centerOn/resize selbst draw() aufrufen.

import { BUILDINGS, TERRAIN } from './config.js';
import { createIndex } from './engine.js';
import { isRoad } from './state.js';
import { createWalkers } from './walkers.js';
import { findSigns, bundle, drawSign } from './signs.js';
import { readLayer, TONES } from './layers.js';
import * as art from './sprites.js';

export const MIN_TILE = 30;          // Kachelbreite in CSS-Pixeln
export const MAX_TILE = 150;
export const START_TILE = 88;        // 88×44 px: sicheres Tippziel
const SIZE_PER_TILE = 0.5;           // cellSize = Kachelhöhe
const TOP = 100;                     // Platz über der Kachel (Einheiten)
const PAD = 14;
const FLOOR_TOP = 6;                 // Boden und Straßen ragen kaum nach oben
const MARGIN = 160;                  // Rand der ruhenden Ebene zum Verschieben, CSS-Pixel
const OVERSHOOT = 4;                 // so viele Felder über den Kartenrand, damit auch Ecken neben das Infofeld passen
const TAU = Math.PI * 2;
const LIVELY_TILE = 40;              // darunter kein Rauch, Feuer und Boot
const BUNDLE_TILE = 60;              // darunter auch verschiedene Zeichen zusammenfassen
const BUNDLE_DISTANCE = 46;          // CSS-Pixel
const MAX_PATCHES = 40;              // mehr geänderte Felder: Ebene ganz neu malen
const ZOOM_REST = 150;                // ms nach der letzten Zoombewegung, bis neu gemalt wird
const ZOOM_STRETCH = 1.3;             // so weit wird die Ebene beim Zoomen nur gedehnt
const FIGURE_BOX = [-17, -42, 17, 5];   // Platz einer Figur um ihre Füße

/** Höhe über dem Boden in Feldern, für pick(). */
const HEIGHT = {
  road: 0, house: [0.4, 0.55, 0.75, 1.1, 0.85, 1.1, 1.4, 1.4, 1.5, 1.4], well: 0.8, farm: 0.4, granary: 1.2,
  market: 0.45, temple: 1.4, claypit: 0.1, pottery: 0.6, forum: 0.7, garden: 0.2,
  baths: 1.1, theatre: 0.9, harbour: 0.9, firehouse: 0.9, ruin: 0.2, rubble: 0.2,
  prefecture: 1.1, engineer: 0.7, doctor: 0.8, hospital: 1.1, olivegrove: 0.5, oilpress: 0.7, vineyard: 0.4, winery: 0.8,
  school: 0.8, library: 1.4, reservoir: 0.9, fountain: 1, barracks: 0.8, senate: 1.7, monument: [0.1, 0.3, 1, 2.7, 3.2],
  aqueduct: 0.7, wall: 0.5, crossing: 0.7, gate: 1, wallduct: 0.7,
};
function heightOf(b) {
  const height = HEIGHT[b.type] ?? 0.8;
  return Array.isArray(height) ? height[b.level] ?? height.at(-1) : height;
}

// --- Knopf-Bilder ------------------------------------------------------------

export function paintIcon(canvas, type, size = 40) {
  const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * ratio);
  canvas.style.width = canvas.style.height = `${size}px`;
  const c = canvas.getContext('2d');
  if (type === 'demolish' || type === 'look') {
    c.scale(canvas.width / 100, canvas.width / 100);
    c.lineCap = 'round';
    if (type === 'demolish') {
      c.strokeStyle = '#a8713f';
      c.lineWidth = 12;
      c.beginPath(); c.moveTo(22, 82); c.lineTo(60, 40); c.stroke();
      c.fillStyle = '#c9c3b6';
      c.beginPath();
      for (const [x, y] of [[44, 20], [66, 10], [92, 36], [82, 56], [68, 42], [62, 46]]) c.lineTo(x, y);
      c.fill();
    } else {
      c.strokeStyle = '#f2e6cc';
      c.lineWidth = 9;
      c.beginPath(); c.arc(42, 42, 27, 0, TAU); c.stroke();
      c.lineWidth = 13;
      c.beginPath(); c.moveTo(63, 63); c.lineTo(86, 86); c.stroke();
    }
    return;
  }
  const span = BUILDINGS[type]?.size ?? 1;
  const height = span * 50 + (span > 2 ? 90 : span > 1 ? 55 : 35);
  const k = canvas.width / Math.max(span * 100, height);
  c.scale(k, k);
  c.translate(canvas.width / k / 2, (canvas.height / k - height) / 2 + (height - span * 50));
  art.building(c, type, type === 'house' ? { level: 2 } : {});
}

// --- Karte -------------------------------------------------------------------

export function createRenderer(canvas) {
  const base = canvas.getContext('2d');
  // Zwei durchsichtige Ebenen über der Karte: Bewegtes und Zeichen/Markierungen.
  const layer = () => {
    const el = document.createElement('canvas');
    el.className = 'map-layer';
    el.setAttribute('aria-hidden', 'true');
    return el;
  };
  const moving = layer();
  const marks = layer();
  canvas.after(moving, marks);
  const m = moving.getContext('2d');
  const top = marks.getContext('2d');

  const crowd = createWalkers();
  const cam = { x: 0, y: 0, tile: START_TILE };   // x,y: Kartenpunkt in der Bildmitte
  const cache = new Map();
  let cacheScale = 0;
  let mapSize = 1;
  let width = 1;
  let height = 1;
  let ratio = 1;
  let shown = null;                                // zuletzt gezeichnete Stadt
  let clock = 0;
  let time = 0;                                   // läuft mit den Figuren: Rauch, Feuer, Fahnen

  // Alles Ruhende (Boden, Straßen, Bäume, Gebäude) liegt fertig in einer Ebene mit Rand.
  const scene = document.createElement('canvas');
  const sceneContext = scene.getContext('2d');
  let sceneKey = '';                               // Größe von Bild und Karte
  let sceneOrigin = [0, 0];                        // Kartenecke beim Zeichnen der Ebene
  let sceneTile = START_TILE;                      // Kachelbreite beim Zeichnen der Ebene
  let zoomedAt = -Infinity;
  let stretched = false;                           // Ebene liegt gerade nur gedehnt auf der Karte
  let cells = [];                                  // je Feld ein Text: was dort zu sehen ist
  let things = [];                                 // alles mit Höhe, nach Tiefe sortiert
  let thingAt = [];                                // Feld -> Eintrag in things
  let effects = [];                                // Belebtes: { type, x, y, depth, seed }
  let signs = [];
  let known = null;                                // Auswertung, zu der cells/things gehören
  let baseKey = '';
  let marksKey = '';
  let infoCount = 0;
  let drawn = [];                                  // Kästchen, die m gerade bedeckt

  function clampCamera() {
    cam.tile = Math.min(MAX_TILE, Math.max(MIN_TILE, cam.tile));
    cam.x = Math.min(mapSize + OVERSHOOT, Math.max(-OVERSHOOT, cam.x));
    cam.y = Math.min(mapSize + OVERSHOOT, Math.max(-OVERSHOOT, cam.y));
  }

  function resize() {
    ratio = Math.min(3, globalThis.devicePixelRatio || 1);
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    for (const el of [canvas, moving, marks]) {
      el.width = Math.round(width * ratio);
      el.height = Math.round(height * ratio);
    }
    baseKey = '';
    marksKey = '';
    drawn = [];
  }

  /** Bildschirmpunkt (CSS-Pixel) der Kartenecke 0,0. */
  const originX = () => width / 2 - (cam.x - cam.y) * cam.tile / 2;
  const originY = () => height / 2 - (cam.x + cam.y) * cam.tile / 4;
  const screen = (x, y) => [originX() + (x - y) * cam.tile / 2, originY() + (x + y) * cam.tile / 4];

  function toMap(px, py) {
    const a = (px - originX()) / (cam.tile / 2);
    const b = (py - originY()) / (cam.tile / 4);
    return [(a + b) / 2, (b - a) / 2];
  }
  function local(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < mapSize && y < mapSize;

  function setCity(city) {
    mapSize = city.map.size;
    cam.tile = START_TILE;
    const list = city.buildings;
    const mean = (key) => (list.length ? list.reduce((s, b) => s + b[key] + 0.5, 0) / list.length : mapSize / 2);
    cam.x = mean('x');
    cam.y = mean('y');
    crowd.clear();
    shown = null;
    known = null;
    sceneKey = '';
    resize();
    clampCamera();
  }

  /** Bild einer Grafik in der aktuellen Zoomstufe, aus dem Zwischenspeicher. */
  function sprite(key, span, paint, soft = false, headroom = TOP) {
    let image = cache.get(key);
    if (!image) {
      const w = span * 100 + PAD * 2;
      const h = span * 50 + headroom + PAD;
      const blank = () => {
        const el = document.createElement('canvas');
        el.width = Math.ceil(w * cacheScale);
        el.height = Math.ceil(h * cacheScale);
        return el;
      };
      image = blank();
      const g = image.getContext('2d');
      g.scale(image.width / w, image.height / h);
      g.translate(w / 2, headroom);
      paint(g);
      if (soft) {
        // Weicher Schlagschatten nach rechts unten; wird nur einmal berechnet.
        const flat = image;
        image = blank();
        const s = image.getContext('2d');
        s.shadowColor = 'rgba(35,22,8,.45)';
        s.shadowBlur = 7 * cacheScale;
        s.shadowOffsetX = 6 * cacheScale;
        s.shadowOffsetY = 3 * cacheScale;
        s.drawImage(flat, 0, 0);
      }
      image.top = headroom;
      cache.set(key, image);
    }
    return image;
  }

  /** Kopiert eine Grafik so, dass ihre Ecke u=0,v=0 auf dem Gerätepixel px,py liegt. */
  function stamp(to, image, px, py, span, grow = 0) {
    const k = cam.tile / 100 * ratio;
    const w = (span * 100 + PAD * 2) * k;
    const h = (span * 50 + image.top + PAD) * k;
    to.drawImage(image, px - w / 2 - grow, py - image.top * k - grow / 2, w + grow * 2, h + grow);
  }

  /** Zeichenkoordinaten in Feldeinheiten ab Feld x,y. */
  function place(c, x, y) {
    const k = cam.tile / 100 * ratio;
    const [px, py] = screen(x, y);
    c.setTransform(k, 0, 0, k, px * ratio, py * ratio);
  }

  function diamond(c, w, h, fill, stroke, lineWidth = 3) {
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(art.sx(w, 0), art.sy(w, 0));
    c.lineTo(art.sx(w, h), art.sy(w, h));
    c.lineTo(art.sx(0, h), art.sy(0, h));
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lineWidth; c.stroke(); }
  }

  // --- Ruhendes -----------------------------------------------------------------

  const variantAt = (x, y) => Math.floor(art.noise(x, y) * 4);

  /** near(kind): Bitmaske der Nachbarn, an die Straße, Leitung ('water') oder Mauer anschließt. */
  const buildingLook = (b, near) => {
    if (b.type === 'aqueduct') return { key: `aq${near('water')}`, opts: { links: near('water') } };
    if (b.type === 'wall') return { key: `wall${near('wall')}`, opts: { links: near('wall') } };
    if (b.type === 'wallduct') {
      return { key: `wd${near('wall')}.${near('water')}`, opts: { links: near('wall'), across: near('water') || 5 } };
    }
    if (b.type === 'gate' || b.type === 'crossing') {
      // Quer zur Straße; an Kreuzungen entscheidet, woher Mauer oder Leitung kommt.
      const other = near(b.type === 'gate' ? 'wall' : 'water');
      const roads = near('road');
      const [along, back] = [roads & 10, roads & 5];
      const across = along && !back ? 'u' : back && !along ? 'v' : (other & 10) && !(other & 5) ? 'v' : 'u';
      return { key: `${b.type}${across}`, opts: { across } };
    }
    if (b.type === 'monument') return { key: `monument${b.level}`, opts: { level: b.level } };
    if (b.type === 'house') {
      const empty = b.level === 0 && b.residents <= 0;
      const seed = b.id % 2;
      return { key: `h${b.level}${empty ? 'e' : ''}${seed}`, opts: { level: b.level, empty, seed } };
    }
    if (b.type === 'farm') {
      const stage = Math.min(2, Math.floor((b.progress || 0) * 3));
      return { key: `farm${stage}`, opts: { stage } };
    }
    if (b.type === 'ruin' || b.type === 'rubble') {
      const seed = Math.floor(art.noise(b.x, b.y, 3) * 4);
      return { key: `${b.type}${seed}`, opts: { seed } };
    }
    return { key: b.type, opts: {} };
  };

  function paintNature(g, kind, variant) {
    if (kind === 'rock') {
      art.rock(g, variant + 2);
      return;
    }
    art.tree(g, 0.3, 0.3, variant % 3, 1);
    art.tree(g, 0.72, 0.4, (variant + 1) % 3, 0.9);
    art.tree(g, 0.45, 0.76, variant % 2 ? 0 : 2, 1.05);
  }

  /**
   * Liest die Stadt neu ein. Rückgabe: Felder, deren Bild sich geändert hat, als
   * [{ x, y, span }]; null, wenn alles neu ist.
   */
  function survey(city, info) {
    const { size, terrain } = city.map;
    const index = createIndex(city);
    const id = (x, y) => (inside(x, y) ? TERRAIN[terrain[y * size + x]].id : null);
    const roadAt = (x, y) => inside(x, y) && isRoad(index[y * size + x]?.type);
    const joins = {
      road: ({ type }) => isRoad(type),
      wall: ({ type }) => BUILDINGS[type].blocks,
      water: ({ type }) => BUILDINGS[type].carries?.includes('water') || type === 'reservoir' || type === 'fountain',
    };
    const near = (x, y, kind) => [[0, -1], [1, 0], [0, 1], [-1, 0]].reduce((mask, [dx, dy], i) => {
      const other = inside(x + dx, y + dy) ? index[(y + dy) * size + x + dx] : null;
      return other && BUILDINGS[other.type] && joins[kind](other) ? mask | (1 << i) : mask;
    }, 0);
    const before = cells;
    const beforeThings = thingAt;
    cells = new Array(size * size);
    things = [];
    thingAt = new Array(size * size).fill(null);
    const add = (thing, span) => {
      things.push(thing);
      for (let y = thing.y; y < Math.min(size, thing.y + span); y++) {
        for (let x = thing.x; x < Math.min(size, thing.x + span); x++) thingAt[y * size + x] = thing;
      }
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const cell = y * size + x;
        const kind = id(x, y);
        const variant = variantAt(x, y);
        let shore = 0;
        if (kind === 'water') {
          [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) => {
            const other = id(x + dx, y + dy);
            if (other !== null && other !== 'water') shore |= 1 << i;
          });
        }
        const links = roadAt(x, y) ? near(x, y, 'road') : null;
        const nature = (kind === 'trees' || kind === 'rock') && !index[cell];
        if (nature) {
          add({ x, y, span: 1, depth: x + y + 1, key: `${kind}${variant}`, paint: (g) => paintNature(g, kind, variant) }, 1);
        }
        cells[cell] = { kind, variant, shore, links, look: `${kind}${links ?? ''}${nature}` };
      }
    }
    for (const b of city.buildings) {
      if (b.type === 'road' || !BUILDINGS[b.type]) continue;
      const span = BUILDINGS[b.type].size;
      const look = buildingLook(b, (kind) => near(b.x, b.y, kind));
      const { burning = 0, cracked = 0 } = info?.buildings.get(b.id) ?? {};
      const key = burning > 0 ? `${look.key}*` : cracked > 0 ? `${look.key}!` : look.key;
      const paint = (g) => {
        art.building(g, b.type, burning > 0 && b.type !== 'house' ? { ...look.opts, empty: true } : look.opts);
        if (burning > 0) art.soot(g, span);
        else if (cracked > 0) art.cracks(g, span, heightOf(b));
      };
      // Unter Bogen und Tor geht man hindurch: Beide verdecken, wer auf ihrem Feld steht.
      const depth = b.x + b.y + span + (b.type === 'gate' || b.type === 'crossing' ? 0.45 : 0);
      add({ x: b.x, y: b.y, span, depth, key, paint }, span);
      if (inside(b.x, b.y)) cells[b.y * size + b.x].look += `|${key}`;
    }
    things.sort((a, b) => a.depth - b.depth);

    // Belebtes: nur an Gebäuden, die arbeiten, dazu Brände und ein Boot am Hafen.
    effects = [];
    const burning = new Set((info?.events ?? []).filter((e) => e.type === 'fire').map((e) => e.target));
    for (const b of city.buildings) {
      const span = BUILDINGS[b.type]?.size;
      const months = info?.buildings.get(b.id)?.burning ?? 0;
      if (months > 0) {
        const high = heightOf(b);
        effects.push({
          type: 'blaze', x: b.x, y: b.y, depth: b.x + b.y + span + 0.01, seed: b.id,
          box: art.blazeBox(span, high), paint: (g, t) => art.blaze(g, span, high, Math.min(3, Math.ceil(months)), t),
        });
        continue;
      }
      if (info?.buildings.get(b.id)?.sick > 0) {
        effects.push({ type: 'sick', x: b.x, y: b.y, depth: b.x + b.y + span + 0.01, seed: b.id });
      }
      if (burning.has(b.id)) {
        effects.push({ type: 'fire', x: b.x + span / 2 - 0.5, y: b.y + span / 2 - 0.5, depth: b.x + b.y + span + 0.01, seed: b.id });
      }
      if (!Object.hasOwn(art.LIVELY, b.type) || !info?.buildings.get(b.id)?.active) continue;
      effects.push({ type: b.type, x: b.x, y: b.y, depth: b.x + b.y + span + 0.01, seed: b.id });
      if (b.type !== 'harbour') continue;
      const berth = [[2, 1], [1, 2], [2, 0], [0, 2], [-1, 1], [1, -1], [-1, 0], [0, -1]]
        .find(([dx, dy]) => id(b.x + dx, b.y + dy) === 'water');
      if (berth) {
        const [x, y] = [b.x + berth[0], b.y + berth[1]];
        effects.push({ type: 'ship', x, y, depth: x + y + 1, seed: b.id });
      }
    }
    signs = info ? findSigns(city, info) : [];

    if (before.length !== cells.length) return null;
    const changed = [];
    cells.forEach((cell, i) => {
      if (cell.look === before[i].look) return;
      const spans = [beforeThings[i]?.span ?? 1, thingAt[i]?.span ?? 1];
      changed.push({ x: i % size, y: Math.floor(i / size), span: Math.max(...spans) });
    });
    return changed;
  }

  /** Malt Boden und Gebäude in die Ebene, ganz oder nur in einem Kästchen [x0, y0, x1, y1]. */
  function paintScene(region = null) {
    const g = sceneContext;
    const edge = Math.round(MARGIN * ratio);
    const k = cam.tile / 100 * ratio;
    const [ox, oy] = sceneOrigin;
    const at = (x, y) => [(ox + (x - y) * cam.tile / 2) * ratio + edge, (oy + (x + y) * cam.tile / 4) * ratio + edge];
    const [x0, y0, x1, y1] = region ?? [0, 0, scene.width, scene.height];
    const touches = (px, py, span, headroom) => px + (span * 50 + PAD) * k > x0 - 2 && px - (span * 50 + PAD) * k < x1 + 2
      && py + (span * 50 + PAD) * k > y0 - 2 && py - headroom * k < y1 + 2;
    g.save();
    g.beginPath();
    g.rect(x0, y0, x1 - x0, y1 - y0);
    g.clip();
    g.fillStyle = '#33402a';
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    cells.forEach(({ kind, variant, shore, links }, i) => {
      const [px, py] = at(i % mapSize, Math.floor(i / mapSize));
      if (!touches(px, py, 1, FLOOR_TOP)) return;
      stamp(g, sprite(`g${kind}${variant}.${shore}`, 1, (s) => art.ground(s, kind, variant, shore), false, FLOOR_TOP), px, py, 1, 0.7);
      if (links !== null) stamp(g, sprite(`road${links}`, 1, (s) => art.road(s, links), false, FLOOR_TOP), px, py, 1);
    });
    for (const t of things) {
      const [px, py] = at(t.x, t.y);
      if (touches(px, py, t.span, TOP)) stamp(g, sprite(t.key, t.span, t.paint, true), px, py, t.span);
    }
    g.restore();
  }

  /** Kästchen, das jede Grafik auf diesem Feld bedecken kann. */
  function regionOf({ x, y, span }) {
    const edge = Math.round(MARGIN * ratio);
    const k = cam.tile / 100 * ratio;
    const px = (sceneOrigin[0] + (x - y) * cam.tile / 2) * ratio + edge;
    const py = (sceneOrigin[1] + (x + y) * cam.tile / 4) * ratio + edge;
    return [
      Math.max(0, Math.floor(px - (span * 50 + PAD) * k) - 2), Math.max(0, Math.floor(py - TOP * k) - 2),
      Math.min(scene.width, Math.ceil(px + (span * 50 + PAD) * k) + 2),
      Math.min(scene.height, Math.ceil(py + (span * 50 + PAD) * k) + 2),
    ];
  }

  /** Beim Zoomen: die fertige Ebene nur dehnen. false, wenn sie dafür nicht reicht. */
  function stretchScene() {
    const f = cam.tile / sceneTile;
    if (performance.now() - zoomedAt >= ZOOM_REST || f > ZOOM_STRETCH || f < 1 / ZOOM_STRETCH) return false;
    const edge = Math.round(MARGIN * ratio);
    const x = originX() * ratio - f * (edge + sceneOrigin[0] * ratio);
    const y = originY() * ratio - f * (edge + sceneOrigin[1] * ratio);
    const [w, h] = [scene.width * f, scene.height * f];
    if (x > 0 || y > 0 || x + w < canvas.width || y + h < canvas.height) return false;
    base.drawImage(scene, x, y, w, h);
    baseKey = '';
    stretched = true;
    return true;
  }

  /** Bringt die Ebene auf den Stand der Stadt und legt sie auf die Karte. */
  function drawScene(changed) {
    const size = [canvas.width, canvas.height, ratio, mapSize].join();
    if (changed?.length === 0 && sceneKey === size && cam.tile !== sceneTile && stretchScene()) return;
    stretched = false;
    // Immer die nächstgrößere Stufe: verkleinern bleibt scharf, vergrößern nicht.
    const wanted = Math.min(4, 2 ** (Math.ceil(Math.log2(cam.tile * ratio / 100) * 2) / 2));
    if (wanted !== cacheScale) {
      cacheScale = wanted;
      cache.clear();
    }
    const edge = Math.round(MARGIN * ratio);
    let shiftX = Math.round((originX() - sceneOrigin[0]) * ratio);
    let shiftY = Math.round((originY() - sceneOrigin[1]) * ratio);
    let repainted = true;
    if (changed === null || size !== sceneKey || cam.tile !== sceneTile || changed.length > MAX_PATCHES
      || Math.abs(shiftX) > edge || Math.abs(shiftY) > edge) {
      sceneKey = size;
      sceneTile = cam.tile;
      sceneOrigin = [originX(), originY()];
      shiftX = 0;
      shiftY = 0;
      const w = canvas.width + edge * 2;
      const h = canvas.height + edge * 2;
      if (scene.width !== w || scene.height !== h) {
        scene.width = w;
        scene.height = h;
      }
      paintScene();
    } else {
      const regions = changed.map(regionOf).filter(([x0, y0, x1, y1]) => x1 > x0 && y1 > y0);
      for (const region of regions) paintScene(region);
      repainted = regions.length > 0;
    }
    const next = `${shiftX},${shiftY}`;
    if (!repainted && next === baseKey) return;
    baseKey = next;
    base.drawImage(scene, shiftX - edge, shiftY - edge);
  }

  // --- Bewegtes -------------------------------------------------------------------

  /**
   * Zeichnet etwas Bewegtes und schneidet aus, was davor steht. box in Einheiten um den
   * Bezugspunkt px,py (Gerätepixel); x,y: Feld, um das herum Davorstehendes gesucht wird.
   */
  function drawMover({ px, py, scale, box, x, y, depth, paint }) {
    const x0 = Math.floor(px + box[0] * scale) - 1;
    const y0 = Math.floor(py + box[1] * scale) - 1;
    const x1 = Math.ceil(px + box[2] * scale) + 1;
    const y1 = Math.ceil(py + box[3] * scale) + 1;
    if (x1 <= 0 || y1 <= 0 || x0 >= moving.width || y0 >= moving.height) return;
    drawn.push([x0, y0, x1 - x0, y1 - y0]);

    const k = cam.tile / 100 * ratio;
    const front = new Set();
    for (let cy = y - 1; cy <= y + 4; cy++) {
      for (let cx = x - 1; cx <= x + 4; cx++) {
        const t = inside(cx, cy) ? thingAt[cy * mapSize + cx] : null;
        if (t && t.depth > depth) front.add(t);
      }
    }
    const covers = [];
    for (const t of front) {
      const [tx, ty] = screen(t.x, t.y).map((v) => v * ratio);
      const reach = (t.span * 50 + PAD) * k;
      if (tx + reach > x0 && tx - reach < x1 && ty + reach > y0 && ty - TOP * k < y1) covers.push([t, tx, ty]);
    }
    if (covers.length) {
      m.save();
      m.beginPath();
      m.rect(x0, y0, x1 - x0, y1 - y0);
      m.clip();
    }
    m.setTransform(scale, 0, 0, scale, px, py);
    paint(m);
    m.setTransform(1, 0, 0, 1, 0, 0);
    if (covers.length) {
      // Ausstanzen statt darüberzeichnen: Die Karte darunter bleibt unberührt. Was schon
      // im Kästchen steht, liegt noch weiter hinten und ist ebenso verdeckt.
      m.globalCompositeOperation = 'destination-out';
      for (const [t, tx, ty] of covers) stamp(m, sprite(t.key, t.span, t.paint, true), tx, ty, t.span);
      m.restore();
    }
  }

  function drawMoving() {
    for (const [x, y, w, h] of drawn) m.clearRect(x, y, w, h);
    drawn = [];
    const k = cam.tile / 100 * ratio;
    const movers = [];
    for (const { type, x, y, depth, seed, box = art.LIVELY[type], paint = (g, t) => art.lively(g, type, t) } of effects) {
      if (type !== 'blaze' && type !== 'sick' && cam.tile < LIVELY_TILE) continue;     // Schäden sieht man immer
      const [px, py] = screen(x, y);
      movers.push({
        px: px * ratio, py: py * ratio, scale: k, box, x: Math.floor(x), y: Math.floor(y), depth,
        paint: (g) => paint(g, time + seed),
      });
    }
    for (const w of crowd.list) {
      // Auf der Straße rechts gehen, damit Gegenverkehr aneinander vorbeikommt.
      const onField = w.kind === 'farmer' || w.free;
      const lane = w.still ? 0 : 0.17;
      const wet = w.still && w.kind === 'fireman';
      const x = w.x + (onField ? 0 : 0.5 - w.dy * lane);
      const y = w.y + (onField ? 0 : 0.5 + w.dx * lane);
      const [px, py] = screen(x, y);
      movers.push({
        px: px * ratio, py: py * ratio, scale: k * 1.15, box: wet ? art.SPLASH_BOX : FIGURE_BOX, x: Math.floor(x), y: Math.floor(y),
        // Auf einem Feld eines großen Gebäudes (Acker) vor diesem zeichnen.
        depth: onField && !w.raider ? Math.floor(w.x) + Math.floor(w.y) + 2.5 : x + y,
        paint: (g) => art.figure(g, w, w.dx - w.dy >= 0 ? 1 : -1),
      });
    }
    movers.sort((a, b) => a.depth - b.depth);
    for (const mover of movers) drawMover(mover);
  }

  // --- Zeichen und Markierungen -------------------------------------------------------

  /** Dunkelt die Karte ab und färbt Reichweite und Gebäude; jede Farbe hat auch eine eigene Form. */
  function drawLayer({ cells: covered, marks: list, sources }) {
    top.fillStyle = 'rgba(24,16,10,.42)';
    top.fillRect(0, 0, marks.width, marks.height);
    for (const cell of covered) {
      place(top, cell % mapSize, Math.floor(cell / mapSize));
      diamond(top, 1.01, 1.01, 'rgba(120,205,225,.3)');
    }
    for (const { building: b, tone } of list) {
      const { size } = BUILDINGS[b.type];
      const { color, glyph } = TONES[tone];
      place(top, b.x + 0.05, b.y + 0.05);
      diamond(top, size - 0.1, size - 0.1, `${color}b8`, color, 3);
      if (cam.tile < 44) continue;
      const [x, y] = [art.sx(size / 2, size / 2), art.sy(size / 2, size / 2)];
      top.lineCap = 'round';
      top.lineJoin = 'round';
      for (const [style, w] of [['#1d120a', 11], ['#fff', 5]]) {
        top.strokeStyle = style;
        top.lineWidth = w;
        top.beginPath();
        for (const stroke of glyph) stroke.forEach(([a, c], i) => top[i ? 'lineTo' : 'moveTo'](x + a, y + c));
        top.stroke();
      }
    }
    for (const b of sources) {
      const { size } = BUILDINGS[b.type];
      place(top, b.x, b.y);
      diamond(top, size, size, null, '#ffffff', 5);
    }
  }

  function drawMarks({ selected, ghost, coverage, layer }) {
    const key = [infoCount, layer, cam.x, cam.y, cam.tile, selected && [selected.id, selected.x, selected.y],
      ghost && Object.values(ghost), coverage && Object.values(coverage)].join('|');
    if (key === marksKey) return;
    marksKey = key;
    top.setTransform(1, 0, 0, 1, 0, 0);
    top.clearRect(0, 0, marks.width, marks.height);

    if (layer && known) drawLayer(readLayer(shown, known, layer));
    if (coverage) {
      const x0 = Math.max(0, coverage.x0);
      const y0 = Math.max(0, coverage.y0);
      place(top, x0, y0);
      diamond(top, Math.min(mapSize - 1, coverage.x1) + 1 - x0, Math.min(mapSize - 1, coverage.y1) + 1 - y0,
        'rgba(255,236,150,.2)', '#ffe896', 4);
    }
    if (selected && BUILDINGS[selected.type]) {
      const span = BUILDINGS[selected.type].size;
      place(top, selected.x, selected.y);
      diamond(top, span, span, null, '#fff3b0', 5);
    }
    if (ghost && BUILDINGS[ghost.type]) {
      const span = BUILDINGS[ghost.type].size;
      place(top, ghost.x, ghost.y);
      diamond(top, span, span, ghost.ok ? 'rgba(130,235,115,.45)' : 'rgba(235,60,40,.55)');
      top.setTransform(1, 0, 0, 1, 0, 0);
      const opts = ghost.type === 'house' ? { empty: true } : ghost.type === 'road' ? { links: 0 } : {};
      top.globalAlpha = 0.7;
      const [px, py] = screen(ghost.x, ghost.y);
      stamp(top, sprite(`ghost${ghost.type}`, span, (g) => art.building(g, ghost.type, opts)), px * ratio, py * ratio, span);
      top.globalAlpha = 1;
      place(top, ghost.x, ghost.y);
      diamond(top, span, span, null, ghost.ok ? '#d6ffc4' : '#ff9a80', 4);
    }

    const position = ({ building: b }) => {
      const span = BUILDINGS[b.type].size;
      const [px, py] = screen(b.x + span / 2, b.y + span / 2);
      return [px, py - heightOf(b) * cam.tile / 2 - 4];
    };
    const far = cam.tile < BUNDLE_TILE;
    const list = bundle(signs.filter((s) => (layer ? s.kind === 'fire' || s.kind === 'sick' : !(far && s.wish))), position, far ? BUNDLE_DISTANCE : cam.tile * 0.8, far);
    const scale = Math.max(0.8, Math.min(1.1, cam.tile / 88)) * ratio;
    for (const sign of list) {
      if (sign.x < -30 || sign.x > width + 30 || sign.y < -10 || sign.y > height + 50) continue;
      top.setTransform(scale, 0, 0, scale, sign.x * ratio, sign.y * ratio);
      drawSign(top, sign);
    }
    top.setTransform(1, 0, 0, 1, 0, 0);
  }

  function draw(city, { info = null, selected = null, ghost = null, coverage = null, layer = null } = {}) {
    let changed = [];
    if (city !== shown || info === null || info !== known) {
      mapSize = city.map.size;
      changed = survey(city, info);
      if (city !== shown) changed = null;
      shown = city;
      known = info;
      infoCount += 1;
    }
    crowd.sync(city, info);
    drawScene(changed);
    drawMoving();
    drawMarks({ selected, ghost, coverage, layer });
  }

  function cellAt(clientX, clientY) {
    const [x, y] = toMap(...local(clientX, clientY)).map(Math.floor);
    return inside(x, y) ? { x, y } : null;
  }

  return {
    resize() { resize(); clampCamera(); },
    setCity,
    draw,
    tick(dt) {
      if (!shown) return false;
      // Nach dem Zoomen einmal scharf neu malen, auch bei Pause.
      const sharpen = stretched && performance.now() - zoomedAt >= ZOOM_REST;
      if (!(dt > 0)) return sharpen;
      crowd.step(dt);
      time += Math.min(dt, 0.25);
      // Ohne Figuren gelegentlich neu zeichnen (Felder wachsen), sonst ruhen.
      clock += dt;
      if (crowd.list.length + effects.length === 0 && clock < 0.5) return sharpen;
      clock = 0;
      return true;
    },
    get cellSize() { return cam.tile * SIZE_PER_TILE; },
    cellAt,
    pick(clientX, clientY) {
      if (!shown) return null;
      const [px, py] = local(clientX, clientY);
      // Vorderstes Gebäude, dessen Körper den Punkt enthält.
      let best = null;
      for (const b of shown.buildings) {
        const def = BUILDINGS[b.type];
        if (!def || b.type === 'road') continue;
        const h = heightOf(b);
        const depth = b.x + b.y + def.size;
        if (best && depth <= best.depth) continue;
        for (let lift = 0; lift <= h + 0.001; lift += 0.1) {
          const [x, y] = toMap(px, py + lift * cam.tile / 2);
          if (x >= b.x && y >= b.y && x < b.x + def.size && y < b.y + def.size) {
            best = { depth, x: Math.floor(x), y: Math.floor(y) };
            break;
          }
        }
      }
      return best ? { x: best.x, y: best.y } : cellAt(clientX, clientY);
    },
    panBy(dx, dy) {
      const a = dx / (cam.tile / 2);
      const b = dy / (cam.tile / 4);
      cam.x -= (a + b) / 2;
      cam.y -= (b - a) / 2;
      clampCamera();
    },
    zoomAt(factor, clientX, clientY) {
      zoomedAt = performance.now();
      const [px, py] = local(clientX, clientY);
      const before = toMap(px, py);
      cam.tile = Math.min(MAX_TILE, Math.max(MIN_TILE, cam.tile * factor));
      const after = toMap(px, py);
      cam.x += before[0] - after[0];
      cam.y += before[1] - after[1];
      clampCamera();
    },
    centerOn(x, y) {
      cam.x = x + 0.5;
      cam.y = y + 0.5;
      clampCamera();
    },
  };
}
