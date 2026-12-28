// Super Dieter – Spielmechanik. Rein rechnend, kein DOM, kein Zufall: gleiche
// Eingaben ergeben denselben Lauf. Längen in Feldern, y wächst nach unten.
//
// Nutzung
//   const game = new Game(level, run)            level aus levels.js, run aus state.js
//   game.advance(dt, { left, right, down, jump, action })   je Frame, dt in Sekunden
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
//   hero.wall    Wand, an der er in der Luft hängt: -1 links, 1 rechts, 0 keine; rutscht bei vy > 0
//   hero.pound   Stampfer: null | 'hang' | 'fall' | 'rest'
//   hero.carry   der getragene Kürbis aus game.pumpkins oder null
//   hero.travel  Weg durch eine Luke: null | { from, to, time }, time = Rest von HATCH.time
//   pumpkins     state: 'rest' | 'held' | 'thrown' | 'gone' (nicht zeichnen)
//   rotten       Map Feldnummer -> { time, gone }: morsche Bretter, die gerade wackeln oder fehlen
//   valve        Wasserhahn; isSolid(x, y) sagt, ob ein Feld A oder B gerade fest ist
//   rush         Restzeit des Düngerrauschs, 0 = keiner
//   canAct       was die Aktionstaste jetzt täte: 'throw' | 'lift' | 'water' | null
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
// - Sprung vom Boden geht vor Wandsprung vor Luftsprung. Dieselbe Wandseite trägt erst wieder
//   nach Boden, Abprall, Trampolin oder einem Wandsprung gegenüber.
// - „Runter“ wirkt nur beim Drücken, nie beim Halten: Luke vor Durchfallen, in der Luft Stampfer.
// - Ein geworfener Kürbis zerplatzt an allem, was er berührt; ein abgestellter bleibt liegen.
//
// Ereignisse { type, x, y, … }: jump, land, spring, radish, gnome {index}, crate, power
//   {power}, powerLost, hurt, fall, respawn, shot, soak (Wasser prallt ab), hit {enemy},
//   defeat {enemy}, throw, gust, boss {enemy} (erwacht), locked (Tor zu), checkpoint, won, lost,
//   wallJump, airJump, pound, poundLand, slab, rotten (Brett fällt), valve {on}, hatch {from, to},
//   lift, toss, splat, rush, rushEnd, clank (Abprall an Panzer) {enemy}

