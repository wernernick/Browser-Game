// Rennspiel – die sechs Autos: eigene Entwürfe ohne reales Vorbild, gebaut aus Kurven.
// Vorne ist +z, links +x, der Nullpunkt liegt am Boden in der Mitte. Die Schicht eines
// Eckpunkts ist hier das Material (PART); Lichter, Scheiben und Fugen malt der Shader.
//
//   buildCar(carId, detail, look)   { body, wheel, shape }: Netze und Werte für den Shader.
//     look aus createLook() (state.js); ohne look steht das Auto da wie ab Werk
//     detail 0 voll (eigenes Auto, Garage), 1 mittel (höchstens 5.000 Dreiecke), 2 fern
//     (höchstens 800, Räder stecken im body, wheel ist null)
//   shapeKey(detail, look)    alles aus look, was dieses Netz verändert; gleich heißt gleiches Netz
//   carSpec(carId, look)      Maße: wheels, radius, tail (Heck z), pipes [[x, y, z], …], width,
//                             drop (Tieferlegung), stripes (hat ab Werk welche)
//   lowerShape(shape, look)   shape mit dem Radkasten passend zum Fahrwerk
//   hasStripes(carId, look)   gekaufte oder ab Werk
//
// Ein neues Auto braucht nur einen Eintrag in SPECS. half, floor, belt, crown, roof und sill
// sind Kurven über z: halbe Breite, Unterkante, Gürtellinie, Haube, Dach, Breite der Kabine.
// glass ordnet z den festen Fensterlinien des Shaders zu (GLASS).

import { Mesh } from './mesh.js';
import { DROP, PART, WIDER, archLift, buildHood, buildKit, buildPipes, buildRim, buildSpoiler, buildWing, curve, pipesOf, shapeTools, tube } from './parts.js';

/** Linien im Shader: Heckscheibe hinten und vorn, Mittelholm, Frontscheibe oben und unten. */
const GLASS = [-1.82, -1.66, -0.74, -0.42, 0.36, 1.02, 1.08];

