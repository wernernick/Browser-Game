// Rennspiel – Anbauteile des optischen Tunings (LOOKS in config.js), eigene Entwürfe.
// Alle Teile richten sich nach den Kurven aus model.js: ein neues Auto braucht hier nichts.
//
//   shapeTools(spec)                Flächen der Karosserie zum Ansetzen
//     top(x, z)                       Höhe der Oberseite, Dach oder Haube
//     flank(y, z)                     halbe Breite in dieser Höhe
//   buildSpoiler(mesh, tools, kind, detail)     lip, low, high, twin
//   buildKit(mesh, tools, look, detail)         sport, wide
//   buildHood(mesh, tools, kind, detail)        vents, scoop
//   pipesOf(spec, kind)             [{ x, y, w, h }]: Mitte und halbe Größe der Endrohre
//   buildPipes(mesh, tools, kind, detail)       twin, quad, center
//   buildRim(mesh, kind, rim, detail)           Speichen der gekauften Felgen, Außenseite +x
//   DROP, archLift(stance)          wie tief das Fahrwerk sitzt, wie weit der Radkasten mitgeht
//   buildWing, curve, tube, PART    gemeinsam mit model.js

export const PART = { body: 0, cabin: 1, plastic: 2, metal: 3, tyre: 4, rim: 5, dark: 6, wing: 7 };

/** So viele Meter sitzt die Karosserie tiefer; die Räder bleiben, wo sie sind. */
export const DROP = { stock: 0, low: 0.035, slammed: 0.07 };
/** Der Radkasten wandert ein Stück mit hoch, damit das Rad auch ganz tief nicht schleift. */
export const archLift = (stance) => (DROP[stance] ?? 0) * 0.58;
export const WIDER = 0.05;         // so weit stehen die Räder beim Breitbau weiter außen
const FLARE = 0.075;               // so weit steht die Verbreiterung vor

/** Kurve durch Stützpunkte [z, Wert], weich verbunden. */
export function curve(keys) {
  return (z) => {
    let i = 0;
    while (i < keys.length - 2 && z > keys[i + 1][0]) i++;
    const at = (k) => keys[Math.min(keys.length - 1, Math.max(0, k))];
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const span = c[0] - b[0];
    const t = Math.min(1, Math.max(0, (z - b[0]) / span));
    const m0 = ((c[1] - a[1]) / (c[0] - a[0] || 1)) * span;
    const m1 = ((d[1] - b[1]) / (d[0] - b[0] || 1)) * span;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1;
  };
}

/** Querliegende Röhre (Achse x) aus Ringen [x, Radius]; at verschiebt die Mitte. */
export function tube(mesh, rings, layer, sides, [ax, ay, az] = [0, 0, 0], turn = 1) {
  const rows = rings.map(([x, r]) => Array.from({ length: sides + 1 }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    return [ax + x * turn, ay + Math.sin(a) * r, az + Math.cos(a) * r];
  }));
  sheet(mesh, rows, layer, turn > 0);
}

/** Flügel quer über das Heck; die Enden hängen etwas und stehen um sweep weiter vorn. */
export function buildWing(mesh, y, z, width, chord, sweep, detail, thick = 1) {
  const cut = [[-0.02, 0], [0.06, 0.026], [0.17, 0.03], [0.27, 0.012], [0.17, 0.004], [0.06, 0], [-0.02, 0]];
  const xs = (detail === 0 ? [-1, -0.58, 0, 0.58, 1] : [-1, 0, 1]).map((k) => k * width);
  const rows = xs.map((x) => cut.map(([u, v]) => [x, y + v * thick - 0.02 * Math.abs(x), z + u * chord + sweep * Math.abs(x)]));
  sheet(mesh, rows, PART.wing, true);
}

const sheet = (mesh, rows, layer, flip = false) => mesh.grid(rows, rows.map((row) => row.map(() => [0, 0])), layer, { flip });
const steps = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const SIDES = [-1, 1];

/** Wert bei x auf einem Linienzug [[x, y], …] mit steigendem x. */
function along(points, x) {
  let i = 0;
  while (i < points.length - 2 && x > points[i + 1][0]) i++;
  const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
  return y0 + (y1 - y0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0 || 1)));
}

