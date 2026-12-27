// Super Dieter – Bild. Zeichnet Level und Titelbild auf eine kleine Leinwand, die in
// ganzen Gerätepixeln vergrößert wird. Liest das Spiel nur.
//
//   const view = createRenderer(canvas)
//   view.resize(breite, höhe, hochkant, tasten = 0)   Platz für das Bild und Höhe
//                                         der Tasten davor in CSS-Pixeln; setzt die Größe der
//                                         Leinwand selbst. → { width, height } in CSS-Pixeln
//   view.enter(game)                      neues Spiel oder Neustart: Kamera springt hin
//   view.handle(events)                   Ereignisse aus drainEvents(): Splitter, Sterne …
//   view.draw(game, dt, { hat })          je Frame; dt = 0 in der Pause
//   view.drawTitle(dt, { hat, world })    Titelbild: Dieter jagt einem Mähroboter nach

import { VIEW, ENEMIES } from './config.js';
import { ART, HAT_ART, HAT_LIFT, TILE_ART, LOOKS, POSE, BOSS_POSE, INK, paint } from './sprites.js';
import { paintBackdrop } from './backdrop.js';
import { glyph } from './font.js';

const T = VIEW.tile;
const FEET = 0.6;                // so weit unten im Bild stehen Dieters Füße, falls dort keine Tasten sind
const AHEAD = 0.1;               // Vorausschau in Blickrichtung, Anteil der Breite
const PORTRAIT_ROWS = 13;
const MAX_BITS = 160;
const FLOOR = new Set(['#', 'S']);

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Merkt sich Gemaltes: Jedes Bild entsteht erst beim ersten Zeichnen. */
function createCache() {
  const cache = new Map();
  return (key, make) => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  };
}

function mirrored(source) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const g = canvas.getContext('2d');
  g.translate(source.width, 0);
  g.scale(-1, 1);
  g.drawImage(source, 0, 0);
  return canvas;
}

/** Schrift aus Pixelblöcken mit Umriss, für den Titel. */
function lettering(text, size, color, shade) {
  const glyphs = [...text].map(glyph);
  const width = glyphs.reduce((sum, rows) => sum + (rows[0].length + 1) * size, 0) + size * 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = 7 * size + 5;
  const g = canvas.getContext('2d');
  const each = (paintDot) => {
    let x = 2;
    for (const rows of glyphs) {
      rows.slice(2, 9).forEach((row, y) => [...row].forEach((c, i) => {
        if (c === '#') paintDot(x + i * size, 1 + y * size);
      }));
      x += (rows[0].length + 1) * size;
    }
  };
  g.fillStyle = INK;
  each((x, y) => g.fillRect(x - 2, y - 1, size + 4, size + 5));
  g.fillStyle = shade;
  each((x, y) => g.fillRect(x, y, size, size + 2));
  g.fillStyle = color;
  each((x, y) => g.fillRect(x, y, size, size));
  return canvas;
}

