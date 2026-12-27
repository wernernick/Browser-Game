// Flipper – zeichnet den Tisch. Maße kommen immer aus den Tischdaten (tables.js), nie von hier.
//
// Drei Leinwände liegen übereinander in #world: #back (Spielfeld, ruhend), #game (Lampen,
// Kugeln, Flipper, je Bild neu) und #front (Rampen als offene Schienen und die Schürze unten,
// ruhend). Kugeln auf der Rampe (Ebene 1) liegen als eigene Elemente darüber. Die Kamera im
// Querformat und das Wackeln verschieben nur #world.
//
//   const view = createRenderer(world, table)
//   view.resize(width, height, portrait)   Platz in CSS-px; Hochformat zeigt den ganzen Tisch.
//                                          Rückgabe { width, height } des sichtbaren Ausschnitts
//   view.repaint()                         ruhende Teile neu zeichnen (nach loadFont())
//   view.handle(events)                    Ereignisse der Physik: Leuchten, Funken, Wackeln
//   view.handleRules(events)               Ereignisse der Regeln: Punkte am Bauteil, Blitz
//   view.draw(dt, machine, rules)          je Bild; ohne machine läuft das Lichterspiel des
//                                          Titelbilds. dt 0 = Standbild (Pause)
//   view.effects = false                   keine Blitze, kein Wackeln, keine Funken
//   view.reset()                           Kamera und Leuchten auf Anfang (neue Kugel)
//   view.apron                             Schürze unten in CSS-px { left, top, width, height },
//                                          bezogen auf den Ausschnitt; dort sitzt die Stoßtaste
//   drawPlan(canvas, table, width)         Tischplan für die Anleitung mit Nummern je Aufgabe

import { FIELD, PHYSICS, RULES } from './config.js';
import { Machine } from './engine.js';
import { TONES, boothOf, traceIcon } from './icons.js';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const R = PHYSICS.ballRadius;
const NIGHT = '#0c0520';
const FONT = 'Kirmes, ui-monospace, Menlo, monospace';
const MAX_PIXELS = 2.4e6;          // je Leinwand; mehr bremst Handys, ohne schöner zu sein
const VIEW_HEIGHT = 50;            // so viele cm sind im Querformat mindestens zu sehen
const PAN = 480;                   // schnellster Schwenk der Kamera in cm je Sekunde
const BLINK = 1.5;                 // Lampen: Wechsel je Sekunde
const FLASH_GAP = 0.36;            // zwischen zwei Blitzen: unter drei je Sekunde
const GLOW_TIME = 0.4;
const MAX_SPARKS = 70;
const TRAIL = 7;

/**
 * Bemalung je Tisch. fills und labels meinen Bauteile; fehlt eines, entfällt die Bemalung.
 * fills reiht die Punkte der Bauteile zu einer Fläche auf, '-' davor heißt rückwärts.
 */
const ART = {
  'midnight-fair': {
    wheel: { pos: [23.75, 62.5], radius: 8.4 },
    factor: [23.75, 76.5],
    fills: [
      { ids: ['island-side-left', 'island-roof-left', '-island-left'], tone: TONES.violet },
      { ids: ['island-side-right', 'island-roof-right', '-island-right'], tone: TONES.violet },
      { ids: ['gallery-top', 'gallery-back', 'gallery-bottom'], tone: TONES.yellow },
      { ids: ['upper-block', 'star-side', 'star-bottom'], tone: TONES.pink },
      { ids: ['sling-back-left'], tone: TONES.pink },
      { ids: ['sling-back-right'], tone: TONES.pink },
    ],
    labels: [
      { id: 'lottery', text: 'LOSBUDE', shift: [0, 4.6], size: 1.6 },
      { id: 'scooter-3', text: 'AUTOSCOOTER', shift: [0, 4.6], size: 1.3 },
    ],
  },
};