export function shapeTools(spec) {
  const [half, floor, belt, crown, roof, sill] = [spec.half, spec.floor, spec.belt, spec.crown, spec.roof, spec.sill].map(curve);
  const [back, nose] = [spec.half[0][0], spec.half.at(-1)[0]];
  const [cabinBack, cabinFront] = [spec.roof[0][0], spec.roof.at(-1)[0]];
  const peak = Math.max(...spec.roof.map((k) => k[1]));
  // Dieselben Punkte wie in buildBody und buildCabin
  function top(x, z) {
    const at = Math.abs(x);
    const w = half(z);
    const deck = along([[0, crown(z)], [w * 0.5, crown(z) - 0.005], [w * 0.84, belt(z) + 0.02], [w * 0.93, belt(z) - 0.015], [w * 0.985, belt(z) - 0.09]], at);
    if (z < cabinBack || z > cabinFront) return deck;
    const [s, y1, y0] = [sill(z), roof(z), Math.min(belt(z) - 0.04, roof(z) - 0.02)];
    if (at > s) return deck;
    const h = y1 - y0;
    const flat = s * (1 - 0.3 * Math.min(1, h / 0.38));
    return Math.max(deck, along([[0, y1 + 0.014], [flat * 0.4, y1 + 0.008], [flat * 0.75, y1 - 0.008], [flat * 0.93, y0 + h * 0.965],
      [flat + 0.01, y0 + h * 0.86], [(s + flat) / 2 + 0.012, y0 + h * 0.55], [s, y0]], at));
  }
  function flank(y, z) {
    const [w, y0, y1] = [half(z), floor(z), belt(z)];
    return along([[y0, w * 0.8], [y0 + 0.05, w * 0.95], [y0 + 0.16, w * 0.985], [y0 + (y1 - y0) * 0.52, w], [y1 - 0.09, w * 0.985], [y1 - 0.015, w * 0.93], [y1 + 0.02, w * 0.84]], y);
  }
  /** Vorderkante der Schnauze in dieser Entfernung von der Mitte. */
  function front(x) {
    let z = nose;
    while (z > nose - 0.9 && half(z) * 0.97 < Math.abs(x)) z -= 0.01;
    return z + 0.06 * Math.max(0, 1 - Math.abs(x) / half(nose));
  }
  // Steilheck: das Dach reicht fast bis ans Ende, der Spoiler sitzt auf der Dachkante
  const hatch = cabinBack - back < 0.12;
  const edge = hatch ? spec.roof.find((k) => k[1] > peak - 0.1)[0] : back;
  return { spec, half, floor, belt, crown, roof, sill, back, nose, peak, hatch, edge, top, flank, front };
}

// --- Spoiler ------------------------------------------------------------------------------