const SPECS = {
  falter: {
    half: [[-1.78, 0.68], [-1.7, 0.76], [-1.15, 0.845], [-0.3, 0.81], [0.4, 0.805], [1.2, 0.84], [1.6, 0.78], [1.8, 0.67], [1.92, 0.48]],
    floor: [[-1.78, 0.32], [-1.5, 0.2], [1.6, 0.19], [1.92, 0.27]],
    belt: [[-1.78, 0.88], [-1.65, 0.95], [-0.8, 0.93], [0.4, 0.89], [1.2, 0.84], [1.65, 0.75], [1.92, 0.58]],
    crown: [[-1.78, 0.91], [-1.65, 0.99], [-0.8, 0.98], [0.4, 0.96], [1.2, 0.92], [1.65, 0.8], [1.92, 0.6]],
    roof: [[-1.72, 1], [-1.56, 1.22], [-1.32, 1.38], [-0.75, 1.46], [-0.15, 1.45], [0.25, 1.35], [0.66, 1.13], [1.02, 0.94]],
    sill: [[-1.72, 0.64], [-1.2, 0.73], [-0.3, 0.74], [0.4, 0.72], [1.02, 0.62]],
    glass: [-1.72, -1.67, -1.37, -0.2, 0.2, 0.96, 1.02],
    wheels: { front: 1.17, rear: -1.14, x: 0.72, radius: 0.3, spokes: 6 },
    tail: { x: 0.56, y: 0.76, w: 0.085, h: 0.1, style: 3 }, panel: [0.4, 0.07], plate: 0.56,
    lamp: [0.5, 0.67, 0.1, 0.075], grill: [0.42, 0.34, 0.045], doors: [0.62, -0.62], deco: [0, 0],
    pipes: [[-0.42, 0.27]], extras: 'lip',
  },
  dachs: {
    half: [[-2.3, 0.82], [-2.2, 0.89], [-1.4, 0.935], [-0.5, 0.905], [0.5, 0.905], [1.42, 0.935], [1.95, 0.89], [2.15, 0.79], [2.28, 0.6]],
    floor: [[-2.3, 0.36], [-2, 0.24], [1.9, 0.21], [2.28, 0.28]],
    belt: [[-2.3, 0.92], [-2.18, 0.97], [-1.2, 0.95], [0.4, 0.92], [1.4, 0.88], [1.95, 0.81], [2.28, 0.64]],
    crown: [[-2.3, 0.95], [-2.18, 1.01], [-1.2, 1], [0.4, 0.99], [1.4, 0.97], [1.95, 0.88], [2.28, 0.67]],
    roof: [[-2.24, 1.02], [-2.12, 1.22], [-1.92, 1.38], [-1.2, 1.45], [-0.1, 1.45], [0.3, 1.35], [0.72, 1.14], [1.06, 0.97]],
    sill: [[-2.24, 0.72], [-1.6, 0.8], [-0.3, 0.81], [0.4, 0.79], [1.06, 0.68]],
    glass: [-2.24, -2.2, -1.96, -0.28, 0.24, 0.99, 1.06], pillar: -0.6,
    wheels: { front: 1.42, rear: -1.38, x: 0.79, radius: 0.335, spokes: 5 },
    tail: { x: 0.74, y: 0.8, w: 0.075, h: 0.125, style: 1 }, panel: [0.5, 0.05], plate: 0.66,
    lamp: [0.62, 0.74, 0.15, 0.062], grill: [0.56, 0.42, 0.085], doors: [0.72, -0.5], deco: [0, 0],
    pipes: [[-0.55, 0.3]], extras: 'rails',
  },
  kiebitz: {
    half: [[-1.9, 0.7], [-1.8, 0.79], [-1.2, 0.9], [-0.4, 0.8], [0.35, 0.8], [1.22, 0.87], [1.65, 0.79], [1.88, 0.62], [2, 0.4]],
    floor: [[-1.9, 0.33], [-1.6, 0.2], [1.6, 0.15], [2, 0.21]],
    belt: [[-1.9, 0.78], [-1.78, 0.84], [-1.1, 0.83], [-0.3, 0.75], [0.5, 0.73], [1.22, 0.74], [1.65, 0.62], [2, 0.42]],
    crown: [[-1.9, 0.83], [-1.78, 0.9], [-1.1, 0.88], [-0.3, 0.82], [0.5, 0.82], [1.22, 0.77], [1.65, 0.65], [2, 0.44]],
    roof: [[-1.42, 0.87], [-1.05, 0.98], [-0.72, 1.09], [-0.36, 1.16], [0, 1.15], [0.25, 1.08], [0.56, 0.94], [0.86, 0.79]],
    sill: [[-1.42, 0.5], [-0.9, 0.62], [-0.3, 0.68], [0.3, 0.66], [0.86, 0.56]],
    glass: [-1.42, -1.3, -0.72, -0.38, 0.16, 0.8, 0.86],
    wheels: { front: 1.22, rear: -1.16, x: 0.745, radius: 0.315, spokes: 8 },
    tail: { x: 0.52, y: 0.68, w: 0.17, h: 0.032, style: 4 }, panel: [0.72, 0.06], plate: 0.52,
    lamp: [0.53, 0.56, 0.07, 0.055], grill: [0.28, 0.34, 0.06], doors: [0.5, -0.42], deco: [0, 1],
    pipes: [[-0.1, 0.36], [0.1, 0.36]], extras: 'duck',
  },
  otter: {
    half: [[-2.28, 0.77], [-2.18, 0.86], [-1.36, 0.94], [-0.5, 0.89], [0.4, 0.885], [1.4, 0.93], [1.9, 0.87], [2.12, 0.75], [2.27, 0.54]],
    floor: [[-2.28, 0.36], [-2, 0.22], [1.8, 0.16], [2.27, 0.22]],
    belt: [[-2.28, 0.9], [-2.16, 0.95], [-1.4, 0.93], [-0.4, 0.89], [0.5, 0.87], [1.4, 0.83], [1.9, 0.73], [2.27, 0.54]],
    crown: [[-2.28, 0.94], [-2.16, 1], [-1.4, 0.98], [-0.4, 0.95], [0.5, 0.95], [1.4, 0.89], [1.9, 0.78], [2.27, 0.56]],
    roof: [[-1.5, 0.97], [-1.24, 1.1], [-0.92, 1.25], [-0.45, 1.315], [0, 1.315], [0.34, 1.23], [0.74, 1.07], [1.08, 0.92]],
    sill: [[-1.5, 0.62], [-1, 0.73], [-0.3, 0.76], [0.4, 0.74], [1.08, 0.64]],
    glass: [-1.5, -1.42, -0.88, -0.45, 0.28, 1.01, 1.08],
    wheels: { front: 1.4, rear: -1.34, x: 0.785, radius: 0.335, spokes: 7 },
    tail: { x: 0.57, y: 0.78, w: 0.2, h: 0.05, style: 2 }, panel: [0.77, 0.075], plate: 0.58,
    lamp: [0.56, 0.62, 0.16, 0.026], grill: [0.35, 0.5, 0.085], doors: [0.74, -0.5], deco: [0.9, 0],
    pipes: [[0.5, 0.31]], extras: 'blade',
  },
  bussard: {
    half: [[-2.38, 0.76], [-2.28, 0.85], [-1.45, 0.975], [-0.6, 0.89], [0.4, 0.88], [1.5, 0.945], [2.05, 0.88], [2.32, 0.74], [2.48, 0.5]],
    floor: [[-2.38, 0.36], [-2.05, 0.22], [1.95, 0.15], [2.48, 0.22]],
    belt: [[-2.38, 0.8], [-2.25, 0.87], [-1.5, 0.89], [-0.5, 0.82], [0.6, 0.8], [1.5, 0.79], [2.05, 0.68], [2.48, 0.48]],
    crown: [[-2.38, 0.83], [-2.25, 0.91], [-1.5, 0.93], [-0.5, 0.88], [0.6, 0.91], [1.5, 0.86], [2.05, 0.73], [2.48, 0.5]],
    roof: [[-2.12, 0.89], [-1.72, 1], [-1.25, 1.13], [-0.8, 1.215], [-0.42, 1.22], [-0.1, 1.15], [0.28, 0.99], [0.62, 0.86]],
    sill: [[-2.12, 0.5], [-1.4, 0.7], [-0.6, 0.75], [0, 0.73], [0.62, 0.62]],
    glass: [-2.12, -1.98, -1.1, -0.72, -0.12, 0.56, 0.62],
    wheels: { front: 1.52, rear: -1.44, x: 0.805, radius: 0.355, spokes: 5 },
    tail: { x: 0.5, y: 0.7, w: 0.27, h: 0.024, style: 5 }, panel: [0.76, 0.055], plate: 0.53,
    lamp: [0.6, 0.55, 0.12, 0.04], grill: [0.3, 0.55, 0.06], doors: [0.36, -0.86], deco: [0, 0],
    pipes: [[-0.6, 0.3], [-0.48, 0.3], [0.48, 0.3], [0.6, 0.3]], extras: 'vents',
  },
  // Das Auto aus dem Prototyp
  nordwind: {
    half: [[-2.24, 0.8], [-2.16, 0.87], [-1.9, 0.925], [-1.33, 0.965], [-0.6, 0.91], [0.3, 0.9], [1.38, 0.95], [1.9, 0.9], [2.15, 0.78], [2.32, 0.52]],
    floor: [[-2.24, 0.36], [-2.0, 0.24], [-1.4, 0.17], [1.8, 0.16], [2.32, 0.22]],
    belt: [[-2.24, 0.86], [-2.12, 0.93], [-1.4, 0.95], [-0.5, 0.88], [0.6, 0.83], [1.38, 0.81], [1.9, 0.7], [2.32, 0.5]],
    crown: [[-2.24, 0.9], [-2.12, 0.98], [-1.4, 0.99], [-0.5, 0.94], [0.6, 0.93], [1.38, 0.86], [1.9, 0.74], [2.32, 0.52]],
    roof: [[-1.82, 0.965], [-1.5, 1.07], [-1.0, 1.215], [-0.45, 1.285], [0.0, 1.29], [0.35, 1.23], [0.75, 1.06], [1.08, 0.885]],
    sill: [[-1.82, 0.62], [-1.2, 0.755], [-0.4, 0.785], [0.4, 0.77], [1.08, 0.66]],
    glass: GLASS,
    wheels: { front: 1.38, rear: -1.33, x: 0.805, radius: 0.345, spokes: 10 },
    tail: { x: 0.545, y: 0.755, w: 0.2, h: 0.056, style: 0 }, panel: [0.78, 0.085], plate: 0.58,
    lamp: [0.6, 0.6, 0.17, 0.035], grill: [0.33, 0.46, 0.075], doors: [0.72, -0.52], deco: [0, 0],
    pipes: [[-0.56, 0.33], [0.56, 0.33]], extras: 'wing',
  },
};
export const DEFAULT_CAR = 'nordwind';

