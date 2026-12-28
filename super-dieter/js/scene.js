// Super Dieter – was beide Darstellungen gemeinsam haben (render.js flach, render3d.js plastisch):
// Bildgröße, Kamera, Splitter und Sterne, Bewegungsbilder. Zeichnet nichts.
//
//   fitView(breite, höhe, hochkant, tasten)   → { cols, rows, scale, lowest, ratio } in Bildpunkten des Spiels
//   createCamera()                            x, y: linke obere Ecke in Bildpunkten; resize, enter, follow
//   createEffects()                           bits, scrap, shake; handle(events, unterkante), move(dt), clear()
//   heroPose(hero, walked), enemyFrame(gegner, time)   Name bzw. Nummer des Bilds aus sprites.js
//   rushColor(game, time)                     Farbe, in der Dieter im Düngerrausch leuchtet, sonst null
//   blackout(hero)                            0 bis 1: Blende beim Weg durch eine Kellerluke
//   tileOf(game, x, y)                        Zeichen für LOOKS: wie tileAt(), aber a und b für leere Hahn-Blöcke
//                                             und q für eine Platte, die nur von der Seite zu treffen ist
//   isDeep(tiles, char, above, y), BESIDE     Bodenkachel unter der Oberfläche; Nachbarn ohne Umriss dazwischen
//   BOSSES                                    Endgegner: Solange einer lebt, ist das Tor zu

import { VIEW, ENEMIES, HATCH } from './config.js';
import { BOSS_POSE, INK } from './sprites.js';

const T = VIEW.tile;
const FEET = 0.6;                // so weit unten im Bild stehen Dieters Füße, falls dort keine Tasten sind
const AHEAD = 0.1;               // Vorausschau in Blickrichtung, Anteil der Breite
const PORTRAIT_ROWS = 13;
const MAX_BITS = 160;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const BOSSES = new Set(['boss', 'plough']);

const FLOOR = new Set(['#', 'S']);
const LID = new Set(['I', '(', ')', 'Q', 'q']);        // liegt wie ein Deckel auf dem Boden darunter
export const BESIDE = new Set([...FLOOR, ...LID]);

export function tileOf(game, x, y) {
  const char = game.tileAt(x, y);
  if (char === 'A' || char === 'B') return game.isSolid(x, y) ? char : char.toLowerCase();
  if (char !== 'Q' || game.tileAt(x, y - 1) === '.') return char;
  return game.tileAt(x - 1, y) === '.' || game.tileAt(x + 1, y) === '.' ? 'q' : char;
}

export function isDeep(tiles, char, above, y) {
  if (!tiles[char][2]) return false;
  // Haben Steine ein eigenes Bild für die Tiefe, sind sie Teil des Bodens
  return y <= 0 || above === '~' || LID.has(above) || above === char || (Boolean(tiles.S[2]) && FLOOR.has(above) && FLOOR.has(char));
}

/** Größte ganze Vergrößerung, bei der beide Mindestmaße passen. tasten: Höhe der Tasten vor dem Bild in CSS-Pixeln. */
export function fitView(width, height, portrait, keys = 0) {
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
  return { cols, rows, scale, ratio, lowest: rows - Math.ceil((keys * ratio) / scale) - 3 };
}

