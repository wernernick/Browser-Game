// Super Dieter – moderne Darstellung: dieselben Pixelbilder als Körper im Raum, WebGL 2.
// Gleiche Aufrufe und gleicher Ausschnitt wie render.js; liest das Spiel nur.
//
//   const view = createRenderer3d(canvas)   null, wenn es kein WebGL 2 gibt: dann render.js nehmen.
//                                           Die Leinwand darf noch keinen anderen Kontext haben.
//   view.resize, enter, handle, draw, drawTitle, size, camera     wie in render.js
//   view.pace(sekunden)                     je Bild die echte Zeit seit dem letzten: regelt die Stufe.
//                                           Nicht nach Pausen und nicht beim Laden aufrufen
//   view.setLevel(0 bis 4 | 'auto')         Stufe von Hand, für Tests; 4 ist die schönste
//   view.level, view.stats                  Stufe; Dreiecke und Aufrufe des letzten Bilds
//
// Raum: 1 Einheit = 1 Bildpunkt des Spiels, z = 0 ist die Spielebene. Dort liegen die Vorderseiten
// aller Blöcke, genau auf dem Raster; Blöcke reichen DEEP nach hinten, Figuren stehen dazwischen.

import { VIEW, ENEMIES, MOVES } from './config.js';
import { ART, HAT_ART, HAT_LIFT, LOOKS, POSE, BOSS_POSE, BOOT, bootsOn } from './sprites.js';
import {
  fitView, createCamera, createEffects, heroPose, enemyFrame, rushColor, blackout, tileOf, BOSSES,
} from './scene.js';
import { sceneryOf, paintLayer, placeLayer, LAYER_HEIGHT } from './backdrop.js';
import { glyph } from './font.js';
import { Mesh, STRIDE, CHUNK, DEEP, rgb, gridOf, artGrid, stack, relief, buildChunk, tileMesh, tileLayers, signature, chance, isInk } from './voxels.js';
import * as shaders from './shaders.js';

const T = VIEW.tile;
const EYE = 176;                 // Abstand des Betrachters: kleiner heißt mehr Tiefe
const HORIZON = 0.28;            // Fluchtpunkt, Anteil der Bildhöhe
const STAND = -7.5;               // hier stehen Figuren und Dinge
const LOOK = 0.3;                // so weit drehen sich Figuren im Stehen zum Betrachter
const TURN = 20;                 // Drehung beim Umkehren, Bogenmaß je Sekunde
const MAX_DOTS = 900;
const LAMPS = shaders.LAMPS;

/** share: Anteil der vollen Auflösung; shade: Größe der Schattenkarte; rich: Halme, Unschärfe, viele Teilchen */
const LEVELS = [
  { share: 0.4, shade: 0, mirror: false, rich: false },
  { share: 0.5, shade: 512, mirror: false, rich: false },
  { share: 0.62, shade: 1024, mirror: false, rich: true },
  { share: 0.8, shade: 1024, mirror: true, rich: true },
  { share: 1, shade: 2048, mirror: true, rich: true },
];
const FIRST_LEVEL = 3;
const CALM = [8, 20, 60, 180];   // ruhige Sekunden vor der nächsten Stufe, je nachdem wie oft sie schon zu viel war

/**
 * Licht je Welt. sun: Richtung zur Sonne; light, sky, ground: ihre Farbe, Licht von oben und unten.
 * halo: Schein um Lampen, vor hellem Himmel schwächer; tint: Farbe der Halme ganz vorn, null: keine.
 * Von vorn ergibt alles zusammen etwa 1, dann sehen die Farben aus wie im klassischen Bild.
 */
const LIGHTS = {
  garden: {
    sun: [-0.42, -0.72, 0.55], light: [0.95, 0.86, 0.66], sky: [0.62, 0.68, 0.76], ground: [0.38, 0.38, 0.36], fog: [0.62, 0.87, 0.95, 0.16],
    spot: [0.2, 0.06, 6, 0.42], glow: [1, 0.93, 0.68], gleam: [0.79, 0.95, 1, 0], haze: [0.79, 0.95, 1, 0.35], soft: [1.4, 1.2, 0.5], tint: [0.1, 0.32, 0.16],
  },
  woods: {
    sun: [-0.34, -0.8, 0.5], light: [0.72, 0.8, 0.58], sky: [0.68, 0.8, 0.76], ground: [0.42, 0.5, 0.52], fog: [0.72, 0.92, 0.84, 0.42],
    spot: [0.7, 0.14, 3.2, 0.45], glow: [0.95, 1, 0.75], gleam: [0.65, 0.94, 0.78, 0], haze: [0.87, 0.97, 0.88, 0.75], soft: [1.8, 1.5, 0.9], tint: [0.04, 0.22, 0.2],
  },
  roofs: {
    sun: [-0.66, -0.52, 0.54], light: [1.0, 0.7, 0.5], sky: [0.64, 0.6, 0.78], ground: [0.42, 0.36, 0.5], fog: [0.94, 0.74, 0.84, 0.22],
    spot: [0.24, 0.52, 3.4, 0.55], glow: [1, 0.72, 0.42], gleam: [0.79, 0.95, 1, 0], haze: [1, 0.8, 0.74, 0.4], soft: [1.4, 1.2, 0.5], tint: null, halo: 0.22,
  },
  factory: {
    sun: [-0.3, -0.72, 0.62], light: [0.62, 0.6, 0.72], sky: [0.56, 0.58, 0.8], ground: [0.52, 0.42, 0.5], fog: [0.3, 0.3, 0.58, 0.3],
    spot: [0.5, 1.02, 3, 0.4], glow: [1, 0.5, 0.25], gleam: [0.88, 1, 0.54, 0.22], haze: [0.62, 0.36, 0.5, 0.45], soft: [1.4, 1.2, 0.5], tint: null, halo: 0.5,
  },
  glass: {
    sun: [-0.3, -0.78, 0.55], light: [0.86, 0.86, 0.68], sky: [0.7, 0.78, 0.76], ground: [0.42, 0.46, 0.44], fog: [0.78, 0.96, 0.9, 0.3],
    spot: [0.3, 0.04, 5, 0.4], glow: [1, 0.98, 0.8], gleam: [0.77, 1, 0.94, 0], haze: [0.86, 0.98, 0.94, 0.5], soft: [1.4, 1.2, 0.6], tint: [0.04, 0.28, 0.2],
  },
  frost: {
    sun: [-0.36, -0.74, 0.57], light: [0.74, 0.76, 0.78], sky: [0.7, 0.76, 0.84], ground: [0.4, 0.46, 0.6], fog: [0.42, 0.62, 0.84, 0.3],
    spot: [0.5, 1.05, 3, 0.35], glow: [0.75, 0.92, 1], gleam: [0.85, 0.96, 1, 0.08], haze: [0.5, 0.7, 0.88, 0.45], soft: [1.4, 1.2, 0.5], tint: null, halo: 0.4,
  },
};