const STOCK = { spoiler: 'stock', rims: 'stock', kit: 'stock', hood: 'stock', exhaust: 'stock', stance: 'stock' };

/** Maße des Autos; der Breitbau stellt die Räder weiter nach außen. */
function specOf(carId, look = STOCK) {
  const spec = SPECS[carId] ?? SPECS[DEFAULT_CAR];
  return look.kit === 'wide' ? { ...spec, wheels: { ...spec.wheels, x: spec.wheels.x + WIDER } } : spec;
}

/** Rohre und Felgen fehlen im fernen Netz, dort stecken aber die Räder im Körper. */
export function shapeKey(detail, look = STOCK) {
  const { spoiler, rims, kit, stance, exhaust } = look;
  const hood = look.hood === 'dark' ? 'stock' : look.hood;                    // nur Farbe
  return [spoiler, kit, hood, ...(detail < 2 ? [rims, exhaust, kit === 'wide' ? stance : ''] : [stance])].join();
}

export function lowerShape(shape, { stance } = STOCK) {
  if (!DROP[stance]) return shape;
  const out = shape.slice();
  out[2] += archLift(stance);
  return out;
}

export function carSpec(carId, look = STOCK) {
  const spec = specOf(carId, look);
  const { wheels: { front, rear, x, radius }, half, tail } = spec;
  const back = half[0][0];
  return {
    radius, back, nose: half.at(-1)[0], width: Math.max(...half.map((k) => k[1])), tail: [tail.x, tail.y],
    wheels: [[x, front], [-x, front], [x, rear], [-x, rear]].map(([side, z]) => ({ x: side, z, front: z > 0 })),
    pipes: pipesOf(spec, look.exhaust).map((p) => [p.x, p.y, back - 0.12]),
    drop: DROP[look.stance] ?? 0, stripes: spec.deco[1] > 0,
  };
}

