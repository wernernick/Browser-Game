// Colonia Aurelia – Weg des Rundgangs. Rein rechnend, kein DOM; liest die Stadt nur.
//
//   planTour(city)    { cells: [[x, y]], stops: [{ at, building }] } oder null
//                     ohne Straße. at: Stelle in cells, an der das Gebäude gut zu
//                     sehen ist. Jedes Feld ist Straße und grenzt an das vorige.
//   createWalk(tour)  { x, y, yaw, pitch, stop, done, step(dt) }: die Kamerafahrt.
//                     yaw 0 = Richtung +x, π/2 = Richtung +y. stop: Halt oder null.
//   createRoam(city, { x, y, yaw })  { x, y, yaw, pitch, way, step(dt, input) }: frei gehen,
//                     nur auf Straßen. input = { ahead, turn, guide }: ahead und turn von
//                     −1 bis 1, guide = der Straße folgen, solange niemand lenkt.
//                     way: null | 'choice' (links oder rechts) | 'end' (Sackgasse).
//                     facingBuilding(): Gebäude in Blickrichtung oder null.

import { BUILDINGS } from './config.js';
import { createIndex } from './engine.js';
import { isRoad } from './state.js';

const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** Sehenswertes, das Wichtigste zuerst; je Art einmal. */
const SIGHTS = ['monument', 'senate', 'forum', 'temple', 'theatre', 'library', 'baths', 'harbour', 'barracks', 'hospital', 'house', 'market',
  'fountain', 'reservoir', 'school', 'firehouse', 'prefecture', 'garden', 'vineyard', 'olivegrove', 'winery', 'oilpress', 'doctor', 'engineer',
  'granary', 'pottery', 'farm', 'well', 'claypit'];
const MAX_CELLS = 170;           // etwa drei Minuten
const LOW = new Set(['road', 'garden', 'farm', 'claypit', 'ruin', 'rubble', 'vineyard', 'aqueduct', 'crossing']);
const HEIGHT = { firehouse: 1.1, ruin: 0.3, forum: 0.7, temple: 1.2, theatre: 0.8, baths: 1, harbour: 0.7, granary: 1, market: 0.4, garden: 0.2, farm: 0.3,
  monument: 2.6, senate: 2, library: 1.4, hospital: 1.1, barracks: 0.8, reservoir: 0.9, fountain: 1, prefecture: 1.1, vineyard: 0.4,
  olivegrove: 0.5, rubble: 0.3, wall: 0.5, aqueduct: 0.7 };

const SPEED = 1.15;              // Felder je Sekunde
const PAUSE = 3.4;               // Sekunden je Halt
const TURN = 1.9;                // höchste Drehung in rad/s
const STROLL = 1.7;              // Felder je Sekunde beim freien Gehen
const ELBOW = 0.2;               // Abstand zum Straßenrand
const SIGHT = 3.2;               // so weit weg wird ein Gebäude noch benannt

/** Alle Felder einer Straße mit ihrem Vorgänger, von from aus gesucht. */
function search(road, size, from) {
  const prev = new Map([[from, -1]]);
  for (const cell of prev.keys()) {          // wächst während der Schleife
    const x = cell % size;
    const y = Math.floor(cell / size);
    for (const [dx, dy] of SIDES) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) continue;
      const next = (y + dy) * size + x + dx;
      if (road(next) && !prev.has(next)) prev.set(next, cell);
    }
  }
  return prev;
}

function trace(prev, to) {
  const path = [];
  for (let at = to; at !== -1; at = prev.get(at)) path.unshift(at);
  return path;
}

/** Die Schauseite eines Gebäudes: die Seite, an der die meisten Felder `wanted(x, y)` erfüllen. */
export function facing(b, wanted) {
  const span = BUILDINGS[b.type].size;
  const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([dx, dy]) => {
    let hits = 0;
    for (let i = 0; i < span; i++) {
      const x = dx ? b.x + (dx > 0 ? span : -1) : b.x + i;
      const y = dy ? b.y + (dy > 0 ? span : -1) : b.y + i;
      if (wanted(x, y)) hits += 1;
    }
    return { dir: [dx, dy], hits };
  });
  return sides.reduce((a, c) => (c.hits > a.hits ? c : a));
}