export function buildSpoiler(mesh, tools, kind, detail) {
  const { back, peak, hatch, edge, half, sill, top } = tools;
  const foot = hatch ? edge + 0.06 : back + 0.17;         // hier stehen die Stützen
  const wide = hatch ? sill(edge) * 0.72 : half(back + 0.15) * 0.93;
  const base = top(0, foot);
  const strut = (x, y, depth, thick = 0.028) => {
    for (const side of SIDES) {
      const low = Math.min(top(x, foot - depth / 2), top(x, foot + depth / 2)) - 0.02;
      mesh.box(side * x, low, foot, [thick, y - low + 0.008, depth], 0, PART.plastic);
    }
  };
  const plates = (y, z, w, h, depth) => {
    for (const side of SIDES) mesh.box(side * w, y, z, [0.018, h, depth], 0, PART.wing);
  };
  if (kind === 'lip') {
    // Abrisskante: wächst glatt aus der Fläche und steht hinten hoch
    const w = hatch ? wide * 0.98 : half(back + 0.05) * 0.84;
    const [from, to] = hatch ? [edge + 0.22, edge - 0.2] : [back + 0.27, back - 0.045];
    const rise = hatch ? 0.05 : 0.085;
    const level = top(0, hatch ? edge + 0.1 : back + 0.08);
    const xs = steps(-w, w, detail === 0 ? 14 : detail === 1 ? 8 : 4);
    const rows = xs.map((x) => {
      const end = 1 - 0.45 * Math.abs(x / w) ** 4;
      const drop = top(0, from) - top(x, from);
      const lid = steps(0, 1, detail === 0 ? 6 : 2).map((t) => {
        const z = from + (to - from) * t;
        return [x, Math.max(top(x, Math.max(z, hatch ? edge : back)) * (1 - t) + (level - drop) * t, 0) + rise * end * t ** 2 + 0.004, z];
      });
      const last = lid.at(-1);
      return [...lid, [x, last[1] - 0.022, to + 0.004], [x, (hatch ? Math.min(last[1] - 0.05, top(x, edge)) : top(x, back + 0.03)) - 0.03, (hatch ? edge : back) + 0.04]];
    });
    sheet(mesh, rows, PART.wing);
  } else if (kind === 'low') {
    const y = base + (hatch ? 0.075 : 0.1);
    const z = foot - (hatch ? 0.2 : 0.17);
    buildWing(mesh, y, z, wide, 1.15, 0, detail, 1.5);
    plates(y - 0.035, z + 0.14, wide, 0.085, 0.33);
    if (detail < 2) strut(wide * 0.55, y - 0.01, 0.12, 0.05);
  } else if (kind === 'high') {
    const y = hatch ? peak + 0.14 : Math.max(peak + 0.08, base + 0.37);
    const z = foot - (hatch ? 0.2 : 0.16);
    const w = hatch ? wide * 1.12 : wide * 1.02;
    buildWing(mesh, y, z, w, 1.25, 0, detail, 1.2);
    plates(y - 0.11, z + 0.16, w, 0.17, 0.36);
    if (detail < 2) strut(wide * 0.5, y, 0.13);
  } else if (kind === 'twin') {
    const low = base + (hatch ? 0.05 : 0.16);
    const [y, z] = [low + (hatch ? 0.13 : 0.17), foot - (hatch ? 0.18 : 0.15)];
    buildWing(mesh, low, z + 0.04, wide, 1.05, 0, detail);
    buildWing(mesh, y, z - 0.02, wide, 0.85, 0, detail);
    plates(low - 0.045, z + 0.13, wide, y - low + 0.09, 0.36);
    if (detail < 2) strut(wide * 0.5, low, 0.13);
  }
}

// --- Karosserie ----------------------------------------------------------------------------

/** Leiste entlang der Schnauze: Zug aus [x, z], von y0 bis y1, Dicke nach innen. */
function noseRing(tools, w, n, out) {
  return steps(-w, w, n).map((x) => [x, tools.front(x) + out]);
}

function buildSplitter(mesh, tools, detail) {
  const { nose, floor, half } = tools;
  const n = detail === 0 ? 20 : detail === 1 ? 10 : 4;
  const w = half(nose - 0.42);
  const y = floor(nose - 0.3) - 0.045;
  // Schwarze Platte, vorn über die Schnauze hinaus, darüber eine lackierte Lippe
  const ring = noseRing(tools, w, n, 0.075);
  sheet(mesh, ring.map(([x, z]) => [[x, y, nose - 0.6], [x, y, z], [x, y + 0.024, z], [x, y + 0.024, nose - 0.6]]), PART.plastic);
  if (detail === 2) return;
  const lip = noseRing(tools, w * 0.97, n, 0.02);
  sheet(mesh, lip.map(([x, z]) => [[x, y + 0.02, z + 0.012], [x, y + 0.055, z + 0.006], [x, y + 0.095, z - 0.03], [x, y + 0.095, z - 0.12]]), PART.wing);
  for (const side of SIDES) mesh.beam([side * w * 0.45, y + 0.02, tools.front(w * 0.45) + 0.055], [side * w * 0.45, y + 0.15, tools.front(w * 0.45) + 0.005], 0.012, PART.metal);
}

