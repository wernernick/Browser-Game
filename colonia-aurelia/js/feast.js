// Colonia Aurelia – Fest zum fertigen Wahrzeichen: Nachthimmel mit Feuerwerk über der Säule.
//
//   const feast = createFeast(canvas)
//   feast.start()   zeichnet, solange der Bereich sichtbar ist, höchstens DURATION Sekunden
//   feast.stop()
// Wer im System „Bewegung reduzieren“ gewählt hat, sieht ein stehendes Bild.

import { paintIcon } from './render.js';

const TAU = Math.PI * 2;
const DURATION = 24;
const COLORS = ['#ffd76a', '#ff8f6b', '#8fd6ff', '#c9f08a', '#f3b0ff', '#fff3cf'];
const GRAVITY = 26;        // Pixel je s²
const SPARKS = 34;

/** Ein Funkenkranz; t = Sekunden seit dem Knall. */
function drawBurst(c, { x, y, color, sparks, life }, t) {
  const age = t / life;
  c.strokeStyle = color;
  c.lineWidth = 1.8;
  c.lineCap = 'round';
  c.globalAlpha = Math.max(0, 1 - age * age);
  c.beginPath();
  for (const { angle, speed } of sparks) {
    const at = (time) => {
      const reach = speed * (1 - Math.exp(-2.2 * time)) / 2.2;   // die Luft bremst
      return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach + GRAVITY * time * time / 2];
    };
    c.moveTo(...at(Math.max(0, t - 0.14)));
    c.lineTo(...at(t));
  }
  c.stroke();
  c.globalAlpha = 1;
}

function makeBurst(width, height, at) {
  const speed = height * (0.55 + Math.random() * 0.35);
  return {
    at,
    x: width * (0.12 + Math.random() * 0.76),
    y: height * (0.16 + Math.random() * 0.34),
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    life: 1.5 + Math.random() * 0.6,
    sparks: Array.from({ length: SPARKS }, (_, i) => ({
      angle: (i / SPARKS) * TAU + Math.random() * 0.12, speed: speed * (0.55 + Math.random() * 0.45),
    })),
  };
}

export function createFeast(canvas) {
  const column = document.createElement('canvas');
  const stars = Array.from({ length: 40 }, () => [Math.random(), Math.random() * 0.75, 0.5 + Math.random()]);
  let running = 0;           // Kennung des laufenden Fests, 0 = keins

  function scene(c, width, height) {
    const sky = c.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#141a3a');
    sky.addColorStop(0.7, '#4a3050');
    sky.addColorStop(1, '#8a4a3a');
    c.fillStyle = sky;
    c.fillRect(0, 0, width, height);
    c.fillStyle = 'rgba(255, 244, 214, .8)';
    for (const [x, y, r] of stars) c.fillRect(x * width, y * height, r, r);
    c.fillStyle = '#2d2418';
    c.beginPath();
    c.ellipse(width / 2, height + 14, width * 0.7, 42, 0, 0, TAU);
    c.fill();
  }

  function start() {
    const id = ++running;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width) return;
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const size = Math.round(height * 0.84);
    paintIcon(column, 'monument', size);
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let bursts = [];
    let next = 0.2;
    const paint = (time) => {
      scene(c, width, height);
      for (const burst of bursts) drawBurst(c, burst, time - burst.at);
      c.drawImage(column, (width - size) / 2, height * 0.97 - size, size, size);
    };
    if (still) {
      bursts = [0.2, 0.35, 0.5].map((at) => makeBurst(width, height, at));
      paint(1);
      return;
    }
    let begin = null;
    const frame = (now) => {
      if (id !== running || !canvas.isConnected || canvas.clientWidth === 0) return;
      begin ??= now;
      const time = (now - begin) / 1000;
      if (time > next && time < DURATION - 2) {
        bursts.push(makeBurst(width, height, time));
        next = time + 0.35 + Math.random() * 0.55;
      }
      bursts = bursts.filter((burst) => time - burst.at < burst.life);
      paint(time);
      if (time < DURATION) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  return { start, stop() { running++; } };
}