export function planTour(city) {
  const { size, terrain } = city.map;
  const index = createIndex(city);
  const road = (cell) => isRoad(index[cell]?.type);

  /** Straßenfelder an der Kante eines Gebäudes. */
  const doors = (b) => {
    const span = BUILDINGS[b.type].size;
    const found = [];
    for (let i = 0; i < span; i++) {
      for (const [x, y] of [[b.x + i, b.y + span], [b.x + span, b.y + i], [b.x + i, b.y - 1], [b.x - 1, b.y + i]]) {
        if (x >= 0 && y >= 0 && x < size && y < size && road(y * size + x)) found.push(y * size + x);
      }
    }
    return found;
  };

  /** Liegt das Feld vor der Schauseite? Von hinten sind viele Gebäude nur eine Wand. */
  const roadAt = (x, y) => x >= 0 && y >= 0 && x < size && y < size && road(y * size + x);
  const inFront = (cell, b) => {
    if (b.type === 'harbour') return true;       // zeigt zum Wasser
    const half = BUILDINGS[b.type].size / 2;
    const [dx, dy] = facing(b, roadAt).dir;
    return (cell % size + 0.5 - b.x - half) * dx + (Math.floor(cell / size) + 0.5 - b.y - half) * dy > half;
  };

  // Das Straßennetz, an dem am meisten steht.
  const netOf = new Map();
  const nets = [];
  index.forEach((b, cell) => {
    if (!isRoad(b?.type) || netOf.has(cell)) return;
    const net = { cells: [...search(road, size, cell).keys()], buildings: [] };
    for (const c of net.cells) netOf.set(c, net);
    nets.push(net);
  });
  if (nets.length === 0) return null;
  for (const b of city.buildings) {
    if (isRoad(b.type) || !BUILDINGS[b.type]) continue;
    for (const net of new Set(doors(b).map((cell) => netOf.get(cell)))) net.buildings.push(b);
  }
  const net = nets.reduce((a, b) => (b.buildings.length - a.buildings.length || b.cells.length - a.cells.length) > 0 ? b : a);

  const sights = [];
  for (const type of SIGHTS) {
    const list = net.buildings.filter((b) => b.type === type);
    // Bei Häusern das schönste, sonst das älteste.
    const best = type === 'house' ? list.sort((a, b) => b.level - a.level)[0] : list[0];
    if (best) sights.push(best);
  }

  // Los geht es an einem Ende der Straße, dann stets zum nächsten Ziel.
  const start = [...search(road, size, net.cells[0]).keys()].at(-1);
  const path = [start];
  const stops = [];
  while (sights.length && path.length < MAX_CELLS) {
    const prev = search(road, size, path.at(-1));
    let best = null;
    for (const b of sights) {
      const reached = doors(b).filter((cell) => prev.has(cell));
      const front = reached.filter((cell) => inFront(cell, b));
      for (const cell of front.length ? front : reached) {
        const leg = trace(prev, cell);
        if (!best || leg.length < best.leg.length) best = { b, leg };
      }
    }
    if (!best) break;
    sights.splice(sights.indexOf(best.b), 1);
    path.push(...best.leg.slice(1));
    stops.push({ building: best.b, door: path.length - 1 });
  }
  // Zum Schluss noch die Straße hinunter, und ohne Ziele einfach einmal hindurch.
  if (path.length < MAX_CELLS) path.push(...trace(search(road, size, path.at(-1)), [...search(road, size, path.at(-1)).keys()].at(-1)).slice(1, 24));

  // Halt dort, wo das Gebäude nicht hinter einem anderen steckt und ganz ins Bild passt.
  const free = (cell, b) => {
    const span = BUILDINGS[b.type].size;
    const [ox, oy] = [cell % size + 0.5, Math.floor(cell / size) + 0.5];
    let open = 0;
    for (const [u, v] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) {
      const [tx, ty] = [b.x + u * span - ox, b.y + v * span - oy];
      const steps = Math.ceil(Math.hypot(tx, ty) * 8);
      let clear = true;
      for (let i = 1; i < steps && clear; i++) {
        const at = Math.floor(oy + ty * i / steps) * size + Math.floor(ox + tx * i / steps);
        const there = index[at];
        if (there === b) break;
        clear = there ? LOW.has(there.type) : terrain[at] !== 't' && terrain[at] !== 'r';
      }
      if (clear) open += 1;
    }
    const middle = Math.hypot(b.x + span / 2 - ox, b.y + span / 2 - oy);
    return open / 5 - Math.abs(middle - 1.4 - span * 0.7) * 0.13 - (inFront(cell, b) ? 0 : 1);
  };
  let earliest = 0;
  for (const stop of stops) {
    stop.at = stop.door;
    let score = -Infinity;
    for (let i = Math.max(earliest, stop.door - 5); i <= stop.door; i++) {
      const value = free(path[i], stop.building);
      if (value > score) { score = value; stop.at = i; }
    }
    earliest = stop.at;
  }
  return {
    cells: path.map((cell) => [cell % size, Math.floor(cell / size)]),
    stops: stops.map(({ at, building }) => ({ at, building })),
  };
}

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createWalk({ cells, stops }) {
  const point = (i) => cells[Math.min(cells.length - 1, Math.max(0, i))];
  // Von Kantenmitte zu Kantenmitte, das Feld dazwischen zieht: So werden Ecken rund.
  const between = (i, j) => [(point(i)[0] + point(j)[0]) / 2 + 0.5, (point(i)[1] + point(j)[1]) / 2 + 0.5];
  function sample(at) {
    const i = Math.min(cells.length - 1, Math.floor(at));
    const t = Math.min(1, at - i);
    const a = between(i - 1, i);
    const b = [point(i)[0] + 0.5, point(i)[1] + 0.5];
    const c = between(i, i + 1);
    const mix = (k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * b[k] + t * t * c[k];
    return [mix(0), mix(1)];
  }
  const heading = (at) => {
    const [ax, ay] = sample(at);
    const [bx, by] = sample(Math.min(cells.length, at + 0.35));
    return Math.hypot(bx - ax, by - ay) < 1e-3 ? null : Math.atan2(by - ay, bx - ax);
  };

  let at = 0;                    // 0 … cells.length
  let next = 0;                  // nächster Halt
  let wait = 0;
  let speed = 0;
  const [x, y] = sample(0);
  const walk = {
    x, y, yaw: heading(0) ?? 0, pitch: 0.04, stop: null, done: false,
    step(dt) {
      let wantedYaw = heading(at) ?? walk.yaw;
      let wantedPitch = 0.04;
      let wantedSpeed = SPEED;
      if (walk.stop) {
        wait -= dt;
        if (wait <= 0) walk.stop = null;
      } else if (next < stops.length && at >= stops[next].at + 0.5) {
        walk.stop = stops[next++];
        wait = PAUSE;
      }
      if (walk.stop) {
        const { building } = walk.stop;
        const span = BUILDINGS[building.type].size;
        const dx = building.x + span / 2 - walk.x;
        const dy = building.y + span / 2 - walk.y;
        wantedYaw = Math.atan2(dy, dx);
        wantedPitch = Math.atan2((building.type === 'monument' ? [0.3, 0.6, 1.2, 2.4, 2.8][building.level] : building.level > 3 ? 1.3 : HEIGHT[building.type] ?? 0.7) * 0.5 - 0.3, Math.hypot(dx, dy)) + 0.05;
        wantedSpeed = 0;
      } else if (at >= cells.length) {
        walk.done = true;
        wantedSpeed = 0;
        if (cells.length < 2) wantedYaw = walk.yaw + 0.3;      // ein einzelnes Feld: umsehen
      }
      const turn = wrap(wantedYaw - walk.yaw);
      walk.yaw += Math.sign(turn) * Math.min(Math.abs(turn) * Math.min(1, dt * 2.6), TURN * dt);
      walk.pitch += (wantedPitch - walk.pitch) * Math.min(1, dt * 2.4);
      // In Kehren erst umdrehen, dann weitergehen.
      wantedSpeed *= Math.max(0.04, 1 - Math.abs(turn) / 1.3);
      speed += (wantedSpeed - speed) * Math.min(1, dt * 4);
      at = Math.min(cells.length, at + speed * dt);
      [walk.x, walk.y] = sample(at);
    },
  };
  return walk;
}

export function createRoam(city, { x, y, yaw }) {
  const { size } = city.map;
  const index = createIndex(city);
  const thing = (cx, cy) => (cx >= 0 && cy >= 0 && cx < size && cy < size ? index[cy * size + cx] : null);
  const road = (cx, cy) => isRoad(thing(cx, cy)?.type);
  /** Passt man hier hin, ohne den Straßenrand zu berühren? */
  const fits = (px, py) => [[-1, -1], [1, -1], [-1, 1], [1, 1]]
    .every(([u, v]) => road(Math.floor(px + u * ELBOW), Math.floor(py + v * ELBOW)));

  let speed = 0;
  const roam = {
    x, y, yaw, pitch: 0.04, way: null,
    step(dt, { ahead, turn, guide }) {
      const [cx, cy] = [Math.floor(roam.x), Math.floor(roam.y)];
      const nearest = Math.round(roam.yaw / (Math.PI / 2));
      const side = (k) => SIDES[(((nearest + k) % 4) + 4) % 4];
      const open = (k) => road(cx + side(k)[0], cy + side(k)[1]);
      roam.way = null;
      let rate = turn * TURN;
      let wantedSpeed = ahead * STROLL;
      if (!open(0) && ahead > 0) {
        if (open(1) && open(-1)) roam.way = 'choice';
        else if (!open(1) && !open(-1)) roam.way = 'end';
      }
      if (guide && ahead > 0 && !turn) {
        // Geradeaus der Straße nach; um eine Kurve ohne Abzweig geht es von selbst.
        const bend = open(0) ? 0 : Number(open(1)) - Number(open(-1));
        const off = wrap((nearest + bend) * (Math.PI / 2) - roam.yaw);
        rate = Math.sign(off) * Math.min(TURN, Math.abs(off) * 3);
        if (bend) wantedSpeed *= Math.max(0.25, 1 - Math.abs(off) / 1.6);
        else {
          // Sanft zur Straßenmitte, sonst schleift man an den Häusern entlang.
          const pull = Math.min(1, dt * 1.2);
          const [nx, ny] = side(0)[0] ? [roam.x, roam.y + (cy + 0.5 - roam.y) * pull] : [roam.x + (cx + 0.5 - roam.x) * pull, roam.y];
          if (fits(nx, ny)) [roam.x, roam.y] = [nx, ny];
        }
      }
      roam.yaw = wrap(roam.yaw + rate * dt);
      speed += (wantedSpeed - speed) * Math.min(1, dt * 7);
      if (Math.abs(speed) < 0.01) speed = 0;
      // Achsen getrennt und in kleinen Schritten: Am Rand gleitet man entlang.
      const parts = Math.max(1, Math.ceil(Math.abs(speed) * dt / 0.05));
      for (let i = 0; i < parts; i++) {
        const nx = roam.x + Math.cos(roam.yaw) * speed * dt / parts;
        if (fits(nx, roam.y)) roam.x = nx;
        const ny = roam.y + Math.sin(roam.yaw) * speed * dt / parts;
        if (fits(roam.x, ny)) roam.y = ny;
      }
    },
    facingBuilding() {
      for (let far = 0.2; far < SIGHT; far += 0.1) {
        const b = thing(Math.floor(roam.x + Math.cos(roam.yaw) * far), Math.floor(roam.y + Math.sin(roam.yaw) * far));
        if (b && !isRoad(b.type)) return b;
      }
      return null;
    },
  };
  return roam;
}