export function createCamera() {
  const cam = { x: 0, y: 0, look: 0, width: 1, height: 1 };
  const seen = { x: 0, y: 0 };   // wo Dieter zuletzt war
  let lowest = 0;                // tiefste Bildzeile für Dieters Füße, darunter liegen Tasten

  function limits(game) {
    const room = (size, seen) => Math.max(0, size * T - seen);
    cam.x = clamp(cam.x, 0, room(game.width, cam.width));
    // Unten endet das Bild mit der Karte, außer Dieter stünde dann hinter den Tasten.
    const feet = Math.round((game.hero.y + game.hero.h) * T);
    const bottom = Math.max(game.height * T - cam.height, Math.min(feet, game.height * T) - lowest);
    // Oben darf der Himmel über der Karte zu sehen sein: Dort kann man springen.
    cam.y = clamp(cam.y, -3 * T, bottom);
  }

  cam.resize = ({ cols, rows, lowest: low }) => {
    cam.x += (cam.width - cols) / 2;
    cam.y += (cam.height - rows) * FEET;
    [cam.width, cam.height, lowest] = [cols, rows, low];
  };

  cam.follow = (game, dt) => {
    const { hero } = game;
    // Durch die Luke springt die Kamera mitten in der Blende mit, statt quer durch die Erde zu fahren
    const jumped = hero.travel && Math.hypot(hero.x - seen.x, hero.y - seen.y) > 2;
    [seen.x, seen.y] = [hero.x, hero.y];
    if (jumped) {
      cam.enter(game);
      return;
    }
    const [w, h] = [cam.width, cam.height];
    const wantLook = hero.dir * AHEAD * w;
    cam.look += clamp(wantLook - cam.look, -w * 0.35 * dt, w * 0.35 * dt);
    const middle = (hero.x + hero.w / 2) * T;
    cam.x += (middle + cam.look - w / 2 - cam.x) * Math.min(1, dt * 9);
    cam.x = clamp(cam.x, middle - w * 0.66, middle - w * 0.34);

    // Senkrecht erst nach der Landung nachziehen; im Sprung nur, wenn es eng wird.
    const feet = (hero.y + hero.h) * T;
    const rest = feet - Math.min(h * FEET, lowest);
    if (hero.ground || hero.gliding) cam.y += (rest - cam.y) * Math.min(1, dt * 6);
    const top = feet - T * 2.6;
    const floor = feet - h * 0.68;             // beim Fallen bleibt unten ein Drittel frei
    cam.y = clamp(cam.y, floor, Math.max(floor, top));
    limits(game);
  };

  cam.enter = (game) => {
    const { hero } = game;
    [seen.x, seen.y] = [hero.x, hero.y];
    cam.look = AHEAD * cam.width;
    cam.x = (hero.x + hero.w / 2) * T + cam.look - cam.width / 2;
    cam.y = (hero.y + hero.h) * T - cam.height * FEET;
    limits(game);
  };
  return cam;
}

export function createEffects() {
  const fx = { bits: [], scrap: [], shake: 0 };     // scrap: besiegte Gegner, die aus dem Bild fallen

  /** Klötzchen, die auseinanderfliegen. */
  function burst(x, y, colors, count = 6, size = 3, force = 1) {
    for (let i = 0; i < count && fx.bits.length < MAX_BITS; i++) {
      const angle = -Math.PI * (0.12 + 0.76 * (count === 1 ? 0.5 : i / (count - 1)));
      const speed = (5 + (i * 7) % 4) * force;
      fx.bits.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, color: colors[i % colors.length], size, time: 0.65 });
    }
  }
  const pop = (image, x, y, life = 0.8) => fx.bits.push({ x, y, vx: 0, vy: -3, image, time: life, weight: 0 });

  /** lowest: unterster sichtbarer Punkt in Feldern, dort spritzt es nach einem Sturz. */
  fx.handle = (events, lowest) => {
    for (const e of events) {
      const [x, y] = [e.x + 0.5, e.y + 0.5];
      if (e.type === 'radish') burst(x, y, ['#ffe14d', '#ffffff'], 5, 2, 0.7);
      else if (e.type === 'gnome') { burst(x, y, ['#35c2d8', '#ffe14d', '#ffffff'], 12); pop(['star', 0], x, y - 0.6); }
      else if (e.type === 'crate') burst(x, y, ['#ffc861', '#e0803a', INK], 9, 4);
      else if (e.type === 'power') pop([e.power, 0], x, y - 0.5, 1);
      else if (e.type === 'land') burst(e.x + 0.35, e.y + 0.95, ['#ffffff'], 4, 2, 0.4);
      else if (e.type === 'jump') burst(e.x + 0.35, e.y + 0.95, ['#ffffff'], 3, 2, 0.35);
      else if (e.type === 'defeat') {
        const big = BOSSES.has(e.enemy);
        const def = ENEMIES[e.enemy];
        fx.scrap.push({ type: e.enemy, x: e.x, y: e.y, w: def.width, h: def.height, vy: -7, time: 1.2 });
        burst(e.x + def.width / 2, e.y + def.height / 2, ['#ffe14d', '#ffffff', '#ff8a2a'], big ? 40 : 8, big ? 5 : 3, big ? 1.8 : 1);
        if (big) fx.shake = 0.6;
      } else if (e.type === 'hit') { burst(x, y, ['#ffffff', '#ffe14d'], 8, 3); if (BOSSES.has(e.enemy)) fx.shake = 0.2; }
      else if (e.type === 'soak') burst(x, y, ['#a8e6ff', '#3a86d8'], 5, 2);
      else if (e.type === 'fall') burst(e.x + 0.35, Math.min(e.y, lowest - 0.5), ['#ffffff', '#a8e6ff'], 14, 3, 1.3);
      else if (e.type === 'hurt') { pop(['heart', 1], x, y - 0.8); fx.shake = 0.15; }
      else if (e.type === 'powerLost') burst(x, y, ['#fff8e0', '#e2375a'], 8);
      else if (e.type === 'checkpoint') burst(x, e.y, ['#a8e6ff', '#3a86d8', '#ffffff'], 12);
      else if (e.type === 'boss') fx.shake = 0.4;
      else if (e.type === 'wallJump') burst(e.x + 0.35, e.y + 0.6, ['#ffffff'], 5, 2, 0.5);
      else if (e.type === 'airJump') burst(e.x + 0.35, e.y + 1, ['#ff5fa2', '#ffffff'], 8, 2, 0.6);
      else if (e.type === 'poundLand') { burst(e.x + 0.35, e.y + 0.95, ['#ffffff', '#ffe9a8'], 9, 3, 0.8); fx.shake = Math.max(fx.shake, 0.12); }
      else if (e.type === 'slab') burst(x, y, ['#d9b58a', '#a87f58', INK], 9, 4);
      else if (e.type === 'rotten') burst(x, e.y + 0.2, ['#c4a06c', '#80603f'], 6, 3, 0.5);
      else if (e.type === 'valve') burst(x, y, e.on ? ['#ffd3a8', '#e8703a'] : ['#a8e6ff', '#2f86e0'], 10, 3);
      else if (e.type === 'splat') burst(e.x + 0.35, e.y + 0.35, ['#ff8f2e', '#ffd23f', '#4fae4a'], 12, 3);
      else if (e.type === 'rush') { burst(x, y, ['#6fe04a', '#eaffd0', '#ffe14d'], 14, 3, 1.2); pop(['rush', 0], x, y - 0.6, 1); }
      else if (e.type === 'rushEnd') burst(x, y, ['#6fe04a', '#ffffff'], 6, 2, 0.6);
      else if (e.type === 'clank') burst(x, e.y, ['#ffffff', '#ffe14d'], 5, 2, 0.7);
      else if (e.type === 'won') burst(e.x + 1, e.y - 0.5, ['#ffe14d', '#f2476a', '#35c2d8', '#62d14e'], 24, 3, 1.5);
    }
  };

  fx.move = (dt) => {
    fx.shake = Math.max(0, fx.shake - dt);
    for (const b of fx.bits) {
      b.time -= dt;
      b.vy += (b.weight ?? 26) * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }
    fx.bits = fx.bits.filter((b) => b.time > 0);
    for (const s of fx.scrap) {
      s.time -= dt;
      s.vy += 40 * dt;
      s.y += s.vy * dt;
    }
    fx.scrap = fx.scrap.filter((s) => s.time > 0);
  };

  fx.clear = () => Object.assign(fx, { bits: [], scrap: [], shake: 0 });
  return fx;
}