function buildSkirts(mesh, tools, out, detail) {
  const { spec: { wheels: { front, rear, radius } }, half, flank, floor } = tools;
  const [from, to] = [rear + radius + 0.09, front - radius - 0.09];
  const n = detail === 0 ? 10 : detail === 1 ? 5 : 1;
  for (const side of SIDES) {
    const rows = steps(from, to, n).map((z) => {
      const t = (z - from) / (to - from);
      const [w, y] = [half(z), floor(z)];
      const kick = out + 0.02 * (1 - t);                  // nach hinten breiter
      return [[flank(y + 0.17, z) - 0.012, y + 0.17], [w + kick * 0.8, y + 0.1], [w + kick, y + 0.045], [w + kick * 0.9, y - 0.02], [w - 0.12, y - 0.03]]
        .map(([x, v]) => [side * x, v, z]);
    });
    sheet(mesh, rows, PART.wing, side < 0);
    if (detail === 2) continue;
    // Enden schließen, darunter eine schwarze Klinge
    for (const [row, sign] of [[rows[0], -1], [rows.at(-1), 1]]) {
      const [a, , c, , e] = row;
      mesh.quad(side * sign > 0 ? [e, c, row[1], a] : [e, a, row[1], c], PART.wing, { normal: [0, 0, sign] });
    }
    mesh.box(side * (half((from + to) / 2) + out * 0.7), floor(0) - 0.045, (from + to) / 2, [0.12, 0.018, to - from], 0, PART.plastic);
    mesh.box(side * (half(from) + out + 0.012), floor(from) - 0.04, from + 0.1, [0.014, 0.13, 0.2], 0, PART.plastic);
  }
}

/** Heckschürze: Ecken in Wagenfarbe, dazwischen lange Finnen; Platz für die Rohre bleibt. */
function buildDiffuser(mesh, tools, pipes, detail) {
  const { back, half } = tools;
  const w = half(back) * 0.9;
  mesh.box(0, 0.14, back + 0.1, [w * 2, 0.022, 0.42], 0, PART.plastic);
  if (detail === 2) return;
  for (const side of SIDES) mesh.box(side * w, 0.14, back + 0.12, [0.03, 0.24, 0.4], side * -0.08, PART.wing);
  for (const x of detail === 0 ? [-0.52, -0.39, -0.26, -0.13, 0, 0.13, 0.26, 0.39, 0.52] : [-0.39, -0.13, 0.13, 0.39]) {
    if (pipes.some((p) => Math.abs(p.x - x) < p.w + 0.025)) continue;
    mesh.box(x, 0.15, back + 0.08, [0.014, 0.2, 0.4], 0, PART.plastic);
  }
}

/** Verbreiterung rund um einen Radausschnitt. Höhen über dem Belt enden dort. */
function buildFlare(mesh, tools, z0, y0, detail) {
  const { spec: { wheels: { radius } }, flank, belt, half } = tools;
  const cut = radius + 0.05;
  const n = detail === 0 ? 22 : detail === 1 ? 9 : 4;
  const dip = Math.asin((y0 - 0.17) / cut);
  const wide = half(z0);
  for (const side of SIDES) {
    const rows = steps(-dip, Math.PI + dip, n).map((a) => {
      const at = (r) => {
        const z = z0 + Math.cos(a) * r;
        const y = Math.min(y0 + Math.sin(a) * r, belt(z) + 0.012);
        return [flank(y, z), y, z];
      };
      const [skin, y2, z2] = at(cut + 0.1);
      const [mid, y1, z1] = at(cut + 0.05);
      const [, ya, za] = [0, y0 + Math.sin(a) * (cut - 0.004), z0 + Math.cos(a) * (cut - 0.004)];
      const crest = wide * 0.985 + FLARE;
      const ring = detail > 0 ? [[skin - 0.015, y2, z2], [crest, ya, za]]
        : [[skin - 0.015, y2, z2], [Math.max(mid, wide * 0.97) + FLARE * 0.5, y1, z1], [crest - 0.006, ya + Math.sin(a) * 0.014, za + Math.cos(a) * 0.014], [crest, ya, za]];
      return ring.map(([x, y, z]) => [side * x, y, z]);
    });
    sheet(mesh, rows, PART.wing, side > 0);
    // Innenseite des Randes
    sheet(mesh, rows.map((row) => [row.at(-1), [side * (wide - 0.14), row.at(-1)[1], row.at(-1)[2]]]), PART.plastic, side > 0);
    if (detail > 0) continue;
    // Schrauben auf dem Rand
    for (const a of steps(0.25, Math.PI - 0.25, 6)) {
      const [r, x] = [cut + 0.042, side * (wide * 0.985 + FLARE * 0.62)];
      const [y, z] = [y0 + Math.sin(a) * r, z0 + Math.cos(a) * r];
      if (y < belt(z) - 0.02) mesh.box(x, y - 0.006, z, [0.03, 0.013, 0.013], 0, PART.metal);
    }
  }
}

