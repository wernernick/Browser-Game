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
