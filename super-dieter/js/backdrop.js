// Super Dieter – Hintergründe in drei Ebenen je Welt: Himmel, fern, nah. Die Ebenen
// ziehen langsamer als die Landschaft. Alles sind Rechtecke in blassen Farben ohne
// dunklen Umriss, damit Figuren und Kisten davor klar zu sehen sind.
//
//   paintBackdrop(g, canvas, world, x, y, bottom, time, cached)
//       x, y: Kamera in Pixeln; bottom: ihr tiefster Stand in dieser Karte.
//       cached(key, make) merkt sich gemalte Ebenen.
//   sceneryOf(world)            { pit, bands, layers } für render3d.js; paintLayer(ebene) → Canvas, LAYER_HEIGHT hoch
//   placeLayer(layers, i, height, x, y, bottom, time)   → { shift, top }: Verschiebung und Oberkante im Bild

const DEPTH = 40;                // Höhe der dunklen Tiefe unten im Bild
const H = 208;                   // höher als jedes Bild (13 Felder)

/** Hügel aus Stufen, Mitte cx, Breite unten w. */
function hill(r, color, cx, base, w, h, step = 4) {
  const n = Math.ceil(h / step);
  for (let i = 0; i < n; i++) {
    const half = Math.round((w / 2) * Math.sqrt(1 - (i / n) ** 2));
    r(color, cx - half, base - (i + 1) * step, half * 2, step);
  }
}

function cloud(r, color, x, y, w) {
  r(color, x, y, w, 6);
  r(color, x + 5, y - 4, w - 14, 4);
  r(color, x + 9, y - 8, Math.round(w * 0.35), 4);
}

/**
 * Je Welt: Himmel in Streifen, dann Ebenen { width, speed, paint(r) }. r(color, x, y, w, h)
 * malt über den Rand hinaus wieder von links weiter; die Grundlinie ist H.
 */