/** Hat das Auto mit diesem Aussehen Streifen, also etwas zum Umfärben? */
export const hasStripes = (carId, look) => (look.stripes === 'stock' ? carSpec(carId).stripes : look.stripes !== 'none');

/** Werte für uShape in CAR_FS, je vier. */
function shapeOf(spec) {
  const { wheels: w, tail, panel, lamp, grill, doors, deco, half, roof, floor } = spec;
  const [back, nose] = [half[0][0], half.at(-1)[0]];
  return new Float32Array([
    w.front, w.rear, w.radius, w.radius + 0.05,
    back, nose, ...doors,
    tail.x, tail.y, tail.w, tail.h,
    tail.style, ...panel, spec.plate,
    ...lamp,
    ...grill, Math.min(...floor.map((k) => k[1])) + 0.075,
    roof.at(-1)[0], roof[0][0], spec.pillar ?? -9, 0,
    ...deco, 0, 0,
  ]);
}

/** Feinheit der drei Netze: Reihen längs, Punkte je Abschnitt des Profils, Ringe der Enden. */
const DETAIL = [
  { rows: 64, steps: 4, caps: [1, 0.97, 0.75, 0.5, 0.25, 0], cabin: 44, arch: 3 },
  { rows: 26, steps: 2, caps: [1, 0.9, 0.45, 0], cabin: 15, arch: 2 },
  { rows: 11, steps: 1, caps: [1, 0], cabin: 6, arch: 1 },
];

/** Glatter Zug durch keys, je Abschnitt steps Punkte. at liefert die Nachbarn über die Enden hinaus. */
function through(keys, steps, at) {
  const points = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      points.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t
        + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)));
    }
  }
  return [...points, keys.at(-1)];
}

function mirrored(points, z) {
  const right = points.map(([x, y]) => [-x, y, z]);
  const left = points.map(([x, y]) => [x, y, z]).reverse();
  return [...right, ...left.slice(1)];
}