/** So dick werden die Pixelbilder: halbe Dicke am Rand und wie viel sie zur Mitte zunimmt. */
const BODY = {
  hero: [1.6, 2.4], mower: [3.2, 1.6], snail: [1.6, 3], wasp: [1, 2.4], mole: [1.6, 3], mound: [3.2, 2.4], blower: [3.4, 2], boss: [5.5, 2.5, 4],
  radish: [0.8, 2.6], gnome: [1.4, 2.8], barrel: [2.2, 2.8, 5], duck: [1.4, 2], spring: [5, 0.6], gate: [1.5, 0.8], lock: [1.6, 1], lift: [7, 0],
  drop: [0.8, 1], clod: [1.4, 1.4], can: [1.4, 1.4], coffee: [1.6, 1.4], umbrella: [2, 5, 4], heart: [1, 1.8], star: [0.8, 1.2],
  hopper: [1.8, 3], drone: [1.4, 2.6], hedger: [2.6, 2], plough: [6, 2.5, 4], snow: [1.4, 1.6], pumpkin: [1.4, 3.6, 4], hatch: [6, 0], arrow: [1.2, 1],
  valve: [1.6, 1.4], rush: [1.4, 2.6], boots: [1.6, 1.2], magnet: [1.4, 1],
};

const SWITCHING = new Set(['-', 'A', 'B', 'a', 'b']);
const NO_FLASH = [0, 0, 0, 0];     // Farbe und Stärke, mit der ein Körper aufleuchtet
const HIT = [1, 1, 1, 0.85];
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const unit = (v) => v.map((n) => n / Math.hypot(...v));
const hexRgb = (hex) => rgb(hex).map((n) => n / 255);

/** Buchstaben als Klötze mit dunklem Rand dahinter; Mitte bei 0, ein Punkt der Schrift ist 1 groß. */
function letterMesh(text, color, shade) {
  const mesh = new Mesh();
  const glyphs = [...text].map(glyph);
  const width = glyphs.reduce((sum, rows) => sum + rows[0].length + 1, -1);
  let x = -width / 2;
  const [front, side, ink] = [color, shade, '#1d2b3a'].map(rgb);
  for (const rows of glyphs) {
    rows.slice(2, 9).forEach((row, y) => [...row].forEach((c, i) => {
      if (c !== '#') return;
      const [a, b] = [x + i, y - 7];
      mesh.box(a - 0.4, b - 0.4, -2.2, a + 1.4, b + 1.6, -1.2, ink);
      mesh.box(a, b, -1.2, a + 1, b + 1, 0, side);
      mesh.quad([[a - 0.01, b - 0.01, 0.01], [a + 1.01, b - 0.01, 0.01], [a + 1.01, b + 1.01, 0.01], [a - 0.01, b + 1.01, 0.01]], [0, 0, 1], front);
      const open = rows[y + 3]?.[i] !== '#' || y === 6;
      if (open) mesh.quad([[a, b + 0.75, 0.03], [a + 1, b + 0.75, 0.03], [a + 1, b + 1, 0.03], [a, b + 1, 0.03]], [0, 0, 1], side);
    }));
    x += rows[0].length + 1;
  }
  return mesh;
}