const middle = (part) => {
  if (part.pos) return part.pos;
  const [a, b] = [part.points[0], part.points.at(-1)];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
const layerOf = (part) => part.layer ?? 0;
const unit = ([x, y]) => { const n = Math.hypot(x, y) || 1; return [x / n, y / n]; };
const isLeft = ([x]) => x < FIELD.width / 2;

/** Farbe eines Bauteils: die der Bude, zu der es gehört. */
function toneOf(table, part) {
  const matches = ({ group }) => group === part.id || group === part.group;
  const mission = table.missions.find((m) => matches(m.start)) ?? table.missions.find((m) => matches(m.goal));
  if (mission) return boothOf(mission.id).tone;
  return { lane: TONES.yellow, sling: TONES.pink, bumper: TONES.pink, hole: TONES.orange }[part.type] ?? TONES.cyan;
}

/** Rechte Kante des Spielfelds neben der Abschussbahn, aus der Lage des Abschusses. */
function innerRight(table) {
  const plunger = table.parts.find((p) => p.type === 'plunger');
  const lane = table.parts.filter((p) => p.type === 'wall' && layerOf(p) === 0)
    .flatMap((p) => p.points.map(([x]) => x)).filter((x) => x < plunger.pos[0]);
  return plunger.pos[0] > FIELD.width / 2 ? Math.max(FIELD.width / 2, ...lane) : FIELD.width;
}

/** Oberkante der Schürze: knapp unter den tiefsten Flipperspitzen. */
function apronTop(table) {
  const tips = table.parts.filter((p) => p.type === 'flipper').map((p) => {
    const { length, rest } = { ...PHYSICS.flipper, ...p };
    return p.pos[1] + Math.sin(rest * RAD) * length + PHYSICS.flipper.radius;
  });
  return Math.min(FIELD.height - 8, Math.max(...tips) + 1.5);
}

/** Lampen im Spielfeld: je Bauteil eine, davor oder darauf. */
function insertsOf(table) {
  const inserts = [];
  const centre = [innerRight(table) / 2, FIELD.height * 0.62];
  for (const part of table.parts) {
    const tone = toneOf(table, part);
    const [x, y] = middle(part);
    if (part.type === 'ramp' && part.to === 0) {
      // Der Pfeil gehört an die Auffahrt, gemeldet und beleuchtet wird der Ausgang.
      const entry = table.parts.filter((p) => p.type === 'ramp' && p.to === 1)
        .sort((a, b) => Math.abs(middle(a)[0] - x) - Math.abs(middle(b)[0] - x))[0] ?? part;
      const [ex, ey] = middle(entry);
      const [dx, dy] = unit(entry.dir);
      inserts.push({ id: part.id, shape: 'arrow', x: ex - dx * 4.6, y: ey - dy * 4.6, angle: Math.atan2(dy, dx), size: 2.1, tone });
    } else if (part.type === 'lane') {
      inserts.push({ id: part.id, shape: 'round', x, y, size: part.group === table.roles.lights ? 1.5 : 0.9, tone });
    } else if (part.type === 'spinner') {
      inserts.push({ id: part.id, shape: 'arrow', x, y: y + 5, angle: -Math.PI / 2, size: 1.9, tone });
    } else if (part.type === 'target' || part.type === 'drop') {
      const [a, b] = [part.points[0], part.points.at(-1)];
      let [nx, ny] = unit([b[1] - a[1], a[0] - b[0]]);
      if (nx * (centre[0] - x) + ny * (centre[1] - y) < 0) [nx, ny] = [-nx, -ny];
      const drop = part.type === 'drop';
      inserts.push({ id: part.id, shape: drop ? 'arrow' : 'star', x: x + nx * 2.8, y: y + ny * 2.8, angle: Math.atan2(-ny, -nx), size: drop ? 1.1 : 1.6, tone });
    } else if (part.type === 'hole') {
      inserts.push({ id: part.id, shape: 'ring', x, y, size: PHYSICS.hole.radius + 0.9, tone });
    } else if (part.type === 'bumper') {
      inserts.push({ id: part.id, shape: 'ring', x, y, size: part.radius + 0.7, tone });
    }
  }
  return inserts;
}

/** Plätze der Aufgaben-Lampen auf dem Riesenrad in der Tischmitte. */
function boothsOnWheel(table, { pos, radius }) {
  return table.missions.map((mission, i) => {
    const angle = -Math.PI / 2 + (i * TAU) / table.missions.length;
    return { id: mission.id, x: pos[0] + Math.cos(angle) * radius, y: pos[1] + Math.sin(angle) * radius, ...boothOf(mission.id) };
  });
}

const artOf = (table) => ART[table.id] ?? { wheel: { pos: [innerRight(table) / 2, 62], radius: 8 }, fills: [], labels: [] };

// --- Zeichenhilfen (Einheit cm; `s` = Pixel je cm für Schatten) ---------------------------

function pathOf(part) {
  const path = new Path2D();
  if (part.type === 'arc') path.arc(...part.pos, part.radius, part.from * RAD, part.to * RAD);
  else if (part.radius) path.arc(...part.pos, part.radius, 0, TAU);
  else part.points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  return path;
}

function neon(ctx, path, tone, s, width = 0.55) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = tone;
  ctx.shadowColor = tone;
  ctx.shadowBlur = 1.7 * s;
  ctx.lineWidth = width;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  ctx.globalAlpha *= 0.75;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = width * 0.34;
  ctx.stroke(path);
  ctx.restore();
}

function icon(ctx, name, x, y, size, tone, width = 2) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = tone;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(traceIcon(name));
  ctx.restore();
}

function label(ctx, text, x, y, size, tone) {
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone;
  ctx.fillText(text, x, y);
}

function insertPath({ shape, x, y, size, angle = 0 }) {
  const path = new Path2D();
  const at = (a, r) => [x + Math.cos(angle + a) * r, y + Math.sin(angle + a) * r];
  if (shape === 'arrow') {
    [at(0, size), at(2.3, size), at(Math.PI, size * 0.35), at(-2.3, size)].forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p)));
    path.closePath();
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) path[i ? 'lineTo' : 'moveTo'](x + Math.sin(i * TAU / 10) * size * (i % 2 ? 0.48 : 1), y - Math.cos(i * TAU / 10) * size * (i % 2 ? 0.48 : 1));
    path.closePath();
  } else path.arc(x, y, size, 0, TAU);
  return path;
}

// --- Ruhende Teile ----------------------------------------------------------------------------

function paintNight(ctx, right) {
  const sky = ctx.createRadialGradient(right / 2, 52, 4, right / 2, 52, 66);
  sky.addColorStop(0, '#2a1160');
  sky.addColorStop(0.55, '#180a3c');
  sky.addColorStop(1, NIGHT);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Sterne: feste Streuung, damit jede Größe gleich aussieht
  for (let i = 0; i < 130; i++) {
    const [x, y] = [(i * 37.7) % FIELD.width, (i * 61.3 + (i % 7) * 11) % FIELD.height];
    ctx.fillStyle = i % 5 ? 'rgba(190,170,255,.28)' : 'rgba(255,255,255,.5)';
    ctx.fillRect(x, y, i % 5 ? 0.18 : 0.26, i % 5 ? 0.18 : 0.26);
  }
}

