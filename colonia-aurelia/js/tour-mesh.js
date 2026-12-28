// Colonia Aurelia – Grundkörper, Farben und Werkstoffe für den 3D-Rundgang. Nur Zahlen, kein WebGL.
//
//   const m = new Mesh(span); m.box(…); m.gable(…); m.finish()   -> { data, count, half }
//
// Maße in Feldern: u nach rechts, v zum Betrachter (die Schauseite liegt bei großem v), z nach oben.

/** Werkstoffe; tour.js malt dafür Fugen, Ziegel, Wellen und bewegt Figuren. */
export const MATERIAL = Object.freeze({
  plain: 0, plaster: 1, tiles: 2, stone: 3, wood: 4, leaves: 5, water: 6, grass: 7, soil: 8,
  road: 9, glow: 10, crop: 11, cloth: 12, legLeft: 13, legRight: 14, blob: 15, thatch: 16, steam: 17,
});
const X = MATERIAL;

export const WHITE = '#f6eedb';
export const WALL = '#efe1c0';
export const RED = '#a8452f';
export const ROOF = '#c4603c';
export const WOOD = '#8b6238';
export const DARK = '#3f2a1c';
export const GLASS = '#41586f';
export const GOLD = '#e8c45a';
export const STONE = '#cfc4a8';
export const POOL = '#3f9fc0';

export class Mesh {
  constructor(span = 1) {
    this.half = span / 2;
    this.points = [];
  }