export function heroPose(hero, walked) {
  if (hero.stun > 0) return 'hurt';
  if (hero.pound) return 'pound';
  if (hero.wall && hero.vy > 0) return 'wall';
  if (hero.carry) {
    if (!hero.ground || Math.abs(hero.vx) < 0.5) return 'carry';
    return ['carry1', 'carry', 'carry2', 'carry'][Math.floor(walked * 1.4) % 4];
  }
  if (!hero.ground) return hero.vy < 0 ? 'jump' : 'fall';
  if (Math.abs(hero.vx) < 0.5) return 'idle';
  return ['run1', 'run2', 'run3', 'run2'][Math.floor(walked * 1.4) % 4];
}

export function enemyFrame(e, time) {
  const quick = Math.floor(time * 9) % 2;
  if (e.type === 'mole') return Math.floor(time * 4) % 2;
  if (e.type === 'blower') return e.state === 'gust' ? 2 : quick;
  if (e.type === 'hopper') return e.state === 'hop' ? 1 : 0;
  if (!BOSSES.has(e.type)) return e.type === 'snail' ? Math.floor(time * 3) % 2 : quick;
  if (e.state === 'asleep' || e.state === 'dizzy') return BOSS_POSE[e.state];
  return BOSS_POSE.roll[quick];
}

const RUSH_COLORS = ['#6fe04a', '#ffffff', '#35c2d8', '#ffe14d'];
export function rushColor(game, time) {
  if (!(game.rush > 0)) return null;
  // Kurz vor Schluss blinkt es nur noch
  if (game.rush < 2 && Math.floor(game.rush * 6) % 2) return null;
  return RUSH_COLORS[Math.floor(time * 8) % RUSH_COLORS.length];
}

export const blackout = ({ travel }) => (travel ? clamp(1.5 - Math.abs((travel.time / HATCH.time) * 2 - 1) * 1.5, 0, 1) : 0);