export function createRenderer3d(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const cam = createCamera();
  const fx = createEffects();
  const size = { width: 1, height: 1, scale: 1, dots: 1, ratio: 1 };
  const pacing = { level: FIRST_LEVEL, fixed: false, times: [], sum: 0, wait: 1.5, tried: null, failed: LEVELS.map(() => 0), slow: 0, calm: 0, locked: false };
  const stats = { triangles: 0, calls: 0 };
  let res = null;                  // alles, was auf der Grafikkarte liegt; null, solange der Kontext fehlt
  let time = 0;
  let walked = 0;
  let squash = 0;                  // Dieter federt nach der Landung kurz
  let angles = new WeakMap();      // Drehung je Figur
  let frameDt = 0;

  // --- Grafikkarte ----------------------------------------------------------------------------

  function program({ vertex, fragment }) {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader: ${gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('')}${gl.getProgramInfoLog(p)}`);
    }
    const at = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(p, i);
      at[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return { p, at };
  }

  function upload({ data, count }) {
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [[3, gl.FLOAT, false, 0], [3, gl.BYTE, true, 12], [4, gl.UNSIGNED_BYTE, true, 16], [4, gl.UNSIGNED_BYTE, false, 20]].forEach(([n, type, norm, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, type, norm, STRIDE, offset);
    });
    gl.bindVertexArray(null);
    return { vao, buffer, count };
  }
  function drop(mesh) {
    gl.deleteVertexArray(mesh.vao);
    gl.deleteBuffer(mesh.buffer);
  }

  function imageTexture(source, wrap) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  /** Alpha 0 heißt hier: Umriss. Der Shader setzt daneben Kanten. */
  function tileTexture() {
    const images = tileLayers();
    const data = new Uint8Array(images.length * T * T * 4);
    images.forEach((grid, i) => {
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const c = grid[y]?.[x] ?? rgb('#1d2b3a');
        data.set([...c, isInk(c) ? 0 : 255], ((i * T + y) * T + x) * 4);
      }
    });
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, T, T, images.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
  }

  function build() {
    const dotBuffer = gl.createBuffer();
    const dotArray = gl.createVertexArray();
    const DOT = 24;
    gl.bindVertexArray(dotArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_DOTS * 6 * DOT, gl.DYNAMIC_DRAW);
    [[3, gl.FLOAT, false, 0], [2, gl.FLOAT, false, 12], [4, gl.UNSIGNED_BYTE, true, 20]].forEach(([n, type, norm, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, type, norm, DOT, offset);
    });
    gl.bindVertexArray(null);
    res = {
      solid: program(shaders.solid), shadow: program(shaders.shadow), water: program(shaders.water), sky: program(shaders.sky),
      layer: program(shaders.layer), dots: program(shaders.dots), blades: program(shaders.blades),
      tiles: tileTexture(), dotBuffer, dotArray, empty: gl.createVertexArray(),
      figures: new Map(), chunks: new Map(), images: new Map(), shade: null, mirror: null,
    };
  }

  /** Schattenkarte in der Größe der Stufe; 0: keine. */
  function shadeMap(wide) {
    if ((res.shade?.wide ?? -1) === wide) return res.shade;
    if (res.shade) {
      gl.deleteTexture(res.shade.tex);
      gl.deleteFramebuffer(res.shade.frame);
    }
    const [w, h] = wide ? [wide, wide / 2] : [1, 1];
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    res.shade = { wide, w, h, tex, frame };
    return res.shade;
  }

  /** Kopie des Bilds für Spiegelungen im Wasser. */
  function copyScreen() {
    const [w, h] = [canvas.width, canvas.height];
    if (!res.mirror || res.mirror.w !== w || res.mirror.h !== h) {
      if (res.mirror) gl.deleteTexture(res.mirror.tex);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, gl.UNSIGNED_BYTE, null);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
      res.mirror = { w, h, tex };
    }
    gl.bindTexture(gl.TEXTURE_2D, res.mirror.tex);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    return res.mirror.tex;
  }

  // --- Körper ------------------------------------------------------------------------------------

  function figure(key, make) {
    if (!res.figures.has(key)) res.figures.set(key, upload(make().finish()));
    return res.figures.get(key);
  }
  function solidOf(name, grid) {
    const [thick, round, reach = 3] = BODY[name] ?? [2, 2];
    const mesh = new Mesh();
    relief(mesh, grid, { thick, round, reach });
    return mesh;
  }
  const thing = (name, frame = 0) => figure(`${name}/${frame}`, () => solidOf(name, artGrid(name, frame)));
  const heroBody = (pose, hat, boots = false) => figure(`hero/${pose}/${hat}/${boots}`, () => {
    const { colors, frames } = HAT_ART[hat] ?? HAT_ART.bobble;
    const rows = ART.hero.frames[POSE[pose]];
    return solidOf('hero', stack(gridOf(boots ? bootsOn(rows) : rows, { ...ART.hero.colors, r: BOOT }), gridOf(frames[0], colors), HAT_LIFT));
  });
  const heightOf = (name) => ART[name].frames[0].length;
  const widthOf = (name) => ART[name].frames[0][0].length;

  // Alles Feste eines Bilds sammelt sich hier: Es wird zweimal gezeichnet, für Schatten und Bild.
  let queue = [];
  const put = (mesh, x, y, z = STAND, { turn = 0, scale = 1, wide = 1, tall = 1, flash = NO_FLASH, cast = true } = {}) => {
    queue.push({ mesh, x, y, z, cos: Math.cos(turn), sin: Math.sin(turn), scale, wide, tall, flash, cast });
  };

  /** Dreht eine Figur weich in ihre Richtung, immer mit dem Gesicht zum Betrachter hin. */
  function facing(body, left, look = LOOK) {
    const goal = left ? look - Math.PI : -look;
    const now = angles.get(body) ?? goal;
    const next = calm?.matches ? goal : now + clamp(goal - now, -TURN * frameDt, TURN * frameDt);
    angles.set(body, next);
    return next;
  }

  // --- Kleinteile ----------------------------------------------------------------------------------

  const dotData = new ArrayBuffer(MAX_DOTS * 6 * 24);
  const [dotFloats, dotBytes] = [new Float32Array(dotData), new Uint8Array(dotData)];
  let dotCount = 0;
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  /** Viereck um (x, y), halbe Maße w und h. add: leuchtet; hard: scharfes Klötzchen; color 0 bis 1. */
  function dot(x, y, z, w, h, color, alpha = 1, { add = false, hard = false, flat = false } = {}) {
    if (dotCount >= MAX_DOTS) return;
    let at = dotCount++ * 6 * 24;
    for (const [i, j] of CORNERS) {
      const f = at / 4;
      dotFloats[f] = x + i * w;
      dotFloats[f + 1] = flat ? y : y + j * h;
      dotFloats[f + 2] = flat ? z + j * h : z;
      dotFloats[f + 3] = hard ? 9 : i;
      dotFloats[f + 4] = hard ? 9 : j;
      for (let k = 0; k < 3; k++) dotBytes[at + 20 + k] = clamp(color[k] * alpha * 255, 0, 255);
      dotBytes[at + 23] = add ? 0 : clamp(alpha * 255, 0, 255);
      at += 24;
    }
  }
  /** Klötzchen mit heller Oberseite. */
  function cube(x, y, z, edge, color, alpha = 1) {
    const h = edge / 2;
    const o = { hard: true };
    dot(x, y, z, h, h, color, alpha, o);
    dot(x, y - h - edge * 0.12, z, h, edge * 0.12, color.map((c) => c * 0.7 + 0.3), alpha, o);
    dot(x + h - edge * 0.1, y + edge * 0.1, z + 0.1, edge * 0.1, h * 0.8, color.map((c) => c * 0.72), alpha, o);
  }

  // --- Stufen ----------------------------------------------------------------------------------------

  function setCanvas() {
    const share = LEVELS[pacing.level].share;
    size.dots = clamp(Math.round(size.scale * share), Math.min(2, size.scale), size.scale);
    const [w, h] = [size.width * size.dots, size.height * size.dots];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    canvas.style.imageRendering = size.scale % size.dots ? 'auto' : '';
  }
  function useLevel(level) {
    pacing.level = level;
    Object.assign(pacing, { wait: 0.6, times: [], sum: 0, slow: 0, calm: 0 });
    setCanvas();
  }
  function setLevel(level) {
    pacing.fixed = level !== 'auto';
    pacing.locked = false;
    pacing.tried = null;
    useLevel(pacing.fixed ? clamp(Math.round(level), 0, LEVELS.length - 1) : FIRST_LEVEL);
  }

  /** Senkt die Stufe, wenn mehrere Sekunden lang viele Bilder zu spät kommen, hebt sie nach ruhiger Zeit. */
  function pace(dt) {
    if (pacing.fixed || pacing.locked || !(dt > 0) || dt > 0.5) return;
    if (pacing.wait > 0) { pacing.wait -= dt; return; }
    pacing.times.push(dt);
    pacing.sum += dt;
    if (pacing.sum < 1) return;
    const { times } = pacing;
    const middle = [...times].sort((a, b) => a - b)[times.length >> 1];
    const late = times.filter((t) => t > 1 / 56).length / times.length;
    const rate = times.length / pacing.sum;
    pacing.times = [];
    pacing.sum = 0;
    if (rate < 52) {
      pacing.calm = 0;
      pacing.slow = late > 0.1 ? pacing.slow + 1 : 0;
      if (pacing.slow < 2) return;
      pacing.tried ??= { level: pacing.level, middle };
      if (pacing.level > 0) {
        pacing.failed[pacing.level] += 1;
        useLevel(pacing.level - 1);
      } else if (pacing.tried.level > 0 && middle > pacing.tried.middle * 0.9 && middle < 1 / 27) {
        // Ganz unten nicht schneller als oben: Das Gerät bremst selbst (Stromsparmodus, 30 Bilder)
        useLevel(pacing.tried.level);
        pacing.locked = true;
      }
      return;
    }
    pacing.slow = 0;
    pacing.tried = null;
    pacing.calm += 1;
    const next = pacing.level + 1;
    if (next < LEVELS.length && pacing.failed[next] < CALM.length && pacing.calm >= CALM[pacing.failed[next]]) useLevel(next);
  }

  // --- Größe und Ablauf --------------------------------------------------------------------------------

  function resize(width, height, portrait, keys = 0) {
    const fit = fitView(width, height, portrait, keys);
    const { cols, rows, scale, ratio } = fit;
    Object.assign(size, { width: cols, height: rows, scale, ratio });
    setCanvas();
    cam.resize(fit);
    const [cssWidth, cssHeight] = [cols, rows].map((n) => (n * scale) / ratio);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    pacing.wait = Math.max(pacing.wait, 0.6);
    return { width: Math.min(width, cssWidth), height: Math.min(height, cssHeight), scale };
  }

  function clearChunks() {
    for (const { solid, water } of res?.chunks.values() ?? []) { drop(solid); drop(water); }
    res?.chunks.clear();
  }
  const worldOf = (game) => (LOOKS[game.level?.world] ? game.level.world : 'garden');

  function enter(game) {
    fx.clear();
    cam.enter(game);
    angles = new WeakMap();
    squash = 0;
    pacing.wait = Math.max(pacing.wait, 0.8);
    if (!res) return;
    clearChunks();
    // Bilder, die gleich gebraucht werden, jetzt bauen: sonst ruckelt der erste Auftritt
    for (const type of new Set(game.enemies.map((e) => e.type))) ART[type].frames.forEach((_, i) => thing(type, i));
    for (const name of ['radish', 'gnome', 'barrel', 'duck', 'mound', 'lift', 'can', 'umbrella', 'star', 'heart', 'coffee']) thing(name);
    if (game.pumpkins.length) thing('pumpkin');
    for (const type of new Set(game.items.map((item) => item.type))) if (ART[type]) ART[type].frames.forEach((_, i) => thing(type, i));
  }

  function handle(events) {
    fx.handle(events, (cam.y + size.height) / T);
    for (const e of events) if (e.type === 'land') squash = 1;
  }

  /** Netz eines Kartenabschnitts; neu, wenn sich darin etwas geändert hat. */
  function chunkOf(world, tileAt, height, index, key = `${world}/${index}`) {
    const from = index * CHUNK;
    const sign = signature(tileAt, height, from);
    const old = res.chunks.get(key);
    if (old?.sign === sign) return old;
    if (old) { drop(old.solid); drop(old.water); }
    const { solid, water, lights } = buildChunk(world, tileAt, height, from);
    const chunk = { sign, solid: upload(solid), water: upload(water), lights };
    res.chunks.set(key, chunk);
    return chunk;
  }

  // --- Zeichnen ----------------------------------------------------------------------------------------

  const count = (n) => { stats.triangles += n / 3; stats.calls += 1; };
  function use({ p, at }, x, y) {
    gl.useProgram(p);
    if (at.uCam) gl.uniform4f(at.uCam, x, y, size.width, size.height);
    if (at.uEye) gl.uniform3f(at.uEye, size.width / 2, size.height * HORIZON, EYE);
    return at;
  }
  const bind = (unitNo, target, tex, at) => {
    gl.activeTexture(gl.TEXTURE0 + unitNo);
    gl.bindTexture(target, tex);
    if (at) gl.uniform1i(at, unitNo);
  };

  function paintSky(world, x, y, bottom, height = size.height) {
    const { pit, bands, layers } = sceneryOf(world);
    const light = LIGHTS[world];
    const rich = LEVELS[pacing.level].rich;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(res.empty);
    let at = use(res.sky);
    gl.uniform2f(at.uSize, size.width, height);
    const colors = Array.from({ length: 4 }, (_, i) => hexRgb(bands[Math.min(i, bands.length - 1)][0])).flat();
    const stops = Array.from({ length: 4 }, (_, i) => {
      const from = bands[i]?.[1] ?? 1 + i;
      return (from + (bands[i + 1]?.[1] ?? 1 + (i >= bands.length ? i + 1 : 0))) / 2;
    });
    gl.uniform3fv(at.uBand, colors);
    gl.uniform4fv(at.uStop, stops);
    gl.uniform4fv(at.uSunSpot, light.spot);
    gl.uniform3fv(at.uSunColor, light.glow);
    gl.uniform1f(at.uTime, time);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    count(6);
    gl.enable(gl.BLEND);
    at = use(res.layer);
    gl.uniform2f(at.uSize, size.width, size.height);
    layers.forEach((layer, i) => {
      const key = `${world}/${i}`;
      if (!res.images.has(key)) res.images.set(key, imageTexture(paintLayer(layer), gl.REPEAT));
      bind(0, gl.TEXTURE_2D, res.images.get(key), at.uImage);
      const { shift, top } = placeLayer(layers, i, height, x, y, bottom, time);
      gl.uniform4f(at.uSpot, shift, top, layer.width, LAYER_HEIGHT);
      const far = (layers.length - i) / layers.length;
      gl.uniform4f(at.uHaze, light.haze[0], light.haze[1], light.haze[2], light.haze[3] * far);
      gl.uniform1f(at.uSoft, rich ? light.soft[i] : 0);
      gl.uniform1f(at.uRim, 0.1);
      // Unter der vordersten Ebene, sichtbar nur in Lücken, liegt dunkle Tiefe
      gl.uniform4f(at.uPit, ...hexRgb(pit), i === layers.length - 1 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      count(6);
    });
  }

  /** Alles aus queue und die Kartenabschnitte: erst in die Schattenkarte, dann ins Bild. */
  function paintSolids(world, x, y, pieces, lamps) {
    const light = LIGHTS[world];
    const level = LEVELS[pacing.level];
    const sun = unit(light.sun);
    const slope = [-sun[0] / sun[1], -sun[2] / sun[1]];
    const shade = shadeMap(level.shade);
    const top = y - 56;
    const high = size.height + 72;
    // Die Karte rückt nur in ganzen Punkten mit, sonst flimmern die Schatten beim Laufen
    const wide = size.width + high * Math.abs(slope[0]) + 40;
    const deep = high * slope[1] + 44;
    const left = Math.floor((x + top * slope[0] + Math.min(0, high * slope[0]) - 20) / (wide / shade.w)) * (wide / shade.w) - top * slope[0];
    const back = Math.floor((top * slope[1] - 34) / (deep / shade.h)) * (deep / shade.h) - top * slope[1];

    const place = (at, q) => {
      gl.uniform4f(at.uPlace, q.x, q.y, q.z, q.scale);
      gl.uniform4f(at.uTurn, q.cos, q.sin, q.wide, q.tall);
    };
    const drawAll = (at, casting) => {
      if (at.uFlash) gl.uniform4fv(at.uFlash, NO_FLASH);
      for (const { chunk, dx = 0, dy = 0 } of pieces) {
        if (!chunk.solid.count) continue;
        place(at, { x: dx, y: dy, z: 0, scale: 1, cos: 1, sin: 0, wide: 1, tall: 1 });
        gl.bindVertexArray(chunk.solid.vao);
        gl.drawArrays(gl.TRIANGLES, 0, chunk.solid.count);
        count(chunk.solid.count);
      }
      for (const q of queue) {
        if (casting && !q.cast) continue;
        place(at, q);
        if (at.uFlash) gl.uniform4fv(at.uFlash, q.flash);
        gl.bindVertexArray(q.mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, q.mesh.count);
        count(q.mesh.count);
      }
    };
    const shadowAt = (at) => {
      gl.uniform4f(at.uShadow, left, back, wide, deep);
      gl.uniform4f(at.uSlope, slope[0], slope[1], top, high);
    };

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    if (level.shade) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, shade.frame);
      gl.viewport(0, 0, shade.w, shade.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const at = use(res.shadow);
      shadowAt(at);
      drawAll(at, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    const at = use(res.solid, x, y);
    shadowAt(at);
    bind(0, gl.TEXTURE_2D_ARRAY, res.tiles, at.uTiles);
    bind(1, gl.TEXTURE_2D, shade.tex, at.uShade);
    gl.uniform1f(at.uShaded, level.shade ? 1 : 0);
    gl.uniform1f(at.uRoll, (time * MOVES.beltSpeed * T) % T);
    gl.uniform3fv(at.uSun, sun);
    gl.uniform3fv(at.uLight, light.light);
    gl.uniform3fv(at.uSky, light.sky);
    gl.uniform3fv(at.uGround, light.ground);
    gl.uniform4fv(at.uFog, light.fog);
    const middle = x + size.width / 2;
    const near = lamps.sort((a, b) => Math.abs(a.x - middle) - Math.abs(b.x - middle)).slice(0, LAMPS);
    const [spots, glows] = [new Float32Array(LAMPS * 4).fill(1), new Float32Array(LAMPS * 3)];
    near.forEach((lamp, i) => {
      spots.set([lamp.x, lamp.y, lamp.z, lamp.reach ?? 74], i * 4);
      glows.set(lamp.color.map((c) => (c / 255) * (0.6)), i * 3);
    });
    gl.uniform4fv(at.uLamp, spots);
    gl.uniform3fv(at.uGlow, glows);
    drawAll(at, false);
    queue = [];
  }

  function paintWater(world, x, y, pieces) {
    const wet = pieces.filter(({ chunk }) => chunk.water.count);
    if (!wet.length) return;
    const mirror = LEVELS[pacing.level].mirror ? copyScreen() : null;
    const at = use(res.water, x, y);
    bind(0, gl.TEXTURE_2D, mirror, at.uMirror);
    gl.uniform1f(at.uReflect, mirror ? 1 : 0);
    gl.uniform1f(at.uTime, time);
    gl.uniform4fv(at.uGleam, LIGHTS[world].gleam);
    gl.enable(gl.BLEND);
    for (const { chunk } of wet) {
      gl.bindVertexArray(chunk.water.vao);
      gl.drawArrays(gl.TRIANGLES, 0, chunk.water.count);
      count(chunk.water.count);
    }
  }

  function paintDots(x, y) {
    if (!dotCount) return;
    use(res.dots, x, y);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.bindVertexArray(res.dotArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, res.dotBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dotBytes, 0, dotCount * 6 * 24);
    gl.drawArrays(gl.TRIANGLES, 0, dotCount * 6);
    count(dotCount * 6);
    gl.depthMask(true);
    dotCount = 0;
  }

  /** Was in der Luft liegt, immer hinter der Spielebene: Blätter, Glühwürmchen und Nebel, Staub, Funken. */
  function addAir(world, x, y) {
    const rich = LEVELS[pacing.level].rich;
    const [w, h] = [size.width + 60, size.height + 40];
    const wrap = (v, n) => ((v % n) + n) % n;
    const each = (n, z, vx, vy, paintOne) => {
      for (let i = 0; i < (rich ? n : n / 3); i++) {
        const far = z - chance(i, 3) * 20;
        const sway = Math.sin(time * (0.5 + chance(i, 5)) + i) * 9;
        const px = x - 30 + wrap(chance(i, 1) * w * 7 + time * vx * (0.6 + chance(i, 8) * 0.8) + sway - x, w);
        const py = y - 20 + wrap(chance(i, 2) * h * 5 + time * vy * (0.6 + chance(i, 9) * 0.8) - y, h);
        paintOne(px, py, far, i);
      }
    };
    if (world === 'garden') {
      each(10, -22, 13, 9, (px, py, z, i) => {
        const turn = Math.abs(Math.sin(time * 2.2 + i * 2));
        dot(px, py, z, 1.6, 0.4 + turn * 1.2, i % 3 ? [0.72, 0.9, 0.42] : [1, 0.76, 0.86], 0.9, { hard: true });
      });
      each(8, -20, 4, -2, (px, py, z) => dot(px, py, z, 2, 2, [1, 0.95, 0.7], 0.35, { add: true }));
    } else if (world === 'woods') {
      if (rich) for (let i = 0; i < 7; i++) {
        const px = x - 90 + wrap(i * 97 + time * (3 + (i % 3) * 2) - x, size.width + 180);
        dot(px, y + size.height * (0.5 + 0.07 * (i % 5)), -24, 74, 20, [0.86, 0.97, 0.9], 0.3);
      }
      each(12, -20, 3, -3, (px, py, z, i) => {
        const k = Math.max(0, Math.sin(time * 1.6 + i * 1.9));
        dot(px, py, z, 6, 6, [0.85, 1, 0.5], 0.35 * k, { add: true });
        dot(px, py, z, 0.8, 0.8, [1, 1, 0.8], k, { hard: true });
      });
    } else if (world === 'roofs') {
      each(16, -20, 8, -2, (px, py, z) => dot(px, py, z, 1.8, 1.8, [1, 0.82, 0.6], 0.5, { add: true }));
    } else if (world === 'glass') {
      each(12, -20, 5, 4, (px, py, z, i) => {
        const turn = Math.abs(Math.sin(time * 1.8 + i * 2));
        dot(px, py, z, 1.5, 0.4 + turn * 1.1, i % 3 ? [1, 0.62, 0.8] : [1, 0.96, 0.7], 0.9, { hard: true });
      });
      each(10, -22, 2, -5, (px, py, z) => dot(px, py, z, 2.2, 2.2, [0.9, 1, 0.85], 0.4, { add: true }));
    } else if (world === 'frost') {
      each(34, -18, -6, 17, (px, py, z, i) => dot(px, py, z, 0.6 + (i % 3) * 0.3, 0.6 + (i % 3) * 0.3, [0.94, 0.98, 1], 0.85, { hard: true }));
      if (rich) for (let i = 0; i < 5; i++) {
        dot(x - 90 + wrap(i * 131 - time * (5 + (i % 3) * 2) - x, size.width + 180), y + size.height * (0.74 + 0.05 * (i % 3)), -24, 80, 16, [0.84, 0.94, 1], 0.22);
      }
    } else {
      each(18, -20, 5, -15, (px, py, z, i) => {
        const k = 0.5 + 0.5 * Math.sin(time * 6 + i * 2.3);
        dot(px, py, z, 4, 4, [1, 0.45, 0.15], 0.3 * k, { add: true });
        dot(px, py, z, 0.7, 0.7, [1, 0.8, 0.45], 0.9, { hard: true });
      });
    }
  }

  /** Unscharfe Halme ganz vorn, nur dort, wo hinter ihnen nichts als Erde ist. */
  function paintBlades(game, world, x, y) {
    const { tint } = LIGHTS[world];
    if (!tint || !LEVELS[pacing.level].rich || calm?.matches) return;
    if (!res.images.has('halme')) {
      const image = document.createElement('canvas');
      [image.width, image.height] = [64, 32];
      const g = image.getContext('2d');
      for (let i = 0; i < 9; i++) {
        const [px, tall, lean] = [8 + i * 6, 14 + chance(i, 1) * 16, (chance(i, 2) - 0.5) * 16];
        g.beginPath();
        g.moveTo(px - 2.6, 32);
        g.quadraticCurveTo(px, 32 - tall * 0.6, px + lean, 32 - tall);
        g.quadraticCurveTo(px + 3, 32 - tall * 0.5, px + 2.6, 32);
        g.fill();
      }
      res.images.set('halme', imageTexture(image, gl.CLAMP_TO_EDGE));
    }
    const z = 26;
    const near = EYE / (EYE - z);
    const foot = y + size.height;
    const at = use(res.blades, x, y);
    bind(0, gl.TEXTURE_2D, res.images.get('halme'), at.uImage);
    gl.uniform3fv(at.uTint, tint);
    gl.enable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(res.empty);
    const [middle, eyeY] = [x + size.width / 2, y + size.height * HORIZON];
    const [half, tall] = [30, 24];
    for (let i = Math.floor((x - 60) / 190); i <= (x + size.width + 60) / 190; i++) {
      const world3 = i * 190 + chance(i, 4) * 90;
      // Wo der Halm im Bild landet, muss die Spielebene bis zum Rand aus Boden bestehen
      const seen = middle + (world3 - middle) * near;
      let clear = true;
      for (let c = Math.floor((seen - half * near - 6) / T); c <= (seen + half * near + 6) / T && clear; c++) {
        for (let r = Math.floor((foot - tall - 2) / T); r <= (foot - 1) / T && clear; r++) {
          const char = game.tileAt(c, Math.min(r, game.height - 1));
          clear = (char === '#' || char === 'S') && ['#', 'S'].includes(game.tileAt(c, Math.min(r, game.height) - 1));
        }
      }
      if (!clear) continue;
      gl.uniform4f(at.uSpot, world3, eyeY + (foot + 3 - eyeY) / near, half * 2, tall);
      gl.uniform2f(at.uLean, z, Math.sin(time * 0.9 + i) * 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      count(6);
    }
  }

  function begin() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthFunc(gl.LEQUAL);
    stats.triangles = stats.calls = 0;
    queue = [];
    dotCount = 0;
  }

  // --- Spielbild -----------------------------------------------------------------------------------------

  const middleOf = (b) => (b.x + b.w / 2) * T;
  const glow = (x, y, z, r, color, alpha) => dot(x, y, z, r, r, color, alpha, { add: true });

  function addItem(game, item) {
    const { type } = item;
    const [x, foot] = [(item.x + 0.5) * T, (item.y + 1) * T];
    if (type === 'radish') {
      const bob = Math.sin(time * 3.2 + item.x * 1.3);
      put(thing('radish'), x, foot - 2.5 - bob * 0.8, STAND, { turn: Math.sin(time * 1.7 + item.x * 0.7) * 0.75 });
      glow(x, foot - 8, STAND - 7, 12, [1, 0.5, 0.45], 0.26 + bob * 0.05);
    } else if (type === 'gnome') {
      put(thing('gnome'), x, foot, STAND, { turn: Math.sin(time * 0.9) * 0.55 });
      glow(x, foot - 9, STAND - 7, 17, [0.5, 0.95, 1], 0.4 + 0.08 * Math.sin(time * 3));
    } else if (type === 'checkpoint') {
      if (item.active) put(thing('duck'), x, foot - 16 + 11 + Math.sin(time * 3) * 0.8 - 5, -11, { turn: Math.sin(time * 0.8) * 0.8 });
      put(thing('barrel'), x, foot, -11);
    } else if (type === 'spring') put(thing('spring', item.time > 0.17 ? 1 : item.time > 0 ? 2 : 0), x, foot);
    else if (type === 'goal') {
      const locked = game.enemies.some((e) => BOSSES.has(e.type));
      const open = !locked && Math.abs(game.hero.x - item.x) < 5;
      put(thing('gate', open ? 1 : 0), x + T / 2, foot, -11);
      if (locked) put(thing('lock'), item.x * T + 10 + widthOf('lock') / 2, item.y * T - 1 + heightOf('lock'), -8);
      if (open) glow(x + T / 2, foot - 14, -14, 34, [1, 0.92, 0.6], 0.5);
    } else if (type === 'valve') put(thing('valve', game.valve ? 1 : 0), x, foot, -5, { wide: item.time > 0.12 ? 1.12 : 1 });
    else if (type === 'hatch') {
      put(thing('hatch', item.active ? 1 : 0), x, foot, -DEEP / 2);
      if (item.active && !game.hero.travel) {
        put(thing('arrow'), x, foot - T - 14 + Math.sin(time * 6) * 1.5 + heightOf('arrow'), 2, { turn: Math.sin(time * 3) * 0.4, cast: false });
      }
    } else if (type === 'rush' && !item.active) {
      put(thing('rush'), x, foot - 1.5 - Math.sin(time * 3) * 0.8, STAND, { turn: Math.sin(time * 1.6) * 0.8 });
      glow(x, foot - 8, STAND - 7, 16, [0.45, 1, 0.4], 0.45 + 0.12 * Math.sin(time * 5));
    }
  }

  function addEnemy(e) {
    const [x, foot] = [middleOf(e), (e.y + e.h) * T];
    if (e.type === 'mole') {
      if (e.state === 'hidden') {
        put(thing('mound'), x, foot - Math.max(0, Math.sin(time * 9)) * 0.9);
        return;
      }
      const tall = heightOf('mole');
      const left = ENEMIES.mole.up - e.time;
      const shown = clamp(Math.min(e.time, Math.max(0, left)) * 80 + 2, 0, tall);
      // Der Rest steckt im Boden; über Brettern und Rändern staucht er sich
      put(thing('mole', enemyFrame(e, time)), x, foot, STAND - 1, { turn: facing(e, e.dir < 0), tall: shown / tall });
      put(thing('mound'), x, foot + 2, STAND);
      return;
    }
    const flash = e.hurt > 0 && Math.floor(e.hurt * 14) % 2 ? HIT : NO_FLASH;
    const big = BOSSES.has(e.type);
    put(thing(e.type, enemyFrame(e, time)), x, foot, big ? -9 : STAND, { turn: facing(e, e.dir < 0, big ? 0.12 : LOOK), flash });
    if (big && e.state === 'dizzy') {
      for (let i = 0; i < 3; i++) {
        const turn = time * 5 + (i * Math.PI * 2) / 3;
        put(thing('star'), (e.x + 1 + Math.cos(turn)) * T, (e.y - 0.35) * T + 4, STAND + Math.sin(turn) * 10, { turn: time * 3, cast: false });
      }
    }
    if (e.type === 'blower' && e.state === 'gust') {
      for (let i = 0; i < 9; i++) {
        const far = (i * 0.63 + time * 7) % ENEMIES.blower.range;
        const px = middleOf(e) + e.dir * (0.6 + far) * T;
        dot(px + 3, (e.y + 0.1 + ((i * 5) % 9) * 0.1) * T, STAND + (i % 3) * 3, 3 + (i % 3), 0.5, [1, 1, 1], 1 - far / ENEMIES.blower.range / 1.6, { hard: true });
      }
    }
  }

  function addHero(game, hat) {
    const { hero, power } = game;
    const [x, foot] = [middleOf(hero), (hero.y + hero.h) * T];
    // Weicher Schatten auf dem Boden darunter: zeigt im Sprung, wo Dieter landet
    const columns = [hero.x + 0.1, hero.x + hero.w - 0.1].map(Math.floor);
    let ground = Math.floor(hero.y + hero.h - 0.01);
    while (ground < game.height && !columns.some((c) => game.isFloor(c, ground))) ground++;
    if (ground < game.height) {
      const far = (ground * T - foot) / T;
      const r = 7.5 - clamp(far, 0, 6) * 0.6;
      if (far < 9) dot(x, ground * T - 0.2, STAND, r, 5, [0.05, 0.08, 0.16], 0.55 - clamp(far, 0, 9) * 0.035, { flat: true });
    }
    if (hero.hurt > 0 && hero.stun === 0 && Math.floor(hero.hurt * 12) % 2) return;
    const left = hero.wall ? hero.wall < 0 : hero.dir < 0;
    const pose = game.status === 'won' ? 'cheer' : heroPose(hero, walked);
    const press = hero.ground ? squash * 0.16 : clamp(-Math.abs(hero.vy) * 0.004, -0.06, 0);
    const o = { turn: facing(hero, left), wide: 1 + press * 0.7, tall: 1 - press };
    // Der Stampfer beginnt mit einem Überschlag um die eigene Achse
    if (hero.pound === 'hang' && !calm?.matches) o.turn += time * 26;
    const color = rushColor(game, time);
    if (color) {
      o.flash = [...hexRgb(color), 0.42];
      glow(x, foot - 8, STAND - 7, 20, hexRgb(color), 0.55);
    }
    if (hero.gliding) put(thing('umbrella'), x - 10 + widthOf('umbrella') / 2, foot - 27 + heightOf('umbrella'), STAND, { turn: Math.sin(time * 2) * 0.25 });
    put(heroBody(pose, hat, power === 'boots'), x, foot, STAND, o);
    const hand = hero.carry ? null : { can: 10, magnet: 12 }[power];
    if (hand) {
      const arm = 3 + widthOf(power) / 2;
      put(thing(power), x + arm * Math.cos(o.turn), foot - hand + heightOf(power), STAND + 3 - arm * Math.sin(o.turn) * 0.5, { turn: o.turn });
    }
    if (power === 'coffee') {
      glow(x, foot - 8, STAND - 7, 15, [1, 0.7, 0.35], 0.28);
      if (Math.abs(hero.vx) > 7.2) {
        for (let i = 0; i < 3; i++) dot(x - 8 + (left ? 20 + (i % 2) * 4 : -4 - (i % 2) * 4), foot - 12 + i * 4, STAND, 3.5, 0.5, [1, 1, 1], 0.9, { hard: true });
      }
    }
  }

  function addEffects(game) {
    for (const s of fx.scrap) {
      put(thing(s.type, BOSSES.has(s.type) ? BOSS_POSE.dizzy : 0), middleOf(s), s.y * T, STAND + 2, { turn: (1.2 - s.time) * 5, tall: -1, cast: false });
    }
    for (const s of game.shots) {
      put(thing('drop'), s.x * T - 1 + widthOf('drop') / 2, s.y * T + heightOf('drop'), STAND, { turn: s.dir > 0 ? Math.PI : 0, cast: false });
      glow(s.x * T + 3, s.y * T + 3, STAND - 2, 7, [0.4, 0.7, 1], 0.35);
    }
    for (const c of game.clods) put(thing(c.kind === 'snow' ? 'snow' : 'clod'), c.x * T - 1 + widthOf('clod') / 2, c.y * T + heightOf('clod'), STAND, { turn: time * 9 });
    for (const b of fx.bits) {
      const [x, y] = [b.x * T, b.y * T];
      if (b.image) {
        const [name, frame] = b.image;
        put(thing(name, frame), x, y + ART[name].frames[frame].length / 2, STAND + 6, { turn: Math.sin(time * 4) * 0.6, cast: false });
        glow(x, y, STAND, 16, [1, 0.9, 0.5], 0.4 * Math.min(1, b.time * 3));
      } else cube(x, y, STAND + 5, b.size * Math.min(1, 0.4 + b.time * 1.6), hexRgb(b.color));
    }
  }

  /** Kacheln, die sich oft ändern, stehen nicht in den Abschnitten: Hahn-Blöcke und morsche Bretter. */
  function addSwitching(game, world, x, y) {
    const [first, last] = [Math.max(0, Math.floor(x / T) - 1), Math.min(game.width - 1, Math.floor((x + size.width) / T) + 1)];
    const [top, foot] = [Math.max(0, Math.floor(y / T) - 1), Math.min(game.height - 1, Math.floor((y + size.height) / T) + 1)];
    for (let cy = top; cy <= foot; cy++) for (let cx = first; cx <= last; cx++) {
      const char = tileOf(game, cx, cy);
      if (!SWITCHING.has(char)) continue;
      const loose = char === '-' && game.rotten.has(game.cellOf(cx, cy));
      const mesh = figure(`kachel/${world}/${char}`, () => tileMesh(world, char));
      put(mesh, cx * T, cy * T + (loose ? Math.sin(time * 50 + cx) * 0.8 : 0), 0, { cast: char !== 'a' && char !== 'b' });
    }
  }

  function draw(game, dt, { hat = 'bobble' } = {}) {
    time += dt;
    frameDt = dt;
    walked += Math.abs(game.hero.vx) * dt;
    squash = Math.max(0, squash - dt * 6);
    if (dt > 0) {
      cam.follow(game, dt);
      fx.move(dt);
    }
    if (!res || gl.isContextLost()) return;
    const world = worldOf(game);
    // Auf ganze Punkte der Leinwand: Die Vorderseiten bleiben scharf, der Lauf trotzdem weich
    const snap = (v) => Math.round(v * size.dots) / size.dots;
    const x = snap(cam.x);
    let y = cam.y;
    if (fx.shake > 0 && !calm?.matches) y += Math.sin(time * 70) * Math.min(3, fx.shake * 8);
    y = snap(y);

    // Neben der Karte geht der Rand weiter: Durch die Perspektive sieht man ein Stück davon
    const tileAt = (cx, cy) => {
      const char = tileOf(game, clamp(cx, 0, game.width - 1), cy);
      if (SWITCHING.has(char)) return ',';
      // Ein gefallenes Brett hinterlässt keine Lücke im Netz, sonst wäre der Abschnitt jedes Mal neu zu bauen
      return char === '.' && game.rotten.size && game.rotten.has(game.cellOf(cx, cy)) ? ',' : char;
    };
    const [first, last] = [Math.floor((x - 24) / T / CHUNK), Math.floor((x + size.width + 24) / T / CHUNK)];
    const pieces = [];
    for (let i = first; i <= last; i++) pieces.push({ chunk: chunkOf(world, tileAt, game.height, i) });
    // Je Bild höchstens ein Nachbar auf Vorrat
    const next = [last + 1, first - 1].find((i) => i >= 0 && i * CHUNK < game.width && !res.chunks.has(`${world}/${i}`));
    if (next !== undefined) chunkOf(world, tileAt, game.height, next);

    begin();
    const lamps = pieces.flatMap(({ chunk }) => chunk.lights);
    addAir(world, x, y);
    for (const lamp of lamps) glow(lamp.x, lamp.y, lamp.z + 1, 26, lamp.color.map((c) => c / 255), LIGHTS[world].halo);
    const near = (b, pad = 2) => (b.x + pad) * T > x && (b.x - pad) * T < x + size.width;
    for (const item of game.items) if (near(item, 3)) addItem(game, item);
    for (const lift of game.lifts) {
      if (near(lift, 4)) put(thing('lift'), lift.x * T + widthOf('lift') / 2, lift.y * T + heightOf('lift'), -DEEP / 2);
    }
    for (const p of game.pumpkins) {
      if (p.state !== 'gone' && near(p)) put(thing('pumpkin'), middleOf(p), (p.y + p.h) * T, STAND, { turn: p.state === 'thrown' ? time * 12 : LOOK });
    }
    addSwitching(game, world, x, y);
    for (const e of game.enemies) if (near(e, e.type === 'blower' ? 7 : 3)) addEnemy(e);
    addEffects(game);
    addHero(game, hat);

    paintSky(world, x, y, game.height * T - size.height);
    paintSolids(world, x, y, pieces, [...lamps]);
    paintWater(world, x, y, pieces);
    paintDots(x, y);
    paintBlades(game, world, x, y);
    const dark = blackout(game.hero);
    if (dark > 0) {
      gl.disable(gl.DEPTH_TEST);
      dot(x + size.width / 2, y + size.height / 2, 0, size.width / 2 + 2, size.height / 2 + 2, hexRgb('#1d2b3a'), dark, { hard: true });
      paintDots(x, y);
    }
    gl.bindVertexArray(null);
  }

  /** Dieter rennt im Stehen, die Landschaft zieht vorbei. Aufteilung wie in render.js. */
  function drawTitle(dt, { hat = 'bobble', world = 'garden' } = {}) {
    time += dt;
    frameDt = dt;
    if (!res || gl.isContextLost()) return;
    const [w, h] = [size.width, size.height];
    const tall = h > w;
    // Das Menü ist quer höchstens 270 CSS-Pixel breit; auf kleinen Handys braucht es mehr als sein Drittel
    const menu = (290 * size.ratio) / size.scale;
    const free = tall ? w : Math.round(Math.min(w * 0.62, Math.max(w * 0.4, w - menu)));
    const ground = tall ? Math.round(h * 0.55) : h - 3 * T;
    const x = time * 60;
    const sky = 3;                 // so viele leere Reihen liegen über dem Boden des Abschnitts
    const chunk = chunkOf(world, (_, cy) => (cy < sky ? '.' : '#'), sky + 1 + Math.ceil(Math.max(0, h - ground) / T), 0, `titel/${world}`);
    const wide = CHUNK * T;
    const pieces = [];
    for (let dx = -(x % wide) - (x % wide < 24 ? wide : 0); dx < w + 24; dx += wide) pieces.push({ chunk, dx, dy: ground - sky * T });

    begin();
    addAir(world, 0, 0);
    const lamps = pieces.flatMap(({ dx, dy }) => chunk.lights.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })));
    for (const lamp of lamps) glow(lamp.x, lamp.y, lamp.z + 1, 26, lamp.color.map((c) => c / 255), LIGHTS[world].halo);
    const step = ['run1', 'run2', 'run3', 'run2'][Math.floor(time * 9) % 4];
    const beat = Math.floor(time * 9) % 2;
    const hero = free * 0.24 + Math.sin(time * 0.9) * 8 + 8;
    const robot = free * 0.72 + Math.sin(time * 1.3) * 12 + 8;
    put(heroBody(step, hat), hero, ground, STAND, { turn: -LOOK });
    put(thing('radish'), robot, ground - 9 - beat, STAND, { turn: Math.sin(time * 3) * 0.4 });
    put(thing('mower', beat), robot, ground, STAND, { turn: -LOOK });
    if (beat) cube(robot - 11, ground - 3, STAND, 2.5, [1, 1, 1], 0.9);

    // So groß wie möglich: „DIETER“ ist 34 Punkte breit, beide Zeilen 14 hoch.
    const dotSize = Math.max(2, Math.floor(Math.min((free - 12) / 36, (ground - 34) / 15)));
    const line = 7 * dotSize + 5;
    const top = Math.max(2, Math.round((ground - 26 - line * 2) / 2)) + line - 4;
    const sway = calm?.matches ? 0 : Math.sin(time * 0.8) * 0.12;
    const o = { scale: dotSize, turn: sway };
    put(figure('titel/1', () => letterMesh('SUPER', '#fff8e0', '#e2375a')), free / 2 - dotSize, top, 0, o);
    put(figure('titel/2', () => letterMesh('DIETER', '#ffd23f', '#e0703a')), free / 2 + dotSize, top + line - 2, 0, o);

    paintSky(world, x, 0, 0, ground + 3 * T);
    paintSolids(world, 0, 0, pieces, lamps);
    paintDots(0, 0);
    gl.bindVertexArray(null);
  }

  // iOS nimmt einer Seite im Hintergrund manchmal den Kontext weg: dann alles neu aufbauen.
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); res = null; });
  canvas.addEventListener('webglcontextrestored', build);
  build();
  return {
    resize, enter, handle, draw, drawTitle, pace, setLevel, stats, camera: cam,
    get size() { return { width: size.width, height: size.height }; },
    get level() { return pacing.level; },
  };
}