export function createRenderer(canvas) {
  const g = canvas.getContext('2d', { alpha: false });
  const cached = createCache();
  const cam = { x: 0, y: 0, look: 0 };
  let bits = [];
  let scrap = [];                // besiegte Gegner, die aus dem Bild fallen
  let time = 0;
  let shake = 0;
  let walked = 0;
  let lowest = 0;                // tiefste Bildzeile für Dieters Füße, darunter liegen Tasten
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

  // --- Grundbausteine ---------------------------------------------------------------------

  const sprite = (name, frame = 0, left = false) => cached(`${name}/${frame}/${left}`, () => {
    const { colors, frames } = ART[name];
    return left ? mirrored(sprite(name, frame)) : paint(frames[frame], colors);
  });
  const hatSprite = (id, left) => cached(`hat/${id}/${left}`, () => {
    const { colors, frames } = HAT_ART[id] ?? HAT_ART.bobble;
    const right = paint(frames[0], colors);
    return left ? mirrored(right) : right;
  });
  /** Gegner im Treffer: alles Helle wird weiß. */
  const flash = (name, frame, left) => cached(`${name}/${frame}/${left}/hell`, () => {
    const { frames } = ART[name];
    const white = paint(frames[frame].map((row) => row.replace(/[^.k]/g, 'w')), { w: '#ffffff' });
    return left ? mirrored(white) : white;
  });

  const rect = (color, x, y, w, h) => {
    g.fillStyle = color;
    g.fillRect(Math.round(x), Math.round(y), w, h);
  };
  /** Feldmaß → Bildpunkt; alles rundet gleich, damit nichts gegeneinander zittert. */
  const sx = (x) => Math.round(x * T) - Math.round(cam.x);
  const sy = (y) => Math.round(y * T) - Math.round(cam.y);
  /** Bild mittig auf einen Körper, Unterkante auf seine Unterkante. */
  const stand = (image, body, dy = 0) => g.drawImage(
    image, sx(body.x + body.w / 2) - image.width / 2, sy(body.y + body.h) - image.height + dy);

  // --- Größe -------------------------------------------------------------------------------

  function resize(width, height, portrait, keys = 0) {
    const ratio = globalThis.devicePixelRatio || 1;
    const [w, h] = [Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio))];
    const scale = Math.max(1, Math.floor(Math.min(w / VIEW.minWidth, h / VIEW.height)));
    // Nur Größen, die ganze CSS-Pixel ergeben: Sonst rundet der Browser, und eine
    // Bildspalte wird schmaler als die anderen. Was übersteht, wird abgeschnitten.
    const even = (n, step) => {
      for (let i = 0; i < 8; i++) if (Number.isInteger(((n + i * step) * scale) / ratio)) return n + i * step;
      return n;
    };
    const cols = even(Math.ceil(w / scale), 1);
    const rows = portrait ? even(Math.min(PORTRAIT_ROWS * T, Math.floor(h / scale)), -1) : even(Math.ceil(h / scale), 1);
    if (canvas.width !== cols || canvas.height !== rows) {
      const [dx, dy] = [canvas.width - cols, canvas.height - rows];
      canvas.width = cols;
      canvas.height = rows;
      cam.x += dx / 2;
      cam.y += dy * FEET;
    }
    lowest = rows - Math.ceil((keys * ratio) / scale) - 3;
    const [cssWidth, cssHeight] = [cols, rows].map((n) => (n * scale) / ratio);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    return { width: Math.min(width, cssWidth), height: Math.min(height, cssHeight), scale };
  }

  // --- Kamera ------------------------------------------------------------------------------

  function limits(game) {
    const room = (size, seen) => Math.max(0, size * T - seen);
    cam.x = clamp(cam.x, 0, room(game.width, canvas.width));
    // Unten endet das Bild mit der Karte, außer Dieter stünde dann hinter den Tasten.
    const feet = Math.round((game.hero.y + game.hero.h) * T);
    const bottom = Math.max(game.height * T - canvas.height, Math.min(feet, game.height * T) - lowest);
    // Oben darf der Himmel über der Karte zu sehen sein: Dort kann man springen.
    cam.y = clamp(cam.y, -3 * T, bottom);
  }

  function follow(game, dt) {
    const { hero } = game;
    const [w, h] = [canvas.width, canvas.height];
    const wantLook = hero.dir * AHEAD * w;
    cam.look += clamp(wantLook - cam.look, -w * 0.35 * dt, w * 0.35 * dt);
    const middle = (hero.x + hero.w / 2) * T;
    cam.x += (middle + cam.look - w / 2 - cam.x) * Math.min(1, dt * 9);
    cam.x = clamp(cam.x, middle - w * 0.66, middle - w * 0.34);

    // Senkrecht erst nach der Landung nachziehen; im Sprung nur, wenn es eng wird.
    const feet = (hero.y + hero.h) * T;
    const rest = feet - Math.min(canvas.height * FEET, lowest);
    if (hero.ground || hero.gliding) cam.y += (rest - cam.y) * Math.min(1, dt * 6);
    const top = feet - T * 2.6;
    const floor = feet - h * 0.68;             // beim Fallen bleibt unten ein Drittel frei
    cam.y = clamp(cam.y, floor, Math.max(floor, top));
    limits(game);
  }

  function enter(game) {
    bits = [];
    scrap = [];
    shake = 0;
    const { hero } = game;
    cam.look = AHEAD * canvas.width;
    cam.x = (hero.x + hero.w / 2) * T + cam.look - canvas.width / 2;
    cam.y = (hero.y + hero.h) * T - canvas.height * FEET;
    limits(game);
  }

  // --- Effekte -------------------------------------------------------------------------------

  /** Klötzchen, die auseinanderfliegen. */
  function burst(x, y, colors, count = 6, size = 3, force = 1) {
    for (let i = 0; i < count && bits.length < MAX_BITS; i++) {
      const angle = -Math.PI * (0.12 + 0.76 * (count === 1 ? 0.5 : i / (count - 1)));
      const speed = (5 + (i * 7) % 4) * force;
      bits.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color: colors[i % colors.length], size, time: 0.65 });
    }
  }
  const pop = (image, x, y, life = 0.8) => bits.push({ x, y, vx: 0, vy: -3, image, time: life, weight: 0 });

  function handle(events) {
    for (const e of events) {
      const [x, y] = [e.x + 0.5, e.y + 0.5];
      if (e.type === 'radish') burst(x, y, ['#ffe14d', '#ffffff'], 5, 2, 0.7);
      else if (e.type === 'gnome') { burst(x, y, ['#35c2d8', '#ffe14d', '#ffffff'], 12); pop(['star', 0], x, y - 0.6); }
      else if (e.type === 'crate') burst(x, y, ['#ffc861', '#e0803a', INK], 9, 4);
      else if (e.type === 'power') pop([e.power, 0], x, y - 0.5, 1);
      else if (e.type === 'land') burst(e.x + 0.35, e.y + 0.95, ['#ffffff'], 4, 2, 0.4);
      else if (e.type === 'jump') burst(e.x + 0.35, e.y + 0.95, ['#ffffff'], 3, 2, 0.35);
      else if (e.type === 'defeat') {
        const big = e.enemy === 'boss';
        const def = ENEMIES[e.enemy];
        scrap.push({ type: e.enemy, x: e.x, y: e.y, w: def.width, h: def.height, vy: -7, time: 1.2 });
        burst(e.x + def.width / 2, e.y + def.height / 2, ['#ffe14d', '#ffffff', '#ff8a2a'], big ? 40 : 8, big ? 5 : 3, big ? 1.8 : 1);
        if (big) shake = 0.6;
      } else if (e.type === 'hit') { burst(x, y, ['#ffffff', '#ffe14d'], 8, 3); if (e.enemy === 'boss') shake = 0.2; }
      else if (e.type === 'soak') burst(x, y, ['#a8e6ff', '#3a86d8'], 5, 2);
      else if (e.type === 'fall') burst(e.x + 0.35, Math.min(e.y, (cam.y + canvas.height) / T - 0.5), ['#ffffff', '#a8e6ff'], 14, 3, 1.3);
      else if (e.type === 'hurt') { pop(['heart', 1], x, y - 0.8); shake = 0.15; }
      else if (e.type === 'powerLost') burst(x, y, ['#fff8e0', '#e2375a'], 8);
      else if (e.type === 'checkpoint') burst(x, e.y, ['#a8e6ff', '#3a86d8', '#ffffff'], 12);
      else if (e.type === 'boss') shake = 0.4;
      else if (e.type === 'won') burst(e.x + 1, e.y - 0.5, ['#ffe14d', '#f2476a', '#35c2d8', '#62d14e'], 24, 3, 1.5);
    }
  }

  function moveEffects(dt) {
    shake = Math.max(0, shake - dt);
    for (const b of bits) {
      b.time -= dt;
      b.vy += (b.weight ?? 26) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    bits = bits.filter((b) => b.time > 0);
    for (const s of scrap) {
      s.time -= dt;
      s.vy += 40 * dt;
      s.y += s.vy * dt;
    }
    scrap = scrap.filter((s) => s.time > 0);
  }

  // --- Landschaft ------------------------------------------------------------------------------

  /** Kachel mit Umriss an offenen Seiten. sides: 1 links, 2 rechts, 4 unten. */
  function tileImage(world, char, deep, sides, frame) {
    return cached(`${world}/${char}/${deep}/${sides}/${frame}`, () => {
      const [top, colors, below] = LOOKS[world].tiles[char];
      let rows = TILE_ART[deep && below ? below : top];
      if (frame) rows = rows.map((row) => row.slice(8) + row.slice(0, 8));     // Wellen
      const image = paint(rows, colors);
      const edge = image.getContext('2d');
      edge.fillStyle = INK;
      if (sides & 1) edge.fillRect(0, 0, 1, T);
      if (sides & 2) edge.fillRect(T - 1, 0, 1, T);
      if (sides & 4) edge.fillRect(0, T - 1, T, 1);
      return image;
    });
  }

  function drawTiles(game, world) {
    const { tiles } = LOOKS[world];
    const blocky = tiles.S[0] !== 'stone';     // Steine sind hier Teil des Bodens
    const same = (a, b) => a === b || (blocky && FLOOR.has(a) && FLOOR.has(b));
    const x0 = Math.floor(cam.x / T);
    const y0 = Math.floor(cam.y / T);
    const wave = Math.floor(time * 2) % 2;
    const tileAt = (x, y) => game.tileAt(x, Math.min(y, game.height - 1));
    for (let y = y0; y <= (cam.y + canvas.height) / T; y++) {
      for (let x = x0; x <= (cam.x + canvas.width) / T; x++) {
        // Unter der Karte geht der Boden weiter
        const char = y < game.height || FLOOR.has(game.tileAt(x, game.height - 1)) ? tileAt(x, y) : '.';
        if (char === '.' || !tiles[char]) continue;
        const terrain = Boolean(tiles[char][2]);
        const above = tileAt(x, y - 1);
        const deep = terrain && (y <= 0 || above === '~' || same(above, char));
        let sides = 0;
        if (terrain && char !== '~') {
          if (!FLOOR.has(tileAt(x - 1, y))) sides |= 1;
          if (!FLOOR.has(tileAt(x + 1, y))) sides |= 2;
          if (!FLOOR.has(tileAt(x, y + 1))) sides |= 4;
        }
        g.drawImage(tileImage(world, char, deep, sides, char === '~' ? wave : 0), sx(x), sy(y));
      }
    }
  }

  // --- Dinge und Gegner --------------------------------------------------------------------------

  function drawItem(game, item) {
    const { type, x, y } = item;
    const beat = Math.floor(time * 3);
    if (type === 'radish') g.drawImage(sprite('radish'), sx(x) + 2, sy(y) + 2 - ((beat + x) % 2));
    else if (type === 'gnome') g.drawImage(sprite('gnome'), sx(x), sy(y));
    else if (type === 'checkpoint') {
      if (item.active) g.drawImage(sprite('duck'), sx(x) + 2, sy(y) - 5 + (beat % 2));
      g.drawImage(sprite('barrel'), sx(x), sy(y));
    } else if (type === 'spring') {
      const image = sprite('spring', item.time > 0.17 ? 1 : item.time > 0 ? 2 : 0);
      g.drawImage(image, sx(x), sy(y + 1) - image.height);
    } else if (type === 'goal') {
      const locked = game.enemies.some((e) => e.type === 'boss');
      const near = !locked && Math.abs(game.hero.x - x) < 5;
      g.drawImage(sprite('gate', near ? 1 : 0), sx(x), sy(y - 1));
      if (locked) g.drawImage(sprite('lock'), sx(x) + 10, sy(y) - 1);
    }
  }

  function enemyFrame(e) {
    const quick = Math.floor(time * 9) % 2;
    if (e.type === 'mole') return Math.floor(time * 4) % 2;
    if (e.type === 'blower') return e.state === 'gust' ? 2 : quick;
    if (e.type !== 'boss') return e.type === 'snail' ? Math.floor(time * 3) % 2 : quick;
    if (e.state === 'asleep' || e.state === 'dizzy') return BOSS_POSE[e.state];
    return BOSS_POSE.roll[quick];
  }

  function drawEnemy(e) {
    if (e.type === 'mole') {
      if (e.state === 'hidden') {
        stand(sprite('mound'), e, Math.floor(time * 6) % 4 === 0 ? -1 : 0);
        return;
      }
      // Kommt in Stufen aus dem Hügel und versinkt wieder.
      const image = sprite('mole', enemyFrame(e), e.dir < 0);
      const left = ENEMIES.mole.up - e.time;
      const shown = Math.min(image.height, Math.ceil(Math.min(e.time, Math.max(0, left)) * 40) * 2 + 2);
      const x = sx(e.x + e.w / 2) - 8;
      const y = sy(e.y + e.h);
      g.drawImage(image, 0, 0, 16, shown, x, y - shown, 16, shown);
      stand(sprite('mound'), e, 2);
      return;
    }
    const frame = enemyFrame(e);
    const left = e.dir < 0;
    const white = e.hurt > 0 && Math.floor(e.hurt * 14) % 2;
    stand(white ? flash(e.type, frame, left) : sprite(e.type, frame, left), e);
    if (e.type === 'boss' && e.state === 'dizzy') {
      for (let i = 0; i < 3; i++) {
        const turn = time * 5 + (i * Math.PI * 2) / 3;
        g.drawImage(sprite('star'), sx(e.x + 1 + Math.cos(turn)) - 3, sy(e.y - 0.35 + Math.sin(turn) * 0.2) - 3);
      }
    }
    if (e.type === 'blower' && e.state === 'gust') {
      // Windstriche bis zur Reichweite
      for (let i = 0; i < 9; i++) {
        const far = (i * 0.63 + time * 7) % ENEMIES.blower.range;
        const x = e.x + e.w / 2 + e.dir * (0.6 + far);
        rect('#ffffff', sx(x), sy(e.y + 0.1 + ((i * 5) % 9) * 0.1), 6 + (i % 3) * 2, 1);
      }
    }
  }

  function heroPose(hero) {
    if (hero.stun > 0) return 'hurt';
    if (!hero.ground) return hero.vy < 0 ? 'jump' : 'fall';
    if (Math.abs(hero.vx) < 0.5) return 'idle';
    return ['run1', 'run2', 'run3', 'run2'][Math.floor(walked * 1.4) % 4];
  }

  function drawHero(x, y, pose, left, hat) {
    g.drawImage(sprite('hero', POSE[pose], left), x, y);
    g.drawImage(hatSprite(hat, left), x, y - HAT_LIFT);
  }

  function drawDieter(game, hat) {
    const { hero, power } = game;
    if (hero.hurt > 0 && hero.stun === 0 && Math.floor(hero.hurt * 12) % 2) return;
    const left = hero.dir < 0;
    const x = sx(hero.x + hero.w / 2) - 8;
    const y = sy(hero.y + hero.h) - 16;
    const pose = game.status === 'won' ? 'cheer' : heroPose(hero);
    if (hero.gliding) g.drawImage(sprite('umbrella'), x - 2, y - 11);
    drawHero(x, y, pose, left, hat);
    if (power === 'can') g.drawImage(sprite('can', 0, left), x + (left ? -7 : 11), y + 6);
    if (power === 'coffee' && Math.abs(hero.vx) > 7.2) {
      // schneller als ohne Kaffee: Fahrtwind
      for (let i = 0; i < 3; i++) rect('#ffffff', x + (left ? 17 + (i % 2) * 4 : -7 - (i % 2) * 4), y + 4 + i * 4, 6, 1);
    }
  }

  // --- Bild ----------------------------------------------------------------------------------------

  function drawBackdrop(world, x, y, bottom) {
    paintBackdrop(g, canvas, world, x, y, bottom, time, cached);
  }

  function draw(game, dt, { hat = 'bobble' } = {}) {
    time += dt;
    walked += Math.abs(game.hero.vx) * dt;
    if (dt > 0) {
      follow(game, dt);
      moveEffects(dt);
    }
    const world = LOOKS[game.level?.world] ? game.level.world : 'garden';
    const settled = { ...cam };
    if (shake > 0 && !calm?.matches) cam.y += Math.sin(time * 70) * Math.min(3, shake * 8);

    drawBackdrop(world, cam.x, cam.y, game.height * T - canvas.height);
    const near = (b, pad = 2) => (b.x + pad) * T > cam.x && (b.x - pad) * T < cam.x + canvas.width;
    // Das Tor steht hinter allem, der Maulwurf hinter der Bodenkante.
    for (const item of game.items) if (item.type === 'goal' && near(item, 3)) drawItem(game, item);
    drawTiles(game, world);
    for (const lift of game.lifts) if (near(lift, 4)) g.drawImage(sprite('lift'), sx(lift.x), sy(lift.y));
    for (const item of game.items) if (item.type !== 'goal' && near(item)) drawItem(game, item);
    for (const e of game.enemies) if (near(e, e.type === 'blower' ? 7 : 3)) drawEnemy(e);
    for (const s of scrap) {
      const image = sprite(s.type, s.type === 'boss' ? BOSS_POSE.dizzy : 0);
      g.save();
      g.translate(0, sy(s.y) * 2 + image.height);
      g.scale(1, -1);
      g.drawImage(image, sx(s.x + s.w / 2) - image.width / 2, sy(s.y));
      g.restore();
    }
    for (const s of game.shots) g.drawImage(sprite('drop', 0, s.dir > 0), sx(s.x) - 1, sy(s.y));
    for (const c of game.clods) g.drawImage(sprite('clod', 0, Math.floor(time * 8) % 2 === 0), sx(c.x) - 1, sy(c.y));
    drawDieter(game, hat);
    for (const b of bits) {
      if (b.image) {
        const image = sprite(...b.image);
        g.drawImage(image, sx(b.x) - image.width / 2, sy(b.y) - image.height / 2);
      } else rect(b.color, sx(b.x) - 1, sy(b.y) - 1, b.size, b.size);
    }
    Object.assign(cam, settled);
  }

  /** Dieter rennt im Stehen, die Landschaft zieht vorbei. */
  function drawTitle(dt, { hat = 'bobble', world = 'garden' } = {}) {
    time += dt;
    const [w, h] = [canvas.width, canvas.height];
    const tall = h > w;
    // Quer liegt das Menü rechts, hochkant unten: Der Rest gehört dem Bild.
    const free = tall ? w : Math.round(w * 0.62);
    const ground = tall ? Math.round(h * 0.55) : h - 3 * T;
    const x = Math.round(time * 60);
    paintBackdrop(g, { width: w, height: ground + 3 * T }, world, x, 0, 0, time, cached);
    for (let i = -1; i <= w / T + 1; i++) {
      for (let row = 0; ground + row * T < h; row++) {
        g.drawImage(tileImage(world, '#', row > 0, 0, 0), i * T - (x % T), ground + row * T);
      }
    }
    const step = ['run1', 'run2', 'run3', 'run2'][Math.floor(time * 9) % 4];
    const hero = Math.round(free * 0.24 + Math.sin(time * 0.9) * 8);
    const robot = Math.round(free * 0.72 + Math.sin(time * 1.3) * 12);
    drawHero(hero, ground - 16, step, false, hat);
    g.drawImage(sprite('radish'), robot + 1, ground - 21 - (Math.floor(time * 9) % 2));
    g.drawImage(sprite('mower', Math.floor(time * 9) % 2), robot, ground - 12);
    if (Math.floor(time * 9) % 2) rect('#ffffff', robot - 5, ground - 4, 3, 2);

    // So groß wie möglich: „DIETER“ ist 34 Punkte breit, beide Zeilen 14 hoch.
    const size = Math.max(2, Math.floor(Math.min((free - 12) / 36, (ground - 34) / 15)));
    const upper = cached(`titel/${size}/1`, () => lettering('SUPER', size, '#fff8e0', '#e2375a'));
    const lower = cached(`titel/${size}/2`, () => lettering('DIETER', size, '#ffd23f', '#e0703a'));
    const y = Math.max(2, Math.round((ground - 26 - upper.height * 2) / 2));
    g.drawImage(upper, Math.round((free - upper.width) / 2) - size, y);
    g.drawImage(lower, Math.round((free - lower.width) / 2) + size, y + upper.height - 2);
  }

  return { resize, enter, handle, draw, drawTitle, get size() { return { width: canvas.width, height: canvas.height }; }, camera: cam };
}
