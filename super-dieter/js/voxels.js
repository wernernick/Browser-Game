// Super Dieter – aus Pixelbildern werden Körper: Netze für render3d.js. Rechnet nur, zeichnet nichts.
// Einheit ist ein Bildpunkt des Spiels; x nach rechts, y nach unten, z zum Betrachter.
//
//   new Mesh()               quad(ecken, normale, farbe, tex), box(…), finish() → { data, count }
//   gridOf(rows, colors)     Bild aus sprites.js → Raster aus [r, g, b] oder null
//   stack(unten, oben, lift) zwei Raster übereinander, das obere steht lift Zeilen höher
//   relief(mesh, grid, { x, y, z, thick, round, glow })   Raster als Körper, jedes Pixel ein Klötzchen;
//                            x Mitte, y Unterkante, z Mitte. thick: halbe Dicke am Rand, round: so viel
//                            wächst sie nach innen
//   buildChunk(world, tileAt, height, from)   { solid, water }: Netze von CHUNK Spalten ab Spalte from
//   tileMesh(world, char)    eine einzelne Kachel, linke obere Ecke bei 0: für alles, was sich im Spiel oft ändert
//   tileLayers()             Bilder der Kacheln für uploadTiles: [{ grid, key }], layerOf(key) → Nummer
//
// Eckpunkt: Ort 3 × float, Normale 4 × int8, Farbe 4 × uint8 (a: Leuchten), Textur 4 × uint8
// (u, v in Bildpunkten, Schicht, NONE = ohne Bild; Lauf der Zeilen 1 bis 5: 0 keiner, 1 nach links, 2 nach rechts),
// zusammen STRIDE Bytes.

import { VIEW } from './config.js';
import { ART, INK, LOOKS, TILE_ART } from './sprites.js';
import { isDeep, BESIDE } from './scene.js';

const T = VIEW.tile;
export const STRIDE = 24;
export const NONE = 255;
export const CHUNK = 16;
export const DEEP = 16;            // so tief reichen Blöcke nach hinten
const FLOOR = new Set(['#', 'S']);
const WIDTH = 14;                  // Zahlen je Punkt, bevor finish() sie packt

const cache = new Map();
export const rgb = (hex) => {
  if (!cache.has(hex)) cache.set(hex, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return cache.get(hex);
};

export class Mesh {
  constructor() {
    this.points = [];
  }

  /** Fertige Punkte eines anderen Netzes, verschoben. */
  add(mesh, x, y) {
    const { points } = mesh;
    for (let i = 0; i < points.length; i++) {
      const k = i % WIDTH;
      this.points.push(k === 0 ? points[i] + x : k === 1 ? points[i] + y : points[i]);
    }
  }

  /** Viereck; normale: eine für alle oder vier; shade: Helligkeit je Ecke. */
  quad(corners, normal, color, { uv = null, layer = NONE, glow = 0, shade = null, move = 0 } = {}) {
    const many = Array.isArray(normal[0]);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const n = many ? normal[i] : normal;
      const k = shade ? shade[i] : 1;
      this.points.push(...corners[i], n[0], n[1], n[2], color[0] * k, color[1] * k, color[2] * k, glow, uv ? uv[i][0] : 0, uv ? uv[i][1] : 0, layer, move);
    }
  }

  /** Quader mit sichtbaren Seiten; ohne Rückseite und Unterseite, die sieht man nie. */
  box(x0, y0, z0, x1, y1, z1, color, glow = 0) {
    const o = { glow };
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], color, o);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], color, o);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], color, o);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], color, o);
  }

  finish() {
    const { points } = this;
    const count = points.length / WIDTH;
    const data = new ArrayBuffer(count * STRIDE);
    const [floats, signed, bytes] = [new Float32Array(data), new Int8Array(data), new Uint8Array(data)];
    for (let i = 0; i < count; i++) {
      const at = i * WIDTH;
      const to = i * STRIDE;
      for (let k = 0; k < 3; k++) {
        floats[to / 4 + k] = points[at + k];
        signed[to + 12 + k] = Math.round(points[at + 3 + k] * 127);
        bytes[to + 16 + k] = Math.min(255, points[at + 6 + k]);
        bytes[to + 20 + k] = points[at + 10 + k];
      }
      bytes[to + 19] = points[at + 9];
      bytes[to + 23] = points[at + 13];
    }
    return { data, count };
  }
}

