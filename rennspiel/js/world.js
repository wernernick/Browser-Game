// Rennspiel (Prototyp) – Umgebung der Teststrecke: Straße, Planken, Gelände, Häuser, Hafen,
// Bäume, Laternen. Liefert fertige Netze je Streckenabschnitt; alles ist selbst entworfen.

import { pointAt } from './track.js';
import { Mesh } from './mesh.js';
import { LAYER, createRandom } from './textures.js';

const CHUNK = 90;                  // Meter Strecke je Netz
const CELL = 12;                   // Maschenweite des Geländes
const EDGE = 150;                  // so weit reicht das Gelände über die Strecke hinaus
const YELLOW = [1, 0.95, 0.85];

/** Abschnitte der Runde (Anteil 0 bis 1): was daneben steht. */
const ZONES = [
  { to: 0.16, name: 'city' }, { to: 0.34, name: 'harbour' }, { to: 0.5, name: 'park' },
  { to: 0.72, name: 'works' }, { to: 0.86, name: 'park' }, { to: 1.01, name: 'city' },
];

const PAINT = [[0.75, 0.24, 0.13], [0.16, 0.35, 0.5], [0.8, 0.5, 0.12], [0.24, 0.42, 0.3], [0.62, 0.6, 0.55], [0.45, 0.16, 0.16]];