function buildBody(mesh, spec, { rows: count, steps, caps }) {
  const [half, floor, belt, crown] = [spec.half, spec.floor, spec.belt, spec.crown].map(curve);
  const [back, nose] = [spec.half[0][0], spec.half.at(-1)[0]];
  /** Halbes Profil eines Querschnitts, von unten Mitte über die Seite bis oben Mitte. */
  const profile = (z) => {
    const [w, y0, y1, y2] = [half(z), floor(z), belt(z), crown(z)];
    const all = [
      [0, y0], [w * 0.8, y0], [w * 0.95, y0 + 0.05], [w * 0.985, y0 + 0.16], [w, y0 + (y1 - y0) * 0.52],
      [w * 0.985, y1 - 0.09], [w * 0.93, y1 - 0.015], [w * 0.84, y1 + 0.02], [w * 0.5, y2 - 0.005], [0, y2],
    ];
    const keys = steps > 1 ? all : [0, 2, 4, 6, 8, 9].map((i) => all[i]);
    const n = keys.length;
    return through(keys, steps, (k) => (k < 0 ? [-keys[1][0], keys[1][1]] : k >= n ? [-keys[n - 2][0], keys[n - 2][1]] : keys[k]));
  };
  // Zu den Enden hin dichter: dort krümmt sich die Form
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    const z = back + (nose - back) * (steps > 3 ? t : t - 0.09 * Math.sin(4 * Math.PI * t) / 2 - 0.05 * Math.sin(2 * Math.PI * t) / 2);
    return mirrored(profile(z), z);
  });
  const uvs = (list) => list.map((row) => row.map((p) => [p[2], p[1]]));
  mesh.grid(rows, uvs(rows), PART.body);
  // Heck und Bug schließen: leicht gewölbte Flächen
  for (const [row, z, bulge, sign] of [[rows[0], back, 0.05, -1], [rows.at(-1), nose, 0.07, 1]]) {
    const ys = row.map((p) => p[1]);
    const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
    const rings = caps.map((k) => row.map((p) => [p[0] * k, middle + (p[1] - middle) * k, z + sign * bulge * Math.sqrt(1 - k * k)]));
    mesh.grid(rings, uvs(rings), PART.body, { flip: sign < 0 });
  }
}

function buildCabin(mesh, spec, { cabin: count, arch }) {
  const [roof, sill, belt] = [spec.roof, spec.sill, spec.belt].map(curve);
  const [from, to] = [spec.roof[0][0], spec.roof.at(-1)[0]];
  /** z → Lage in den Fensterlinien des Shaders */
  const line = (z) => {
    let i = 0;
    while (i < GLASS.length - 2 && z > spec.glass[i + 1]) i++;
    return GLASS[i] + ((z - spec.glass[i]) / (spec.glass[i + 1] - spec.glass[i])) * (GLASS[i + 1] - GLASS[i]);
  };
  // Reihen auch genau auf den Fensterlinien, sonst knicken die Kanten der Scheiben
  const zs = Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
  for (const z of count > 10 ? spec.glass.slice(1, -1) : []) {
    const near = zs.reduce((best, v, i) => (Math.abs(v - z) < Math.abs(zs[best] - z) ? i : best), 1);
    if (near > 0 && near < zs.length - 1) zs[near] = z;
  }
  const rows = [];
  const uvs = [];
  for (const z of zs) {
    const [w, y1, y0] = [sill(z), roof(z), Math.min(belt(z) - 0.04, roof(z) - 0.02)];
    const h = y1 - y0;
    const top = w * (1 - 0.3 * Math.min(1, h / 0.38));
    const all = [[w, y0], [w * 0.985, y0 + h * 0.15], [(w + top) / 2 + 0.012, y0 + h * 0.55], [top + 0.01, y0 + h * 0.86],
      [top * 0.93, y0 + h * 0.965], [top * 0.75, y1 - 0.008], [top * 0.4, y1 + 0.008], [0, y1 + 0.014]];
    const picked = arch > 1 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 7];
    const keys = picked.map((i) => all[i]);
    const points = through(keys, arch, (k) => keys[Math.min(keys.length - 1, Math.max(0, k))]);
    const v = points.map((_, i) => {
      const k = Math.min(picked.length - 2, Math.floor(i / arch));
      return (picked[k] + (picked[k + 1] - picked[k]) * (i / arch - k)) / 7;
    });
    rows.push(mirrored(points, z));
    uvs.push([...v, ...[...v].reverse().slice(1)].map((u) => [line(z), u]));
  }
  mesh.grid(rows, uvs, PART.cabin);
}

