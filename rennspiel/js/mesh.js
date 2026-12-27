// Rennspiel (Prototyp) – Werkzeug zum Bauen von Netzen. Eckpunkt: Ort 3, Normale 3,
// Textur 2, Farbe 3, Schicht 1 (Nummer in textures.js), zusammen STRIDE Zahlen.

export const STRIDE = 12;

export class Mesh {
  constructor() {
    this.data = [];
    this.index = [];
  }

  get count() { return this.data.length / STRIDE; }

  vertex(p, n, uv, color, layer) {
    this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], color[0], color[1], color[2], layer);
    return this.count - 1;
  }

  /** Viereck, von außen gesehen gegen den Uhrzeigersinn. colors: eine Farbe oder vier. */
  quad(points, layer, { uv = [[0, 0], [1, 0], [1, 1], [0, 1]], color = [1, 1, 1], colors = null, normal = null } = {}) {
    const [a, b, , d] = points;
    const n = normal ?? normalize(cross(sub(b, a), sub(d, a)));
    const base = this.count;
    points.forEach((p, i) => this.vertex(p, n, uv[i], colors?.[i] ?? color, layer));
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * Quader auf dem Boden: Mitte unten (x, y, z), Breite, Höhe, Tiefe, gedreht um dir.
   * tile: Größe einer Textur in Metern; shade: Helligkeit am Fuß (Schmutz und Schatten).
   */
  box(x, y, z, [w, h, d], dir, layer, { tile = [4, 4], color = [1, 1, 1], shade = 1, top = layer, topTile = tile, offset = 0 } = {}) {
    const s = Math.sin(dir);
    const c = Math.cos(dir);
    const at = (u, v, k) => [x + u * w / 2 * c + k * d / 2 * s, y + v * h, z - u * w / 2 * s + k * d / 2 * c];
    const low = color.map((v) => v * shade);
    const sides = [[[-1, 1], [1, 1], w], [[1, 1], [1, -1], d], [[1, -1], [-1, -1], w], [[-1, -1], [-1, 1], d]];
    for (const [p, q, size] of sides) {
      const u = size / tile[0];
      const v = h / tile[1];
      this.quad([at(p[0], 0, p[1]), at(q[0], 0, q[1]), at(q[0], 1, q[1]), at(p[0], 1, p[1])], layer, {
        uv: [[offset, 0], [offset + u, 0], [offset + u, v], [offset, v]], colors: [low, low, color, color],
      });
    }
    this.quad([at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)], top, {
      uv: [[0, 0], [w / topTile[0], 0], [w / topTile[0], d / topTile[1]], [0, d / topTile[1]]], color,
    });
  }

  /** Stehender Zylinder oder Kegelstumpf mit Deckel. */
  cylinder(x, y, z, r0, r1, h, layer, { sides = 12, tile = [4, 4], color = [1, 1, 1], cap = true } = {}) {
    const base = this.count;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * 2 * Math.PI;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const n = normalize([s, (r0 - r1) / h, c]);
      const u = (i / sides) * Math.max(1, Math.round((2 * Math.PI * r0) / tile[0]));
      this.vertex([x + s * r0, y, z + c * r0], n, [u, 0], color, layer);
      this.vertex([x + s * r1, y + h, z + c * r1], n, [u, h / tile[1]], color, layer);
      if (i < sides) {
        const k = base + i * 2;
        this.index.push(k, k + 2, k + 3, k, k + 3, k + 1);
      }
    }
    if (!cap) return;
    const middle = this.vertex([x, y + h, z], [0, 1, 0], [0.5, 0.5], color, layer);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * 2 * Math.PI;
      this.vertex([x + Math.sin(a) * r1, y + h, z + Math.cos(a) * r1], [0, 1, 0], [0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2], color, layer);
      if (i > 0) this.index.push(middle, middle + i, middle + i + 1);
    }
  }

  /** Dünner Balken zwischen zwei Punkten. */
  beam(a, b, size, layer, color = [1, 1, 1]) {
    const dir = normalize(sub(b, a));
    const side = normalize(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(side, dir);
    const r = size / 2;
    const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => add(scale(side, i * r), scale(up, j * r)));
    for (let i = 0; i < 4; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % 4]];
      this.quad([add(a, q), add(a, p), add(b, p), add(b, q)], layer, { color, normal: normalize(add(p, q)) });
    }
  }

  /** Netz aus Reihen gleich vieler Punkte, Normalen geglättet. uvs[i][j], flip dreht die Seite um. */
  grid(rows, uvs, layer, { color = [1, 1, 1], flip = false } = {}) {
    const base = this.count;
    const width = rows[0].length;
    const pick = (i, j) => rows[Math.min(rows.length - 1, Math.max(0, i))][Math.min(width - 1, Math.max(0, j))];
    rows.forEach((row, i) => row.forEach((p, j) => {
      let n = cross(sub(pick(i + 1, j), pick(i - 1, j)), sub(pick(i, j + 1), pick(i, j - 1)));
      if (flip) n = scale(n, -1);
      this.vertex(p, normalize(n), uvs[i][j], color, layer);
    }));
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < width - 1; j++) {
        const [a, b, c, d] = [base + i * width + j, base + (i + 1) * width + j, base + (i + 1) * width + j + 1, base + i * width + j + 1];
        if (flip) this.index.push(a, d, c, a, c, b);
        else this.index.push(a, b, c, a, c, d);
      }
    }
  }

  finish() {
    const data = new Float32Array(this.data);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < data.length; i += STRIDE) {
      for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], data[i + k]);
        high[k] = Math.max(high[k], data[i + k]);
      }
    }
    const center = low.map((v, k) => (v + high[k]) / 2);
    return { data, index: new Uint32Array(this.index), center, radius: Math.hypot(...sub(high, center)) };
  }
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function normalize(a) {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}