/** Zelte der Kirmes am Horizont, nur angedeutet. */
function paintTents(ctx, right) {
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 0.3;
  const tones = [TONES.pink, TONES.cyan, TONES.yellow];
  for (let i = 0; i < 6; i++) {
    const [x, w, h] = [4 + i * (right - 8) / 5, 5.4, 7 + (i % 3) * 2.4];
    ctx.strokeStyle = tones[i % 3];
    ctx.beginPath();
    ctx.moveTo(x, 86 - h);
    ctx.lineTo(x - w, 86);
    ctx.lineTo(x + w, 86);
    ctx.closePath();
    for (const k of [-0.5, 0, 0.5]) { ctx.moveTo(x, 86 - h); ctx.lineTo(x + w * k, 86); }
    ctx.moveTo(x, 86 - h);
    ctx.lineTo(x, 83.5 - h);
    ctx.lineTo(x + 1.6, 84.2 - h);
    ctx.lineTo(x, 85 - h);
    ctx.stroke();
  }
  ctx.restore();
}

function paintWheel(ctx, table, art, s) {
  const { pos: [x, y], radius } = art.wheel;
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = TONES.cyan;
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  for (const r of [radius, radius * 0.86, radius * 0.36]) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
  for (let i = 0; i < 20; i++) {
    const a = (i * TAU) / 20;
    ctx.moveTo(x + Math.cos(a) * radius * 0.36, y + Math.sin(a) * radius * 0.36);
    ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
  }
  ctx.stroke();
  ctx.restore();
  for (const booth of boothsOnWheel(table, art.wheel)) paintBadge(ctx, booth, false, s);
  paintBadge(ctx, { x, y, icon: 'moon', tone: TONES.violet, size: 2.5 }, false, s);
}

/** Runde Lampe mit Zeichen: dunkel oder leuchtend. */
function paintBadge(ctx, { x, y, icon: name, tone, size = 2.3 }, lit, s) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, size, 0, TAU);
  ctx.fillStyle = lit ? tone : '#1b0d42';
  if (lit) { ctx.shadowColor = tone; ctx.shadowBlur = 2 * s; }
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 0.28;
  ctx.strokeStyle = tone;
  ctx.globalAlpha = lit ? 1 : 0.65;
  ctx.stroke();
  icon(ctx, name, x, y, size * 1.4, lit ? NIGHT : tone, 2.2);
  ctx.restore();
}

function paintInserts(ctx, inserts) {
  for (const insert of inserts) {
    const path = insertPath(insert);
    ctx.save();
    if (insert.shape !== 'ring') {
      ctx.fillStyle = '#1b0d42';
      ctx.fill(path);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = insert.tone;
      ctx.fill(path);
    }
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = insert.tone;
    ctx.lineWidth = insert.shape === 'ring' ? 0.3 : 0.22;
    ctx.stroke(path);
    ctx.restore();
  }
}

const wallTone = (part) => (part.bounce === 'rubber' ? TONES.pink : part.bounce === 'metal' ? TONES.cyan : TONES.violet);

function paintBack(ctx, table, s) {
  const art = artOf(table);
  const right = innerRight(table);
  const byId = new Map(table.parts.map((p) => [p.id, p]));
  paintNight(ctx, right);
  paintTents(ctx, right);

  // Abschussbahn
  if (right < FIELD.width) {
    const shade = ctx.createLinearGradient(0, 30, 0, 44);
    shade.addColorStop(0, 'rgba(6,2,18,0)');
    shade.addColorStop(1, 'rgba(6,2,18,.55)');
    ctx.fillStyle = shade;
    ctx.fillRect(right, 30, FIELD.width - right, FIELD.height);
    ctx.strokeStyle = 'rgba(53,224,255,.25)';
    ctx.lineWidth = 0.25;
    for (let y = 44; y < 92; y += 6) {
      ctx.beginPath();
      ctx.moveTo(right + 1.2, y + 1.2);
      ctx.lineTo((right + FIELD.width) / 2, y);
      ctx.lineTo(FIELD.width - 1.2, y + 1.2);
      ctx.stroke();
    }
  }

  // Flächen hinter den Banden
  for (const { ids, tone } of art.fills) {
    const chain = ids.map((id) => {
      const points = byId.get(id.replace(/^-/, ''))?.points;
      return points && id.startsWith('-') ? [...points].reverse() : points;
    });
    if (chain.includes(undefined)) continue;
    const points = chain.flat();
    const shape = pathOf({ type: 'wall', points });
    shape.closePath();
    ctx.save();
    ctx.fillStyle = '#0a041c';
    ctx.fill(shape);
    ctx.clip(shape);
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = tone;
    ctx.fill(shape);
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = tone;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let d = -FIELD.height; d < FIELD.width; d += 2.2) { ctx.moveTo(d, FIELD.height); ctx.lineTo(d + FIELD.height, 0); }
    ctx.stroke();
    ctx.restore();
  }

  paintWheel(ctx, table, art, s);
  if (art.factor) {
    for (const { x, y, text } of factorLamps(art.factor)) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(x, y, 1.45, 0, TAU);
      ctx.fillStyle = '#1b0d42';
      ctx.fill();
      ctx.lineWidth = 0.2;
      ctx.strokeStyle = TONES.yellow;
      ctx.stroke();
      label(ctx, text, x + 0.1, y + 0.15, 1.6, TONES.yellow);
      ctx.restore();
    }
  }
  paintInserts(ctx, insertsOf(table));
  for (const { id, text, shift, size } of art.labels) {
    if (!byId.has(id)) continue;
    const [x, y] = middle(byId.get(id));
    label(ctx, text, x + shift[0], y + shift[1], size, toneOf(table, byId.get(id)));
  }

  for (const part of table.parts) if (layerOf(part) === 0) paintPart(ctx, table, part, s);
  paintCorners(ctx, table);
}