export const gridOf = (rows, colors) => rows.map((row) => [...row].map((c) => (c === '.' ? null : rgb(c === 'k' ? INK : colors[c]))));

export function stack(low, high, lift) {
  const out = Array.from({ length: Math.max(low.length + lift, high.length) }, () => new Array(low[0].length).fill(null));
  low.forEach((row, y) => row.forEach((c, x) => { if (c) out[y + lift][x] = c; }));
  high.forEach((row, y) => row.forEach((c, x) => { if (c && x < out[y].length) out[y][x] = c; }));
  return out;
}

const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((k) => k / l);
};
/** Felder rundum, die nächsten zuerst. */
const NEAR = [];
for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i || j) NEAR.push([i, j]);
NEAR.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
/** Umrissfarbe? */
export const isInk = (c) => c[0] + c[1] + c[2] < 140;

export function relief(mesh, grid, { x: cx = 0, y: bottom = 0, z: cz = 0, thick = 2, round = 2.6, reach = 3, glow = 0, back = true } = {}) {
  const [h, w] = [grid.length, grid[0].length];
  const at = (x, y) => grid[y]?.[x] ?? null;
  // Abstand zum Rand, in Ringen
  const far = grid.map((row) => row.map((c) => (c ? 99 : 0)));
  for (let ring = 1; ring < reach + 1; ring++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (far[y][x] === 99 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => (far[y + j]?.[x + i] ?? 0) === ring - 1)) far[y][x] = ring;
    }
  }
  const depth = (x, y) => {
    if (!at(x, y)) return 0;
    const k = Math.min(reach, far[y][x]) / reach;
    return thick + round * Math.sqrt(1 - (1 - k) ** 2);
  };
  const px = (x) => cx + x - w / 2;
  const py = (y) => bottom + y - h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y);
    if (!c) continue;
    const d = depth(x, y);
    const slope = (i, j) => (depth(x + i, y + j) || thick * 0.4);
    const n = unit([(slope(-1, 0) - slope(1, 0)) * 0.5, (slope(0, -1) - slope(0, 1)) * 0.5, 1.5]);
    const [x0, x1, y0, y1] = [px(x), px(x + 1), py(y), py(y + 1)];
    const o = { glow: isInk(c) ? 0 : glow };
    mesh.quad([[x0, y0, cz + d], [x1, y0, cz + d], [x1, y1, cz + d], [x0, y1, cz + d]], n, c, o);
    if (back) mesh.quad([[x1, y0, cz - d], [x0, y0, cz - d], [x0, y1, cz - d], [x1, y1, cz - d]], [n[0], n[1], -n[2]], c, o);
    // Seitenflächen, wo der Nachbar flacher ist. Der Umriss gehört nur aufs Vorderbild: Seitlich
    // nimmt er die nächste Farbe an, sonst wären alle Körper von der Seite schwarz.
    let side = c;
    if (isInk(c)) {
      const inner = NEAR.map(([i, j]) => at(x + i, y + j)).find((v) => v && !isInk(v));
      if (inner) side = c.map((v, k) => v * 0.18 + inner[k] * 0.78);
    }
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const e = depth(x + i, y + j);
      if (e >= d - 0.05) continue;
      const line = i !== 0 ? (z) => [[i < 0 ? x0 : x1, y0, z], [i < 0 ? x0 : x1, y1, z]] : (z) => [[x0, j < 0 ? y0 : y1, z], [x1, j < 0 ? y0 : y1, z]];
      for (const [za, zb] of e > 0 ? (back ? [[e, d], [-d, -e]] : [[e, d]]) : [[-d, d]]) {
        const [[a, b], [p, q]] = [line(cz + za), line(cz + zb)];
        mesh.quad([a, b, q, p], [i, j, 0], side, o);
      }
    }
  }
}

