// Rennspiel – Umgebung einer Strecke: Straße, Planken, Gelände, Meer, Bauten, Bäume, Laternen.
// Liefert fertige Netze je Streckenabschnitt; alles ist selbst entworfen.
//
//   createWorld(track, { light })   { road, solid, lamps, lampGap, light, ground(x, z) }
//     light: id aus LIGHTS. Nachts und bei Regen steckt das Licht der Laternen in den
//     Eckpunkten (hinter dem Komma der Schicht), dazu kommen erleuchtete Fassaden.
//
// Was neben der Straße steht, richtet sich nach track.zones: je Name ein Eintrag in ZONES.

import { pointAt, wayBetween } from './track.js';
import { Mesh, STRIDE } from './mesh.js';
import { LAYER, createRandom } from './textures.js';
import { lightOf } from './light.js';

const CHUNK = 90;                  // Meter Strecke je Netz
const CELL = 12;                   // Maschenweite des Geländes
const EDGE = 150;                  // so weit reicht das Gelände über die Strecke hinaus
const YELLOW = [1, 0.95, 0.85];
const SHORE = { from: 22, to: 86, deep: 5 };   // Abstand zur Straße, in dem das Ufer abfällt
/** Laternen: eine je Abstand gap, abwechselnd rechts und links. Der Shader rechnet genauso. */
const LAMP = { gap: 36, side: 7.6, height: 8.8, reach: 42 };

/**
 * step: Abstand der Bauplätze an der Straße, hills: Höhe des Geländes abseits, rail: Leitplanke
 * statt Mauer, ground: Farbe der Wiese oder 'paved', wires: Masten mit Leitungen, signs: Plakatwände, bridge: Brücken erlaubt.
 */
const ZONES = {
  harbour: { step: 19, hills: 5, ground: 'paved', wires: true, signs: true, bridge: true },
  works: { step: 19, hills: 5, wires: true, signs: true, bridge: true },
  city: { step: 19, hills: 5, signs: true, bridge: true },
  park: { step: 9, hills: 7, rail: true, wires: true },
  oldtown: { step: 9, hills: 4, ground: 'paved', edge: 'wall' },
  avenue: { step: 11, hills: 2, ground: 'paved', signs: true },
  highway: { step: 9, hills: 9, ground: [0.85, 1.02, 0.8], signs: true, bridge: true },
  hills: { step: 7, hills: 34, ground: [0.72, 0.95, 0.68], rail: true, edge: 'stone' },
  coast: { step: 9, hills: 26, ground: [1.12, 1.02, 0.82], rail: true, edge: 'stone' },
  village: { step: 12, hills: 14, ground: [1, 1.02, 0.8], edge: 'wall' },
};

/** Putz der Altstadt */
const WARM = [[1.1, 0.98, 0.8], [1.12, 0.82, 0.62], [0.98, 0.92, 0.86], [0.84, 0.92, 0.9], [1.12, 1.05, 0.95], [1.05, 0.72, 0.62]];
const PAINT = [[0.75, 0.24, 0.13], [0.16, 0.35, 0.5], [0.8, 0.5, 0.12], [0.24, 0.42, 0.3], [0.62, 0.6, 0.55], [0.45, 0.16, 0.16]];

