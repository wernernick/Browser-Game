// Rennspiel – eine Strecke als Kurve. Nur Rechnung: kein DOM, kein WebGL.
// Einheiten: Meter. x und z liegen am Boden, y zeigt nach oben. Richtung 0 = +z, wachsend zu +x.
// Quer zur Strecke: side > 0 liegt links in Fahrtrichtung (Richtung +x bei Richtung 0).
//
// Verlauf (Paket 3): { points: [[x, z, y], …], start?, zones: [{ to, name }] }. Punkte in
// Fahrtrichtung, geschlossen, der letzte verbindet sich mit dem ersten; y darf fehlen (0).
// start: Anteil der Runde ab dem ersten Punkt (0 bis 1), an dem die Startlinie liegt. Alles
// andere zählt ab der Startlinie, auch zones[].to. Vor der Linie braucht die Aufstellung
// GRID_LENGTH Meter (race.js) ohne enge Kurve.

export const ROAD = { half: 9, barrier: 9.7, limit: 8.5, step: 2 };

/** Teststrecke des Prototyps, Grundlage der „Kairunde“. */
export const TEST_SHAPE = {
  points: [
    [0, 0, 6.7], [0, 208, 7.7], [7, 416, 1.5], [78, 559, -3.9], [221, 592, -7.2], [351, 520, -9.9],
    [397, 377, -8.2], [501, 280, -1.5], [650, 293, 3.6], [767, 208, 4.6], [774, 52, 5.9], [676, -65, 9.8],
    [520, -91, 8.8], [390, -39, 2.2], [267, -85, -4.2], [208, -208, -7.2], [91, -260, -8.4], [10, -163, -2.2],
  ],
  zones: [
    { to: 0.16, name: 'city' }, { to: 0.34, name: 'harbour' }, { to: 0.5, name: 'park' },
    { to: 0.72, name: 'works' }, { to: 0.86, name: 'park' }, { to: 1, name: 'city' },
  ],
};

const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
  + (3 * b - a - 3 * c + d) * t * t * t);

/** { length, count, samples: [{ x, y, z, dir, curve, slope }], zones } im Abstand von etwa ROAD.step. */
export function createTrack(shape = TEST_SHAPE) {
  const { points } = shape;
  const n = points.length;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]);
    for (let k = 0; k < 60; k++) dense.push([0, 1, 2].map((axis) => spline(a[axis] ?? 0, b[axis] ?? 0, c[axis] ?? 0, d[axis] ?? 0, k / 60)));
  }
  const lengths = [0];
  for (let i = 1; i <= dense.length; i++) {
    const [p, q] = [dense[i - 1], dense[i % dense.length]];
    lengths.push(lengths[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const total = lengths.at(-1);
  const count = Math.round(total / ROAD.step);
  const start = Math.round((((shape.start ?? 0) % 1) + 1) % 1 * count) % count;
  const even = [];
  for (let i = 0, k = 0; i < count; i++) {
    const s = (i / count) * total;
    while (lengths[k + 1] < s) k++;
    const t = (s - lengths[k]) / (lengths[k + 1] - lengths[k]);
    const [p, q] = [dense[k], dense[(k + 1) % dense.length]];
    even.push({ x: p[0] + (q[0] - p[0]) * t, y: p[2] + (q[2] - p[2]) * t, z: p[1] + (q[1] - p[1]) * t });
  }
  const samples = [...even.slice(start), ...even.slice(0, start)];
  const at = (i) => samples[(i + count) % count];
  samples.forEach((p, i) => { p.dir = Math.atan2(at(i + 1).x - at(i - 1).x, at(i + 1).z - at(i - 1).z); });
  samples.forEach((p, i) => {
    p.curve = wrapAngle(at(i + 3).dir - at(i - 3).dir) / (6 * ROAD.step);
    p.slope = (at(i + 2).y - at(i - 2).y) / (4 * ROAD.step);
  });
  return { length: total, count, samples, zones: shape.zones ?? TEST_SHAPE.zones };
}

/** Weg s auf 0 bis Rundenlänge bringen. */
export const wrapWay = (track, s) => ((s % track.length) + track.length) % track.length;

/** Vorzeichenbehafteter Abstand von a nach b auf dem kürzeren Weg. */
export const wayBetween = (track, a, b) => wrapWay(track, b - a + track.length / 2) - track.length / 2;

export const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Punkt neben der Strecke: s Meter nach dem Start, side Meter nach links. */
export function pointAt(track, s, side = 0) {
  const f = (((s / track.length) % 1) + 1) % 1 * track.count;
  const i = Math.floor(f);
  const t = f - i;
  const a = track.samples[i % track.count];
  const b = track.samples[(i + 1) % track.count];
  const dir = a.dir + wrapAngle(b.dir - a.dir) * t;
  const mix = (k) => a[k] + (b[k] - a[k]) * t;
  return {
    x: mix('x') + Math.cos(dir) * side, y: mix('y'), z: mix('z') - Math.sin(dir) * side,
    dir, curve: mix('curve'), slope: mix('slope'),
  };
}

/** Sucht von index aus die nächste Stelle der Strecke: { index, s, side }. */
export function locate(track, x, z, index = null) {
  const { samples, count } = track;
  let best = 0;
  let distance = Infinity;
  const from = index === null ? 0 : index - 12;
  const to = index === null ? count : index + 13;
  for (let k = from; k < to; k++) {
    const i = (k + count) % count;
    const d = (samples[i].x - x) ** 2 + (samples[i].z - z) ** 2;
    if (d < distance) [best, distance] = [i, d];
  }
  const p = samples[best];
  const dx = x - p.x;
  const dz = z - p.z;
  const along = dx * Math.sin(p.dir) + dz * Math.cos(p.dir);
  return {
    index: best,
    s: (((best / count) * track.length + along) % track.length + track.length) % track.length,
    side: dx * Math.cos(p.dir) - dz * Math.sin(p.dir),
  };
}