// --- Kacheln -----------------------------------------------------------------------------------

/** So wird eine Kachel zum Körper: block (Quader mit Bild) oder dick wie angegeben. */
const SHAPES = {
  stone: 'block', crate: 'block', beam: 'block', ice: 'block', belt: 'block', beltLeft: 'block', slab: 'block', slabWall: 'block', tankFull: 'block',
  tankEmpty: { thick: 0.8, round: 0.4, rows: [-1.2] }, rotten: { thick: 6, round: 0 }, cactus: { thick: 1.6, round: 1.8, rows: [-4, -11.5] },
  chest: { thick: 5, round: 1 }, plank: { thick: 6, round: 0 }, grate: { thick: 6, round: 0 },
  thorns: { thick: 0.8, round: 1.4, rows: [-3.5, -8, -12.5] }, blades: { thick: 0.7, round: 0.8, rows: [-3.5, -8, -12.5] },
};

// Dornen im Garten: rötliche Spitzen statt dunkler, damit sie sich vom Gras abheben
const THORN_TIP = '#e0506a';

const layers = [];
const numbers = new Map();
/** Schicht für ein Kachelbild; Farben gehören dazu. */
function layerOf(name, colors) {
  const key = name + Object.values(colors).join();
  if (!numbers.has(key)) {
    numbers.set(key, layers.length);
    layers.push(gridOf(TILE_ART[name], colors));
  }
  return numbers.get(key);
}
/** Alle Bilder aller Welten; einmal vor dem ersten Hochladen. */
export function tileLayers() {
  for (const { tiles } of Object.values(LOOKS)) {
    for (const [top, colors, below] of Object.values(tiles)) {
      layerOf(top, colors);
      if (below) layerOf(below, colors);
    }
  }
  return layers;
}

