// Super Dieter – Spielmechanik. Rein rechnend, kein DOM, kein Zufall: gleiche
// Eingaben ergeben denselben Lauf. Längen in Feldern, y wächst nach unten.
//
// Nutzung
//   const game = new Game(level, run)            level aus levels.js, run aus state.js
//   game.advance(dt, { left, right, jump, action })   je Frame, dt in Sekunden
//   for (const e of game.drainEvents()) …        für Ton, Effekte und Spielstand
//   game.status                                  'playing' | 'won' | 'lost'
//
// Spielstand
//   Ereignis 'checkpoint'  saveCheckpoint(state, e.progress)
//   Ereignis 'won'         finishRun(state, e.result)
//   Ereignis 'lost'        retryRun(state, game.time), dann new Game(level, state.run)
//   Ein Sturz mit Rest-Herzen setzt Dieter von selbst an den letzten Halt.
//
// Zeichnen: game.hero, enemies, items, lifts, shots, clods haben x, y (linke obere
// Ecke); tileAt(x, y) liefert das Zeichen, auch nach zerbrochenen Kisten.
//
// Regeln
// - Fester Rechenschritt von 1 / PHYSICS.stepRate. Bei diesem Tempo legt nichts mehr
//   als ein Viertelfeld je Schritt zurück, deshalb kann niemand durch Wände fallen.
// - Loslassen beim Steigen kappt den Sprung. Wer beim Abprall von einem Gegner
//   Springen hält, prallt so hoch ab wie bei einem vollen Sprung.
// - Kisten und Truhen zerbrechen mit dem Kopf oder durch einen tiefen Fall darauf.
//   Wer auf der zerbrochenen Kiste steht, ist besiegt (nicht der Endgegner).
// - Das Tor zählt so groß, wie es aussieht: 2×2 Felder, G ist links unten.
// - Links und rechts ist die Karte zu, oben offen, unten der Abgrund.
//
// Ereignisse { type, x, y, … }: jump, land, spring, radish, gnome {index}, crate, power
//   {power}, powerLost, hurt, fall, respawn, shot, soak (Wasser prallt ab), hit {enemy},
//   defeat {enemy}, throw, gust, boss (erwacht), locked (Tor zu), checkpoint, won, lost

import {
  PHYSICS as P, TILES, OBJECTS, LIFT, LEVEL_LIMITS, HERO, ENEMIES, POWERS, DIFFICULTIES,
} from './config.js';

export const STEP = 1 / P.stepRate;

const EPS = 1e-6;
const MAX_EVENTS = 256;
const SHOT = { width: 0.4, height: 0.3, life: 0.9 };
const CLOD = { width: 0.4, height: 0.4, gravity: 25, flight: 0.8, maxSpeed: 9 };
const KNOCK = { x: 5, y: 8, time: 0.25 };        // Rückstoß nach einem Treffer
const BOSS_HURT = 1;                             // so lange ist der Endgegner unverwundbar

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const box = (x, y, w, h) => ({ x, y, w, h });
const centerX = (b) => b.x + b.w / 2;

/** Alle Feldnummern, die die Strecke [from, from + size] berührt. */
function span(from, size) {
  const list = [];
  for (let i = Math.floor(from + EPS); i <= Math.floor(from + size - EPS); i++) list.push(i);
  return list;
}

/** Hin und her zwischen 0 und distance. */
function swing(time, distance, speed) {
  const way = (time * speed) % (2 * distance);
  return way <= distance ? way : 2 * distance - way;
}