const WORLDS = {
  garden: {
    pit: '#5f9fb8',
    bands: [['#8fe0ff', 0], ['#a9e9ff', 0.45], ['#c9f3ff', 0.7]],
    layers: [
      { width: 320, speed: 0.08, drift: 3, paint(r) {
        cloud(r, '#ffffff', 20, 62, 44); cloud(r, '#ffffff', 130, 40, 60); cloud(r, '#ffffff', 236, 72, 36);
      } },
      { width: 288, speed: 0.22, paint(r) {
        hill(r, '#a5e6c0', 60, H, 200, 84); hill(r, '#a5e6c0', 210, H, 190, 100);
        hill(r, '#8bdcaa', 140, H, 180, 64); hill(r, '#8bdcaa', 280, H, 170, 58);
      } },
      { width: 256, speed: 0.45, paint(r) {
        // Lauben, Sonnenblumen und Lattenzaun
        for (const [x, wall, roof] of [[24, '#ffd9b8', '#f0a08a'], [150, '#d9e2ff', '#a9b4ee']]) {
          r(wall, x, H - 62, 48, 40);
          for (let i = 0; i < 6; i++) r(roof, x - 6 + i * 5, H - 66 - i * 4, 60 - i * 10, 4);
          r('#ffffff', x + 8, H - 54, 14, 14);
          r(roof, x + 14, H - 54, 2, 14);
          r(roof, x + 30, H - 52, 12, 30);
        }
        for (const x of [96, 112, 226]) {
          r('#74c987', x + 4, H - 62, 2, 40);
          r('#ffe07a', x, H - 70, 10, 10);
          r('#ffe07a', x + 2, H - 72, 6, 14);
          r('#dba463', x + 3, H - 67, 4, 4);
        }
        for (let x = 0; x < 256; x += 16) {
          r('#fff3cf', x, H - 36, 10, 36);
          r('#fff3cf', x + 2, H - 38, 6, 2);
        }
        r('#ecd9a4', 0, H - 28, 256, 4);
        r('#74d08a', 0, H - 12, 256, 12);
      } },
    ],
  },
  woods: {
    pit: '#3f7f86',
    bands: [['#c4f0dc', 0], ['#d8f5dc', 0.4], ['#ecf9dc', 0.65]],
    layers: [
      { width: 320, speed: 0.08, drift: 0, paint(r) {
        r('#fffbe0', 212, 40, 28, 28); r('#fffbe0', 216, 36, 20, 36); r('#fffbe0', 208, 44, 36, 20);
        hill(r, '#b2e4cf', 60, H, 220, 96); hill(r, '#b2e4cf', 230, H, 240, 76);
      } },
      { width: 256, speed: 0.22, paint(r) {
        // Tannen in zwei Höhen
        for (const [x, h] of [[16, 120], [70, 92], [118, 132], [170, 100], [222, 116]]) {
          r('#93d1b8', x - 2, H - h, 5, h);
          for (let i = 0; i < 7; i++) r('#93d1b8', x - 6 - i * 3, H - h + i * 12 + 6, 13 + i * 6, 8);
        }
        r('#93d1b8', 0, H - 26, 256, 26);
      } },
      { width: 288, speed: 0.45, paint(r) {
        // Kahle Moorbirken, Schilf und Nebel
        for (const [x, h] of [[30, 200], [128, 200], [206, 200]]) {
          r('#7cbfa8', x, H - h, 12, h);
          r('#a5dcc6', x + 2, H - h, 3, h);
          for (let i = 0; i < 6; i++) r('#64a892', x + (i % 2) * 6, H - 178 + i * 27, 6, 2);
          r('#7cbfa8', x - 16, H - 128, 16, 4); r('#7cbfa8', x - 18, H - 140, 4, 14);
          r('#7cbfa8', x + 12, H - 104, 18, 4); r('#7cbfa8', x + 28, H - 118, 4, 16);
        }
        for (let x = 6; x < 288; x += 22) {
          r('#64a892', x, H - 42 - (x % 3) * 5, 2, 42);
          r('#a2836e', x - 1, H - 50 - (x % 3) * 5, 4, 10);
        }
        r('#7cbfa8', 0, H - 16, 288, 16);
      } },
    ],
  },
  roofs: {
    pit: '#8a6fb0',
    bands: [['#b9b4ff', 0], ['#d3bfff', 0.35], ['#efc9f2', 0.58], ['#ffd6d6', 0.78]],
    layers: [
      { width: 320, speed: 0.08, drift: 4, paint(r) {
        r('#ffeccc', 60, 90, 36, 28); r('#ffeccc', 66, 84, 24, 40);
        cloud(r, '#ece4ff', 150, 50, 64); cloud(r, '#ece4ff', 256, 84, 46);
      } },
      { width: 256, speed: 0.22, paint(r) {
        // Ferne Stadt mit Kirchturm und Kuppel
        const tower = (x, w, h) => {
          r('#d9a6d9', x, H - h, w, h);
          for (let y = H - h + 8; y < H - 20; y += 12) for (let i = x + 4; i < x + w - 4; i += 8) r('#f2c4e2', i, y, 4, 6);
        };
        tower(0, 34, 74); tower(38, 26, 96); tower(70, 40, 64); tower(116, 22, 112); tower(142, 44, 80); tower(192, 28, 100); tower(224, 32, 68);
        for (let i = 0; i < 6; i++) r('#d9a6d9', 118 + i * 2, H - 116 - i * 4, 18 - i * 3, 4);
        hill(r, '#d9a6d9', 164, H - 80, 36, 16);
      } },
      { width: 288, speed: 0.45, paint(r) {
        // Nahe Dächer mit Schornsteinen und Antennen
        for (const [x, w, h] of [[0, 92, 48], [100, 84, 64], [192, 90, 52]]) {
          r('#c98fc0', x + 6, H - h, w - 12, h);
          for (let i = 0; i < 7; i++) r('#b57ab5', x + i * 5, H - h - i * 4, w - i * 10, 4);
          r('#c98fc0', x + 18, H - h - 34, 12, 26); r('#b57ab5', x + 16, H - h - 38, 16, 5);
          r('#ffe3a8', x + 26, H - h + 14, 12, 12); r('#ffe3a8', x + 52, H - h + 14, 12, 12);
        }
        r('#b57ab5', 150, H - 122, 2, 36); r('#b57ab5', 142, H - 118, 18, 2); r('#b57ab5', 145, H - 112, 12, 2);
      } },
    ],
  },
  glass: {
    pit: '#4f8f86',
    bands: [['#bfeee4', 0], ['#d2f6ec', 0.4], ['#e6fbef', 0.7]],
    layers: [
      { width: 320, speed: 0.06, paint(r) {
        // Glasdach mit weißen Streben, dahinter Wolken
        cloud(r, '#f2fffa', 40, 66, 50); cloud(r, '#f2fffa', 200, 50, 62);
        for (let x = 0; x < 320; x += 40) {
          r('#f7fffc', x, 0, 4, H);
          for (let i = 0; i < 6; i++) r('#e2faf3', x + 10 + i * 3, 126 - i * 6, 3, 10);
        }
        for (const y of [30, 84, 138]) r('#f7fffc', 0, y, 320, 4);
      } },
      { width: 288, speed: 0.22, paint(r) {
        // Palmen und Bananenstauden
        for (const [x, h] of [[44, 128], [142, 104], [232, 138]]) {
          for (let i = 0; i < h; i += 8) r(i % 16 ? '#9fd4b4' : '#8fc8a6', x + Math.round(Math.sin(i / 40) * 4), H - i - 8, 8, 8);
          const [tx, ty] = [x + Math.round(Math.sin(h / 40) * 4) + 4, H - h - 4];
          for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
            r('#8fd8b0', tx + side * i * 4 - 2, ty - 8 + Math.round((i - 3) ** 2 * 0.7), 5, 7);
            r('#a5e2c0', tx + side * i * 3 - 2, ty - 16 + Math.round(i * i * 0.25), 4, 5);
          }
        }
        hill(r, '#a5e2c0', 90, H, 150, 56); hill(r, '#8fd8b0', 200, H, 160, 44); hill(r, '#a5e2c0', 288, H, 90, 38);
      } },
      { width: 256, speed: 0.45, paint(r) {
        // Pflanztische mit Töpfen, Gießrohre
        for (const x of [12, 140]) {
          r('#f3e2c4', x, H - 54, 96, 6); r('#dcc6a0', x, H - 48, 96, 3);
          r('#dcc6a0', x + 8, H - 48, 5, 48); r('#dcc6a0', x + 83, H - 48, 5, 48);
          [0, 1, 2, 3].forEach((i) => {
            const px = x + 8 + i * 22;
            r('#eab096', px, H - 66, 14, 12); r('#f3c4ae', px - 1, H - 68, 16, 4);
            const leaf = i % 2 ? '#7fcfa0' : '#6cc496';
            r(leaf, px + 5, H - 90, 4, 22); r(leaf, px, H - 86, 5, 4); r(leaf, px + 9, H - 80, 5, 4); r(leaf, px + 1, H - 76, 4, 4);
            if (i % 2) r('#ffc0d8', px + 3, H - 96, 8, 8);
          });
        }
        r('#79c8a4', 0, H - 14, 256, 14);
        for (let x = 4; x < 256; x += 18) { r('#79c8a4', x, H - 22, 3, 10); r('#79c8a4', x + 4, H - 19, 6, 6); }
      } },
    ],
  },
  frost: {
    pit: '#254a78',
    bands: [['#3f72ab', 0], ['#5590c4', 0.4], ['#74b0da', 0.7]],
    layers: [
      { width: 256, speed: 0.1, paint(r) {
        // Kachelwand der Halle mit Lüftern
        for (let y = 20; y < H; y += 28) r('#4a80b6', 0, y, 256, 2);
        for (const x of [36, 164]) {
          r('#4a80b6', x, H - 176, 56, 56); r('#6ea4d2', x + 4, H - 172, 48, 48);
          r('#4a80b6', x + 24, H - 170, 8, 44); r('#4a80b6', x + 6, H - 152, 44, 8); r('#93c4e6', x + 23, H - 153, 10, 10);
        }
      } },
      { width: 288, speed: 0.24, paint(r) {
        // Hochregale mit Kisten
        for (const x of [8, 152]) {
          for (const i of [0, 44, 88, 124]) r('#4d7fb4', x + i, H - 156, 4, 156);
          for (const y of [40, 82, 124, 152]) r('#4d7fb4', x, H - y, 128, 4);
          for (const [i, y, w, h, c] of [[6, 40, 30, 22, 0], [52, 40, 22, 30, 1], [94, 40, 26, 18, 0], [8, 82, 22, 26, 1], [54, 82, 30, 20, 0], [96, 82, 22, 28, 1], [6, 124, 32, 18, 0], [94, 124, 24, 22, 1]]) {
            r(c ? '#83b4da' : '#93c0e0', x + i, H - y - h, w, h); r('#b4d8ee', x + i, H - y - h, w, 4);
          }
        }
      } },
      { width: 256, speed: 0.45, paint(r) {
        // Eiszapfen am Rohr, Schneehaufen und Fässer
        r('#8fb8d8', 0, H - 190, 256, 8); r('#b4d8ee', 0, H - 190, 256, 3);
        for (let x = 6; x < 250; x += 17) {
          const n = 2 + ((x * 7) % 4);
          for (let i = 0; i < n; i++) r('#cbe8f8', x + i, H - 182 + i * 6, 9 - i * 2, 6);
        }
        for (const x of [70, 196]) { r('#6f9fcc', x, H - 48, 26, 48); r('#8fb8d8', x + 3, H - 48, 5, 48); r('#5a8abc', x, H - 36, 26, 3); r('#5a8abc', x, H - 18, 26, 3); }
        hill(r, '#a9cfe8', 34, H, 90, 34); hill(r, '#a9cfe8', 146, H, 100, 26); hill(r, '#a9cfe8', 236, H, 70, 36);
        r('#a9cfe8', 0, H - 10, 256, 10);
      } },
    ],
  },
  factory: {
    pit: '#33356e',
    bands: [['#4d4f96', 0], ['#5a5fa8', 0.5]],
    layers: [
      { width: 256, speed: 0.12, paint(r) {
        // Hallenfenster
        for (const x of [16, 100, 184]) {
          r('#6f78c4', x, H - 178, 56, 74);
          for (const i of [0, 1, 2]) for (const j of [0, 1, 2]) r('#8f9ce0', x + 4 + i * 17, H - 174 + j * 23, 14, 20);
          r('#b5c0f2', x + 4, H - 174, 6, 4); r('#b5c0f2', x + 21, H - 151, 6, 4);
        }
        r('#454788', 0, H - 88, 256, 6);
      } },
      { width: 288, speed: 0.28, paint(r) {
        // Rohre und Kessel
        r('#6a6fbb', 0, H - 132, 288, 10); r('#8087d0', 0, H - 132, 288, 3);
        for (const x of [40, 180]) {
          r('#6a6fbb', x, H - 200, 12, 200); r('#8087d0', x + 2, H - 200, 3, 200);
          r('#7a80c8', x - 3, H - 136, 18, 18); r('#7a80c8', x - 3, H - 70, 18, 6);
        }
        r('#6a6fbb', 86, H - 76, 64, 76); r('#6a6fbb', 92, H - 82, 52, 6); r('#8087d0', 92, H - 72, 6, 64);
        r('#52569c', 108, H - 58, 20, 20); r('#f0a0b8', 112, H - 54, 12, 12);
      } },
      { width: 256, speed: 0.45, paint(r) {
        // Zahnräder und Geländer
        for (const [x, y, s] of [[60, 44, 22], [200, 60, 30]]) {
          for (const [w, h] of [[2.3, 0.5], [0.5, 2.3], [1.9, 1.3], [1.3, 1.9]]) {
            r('#474a90', Math.round(x - (s * w) / 2), Math.round(H - y - (s * h) / 2), Math.round(s * w), Math.round(s * h));
          }
          r('#6a6fbb', x - 5, H - y - 5, 10, 10);
        }
        r('#474a90', 0, H - 26, 256, 4); r('#474a90', 0, H - 14, 256, 14);
        for (let x = 0; x < 256; x += 32) r('#474a90', x, H - 26, 4, 26);
      } },
    ],
  },
};