export function createWorld(track) {
  const random = createRandom(11);
  const count = Math.ceil(track.length / CHUNK);
  const chunks = Array.from({ length: count }, () => new Mesh());
  const roads = Array.from({ length: count }, () => new Mesh());
  const chunkAt = (s) => chunks[Math.floor((((s / track.length) % 1) + 1) % 1 * count) % count];
  const zoneAt = (s) => ZONES.find((z) => (((s / track.length) % 1) + 1) % 1 < z.to).name;
  const between = (a, b) => a + (b - a) * random();
  const pick = (list) => list[Math.floor(random() * list.length)];
  const used = [];

  buildRoad();
  const { ground, terrain } = buildTerrain();
  buildSides();
  buildBuildings();
  buildBridges();
  return {
    road: roads.map((m) => m.finish()),
    solid: [...chunks, ...terrain].filter((m) => m.index.length > 0).map((m) => m.finish()),
  };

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
      const steel = zoneAt(s0 + size / 2) === 'park';
      for (const side of [-1, 1]) {
        const strip = (points, layer, options) => ribbon(chunks[i], s0, s1,
          (side > 0 ? points : [...points].reverse()).map(([x, y]) => [x * side, y]), layer, options);
        strip([[9.1, 0], [9.2, 0.14], [14, 0.16], [15.5, -1.2]], LAYER.concrete, { color: [0.8, 0.78, 0.76] });
        if (steel) {
          strip([[9.75, 0.45], [9.68, 0.55], [9.75, 0.65], [9.68, 0.75], [9.75, 0.85], [9.95, 0.85], [9.95, 0.45]], LAYER.steel, { tile: 8 });
          for (let s = s0; s < s1 - 1; s += 6) {
            const p = pointAt(track, s, 9.9 * side);
            chunks[i].box(p.x, p.y, p.z, [0.12, 0.8, 0.12], p.dir, LAYER.steel);
          }
        } else {
          strip([[9.55, 0], [9.62, 0.3], [9.8, 0.95], [10, 0.95], [10.2, 0]], LAYER.concrete, { tile: 3, color: [1.1, 1.05, 0.98] });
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
    // Laternen abwechselnd, dazwischen Masten mit Leitungen
    let side = 1;
    for (let s = 10; s < track.length - 10; s += 36) {
      side = -side;
      const foot = pointAt(track, s, side * 11.5);
      const head = pointAt(track, s, side * 7.6);
      const mesh = chunkAt(s);
      mesh.cylinder(foot.x, foot.y, foot.z, 0.13, 0.07, 8.6, LAYER.steel, { sides: 6, color: [0.5, 0.5, 0.5], cap: false });
      mesh.beam([foot.x, foot.y + 8.5, foot.z], [head.x, foot.y + 9, head.z], 0.12, LAYER.steel, [0.5, 0.5, 0.5]);
      mesh.box(head.x, foot.y + 8.86, head.z, [0.9, 0.1, 0.35], foot.dir, LAYER.steel, { color: [0.5, 0.5, 0.5] });
      mesh.box(head.x, foot.y + 8.8, head.z, [0.7, 0.07, 0.26], foot.dir, LAYER.lamp, { color: [1.5, 1.5, 1.5] });
    }
    let last = null;
    for (let s = 0; s < track.length; s += 45) {
      if (zoneAt(s) === 'city') { last = null; continue; }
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
    const heights = [];
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, z] = [x0 + i * CELL, z0 + j * CELL];
        let sum = 0;
        let weights = 0;
        let nearest = Infinity;
        for (let k = 0; k < track.count; k += 5) {
          const p = track.samples[k];
          const d = Math.hypot(p.x - x, p.z - z);
          nearest = Math.min(nearest, d);
          const w = 1 / (d * d * d * d + 1);
          sum += p.y * w;
          weights += w;
        }
        const far = Math.min(1, Math.max(0, (nearest - 45) / 120));
        heights.push(sum / weights - 0.75 + far * 6 * Math.sin(x * 0.021) * Math.cos(z * 0.017) + far * far * 5);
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
            mesh.vertex([x, height(gi, gj), z], n.map((v) => v / length), [x / 9, z / 9], [1, 1, 1], LAYER.grass);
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

  function buildBuildings() {
    for (const row of [0, 1]) {
      for (const side of [-1, 1]) {
        for (let s = 6; s < track.length - 6; s += zoneAt(s) === 'park' ? 9 : 19) {
          const zone = zoneAt(s);
          const p = pointAt(track, s, 0);
          const place = (depth, radius) => {
            const q = pointAt(track, s, side * (15.5 + depth / 2 + (row ? 38 : 0) + random() * 3));
            return claim(q.x, q.z, radius) ? { x: q.x, z: q.z, y: ground(q.x, q.z) - 1 } : null;
          };
          const mesh = chunkAt(s);
          if (zone === 'park') tree(mesh, s, side, row);
          else if (zone === 'city') house(mesh, place, p.dir + (side > 0 ? -Math.PI / 2 : Math.PI / 2), row);
          else if (zone === 'harbour') harbour(mesh, place, p.dir, row);
          else works(mesh, place, p.dir, row);
        }
      }
    }
    for (const [s, side, layer] of [[70, 1, 'signA'], [300, -1, 'signC'], [560, -1, 'signB'], [820, 1, 'signA'], [1190, 1, 'signC'],
      [1520, -1, 'signB'], [1840, 1, 'signA'], [2150, -1, 'signC'], [2450, 1, 'signB']]) billboard(s, side, LAYER[layer]);
  }

  function house(mesh, place, dir, row) {
    const w = between(15, 18.5);
    const d = between(12, 17);
    const h = (row ? between(22, 46) : between(11, 27));
    const spot = place(d, w * 0.52);
    if (!spot) return;
    const layer = pick([LAYER.brick, LAYER.brick, LAYER.office]);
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

  function tree(mesh, s, side, row) {
    const q = pointAt(track, s + random() * 5, side * (17 + random() * 12 + row * 22));
    if (!claim(q.x, q.z, 2.2)) return;
    const y = ground(q.x, q.z);
    const h = between(3, 5);
    const size = between(2.6, 4);
    mesh.cylinder(q.x, y - 0.5, q.z, 0.28, 0.16, h + 1.5, LAYER.concrete, { sides: 5, color: [0.36, 0.26, 0.2], cap: false });
    const tone = pick([[1, 0.92, 0.78], [1.1, 0.72, 0.5], [0.72, 0.85, 0.5], [0.95, 0.95, 0.66]]);
    const middle = [q.x, y + h + size * 0.7, q.z];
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
      mesh.quad([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], LAYER.leaves,
        { normal: normal.map((v) => v / length), colors: [low, low, low + 0.35, low + 0.35].map((f) => tone.map((v) => v * f)) });
    }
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
    for (const s of [470, 1330, 2010]) {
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