export class Game {
  constructor(level, run) {
    const rows = Array.isArray(level?.rows) && level.rows.length ? level.rows.map(String) : ['D'];
    this.level = level;
    this.width = Math.max(1, Math.min(LEVEL_LIMITS.maxWidth, Math.max(...rows.map((r) => r.length))));
    this.height = Math.min(LEVEL_LIMITS.maxHeight, rows.length);
    this.difficulty = DIFFICULTIES[run?.difficulty] ?? DIFFICULTIES.normal;
    this.status = 'playing';
    this.events = [];
    this.clock = 0;                // Zeit seit dem Laden: treibt Bretter und Wespen
    this.rest = 0;
    this.time = run?.time ?? 0;
    this.hearts = run?.hearts ?? this.difficulty.hearts;
    this.power = Object.hasOwn(POWERS, run?.power ?? '') ? run.power : null;
    this.radishes = run?.radishes ?? 0;
    this.gnomes = Array.from({ length: LEVEL_LIMITS.gnomes }, (_, i) => run?.gnomes?.[i] === true);
    this.taken = new Set();
    this.checkpoint = null;
    this.cells = [];
    this.items = [];
    this.enemies = [];
    this.lifts = [];
    this.shots = [];               // Wasser aus der Gießkanne
    this.clods = [];               // geworfene Erde
    this.chests = new Map();       // Feldnummer -> Hilfsmittel
    this.readLevel(rows, new Set(run?.taken ?? []), run?.checkpoint ?? null);

    this.hero = {
      x: 0, y: 0, w: HERO.width, h: HERO.height, vx: 0, vy: 0, dir: 1,
      ground: false, lift: null, jumping: false, gliding: false, hurt: 0, stun: 0, cooldown: 0,
    };
    this.coyote = 0;
    this.buffer = 0;
    this.jumpHeld = false;
    this.placeHero();
  }

  // --- Karte ------------------------------------------------------------------

  cellOf(x, y) { return y * this.width + x; }