/** Immer dieselbe Zufallszahl für dasselbe Feld. */
export function chance(x, y, k = 0) {
  const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

// Kleine Dinge hinter der Spielebene: { rows, colors, every, glow? }. Eigene Bilder, niedrig und
// blass, damit sie niemand für ein Hindernis hält.
const DECOR = {
  garden: [
    { every: 5, rows: ['.www.', 'wwyww', '.www.', '..g..', '.gg..', '..gg.', '..g..'], colors: { w: '#ffd0e4', y: '#ffd23f', g: '#3f9e4a' } },
    { every: 7, rows: ['.y.y.', 'yyyyy', '.yoy.', '..g..', '.gg..', '..g..'], colors: { y: '#ffe27a', o: '#e8943a', g: '#3f9e4a' } },
    { every: 3, rows: ['g...g..', 'g.g.g.g', '.gg.gg.', '.ggggg.'], colors: { g: '#4fb857' } },
  ],
  woods: [
    { every: 6, glow: 90, rows: ['.mmmm.', 'mwmmwm', 'mmmmmm', '..ss..', '..ss..'], colors: { m: '#7fd8d0', w: '#eafff6', s: '#c9d9c0' } },
    { every: 4, rows: ['f...f...f', '.f..f..f.', '.ff.f.ff.', '..fffff..', '...fff...'], colors: { f: '#2f9a78' } },
  ],
  roofs: [
    { every: 11, glow: 200, light: [255, 190, 110], rows: ['..d..', '.ddd.', '.dyd.', '.yyy.', '.yyy.', '.dyd.', '..d..', '..d..', '..d..', '..d..', '..d..', '.ddd.'], colors: { d: '#5a4a72', y: '#ffd58a' } },
    { every: 9, rows: ['ddddd', '.rrr.', '.rrr.', '.rrr.', '.rrr.', '.rrr.'], colors: { d: '#8a5a78', r: '#b8748a' } },
  ],
  glass: [
    { every: 5, rows: ['l..l..l', '.l.l.l.', '..lll..', '.lllll.', '..l.l..', '.ppppp.', '.pppp..', '..ppp..'], colors: { l: '#58c08a', p: '#d98a62' } },
    { every: 6, rows: ['..w..', '.wyw.', 'g.w..', '.ggg.', '..g..', '.ppp.', '.ppp.'], colors: { w: '#ff9ac4', y: '#fff3a0', g: '#3f9e6a', p: '#e0a070' } },
  ],
  frost: [
    { every: 9, glow: 220, light: [150, 215, 255], rows: ['.ddd.', 'dcccd', 'dcccd', 'dcccd', '.ddd.', '..d..', '..d..', '..d..', '..d..', '.ddd.'], colors: { d: '#3f5f94', c: '#bdeaff' } },
    { every: 5, rows: ['..w...', '.www..', '.wwww.', 'wwwwww'], colors: { w: '#dff2ff' } },
    { every: 6, rows: ['bbbbbb', 'bwwwwb', 'bwbbwb', 'bwwwwb', 'bbbbbb'], colors: { b: '#7f9fc8', w: '#a9c6e4' } },
  ],
  factory: [
    { every: 8, glow: 230, light: [255, 150, 70], rows: ['.ddd.', 'dyyyd', 'dyyyd', 'dyyyd', '.ddd.', '..d..', '..d..', '..d..', '..d..', '..d..', '.ddd.', 'ddddd'], colors: { d: '#3a4274', y: '#ffb45e' } },
    { every: 6, rows: ['.p...p.', '.ppppp.', '...p...', '..ppp..', '..ppp..'], colors: { p: '#5a68ac' } },
  ],
};

/**
 * Netz für CHUNK Spalten. tileAt(x, y) wie im Spiel; unter der Karte geht der Boden weiter.
 * lights: feste Lampen { x, y, z, color }.
 */
export function buildChunk(world, tileAt, height, from) {
  const { tiles } = LOOKS[world];
  const solid = new Mesh();
  const water = new Mesh();
  const lights = [];
  const blocky = Boolean(tiles.S[2]);          // Steine sind hier Teil des Bodens
  const cell = (x, y) => (y < height ? tileAt(x, y) : FLOOR.has(tileAt(x, height - 1)) ? tileAt(x, height - 1) : '.');
  const isBlock = (c) => c === '#' || SHAPES[tiles[c]?.[0]] === 'block' || (blocky && c === 'S');
  const uvs = [[0, 0], [T, 0], [T, T], [0, T]];
  for (let x = from; x < from + CHUNK; x++) {
    let under = 0;                 // wie viele feste Felder schon darüber liegen: nach unten dunkler
    for (let y = 0; y < height + 9; y++) {
      const char = cell(x, y);
      const look = tiles[char];
      const [x0, y0, x1, y1] = [x * T, y * T, (x + 1) * T, (y + 1) * T];
      if (char === '.' || !look) { under = 0; continue; }
      const [art, colors, below] = look;
      const above = cell(x, y - 1);
      if (char === '~') {
        let top = y;
        while (cell(x, top - 1) === '~' && top > 0) top--;
        const line = top * T + 3;
        const face = Math.max(y0, line);
        const depthOf = (py) => Math.min(255, py - line);
        // uv: Tiefe unter der Oberfläche; Schicht 0 vorn, 1 oben
        water.quad([[x0, face, 0], [x1, face, 0], [x1, y1, 0], [x0, y1, 0]], [0, 0, 1], rgb(colors.b), { uv: [face, face, y1, y1].map((v) => [depthOf(v), 0]), layer: 0 });
        if (y === top) water.quad([[x0, line, -DEEP], [x1, line, -DEEP], [x1, line, 0], [x0, line, 0]], [0, -1, 0], rgb(colors.b), { layer: 1 });
        under = 2;
        // Rückwand des Beckens
        solid.quad([[x0, y0 + 3, -DEEP], [x1, y0 + 3, -DEEP], [x1, y1, -DEEP], [x0, y1, -DEEP]], [0, 0, 1], rgb(colors.b).map((v) => v * 0.45));
        continue;
      }
      if (isBlock(char)) {
        const deep = isDeep(tiles, char, above, y);
        const layer = layerOf(deep ? below : art, colors);
        const [dark, darker] = [under, under + 1].map((n) => 1 - 0.09 * Math.min(4, n) * (below ? 1 : 0));
        const white = [255, 255, 255];
        const move = art === 'belt' ? 2 : art === 'beltLeft' ? 1 : 0;
        solid.quad([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], [0, 0, 1], white, { uv: uvs, layer, shade: [dark, dark, darker, darker], move });
        const main = above === '~' ? rgb(colors.b).map((v) => v * 0.6) : rgb(colors.a);
        const earth = rgb(below ? colors.b : colors.a);
        if (move) beltTop(solid, x0, y0, layer, move);
        else if (!isBlock(above)) paveTop(solid, x, y, main, above === '~' ? '' : art);
        const wall = (px, n) => solid.quad(n < 0 ? [[px, y0, -DEEP], [px, y0, 0], [px, y1, 0], [px, y1, -DEEP]] : [[px, y0, 0], [px, y0, -DEEP], [px, y1, -DEEP], [px, y1, 0]],
          [n, 0, 0], earth, { shade: [dark, dark, darker, darker].map((v) => v * 0.9) });
        if (!isBlock(cell(x - 1, y))) wall(x0, -1);
        if (!isBlock(cell(x + 1, y))) wall(x1, 1);
        // Umriss an offenen Seiten wie im klassischen Bild
        if (below) for (const [side, px] of [[-1, x0], [1, x1 - 1]]) {
          if (!BESIDE.has(cell(x + side, y))) solid.quad([[px, y0, 0.05], [px + 1, y0, 0.05], [px + 1, y1, 0.05], [px, y1, 0.05]], [0, 0, 1], rgb(INK));
        }
        if (!isBlock(cell(x, y + 1))) solid.quad([[x0, y1, 0], [x1, y1, 0], [x1, y1, -DEEP], [x0, y1, -DEEP]], [0, 1, 0], earth, { shade: [0.6, 0.6, 0.5, 0.5] });
        if (below && above === '.' && y < height) plant(solid, lights, world, cell, x, y);
        under = below ? under + 1 : 0;
        continue;
      }
      under = 0;
      solid.add(looseTile(art, art === 'thorns' && world === 'garden' ? { ...colors, r: THORN_TIP } : colors), x0, y0);
    }
  }
  return { solid: solid.finish(), water: water.finish(), lights };
}

/** Oben auf dem Förderband laufen dieselben Pfeile wie vorn, in die Tiefe gezogen. */
function beltTop(mesh, x0, y0, layer, move) {
  mesh.quad([[x0, y0, -DEEP], [x0 + T, y0, -DEEP], [x0 + T, y0, 0], [x0, y0, 0]], [0, -1, 0], [255, 255, 255], { uv: [[0, 1], [T, 1], [T, 6], [0, 6]], layer, move });
}

export function tileMesh(world, char) {
  const [art, colors] = LOOKS[world].tiles[char];
  if (SHAPES[art] !== 'block') return looseTile(art, colors);
  const mesh = new Mesh();
  const layer = layerOf(art, colors);
  mesh.quad([[0, 0, 0], [T, 0, 0], [T, T, 0], [0, T, 0]], [0, 0, 1], [255, 255, 255], { uv: [[0, 0], [T, 0], [T, T], [0, T]], layer });
  const side = rgb(colors.b);
  mesh.quad([[0, 0, -DEEP], [T, 0, -DEEP], [T, 0, 0], [0, 0, 0]], [0, -1, 0], rgb(colors.a));
  mesh.quad([[0, 0, -DEEP], [0, 0, 0], [0, T, 0], [0, T, -DEEP]], [-1, 0, 0], side);
  mesh.quad([[T, 0, 0], [T, 0, -DEEP], [T, T, -DEEP], [T, T, 0]], [1, 0, 0], side);
  mesh.quad([[0, T, 0], [T, T, 0], [T, T, -DEEP], [0, T, -DEEP]], [0, 1, 0], side, { shade: [0.6, 0.6, 0.5, 0.5] });
  return mesh;
}

const loose = new Map();
/** Bretter, Truhen, Dornen: Körper einer Kachel, linke obere Ecke bei 0. */
function looseTile(art, colors) {
  const key = art + Object.values(colors).join();
  if (!loose.has(key)) {
    const mesh = new Mesh();
    const shape = SHAPES[art] ?? { thick: 5, round: 1 };
    const rows = colors.r ? TILE_ART[art].map((row, y) => (y < 8 ? row.replace(/k/g, 'r') : row)) : TILE_ART[art];
    for (const z of shape.rows ?? [-DEEP / 2]) relief(mesh, gridOf(rows, colors), { ...shape, x: T / 2, y: rows.length, z, back: false });
    loose.set(key, mesh);
  }
  return loose.get(key);
}

/** Oberseite eines Blocks als Pixelfläche, 8 × 4 Felder in leicht wechselnden Tönen, beim Gras mit Halmen. */
function paveTop(mesh, x, y, color, art) {
  const grass = art === 'grassTop';
  const [nx, nz] = grass ? [8, 4] : art === 'roofTop' ? [2, 4] : [4, 2];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const [x0, x1] = [x * T + (i * T) / nx, x * T + ((i + 1) * T) / nx];
    const [z0, z1] = [-DEEP + (j * DEEP) / nz, -DEEP + ((j + 1) * DEEP) / nz];
    const k = (grass ? 0.86 + 0.2 * chance(x * 8 + i, j, y) : (i + j) % 2 ? 1 : 0.92) * (0.8 + 0.2 * ((j + 1) / nz));
    mesh.quad([[x0, y * T, z0], [x1, y * T, z0], [x1, y * T, z1], [x0, y * T, z1]], [0, -1, 0], color.map((v) => v * k));
  }
  if (!grass) return;
  for (let i = 0; i < 7; i++) {
    const [gx, gz] = [x * T + chance(x, y, i) * 15, -1.5 - chance(x, y, i + 9) * 13];
    const high = 1 + Math.floor(chance(x, y, i + 20) * 3);
    mesh.box(gx, y * T - high, gz - 1, gx + 1, y * T, gz, color.map((v) => v * (0.8 + 0.35 * chance(x, i, y))));
  }
}