import {
  PHYSICS as P, MOVES, TILES, OBJECTS, LIFT, ROTTEN, RUSH, HATCH, PUMPKIN,
  LEVEL_LIMITS, HERO, ENEMIES, POWERS, DIFFICULTIES,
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
const centerY = (b) => b.y + b.h / 2;
const isBoss = (e) => e.type === 'boss' || e.type === 'plough';
const FIRST_STATES = {
  mole: 'hidden', boss: 'asleep', plough: 'asleep', blower: 'calm', hopper: 'rest', drone: 'hover',
};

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
    this.hits = run?.hits ?? 0;    // Treffer und Stürze seit dem Levelanfang
    this.valve = false;
    this.rush = 0;
    this.gnomes = Array.from({ length: LEVEL_LIMITS.gnomes }, (_, i) => run?.gnomes?.[i] === true);
    this.taken = new Set();
    this.checkpoint = null;
    this.cells = [];
    this.items = [];
    this.enemies = [];
    this.lifts = [];
    this.shots = [];               // Wasser aus der Gießkanne
    this.clods = [];               // geworfene Erde und Schnee
    this.pumpkins = [];
    this.rotten = new Map();
    this.valves = new Set();       // Feldnummern der Wasserhähne
    this.phases = [];              // Feldnummern von A und B
    this.waiting = new Set();      // davon: würde fest, aber jemand steckt noch darin
    this.chests = new Map();       // Feldnummer -> Hilfsmittel
    this.readLevel(rows, new Set(run?.taken ?? []), run?.checkpoint ?? null);
    if (this.checkpoint !== null) this.valve = run.valve === true;
    this.spawnValve = this.valve;  // Stand am letzten Halt

    this.hero = {
      x: 0, y: 0, w: HERO.width, h: HERO.height, vx: 0, vy: 0, dir: 1,
      ground: false, lift: null, jumping: false, gliding: false, hurt: 0, stun: 0, cooldown: 0,
      wall: 0, pound: null, carry: null, travel: null,
      drop: 0,                     // so lange tragen ihn Bretter nicht
      floor: null,                 // Eintrag aus TILES unter den Füßen, null auf fahrenden Brettern
    };
    this.coyote = 0;
    this.buffer = 0;
    this.jumpHeld = false;
    this.downHeld = false;
    this.actionHeld = false;
    this.actionSpent = false;      // gehaltene Aktion hat schon aufgehoben oder geworfen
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
        if (tile?.phase !== undefined) this.phases.push(cell);
        if ((tile?.breakable || tile?.pound) && taken.has(cell)) {
          this.cells[cell] = '.';
          this.taken.add(cell);
        }
        if (!Object.hasOwn(OBJECTS, char)) continue;
        const { id, axis, pair } = OBJECTS[char];
        if (id === 'start') start ??= { x, y };
        else if (id === 'lift') this.lifts.push({ x, y, home: { x, y }, axis, w: LIFT.width, h: 0.3, dx: 0, dy: 0 });
        else if (id === 'pumpkin') this.pumpkins.push(this.createPumpkin(x, y));
        else if (Object.hasOwn(ENEMIES, id)) this.enemies.push(this.createEnemy(id, x, y));
        else {
          const item = { type: id, x, y, cell, active: false, time: 0 };
          if (id === 'gnome') item.index = gnome++;
          if (id === 'hatch') item.pair = pair;
          if (id === 'valve') this.valves.add(cell);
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

  isSolid(x, y) {
    const tile = TILES[this.tileAt(x, y)];
    if (tile.solid) return true;
    const cell = this.cellOf(x, Math.max(0, y));
    if (tile.phase !== undefined) return (tile.phase === 1) === this.valve && !this.waiting.has(cell);
    return y >= 0 && this.valves.has(cell);
  }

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
      const holds = (x) => this.isSolid(x, y) || (!(body.drop > 0) && this.isFloor(x, y) && before <= y + EPS);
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

  /** Eintrag aus TILES, auf dem der Körper vor allem steht; y und columns aus moveY(). */
  floorUnder(body, y, columns) {
    return TILES[this.tileAt(this.nearest(columns.filter((x) => this.isFloor(x, y)), body), y)];
  }

  /** Förderband unter den Füßen. */
  convey(body) {
    if (body.floor?.belt) this.moveX(body, body.floor.belt * MOVES.beltSpeed * STEP);
  }

  // --- Bretter und Hahn ---------------------------------------------------------

  /** Morsche Bretter fallen und kommen wieder; wartende Felder werden fest, sobald sie frei sind. */
  updateTiles() {
    for (const [cell, board] of this.rotten) {
      board.time -= STEP;
      if (board.time > 0) continue;
      const area = this.cellBox(cell);
      if (!board.gone) {
        this.cells[cell] = '.';
        Object.assign(board, { gone: true, time: ROTTEN.back });
        this.emit('rotten', area);
      } else if (!overlap(area, this.hero)) {
        this.cells[cell] = '-';
        this.rotten.delete(cell);
      }
    }
    for (const cell of this.waiting) if (!this.isOccupied(cell)) this.waiting.delete(cell);
  }

  /** Das Feld als Rechteck; die oberste Zeile reicht wie in tileAt() nach oben weiter. */
  cellBox(cell, open = false) {
    const x = cell % this.width;
    const y = Math.floor(cell / this.width);
    return open && y === 0 ? box(x, -1000, 1, 1001) : box(x, y, 1, 1);
  }

  isOccupied(cell) {
    const area = this.cellBox(cell, true);
    return overlap(area, this.hero)
      || this.enemies.some((e) => e.type !== 'wasp' && overlap(area, e))
      || this.pumpkins.some((p) => p.state === 'rest' && overlap(area, p));
  }

  /** Schaltet A und B um, ausgelöst am Wasserhahn (x, y). */
  turnValve(x, y) {
    this.setValve(!this.valve);
    const item = this.items.find((i) => i.type === 'valve' && i.x === x && i.y === y);
    if (item) item.time = 0.25;
    this.emit('valve', { x, y }, { on: this.valve });
  }

  setValve(on) {
    if (on === this.valve) return;
    this.valve = on;
    this.waiting.clear();
    for (const cell of this.phases) {
      if ((TILES[this.cells[cell]].phase === 1) === on && this.isOccupied(cell)) this.waiting.add(cell);
    }
  }

  isValve(x, y) { return x >= 0 && x < this.width && y >= 0 && this.valves.has(this.cellOf(x, y)); }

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
    if (this.rush > 0) this.endRush(this.rush - STEP);
    this.moveLifts();
    this.updateTiles();
    this.moveHero(input);
    if (this.touchTiles()) return;
    if (this.touchItems()) return;
    this.useAction(input);
    this.moveEnemies();
    this.moveShots();
    this.moveClods();
    this.movePumpkins();
    this.touchEnemies();
  }

  /** Setzt die Restzeit des Düngerrauschs und meldet sein Ende. */
  endRush(left = 0) {
    if (this.rush === 0) return;
    this.rush = Math.max(0, left);
    if (this.rush === 0) this.emit('rushEnd');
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
      hits: this.hits, valve: this.valve,
    };
  }

  /** Ergebnis für finishRun(). */
  result() {
    return { time: this.time, radishes: this.radishes, gnomes: [...this.gnomes], hits: this.hits };
  }

  // --- Dieter ---------------------------------------------------------------------

  placeHero() {
    Object.assign(this.hero, {
      x: this.spawn.x + (1 - HERO.width) / 2, y: this.spawn.y + 1 - HERO.height,
      vx: 0, vy: 0, ground: false, lift: null, jumping: false, gliding: false, stun: 0,
      wall: 0, pound: null, travel: null, drop: 0, floor: null,
    });
    this.coyote = 0;
    this.buffer = 0;
    this.poundTime = 0;
    this.lock = 0;                 // Wandsprung lenkt noch selbst
    this.wallSide = 0;             // zuletzt berührte Wand, zählt noch wallGrace Sekunden
    this.wallGrace = 0;
    this.refresh();
  }

  /** Nach Boden, Abprall oder Trampolin sind Wand- und Luftsprung wieder frei. */
  refresh() {
    this.lastWall = 0;             // Seite des letzten Wandsprungs
    this.airJumped = false;
  }

  moveHero(input) {
    const { hero } = this;
    const jump = input.jump === true;
    const down = input.down === true && !this.downHeld;
    this.downHeld = input.down === true;
    hero.hurt = Math.max(0, hero.hurt - STEP);
    hero.stun = Math.max(0, hero.stun - STEP);
    hero.drop = Math.max(0, hero.drop - STEP);
    this.lock = Math.max(0, this.lock - STEP);
    if (hero.travel) {
      this.jumpHeld = jump;
      this.travel();
      return;
    }
    this.ride();
    this.convey(hero);
    if (down && hero.stun === 0 && hero.pound === null) this.goDown();
    if (hero.travel) return;
    this.updatePound();

    // Laufen; nach einem Wandsprung lenkt er kurz selbst
    const push = hero.stun > 0 || hero.pound ? 0 : Number(input.right === true) - Number(input.left === true);
    const wish = this.lock > 0 ? 0 : push;
    const top = this.lock > 0 ? MOVES.wallJump.x : P.runSpeed
      * (this.power === 'coffee' ? POWERS.coffee.runFactor : 1) * (hero.carry ? MOVES.carrySpeed : 1);
    const grip = (hero.ground ? 1 : P.airControl) * (hero.ground && hero.floor?.slippery ? MOVES.iceGrip : 1) * STEP;
    if (wish !== 0) {
      hero.dir = wish;
      const turning = Math.sign(hero.vx) === -wish;
      hero.vx += wish * (turning ? P.friction : P.acceleration) * grip;
    }
    if (wish === 0 && this.lock === 0) hero.vx = Math.sign(hero.vx) * Math.max(0, Math.abs(hero.vx) - P.friction * grip);
    hero.vx = clamp(hero.vx, -top, top);

    // Springen: früh Tippen und kurz nach der Kante zählt beides
    if (jump && !this.jumpHeld) this.buffer = P.jumpBuffer;
    else if (hero.pound !== 'rest') this.buffer = Math.max(0, this.buffer - STEP);
    this.coyote = hero.ground ? P.coyote : Math.max(0, this.coyote - STEP);
    this.jumpHeld = jump;
    if (this.buffer > 0 && hero.stun === 0) this.tryJump();
    if (hero.jumping && !jump && hero.vy < 0) hero.vy *= P.jumpCut;
    if (!jump || hero.vy >= 0) hero.jumping = false;

    // Fallen, mit Schirm langsam
    const pounding = hero.pound === 'hang' || hero.pound === 'fall';
    if (!pounding) hero.vy = Math.min(P.maxFall, hero.vy + P.gravity * STEP);
    hero.gliding = !pounding && this.power === 'umbrella' && jump && hero.vy > POWERS.umbrella.glideFall;
    if (hero.gliding) hero.vy = POWERS.umbrella.glideFall;
    if (hero.wall !== 0 && !pounding) hero.vy = Math.min(hero.vy, MOVES.wallSlide);

    const heading = Math.sign(hero.vx);
    const blocked = this.moveX(hero, hero.vx * STEP);
    if (blocked) hero.vx = 0;
    const wind = pounding ? 0 : this.windAt(hero);
    if (wind !== 0) this.moveX(hero, wind * STEP);
    this.feelWall(Number(input.right === true) - Number(input.left === true), blocked && this.lock > 0 ? heading : 0);
    this.fallSpeed = hero.vy;              // Tempo vor der Landung, für Trampolin und Gegner
    this.bottomBefore = hero.y + hero.h;
    this.fly();
  }

  tryJump() {
    const { hero } = this;
    if (hero.pound === null && this.coyote > 0) this.leap(P.jump, 'jump');
    else if (this.buffer > STEP && this.isLanding()) return;
    else if (hero.pound !== 'fall' && hero.pound !== 'rest' && !hero.ground
      && this.wallGrace > 0 && this.wallSide !== this.lastWall) {
      const { x, y, lock } = MOVES.wallJump;
      this.lastWall = this.wallSide;
      this.wallGrace = 0;
      this.lock = lock;
      hero.pound = null;
      hero.wall = 0;
      hero.dir = -this.wallSide;
      hero.vx = hero.dir * x;
      this.leap(y, 'wallJump');
    } else if (hero.pound === null && !hero.ground && this.power === 'boots' && !this.airJumped) {
      this.airJumped = true;
      this.leap(POWERS.boots.airJump, 'airJump');
    }
  }

  /** Berührt er gleich den Boden? Dann wartet der Sprung kurz und wird ein voller vom Boden. */
  isLanding() {
    const { hero } = this;
    if (hero.vy < 0) return false;
    const feet = hero.y + hero.h;
    return span(feet, hero.vy * P.jumpBuffer + 0.05).some((y) => span(hero.x, hero.w).some((x) => this.isFloor(x, y)));
  }

  leap(speed, event) {
    const { hero } = this;
    hero.vy = -speed;
    hero.jumping = true;
    hero.lift = null;
    this.buffer = 0;
    this.coyote = 0;
    this.emit(event);
  }

  /** Merkt sich die Wand, gegen die er in der Luft drückt (push) oder prallt (bump). */
  feelWall(push, bump) {
    const { hero } = this;
    const canCling = !hero.ground && !hero.carry && hero.stun === 0 && hero.pound !== 'fall';
    const side = push !== 0 && this.isWall(push) ? push : bump;
    hero.wall = canCling && side !== 0 && this.isWall(side) ? side : 0;
    if (hero.wall !== 0) {
      this.wallSide = hero.wall;
      this.wallGrace = P.coyote;
    } else this.wallGrace = canCling ? Math.max(0, this.wallGrace - STEP) : 0;
  }

  /** Feste Wand direkt neben der Körpermitte; Kartenrand und alles über der Karte zählen nicht. */
  isWall(side) {
    const { hero } = this;
    const x = Math.floor(side > 0 ? hero.x + hero.w + 0.02 : hero.x - 0.02);
    const y = Math.floor(centerY(hero));
    return x >= 0 && x < this.width && y >= 0 && this.isSolid(x, y);
  }

  /** „Runter“ gedrückt: Luke, Durchfallen oder Stampfer. */
  goDown() {
    const { hero } = this;
    if (!hero.ground) {
      Object.assign(hero, { pound: 'hang', vx: 0, vy: 0, jumping: false, gliding: false });
      this.poundTime = MOVES.poundHang;
      this.lock = 0;
      this.emit('pound');
      return;
    }
    const middle = box(centerX(hero) - 0.05, centerY(hero), 0.1, 0.1);
    const from = this.items.find((i) => i.type === 'hatch' && overlap(middle, box(i.x, i.y, 1, 1)));
    const to = from && this.items.find((i) => i.type === 'hatch' && i.pair === from.pair && i !== from);
    if (to) {
      const place = ({ x, y }) => ({ x, y });
      hero.travel = { from: place(from), to: place(to), time: HATCH.time };
      Object.assign(hero, { vx: 0, vy: 0, wall: 0, gliding: false });
      this.fallSpeed = 0;
      this.emit('hatch', from, { from: place(from), to: place(to) });
      return;
    }
    const y = Math.floor(hero.y + hero.h + 0.1);
    if (!hero.lift && span(hero.x, hero.w).some((x) => this.isSolid(x, y))) return;
    hero.drop = MOVES.dropThrough;
    hero.ground = false;
    hero.lift = null;
    hero.floor = null;
    this.coyote = 0;
  }

  /** Auf dem Weg durch die Luke steht er still und ist unverwundbar. */
  travel() {
    const { hero } = this;
    const { to, time } = hero.travel;
    hero.travel.time = time - STEP;
    const half = HATCH.time / 2;
    if (time > half && hero.travel.time <= half) {
      hero.x = to.x + (1 - hero.w) / 2;
      hero.y = to.y + 1 - hero.h;
      hero.lift = null;
      hero.floor = null;
    }
    if (hero.travel.time > 0) return;
    hero.travel = null;
    hero.hurt = Math.max(hero.hurt, HATCH.time);   // niemand lauert am Ausgang
  }

  updatePound() {
    const { hero } = this;
    if (hero.pound === null) return;
    hero.vx = 0;
    this.poundTime -= STEP;
    if (hero.pound === 'hang' && this.poundTime <= 0) hero.pound = 'fall';
    if (hero.pound === 'fall') hero.vy = MOVES.poundSpeed;
    if (hero.pound === 'rest' && this.poundTime <= 0) hero.pound = null;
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

    if (!rising && hero.drop === 0) {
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
      const x = this.nearest(columns);
      if (this.isValve(x, y)) this.turnValve(x, y);
      else this.breakTile(x, y);
    }
    if (hero.ground && hero.pound === 'fall' && !hero.lift && this.smash(y, columns)) hero.ground = false;
    hero.floor = hero.ground && !hero.lift ? this.floorUnder(hero, y, columns) : null;
    if (hero.ground) {
      this.refresh();
      hero.wall = 0;
      if (hero.pound === 'fall') {
        hero.pound = 'rest';
        this.poundTime = MOVES.poundRest;
        this.emit('poundLand');
      } else if (!wasGround && this.fallSpeed > 3) this.emit('land');
      if (hero.floor?.crumbles) this.crumble(y, columns);
      const crate = hero.lift ? undefined : this.crateBelow(y, columns);
      hero.vy = 0;
      if (crate !== undefined && this.fallSpeed >= P.crateStomp && this.breakTile(crate, y)) {
        hero.vy = -P.bounce / 2;
        hero.ground = false;
      }
    }
  }

  /** Alle morschen Bretter unter den Füßen beginnen zu wackeln. */
  crumble(y, columns) {
    for (const x of columns) {
      const cell = this.cellOf(x, y);
      if (TILES[this.tileAt(x, y)].crumbles && !this.rotten.has(cell)) {
        this.rotten.set(cell, { time: ROTTEN.hold, gone: false });
      }
    }
  }

  /**
   * Stampfer trifft auf Zeile y: zerbricht alles Zerbrechliche darunter und dreht einen Hahn.
   * Steht er nur knapp daneben, rutscht er über das nächste zerbrechliche Feld.
   * true = nichts trägt mehr, es geht weiter abwärts.
   */
  smash(y, columns) {
    const { hero } = this;
    let floor = columns.filter((x) => this.isFloor(x, y));
    const soft = floor.filter((x) => TILES[this.tileAt(x, y)].breakable || TILES[this.tileAt(x, y)].pound);
    if (soft.length > 0 && floor.length > 1) {
      const column = this.nearest(soft);
      const x = clamp(hero.x, column, column + 1 - hero.w);
      if (Math.abs(x - hero.x) <= P.edgeNudge && this.isFree(box(x, hero.y, hero.w, hero.h))) {
        hero.x = x;
        floor = [column];
      }
    }
    for (const x of floor) this.breakTile(x, y, true);
    const valves = floor.filter((x) => this.isValve(x, y));
    if (valves.length > 0) this.turnValve(this.nearest(valves), y);
    return floor.every((x) => !this.isFloor(x, y));
  }

  nearest(columns, body = this.hero) {
    const middle = centerX(body) - 0.5;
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

  /** Zerbricht Kiste oder Truhe, mit heavy (Stampfer, Kürbis) auch Platten. */
  breakTile(x, y, heavy = false) {
    const tile = TILES[this.tileAt(x, y)];
    if (!(tile.breakable || (heavy && tile.pound)) || y < 0 || x < 0 || x >= this.width) return false;
    const cell = this.cellOf(x, y);
    this.cells[cell] = '.';
    this.taken.add(cell);
    this.emit(tile.pound ? 'slab' : 'crate', { x, y });
    const power = this.chests.get(cell);
    if (tile.holds === 'power' && Object.hasOwn(POWERS, power ?? '')) {
      this.power = power;
      this.emit('power', { x, y }, { power });
    } else if (tile.breakable) {
      this.radishes += 1;
      this.emit('radish', { x, y });
    }
    const above = box(x, y - 0.5, 1, 0.55);
    for (const e of [...this.enemies]) {
      if (!isBoss(e) && e.type !== 'wasp' && e.type !== 'drone' && e.state !== 'hidden' && overlap(above, e)) this.defeat(e);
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
      if (item.type === 'valve') continue;
      if (item.type === 'radish') this.attract(item);
      const area = item.type === 'goal' ? box(item.x + 0.1, item.y - 1, 1.8, 2)
        : item.type === 'spring' ? box(item.x + 0.05, item.y + 0.5, 0.9, 0.5)
          : box(item.x + 0.1, item.y + 0.1, 0.8, 0.9);
      const touching = overlap(hero, area);
      if (item.type === 'spring') {
        if (touching && this.fallSpeed > 1) {
          hero.vy = -P.spring;
          hero.pound = null;
          this.refresh();
          hero.ground = false;
          hero.jumping = false;
          this.coyote = 0;
          item.time = 0.25;
          this.emit('spring', item);
        }
      } else if (item.type === 'goal') {
        const locked = this.enemies.some(isBoss);
        if (touching && !locked) {
          this.status = 'won';
          this.emit('won', item, { result: this.result() });
          return true;
        }
        if (touching && !item.active) this.emit('locked', item);
        item.active = touching;
      } else if (item.type === 'hatch') {
        item.active = touching && hero.ground;
      } else if (item.type === 'rush') {
        if (!touching || item.active) continue;
        item.active = true;                    // verbraucht, bis es am letzten Halt weitergeht
        this.rush = RUSH.time;
        this.emit('rush', item);
      } else if (touching && item.type === 'checkpoint') {
        if (item.active) continue;
        item.active = true;
        this.checkpoint = item.cell;
        this.spawn = { x: item.x, y: item.y };
        this.spawnValve = this.valve;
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

  /** Magnet: Was einmal angezogen ist, kommt an, auch durch Wände. */
  attract(item) {
    const { hero } = this;
    const dx = centerX(hero) - (item.x + 0.5);
    const dy = centerY(hero) - (item.y + 0.5);
    const distance = Math.hypot(dx, dy);
    if (this.power === 'magnet' && distance <= POWERS.magnet.range) item.pulled = true;
    if (!item.pulled || distance < EPS) return;
    const way = Math.min(1, (POWERS.magnet.pull * STEP) / distance);
    item.x += dx * way;
    item.y += dy * way;
  }

  /** Was die Aktionstaste jetzt täte. */
  get canAct() {
    const { hero } = this;
    if (hero.carry) return 'throw';
    if (this.pumpkinInReach()) return 'lift';
    return this.power === 'can' ? 'water' : null;
  }

  useAction(input) {
    const { hero } = this;
    hero.cooldown = Math.max(0, hero.cooldown - STEP);
    const pressed = input.action === true && !this.actionHeld;
    this.actionHeld = input.action === true;
    if (!this.actionHeld) this.actionSpent = false;
    if (hero.travel || hero.stun > 0) return;
    if (pressed && (hero.carry || this.pumpkinInReach())) {
      this.actionSpent = true;
      if (hero.carry) this.releasePumpkin(input.down !== true);
      else this.liftPumpkin(this.pumpkinInReach());
      return;
    }
    if (!this.actionHeld || this.actionSpent || hero.carry || this.power !== 'can' || hero.cooldown > 0) return;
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
    if (hero.hurt > 0 || this.rush > 0 || hero.travel) return;
    hero.hurt = P.hurtTime;
    this.hits += 1;
    if (hero.carry) this.releasePumpkin(false);
    if (this.power) {
      this.power = null;
      this.emit('powerLost');
    } else if (this.loseHeart()) return;
    else this.emit('hurt');
    hero.vx = (centerX(hero) < from ? -1 : 1) * KNOCK.x;
    hero.vy = -KNOCK.y;
    hero.stun = KNOCK.time;
    hero.pound = null;
    hero.wall = 0;
    this.lock = 0;
    hero.ground = false;
    hero.lift = null;
    hero.jumping = false;
    this.coyote = 0;
  }

  /** Sturz oder Teich: kostet immer ein Herz, das Hilfsmittel bleibt. */
  fall() {
    this.emit('fall');
    this.hits += 1;
    this.endRush();
    if (this.loseHeart()) return true;
    this.placeHero();
    this.setValve(this.spawnValve);
    this.hero.hurt = P.hurtTime;
    if (this.hero.carry) this.burst(this.hero.carry);
    for (const item of this.items) if (item.type === 'rush') item.active = false;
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

  // --- Kürbisse ------------------------------------------------------------------------

  createPumpkin(x, y) {
    const { size } = PUMPKIN;
    return {
      x: x + (1 - size) / 2, y: y + 1 - size, w: size, h: size, home: { x, y },
      vx: 0, vy: 0, state: 'rest', time: 0, floor: null,
      moved: false,                // lag schon in Dieters Händen
    };
  }

  pumpkinInReach() {
    const { hero } = this;
    if (!hero.ground || hero.stun > 0 || hero.travel) return null;
    const { reach } = PUMPKIN;
    const area = box(hero.dir < 0 ? hero.x - reach : hero.x, hero.y, hero.w + reach, hero.h);
    return this.pumpkins.find((p) => p.state === 'rest' && overlap(area, p)) ?? null;
  }

  liftPumpkin(pumpkin) {
    Object.assign(pumpkin, { state: 'held', moved: true, time: 0, floor: null });
    this.hero.carry = pumpkin;
    this.emit('lift', pumpkin);
  }

  /** Werfen, sonst abstellen. Er startet innerhalb von Dieter, also nie in einer Wand. */
  releasePumpkin(isThrow) {
    const { hero } = this;
    const pumpkin = hero.carry;
    hero.carry = null;
    Object.assign(pumpkin, {
      x: hero.x, y: isThrow ? hero.y + 0.1 : hero.y + hero.h - pumpkin.h, time: 0,
      vx: isThrow ? hero.dir * MOVES.throwSpeed.x : hero.vx, vy: isThrow ? -MOVES.throwSpeed.y : 0,
      state: isThrow ? 'thrown' : 'rest',
    });
    if (isThrow) this.emit('toss', pumpkin);
  }

  /** Zerplatzt und wächst später am alten Platz nach. */
  burst(pumpkin) {
    if (this.hero.carry === pumpkin) this.hero.carry = null;
    Object.assign(pumpkin, { state: 'gone', time: 0 });
    this.emit('splat', pumpkin);
  }

  movePumpkins() {
    const { hero } = this;
    for (const p of this.pumpkins) {
      p.time += STEP;
      if (p.state === 'held') {
        p.x = centerX(hero) - p.w / 2;
        p.y = hero.y - p.h;
      } else if (p.state === 'thrown') this.flyPumpkin(p);
      else if (p.state === 'rest') this.restPumpkin(p);
      else if (p.time >= PUMPKIN.back) Object.assign(p, this.createPumpkin(p.home.x, p.home.y));
      if (p.state !== 'gone' && p.y > this.height + 1) this.burst(p);
    }
  }

  restPumpkin(p) {
    this.convey(p);
    const brake = P.friction * (p.floor?.slippery ? MOVES.iceGrip : 1) * STEP;
    if (p.floor) p.vx = Math.sign(p.vx) * Math.max(0, Math.abs(p.vx) - brake);
    if (this.moveX(p, p.vx * STEP)) p.vx = 0;
    this.drop(p);
    if (p.moved && p.time >= PUMPKIN.idle) this.burst(p);
  }

  flyPumpkin(p) {
    const target = this.enemies.find((e) => e.state !== 'hidden' && overlap(p, e));
    if (target) {
      this.damage(target, true);
      this.burst(p);
      return;
    }
    const { vx } = p;
    if (this.moveX(p, vx * STEP)) {
      const x = Math.floor(vx > 0 ? p.x + p.w + 0.5 : p.x - 0.5);
      this.strike(p, span(p.y, p.h).map((y) => ({ x, y })));
      return;
    }
    p.vy = Math.min(P.maxFall, p.vy + P.gravity * STEP);
    const { hit, y, columns } = this.moveY(p, p.vy * STEP);
    if (hit) this.strike(p, columns.map((x) => ({ x, y })));
  }

  /** Der geworfene Kürbis trifft das nächste Feld, an dem er etwas bewirkt, und zerplatzt. */
  strike(p, cells) {
    const far = ({ x, y }) => Math.abs(x + 0.5 - centerX(p)) + Math.abs(y + 0.5 - centerY(p));
    for (const { x, y } of cells.sort((a, b) => far(a) - far(b))) {
      if (this.isValve(x, y)) this.turnValve(x, y);
      else if (!this.breakTile(x, y, true)) continue;
      break;
    }
    this.burst(p);
  }

  // --- Gegner --------------------------------------------------------------------------

  createEnemy(type, x, y) {
    const { width, height, health } = ENEMIES[type];
    return {
      type, x: x + (1 - width) / 2, y: type === 'drone' ? y : y + 1 - height, w: width, h: height, home: { x, y },
      vx: 0, vy: 0, dir: -1, health, hurt: 0, time: 0, state: FIRST_STATES[type] ?? 'walk',
      rolls: 0, floor: null,
      clank: 0,                    // Dieter ist gerade am Panzer abgeprallt und noch nicht weg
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
      e.clank = Math.max(0, e.clank - STEP);
      if (e.type === 'wasp') this.moveWasp(e);
      else if (e.type === 'mole') this.moveMole(e);
      else if (e.type === 'drone') this.moveDrone(e);
      else if (isBoss(e)) this.moveBoss(e);
      else if (e.type === 'hopper') this.moveHopper(e);
      else {
        this.convey(e);
        if (e.type === 'blower') this.updateBlower(e);
        if (e.state !== 'gust') this.patrol(e, this.speedOf(e));
        this.drop(e);
      }
      if (e.y <= this.height + 1) continue;
      if (isBoss(e)) Object.assign(e, this.createEnemy(e.type, e.home.x, e.home.y), { health: e.health });
      else this.enemies.splice(this.enemies.indexOf(e), 1);
    }
  }

  speedOf(e) { return ENEMIES[e.type].speed * this.difficulty.enemySpeed; }

  /** Schwerkraft. true = steht. */
  drop(e) {
    e.vy = Math.min(P.maxFall, e.vy + P.gravity * STEP);
    const { hit, y, columns } = this.moveY(e, e.vy * STEP);
    if (hit) e.vy = 0;
    e.floor = hit === 'floor' ? this.floorUnder(e, y, columns) : null;
    return hit === 'floor';
  }

  /** Läuft geradeaus. An Wand oder Kante dreht er um und liefert true; auf Eis rutscht er dabei nach. */
  patrol(e, speed) {
    const ahead = Math.floor(e.dir > 0 ? e.x + e.w + EPS : e.x - EPS);
    const below = Math.floor(e.y + e.h + 0.1);
    const standing = e.vy === 0 && span(e.x, e.w).some((x) => this.isFloor(x, below));
    const wish = e.dir * speed;
    const change = P.acceleration * MOVES.iceGrip * STEP;
    e.vx = e.floor?.slippery ? e.vx + clamp(wish - e.vx, -change, change) : wish;
    const blocked = this.moveX(e, e.vx * STEP);
    const facing = Math.sign(e.vx) === e.dir;
    if (blocked) e.vx = 0;
    if ((blocked && facing) || (standing && !this.isFloor(ahead, below))) {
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

  /** Springt nach jeder Pause auf Dieter zu, vor Abgrund und Teich nur auf der Stelle. */
  moveHopper(e) {
    const { rest, hop, range } = ENEMIES.hopper;
    this.convey(e);
    if (e.state === 'rest') {
      const distance = centerX(this.hero) - centerX(e);
      if (e.floor && Math.abs(distance) <= range) e.dir = distance < 0 ? -1 : 1;
      if (e.floor && e.time >= rest && Math.abs(distance) <= range) {
        const speed = this.speedOf(e);
        const landing = centerX(e) + e.dir * speed * (2 * hop / P.gravity);
        e.vx = this.isSafeBelow(landing, e.y + e.h) ? e.dir * speed : 0;
        e.vy = -hop;
        this.setState(e, 'hop');
      }
    } else if (this.moveX(e, e.vx * STEP)) e.vx = 0;
    if (this.drop(e) && e.state === 'hop') this.setState(e, 'rest');
  }

  /** Trägt in dieser Spalte etwas, bevor Teich oder Abgrund kommt? */
  isSafeBelow(x, from) {
    const column = Math.floor(x);
    for (let y = Math.max(0, Math.floor(from - 0.5)); y < this.height; y++) {
      if (TILES[this.tileAt(column, y)].deadly) return false;
      if (this.isFloor(column, y)) return true;
    }
    return false;
  }

  /** Hängt am Platz, stürzt auf Dieter herab, ruht kurz am Boden und steigt wieder auf. */
  moveDrone(e) {
    const { range, depth, dive, stay, rise } = ENEMIES.drone;
    const { hero } = this;
    e.dir = centerX(hero) < centerX(e) ? -1 : 1;
    if (e.state === 'hover') {
      const below = hero.y - e.y;
      if (e.time >= stay / 2 && below > 0 && below <= depth && Math.abs(centerX(hero) - centerX(e)) <= range) {
        this.setState(e, 'dive');
      }
    } else if (e.state === 'dive') {
      const { hit } = this.moveY(e, dive * this.difficulty.enemySpeed * STEP);
      if (hit || e.y + e.h > this.height) this.setState(e, 'stay');
    } else if (e.state === 'stay') {
      if (e.time >= stay) this.setState(e, 'rise');
    } else {
      this.moveY(e, -Math.min(rise * STEP, e.y - e.home.y));
      if (e.y <= e.home.y + EPS) this.setState(e, 'hover');
    }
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
  throwAt(e, spread, kind = 'earth') {
    const x = centerX(e) - CLOD.width / 2;
    const y = e.y - 0.1;
    const t = CLOD.flight;
    const dx = centerX(this.hero) + spread - centerX(e);
    const dy = this.hero.y + this.hero.h / 2 - y;
    const clod = {
      kind, x, y, w: CLOD.width, h: CLOD.height,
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

  /**
   * Beide Endgegner rollen auf Dieter zu und sind danach benommen; jeder dritte Angriff ist ein Sprung
   * mit Wurf. Die Frostfräse wirft bei jedem zweiten von dreien stattdessen im Stehen Schnee ('spray').
   */
  moveBoss(e) {
    const def = ENEMIES[e.type];
    const kind = e.type === 'plough' ? 'snow' : 'earth';
    this.convey(e);
    const angry = e.health <= def.health / 2 ? 1.25 : 1;
    const speed = this.speedOf(e) * angry;
    const toHero = centerX(this.hero) < centerX(e) ? -1 : 1;
    if (e.state === 'asleep') {
      if (Math.abs(centerX(this.hero) - centerX(e)) <= def.range) {
        this.setState(e, 'dizzy');
        this.emit('boss', e, { enemy: e.type });
      }
    } else if (e.state === 'dizzy') {
      if (e.time >= def.dizzy / angry) {
        e.dir = toHero;
        e.rolls += 1;
        if (e.rolls % 3 === 0) {
          e.vy = -def.hop;
          this.setState(e, 'hop');
        } else this.setState(e, def.spray && e.rolls % 3 === 2 ? 'spray' : 'roll');
      }
    } else if (e.state === 'roll') {
      if (this.patrol(e, speed) || e.time >= def.roll) this.setState(e, 'dizzy');
    } else if (e.state === 'spray') {
      // Drei Würfe, gleichmäßig verteilt: kurz, genau, weit
      const wave = def.spray / 4;
      for (const i of [1, 2, 3]) {
        if (e.time - STEP < wave * i && e.time >= wave * i) this.throwAt(e, (i - 2) * 2 * e.dir, kind);
      }
      if (e.time >= def.spray) this.setState(e, 'dizzy');
    } else if (e.state === 'hop') this.moveX(e, e.dir * speed * 0.8 * STEP);

    const landed = this.drop(e);
    if (e.state === 'hop' && landed) {
      for (const spread of [-2, 2]) this.throwAt(e, spread, kind);
      this.setState(e, 'dizzy');
    }
  }

  /** heavy (Stampfer, Kürbis) besiegt alle außer Endgegnern sofort. */
  damage(e, heavy = false) {
    if (e.hurt > 0 && !(heavy && !isBoss(e))) return;
    e.health -= heavy && !isBoss(e) ? e.health : 1;
    if (e.health <= 0) {
      this.defeat(e);
      return;
    }
    e.hurt = isBoss(e) ? BOSS_HURT : 0.3;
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
    if (hero.travel) return;
    const pounding = hero.pound === 'fall';
    let stomped = false;
    for (const e of [...this.enemies]) {
      if (e.state === 'hidden' || !overlap(hero, e)) continue;
      // Von oben: im Fallen, und die Füße waren vorher über der Mitte des Gegners.
      const above = this.fallSpeed > 0 && this.bottomBefore <= e.y + e.h / 2;
      const { stomp, pound, bounceTop } = ENEMIES[e.type];
      if (above && (stomp || (pounding && pound && (!isBoss(e) || e.state === 'dizzy')))) {
        stomped = true;
        this.damage(e, pounding);
      } else if (this.rush > 0 && !isBoss(e)) this.defeat(e);
      else if (above && bounceTop) {
        stomped = true;
        e.clank = 0.15;
        this.emit('clank', e, { enemy: e.type });
      } else if (!stomped && e.clank === 0 && !(isBoss(e) && e.hurt > 0)) this.hurt(centerX(e));
      if (this.status !== 'playing') return;
    }
    if (!stomped) return;
    this.refresh();
    hero.pound = null;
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
      if (shot.life <= 0) return false;
      if (!this.isFree(shot)) {
        const x = Math.floor(shot.dir > 0 ? shot.x + shot.w - EPS : shot.x + EPS);
        const y = span(shot.y, shot.h).find((row) => this.isValve(x, row));
        if (y !== undefined) this.turnValve(x, y);
        return false;
      }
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