  readLevel(rows, taken, checkpoint) {
    let start = null;
    let gnome = 0;
    let chest = 0;
    let barrel = null;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const char = rows[y][x] ?? '.';
        const cell = this.cellOf(x, y);
        const tile = Object.hasOwn(TILES, char) ? TILES[char] : null;
        this.cells.push(tile ? char : '.');
        if (tile?.holds === 'power') this.chests.set(cell, this.level.powers?.[chest++] ?? null);
        if (tile?.breakable && taken.has(cell)) {
          this.cells[cell] = '.';
          this.taken.add(cell);
        }
        if (!Object.hasOwn(OBJECTS, char)) continue;
        const { id, axis } = OBJECTS[char];
        if (id === 'start') start ??= { x, y };
        else if (id === 'lift') this.lifts.push({ x, y, home: { x, y }, axis, w: LIFT.width, h: 0.3, dx: 0, dy: 0 });
        else if (Object.hasOwn(ENEMIES, id)) this.enemies.push(this.createEnemy(id, x, y));
        else {
          const item = { type: id, x, y, cell, active: false, time: 0 };
          if (id === 'gnome') item.index = gnome++;
          if (id === 'checkpoint' && cell === checkpoint) {
            item.active = true;
            barrel = { x, y };
            this.checkpoint = cell;
          }
          const gone = (id === 'radish' && taken.has(cell)) || (id === 'gnome' && this.gnomes[item.index]);
          if (id === 'radish' && gone) this.taken.add(cell);
          if (!gone) this.items.push(item);
        }
      }
    }
    this.start = start ?? { x: 0, y: 0 };
    this.spawn = barrel ?? this.start;
  }

  /** Zeichen der Landschaft; seitlich Stein, unten Luft, über der Karte wie die oberste Zeile. */
  tileAt(x, y) {
    if (x < 0 || x >= this.width) return 'S';
    if (y >= this.height) return '.';
    return this.cells[this.cellOf(x, Math.max(0, y))];
  }

  isSolid(x, y) { return TILES[this.tileAt(x, y)].solid === true; }

  /** Trägt das Feld jemanden, der darauf steht? */
  isFloor(x, y) { return this.isSolid(x, y) || (y >= 0 && TILES[this.tileAt(x, y)].oneWay === true); }

  isFree(body) {
    return span(body.x, body.w).every((x) => span(body.y, body.h).every((y) => !this.isSolid(x, y)));
  }

  /** Seitlich bewegen. true = gegen eine Wand. */
  moveX(body, dx) {
    if (dx === 0) return false;
    body.x += dx;
    const edge = Math.floor(dx > 0 ? body.x + body.w - EPS : body.x + EPS);
    if (!span(body.y, body.h).some((y) => this.isSolid(edge, y))) return false;
    body.x = dx > 0 ? edge - body.w : edge + 1;
    return true;
  }

  /** Senkrecht bewegen. Rückgabe: { hit: 'floor' | 'ceiling' | null, y, columns }. */
  moveY(body, dy) {
    const before = body.y + body.h;
    body.y += dy;
    const columns = span(body.x, body.w);
    if (dy >= 0) {
      const y = Math.floor(body.y + body.h - EPS);
      const holds = (x) => this.isSolid(x, y) || (this.isFloor(x, y) && before <= y + EPS);
      if (!columns.some(holds)) return { hit: null };
      body.y = y - body.h;
      return { hit: 'floor', y, columns };
    }
    const y = Math.floor(body.y + EPS);
    const blocked = columns.filter((x) => this.isSolid(x, y));
    if (blocked.length === 0) return { hit: null };
    body.y = y + 1;
    return { hit: 'ceiling', y, columns: blocked };
  }

  // --- Ablauf -------------------------------------------------------------------

  advance(dt, input = {}) {
    if (!(dt > 0)) return;
    this.rest += Math.min(P.maxFrameDt, dt);
    while (this.rest >= STEP - 1e-9) {
      this.rest = Math.max(0, this.rest - STEP);
      if (this.status === 'playing') this.step(input);
    }
  }

  /** Genau ein Rechenschritt. */
  step(input) {
    this.time += STEP;
    this.clock += STEP;
    this.moveLifts();
    this.moveHero(input);
    if (this.touchTiles()) return;
    if (this.touchItems()) return;
    this.useAction(input);
    this.moveEnemies();
    this.moveShots();
    this.moveClods();
    this.touchEnemies();
  }

  emit(type, body = this.hero, data = {}) {
    if (this.events.length < MAX_EVENTS) this.events.push({ type, x: body.x, y: body.y, ...data });
  }

  /** Ereignisse seit dem letzten Abruf. */
  drainEvents() {
    const { events } = this;
    this.events = [];
    return events;
  }

  /** Stand für saveCheckpoint(). */
  progress() {
    return {
      checkpoint: this.checkpoint, time: this.time, hearts: this.hearts, power: this.power,
      radishes: this.radishes, gnomes: [...this.gnomes], taken: [...this.taken],
    };
  }

  /** Ergebnis für finishRun(). */
  result() {
    return { time: this.time, radishes: this.radishes, gnomes: [...this.gnomes] };
  }

  // --- Dieter ---------------------------------------------------------------------

  placeHero() {
    Object.assign(this.hero, {
      x: this.spawn.x + (1 - HERO.width) / 2, y: this.spawn.y + 1 - HERO.height,
      vx: 0, vy: 0, ground: false, lift: null, jumping: false, gliding: false, stun: 0,
    });
    this.coyote = 0;
    this.buffer = 0;
  }

  moveHero(input) {
    const { hero } = this;
    const jump = input.jump === true;
    hero.hurt = Math.max(0, hero.hurt - STEP);
    hero.stun = Math.max(0, hero.stun - STEP);
    this.ride();

    // Laufen
    const wish = hero.stun > 0 ? 0 : Number(input.right === true) - Number(input.left === true);
    const top = P.runSpeed * (this.power === 'coffee' ? POWERS.coffee.runFactor : 1);
    const grip = (hero.ground ? 1 : P.airControl) * STEP;
    if (wish !== 0) {
      hero.dir = wish;
      const turning = Math.sign(hero.vx) === -wish;
      hero.vx += wish * (turning ? P.friction : P.acceleration) * grip;
    }
    if (wish === 0) hero.vx = Math.sign(hero.vx) * Math.max(0, Math.abs(hero.vx) - P.friction * grip);
    hero.vx = clamp(hero.vx, -top, top);

    // Springen: früh Tippen und kurz nach der Kante zählt beides
    this.buffer = jump && !this.jumpHeld ? P.jumpBuffer : Math.max(0, this.buffer - STEP);
    this.coyote = hero.ground ? P.coyote : Math.max(0, this.coyote - STEP);
    this.jumpHeld = jump;
    if (this.buffer > 0 && this.coyote > 0 && hero.stun === 0) {
      hero.vy = -P.jump;
      hero.jumping = true;
      hero.lift = null;
      this.buffer = 0;
      this.coyote = 0;
      this.emit('jump');
    }
    if (hero.jumping && !jump && hero.vy < 0) hero.vy *= P.jumpCut;
    if (!jump || hero.vy >= 0) hero.jumping = false;

    // Fallen, mit Schirm langsam
    hero.vy = Math.min(P.maxFall, hero.vy + P.gravity * STEP);
    hero.gliding = this.power === 'umbrella' && jump && hero.vy > POWERS.umbrella.glideFall;
    if (hero.gliding) hero.vy = POWERS.umbrella.glideFall;

    if (this.moveX(hero, hero.vx * STEP)) hero.vx = 0;
    const wind = this.windAt(hero);
    if (wind !== 0) this.moveX(hero, wind * STEP);
    this.fallSpeed = hero.vy;              // Tempo vor der Landung, für Trampolin und Gegner
    this.bottomBefore = hero.y + hero.h;
    this.fly();
  }

  /** Mit dem Brett mitfahren; unter einer Decke fällt Dieter durch, statt festzustecken. */
  ride() {
    const { hero } = this;
    if (!hero.lift) return;
    this.moveX(hero, hero.lift.dx);
    const y = hero.lift.y - hero.h;
    if (this.isFree(box(hero.x, y, hero.w, hero.h))) hero.y = y;
    else hero.lift = null;
  }

  fly() {
    const { hero } = this;
    const wasGround = hero.ground;
    const from = hero.y + hero.h;
    const rising = hero.vy < 0;
    const { hit, y, columns } = this.moveY(hero, hero.vy * STEP);
    hero.ground = hit === 'floor';
    hero.lift = null;

    if (!rising) {
      for (const lift of this.lifts) {
        const inReach = from <= lift.y - lift.dy + EPS || from <= lift.y + EPS;
        if (!inReach || hero.y + hero.h < lift.y - EPS) continue;
        if (hero.x + hero.w <= lift.x || hero.x >= lift.x + lift.w) continue;
        if (!this.isFree(box(hero.x, lift.y - hero.h, hero.w, hero.h))) continue;
        hero.y = lift.y - hero.h;
        hero.ground = true;
        hero.lift = lift;
      }
    }
    if (hit === 'ceiling' && !this.slipPastEdge(y, columns)) {
      hero.vy = 0;
      hero.jumping = false;
      this.breakCrate(this.nearest(columns), y);
    }
    if (hero.ground) {
      if (!wasGround && this.fallSpeed > 3) this.emit('land');
      const crate = hero.lift ? undefined : this.crateBelow(y, columns);
      hero.vy = 0;
      if (crate !== undefined && this.fallSpeed >= P.crateStomp && this.breakCrate(crate, y)) {
        hero.vy = -P.bounce / 2;
        hero.ground = false;
      }
    }
  }

  nearest(columns) {
    const middle = centerX(this.hero) - 0.5;
    return columns.reduce((a, b) => (Math.abs(b - middle) < Math.abs(a - middle) ? b : a));
  }

  /** Kiste unter den Füßen, aber nur, wenn nichts anderes trägt. */
  crateBelow(y, columns) {
    const floor = columns.filter((x) => this.isFloor(x, y));
    return floor.length && floor.every((x) => TILES[this.tileAt(x, y)].breakable) ? this.nearest(floor) : undefined;
  }

  /** Streift der Kopf nur knapp eine Kante, rutscht Dieter daran vorbei. */
  slipPastEdge(y, columns) {
    const { hero } = this;
    const right = Math.max(...columns) + 1;
    const left = Math.min(...columns) - hero.w;
    for (const x of [right, left]) {
      if (Math.abs(x - hero.x) > P.edgeNudge) continue;
      const target = box(x, hero.y, hero.w, hero.h);
      if (!this.isFree(target) || !this.isFree({ ...target, y: y + 1 - EPS * 10 })) continue;
      hero.x = x;
      return true;
    }
    return false;
  }

  breakCrate(x, y) {
    const tile = TILES[this.tileAt(x, y)];
    if (!tile.breakable || y < 0 || x < 0 || x >= this.width) return false;
    const cell = this.cellOf(x, y);
    this.cells[cell] = '.';
    this.taken.add(cell);
    this.emit('crate', { x, y });
    const power = this.chests.get(cell);
    if (tile.holds === 'power' && Object.hasOwn(POWERS, power ?? '')) {
      this.power = power;
      this.emit('power', { x, y }, { power });
    } else {
      this.radishes += 1;
      this.emit('radish', { x, y });
    }
    const above = box(x, y - 0.5, 1, 0.55);
    for (const e of [...this.enemies]) {
      if (e.type !== 'boss' && e.type !== 'wasp' && e.state !== 'hidden' && overlap(above, e)) this.defeat(e);
    }
    return true;
  }

  /** Abgrund, Teich, Dornen. true = der Schritt ist zu Ende. */
  touchTiles() {
    const { hero } = this;
    if (hero.y > this.height + 0.5) return this.fall();
    const feet = hero.y + hero.h;
    let thorns = null;
    for (const x of span(hero.x + 0.1, hero.w - 0.2)) {
      for (const y of span(hero.y, hero.h)) {
        if (y < 0) continue;
        const tile = TILES[this.tileAt(x, y)];
        if (tile.deadly && feet > y + 0.3) return this.fall();
        if (tile.hurts && feet > y + 0.35) thorns = x;
      }
    }
    if (thorns !== null) this.hurt(thorns + 0.5);
    return this.status !== 'playing';
  }

  /** true = Level geschafft. */
  touchItems() {
    const { hero } = this;
    for (const item of [...this.items]) {
      item.time = Math.max(0, item.time - STEP);
      const area = item.type === 'goal' ? box(item.x + 0.1, item.y - 1, 1.8, 2)
        : item.type === 'spring' ? box(item.x + 0.05, item.y + 0.5, 0.9, 0.5)
          : box(item.x + 0.1, item.y + 0.1, 0.8, 0.9);
      const touching = overlap(hero, area);
      if (item.type === 'spring') {
        if (touching && this.fallSpeed > 1) {
          hero.vy = -P.spring;
          hero.ground = false;
          hero.jumping = false;
          this.coyote = 0;
          item.time = 0.25;
          this.emit('spring', item);
        }
      } else if (item.type === 'goal') {
        const locked = this.enemies.some((e) => e.type === 'boss');
        if (touching && !locked) {
          this.status = 'won';
          this.emit('won', item, { result: this.result() });
          return true;
        }
        if (touching && !item.active) this.emit('locked', item);
        item.active = touching;
      } else if (touching && item.type === 'checkpoint') {
        if (item.active) continue;
        item.active = true;
        this.checkpoint = item.cell;
        this.spawn = { x: item.x, y: item.y };
        this.emit('checkpoint', item, { progress: this.progress() });
      } else if (touching) {
        this.items.splice(this.items.indexOf(item), 1);
        if (item.type === 'radish') {
          this.radishes += 1;
          this.taken.add(item.cell);
          this.emit('radish', item);
        } else {
          if (item.index < this.gnomes.length) this.gnomes[item.index] = true;
          this.emit('gnome', item, { index: item.index });
        }
      }
    }
    return false;
  }

  useAction(input) {
    const { hero } = this;
    hero.cooldown = Math.max(0, hero.cooldown - STEP);
    if (input.action !== true || this.power !== 'can' || hero.cooldown > 0 || hero.stun > 0) return;
    hero.cooldown = POWERS.can.cooldown;
    const shot = {
      x: hero.dir > 0 ? hero.x + hero.w - SHOT.width : hero.x, y: hero.y + 0.35,
      w: SHOT.width, h: SHOT.height, dir: hero.dir, life: SHOT.life,
    };
    this.shots.push(shot);
    this.emit('shot', shot);
  }

  /** Treffer: erst das Hilfsmittel, dann ein Herz. from: Mitte des Verursachers. */
  hurt(from) {
    const { hero } = this;
    if (hero.hurt > 0) return;
    hero.hurt = P.hurtTime;
    if (this.power) {
      this.power = null;
      this.emit('powerLost');
    } else if (this.loseHeart()) return;
    else this.emit('hurt');
    hero.vx = (centerX(hero) < from ? -1 : 1) * KNOCK.x;
    hero.vy = -KNOCK.y;
    hero.stun = KNOCK.time;
    hero.ground = false;
    hero.lift = null;
    hero.jumping = false;
    this.coyote = 0;
  }

  /** Sturz oder Teich: kostet immer ein Herz, das Hilfsmittel bleibt. */
  fall() {
    this.emit('fall');
    if (this.loseHeart()) return true;
    this.placeHero();
    this.hero.hurt = P.hurtTime;
    this.shots = [];
    this.clods = [];
    this.emit('respawn');
    return true;
  }

  /** true = kein Herz mehr übrig. */
  loseHeart() {
    this.hearts = Math.max(0, this.hearts - 1);
    if (this.hearts > 0) return false;
    this.status = 'lost';
    this.emit('lost');
    return true;
  }

  // --- Bretter ------------------------------------------------------------------------

  moveLifts() {
    for (const lift of this.lifts) {
      const way = swing(this.clock, LIFT.distance, LIFT.speed);
      const x = lift.home.x + (lift.axis === 'x' ? way : 0);
      const y = lift.home.y + (lift.axis === 'y' ? way : 0);
      lift.dx = x - lift.x;
      lift.dy = y - lift.y;
      lift.x = x;
      lift.y = y;
    }
  }

  // --- Gegner --------------------------------------------------------------------------

  createEnemy(type, x, y) {
    const { width, height, health } = ENEMIES[type];
    return {
      type, x: x + (1 - width) / 2, y: y + 1 - height, w: width, h: height, home: { x, y },
      vy: 0, dir: -1, health, hurt: 0, time: 0,
      state: type === 'mole' ? 'hidden' : type === 'boss' ? 'asleep' : type === 'blower' ? 'calm' : 'walk',
      rolls: 0,
    };
  }

  setState(e, state) {
    e.state = state;
    e.time = 0;
  }

  moveEnemies() {
    for (const e of [...this.enemies]) {
      e.time += STEP;
      e.hurt = Math.max(0, e.hurt - STEP);
      if (e.type === 'wasp') this.moveWasp(e);
      else if (e.type === 'mole') this.moveMole(e);
      else if (e.type === 'boss') this.moveBoss(e);
      else {
        if (e.type === 'blower') this.updateBlower(e);
        if (e.state !== 'gust') this.patrol(e, this.speedOf(e));
        this.drop(e);
      }
      if (e.y <= this.height + 1) continue;
      if (e.type === 'boss') Object.assign(e, this.createEnemy('boss', e.home.x, e.home.y), { health: e.health });
      else this.enemies.splice(this.enemies.indexOf(e), 1);
    }
  }

  speedOf(e) { return ENEMIES[e.type].speed * this.difficulty.enemySpeed; }

  /** Schwerkraft. true = steht. */
  drop(e) {
    e.vy = Math.min(P.maxFall, e.vy + P.gravity * STEP);
    const { hit } = this.moveY(e, e.vy * STEP);
    if (hit) e.vy = 0;
    return hit === 'floor';
  }

  /** Läuft geradeaus. An Wand oder Kante dreht er um und liefert true. */
  patrol(e, speed) {
    const ahead = Math.floor(e.dir > 0 ? e.x + e.w + EPS : e.x - EPS);
    const below = Math.floor(e.y + e.h + 0.1);
    const standing = e.vy === 0 && span(e.x, e.w).some((x) => this.isFloor(x, below));
    if (this.moveX(e, e.dir * speed * STEP) || (standing && !this.isFloor(ahead, below))) {
      e.dir *= -1;
      return true;
    }
    return false;
  }

  moveWasp(e) {
    const { swingX, swingY, speed } = ENEMIES.wasp;
    const turn = this.clock * (speed / swingX) * this.difficulty.enemySpeed + e.home.x;
    const x = e.home.x + (1 - e.w) / 2 + Math.sin(turn) * swingX;
    e.dir = x >= e.x ? 1 : -1;
    e.x = x;
    e.y = e.home.y + (1 - e.h) / 2 + Math.sin(turn * 2) * swingY;
  }

  /** Taucht nur auf, wenn Dieter in Sicht, aber nicht genau darüber ist. */
  moveMole(e) {
    const { hidden, up, range } = ENEMIES.mole;
    const distance = Math.abs(centerX(this.hero) - centerX(e));
    if (e.state === 'hidden') {
      if (e.time >= hidden && distance <= range && distance > 1.2) this.setState(e, 'up');
      return;
    }
    e.dir = centerX(this.hero) < centerX(e) ? -1 : 1;
    if (e.time >= up) this.setState(e, 'hidden');
    else if (e.time - STEP < up * 0.35 && e.time >= up * 0.35) this.throwAt(e, 0);
  }

  /** Wirft Erde im Bogen auf Dieter, um `spread` Felder daneben. */
  throwAt(e, spread) {
    const x = centerX(e) - CLOD.width / 2;
    const y = e.y - 0.1;
    const t = CLOD.flight;
    const dx = centerX(this.hero) + spread - centerX(e);
    const dy = this.hero.y + this.hero.h / 2 - y;
    const clod = {
      x, y, w: CLOD.width, h: CLOD.height,
      vx: clamp(dx / t, -CLOD.maxSpeed, CLOD.maxSpeed),
      vy: clamp(dy / t - CLOD.gravity * t / 2, -18, -4),
    };
    this.clods.push(clod);
    this.emit('throw', clod);
  }

  updateBlower(e) {
    const { gust, calm } = ENEMIES.blower;
    if (e.state !== 'gust' && e.time >= calm && this.inFront(e, this.hero)) {
      this.setState(e, 'gust');
      this.emit('gust', e);
    } else if (e.state === 'gust' && e.time >= gust) this.setState(e, 'calm');
  }

  inFront(e, body) {
    const distance = (centerX(body) - centerX(e)) * e.dir;
    return distance > 0 && distance <= ENEMIES.blower.range && body.y < e.y + e.h && body.y + body.h > e.y;
  }

  windAt(body) {
    const wind = this.enemies.filter((e) => e.state === 'gust' && this.inFront(e, body))
      .reduce((sum, e) => sum + e.dir * ENEMIES.blower.push, 0);
    return clamp(wind, -ENEMIES.blower.push, ENEMIES.blower.push);
  }

  /** Rollt auf Dieter zu, ist danach benommen; jeder dritte Angriff ist ein Sprung mit Erdwurf. */
  moveBoss(e) {
    const def = ENEMIES.boss;
    const angry = e.health <= def.health / 2 ? 1.25 : 1;
    const speed = this.speedOf(e) * angry;
    const toHero = centerX(this.hero) < centerX(e) ? -1 : 1;
    if (e.state === 'asleep') {
      if (Math.abs(centerX(this.hero) - centerX(e)) <= def.range) {
        this.setState(e, 'dizzy');
        this.emit('boss', e);
      }
    } else if (e.state === 'dizzy') {
      if (e.time >= def.dizzy / angry) {
        e.dir = toHero;
        e.rolls += 1;
        if (e.rolls % 3 === 0) {
          e.vy = -def.hop;
          this.setState(e, 'hop');
        } else this.setState(e, 'roll');
      }
    } else if (e.state === 'roll') {
      if (this.patrol(e, speed) || e.time >= def.roll) this.setState(e, 'dizzy');
    } else if (e.state === 'hop') this.moveX(e, e.dir * speed * 0.8 * STEP);

    const landed = this.drop(e);
    if (e.state === 'hop' && landed) {
      for (const spread of [-2, 2]) this.throwAt(e, spread);
      this.setState(e, 'dizzy');
    }
  }

  damage(e) {
    if (e.hurt > 0) return;
    e.health -= 1;
    if (e.health <= 0) {
      this.defeat(e);
      return;
    }
    e.hurt = e.type === 'boss' ? BOSS_HURT : 0.3;
    this.emit('hit', e, { enemy: e.type });
  }

  defeat(e) {
    const index = this.enemies.indexOf(e);
    if (index === -1) return;
    this.enemies.splice(index, 1);
    this.emit('defeat', e, { enemy: e.type });
  }

  touchEnemies() {
    if (this.status !== 'playing') return;
    const { hero } = this;
    let stomped = false;
    for (const e of [...this.enemies]) {
      if (e.state === 'hidden' || !overlap(hero, e)) continue;
      // Von oben: im Fallen, und die Füße waren vorher über der Mitte des Gegners.
      const above = this.fallSpeed > 0 && this.bottomBefore <= e.y + e.h / 2;
      if (above && ENEMIES[e.type].stomp) {
        stomped = true;
        this.damage(e);
      } else if (!stomped && !(e.type === 'boss' && e.hurt > 0)) this.hurt(centerX(e));
      if (this.status !== 'playing') return;
    }
    if (!stomped) return;
    hero.vy = -(this.jumpHeld ? P.jump : P.bounce);
    hero.jumping = this.jumpHeld;
    hero.ground = false;
    hero.lift = null;
    this.coyote = 0;
  }

  // --- Geschosse ------------------------------------------------------------------------

  moveShots() {
    this.shots = this.shots.filter((shot) => {
      shot.life -= STEP;
      shot.x += shot.dir * POWERS.can.shotSpeed * STEP;
      if (shot.life <= 0 || !this.isFree(shot)) return false;
      const target = this.enemies.find((e) => e.state !== 'hidden' && overlap(shot, e));
      if (!target) return true;
      if (ENEMIES[target.type].splash) this.damage(target);
      else this.emit('soak', target);
      return false;
    });
  }

  moveClods() {
    this.clods = this.clods.filter((clod) => {
      clod.vy = Math.min(P.maxFall, clod.vy + CLOD.gravity * STEP);
      clod.x += clod.vx * STEP;
      clod.y += clod.vy * STEP;
      if (clod.y > this.height + 1 || !this.isFree(clod)) return false;
      if (this.status !== 'playing' || !overlap(clod, this.hero)) return true;
      this.hurt(centerX(clod));
      return false;
    });
  }
}