export const LAYER_HEIGHT = H;
export const sceneryOf = (world) => WORLDS[world] ?? WORLDS.garden;

export function paintLayer({ width, paint }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = H;
  const g = canvas.getContext('2d');
  paint((color, x, y, w, h) => {
    g.fillStyle = color;
    for (const shift of [-width, 0, width]) g.fillRect(x + shift, y, w, h);
  });
  return canvas;
}

export function placeLayer(layers, i, height, x, y, bottom, time) {
  const layer = layers[i];
  // Unten am Bildrand, wenn die Kamera ganz unten steht; in Türmen sinkt alles sacht ab.
  const up = Math.max(0, bottom - y) * layer.speed * 0.35;
  return {
    shift: (x * layer.speed + time * (layer.drift ?? 0)) % layer.width,
    top: height - H - DEPTH + 6 - (layers.length - 1 - i) * 8 + Math.min(up, 90) - Math.max(0, y - bottom),
  };
}

export function paintBackdrop(g, canvas, world, x, y, bottom, time, cached) {
  const { width, height } = canvas;
  const { pit, bands, layers } = sceneryOf(world);
  bands.forEach(([color, from], i) => {
    const top = Math.round(from * height);
    g.fillStyle = color;
    g.fillRect(0, top, width, Math.round((bands[i + 1]?.[1] ?? 1) * height) - top);
  });
  let edge = height;
  layers.forEach((layer, i) => {
    const image = cached(`hinten/${world}/${i}`, () => paintLayer(layer));
    const place = placeLayer(layers, i, height, x, y, bottom, time);
    const [shift, top] = [Math.round(place.shift), Math.round(place.top)];
    for (let left = -shift; left < width; left += layer.width) g.drawImage(image, left, top);
    edge = top + H - 6;
  });
  // Darunter, sichtbar nur in Lücken: dunkle Tiefe statt etwas, das wie Boden aussieht
  if (edge < height) {
    g.fillStyle = pit;
    g.fillRect(0, edge, width, height - edge);
  }
}
