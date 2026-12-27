// Rennspiel (Prototyp) – alle Oberflächen, beim Start selbst gemalt. Jede Schicht hat
// 512 × 512 Punkte; Alpha ist der Glanz (bei Laub: Blatt oder Loch).

export const SIZE = 512;

export const LAYERS = [
  'asphalt', 'concrete', 'brick', 'office', 'metal', 'grass', 'leaves', 'steel', 'container',
  'signA', 'signB', 'shops', 'chevron', 'lamp', 'signC', 'plate',
];
export const LAYER = Object.fromEntries(LAYERS.map((name, i) => [name, i]));

export function createRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Kachelbares Rauschen 0 bis 1, `cells` Zellen in der ersten Oktave. */
export function noiseField(size, cells, octaves, random) {
  const field = new Float32Array(size * size);
  let weight = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const n = Math.min(size, cells << o);
    const grid = Float32Array.from({ length: n * n }, random);
    const k = n / size;
    for (let y = 0; y < size; y++) {
      const fy = y * k;
      const y0 = Math.floor(fy);
      const ty = (fy - y0) ** 2 * (3 - 2 * (fy - y0));
      const r0 = y0 * n;
      const r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = x * k;
        const x0 = Math.floor(fx);
        const tx = (fx - x0) ** 2 * (3 - 2 * (fx - x0));
        const x1 = (x0 + 1) % n;
        const a = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * tx;
        const b = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * tx;
        field[y * size + x] += (a + (b - a) * ty) * weight;
      }
    }
    sum += weight;
    weight *= 0.55;
  }
  for (let i = 0; i < field.length; i++) field[i] /= sum;
  return field;
}

const rgb = (r, g, b, k = 1) => `rgb(${r * k | 0},${g * k | 0},${b * k | 0})`;

/** Malt eine Schicht: draw(c, gloss) zeichnet Farbe und Glanz, dirt mischt Rauschen darunter. */
function paint(draw, { dirt = 0.25, fine = 0.12, soft, hard, alpha = null }) {
  const make = () => Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE })
    .getContext('2d', { willReadFrequently: true });
  const color = make();
  const gloss = make();
  gloss.fillStyle = '#000';
  gloss.fillRect(0, 0, SIZE, SIZE);
  draw(color, gloss);
  const out = color.getImageData(0, 0, SIZE, SIZE).data;
  const shine = gloss.getImageData(0, 0, SIZE, SIZE).data;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const k = 1 + (soft[i] - 0.5) * 2 * dirt + (hard[i] - 0.5) * 2 * fine;
    const a = alpha ? out[i * 4 + 3] : shine[i * 4];
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, out[i * 4 + c] * k);
    out[i * 4 + 3] = a;
  }
  return new Uint8Array(out.buffer);
}

function facade(random, { wall, columns, rows, window: [w, h], frame, lit = 0.12, joints = 0 }) {
  return (c, g) => {
    c.fillStyle = rgb(...wall);
    c.fillRect(0, 0, SIZE, SIZE);
    if (joints) {
      for (let y = 0; y < SIZE; y += joints) {
        for (let x = -joints * 2; x < SIZE; x += joints * 2) {
          c.fillStyle = rgb(...wall, 0.72 + random() * 0.5);
          c.fillRect(x + ((y / joints) % 2) * joints + 1, y + 1, joints * 2 - 1.5, joints - 1.5);
        }
      }
    }
    const [cw, ch] = [SIZE / columns, SIZE / rows];
    for (let y = 0; y < rows; y++) {
      c.fillStyle = 'rgba(0,0,0,.22)';
      c.fillRect(0, y * ch + ch - 5, SIZE, 5);
      c.fillStyle = 'rgba(255,240,220,.16)';
      c.fillRect(0, y * ch, SIZE, 3);
      for (let x = 0; x < columns; x++) {
        const [px, py, pw, ph] = [x * cw + cw * (1 - w) / 2, y * ch + ch * (1 - h) / 2, cw * w, ch * h];
        c.fillStyle = 'rgba(0,0,0,.4)';
        c.fillRect(px - 5, py - 5, pw + 10, ph + 8);
        c.fillStyle = rgb(...frame);
        c.fillRect(px - 3, py - 3, pw + 6, ph + 6);
        const glow = random() < lit;
        const shade = c.createLinearGradient(0, py, 0, py + ph);
        shade.addColorStop(0, glow ? '#ffd58a' : '#2a323c');
        shade.addColorStop(1, glow ? '#d98f3c' : '#10141a');
        c.fillStyle = shade;
        c.fillRect(px, py, pw, ph);
        if (!glow && random() < 0.4) {
          c.fillStyle = 'rgba(190,180,160,.35)';
          c.fillRect(px, py, pw, ph * (0.2 + random() * 0.5));
        }
        c.fillStyle = rgb(...frame);
        c.fillRect(px + pw / 2 - 1.5, py, 3, ph);
        c.fillRect(px, py + ph * 0.36, pw, 3);
        g.fillStyle = glow ? '#333' : '#e8e8e8';
        g.fillRect(px, py, pw, ph);
      }
    }
  };
}