export function createWorld(track, { light = 'evening' } = {}) {
  const random = createRandom(11);
  const dark = lightOf(light).lamps > 0;
  const lampCount = Math.max(2, 2 * Math.round(track.length / LAMP.gap / 2));
  const lampGap = track.length / lampCount;
  const lamps = [];
  const facade = (name) => LAYER[dark ? `${name}Night` : name];
  const { water, seaAt } = findSea();
  const count = Math.ceil(track.length / CHUNK);
  const chunks = Array.from({ length: count }, () => new Mesh());
  const roads = Array.from({ length: count }, () => new Mesh());
  const chunkAt = (s) => chunks[Math.floor((((s / track.length) % 1) + 1) % 1 * count) % count];
  const zoneAt = (s) => (track.zones.find((z) => (((s / track.length) % 1) + 1) % 1 < z.to) ?? track.zones.at(-1)).name;
  const between = (a, b) => a + (b - a) * random();
  const pick = (list) => list[Math.floor(random() * list.length)];
  const rail = (s) => ZONES[zoneAt(s)]?.rail === true;
  const wrap = (s) => ((s % track.length) + track.length) % track.length;
  const used = [];
  let churchAt = track.length * 0.05;
  let lighthouseAt = track.length * 0.03;

  buildRoad();
  const { ground, terrain } = buildTerrain();
  buildSides();
  buildLamps();
  buildWires();
  buildBuildings();
  buildBridges();
  buildGantry();
  const sea = water === null ? [] : buildSea();
  const built = [...chunks, ...terrain].filter((m) => m.index.length > 0);
  if (dark) built.forEach(lightUp);
  return {
    road: roads.map((m) => m.finish()),
    solid: [...built, ...sea].map((m) => m.finish()),
    lamps, lampGap, light, ground,
  };

  // --- Meer und Licht -------------------------------------------------------------------

  /** Wasserstand knapp unter dem tiefsten Punkt der Küste und wie sehr (x, z) auf der Seeseite liegt. */
  function findSea() {
    const spots = track.samples.map((p, i) => {
      const zone = track.zones.find((z) => i / track.count < z.to) ?? track.zones.at(-1);
      return zone.sea ? { ...p, sea: zone.sea } : null;
    });
    const low = Math.min(...spots.filter(Boolean).map((p) => p.y));
    return {
      water: low < Infinity ? low - 3.2 : null,
      seaAt(index, x, z) {
        const p = spots[index];
        return p ? ((x - p.x) * Math.cos(p.dir) - (z - p.z) * Math.sin(p.dir)) * p.sea : 0;
      },
    };
  }

  function nearestSample(x, z, step = 4) {
    let [best, distance] = [0, Infinity];
    for (let k = 0; k < track.count; k += step) {
      const d = (track.samples[k].x - x) ** 2 + (track.samples[k].z - z) ** 2;
      if (d < distance) [best, distance] = [k, d];
    }
    return best;
  }

  function buildSea() {
    const cell = 160;
    const xs = track.samples.map((p) => p.x);
    const zs = track.samples.map((p) => p.z);
    const mesh = new Mesh();
    for (let x = Math.min(...xs) - 1440; x < Math.max(...xs) + 1440; x += cell) {
      for (let z = Math.min(...zs) - 1440; z < Math.max(...zs) + 1440; z += cell) {
        const wet = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]].some(([u, v]) => {
          const [px, pz] = [x + u * cell, z + v * cell];
          return seaAt(nearestSample(px, pz, 12), px, pz) > SHORE.from;
        });
        if (!wet) continue;
        mesh.quad([[x, water, z + cell], [x + cell, water, z + cell], [x + cell, water, z], [x, water, z]], LAYER.water);
      }
    }
    return [mesh];
  }

  /** Schreibt das Licht der nahen Laternen in die Eckpunkte. */
  function lightUp(mesh) {
    const { data } = mesh;
    const edge = (axis) => {
      let [a, b] = [Infinity, -Infinity];
      for (let i = axis; i < data.length; i += STRIDE) { a = Math.min(a, data[i]); b = Math.max(b, data[i]); }
      return [a - LAMP.reach, b + LAMP.reach];
    };
    const [x, z] = [edge(0), edge(2)];
    const near = lamps.filter((l) => l.x > x[0] && l.x < x[1] && l.z > z[0] && l.z < z[1]);
    if (near.length === 0) return;
    for (let i = 0; i < data.length; i += STRIDE) {
      let sum = 0;
      for (const l of near) {
        const [dx, dy, dz] = [l.x - data[i], l.y - data[i + 1], l.z - data[i + 2]];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > LAMP.reach ** 2) continue;
        const face = (dx * data[i + 3] + dy * data[i + 4] + dz * data[i + 5]) / Math.sqrt(d2 + 0.01);
        const k = 1 + d2 / 80;
        sum += (0.25 + 0.75 * Math.max(0, face)) * 1.6 / (k * Math.sqrt(k));
      }
      data[i + STRIDE - 1] += Math.min(0.97, sum);
    }
  }

  // --- Straße und Rand ----------------------------------------------------------------

  /** Zieht ein Band aus Punkten [quer, Höhe] an der Strecke entlang. */
  function ribbon(target, s0, s1, profile, layer, { step = 4, tile = 4, color = [1, 1, 1] } = {}) {
    const n = Math.max(1, Math.round((s1 - s0) / step));
    for (let k = 0; k < profile.length - 1; k++) {
      const [a, b] = [profile[k], profile[k + 1]];
      const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const mesh = target;
      const base = mesh.count;
      for (let i = 0; i <= n; i++) {
        const s = s0 + ((s1 - s0) * i) / n;
        const p = pointAt(track, s, a[0]);
        const q = pointAt(track, s, b[0]);
        const c = Math.cos(p.dir);
        const d = Math.sin(p.dir);
        const [u, v] = [(b[0] - a[0]) / width, (b[1] - a[1]) / width];
        const normal = [-v * c, u, v * d];
        mesh.vertex([p.x, p.y + a[1], p.z], normal, layer < 0 ? [a[0], s] : [s / tile, 0], color, Math.max(0, layer));
        mesh.vertex([q.x, q.y + b[1], q.z], normal, layer < 0 ? [b[0], s] : [s / tile, width / tile], color, Math.max(0, layer));
        if (i === n) continue;
        const j = base + i * 2;
        mesh.index.push(j, j + 2, j + 3, j, j + 3, j + 1);
      }
    }
  }

  function buildRoad() {
    const size = track.length / count;
    for (let i = 0; i < count; i++) {
      // Von rechts nach links, damit die Oberseite nach oben zeigt; uv sind hier Meter.
      ribbon(roads[i], i * size, (i + 1) * size, [[-9.4, 0], [0, 0.05], [9.4, 0]], -1, { step: 3 });
    }
  }

  function buildSides() {
    const size = track.length / count;
    for (let i = 0; i < count; i++) {
      const [s0, s1] = [i * size, (i + 1) * size];
      const steel = rail(s0 + size / 2);
      const edge = ZONES[zoneAt(s0 + size / 2)]?.edge;
      for (const side of [-1, 1]) {
        const strip = (points, layer, options) => ribbon(chunks[i], s0, s1,
          (side > 0 ? points : [...points].reverse()).map(([x, y]) => [x * side, y]), layer, options);
        strip([[9.1, 0], [9.2, 0.14], [14, 0.16], [15.5, -1.2]], LAYER.concrete, { color: [0.8, 0.78, 0.76] });
        if (edge) strip([[15.5, -1.2], [19, -5.5]], LAYER.stone, { tile: 7 });
        if (steel) {
          strip([[9.75, 0.45], [9.68, 0.55], [9.75, 0.65], [9.68, 0.75], [9.75, 0.85], [9.95, 0.85], [9.95, 0.45]], LAYER.steel, { tile: 8 });
          for (let s = s0; s < s1 - 1; s += 6) {
            const p = pointAt(track, s, 9.9 * side);
            chunks[i].box(p.x, p.y, p.z, [0.12, 0.8, 0.12], p.dir, LAYER.steel);
          }
        } else {
          strip([[9.55, 0], [9.62, 0.3], [9.8, 0.95], [10, 0.95], [10.2, 0]], edge === 'wall' ? LAYER.wall : LAYER.concrete, { tile: 3, color: [1.1, 1.05, 0.98] });
        }
      }
    }
    // Richtungstafeln außen in den Kurven
    for (let s = 0; s < track.length; s += 9) {
      const p = pointAt(track, s);
      if (Math.abs(p.curve) < 0.0085) continue;
      const out = -Math.sign(p.curve);
      const q = pointAt(track, s, out * 10.4);
      const angle = p.dir + Math.PI - out * 0.5;
      const [c, d] = [Math.cos(angle), Math.sin(angle)];
      const at = (u, y) => [q.x + u * c, q.y + y, q.z - u * d];
      const uv = out > 0 ? [[1, 0], [0, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1], [0, 1]];
      const mesh = chunkAt(s);
      mesh.quad([at(-0.9, 1), at(0.9, 1), at(0.9, 2.3), at(-0.9, 2.3)], LAYER.chevron, { uv, color: [1.25, 1.2, 1.1] });
      mesh.beam(at(0, 0), at(0, 1.1), 0.12, LAYER.steel);
    }
  }

  function buildLamps() {
    for (let k = 0; k < lampCount; k++) {
      const s = (k + 0.5) * lampGap;
      const side = k % 2 ? 1 : -1;
      const foot = pointAt(track, s, side * 11.5);
      const head = pointAt(track, s, side * LAMP.side);
      const mesh = chunkAt(s);
      const grey = [0.5, 0.5, 0.5];
      mesh.cylinder(foot.x, foot.y, foot.z, 0.13, 0.07, 8.6, LAYER.steel, { sides: 6, color: grey, cap: false });
      mesh.beam([foot.x, foot.y + 8.5, foot.z], [head.x, foot.y + 9, head.z], 0.12, LAYER.steel, grey);
      mesh.box(head.x, foot.y + 8.86, head.z, [0.9, 0.1, 0.35], foot.dir, LAYER.steel, { color: grey });
      const glow = [1.5, 1.5, 1.5];
      mesh.box(head.x, foot.y + 8.8, head.z, [0.7, 0.07, 0.26], foot.dir, LAYER.lamp, { color: glow });
      if (dark) {
        // Unterseite, die leuchtet und sich in der Straße spiegelt
        const [c, d] = [Math.cos(foot.dir), Math.sin(foot.dir)];
        const at = (u, v) => [head.x + u * c + v * d, foot.y + 8.79, head.z - u * d + v * c];
        mesh.quad([at(-0.5, -0.35), at(0.5, -0.35), at(0.5, 0.35), at(-0.5, 0.35)], LAYER.lamp, { color: glow });
      }
      lamps.push({ x: head.x, y: foot.y + LAMP.height, z: head.z, s });
    }
  }

  function buildWires() {
    let last = null;
    for (let s = 0; s < track.length; s += 45) {
      if (!ZONES[zoneAt(s)]?.wires || seaSide(s) === 1) { last = null; continue; }
      const p = pointAt(track, s, 17);
      const y = p.y - 1.5;
      const mesh = chunkAt(s);
      const [c, d] = [Math.cos(p.dir), Math.sin(p.dir)];
      const wood = [0.55, 0.42, 0.32];
      mesh.cylinder(p.x, y, p.z, 0.2, 0.14, 12, LAYER.concrete, { sides: 6, color: wood, cap: false });
      mesh.beam([p.x - c * 1.4, y + 11, p.z + d * 1.4], [p.x + c * 1.4, y + 11, p.z - d * 1.4], 0.18, LAYER.concrete, wood);
      const ends = [-1.3, 0, 1.3].map((u) => [p.x + c * u, y + 11.15, p.z - d * u]);
      if (last) {
        ends.forEach((end, i) => {
          let from = last[i];
          for (let k = 1; k <= 5; k++) {
            const t = k / 5;
            const to = [0, 1, 2].map((a) => last[i][a] + (end[a] - last[i][a]) * t);
            to[1] -= 1.4 * 4 * t * (1 - t);
            mesh.beam(from, to, 0.045, LAYER.steel, [0.15, 0.15, 0.15]);
            from = to;
          }
        });
      }
      last = ends;
    }
  }

  // --- Gelände --------------------------------------------------------------------------

  function buildTerrain() {
    const xs = track.samples.map((p) => p.x);
    const zs = track.samples.map((p) => p.z);
    const [x0, z0] = [Math.min(...xs) - EDGE, Math.min(...zs) - EDGE];
    const nx = Math.ceil((Math.max(...xs) + EDGE - x0) / CELL);
    const nz = Math.ceil((Math.max(...zs) + EDGE - z0) / CELL);
    const wild = track.samples.map((_, k) => ZONES[zoneAt((k / track.count) * track.length)]?.hills ?? 5);
    const heights = [];
    const tints = [];
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, z] = [x0 + i * CELL, z0 + j * CELL];
        let [sum, weights, rough, nearest, index, most] = [0, 0, 0, Infinity, 0, Infinity];
        for (let k = 0; k < track.count; k += 5) {
          const p = track.samples[k];
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < nearest) [nearest, index] = [d, k];
          // Nirgends höher als die Straße, sonst ragt das Gras hinein
          if (d < 34) most = Math.min(most, p.y - 0.7 + 0.1 * Math.max(0, d - 14));
          const w = 1 / (d * d * d * d + 1);
          sum += p.y * w;
          rough += wild[k] * w;
          weights += w;
        }
        const far = Math.min(1, Math.max(0, (nearest - 45) / 120));
        const amount = rough / weights;
        const rise = Math.min(1, Math.max(0, (nearest - 22) / 110));
        const waves = Math.sin(x * 0.021) * Math.cos(z * 0.017);
        let h = sum / weights - 0.75 + far * 6 * waves + far * far * 5;
        if (amount > 8) h += (amount - 5) * rise * rise * (3 - 2 * rise) * (0.62 + 0.38 * Math.sin(x * 0.034 + 1) * Math.sin(z * 0.029));
        h = Math.min(h, most);
        const out = water === null ? 0 : seaAt(index, x, z);
        const t = Math.min(1, Math.max(0, (out - SHORE.from) / (SHORE.to - SHORE.from)));
        if (t > 0) h += (water - SHORE.deep - h) * t * t * (3 - 2 * t);
        heights.push(h);
        tints.push(ZONES[zoneAt((index / track.count) * track.length)]?.ground);
      }
    }
    const height = (i, j) => heights[Math.min(nz, Math.max(0, j)) * (nx + 1) + Math.min(nx, Math.max(0, i))];
    const block = 14;
    const meshes = [];
    for (let bj = 0; bj < nz; bj += block) {
      for (let bi = 0; bi < nx; bi += block) {
        const mesh = new Mesh();
        const w = Math.min(block, nx - bi);
        const h = Math.min(block, nz - bj);
        for (let j = 0; j <= h; j++) {
          for (let i = 0; i <= w; i++) {
            const [gi, gj] = [bi + i, bj + j];
            const n = [height(gi - 1, gj) - height(gi + 1, gj), 2 * CELL, height(gi, gj - 1) - height(gi, gj + 1)];
            const length = Math.hypot(...n);
            const x = x0 + gi * CELL;
            const z = z0 + gj * CELL;
            const y = height(gi, gj);
            const tint = tints[gj * (nx + 1) + gi];
            const layer = n[1] / length < 0.86 ? LAYER.stone : tint === 'paved' ? LAYER.concrete : LAYER.grass;
            mesh.vertex([x, y, z], n.map((v) => v / length), layer === LAYER.stone ? [(x + z) / 16, (z - x) / 32 + y / 11] : [x / 9, z / 9],
              Array.isArray(tint) ? tint : tint === 'paved' ? [0.62, 0.6, 0.58] : [1, 1, 1], layer);
            if (i === w || j === h) continue;
            const a = j * (w + 1) + i;
            mesh.index.push(a, a + w + 1, a + w + 2, a, a + w + 2, a + 1);
          }
        }
        meshes.push(mesh);
      }
    }
    const groundAt = (x, z) => {
      const fx = (x - x0) / CELL;
      const fz = (z - z0) / CELL;
      const [i, j] = [Math.floor(fx), Math.floor(fz)];
      const [u, v] = [fx - i, fz - j];
      return (height(i, j) * (1 - u) + height(i + 1, j) * u) * (1 - v) + (height(i, j + 1) * (1 - u) + height(i + 1, j + 1) * u) * v;
    };
    return { ground: groundAt, terrain: meshes };
  }

  // --- Bauten ------------------------------------------------------------------------------

  /** Freier Platz neben der Strecke? Merkt ihn sich. */
  function claim(x, z, radius) {
    if (used.some((u) => Math.hypot(u.x - x, u.z - z) < u.radius + radius)) return false;
    for (let k = 0; k < track.count; k += 3) {
      const p = track.samples[k];
      if (Math.hypot(p.x - x, p.z - z) < radius + 14) return false;
    }
    used.push({ x, z, radius });
    return true;
  }

  /** Liegt bei s eine Seite am Wasser? 1 links, -1 rechts, 0 nein. */
  function seaSide(s) {
    const part = wrap(s) / track.length;
    return (track.zones.find((z) => part < z.to) ?? track.zones.at(-1)).sea ?? 0;
  }

  /** Trockener Boden bei (x, z)? */
  function dry(x, z) { return water === null || ground(x, z) > water + 1; }

  function buildBuildings() {
    for (const row of [0, 1]) {
      for (const side of [-1, 1]) {
        for (let s = 6; s < track.length - 6; s += ZONES[zoneAt(s)]?.step ?? 19) {
          const zone = zoneAt(s);
          const p = pointAt(track, s, 0);
          const shore = seaSide(s) === side;
          const site = {
            s, side, row, shore, dir: p.dir, inward: p.dir + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
            /** Bauplatz mit dieser Tiefe hinter der Straße, null wenn belegt oder im Wasser. */
            place(depth, radius, { back = row ? 38 : 0, loose = 3 } = {}) {
              const q = pointAt(track, s, side * (15.5 + depth / 2 + back + random() * loose));
              return dry(q.x, q.z) && claim(q.x, q.z, radius) ? { x: q.x, z: q.z, y: ground(q.x, q.z) - 1 } : null;
            },
          };
          const mesh = chunkAt(s);
          if (shore) coastline(mesh, site, zone);
          else if (zone === 'park') tree(mesh, site);
          else if (zone === 'city') house(mesh, site.place, site.inward, row);
          else if (zone === 'harbour') harbour(mesh, site.place, p.dir, row);
          else if (zone === 'oldtown') oldtown(mesh, site);
          else if (zone === 'avenue') avenue(mesh, site);
          else if (zone === 'highway') highway(mesh, site);
          else if (zone === 'hills') hills(mesh, site);
          else if (zone === 'coast') coast(mesh, site);
          else if (zone === 'village') village(mesh, site);
          else works(mesh, site.place, p.dir, row);
        }
      }
    }
    const boards = ['signA', 'signC', 'signB', 'signD', 'signF', 'signE'];
    for (let s = 70, i = 0; s < track.length - 40; s += 255) {
      if (!ZONES[zoneAt(s)]?.signs) continue;
      const side = i % 2 ? -1 : 1;
      if (seaSide(s) !== side) billboard(s, side, LAYER[boards[i % boards.length]]);
      i += 1;
    }
  }

  /** Haus mit Satteldach, First quer zu dir (längs zur Straße). */
  function cottage(mesh, { x, y, z }, [w, h, d], dir, { layer, color, tile = [w / Math.max(1, Math.round(w / 4)) * 3, 9], roof = 0.42, tone = [1, 1, 1] }) {
    mesh.box(x, y, z, [w, h, d], dir, layer, { tile, color, shade: 0.7, top: LAYER.concrete });
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const at = (u, v, k) => [x + u * c + k * s, y + v, z - u * s + k * c];
    const [a, b, r] = [w / 2 + 0.15, d / 2 + 0.45, h + d * roof];
    const uv = [[0, 0], [w / 5, 0], [w / 5, d / 7], [0, d / 7]];
    mesh.quad([at(-a, h - 0.2, b), at(a, h - 0.2, b), at(a, r, 0), at(-a, r, 0)], LAYER.roof, { uv, color: tone });
    mesh.quad([at(a, h - 0.2, -b), at(-a, h - 0.2, -b), at(-a, r, 0), at(a, r, 0)], LAYER.roof, { uv, color: tone });
    for (const k of [1, -1]) {
      mesh.quad([at(a * k, h, b * k), at(a * k, h, -b * k), at(a * k, r, 0), at(a * k, r, 0)], LAYER.wall, { color, normal: [c * k, 0, -s * k], uv: [[0, 0], [2, 0], [1, 1], [1, 1]] });
    }
    return at;
  }

  function oldtown(mesh, { place, inward, row, s }) {
    const w = between(8.4, 10.6);
    const d = between(9, 12);
    if (row && random() < 0.55) return;
    const spot = place(d, w * 0.44, { back: row ? 24 : 0, loose: 0.8 });
    if (!spot) return;
    if (row && s > churchAt) {
      churchAt = Infinity;
      church(mesh, spot, inward);
      return;
    }
    const h = between(9, 14.5) + (row ? 5 : 0);
    const half = random() < 0.3 ? facade('brick') : facade('plaster');
    const at = cottage(mesh, spot, [w, h, d], inward, { layer: half, color: pick(WARM), tone: pick([[1, 1, 1], [0.8, 0.8, 0.84], [1.15, 0.95, 0.85]]) });
    if (random() < 0.5) mesh.box(...at(between(-3, 3), h + d * 0.2, -d * 0.16), [0.9, d * 0.3, 0.9], inward, LAYER.brick, { tile: [6, 6] });
    if (row === 0 && random() < 0.4) {
      // Markise über dem Laden
      const [u, y] = [w / 2 - 0.8, 3.9];
      mesh.quad([at(-u, y - 0.7, d / 2 + 1.3), at(u, y - 0.7, d / 2 + 1.3), at(u, y, d / 2), at(-u, y, d / 2)], LAYER.metal,
        { uv: [[0, 0], [3, 0], [3, 0.2], [0, 0.2]], color: pick([[1.2, 0.4, 0.3], [0.4, 0.8, 0.6], [1.2, 0.9, 0.4]]) });
    }
  }

  function church(mesh, spot, dir) {
    const { x, y, z } = spot;
    cottage(mesh, spot, [12, 13, 24], dir + Math.PI / 2, { layer: LAYER.wall, color: [1.05, 1, 0.9], tile: [5, 5], roof: 0.4 });
    mesh.box(x, y, z, [6.5, 31, 6.5], dir, LAYER.wall, { tile: [5, 5], color: [1.05, 1, 0.9], shade: 0.7 });
    mesh.box(x, y + 24, z, [4.2, 4, 6.7], dir, LAYER.lamp, { color: dark ? [0.22, 0.16, 0.08] : [0.02, 0.02, 0.02] });
    mesh.cylinder(x, y + 31, z, 4.4, 0.1, 13, LAYER.roof, { sides: 4, tile: [6, 6], color: [0.45, 0.68, 0.6], cap: false });
  }

  function avenue(mesh, { place, inward, row, s, side }) {
    if (row === 0) {
      const q = pointAt(track, s, side * 13);
      leafy(mesh, q.x, q.z, q.y, between(3.4, 4.2), between(1.8, 2.3), [0.85, 1, 0.55]);
    }
    const w = between(17, 21);
    const spot = place(18, w * 0.52, { loose: 1.5 });
    if (!spot) return;
    const h = row ? between(50, 105) : between(24, 62);
    const color = pick([[1, 1, 1], [0.8, 0.95, 1.15], [1.15, 1, 0.82], [0.75, 0.8, 0.85]]);
    const { x, y, z } = spot;
    mesh.box(x, y, z, [w, 6, 18], inward, LAYER.shops, { tile: [w / 2, 6], shade: 0.7, top: LAYER.concrete });
    mesh.box(x, y + 6, z, [w - 1, h, 17], inward, facade('glass'), { tile: [w - 1, 21], color, top: LAYER.concrete });
    mesh.box(x, y + 6 + h, z, [w - 5, between(3, 9), 12], inward, LAYER.steel, { color: [0.5, 0.52, 0.55] });
    if (row) return;
    const [c, d] = [Math.cos(inward), Math.sin(inward)];
    const at = (u, v, k) => [x + u * c + k * d, y + v, z - u * d + k * c];
    if (random() < 0.6) {
      const [u, layer] = [between(-3, 3), pick([LAYER.signD, LAYER.signF, LAYER.signA, LAYER.signE])];
      mesh.quad([at(u - 4, 8, 9.3), at(u + 4, 8, 9.3), at(u + 4, 13, 9.3), at(u - 4, 13, 9.3)], layer, { color: YELLOW });
    }
    // Lichtkante über den Läden
    mesh.box(...at(0, 6, 8.9), [w, 0.22, 0.3], inward, LAYER.lamp, { color: pick([[0.1, 0.55, 0.9], [0.9, 0.12, 0.5], [0.9, 0.5, 0.12]]).map((v) => v * (dark ? 0.8 : 0.25)) });
  }

  function highway(mesh, { place, inward, row, s, side, dir }) {
    const wall = Math.floor(s / 300) % 3 === (side > 0 ? 0 : 1);
    if (row === 0 && wall) {
      const q = pointAt(track, s, side * 15);
      const tint = Math.floor(s / 27) % 2 ? [0.5, 0.72, 0.7] : [0.75, 0.8, 0.78];
      mesh.box(q.x, q.y - 1, q.z, [0.3, 5.2, 9.3], dir, LAYER.metal, { tile: [4, 4], color: tint, shade: 0.7 });
      return;
    }
    if (row === 0) {
      const spot = place(random() * 14, 2.6);
      if (spot) leafy(mesh, spot.x, spot.z, spot.y + 1, between(2.5, 4.5), between(2.4, 3.8), pick([[0.95, 0.82, 0.8], [1.2, 0.9, 0.7], [0.75, 0.72, 0.8]]), LAYER.needles);
      return;
    }
    if (random() < 0.8) return;
    const spot = place(20, 15, { back: between(45, 80) });
    if (spot) mesh.box(spot.x, spot.y - 2, spot.z, [20, between(24, 70), 18], inward, facade(random() < 0.5 ? 'office' : 'glass'), { tile: [15, 13.5], color: [0.9, 0.92, 0.95], shade: 0.8, top: LAYER.concrete });
  }

  function hills(mesh, { place, row }) {
    const spot = place(random() * 16, 2.4, { back: row * 20 });
    if (!spot) return;
    if (random() < 0.14) rock(mesh, spot, between(1.6, 3.6));
    else if (random() < 0.75) pine(mesh, spot.x, spot.y, spot.z, between(8, 15));
    else leafy(mesh, spot.x, spot.z, spot.y + 1, between(2.5, 4), between(2.2, 3.4), pick([[0.95, 0.82, 0.8], [1.2, 0.9, 0.7], [0.75, 0.72, 0.8]]), LAYER.needles);
  }

  function coast(mesh, site) {
    const kind = random();
    if (kind < 0.1) { village(mesh, site); return; }
    const spot = site.place(random() * 14, 2.4, { back: site.row * 20 });
    if (!spot) return;
    if (kind < 0.35) rock(mesh, spot, between(1.4, 3.4));
    else if (kind < 0.6) cypress(mesh, spot, between(6, 10));
    else leafy(mesh, spot.x, spot.z, spot.y + 0.4, between(0.8, 2.4), between(1.4, 2.8), pick([[0.95, 0.82, 0.8], [1.2, 0.9, 0.7], [0.75, 0.72, 0.8]]), LAYER.needles);
  }

  function village(mesh, { place, inward, row }) {
    const w = between(8, 11);
    const d = between(7.5, 9.5);
    const spot = place(d, w * 0.62, { back: row * 26, loose: 4 });
    if (!spot) return;
    if (random() < 0.2) { cypress(mesh, spot, between(6, 9)); return; }
    cottage(mesh, spot, [w, between(5.5, 8.5), d], inward, { layer: facade('plaster'), color: pick([[1, 0.97, 0.9], [1, 0.97, 0.9], [0.98, 0.82, 0.66]]), tile: [9, 8.4], roof: 0.3, tone: [1.2, 1, 0.85] });
  }

  /** Was auf der Seeseite steht: Kaimauer mit Kränen, sonst nur Steine und niedriges Grün. */
  function coastline(mesh, { s, side, row, dir }, zone) {
    if (zone === 'harbour') {
      const q = pointAt(track, s, side * (row ? 90 : 20));
      if (row) {
        if (random() < 0.12) freighter(mesh, pointAt(track, s, side * between(110, 170)), dir);
      } else if (random() < 0.3 && claim(q.x, q.z, 9)) crane(mesh, { x: q.x, y: ground(q.x, q.z) - 1, z: q.z }, dir + Math.PI);
      else {
        const p = pointAt(track, s, side * 18);
        mesh.cylinder(p.x, p.y - 1.4, p.z, 0.35, 0.3, 1.8, LAYER.steel, { sides: 8, color: [0.9, 0.6, 0.15] });
      }
      return;
    }
    if (row) {
      if (random() < 0.05) sail(mesh, pointAt(track, s, side * between(130, 320)));
      if (s > lighthouseAt && random() < 0.2) {
        lighthouseAt = Infinity;
        const q = pointAt(track, s, side * 92);
        if (claim(q.x, q.z, 10)) lighthouse(mesh, q.x, q.z);
      }
      return;
    }
    const q = pointAt(track, s, side * between(17, 23));
    if (claim(q.x, q.z, 1.5) && random() < 0.55) {
      const y = ground(q.x, q.z);
      if (random() < 0.5) rock(mesh, { x: q.x, y: y - 0.3, z: q.z }, between(0.7, 1.5));
      else leafy(mesh, q.x, q.z, y - 0.4, 0.3, between(0.7, 1.2), [1, 0.85, 0.8], LAYER.needles);
    }
  }

  function freighter(mesh, { x, z }, dir) {
    if (seaAt(nearestSample(x, z), x, z) < 80) return;
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const at = (u, k) => [x + u * c + k * s, water, z - u * s + k * c];
    const box = (u, y, k, size, layer, options) => { const p = at(u, k); mesh.box(p[0], y + water, p[2], size, dir, layer, options); };
    box(0, -1, 0, [15, 8, 84], LAYER.steel, { color: [0.45, 0.13, 0.1], tile: [9, 9] });
    box(0, 7, -34, [13, 12, 9], LAYER.office, { color: [1.3, 1.3, 1.25], tile: [16, 14] });
    for (let k = -24; k <= 32; k += 14) for (const u of [-4.6, 0, 4.6]) box(u, 7, k, [4.4, 2.6 * Math.ceil(random() * 4), 13], LAYER.container, { color: pick(PAINT), tile: [13, 2.6], top: LAYER.metal });
  }

  function sail(mesh, { x, z }) {
    if (seaAt(nearestSample(x, z), x, z) < 80) return;
    const [a, y] = [random() * 7, water];
    const [c, s] = [Math.cos(a), Math.sin(a)];
    mesh.box(x, y - 0.3, z, [2, 1.3, 8], a, LAYER.steel, { color: [1.5, 1.5, 1.45] });
    const at = (k, h) => [x + k * s, y + h, z + k * c];
    const cloth = [at(-3.4, 2), at(0.6, 2), at(0.6, 12), at(0.6, 12)];
    for (const points of [cloth, [...cloth].reverse()]) mesh.quad(points, LAYER.steel, { color: [1.7, 1.65, 1.55], normal: [c, 0.3, -s] });
  }

  function lighthouse(mesh, x, z) {
    const y = water - 1;
    for (let i = 0; i < 6; i++) rock(mesh, { x: x + Math.cos(i) * 7, y: y - 0.5, z: z + Math.sin(i) * 7 }, between(4, 6));
    mesh.cylinder(x, y, z, 8, 6.5, 6, LAYER.wall, { sides: 16 });
    for (let i = 0; i < 4; i++) mesh.cylinder(x, y + 6 + i * 6, z, 3 - i * 0.28, 2.72 - i * 0.28, 6, LAYER.concrete, { sides: 16, color: i % 2 ? [0.95, 0.28, 0.2] : [1.5, 1.45, 1.35], cap: false });
    mesh.cylinder(x, y + 30, z, 2.7, 2.7, 0.5, LAYER.steel, { sides: 16 });
    mesh.cylinder(x, y + 30.5, z, 1.3, 1.3, 2.2, LAYER.lamp, { sides: 10, color: [1, 1, 1] });
    mesh.cylinder(x, y + 32.7, z, 1.8, 0.1, 1.6, LAYER.steel, { sides: 10, color: [0.8, 0.2, 0.15], cap: false });
  }

  function house(mesh, place, dir, row) {
    const w = between(15, 18.5);
    const d = between(12, 17);
    const h = (row ? between(22, 46) : between(11, 27));
    const spot = place(d, w * 0.52);
    if (!spot) return;
    const layer = pick([facade('brick'), facade('brick'), facade('office')]);
    const color = pick([[1, 0.96, 0.9], [0.85, 0.8, 0.76], [1.05, 0.9, 0.76], [0.8, 0.84, 0.84]]);
    const { x, y, z } = spot;
    mesh.box(x, y, z, [w + 0.3, 5, d + 0.3], dir, LAYER.shops, { tile: [w / 2, 5], shade: 0.55, top: LAYER.concrete });
    mesh.box(x, y + 5, z, [w, h, d], dir, layer, { tile: [w / Math.round(w / 13), 13.5], color, shade: 0.85, top: LAYER.concrete, topTile: [6, 6] });
    mesh.box(x, y + 5 + h, z, [w + 0.7, 0.8, d + 0.7], dir, LAYER.concrete, { color: color.map((v) => v * 0.9) });
    mesh.box(x + between(-3, 3), y + 5.8 + h, z + between(-3, 3), [4, between(1.5, 3), 3], dir, LAYER.metal, { color: [0.8, 0.8, 0.8] });
    if (random() < 0.3) {
      mesh.cylinder(x + 2, y + 8 + h, z - 3, 1.7, 1.7, 3.4, LAYER.concrete, { color: [0.62, 0.45, 0.33], tile: [2, 4] });
      for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) mesh.beam([x + 2 + u, y + 5.5 + h, z - 3 + v], [x + 2 + u, y + 8.1 + h, z - 3 + v], 0.18, LAYER.steel);
    }
  }

  function hall(mesh, spot, [w, h, d], dir, color) {
    const { x, y, z } = spot;
    mesh.box(x, y, z, [w, h, d], dir, LAYER.metal, { tile: [6, 6], color, shade: 0.6 });
    // Satteldach
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const at = (u, v, k) => [x + u * c + k * s, y + v, z - u * s + k * c];
    const [a, b, r] = [w / 2 + 0.5, d / 2 + 0.5, h + w * 0.16];
    const roof = { uv: [[0, 0], [d / 6, 0], [d / 6, w / 10], [0, w / 10]], color: color.map((v) => v * 0.8) };
    mesh.quad([at(a, h, b), at(a, h, -b), at(0, r, -b), at(0, r, b)], LAYER.metal, roof);
    mesh.quad([at(-a, h, -b), at(-a, h, b), at(0, r, b), at(0, r, -b)], LAYER.metal, roof);
    for (const k of [1, -1]) {
      mesh.quad([at(-a * k, h, b * k), at(a * k, h, b * k), at(0, r, b * k), at(0, r, b * k)], LAYER.metal, { color, normal: [s * k, 0, c * k] });
    }
  }

  function harbour(mesh, place, dir, row) {
    if (random() < 0.36) {
      const spot = place(20, 13);
      if (spot) hall(mesh, spot, [18, between(7, 11), 22], dir, pick([[0.75, 0.85, 0.85], [0.9, 0.72, 0.55], [0.7, 0.7, 0.68]]));
      return;
    }
    const spot = place(8, 8);
    if (!spot) return;
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    for (const lane of [-1.35, 1.35]) {
      const tiers = 1 + Math.floor(random() * (row ? 5 : 4));
      for (let k = 0; k < tiers; k++) {
        mesh.box(spot.x + lane * c, spot.y + 0.9 + k * 2.6, spot.z - lane * s, [2.44, 2.58, 12.2], dir + (random() - 0.5) * 0.02, LAYER.container,
          { tile: [12.2, 2.58], color: pick(PAINT), shade: 0.85, top: LAYER.metal });
      }
    }
    if (row && random() < 0.35) crane(mesh, spot, dir);
  }

  function crane(mesh, { x, y, z }, dir) {
    const color = [0.95, 0.5, 0.16];
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const at = (u, v, k) => [x + u * c + k * s, y + v, z - u * s + k * c];
    for (const k of [-6, 6]) {
      for (const u of [-9, 9]) mesh.beam(at(u, 0, k), at(u, 34, k), 1.1, LAYER.steel, color);
      mesh.beam(at(-9, 22, k), at(9, 22, k), 1, LAYER.steel, color);
      mesh.beam(at(-9, 34, k), at(9, 34, k), 1, LAYER.steel, color);
      mesh.beam(at(-9, 22, k), at(9, 34, k), 0.5, LAYER.steel, color);
    }
    for (const k of [-1.6, 1.6]) {
      mesh.beam(at(-32, 35, k), at(26, 35, k), 1.1, LAYER.steel, color);
      mesh.beam(at(0, 48, 0), at(-30, 35.4, k), 0.35, LAYER.steel, color);
      mesh.beam(at(0, 48, 0), at(24, 35.4, k), 0.35, LAYER.steel, color);
    }
    for (const u of [-9, 9]) mesh.beam(at(u, 34, 0), at(0, 48, 0), 0.7, LAYER.steel, color);
    mesh.box(...at(-14, 30.5, 0), [3, 3, 3], dir, LAYER.steel, { color: [0.8, 0.8, 0.8] });
  }

  function works(mesh, place, dir, row) {
    const kind = random();
    if (kind < 0.42) {
      const spot = place(22, 14);
      if (spot) hall(mesh, spot, [20, between(8, 14), 22], dir, pick([[0.85, 0.6, 0.45], [0.7, 0.74, 0.72], [0.55, 0.52, 0.5]]));
    } else if (kind < 0.62) {
      const spot = place(14, 8);
      if (!spot) return;
      const h = between(7, 12);
      mesh.cylinder(spot.x, spot.y, spot.z, 6.5, 6.5, h, LAYER.steel, { sides: 24, tile: [5, 5], color: [1.1, 1, 0.86] });
      mesh.cylinder(spot.x, spot.y + h, spot.z, 6.5, 0.6, 1.6, LAYER.steel, { sides: 24, color: [0.9, 0.82, 0.72] });
    } else if (kind < 0.78) {
      const spot = place(10, 6);
      if (!spot) return;
      const h = row ? between(38, 58) : between(26, 36);
      mesh.box(spot.x, spot.y, spot.z, [9, 6, 9], dir, LAYER.brick, { tile: [9, 9], shade: 0.6, top: LAYER.concrete });
      mesh.cylinder(spot.x, spot.y + 5, spot.z, 2.3, 1.4, h, LAYER.concrete, { sides: 14, color: [0.82, 0.5, 0.36], tile: [4, 6] });
      mesh.cylinder(spot.x, spot.y + 3 + h, spot.z, 1.62, 1.6, 1.6, LAYER.concrete, { sides: 14, color: [0.95, 0.9, 0.85] });
    } else {
      const spot = place(16, 11);
      if (!spot) return;
      mesh.box(spot.x, spot.y, spot.z, [16, between(12, 20), 16], dir, LAYER.brick, { tile: [13, 13], color: [0.85, 0.78, 0.72], shade: 0.6, top: LAYER.concrete });
      mesh.box(spot.x, spot.y, spot.z, [6, between(22, 28), 6], dir, LAYER.concrete, { color: [0.8, 0.75, 0.7] });
    }
  }

  function tree(mesh, { s, side, row }) {
    const q = pointAt(track, s + random() * 5, side * (17 + random() * 12 + row * 22));
    if (!claim(q.x, q.z, 2.2)) return;
    leafy(mesh, q.x, q.z, ground(q.x, q.z), between(3, 5), between(2.6, 4), pick([[1, 0.92, 0.78], [1.1, 0.72, 0.5], [0.72, 0.85, 0.5], [0.95, 0.95, 0.66]]));
  }

  /** Laubbaum oder Busch: Stamm bis h, Krone aus gekreuzten Blattflächen der Größe size. */
  function leafy(mesh, x, z, y, h, size, tone, layer = LAYER.leaves) {
    mesh.cylinder(x, y - 0.5, z, 0.28, 0.16, h + 1.5, LAYER.concrete, { sides: 5, color: [0.36, 0.26, 0.2], cap: false });
    const middle = [x, y + h + size * 0.7, z];
    for (let i = 0; i < 13; i++) {
      const a = random() * 7;
      const up = random() * 1.6 - 0.6;
      const r = size * 0.55 * Math.sqrt(1 - Math.min(1, up * up) * 0.7);
      const center = [middle[0] + Math.cos(a) * r, middle[1] + up * size * 0.6, middle[2] + Math.sin(a) * r];
      const turn = random() * 7;
      const tilt = (random() - 0.5) * 1.1;
      const right = [Math.cos(turn), 0, Math.sin(turn)];
      const upper = [-Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), Math.cos(turn) * Math.sin(tilt)];
      const k = size * between(0.6, 0.9);
      const at = (u, v) => [0, 1, 2].map((n) => center[n] + right[n] * u * k + upper[n] * v * k);
      const normal = [center[0] - middle[0], center[1] - middle[1] + size * 0.5, center[2] - middle[2]];
      const length = Math.hypot(...normal);
      const low = 0.62 + 0.2 * up;
      mesh.quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], layer,
        { normal: normal.map((v) => v / length), colors: [low, low, low + 0.35, low + 0.35].map((f) => tone.map((v) => v * f)) });
    }
  }

  /** Aufrechte, gekreuzte Blattflächen übereinander: Nadelbaum (breit unten) oder Zypresse (schmal). */
  function spire(mesh, x, y, z, h, width, layers, tone) {
    mesh.cylinder(x, y - 0.5, z, 0.24, 0.1, h * 0.8, LAYER.concrete, { sides: 4, color: [0.3, 0.22, 0.17], cap: false });
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const low = y + h * (0.1 + 0.8 * t);
      const [r, tall] = [width(t), (h / layers) * 1.75];
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI + i * 0.7;
        const [c, s] = [Math.cos(a) * r, Math.sin(a) * r];
        const shade = 0.5 + 0.5 * t;
        const colors = [shade * 0.55, shade * 0.55, shade * 1.15, shade * 1.15].map((f) => tone.map((v) => v * f));
        mesh.quad([[x - c, low, z - s], [x + c, low, z + s], [x + c * 0.45, low + tall, z + s * 0.45], [x - c * 0.45, low + tall, z - s * 0.45]], LAYER.needles,
          { uv: [[0.1, 0.1], [0.9, 0.1], [0.75, 0.9], [0.25, 0.9]], colors, normal: [-Math.sin(a) * 0.4, 0.8, Math.cos(a) * 0.4] });
      }
    }
  }

  function pine(mesh, x, y, z, h) {
    spire(mesh, x, y + 0.6, z, h, (t) => h * (0.27 - 0.22 * t), 5, pick([[0.62, 0.62, 0.72], [0.72, 0.66, 0.62], [0.82, 0.7, 0.6]]));
  }

  function cypress(mesh, { x, y, z }, h) {
    spire(mesh, x, y + 0.6, z, h, (t) => 0.95 + 0.35 * Math.sin(t * 3) - 0.5 * t, 4, [0.68, 0.64, 0.66]);
  }

  /** Fels: verbeulter Kegelstumpf. */
  function rock(mesh, { x, y, z }, size) {
    const sides = 7;
    const ring = (h, r) => Array.from({ length: sides + 1 }, (_, i) => {
      const a = ((i % sides) / sides) * 2 * Math.PI;
      const k = r * (0.75 + 0.5 * Math.abs(Math.sin(i % sides * 2.3 + size * 9)));
      return [x + Math.sin(a) * k, y + h * (0.9 + 0.2 * Math.sin(i % sides * 3.1)), z + Math.cos(a) * k];
    });
    const rows = [ring(0, size * 1.1), ring(size * 0.7, size * 0.95), ring(size * 1.3, size * 0.55), ring(size * 1.45, 0.01)];
    mesh.grid(rows, rows.map((row, j) => row.map((_, i) => [(i / sides) * size, j * size * 0.3])), LAYER.stone, { flip: true });
  }

  function billboard(s, side, layer) {
    const q = pointAt(track, s, side * 12.6);
    const angle = q.dir + Math.PI + side * 0.3;
    const [c, d] = [Math.cos(angle), Math.sin(angle)];
    const at = (u, y, k = 0) => [q.x + u * c + k * d, q.y + y, q.z - u * d + k * c];
    const mesh = chunkAt(s);
    mesh.quad([at(-4, 5.8), at(4, 5.8), at(4, 9.8), at(-4, 9.8)], layer, { color: [1.25, 1.2, 1.1] });
    mesh.quad([at(4, 5.8, -0.3), at(-4, 5.8, -0.3), at(-4, 9.8, -0.3), at(4, 9.8, -0.3)], LAYER.metal, { color: [0.5, 0.5, 0.5] });
    for (const u of [-side * 0.6, -side * 3]) mesh.beam(at(u, -1, -0.2), at(u, 9.6, -0.2), 0.3, LAYER.steel, [0.45, 0.45, 0.45]);
    for (const y of [5.7, 9.9]) mesh.beam(at(-4.1, y, -0.1), at(4.1, y, -0.1), 0.3, LAYER.steel, [0.4, 0.4, 0.4]);
  }

  // --- Brücken und Ziel ----------------------------------------------------------------------

  function buildBridges() {
    for (let want = 470; want < track.length - 200; want += 780) {
      const s = bridgeSpot(want);
      if (s === null) continue;
      const p = pointAt(track, s);
      const mesh = chunkAt(s);
      const across = p.dir + 0.12;
      const color = [0.86, 0.82, 0.76];
      mesh.box(p.x, p.y + 6.4, p.z, [62, 1.5, 11], across, LAYER.concrete, { tile: [5, 5], color, topTile: [5, 5] });
      for (const k of [-5.3, 5.3]) {
        const [x, z] = [p.x + Math.sin(across) * k, p.z + Math.cos(across) * k];
        mesh.box(x, p.y + 7.9, z, [62, 1, 0.3], across, LAYER.concrete, { tile: [3, 3], color });
      }
      // Unterseite, sonst schaut man hindurch
      const [c, d] = [Math.cos(across), Math.sin(across)];
      const at = (u, k) => [p.x + u * c + k * d, p.y + 6.4, p.z - u * d + k * c];
      mesh.quad([at(-31, -5.5), at(31, -5.5), at(31, 5.5), at(-31, 5.5)], LAYER.concrete, { uv: [[0, 0], [12, 0], [12, 2], [0, 2]], color: color.map((v) => v * 0.7) });
      for (const side of [-1, 1]) {
        for (const k of [-3.6, 0, 3.6]) {
          const q = pointAt(track, s + k, side * 12.2);
          mesh.cylinder(q.x, p.y - 1, q.z, 0.55, 0.55, 7.5, LAYER.concrete, { sides: 12, color, tile: [2, 4], cap: false });
        }
      }
      for (const u of [-4.5, 4.5]) mesh.box(...at(u, 0).map((v, i) => (i === 1 ? v - 0.12 : v)), [0.4, 0.1, 3], across, LAYER.lamp, { color: [1.6, 1.5, 1.3] });
    }
  }

  /** Gerade Stelle ab s, an der eine Brücke passt und kein anderer Teil der Strecke im Weg ist. */
  function bridgeSpot(from) {
    for (let s = from; s < from + 240; s += 8) {
      const p = pointAt(track, s);
      if (!ZONES[zoneAt(s)]?.bridge || seaSide(s) !== 0 || Math.abs(p.curve) > 0.006 || s > track.length - 120) continue;
      const free = track.samples.every((q, i) => Math.hypot(q.x - p.x, q.z - p.z) > 48
        || Math.abs(wayBetween(track, s, (i / track.count) * track.length)) < 60);
      if (free) return s;
    }
    return null;
  }

  function buildGantry() {
    // Wegweiser über der Autobahn
    for (let s = 160; s < track.length - 60; s += 430) {
      if (zoneAt(s) !== 'highway') continue;
      const p = pointAt(track, s);
      const mesh = chunkAt(s);
      const [c, d] = [Math.cos(p.dir), Math.sin(p.dir)];
      const at = (u, y, k = 0) => [p.x + u * c + k * d, p.y + y, p.z - u * d + k * c];
      const grey = [0.6, 0.62, 0.64];
      for (const u of [-11.3, 11.3]) mesh.box(...at(u, -0.5), [0.4, 8, 0.4], p.dir, LAYER.steel, { color: grey });
      for (const y of [6.3, 7.4]) mesh.beam(at(-11.3, y), at(11.3, y), 0.22, LAYER.steel, grey);
      for (const u of [5.4, -1.4]) {
        mesh.quad([at(u, 5.9, -0.25), at(u - 5, 5.9, -0.25), at(u - 5, 9.1, -0.25), at(u, 9.1, -0.25)], LAYER.guide, { color: dark ? [1.6, 1.6, 1.6] : [1.1, 1.1, 1.1] });
        mesh.quad([at(u - 5, 5.9, -0.2), at(u, 5.9, -0.2), at(u, 9.1, -0.2), at(u - 5, 9.1, -0.2)], LAYER.steel, { color: grey });
      }
    }
    // Zielbogen
    const p = pointAt(track, 0);
    const mesh = chunkAt(0);
    const [c, d] = [Math.cos(p.dir), Math.sin(p.dir)];
    const at = (u, y, k = 0) => [p.x + u * c + k * d, p.y + y, p.z - u * d + k * c];
    for (const u of [-11, 11]) mesh.box(...at(u, 0), [0.7, 8, 0.7], p.dir, LAYER.steel, { color: [0.35, 0.35, 0.38] });
    mesh.box(...at(0, 6.4), [22, 1.9, 0.6], p.dir, LAYER.steel, { color: [0.2, 0.2, 0.22] });
    for (let i = 0; i < 4; i++) {
      const u = 9 - i * 6;
      mesh.quad([at(u, 6.55, -0.32), at(u - 5.2, 6.55, -0.32), at(u - 5.2, 8.15, -0.32), at(u, 8.15, -0.32)], [LAYER.signB, LAYER.signA, LAYER.signC, LAYER.signB][i], { color: YELLOW });
    }
  }
}