/** Rad um den Ursprung, Außenseite bei +x. */
function buildWheel({ radius: R, spokes }, detail, kind) {
  const mesh = new Mesh();
  const [inner, rim] = [R - 0.045, R - 0.102];
  if (detail === 0) {
    tube(mesh, [[-0.12, 0.2], [-0.125, inner], [-0.105, R - 0.008], [-0.06, R], [0.06, R], [0.105, R - 0.008], [0.125, inner], [0.118, rim + 0.007]], PART.tyre, 36);
    tube(mesh, [[0.118, rim + 0.009], [0.125, rim], [0.09, rim - 0.018], [-0.1, rim - 0.028]], PART.rim, 36);
    tube(mesh, [[-0.02, 0.001], [-0.02, rim * 0.7]], PART.metal, 24);
    tube(mesh, [[-0.06, 0.001], [-0.06, rim - 0.013]], PART.dark, 24);
    tube(mesh, [[0.12, 0.001], [0.118, 0.05], [0.07, 0.06]], PART.rim, 12);
  } else {
    tube(mesh, [[-0.12, rim], [-0.1, R], [0.1, R], [0.125, rim]], PART.tyre, 14);
    tube(mesh, [[0.125, rim], [0.05, rim - 0.02]], PART.rim, 14);
    tube(mesh, [[0.02, 0.001], [0.02, rim]], PART.dark, 14);
  }
  if (kind !== 'stock') {
    buildRim(mesh, kind, rim, detail);
    return mesh.finish();
  }
  // Wenige Speichen sind breit, viele stehen paarweise
  const width = Math.min(0.075, 0.36 / spokes);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * 2 * Math.PI + (spokes > 9 ? (i % 2 ? -0.13 : 0.13) : 0);
    const b = (i / spokes) * 2 * Math.PI + (spokes > 9 ? (i % 2 ? 0.02 : -0.02) : 0);
    mesh.beam([0.095, Math.sin(b) * 0.045, Math.cos(b) * 0.045], [0.105, Math.sin(a) * (rim - 0.007), Math.cos(a) * (rim - 0.007)], width, PART.rim);
  }
  return mesh.finish();
}

/** Der Flügel, den das Auto ab Werk hat. */
function buildOwnWing(mesh, { spec, back, crown, peak: top }, detail) {
  if (spec.extras === 'wing') {
    buildWing(mesh, 1.17, back + 0.04, 0.86, 1, 0.05, detail);
    for (const side of [-1, 1]) {
      mesh.box(side * 0.86, 1.07, back + 0.19, [0.02, 0.14, 0.3], 0, PART.wing);
      mesh.box(side * 0.52, 0.95, back + 0.2, [0.03, 0.23, 0.13], 0, PART.plastic);
    }
  } else if (spec.extras === 'blade') {
    buildWing(mesh, crown(back + 0.1) + 0.1, back + 0.02, 0.76, 0.8, 0.04, detail);
    for (const side of [-1, 1]) mesh.box(side * 0.7, crown(back + 0.1) - 0.04, back + 0.12, [0.05, 0.15, 0.16], 0, PART.wing);
  } else if (spec.extras === 'lip') buildWing(mesh, top - 0.09, -1.62, 0.5, 0.9, 0.03, detail);
  else if (spec.extras === 'duck') buildWing(mesh, crown(back + 0.1) + 0.015, back - 0.04, 0.7, 0.8, 0.06, detail);
  else if (spec.extras === 'rails') buildWing(mesh, top - 0.07, back + 0.22, 0.56, 0.9, 0.02, detail);
}

