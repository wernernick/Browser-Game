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

import { VIEW, ENEMIES, MOVES } from './config.js';
import { ART, HAT_ART, HAT_LIFT, TILE_ART, LOOKS, POSE, BOSS_POSE, INK, BOOT, bootsOn, rollBelt, paint } from './sprites.js';
import {
  fitView, createCamera, createEffects, heroPose, enemyFrame, rushColor, blackout, tileOf, isDeep, BESIDE, BOSSES,
} from './scene.js';
import { paintBackdrop } from './backdrop.js';
import { glyph } from './font.js';

const T = VIEW.tile;
const FLOOR = new Set(['#', 'S']);
const BELTS = { '(': -1, ')': 1 };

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
  const cam = createCamera();
  const fx = createEffects();
  let time = 0;
  let walked = 0;
  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

  // --- Grundbausteine ---------------------------------------------------------------------

  const sprite = (name, frame = 0, left = false) => cached(`${name}/${frame}/${left}`, () => {
    const { colors, frames } = ART[name];
    return left ? mirrored(sprite(name, frame)) : paint(frames[frame], colors);
  });
  /** Dieter ohne Mütze. jacket: Farbe der Jacke im Düngerrausch, sonst null. */
  const heroSprite = (pose, left, boots, jacket) => cached(`hero/${pose}/${left}/${boots}/${jacket}`, () => {
    if (left) return mirrored(heroSprite(pose, false, boots, jacket));
    const { colors, frames } = ART.hero;
    const rows = frames[POSE[pose]];
    return paint(boots ? bootsOn(rows) : rows, { ...colors, y: jacket ?? colors.y, r: BOOT });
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
    const fit = fitView(width, height, portrait, keys);
    const { cols, rows, scale, ratio } = fit;
    if (canvas.width !== cols || canvas.height !== rows) [canvas.width, canvas.height] = [cols, rows];
    cam.resize(fit);
    const [cssWidth, cssHeight] = [cols, rows].map((n) => (n * scale) / ratio);
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${cssHeight}px`;
    return { width: Math.min(width, cssWidth), height: Math.min(height, cssHeight), scale };
  }

  function enter(game) {
    fx.clear();
    cam.enter(game);
  }
  const handle = (events) => fx.handle(events, (cam.y + canvas.height) / T);

  // --- Landschaft ------------------------------------------------------------------------------

  /** Kachel mit Umriss an offenen Seiten. sides: 1 links, 2 rechts, 4 unten. */
  function tileImage(world, char, deep, sides, frame) {
    return cached(`${world}/${char}/${deep}/${sides}/${frame}`, () => {
      const [top, colors, below] = LOOKS[world].tiles[char];
      let rows = TILE_ART[deep && below ? below : top];
      if (frame && BELTS[char]) rows = rollBelt(rows, frame);
      else if (frame) rows = rows.map((row) => row.slice(8) + row.slice(0, 8));     // Wellen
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
    const x0 = Math.floor(cam.x / T);
    const y0 = Math.floor(cam.y / T);
    const wave = Math.floor(time * 2) % 2;
    const roll = Math.floor(time * MOVES.beltSpeed * T) % T;
    const tileAt = (x, y) => tileOf(game, x, Math.min(y, game.height - 1));
    for (let y = y0; y <= (cam.y + canvas.height) / T; y++) {
      for (let x = x0; x <= (cam.x + canvas.width) / T; x++) {
        // Unter der Karte geht der Boden weiter
        const char = y < game.height || FLOOR.has(game.tileAt(x, game.height - 1)) ? tileAt(x, y) : '.';
        if (char === '.' || !tiles[char]) continue;
        const terrain = Boolean(tiles[char][2]);
        const above = tileAt(x, y - 1);
        const deep = isDeep(tiles, char, above, y);
        let sides = 0;
        if (terrain && char !== '~') {
          if (!BESIDE.has(tileAt(x - 1, y))) sides |= 1;
          if (!BESIDE.has(tileAt(x + 1, y))) sides |= 2;
          if (!BESIDE.has(tileAt(x, y + 1))) sides |= 4;
        }
        const frame = char === '~' ? wave : BELTS[char] ? (roll * BELTS[char] + T) % T : 0;
        // Ein betretenes morsches Brett wackelt, bevor es fällt
        const loose = char === '-' && game.rotten.has(game.cellOf(x, y)) ? Math.round(Math.sin(time * 50 + x)) : 0;
        g.drawImage(tileImage(world, char, deep, sides, frame), sx(x), sy(y) + loose);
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
      const locked = game.enemies.some((e) => BOSSES.has(e.type));
      const near = !locked && Math.abs(game.hero.x - x) < 5;
      g.drawImage(sprite('gate', near ? 1 : 0), sx(x), sy(y - 1));
      if (locked) g.drawImage(sprite('lock'), sx(x) + 10, sy(y) - 1);
    } else if (type === 'valve') g.drawImage(sprite('valve', game.valve ? 1 : 0), sx(x), sy(y) - (item.time > 0.12 ? 2 : 0));
    else if (type === 'hatch') {
      const image = sprite('hatch', item.active ? 1 : 0);
      g.drawImage(image, sx(x), sy(y + 1) - image.height);
      if (item.active && !game.hero.travel) g.drawImage(sprite('arrow'), sx(x) + 4, sy(y) - 14 + (beat % 2) * 2);
    } else if (type === 'rush' && !item.active) g.drawImage(sprite('rush'), sx(x) + 2, sy(y) + 3 - (beat % 2));
  }

  function drawEnemy(e) {
    if (e.type === 'mole') {
      if (e.state === 'hidden') {
        stand(sprite('mound'), e, Math.floor(time * 6) % 4 === 0 ? -1 : 0);
        return;
      }
      // Kommt in Stufen aus dem Hügel und versinkt wieder.
      const image = sprite('mole', enemyFrame(e, time), e.dir < 0);
      const left = ENEMIES.mole.up - e.time;
      const shown = Math.min(image.height, Math.ceil(Math.min(e.time, Math.max(0, left)) * 40) * 2 + 2);
      const x = sx(e.x + e.w / 2) - 8;
      const y = sy(e.y + e.h);
      g.drawImage(image, 0, 0, 16, shown, x, y - shown, 16, shown);
      stand(sprite('mound'), e, 2);
      return;
    }
    const frame = enemyFrame(e, time);
    const left = e.dir < 0;
    const white = e.hurt > 0 && Math.floor(e.hurt * 14) % 2;
    stand(white ? flash(e.type, frame, left) : sprite(e.type, frame, left), e);
    if (BOSSES.has(e.type) && e.state === 'dizzy') {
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

  function drawHero(x, y, pose, left, hat, { boots = false, jacket = null } = {}) {
    g.drawImage(heroSprite(pose, left, boots, jacket), x, y);
    g.drawImage(hatSprite(hat, left), x, y - HAT_LIFT);
  }

  function drawDieter(game, hat) {
    const { hero, power } = game;
    if (hero.hurt > 0 && hero.stun === 0 && Math.floor(hero.hurt * 12) % 2) return;
    const left = hero.wall ? hero.wall < 0 : hero.dir < 0;
    const x = sx(hero.x + hero.w / 2) - 8;
    const y = sy(hero.y + hero.h) - 16;
    const pose = game.status === 'won' ? 'cheer' : heroPose(hero, walked);
    if (hero.gliding) g.drawImage(sprite('umbrella'), x - 2, y - 11);
    drawHero(x, y, pose, left, hat, { boots: power === 'boots', jacket: rushColor(game, time) });
    if (power === 'magnet' && !hero.carry) g.drawImage(sprite('magnet', 0, left), x + (left ? -7 : 11), y + 4);
    if (power === 'can' && !hero.carry) g.drawImage(sprite('can', 0, left), x + (left ? -7 : 11), y + 6);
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
      cam.follow(game, dt);
      fx.move(dt);
    }
    const world = LOOKS[game.level?.world] ? game.level.world : 'garden';
    const settled = cam.y;
    if (fx.shake > 0 && !calm?.matches) cam.y += Math.sin(time * 70) * Math.min(3, fx.shake * 8);

    drawBackdrop(world, cam.x, cam.y, game.height * T - canvas.height);
    const near = (b, pad = 2) => (b.x + pad) * T > cam.x && (b.x - pad) * T < cam.x + canvas.width;
    // Das Tor steht hinter allem, der Maulwurf hinter der Bodenkante.
    for (const item of game.items) if (item.type === 'goal' && near(item, 3)) drawItem(game, item);
    drawTiles(game, world);
    for (const lift of game.lifts) if (near(lift, 4)) g.drawImage(sprite('lift'), sx(lift.x), sy(lift.y));
    for (const item of game.items) if (item.type !== 'goal' && near(item)) drawItem(game, item);
    for (const e of game.enemies) if (near(e, e.type === 'blower' ? 7 : 3)) drawEnemy(e);
    for (const s of fx.scrap) {
      const image = sprite(s.type, BOSSES.has(s.type) ? BOSS_POSE.dizzy : 0);
      g.save();
      g.translate(0, sy(s.y) * 2 + image.height);
      g.scale(1, -1);
      g.drawImage(image, sx(s.x + s.w / 2) - image.width / 2, sy(s.y));
      g.restore();
    }
    for (const s of game.shots) g.drawImage(sprite('drop', 0, s.dir > 0), sx(s.x) - 1, sy(s.y));
    for (const c of game.clods) g.drawImage(sprite(c.kind === 'snow' ? 'snow' : 'clod', 0, Math.floor(time * 8) % 2 === 0), sx(c.x) - 1, sy(c.y));
    drawDieter(game, hat);
    for (const p of game.pumpkins) if (p.state !== 'gone' && near(p)) stand(sprite('pumpkin'), p);
    for (const b of fx.bits) {
      if (b.image) {
        const image = sprite(...b.image);
        g.drawImage(image, sx(b.x) - image.width / 2, sy(b.y) - image.height / 2);
      } else rect(b.color, sx(b.x) - 1, sy(b.y) - 1, b.size, b.size);
    }
    const dark = blackout(game.hero);
    if (dark > 0) {
      g.globalAlpha = dark;
      rect(INK, 0, 0, canvas.width, canvas.height);
      g.globalAlpha = 1;
    }
    cam.y = settled;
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