function plant(mesh, lights, world, cell, x, y) {
  // Nur wo rundum Platz ist, nie neben Dornen, Wasser oder Kisten
  for (let i = -1; i <= 1; i++) if (!FLOOR.has(cell(x + i, y)) || cell(x + i, y - 1) !== '.' || cell(x + i, y - 2) !== '.') return;
  const kind = DECOR[world].find(({ every }, i) => Math.floor(chance(x, y, 31 + i) * every) === 0);
  if (!kind) return;
  if (kind.light && lights.some((l) => Math.abs(l.x - x * T) < 7 * T)) return;
  const at = { x: x * T + 8, y: y * T, z: -12 };
  relief(mesh, gridOf(kind.rows, kind.colors), { ...at, thick: 0.8, round: 1, glow: kind.glow ? 1 : 0 });
  if (kind.light) lights.push({ x: at.x, y: at.y - kind.rows.length + 3, z: at.z + 6, color: kind.light });
}

/** Prüfzahl aller Felder eines Abschnitts: Ändert sie sich (Kiste zerbrochen), ist das Netz neu zu bauen. */
export function signature(tileAt, height, from) {
  let sum = 0;
  for (let x = from - 1; x <= from + CHUNK; x++) for (let y = 0; y < height; y++) sum = (sum * 31 + tileAt(x, y).charCodeAt(0)) | 0;
  return sum;
}

/** Raster eines Bilds aus ART. */
export const artGrid = (name, frame = 0) => gridOf(ART[name].frames[frame] ?? ART[name].frames[0], ART[name].colors);