export function buildKit(mesh, tools, { kit, stance }, pipes, detail) {
  if (kit === 'stock') return;
  const { spec: { wheels } } = tools;
  buildSplitter(mesh, tools, detail);
  buildSkirts(mesh, tools, kit === 'wide' ? 0.055 : 0.02, detail);
  buildDiffuser(mesh, tools, pipes, detail);
  if (kit === 'wide') for (const z of [wheels.front, wheels.rear]) buildFlare(mesh, tools, z, wheels.radius + archLift(stance), detail);
}

// --- Motorhaube -------------------------------------------------------------------------------

/** Fläche, die der Haube folgt: lift(u, v) hebt sie, u quer und v längs von 0 bis 1. */
function patch(mesh, tools, [x0, x1], [z0, z1], [nx, nz], layer, lift) {
  const rows = steps(0, 1, nz).map((v) => steps(0, 1, nx).map((u) => {
    const [x, z] = [x0 + (x1 - x0) * u, z0 + (z1 - z0) * v];
    return [x, tools.top(x, z) + lift(u, v), z];
  }));
  sheet(mesh, rows, layer);
}

export function buildHood(mesh, tools, kind, detail) {
  const { spec, nose } = tools;
  const [from, to] = [spec.roof.at(-1)[0] + 0.06, nose - 0.44];
  const middle = (from + to) / 2;
  if (kind === 'vents' && detail < 2) {
    // Zwei lange Schächte mit schräg stehenden Lamellen
    const reach = Math.min(0.3, (to - from) / 2 - 0.02);
    for (const side of SIDES) {
      const xs = side > 0 ? [0.2, 0.46] : [-0.46, -0.2];
      patch(mesh, tools, xs, [middle - reach, middle + reach], [3, 6], PART.dark, () => 0.006);
      const n = detail === 0 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const z = middle - reach + ((2 * reach) / n) * (i + 0.14);
        patch(mesh, tools, xs, [z, z + ((2 * reach) / n) * 0.58], [2, 1], PART.wing, (u, v) => 0.009 + 0.03 * v);
      }
      for (const x of xs) mesh.beam([x, tools.top(x, middle - reach) + 0.008, middle - reach], [x, tools.top(x, middle + reach) + 0.008, middle + reach], 0.026, PART.plastic);
    }
  } else if (kind === 'scoop') {
    // Hutze: vorn offen, läuft nach hinten in die Haube aus
    const [w, long] = [0.19, Math.min(0.62, to - from)];
    const [z0, z1] = [middle - long / 2, middle + long / 2];
    const high = (u) => 0.095 * (1 - Math.abs(2 * u - 1) ** 5);
    const n = detail === 0 ? [14, 8] : detail === 1 ? [6, 3] : [4, 1];
    patch(mesh, tools, [-w, w], [z0, z1], n, PART.wing, (u, v) => high(u) * v ** 0.7 * (1 + 0.1 * v) - 0.004);
    const y = tools.top(0, z1);
    const face = steps(0, 1, n[0]).map((u) => [-w + 2 * w * u, tools.top(-w + 2 * w * u, z1) + high(u) * 1.1 - 0.004]);
    sheet(mesh, [face.map(([x, v]) => [x, v, z1]), face.map(([x, v]) => [x * 0.88, y + 0.008 + Math.max(0, v - y - 0.008) * 0.8, z1 + 0.002])], PART.wing);
    sheet(mesh, [face.map(([x, v]) => [x * 0.88, y + 0.008 + Math.max(0, v - y - 0.008) * 0.8, z1 + 0.003]), face.map(([x]) => [x * 0.88, y + 0.004, z1 + 0.003])], PART.dark);
  }
}