function corrugated(base, step) {
  return (c, g) => {
    for (let x = 0; x < SIZE; x += step) {
      const shade = c.createLinearGradient(x, 0, x + step, 0);
      [0.62, 1, 1.12, 0.95, 0.62].forEach((k, i) => shade.addColorStop(i / 4, rgb(...base.map((v) => Math.min(255, v * k)))));
      c.fillStyle = shade;
      c.fillRect(x, 0, step, SIZE);
    }
    g.fillStyle = '#383838';
    g.fillRect(0, 0, SIZE, SIZE);
  };
}

function rust(c, random, amount) {
  for (let i = 0; i < amount; i++) {
    const x = random() * SIZE;
    const y = random() * SIZE;
    const length = 30 + random() * 150;
    const shade = c.createLinearGradient(0, y, 0, y + length);
    shade.addColorStop(0, `rgba(96,48,20,${0.25 + random() * 0.35})`);
    shade.addColorStop(1, 'rgba(96,48,20,0)');
    c.fillStyle = shade;
    c.fillRect(x, y, 2 + random() * 9, length);
  }
}

/** Plakatwand; eigene, erfundene Namen. */
function poster(from, to, title, line, ink) {
  return (c, g) => {
    const back = c.createLinearGradient(0, 0, SIZE, SIZE);
    back.addColorStop(0, from);
    back.addColorStop(1, to);
    c.fillStyle = back;
    c.fillRect(0, 0, SIZE, SIZE);
    c.fillStyle = 'rgba(255,255,255,.13)';
    for (let i = -2; i < 7; i++) {
      c.beginPath();
      c.moveTo(i * 110, SIZE);
      c.lineTo(i * 110 + 50, SIZE);
      c.lineTo(i * 110 + 250, 0);
      c.lineTo(i * 110 + 200, 0);
      c.fill();
    }
    c.fillStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'italic 900 200px system-ui, sans-serif';
    c.setTransform(Math.min(1, 460 / c.measureText(title).width), 0, 0, 1.25, SIZE / 2, SIZE * 0.42);
    c.fillText(title, 0, 0);
    c.font = '700 60px system-ui, sans-serif';
    c.setTransform(Math.min(1, 430 / c.measureText(line).width), 0, 0, 1.4, SIZE / 2, SIZE * 0.8);
    c.fillText(line, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#222';
    g.fillRect(0, 0, SIZE, SIZE);
  };
}

/** Alle Schichten hintereinander als Bytes. */
export function paintTextures() {
  const random = createRandom(2005);
  const soft = noiseField(SIZE, 4, 6, random);
  const hard = noiseField(SIZE, 128, 2, random);
  const base = { soft, hard };
  const fill = (...color) => (c) => { c.fillStyle = rgb(...color); c.fillRect(0, 0, SIZE, SIZE); };
  const cracks = (c, count) => {
    c.strokeStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < count; i++) {
      let [x, y, a] = [random() * SIZE, random() * SIZE, random() * 7];
      c.lineWidth = 0.6 + random() * 1.4;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 14; k++) {
        a += (random() - 0.5) * 1.3;
        x += Math.cos(a) * 14;
        y += Math.sin(a) * 14;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  };
  const layers = {
    asphalt: () => paint((c, g) => { fill(74, 72, 72)(c); cracks(c, 9); g.fillStyle = '#404040'; g.fillRect(0, 0, SIZE, SIZE); }, { ...base, dirt: 0.3, fine: 0.55 }),
    concrete: () => paint((c, g) => {
      fill(150, 143, 130)(c);
      cracks(c, 6);
      c.fillStyle = 'rgba(0,0,0,.3)';
      c.fillRect(0, 0, SIZE, 3);
      c.fillRect(0, 0, 3, SIZE);
      g.fillStyle = '#1c1c1c';
      g.fillRect(0, 0, SIZE, SIZE);
    }, { ...base, dirt: 0.38 }),
    brick: () => paint(facade(random, { wall: [138, 78, 54], columns: 4, rows: 4, window: [0.5, 0.58], frame: [190, 178, 156], joints: 8 }), { ...base, dirt: 0.32 }),
    office: () => paint(facade(random, { wall: [156, 142, 118], columns: 5, rows: 4, window: [0.78, 0.6], frame: [70, 66, 60], lit: 0.1 }), { ...base, dirt: 0.28 }),
    metal: () => paint((c, g) => { corrugated([140, 146, 144], 16)(c, g); rust(c, random, 70); }, base),
    grass: () => paint((c) => {
      fill(108, 98, 50)(c);
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = `hsla(${32 + random() * 38},${35 + random() * 30}%,${18 + random() * 30}%,.6)`;
        c.fillRect(random() * SIZE, random() * SIZE, 2, 3 + random() * 7);
      }
    }, { ...base, dirt: 0.45 }),
    leaves: () => paint((c) => {
      // Zweige statt einer runden Scheibe: Büschel mit Lücken bis zum Rand
      const twigs = Array.from({ length: 26 }, () => [random() * 7, 40 + Math.sqrt(random()) * 165, 26 + random() * 34]);
      for (let i = 0; i < 900; i++) {
        const [angle, reach, spread] = twigs[i % twigs.length];
        const a = angle + (random() - 0.5) * 0.35;
        const r = reach + (random() + random() - 1) * spread * 1.4;
        c.save();
        c.translate(SIZE / 2 + Math.cos(a) * r, SIZE / 2 + Math.sin(a) * r);
        c.rotate(random() * 7);
        c.fillStyle = `hsl(${20 + random() * 34},${48 + random() * 24}%,${17 + random() * 27}%)`;
        c.beginPath();
        c.ellipse(0, 0, 7 + random() * 9, 4 + random() * 4, 0, 0, 7);
        c.fill();
        c.restore();
      }
    }, { ...base, alpha: true }),
    steel: () => paint((c, g) => { fill(126, 128, 130)(c); g.fillStyle = '#707070'; g.fillRect(0, 0, SIZE, SIZE); }, { ...base, dirt: 0.15, fine: 0.05 }),
    container: () => paint((c, g) => {
      corrugated([205, 205, 205], 32)(c, g);
      c.fillStyle = 'rgba(0,0,0,.35)';
      c.fillRect(0, 0, SIZE, 16);
      c.fillRect(0, SIZE - 16, SIZE, 16);
      c.fillStyle = 'rgba(255,255,255,.8)';
      c.font = '900 110px system-ui, sans-serif';
      c.setTransform(0.8, 0, 0, 1.5, 40, 300);
      c.fillText('NORDKAI', 0, 0);
      c.setTransform(1, 0, 0, 1, 0, 0);
      rust(c, random, 45);
    }, base),
    signA: () => paint(poster('#f0a51e', '#c4380e', 'VOLT 9', 'FÜR LANGE NÄCHTE', '#1c0d06'), { ...base, dirt: 0.12, fine: 0.03 }),
    signB: () => paint(poster('#173a56', '#0a1420', 'NORDKAI', 'HAFEN · LAGER · FRACHT', '#ffe2ad'), { ...base, dirt: 0.12, fine: 0.03 }),
    shops: () => paint((c, g) => {
      fill(92, 82, 72)(c);
      for (let i = 0; i < 3; i++) {
        const x = i * SIZE / 3 + 12;
        const w = SIZE / 3 - 24;
        c.fillStyle = i === 1 ? '#6d6a64' : '#191d22';
        c.fillRect(x, 150, w, SIZE - 150);
        if (i === 1) for (let y = 150; y < SIZE; y += 14) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x, y, w, 4); }
        else {
          c.fillStyle = '#c98f4a';
          c.fillRect(x + 8, 210, w - 16, 130);
          c.fillStyle = '#3b3f45';
          c.fillRect(x + w / 2 - 3, 150, 6, SIZE);
          g.fillStyle = '#ccc';
          g.fillRect(x, 150, w, SIZE - 150);
        }
        c.fillStyle = ['#8e2f1f', '#2f5d55', '#a37a2c'][i];
        c.fillRect(x, 60, w, 74);
        c.fillStyle = '#f3e6c9';
        c.font = '900 46px system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(['BAR', 'LAGER', 'KIOSK'][i], x + w / 2, 114);
      }
    }, base),
    chevron: () => paint((c) => {
      fill(22, 20, 18)(c);
      c.strokeStyle = '#f2b51c';
      c.lineWidth = 105;
      c.beginPath();
      c.moveTo(150, -30);
      c.lineTo(350, 256);
      c.lineTo(150, 542);
      c.stroke();
    }, { ...base, dirt: 0.2 }),
    lamp: () => paint(fill(255, 214, 140), { ...base, dirt: 0, fine: 0 }),
    plate: () => paint((c) => {
      fill(222, 216, 198)(c);
      c.fillStyle = '#1b2b52';
      c.fillRect(0, 0, 54, SIZE);
      c.fillStyle = '#16130f';
      c.font = '800 200px system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.setTransform(430 / c.measureText('HR·V 905').width, 0, 0, 2, 284, 270);
      c.fillText('HR·V 905', 0, 0);
      c.setTransform(1, 0, 0, 1, 0, 0);
    }, { ...base, dirt: 0.12, fine: 0.03 }),
    signC: () => paint(poster('#7d1a24', '#2b0a12', 'KURVE 7', 'WERKSTATT & REIFEN', '#ffd9a0'), { ...base, dirt: 0.12, fine: 0.03 }),
  };
  const all = new Uint8Array(SIZE * SIZE * 4 * LAYERS.length);
  LAYERS.forEach((name, i) => all.set(layers[name](), i * SIZE * SIZE * 4));
  return all;
}

/** 256 × 256, vier unabhängige Rauschfelder für Pfützen, Unebenheiten und Wolken. */
export function paintNoise() {
  const random = createRandom(77);
  const size = 256;
  const fields = [[4, 6], [4, 6], [16, 4], [16, 4]].map(([cells, octaves]) => noiseField(size, cells, octaves, random));
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = fields[k][i] * 255;
  return { size, data: out };
}