function paintPart(ctx, table, part, s) {
  const tone = toneOf(table, part);
  const [x, y] = middle(part);
  if (part.type === 'wall') neon(ctx, pathOf(part), wallTone(part), s);
  else if (part.type === 'arc') neon(ctx, pathOf(part), wallTone(part), s, 0.8);
  else if (part.type === 'sling') neon(ctx, pathOf(part), TONES.yellow, s, 0.7);
  else if (part.type === 'target') neon(ctx, pathOf(part), tone, s, 0.9);
  else if (part.type === 'lane') {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = TONES.chrome;
    ctx.lineWidth = 0.18;
    const [a, b] = [part.points[0], part.points.at(-1)];
    const [dx, dy] = unit([b[1] - a[1], a[0] - b[0]]);
    ctx.beginPath();
    ctx.moveTo(x - dx * 1.6, y - dy * 1.6);
    ctx.lineTo(x + dx * 1.6, y + dy * 1.6);
    ctx.stroke();
    ctx.restore();
  } else if (part.type === 'gate') {
    ctx.save();
    ctx.setLineDash([0.9, 0.6]);
    ctx.strokeStyle = TONES.chrome;
    ctx.lineWidth = 0.35;
    ctx.stroke(pathOf(part));
    ctx.restore();
  } else if (part.type === 'drop') {
    // Die Ente steht hinter dem Ziel, also zur Wand hin.
    const side = isLeft([x]) ? -1 : 1;
    icon(ctx, 'duck', x + side * 2.6, y, 2.9, 'rgba(255,224,74,.4)', 2.4);
  } else if (part.type === 'hole') {
    const r = PHYSICS.hole.radius;
    const pit = ctx.createRadialGradient(x, y, 0, x, y, r);
    pit.addColorStop(0, '#000');
    pit.addColorStop(1, '#241046');
    ctx.fillStyle = pit;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    neon(ctx, pathOf({ pos: [x, y], radius: r }), tone, s, 0.35);
  } else if (part.type === 'bumper') {
    const cap = ctx.createRadialGradient(x - part.radius * 0.3, y - part.radius * 0.4, 0, x, y, part.radius);
    cap.addColorStop(0, '#5a2380');
    cap.addColorStop(1, '#260c4c');
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.arc(x, y, part.radius, 0, TAU);
    ctx.fill();
    neon(ctx, pathOf({ pos: [x, y], radius: part.radius - 0.3 }), tone, s, 0.6);
    icon(ctx, 'car', x, y, part.radius * 1.35, '#fff', 1.8);
  } else if (part.type === 'ramp' && part.to === 1) {
    // Blech vor der Auffahrt
    const [a, b] = [part.points[0], part.points.at(-1)];
    const [dx, dy] = unit(part.dir);
    const at = (p, d) => [p[0] - dx * d, p[1] - dy * d];
    const plate = pathOf({ type: 'wall', points: [at(a, 1.6), at(b, 1.6), at(b, -7), at(a, -7)] });
    plate.closePath();
    const steel = ctx.createLinearGradient(...at([x, y], 1.6), ...at([x, y], -7));
    steel.addColorStop(0, 'rgba(219,228,255,.42)');
    steel.addColorStop(1, 'rgba(154,114,255,.12)');
    ctx.fillStyle = steel;
    ctx.fill(plate);
    ctx.strokeStyle = tone;
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    for (const d of [-0.8, -2.8, -4.8]) {
      const [ax, ay] = at([x, y], d);
      ctx.moveTo(ax - dy * 1.3 - dx * 0.9, ay + dx * 1.3 - dy * 0.9);
      ctx.lineTo(ax, ay);
      ctx.lineTo(ax + dy * 1.3 - dx * 0.9, ay - dx * 1.3 - dy * 0.9);
    }
    ctx.stroke();
  }
}

/** Außerhalb der Bögen am Rand: Gehäuse mit Mond und Sternen. */
function paintCorners(ctx, table) {
  for (const arc of table.parts.filter((p) => p.type === 'arc' && layerOf(p) === 0)) {
    const [x, y] = arc.pos;
    if (arc.from !== 180 || arc.to !== 360 || y - arc.radius > 1) continue;
    const shape = new Path2D();
    shape.moveTo(x - arc.radius, y);
    shape.arc(x, y, arc.radius + 0.3, Math.PI, TAU);
    shape.lineTo(FIELD.width, y);
    shape.lineTo(FIELD.width, 0);
    shape.lineTo(0, 0);
    shape.lineTo(0, y);
    shape.closePath();
    ctx.fillStyle = '#080315';
    ctx.fill(shape);
    icon(ctx, 'moon', 4.2, 4.2, 5.4, TONES.yellow, 1.5);
    icon(ctx, 'star', FIELD.width - 4, 4, 4.6, TONES.pink, 1.6);
  }
}

function paintFront(ctx, table, s) {
  for (const part of table.parts) {
    if (layerOf(part) !== 1 || (part.type !== 'wall' && part.type !== 'arc')) continue;
    const path = pathOf(part);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [width, tone] of [[0.85, 'rgba(6,2,18,.7)'], [0.5, '#8fa2d8'], [0.2, '#fff']]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = tone;
      ctx.stroke(path);
    }
    ctx.restore();
  }
  paintApron(ctx, table, s);
}