// --- Auspuff ----------------------------------------------------------------------------------

export function pipesOf(spec, kind) {
  const [[x0, y]] = spec.pipes;
  if (kind === 'twin') {
    const x = Math.sign(x0) * Math.min(0.5, Math.max(0.36, Math.abs(x0)));
    return [-0.066, 0.066].map((k) => ({ x: x + k, y, w: 0.058, h: 0.058 }));
  }
  if (kind === 'quad') return SIDES.flatMap((side) => [0.35, 0.51].map((x) => ({ x: side * x, y: y + (x > 0.4 ? 0.014 : 0), w: 0.068, h: 0.068 })));
  if (kind === 'center') return [{ x: 0, y: y - 0.01, w: 0.15, h: 0.062 }];
  return spec.pipes.map(([x, v]) => ({ x, y: v, w: 0.045, h: 0.045 }));
}

/** Gekaufte Rohre: dicker als ab Werk, mit poliertem Rand, dunklem Inneren und Blende. */
export function buildPipes(mesh, tools, kind, detail) {
  const { spec, back } = tools;
  const sides = detail === 0 ? 24 : 7;
  const pipes = pipesOf(spec, kind);
  for (const { x, y, w, h } of pipes) {
    const z = back - 0.135;
    // Das breite Mittelrohr ist ein Rechteck mit runden Ecken
    const flat = w > h * 1.5 ? 0.5 : 1;
    const ring = (k, depth, tilt = 0) => Array.from({ length: sides + 1 }, (_, i) => {
      const a = (i / sides) * 2 * Math.PI;
      const [s, c] = [Math.sin(a), Math.cos(a)].map((v) => Math.sign(v) * Math.abs(v) ** flat);
      return [x + s * (w - k), y + c * (h - k), z + depth + tilt * (c + 1)];
    });
    // Schräg angeschnitten, oben weiter hinten
    const wall = [ring(0.011, 0.004, -0.012), ring(0, 0.006, -0.012), ring(0, 0.3)];
    if (detail === 0) wall.splice(0, 1, ring(0.012, 0.09), wall[0], ring(0.004, -0.004, -0.012));
    sheet(mesh, wall, PART.metal);
    sheet(mesh, [ring(Math.min(w, h) * 0.98, 0.085), ring(0.011, detail === 0 ? 0.085 : 0.01)], PART.dark);
  }
  // Blende um die Gruppen
  const groups = kind === 'quad' ? SIDES.map((side) => side * 0.43) : kind === 'twin' ? [(pipes[0].x + pipes[1].x) / 2] : [0];
  const wide = { center: 0.37, twin: 0.31, quad: 0.35 }[kind];
  for (const x of groups) mesh.box(x, pipes[0].y - 0.078, back - 0.015, [wide, 0.166, 0.14], 0, PART.plastic);
}

// --- Felgen --------------------------------------------------------------------------------------

/** Flaches Stück der Felge: Umriss aus Paaren [Winkel, Radius], vorn bei x, Dicke nach innen (0: nur vorn). */
function plate(mesh, outline, x, thick, layer = PART.rim) {
  const front = outline.map(([a, r, dx = 0]) => [x + dx, Math.sin(a) * r, Math.cos(a) * r]);
  const [my, mz] = [1, 2].map((k) => front.reduce((sum, p) => sum + p[k], 0) / front.length);
  for (let i = 1; i < front.length - 2; i += 2) {
    mesh.quad([front[0], front[i], front[i + 1], front[i + 2]], layer, { normal: [1, 0, 0] });
  }
  if (thick > 0) front.forEach((p, i) => {
    const q = front[(i + 1) % front.length];
    let n = [0, q[2] - p[2], p[1] - q[1]];
    const length = Math.hypot(...n) || 1;
    if (n[1] * ((p[1] + q[1]) / 2 - my) + n[2] * ((p[2] + q[2]) / 2 - mz) < 0) n = n.map((v) => -v);
    mesh.quad([p, q, [q[0] - thick, q[1], q[2]], [p[0] - thick, p[1], p[2]]], layer, { normal: n.map((v) => v / length) });
  });
}