function buildExtras(mesh, spec, detail, look) {
  const tools = shapeTools(spec);
  const { back, nose, half, floor, belt, crown, sill, peak: top } = tools;
  if (look.spoiler === 'stock') buildOwnWing(mesh, tools, detail);
  else buildSpoiler(mesh, tools, look.spoiler, detail);
  buildHood(mesh, tools, look.hood, detail);
  buildKit(mesh, tools, look, pipesOf(spec, look.exhaust), detail);
  if (spec.extras === 'rails') {
    for (const side of [-1, 1]) mesh.beam([side * 0.5, top + 0.035, -1.75], [side * 0.5, top + 0.035, 0], 0.035, PART.metal);
  } else if (spec.extras === 'vents' && detail < 2 && look.hood !== 'vents') {
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) mesh.box(side * 0.36, crown(1.1 + i * 0.13) - 0.004, 1.1 + i * 0.13, [0.26, 0.016, 0.045], side * 0.2, PART.plastic);
  }
  if (detail === 2) return;
  const mirrorZ = spec.glass[4] + (spec.glass[5] - spec.glass[4]) * 0.24;
  for (const side of [-1, 1]) {
    const edge = sill(mirrorZ);
    mesh.box(side * (edge + 0.16), belt(mirrorZ) + 0.07, mirrorZ, [0.2, 0.12, 0.09], side * 0.15, PART.wing);
    mesh.box(side * (edge + 0.03), belt(mirrorZ) + 0.04, mirrorZ + 0.01, [0.12, 0.04, 0.05], 0, PART.plastic);
    if (look.kit !== 'stock') continue;
    // Schweller
    const { front, rear } = spec.wheels;
    mesh.box(side * (half(0) - 0.02), 0.13, (front + rear) / 2, [0.1, 0.08, front - rear - 0.95], 0, PART.plastic);
  }
  if (look.exhaust === 'stock') for (const [x, y] of spec.pipes) buildPipe(mesh, x, y, back - 0.1, detail);
  else buildPipes(mesh, tools, look.exhaust, detail);
  if (look.kit !== 'stock') return;
  // Diffusor und Frontlippe
  for (const x of detail === 0 ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.3, 0, 0.3]) mesh.box(x, 0.2, back + 0.12, [0.02, 0.17, 0.36], 0, PART.plastic);
  mesh.box(0, 0.17, back + 0.14, [half(back) * 1.8, 0.04, 0.3], 0, PART.plastic);
  mesh.box(0, floor(nose - 0.36) - 0.025, nose - 0.36, [half(nose - 0.2) * 1.62, 0.035, 0.42], 0, PART.plastic);
}

function buildPipe(mesh, x, y, z, detail) {
  const sides = detail === 0 ? 16 : 7;
  const rows = [[0, 0.032], [-0.005, 0.045], [0.24, 0.045]].map(([k, r]) => Array.from({ length: sides + 1 }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    return [x + Math.sin(a) * r, y + Math.cos(a) * r, z + k];
  }));
  mesh.grid(rows, rows.map((row) => row.map(() => [0, 0])), PART.metal);
}

export function buildCar(carId, detail = 0, look = STOCK) {
  const spec = specOf(carId, look);
  const { wheels } = spec;
  const mesh = new Mesh();
  buildBody(mesh, spec, DETAIL[detail]);
  buildCabin(mesh, spec, DETAIL[detail]);
  // Dunkler Kern, damit man durch die Radkästen nicht hindurchsieht
  const inside = wheels.x * 2 - 0.36;
  const low = Math.min(...spec.belt.map((k) => k[1]));
  mesh.box(0, 0.2, wheels.rear + 0.7, [inside, 0.6, 2.4], 0, PART.dark);
  mesh.box(0, 0.2, wheels.front - 0.08, [inside, Math.min(0.36, low - 0.12), 1.2], 0, PART.dark);
  buildExtras(mesh, spec, detail, look);
  if (detail < 2) return { body: mesh.finish(), wheel: buildWheel(wheels, detail, look.rims), shape: shapeOf(spec) };
  for (const { x, z } of carSpec(carId, look).wheels) {
    const R = wheels.radius;
    const y = R + (DROP[look.stance] ?? 0);              // das Netz sinkt mit, die Räder nicht
    tube(mesh, [[-0.1, R], [0.11, R], [0.12, R * 0.68]], PART.tyre, 9, [x, y, z], Math.sign(x));
    tube(mesh, [[0.115, R * 0.68], [0.1, 0.001]], PART.rim, 9, [x, y, z], Math.sign(x));
  }
  return { body: mesh.finish(), wheel: null, shape: shapeOf(spec) };
}
