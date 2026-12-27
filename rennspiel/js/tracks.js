// Rennspiel – Verläufe der sechs Strecken. Nur Daten und Rechnung: kein DOM, kein WebGL.
// Name, Gegend, Licht und rev stehen in TRACKS (config.js): bei jeder Änderung hier rev erhöhen.
//
//   SHAPES[id] = { points: [[x, z, y], …], start, zones: [{ to, name, sea? }] } für createTrack
//
// Neue Strecken sind als Ecken [x, z, Radius, Höhe] notiert, rounded() macht daraus die Punkte.
// zones: to zählt ab der Startlinie. name ist die Umgebung, sea die Seite mit offenem Wasser
// (1 links, -1 rechts in Fahrtrichtung).

import { TEST_SHAPE } from './track.js';

const SPACING = 12;                // Meter zwischen zwei Punkten
const SOFTEN = 6;                  // Durchgänge, die den Übergang von Gerade zu Bogen glätten

/** Rundet jede Ecke mit ihrem Radius ab und liefert gleichmäßig verteilte Punkte. */
function rounded(corners) {
  const n = corners.length;
  const path = [];
  corners.forEach(([x, z, radius, y], i) => {
    const [a, b] = [corners[(i + n - 1) % n], corners[(i + 1) % n]];
    const [before, after] = [a, b].map(([ox, oz]) => {
      const length = Math.hypot(ox - x, oz - z);
      return [(ox - x) / length, (oz - z) / length];
    });
    const open = Math.acos(Math.min(1, Math.max(-1, before[0] * after[0] + before[1] * after[1])));
    const reach = radius / Math.tan(open / 2);
    const middle = radius / Math.sin(open / 2);
    const size = Math.hypot(before[0] + after[0], before[1] + after[1]);
    const cx = x + ((before[0] + after[0]) / size) * middle;
    const cz = z + ((before[1] + after[1]) / size) * middle;
    const from = Math.atan2(x + before[0] * reach - cx, z + before[1] * reach - cz);
    const to = Math.atan2(x + after[0] * reach - cx, z + after[1] * reach - cz);
    const turn = to - from - 2 * Math.PI * Math.round((to - from) / (2 * Math.PI));
    const steps = Math.max(2, Math.ceil((Math.abs(turn) * radius) / 2));
    for (let k = 0; k <= steps; k++) {
      const angle = from + (turn * k) / steps;
      path.push([cx + Math.sin(angle) * radius, cz + Math.cos(angle) * radius, y]);
    }
  });
  let points = spread(path);
  for (let round = 0; round < SOFTEN; round++) points = soften(points, 0, 1);
  for (let round = 0; round < 40; round++) points = soften(points, 2, 2);
  return points;
}

/** Verteilt Punkte im Abstand SPACING entlang eines geschlossenen Zugs. */
function spread(path) {
  const ways = [0];
  path.forEach((p, i) => {
    const q = path[(i + 1) % path.length];
    ways.push(ways[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  });
  const count = Math.round(ways.at(-1) / SPACING);
  let k = 0;
  return Array.from({ length: count }, (_, i) => {
    const way = (i / count) * ways.at(-1);
    while (ways[k + 1] <= way) k++;
    const t = (way - ways[k]) / (ways[k + 1] - ways[k]);
    const [p, q] = [path[k], path[(k + 1) % path.length]];
    return p.map((v, axis) => v + (q[axis] - v) * t);
  });
}

/** Rückt die Werte der Achsen first bis last halb an die Mitte ihrer Nachbarn. */
const soften = (points, first, last) => points.map((p, i) => {
  const [a, b] = [points.at(i - 1), points[(i + 1) % points.length]];
  return p.map((v, axis) => (axis < first || axis > last ? v : (v + (a[axis] + b[axis]) / 2) / 2));
});

export const SHAPES = {
  kai: TEST_SHAPE,

  // Eng und verwinkelt zwischen Containern, flach
  docks: {
    points: rounded([
      [0, 0, 40, 2], [0, 555, 34, 2], [220, 555, 30, 2], [220, 310, 30, 1], [430, 310, 34, 1], [430, 625, 45, 2],
      [680, 625, 50, 3], [680, 150, 40, 3], [520, 20, 40, 2], [290, 100, 45, 1], [150, -100, 40, 2],
    ]),
    start: 0.07,
    zones: [{ to: 0.2, name: 'harbour', sea: -1 }, { to: 0.42, name: 'works' }, { to: 0.72, name: 'harbour', sea: -1 }, { to: 1, name: 'works' }],
  },

  // Krumme Gassen im Regen, ein Hügel in der Mitte
  altstadt: {
    points: rounded([
      [0, 0, 66, 10], [0, 455, 50, 14], [145, 600, 55, 22], [360, 565, 37, 29], [395, 395, 38, 34], [565, 350, 66, 34],
      [745, 480, 50, 26], [910, 385, 50, 19], [890, 170, 77, 12], [720, 70, 38, 7], [730, -110, 44, 2], [505, -180, 66, 0],
      [360, -50, 50, 2], [170, -130, 55, 7],
    ]),
    start: 0.06,
    zones: [{ to: 0.4, name: 'oldtown' }, { to: 0.55, name: 'park' }, { to: 1, name: 'oldtown' }],
  },

  // Lange Prachtstraße, dann enge Blocks
  neon: {
    points: rounded([
      [0, 0, 50, 0], [0, 860, 38, 5], [150, 860, 38, 5], [150, 600, 32, 3], [320, 600, 34, 3], [320, 800, 40, 4],
      [500, 800, 60, 5], [540, 430, 90, 2], [440, 220, 45, 0], [220, 270, 40, 0], [140, 40, 50, -1], [70, -90, 32, -1],
    ]),
    start: 0.05,
    zones: [{ to: 0.3, name: 'avenue' }, { to: 0.62, name: 'city' }, { to: 0.8, name: 'park' }, { to: 1, name: 'city' }],
  },

  // Schnell und weit; enge Ab- und Auffahrten unterbrechen das Vollgas
  tangente: {
    points: rounded([
      [0, 0, 200, 5], [0, 1100, 180, 18], [350, 1300, 170, 25], [650, 1050, 50, 14], [830, 1060, 50, 9],
      [980, 700, 220, 14], [820, 350, 60, 7], [960, 180, 55, 4], [800, -150, 160, 11], [350, -250, 200, 14],
    ]),
    start: 0.06,
    zones: [{ to: 0.36, name: 'highway' }, { to: 0.5, name: 'works' }, { to: 0.68, name: 'highway' }, { to: 0.8, name: 'park' }, { to: 1, name: 'highway' }],
  },

  // Auf und ab über dem Meer, mit Kehren
  klippe: {
    points: rounded([
      [0, 0, 88, 11], [45, 460, 66, 25], [220, 570, 37, 36], [265, 420, 35, 41], [395, 330, 44, 47], [515, 460, 50, 54],
      [460, 680, 66, 59], [615, 835, 99, 58], [860, 770, 66, 49], [880, 570, 44, 40], [760, 460, 44, 34], [815, 295, 66, 29],
      [970, 175, 77, 22], [900, -90, 99, 14], [615, -145, 44, 14], [515, 45, 40, 22], [365, 55, 44, 22], [265, -120, 66, 14],
    ]),
    start: 0.05,
    zones: [{ to: 0.12, name: 'coast', sea: -1 }, { to: 0.45, name: 'hills' }, { to: 0.62, name: 'coast', sea: -1 }, { to: 0.75, name: 'village' }, { to: 1, name: 'coast', sea: -1 }],
  },
};