  /**
   * Fläche aus drei oder vier Ecken [u, v, z]; out zeigt grob nach außen.
   * normals: eigene Richtung je Ecke, damit Rundes auch rund aussieht.
   */
  face(corners, out, color, material = X.plain, normals = null) {
    const [a, b, c] = corners;
    const p = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const q = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const length = Math.hypot(...n) || 1;
    const side = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1;
    n = n.map((k) => (k / length) * side);
    const order = corners.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of order) this.points.push([corners[i], normals?.[i] ?? n, color, material]);
  }

  box(u0, v0, u1, v1, z0, z1, color, material = X.plaster) {
    const f = (corners, out) => this.face(corners, out, color, material);
    f([[u0, v1, z0], [u1, v1, z0], [u1, v1, z1], [u0, v1, z1]], [0, 1, 0]);
    f([[u0, v0, z0], [u1, v0, z0], [u1, v0, z1], [u0, v0, z1]], [0, -1, 0]);
    f([[u1, v0, z0], [u1, v1, z0], [u1, v1, z1], [u1, v0, z1]], [1, 0, 0]);
    f([[u0, v0, z0], [u0, v1, z0], [u0, v1, z1], [u0, v0, z1]], [-1, 0, 0]);
    f([[u0, v0, z1], [u1, v0, z1], [u1, v1, z1], [u0, v1, z1]], [0, 0, 1]);
    if (z0 > 0.2) f([[u0, v0, z0], [u1, v0, z0], [u1, v1, z0], [u0, v1, z0]], [0, 0, -1]);
  }

  flat(u0, v0, u1, v1, z, color, material = X.stone) {
    this.face([[u0, v0, z], [u1, v0, z], [u1, v1, z], [u0, v1, z]], [0, 0, 1], color, material);
  }

  /** Satteldach mit Überstand; along: First entlang 'u' oder 'v'. */
  gable(u0, v0, u1, v1, z, rise, { along = 'u', color = ROOF, material = X.tiles, wall = WALL, over = 0.05 } = {}) {
    const at = along === 'u' ? (a, b, h) => [a, b, h] : (a, b, h) => [b, a, h];
    const [a0, b0, a1, b1] = along === 'u' ? [u0, v0, u1, v1] : [v0, u0, v1, u1];
    const mid = (b0 + b1) / 2;
    const drop = (rise * over) / (mid - b0);
    for (const [edge, end] of [[a0, -1], [a1, 1]]) {
      this.face([at(edge, b0, z), at(edge, b1, z), at(edge, mid, z + rise)], at(end, 0, 0), wall, X.plaster);
    }
    for (const [edge, side] of [[b0 - over, -1], [b1 + over, 1]]) {
      const low = z - drop;
      const [s, e] = [a0 - over, a1 + over];
      this.face([at(s, edge, low), at(e, edge, low), at(e, mid, z + rise), at(s, mid, z + rise)], at(0, side, 1), color, material);
      this.face([at(s, edge, low - 0.025), at(e, edge, low - 0.025), at(e, mid, z + rise - 0.025), at(s, mid, z + rise - 0.025)],
        at(0, -side, -1), WOOD, X.wood);
      this.face([at(s, edge, low - 0.025), at(e, edge, low - 0.025), at(e, edge, low), at(s, edge, low)], at(0, side, 0), color);
      for (const [a, end] of [[s, -1], [e, 1]]) {
        this.face([at(a, edge, low - 0.025), at(a, mid, z + rise - 0.025), at(a, mid, z + rise), at(a, edge, low)], at(end, 0, 0), color);
      }
    }
  }

  /** Zylinder oder Kegelstumpf. */
  round(u, v, z0, z1, r0, r1, color, material = X.plain, sides = 10) {
    const p = (i, r, z) => {
      const a = (i / sides) * Math.PI * 2;
      return [u + Math.cos(a) * r, v + Math.sin(a) * r, z];
    };
    for (let i = 0; i < sides; i++) {
      const out = [Math.cos(((i + 0.5) / sides) * Math.PI * 2), Math.sin(((i + 0.5) / sides) * Math.PI * 2), 0.01];
      const top = r1 < 1e-4;
      const lean = (r0 - r1) / (z1 - z0);
      const normal = (j) => {
        const a = (j / sides) * Math.PI * 2;
        const length = Math.hypot(1, lean);
        return [Math.cos(a) / length, Math.sin(a) / length, lean / length];
      };
      const [a, b] = [normal(i), normal(i + 1)];
      this.face(top ? [p(i, r0, z0), p(i + 1, r0, z0), [u, v, z1]]
        : [p(i, r0, z0), p(i + 1, r0, z0), p(i + 1, r1, z1), p(i, r1, z1)], out, color, material, top ? [a, b, out] : [a, b, b, a]);
      if (!top) this.face([p(i, r1, z1), p(i + 1, r1, z1), [u, v, z1]], [0, 0, 1], color, material);
    }
  }

  /** Kugel (oder obere Hälfte), mit k in der Höhe gestreckt. */
  ball(u, v, z, r, color, { material = X.plain, k = 1, half = false, sides = 8, rings = 5 } = {}) {
    const p = (i, j) => {
      const a = (i / sides) * Math.PI * 2;
      const b = half ? (j / rings) * Math.PI / 2 : (j / rings - 0.5) * Math.PI;
      return [u + Math.cos(a) * Math.cos(b) * r, v + Math.sin(a) * Math.cos(b) * r, z + Math.sin(b) * r * k];
    };
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < sides; i++) {
        const middle = p(i + 0.5, j + 0.5);
        const out = [middle[0] - u, middle[1] - v, middle[2] - z];
        const last = j === rings - 1;
        const corners = j === 0 && !half ? [p(i, 1), p(i + 1, 1), p(i, 0)]
          : last ? [p(i, j), p(i + 1, j), p(i, j + 1)] : [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
        this.face(corners, out, color, material, corners.map(([a, b, c]) => {
          const n = [a - u, b - v, (c - z) / k / k];
          const length = Math.hypot(...n) || 1;
          return n.map((q) => q / length);
        }));
      }
    }
  }

  column(u, v, z0, z1, r = 0.032) {
    this.box(u - r * 1.6, v - r * 1.6, u + r * 1.6, v + r * 1.6, z0, z0 + r, WHITE, X.stone);
    this.round(u, v, z0 + r, z1 - r * 1.4, r, r * 0.84, WHITE, X.plain, 9);
    this.box(u - r * 1.6, v - r * 1.6, u + r * 1.6, v + r * 1.6, z1 - r * 1.4, z1, WHITE, X.plain);
  }

  /** Tür oder Fenster vor einer Wand. side: 'front' | 'back' | 'left' | 'right'. */
  opening(side, at, w, z0, z1, wall, color = GLASS, arch = false) {
    const t = side === 'front' || side === 'right' ? 1 : -1;
    const slab = (a, b, low, high, depth, fill, material) => (side === 'front' || side === 'back'
      ? this.box(a, Math.min(wall, wall + t * depth), b, Math.max(wall, wall + t * depth), low, high, fill, material)
      : this.box(Math.min(wall, wall + t * depth), a, Math.max(wall, wall + t * depth), b, low, high, fill, material));
    slab(at - 0.018, at + w + 0.018, z0 > 0.05 ? z0 - 0.02 : z0, z1 + 0.02, 0.008, WHITE, X.plain);
    slab(at, at + w, z0, z1, 0.012, color, color === WOOD ? X.wood : X.plain);
    if (arch) {
      const steps = 5;
      for (let i = 0; i < steps; i++) {
        const half = (w / 2) * Math.cos((i / steps) * Math.PI / 2);
        slab(at + w / 2 - half, at + w / 2 + half, z1 + (w / 2) * (i / steps), z1 + (w / 2) * ((i + 1) / steps), 0.012, color, X.plain);
      }
    }
  }

  /** Fensterreihe auf allen vier Seiten eines Körpers. */
  windows(u0, v0, u1, v1, z0, z1, n, sides = ['front', 'back', 'left', 'right'], w = 0.09) {
    for (const side of sides) {
      const [a, b, wall] = { front: [u0, u1, v1], back: [u0, u1, v0], left: [v0, v1, u0], right: [v0, v1, u1] }[side];
      const count = Math.max(1, Math.round(n * (b - a)));
      for (let i = 0; i < count; i++) this.opening(side, a + ((i + 0.5) / count) * (b - a) - w / 2, w, z0, z1, wall);
    }
  }

  amphora(u, v, z = 0, s = 1) {
    this.round(u, v, z, z + 0.05 * s, 0.02 * s, 0.05 * s, '#b8663c', X.plain, 7);
    this.round(u, v, z + 0.05 * s, z + 0.13 * s, 0.05 * s, 0.018 * s, '#c0703f', X.plain, 7);
    this.round(u, v, z + 0.13 * s, z + 0.17 * s, 0.018 * s, 0.026 * s, '#9c5030', X.plain, 7);
  }

  sack(u, v, z = 0) {
    this.ball(u, v, z + 0.06, 0.065, '#cdb079', { k: 1.1, sides: 7, rings: 4 });
    this.round(u, v, z + 0.11, z + 0.16, 0.02, 0.03, '#a98c58', X.plain, 6);
  }

  crate(u, v, z, s) {
    this.box(u, v, u + s, v + s, z, z + s, '#b98a52', X.wood);
  }

  tree(u, v, kind, s = 1) {
    const trunk = (h, r) => this.round(u, v, 0, h * s, r * s, r * 0.7 * s, '#6b4a2b', X.wood, 6);
    if (kind === 0) {                            // Pinie
      trunk(0.62, 0.035);
      this.ball(u, v, 0.68 * s, 0.32 * s, '#4c7a3c', { material: X.leaves, k: 0.42 });
      this.ball(u + 0.09 * s, v - 0.06 * s, 0.76 * s, 0.2 * s, '#5d8c46', { material: X.leaves, k: 0.5 });
    } else if (kind === 1) {                     // Zypresse
      trunk(0.14, 0.03);
      this.ball(u, v, 0.55 * s, 0.13 * s, '#34603a', { material: X.leaves, k: 3.5, sides: 8, rings: 7 });
    } else {                                     // Ölbaum
      trunk(0.34, 0.04);
      this.ball(u, v, 0.47 * s, 0.2 * s, '#7d9a62', { material: X.leaves, k: 0.85 });
      this.ball(u + 0.13 * s, v + 0.05 * s, 0.42 * s, 0.14 * s, '#6f8d55', { material: X.leaves, k: 0.85 });
      this.ball(u - 0.12 * s, v - 0.05 * s, 0.43 * s, 0.15 * s, '#8aa66c', { material: X.leaves, k: 0.85 });
    }
  }

  person(u, v, z, color, s = 1) {
    this.round(u, v, z, z + 0.16 * s, 0.05 * s, 0.03 * s, color, X.plain, 7);
    this.ball(u, v, z + 0.2 * s, 0.032 * s, '#d9a27a', { sides: 7, rings: 5 });
  }

  finish() {
    const data = new ArrayBuffer(this.points.length * 20);
    const view = new DataView(data);
    this.points.forEach(([[u, v, z], n, color, material], i) => {
      const at = i * 20;
      view.setFloat32(at, u - this.half, true);
      view.setFloat32(at + 4, z, true);
      view.setFloat32(at + 8, v - this.half, true);
      view.setInt8(at + 12, Math.round(n[0] * 127));
      view.setInt8(at + 13, Math.round(n[2] * 127));
      view.setInt8(at + 14, Math.round(n[1] * 127));
      const rgb = parseInt(color.slice(1), 16);
      view.setUint8(at + 16, rgb >> 16);
      view.setUint8(at + 17, (rgb >> 8) & 255);
      view.setUint8(at + 18, rgb & 255);
      view.setUint8(at + 19, material);
    });
    return { data, count: this.points.length, half: this.half };
  }
}

export const noise = (a, b = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