function paintApron(ctx, table, s) {
  const [right, top] = [innerRight(table), apronTop(table)];
  const sheet = new Path2D();
  sheet.moveTo(0, top - 3);
  sheet.lineTo(right * 0.2, top);
  sheet.lineTo(right * 0.8, top);
  sheet.lineTo(right, top - 3);
  sheet.lineTo(right, FIELD.height);
  sheet.lineTo(0, FIELD.height);
  sheet.closePath();
  const tin = ctx.createLinearGradient(0, top - 3, 0, FIELD.height);
  tin.addColorStop(0, '#2b1260');
  tin.addColorStop(1, '#12072e');
  ctx.fillStyle = tin;
  ctx.fill(sheet);
  const edge = new Path2D();
  edge.moveTo(0, top - 3);
  edge.lineTo(right * 0.2, top);
  edge.lineTo(right * 0.8, top);
  edge.lineTo(right, top - 3);
  neon(ctx, edge, TONES.pink, s, 0.45);
}

const factorLamps = ([x, y]) => Array.from({ length: RULES.maxBonusFactor - 1 }, (_, i) => ({
  factor: i + 2, text: `×${i + 2}`, x: x + (i - (RULES.maxBonusFactor - 2) / 2) * 3.7, y,
}));

// --- Bewegtes ------------------------------------------------------------------------------------

function canvasOf(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.max(1, Math.ceil(size));
  return canvas;
}

/** Chromkugel mit dunklem Hof, damit sie sich von jeder Lampe abhebt. */
function ballSprite(s) {
  const size = R * 2.7 * s;
  const canvas = canvasOf(size);
  const ctx = canvas.getContext('2d');
  const c = canvas.width / 2;
  const r = R * s;
  const halo = ctx.createRadialGradient(c, c, r * 0.9, c, c, r * 1.35);
  halo.addColorStop(0, 'rgba(4,0,14,.85)');
  halo.addColorStop(1, 'rgba(4,0,14,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, canvas.width, canvas.width);
  const steel = ctx.createLinearGradient(0, c - r, 0, c + r);
  [[0, '#fff'], [0.36, '#cfd9f5'], [0.5, '#6b78a8'], [0.56, '#39406b'], [0.72, '#a9b6e0'], [1, '#f3f6ff']].forEach(([at, tone]) => steel.addColorStop(at, tone));
  ctx.beginPath();
  ctx.arc(c, c, r, 0, TAU);
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c - r * 0.32, c - r * 0.4, r * 0.24, 0, TAU);
  ctx.fillStyle = '#fff';
  ctx.fill();
  return canvas;
}