/** Speichen zwischen Nabe und Felgenrand rim. Mittlere Netze lassen die Feinheiten weg. */
export function buildRim(mesh, kind, rim, detail) {
  const fine = detail === 0;
  const turn = 2 * Math.PI;
  const edge = rim - 0.004;
  const deep = (v) => (fine ? v : 0);
  const around = (n, paint) => { for (let i = 0; i < n; i++) paint((i / n) * turn, i); };
  if (kind === 'star') {
    // Fünf breite, flache Zacken
    around(5, (a) => {
      plate(mesh, [[a - 0.62, 0.05], [a - 0.2, edge], [a + 0.2, edge], [a + 0.62, 0.05]], 0.112, deep(0.035));
      if (fine) plate(mesh, [[a - 0.12, 0.09], [a - 0.05, edge - 0.03], [a + 0.05, edge - 0.03], [a + 0.12, 0.09]], 0.1135, 0.002, PART.dark);
    });
  } else if (kind === 'fork') {
    // Fünf Speichen, die sich zum Rand hin gabeln
    around(5, (a) => {
      const knee = rim * 0.5;
      plate(mesh, [[a - 0.38, 0.045], [a - 0.13, knee], [a + 0.13, knee], [a + 0.38, 0.045]], 0.112, deep(0.03));
      for (const side of SIDES) plate(mesh, [[a - 0.1 * (side < 0 ? 1.3 : 0), knee * 0.96], [a + side * 0.3 - 0.065, edge], [a + side * 0.3 + 0.065, edge], [a + 0.1 * (side > 0 ? 1.3 : 0), knee * 0.96]], 0.111, deep(0.03));
    });
  } else if (kind === 'mesh') {
    // Zwei Kränze gegenläufiger Stege, die sich kreuzen
    const n = fine ? 12 : 8;
    around(n, (a) => {
      for (const side of SIDES) {
        const [x, b] = [0.1 + side * 0.004, a + side * 0.55];
        if (fine) mesh.beam([x, Math.sin(a) * 0.05, Math.cos(a) * 0.05], [x, Math.sin(b) * edge, Math.cos(b) * edge], 0.017, PART.rim);
        else plate(mesh, [[a - 0.2, 0.05], [b - 0.05, edge], [b + 0.05, edge], [a + 0.2, 0.05]], x, 0);
      }
    });
  } else if (kind === 'blade') {
    // Turbine: geschwungene Schaufeln, jede liegt an einer Kante tiefer
    const n = fine ? 14 : 8;
    around(n, (a) => {
      const w = (turn / n) * 0.7;
      const points = steps(0.055, edge, fine ? 4 : 2).map((r) => [r, a + 1.05 * (r / rim) ** 1.3]);
      const lay = (k, x) => points.map(([r, b]) => [x, Math.sin(b + w * k) * r, Math.cos(b + w * k) * r]);
      sheet(mesh, [lay(0, 0.116), lay(0.5, 0.108), lay(1, 0.082)], PART.rim);
      if (fine) sheet(mesh, [lay(0, 0.09), lay(0, 0.116)], PART.rim);
    });
  } else if (kind === 'dish') {
    // Tiefbett: breiter polierter Kegel nach innen, der Stern sitzt weit hinten
    const inner = rim * 0.74;
    tube(mesh, [[0.116, rim - 0.003], [0.03, inner + 0.004], [0.02, inner]], PART.metal, fine ? 36 : 14);
    around(6, (a) => plate(mesh, [[a - 0.5, 0.045], [a - 0.24, inner], [a + 0.24, inner], [a + 0.5, 0.045]], 0.04, deep(0.03)));
    if (fine) around(18, (a) => mesh.box(0.034, Math.sin(a) * (inner - 0.012) - 0.004, Math.cos(a) * (inner - 0.012), [0.018, 0.009, 0.009], 0, PART.metal));
  }
}
