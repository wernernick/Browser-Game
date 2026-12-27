// Rennspiel (Prototyp) – die Teststrecke als Kurve. Nur Rechnung: kein DOM, kein WebGL.
// Einheiten: Meter. x und z liegen am Boden, y zeigt nach oben. Richtung 0 = +z, wachsend zu +x.
// Quer zur Strecke: side > 0 liegt links in Fahrtrichtung (Richtung +x bei Richtung 0).

export const ROAD = { half: 9, barrier: 9.7, limit: 8.5, step: 2 };

const SCALE = 1.3;
const POINTS = [
  [0, 0], [0, 160], [5, 320], [60, 430], [170, 455], [270, 400], [305, 290], [385, 215], [500, 225],
  [590, 160], [595, 40], [520, -50], [400, -70], [300, -30], [205, -65], [160, -160], [70, -200], [8, -125],
].map(([x, z]) => [x * SCALE, z * SCALE]);

const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
  + (3 * b - a - 3 * c + d) * t * t * t);

/** { length, count, samples: [{ x, y, z, dir, curve, slope }] } im Abstand von ROAD.step. */
export function createTrack() {
  const dense = [];
  const n = POINTS.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => POINTS[(i + k + n) % n]);
    for (let k = 0; k < 60; k++) dense.push([0, 1].map((axis) => spline(a[axis], b[axis], c[axis], d[axis], k / 60)));
  }
  const lengths = [0];
  for (let i = 1; i <= dense.length; i++) {
    const [p, q] = [dense[i - 1], dense[i % dense.length]];
    lengths.push(lengths[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const total = lengths.at(-1);
  const count = Math.round(total / ROAD.step);
  const samples = [];
  for (let i = 0, k = 0; i < count; i++) {
    const s = (i / count) * total;
    while (lengths[k + 1] < s) k++;
    const t = (s - lengths[k]) / (lengths[k + 1] - lengths[k]);
    const [p, q] = [dense[k], dense[(k + 1) % dense.length]];
    const turn = (2 * Math.PI * i) / count;
    const y = 7 * Math.sin(2 * turn + 0.6) + 3 * Math.sin(5 * turn + 2);
    samples.push({ x: p[0] + (q[0] - p[0]) * t, y, z: p[1] + (q[1] - p[1]) * t });
  }
  const at = (i) => samples[(i + count) % count];
  samples.forEach((p, i) => { p.dir = Math.atan2(at(i + 1).x - at(i - 1).x, at(i + 1).z - at(i - 1).z); });
  samples.forEach((p, i) => {
    p.curve = wrapAngle(at(i + 3).dir - at(i - 3).dir) / (6 * ROAD.step);
    p.slope = (at(i + 2).y - at(i - 2).y) / (4 * ROAD.step);
  });
  return { length: total, count, samples };
}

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