export function createRenderer(world, table) {
  const [back, game, front] = ['back', 'game', 'front'].map((id) => world.querySelector(`#${id}`));
  const flashEl = world.parentElement.querySelector('.flash');
  const ctx = game.getContext('2d');
  const art = artOf(table);
  const parts = new Map(table.parts.map((p) => [p.id, p]));
  const inserts = insertsOf(table).map((insert) => ({ ...insert, path: insertPath(insert) }));
  const booths = boothsOnWheel(table, art.wheel);
  const plunger = table.parts.find((p) => p.type === 'plunger');
  const right = innerRight(table);
  const idle = new Machine(table);          // liefert ruhende Flipper und Ziele fürs Titelbild
  const glows = new Map();                  // Farbe -> Leuchtfleck
  const risers = [0, 1, 2, 3].slice(0, RULES.maxBallsInPlay).map(() => {
    const el = document.createElement('canvas');
    el.className = 'riser';
    el.hidden = true;
    world.append(el);
    return el;
  });

  let s = 1;                                // Pixel der Leinwand je cm
  let css = 1;                              // CSS-px je cm
  let view = { width: 0, height: 0 };
  let portrait = true;
  let ball = null;                          // Bild der Kugel
  let clock = 0;
  let camera = null;
  let shake = 0;
  let flashAt = -1;
  const lit = new Map();                    // Bauteil-id -> { start, until }
  const trails = new Map();
  let sparks = [];
  let popups = [];

  function glow(tone) {
    if (!glows.has(tone)) {
      const canvas = canvasOf(64);
      const g = canvas.getContext('2d');
      const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      light.addColorStop(0, `${tone}aa`);
      light.addColorStop(0.45, `${tone}44`);
      light.addColorStop(1, `${tone}00`);
      g.fillStyle = light;
      g.fillRect(0, 0, 64, 64);
      glows.set(tone, canvas);
    }
    return glows.get(tone);
  }
  const shine = (tone, x, y, radius) => ctx.drawImage(glow(tone), x - radius, y - radius, radius * 2, radius * 2);

  function repaint() {
    if (!view.width) return;
    for (const [canvas, paint] of [[back, paintBack], [front, paintFront]]) {
      const c = canvas.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(s, 0, 0, s, 0, 0);
      paint(c, table, s);
    }
  }

  function resize(width, height, isPortrait) {
    portrait = isPortrait;
    css = Math.min(width / FIELD.width, height / (portrait ? FIELD.height : VIEW_HEIGHT));
    const [w, h] = [Math.max(1, Math.floor(css * FIELD.width)), Math.max(1, Math.floor(css * FIELD.height))];
    css = w / FIELD.width;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h)));
    view = { width: w, height: Math.min(h, Math.floor(height)) };
    s = css * ratio;
    for (const canvas of [back, game, front]) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    ball = ballSprite(s);
    for (const el of risers) {
      el.width = el.height = ball.width;
      el.style.width = el.style.height = `${ball.width / ratio}px`;
      el.getContext('2d').drawImage(ball, 0, 0);
    }
    camera = null;
    repaint();
    return view;
  }

  // --- Ereignisse ---------------------------------------------------------------------------

  /** Leuchtet auf. Trifft es kurz danach wieder, bleibt es an, statt schneller zu blitzen. */
  function light(id, time = GLOW_TIME) {
    const old = lit.get(id);
    if (old && clock < old.until + FLASH_GAP) old.until = clock + time;
    else lit.set(id, { start: clock, until: clock + time });
  }
  const glowOf = (id) => {
    const l = lit.get(id);
    return l ? Math.min(1, Math.max(0, (l.until - clock) / 0.2)) : 0;
  };

  function spark(x, y, tone, count, speed) {
    if (!api.effects) return;
    for (let i = 0; i < count && sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.4 + Math.random());
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, tone, life: 0.3 + Math.random() * 0.25 });
    }
  }

  function flash(tone) {
    if (!api.effects || !flashEl || clock - flashAt < FLASH_GAP * 1.5) return;
    flashAt = clock;
    flashEl.style.setProperty('--tone', tone);
    flashEl.getAnimations?.().forEach((a) => a.cancel());
    flashEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 480 });
  }

  function handle(events) {
    for (const e of events) {
      const part = parts.get(e.id);
      if (part && ['hit', 'spin', 'ramp', 'caught', 'ejected'].includes(e.type)) {
        light(part.id);
        const tone = toneOf(table, part);
        if (part.type === 'bumper') spark(e.x, e.y, tone, 6, 26);
        else if (part.type === 'drop' || part.type === 'target') spark(e.x, e.y, tone, 8, 20);
        else if (part.type === 'sling') spark(e.x, e.y, TONES.yellow, 4, 18);
      } else if (e.type === 'nudge') shake = 0.32 * (e.dir < 0 ? -1 : 1);
      else if (e.type === 'tilt') flash(TONES.pink);
    }
  }

  const FLASHES = { jackpot: TONES.yellow, multiball: TONES.cyan, missionDone: TONES.green, finale: TONES.pink, finaleWon: TONES.yellow, extraBall: TONES.green };
  function handleRules(events) {
    for (const e of events) {
      if (FLASHES[e.type]) flash(FLASHES[e.type]);
      const part = parts.get(e.id);
      if (!part || e.type !== 'score' || !(e.points >= 1000 || e.text)) continue;
      const [x, y] = middle(part);
      popups = popups.filter((p) => p.id !== part.id).slice(-3);
      popups.push({ id: part.id, x: Math.min(FIELD.width - 7, Math.max(7, x)), y: y - 2.5, text: e.points.toLocaleString('de-DE'), born: clock });
    }
  }

  // --- Bild ------------------------------------------------------------------------------------

  function drawLamps(machine, rules) {
    const blinkOn = 0.5 + 0.5 * Math.sin(clock * TAU * BLINK);
    const lamps = rules?.lamps() ?? new Map();
    inserts.forEach((insert, i) => {
      let power = lamps.get(insert.id) === 'on' ? 1 : lamps.get(insert.id) === 'blink' ? blinkOn : 0;
      if (!machine) power = Math.max(0, Math.sin(clock * 2.2 - i * 0.55));      // Lichterspiel
      power = Math.max(power, glowOf(insert.id));
      if (power < 0.04) return;
      ctx.globalAlpha = power;
      shine(insert.tone, insert.x, insert.y, insert.size * 2.6);
      if (insert.shape === 'ring') {
        ctx.strokeStyle = insert.tone;
        ctx.lineWidth = 0.65;
        ctx.stroke(insert.path);
      } else {
        ctx.fillStyle = insert.tone;
        ctx.fill(insert.path);
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.beginPath();
        ctx.arc(insert.x, insert.y, insert.size * 0.36, 0, TAU);
        ctx.fill();
      }
    });

    booths.forEach((booth, i) => {
      const state = rules?.missionState(booth.id);
      let power = state === 'done' || state === 'ready' ? 1 : state === 'active' ? 0.25 + 0.75 * blinkOn : 0;
      if (rules?.tilted) power = 0;
      if (!machine) power = Math.max(0, Math.sin(clock * 1.6 - i * TAU / booths.length));
      drawBadge(booth, power);
    });
    const [x, y] = art.wheel.pos;
    drawBadge({ x, y, icon: 'moon', tone: TONES.violet, size: 2.5 }, rules?.finale ? 1 : rules?.finaleReady && !rules.tilted ? blinkOn : 0);

    if (art.factor && rules && !rules.tilted) {
      for (const lamp of factorLamps(art.factor)) {
        if (lamp.factor > rules.factor) break;
        ctx.globalAlpha = 1;
        shine(TONES.yellow, lamp.x, lamp.y, 3);
        ctx.fillStyle = TONES.yellow;
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, 1.45, 0, TAU);
        ctx.fill();
        label(ctx, lamp.text, lamp.x + 0.1, lamp.y + 0.15, 1.6, NIGHT);
      }
    }
    const saver = rules?.saverLeft ?? 0;
    if (saver > 0) {
      const flippers = (machine ?? idle).flippers;
      const low = Math.max(...flippers.map((f) => f.y));
      const pair = flippers.filter((f) => f.y > low - 4);
      const cx = pair.reduce((sum, f) => sum + f.x, 0) / pair.length;
      ctx.globalAlpha = saver < 3 ? 0.35 + 0.65 * blinkOn : 1;
      shine(TONES.green, cx, low - 6, 5);
      label(ctx, 'RETTER', cx, low - 6, 1.7, TONES.green);
    }
    ctx.globalAlpha = 1;
  }

  function drawBadge(badge, power) {
    if (power < 0.04) return;
    const size = badge.size ?? 2.3;
    ctx.globalAlpha = power;
    shine(badge.tone, badge.x, badge.y, size * 2.1);
    ctx.fillStyle = badge.tone;
    ctx.beginPath();
    ctx.arc(badge.x, badge.y, size, 0, TAU);
    ctx.fill();
    icon(ctx, badge.icon, badge.x, badge.y, size * 1.4, NIGHT, 2.4);
    ctx.globalAlpha = 1;
  }

  function drawParts(machine) {
    ctx.lineCap = 'round';
    for (const part of table.parts) {
      if (part.type === 'drop') {
        if (machine.isDown(part.id)) continue;
        const [x, y] = middle(part);
        ctx.strokeStyle = TONES.yellow;
        ctx.lineWidth = 0.9;
        ctx.stroke(pathCache(part));
        icon(ctx, 'duck', x + (isLeft([x]) ? -2.6 : 2.6), y, 2.9, TONES.yellow, 2.4);
      } else if (part.type === 'spinner') {
        const [a, b] = [part.points[0], part.points.at(-1)];
        const wide = Math.abs(Math.cos(machine.spinTurns(part.id) * TAU));
        ctx.strokeStyle = TONES.chrome;
        ctx.lineWidth = 0.25;
        ctx.stroke(pathCache(part));
        const [ux, uy] = unit([b[0] - a[0], b[1] - a[1]]);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 - 0.7;
        const [x, y] = middle(part);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(uy, ux));
        ctx.fillStyle = toneOf(table, part);
        const h = 0.25 + wide * 1.2;
        ctx.fillRect(-len, -h / 2, len * 2, h);
        ctx.restore();
      } else if (['bumper', 'sling', 'target'].includes(part.type)) {
        const power = glowOf(part.id);
        if (power < 0.04) continue;
        const [x, y] = middle(part);
        const tone = part.type === 'sling' ? TONES.yellow : toneOf(table, part);
        ctx.globalAlpha = power;
        shine(tone, x, y, (part.radius ?? 3) * 2.1);
        if (part.type === 'bumper') {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.arc(x, y, part.radius - 0.35, 0, TAU);
          ctx.stroke();
          icon(ctx, 'car', x, y, part.radius * 1.35, '#fff', 3);
        } else {
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 0.7;
          ctx.stroke(pathCache(part));
        }
        ctx.globalAlpha = 1;
      }
    }
  }
  const paths = new Map();
  const pathCache = (part) => {
    if (!paths.has(part.id)) paths.set(part.id, pathOf(part));
    return paths.get(part.id);
  };

  function drawPlunger(machine) {
    const [x, y] = plunger.pos;
    const top = y + R + 0.3 + machine.charge * 2.6;
    ctx.strokeStyle = TONES.chrome;
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    const turns = 4;
    for (let i = 0; i <= turns * 2; i++) {
      const py = top + 0.6 + ((FIELD.height - top - 0.6) * i) / (turns * 2);
      ctx[i ? 'lineTo' : 'moveTo'](x + (i % 2 ? 1 : -1), py);
    }
    ctx.stroke();
    ctx.fillStyle = TONES.pink;
    ctx.fillRect(x - 1.5, top, 3, 0.8);
    if (machine.charge > 0) {
      // Kraft als Leuchtband an der Bahn
      const high = 26;
      const base = y - 4;
      for (let i = 0; i < 13; i++) {
        const on = machine.charge * 13 > i;
        ctx.globalAlpha = on ? 1 : 0.2;
        ctx.fillStyle = i < 6 ? TONES.green : i < 10 ? TONES.yellow : TONES.pink;
        ctx.fillRect(FIELD.width - 0.95, base - (i + 1) * (high / 13), 0.7, high / 13 - 0.5);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawFlippers(machine) {
    ctx.lineCap = 'round';
    for (const f of machine.flippers) {
      const [tx, ty] = [f.x + Math.cos(f.angle) * f.length, f.y + Math.sin(f.angle) * f.length];
      const tone = f.side === 'left' ? TONES.pink : TONES.cyan;
      for (const [width, stroke] of [[f.radius * 2, tone], [f.radius * 2 - 0.5, machine.tilted ? '#3a2a5c' : '#fff'], [f.radius * 0.5, tone]]) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.fillStyle = NIGHT;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius * 0.42, 0, TAU);
      ctx.fill();
    }
  }

  function drawBalls(machine, dt) {
    let up = 0;
    const seen = new Set();
    for (const b of machine.balls) {
      seen.add(b.id);
      const trail = trails.get(b.id) ?? [];
      trails.set(b.id, trail);
      if (dt > 0) {
        trail.push([b.x, b.y]);
        if (trail.length > TRAIL) trail.shift();
      }
      if (b.layer === 1 && up < risers.length) {
        const el = risers[up++];
        el.hidden = false;
        const half = el.width / s / 2;
        el.style.transform = `translate(${((b.x - half) * css).toFixed(2)}px, ${((b.y - half) * css).toFixed(2)}px)`;
        trail.length = 0;
        continue;
      }
      trail.forEach(([x, y], i) => {
        ctx.globalAlpha = (0.22 * (i + 1)) / trail.length;
        ctx.fillStyle = '#cfe0ff';
        ctx.beginPath();
        ctx.arc(x, y, R * (0.5 + (0.45 * i) / TRAIL), 0, TAU);
        ctx.fill();
      });
      const held = b.state === 'held';
      ctx.globalAlpha = held ? 0.75 : 1;
      const size = (ball.width / s) * (held ? 0.85 : 1);
      ctx.drawImage(ball, b.x - size / 2, b.y - size / 2, size, size);
      ctx.globalAlpha = 1;
    }
    for (const id of trails.keys()) if (!seen.has(id)) trails.delete(id);
    for (; up < risers.length; up++) risers[up].hidden = true;
  }

  function drawExtras(dt) {
    sparks = sparks.filter((p) => (p.life -= dt) > 0);
    for (const p of sparks) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      ctx.fillStyle = p.tone;
      ctx.fillRect(p.x - 0.2, p.y - 0.2, 0.4, 0.4);
    }
    popups = popups.filter((p) => clock - p.born < 0.9);
    for (const p of popups) {
      const age = clock - p.born;
      ctx.globalAlpha = Math.min(1, (0.9 - age) * 3);
      ctx.lineWidth = 0.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = NIGHT;
      ctx.font = `2px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeText(p.text, p.x, p.y - age * 3);
      ctx.fillStyle = TONES.yellow;
      ctx.fillText(p.text, p.x, p.y - age * 3);
    }
    ctx.globalAlpha = 1;
  }

  /** Oberer Rand des Ausschnitts in cm: folgt der untersten Kugel, voraus in Rollrichtung. */
  function moveCamera(dt, machine) {
    const seen = view.height / css;
    const last = Math.max(0, FIELD.height - seen);
    // Kugeln in der Abschussbahn zählen erst, wenn auf dem Tisch keine mehr rollt.
    const moving = machine?.balls.filter((b) => b.state !== 'held') ?? [];
    const onTable = moving.filter((b) => b.state === 'free' && b.x < right);
    const balls = onTable.length ? onTable : moving;
    const low = balls.reduce((a, b) => (!a || b.y > a.y ? b : a), null) ?? machine?.balls[0] ?? null;
    const wish = low ? low.y + Math.max(-9, Math.min(9, (low.vy ?? 0) * 0.07)) - seen * 0.48 : last;
    const goal = Math.min(last, Math.max(0, wish));
    if (camera === null) camera = goal;
    camera += (goal - camera) * (1 - Math.exp(-dt * 6));
    if (low) {
      // Im Bild halten; geht die unterste Kugel verloren, schnell schwenken statt springen
      const inside = Math.min(low.y - 5, Math.max(low.y + 5 - seen, camera));
      camera += Math.max(-PAN * dt, Math.min(PAN * dt, inside - camera));
    }
    camera = Math.min(last, Math.max(0, camera));
  }

  function draw(dt, machine = null, rules = null) {
    if (!view.width) return;
    clock += dt;
    if (portrait) camera = 0;
    else moveCamera(dt, machine);
    shake = Math.abs(shake) < 0.01 ? 0 : shake * Math.exp(-dt * 7);
    const sway = api.effects ? shake * Math.cos(clock * 45) * 4 * css * 0.5 : 0;
    world.style.transform = `translate(${sway.toFixed(2)}px, ${(-camera * css).toFixed(2)}px)`;
    world.classList.toggle('is-tilted', Boolean(machine?.tilted));

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, game.width, game.height);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    drawLamps(machine, rules);
    drawParts(machine ?? idle);
    drawPlunger(machine ?? idle);
    drawExtras(dt);
    drawFlippers(machine ?? idle);
    drawBalls(machine ?? idle, dt);
  }

  const api = {
    effects: true, resize, repaint, handle, handleRules, draw,
    reset() {
      camera = null;
      shake = 0;
      lit.clear();
      trails.clear();
      sparks = [];
      popups = [];
    },
    get apron() {
      const top = apronTop(table);
      return { left: 0, top: top * css, width: innerRight(table) * css, height: (FIELD.height - top) * css };
    },
  };
  return api;
}

export function drawPlan(canvas, table, width) {
  const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
  const css = width / FIELD.width;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(FIELD.height * css * ratio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${FIELD.height * css}px`;
  const ctx = canvas.getContext('2d');
  const s = css * ratio;
  ctx.setTransform(s, 0, 0, s, 0, 0);
  paintBack(ctx, table, s);
  for (const part of table.parts.filter((p) => p.type === 'drop')) neon(ctx, pathOf(part), TONES.yellow, s, 0.9);
  paintFront(ctx, table, s);
  ctx.fillStyle = 'rgba(12,5,32,.35)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  const inserts = insertsOf(table);
  table.missions.forEach((mission, i) => {
    const spots = inserts.filter(({ id }) => id === mission.start.group || table.parts.find((p) => p.id === id).group === mission.start.group);
    if (!spots.length) return;
    const x = spots.reduce((sum, p) => sum + p.x, 0) / spots.length;
    const y = spots.reduce((sum, p) => sum + p.y, 0) / spots.length;
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, TAU);
    ctx.fillStyle = boothOf(mission.id).tone;
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = NIGHT;
    ctx.stroke();
    label(ctx, String(i + 1), x + 0.2, y + 0.3, 4.6, NIGHT);
  });
}
