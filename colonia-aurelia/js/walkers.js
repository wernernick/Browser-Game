// Colonia Aurelia – sichtbare Bewohner. Reine Anzeige: liest city und analyze(),
// ändert nichts, wird nicht gespeichert und beeinflusst die Simulation nicht.
//
//   const crowd = createWalkers()
//   crowd.sync(city, info)    vor dem Zeichnen; plant nur neu, wenn info neu ist
//   crowd.step(dt)            dt in Spielsekunden (0 = stehen)
//   crowd.list                [{ x, y, kind, load, dx, dy, phase, still }] in Kartenfeldern
//                             still: Löschtrupp am Brand oder Soldat, dx, dy ist die Blickrichtung
//                             free: x, y ist der genaue Standort, nicht die Ecke eines Straßenfelds
// Angekündigte Räuber ziehen vom Einfallsort heran und sind zur Ankunft am Ziel; danach laufen sie fort.
//   crowd.clear()

import { BUILDINGS, RAIDS, TERRAIN } from './config.js';
import { createIndex, coverageRect } from './engine.js';
import { isRoad } from './state.js';

const MAX_WALKERS = 120;
const MAX_WORKERS = 50;          // Rest bleibt für die Spaziergänger
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const SPEED = { citizen: 0.7, carrier: 0.85, service: 0.6, farmer: 0.25 };

/** Lieferwege: Betrieb -> Ziel, mit der sichtbaren Last. */
const ROUTES = [
  ['farm', 'granary', 'grain'], ['granary', 'market', 'grain'],
  ['claypit', 'pottery', 'clay'], ['pottery', 'market', 'pots'],
  ['olivegrove', 'oilpress', 'olives'], ['oilpress', 'market', 'oil'],
  ['vineyard', 'winery', 'grapes'], ['winery', 'market', 'wine'],
];
/** Wege vom und zum Hafen: Ware -> [Herkunft beim Verkauf, Ziel beim Kauf, Last]. */
const SHIPPING = {
  grain: ['granary', 'granary', 'grain'], clay: ['claypit', 'pottery', 'clay'], pottery: ['pottery', 'market', 'pots'],
  olives: ['olivegrove', 'oilpress', 'olives'], oil: ['oilpress', 'market', 'oil'],
  grapes: ['vineyard', 'winery', 'grapes'], wine: ['winery', 'market', 'wine'],
};
/** Dienstgänger, die in der Nähe ihres Gebäudes umherlaufen. */
const SERVICES = {
  market: 'vendor', forum: 'collector', temple: 'priest', well: 'bearer', baths: 'bather', theatre: 'actor', firehouse: 'fireman',
  prefecture: 'guard', engineer: 'builder', monument: 'builder', doctor: 'healer', hospital: 'healer', school: 'pupil', library: 'scholar',
  fountain: 'bearer', senate: 'senator',
};
/** Felder, auf denen gearbeitet wird: Beginn der beiden Reihen. */
const FIELDS = { farm: [0.2, 0.35], olivegrove: [0.9, 0.7], vineyard: [0.9, 0.78] };
const SOLDIERS_SHOWN = 4;        // je so viele Soldaten eine Figur
const CREW = 3;                  // Löschende je Brand

export function createWalkers(random = Math.random) {
  const list = [];
  let known = null;              // zuletzt verplante Auswertung
  let size = 0;
  let index = [];
  let jobs = [];                 // gewünschte Figuren: { id, make() }
  let wait = 0;
  let town = null;
  let raid = null;               // { key, path, arrives }: Räuber auf dem Weg

  const road = (x, y) => x >= 0 && y >= 0 && x < size && y < size && isRoad(index[y * size + x]?.type);
  const pick = (array) => array[Math.floor(random() * array.length)];

  /** Straßenfelder direkt an einem Gebäude. */
  function doors(b) {
    const span = BUILDINGS[b.type].size;
    const found = [];
    for (let i = 0; i < span; i++) {
      for (const [x, y] of [[b.x + i, b.y - 1], [b.x + i, b.y + span], [b.x - 1, b.y + i], [b.x + span, b.y + i]]) {
        if (road(x, y)) found.push([x, y]);
      }
    }
    return found;
  }

  /** Kürzester Straßenweg von einer der Starttüren zu einer der Zieltüren. */
  function route(from, to) {
    const goals = new Set(to.map(([x, y]) => y * size + x));
    const prev = new Map(from.map(([x, y]) => [y * size + x, -1]));
    const queue = [...prev.keys()];
    for (let head = 0; head < queue.length; head++) {
      const cell = queue[head];
      if (goals.has(cell)) {
        const path = [];
        for (let at = cell; at !== -1; at = prev.get(at)) path.unshift([at % size, Math.floor(at / size)]);
        return path;
      }
      const x = cell % size;
      const y = Math.floor(cell / size);
      for (const [dx, dy] of SIDES) {
        const next = (y + dy) * size + x + dx;
        if (!road(x + dx, y + dy) || prev.has(next)) continue;
        prev.set(next, cell);
        queue.push(next);
      }
    }
    return null;
  }

  function walker(job, kind, path, extra) {
    const [x, y] = path[0];
    return {
      job, kind, x, y, dx: 1, dy: 0, path, at: 0, t: 0, load: null,
      steps: 0, phase: random() * 6, speed: SPEED[kind] ?? SPEED.service, ...extra,
    };
  }

  /** Von der nächsten Feuerwache, die den Brand erreicht, bis vor das Gebäude. */
  function crews(city, info, busy) {
    const found = [];
    for (const b of city.buildings) {
      const entry = info.buildings.get(b.id);
      if (!(entry?.burning > 0) || !entry.guarded || found.length >= MAX_WORKERS) continue;
      const span = BUILDINGS[b.type].size;
      const doorsteps = doors(b);
      const paths = city.buildings.filter((f) => BUILDINGS[f.type]?.service === 'fire' && busy(f)).filter((f) => {
        const { x0, y0, x1, y1 } = coverageRect(f.type, f.x, f.y);
        return b.x <= x1 && b.x + span > x0 && b.y <= y1 && b.y + span > y0;
      }).map((f) => route(doors(f), doorsteps)).filter(Boolean);
      if (!paths.length) continue;
      const path = paths.reduce((a, p) => (p.length < a.length ? p : a));
      const [x, y] = path.at(-1);
      const to = [x < b.x ? 1 : x >= b.x + span ? -1 : 0, y < b.y ? 1 : y >= b.y + span ? -1 : 0];
      for (let i = 0; i < CREW; i++) {
        found.push({ id: `b${b.id}.${i}`, kind: 'fireman', urgent: true, make: (id) => walker(id, 'fireman', path, { to, slot: i - 1, speed: 1.8 }) });
      }
    }
    return found;
  }

  /** Weg der Räuber: vom Einfallsort quer durchs Land bis vor das erste Gebäude oder die Mauer. */
  function warpath({ entry }) {
    const start = entry.y * size + entry.x;
    const prev = new Map([[start, -1]]);
    const queue = [start];
    let end = start;
    search: for (let head = 0; head < queue.length; head++) {
      const cell = queue[head];
      for (const [dx, dy] of SIDES) {
        const [x, y] = [(cell % size) + dx, Math.floor(cell / size) + dy];
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const next = y * size + x;
        const b = index[next];
        if (b && !isRoad(b.type) && BUILDINGS[b.type]?.placeable) { end = cell; break search; }
        if (prev.has(next) || BUILDINGS[b?.type]?.blocks || ['water', 'rock'].includes(TERRAIN[town.map.terrain[next]].id)) continue;
        prev.set(next, cell);
        queue.push(next);
      }
    }
    const path = [];
    for (let at = end; at !== -1; at = prev.get(at)) path.unshift([(at % size) + 0.5, Math.floor(at / size) + 0.5]);
    return path;
  }

  function planRaid(city, info) {
    if (!info.raid) {
      // Vorbei: Wer noch da ist, läuft zurück zum Kartenrand.
      for (const w of list) if (w.raider) w.flee = true;
      raid = null;
      return;
    }
    const { arrives, strength, entry } = info.raid;
    raid = { path: warpath(info.raid), arrives };
    const count = Math.min(9, 3 + Math.floor(strength / 6));
    for (let i = 0; i < count; i++) {
      const id = `r${arrives}.${i}`;
      if (list.some((w) => w.job === id)) continue;
      list.push({
        job: id, kind: 'raider', raider: true, free: true, x: entry.x + 0.5, y: entry.y + 0.5, dx: 0, dy: 1, phase: i * 1.3, tone: i % 3,
        load: null, s: null, lag: i * 0.32, side: ((i * 7) % 5) * 0.13 - 0.26, still: false,
      });
    }
  }

  /** Punkt auf dem Weg nach s Feldern. */
  function onPath(path, s) {
    const i = Math.min(path.length - 1, Math.max(0, Math.floor(s)));
    const next = path[Math.min(path.length - 1, i + 1)];
    const k = Math.min(1, Math.max(0, s - i));
    return [path[i][0] + (next[0] - path[i][0]) * k, path[i][1] + (next[1] - path[i][1]) * k];
  }

  /** false: am Rand angekommen und verschwunden. */
  function march(w, seconds) {
    if (raid && !w.flee) {
      const left = raid.arrives - town.month - (town.monthProgress ?? 0);
      const done = Math.min(1, Math.max(0, 1 - left / RAIDS.warnMonths));
      const goal = Math.max(0, (raid.path.length - 1) * Math.min(1, 0.12 + done) - w.lag);
      w.path = raid.path;
      if (w.s === null) w.s = goal;
      const move = Math.max(-1, Math.min(1, goal - w.s)) * seconds * 1.4;
      w.still = Math.abs(goal - w.s) < 0.02;
      if (!w.still) w.s += move;
    } else {
      w.flee = true;
      w.still = false;
      w.s = Math.min(w.s ?? 0, (w.path?.length ?? 1) - 1) - seconds * 2.4;
      if (!w.path || w.s <= 0) return false;
    }
    const [x, y] = onPath(w.path, w.s);
    const [ax, ay] = onPath(w.path, w.s + (w.flee ? -0.5 : 0.5));
    if (Math.hypot(ax - x, ay - y) > 0.01) [w.dx, w.dy] = [ax - x, ay - y];
    w.x = x + w.side * (Math.abs(w.dy) > 0.1 ? 1 : 0.3);
    w.y = y + w.side * (Math.abs(w.dx) > 0.1 ? 1 : 0.3);
    if (w.still) w.phase = Math.round(w.phase / Math.PI) * Math.PI;
    return true;
  }

  function plan(city, info) {
    jobs = [];
    const busy = (b) => info.buildings.get(b.id)?.active;
    const byType = (type) => city.buildings.filter((b) => b.type === type);

    const shipping = Object.entries(SHIPPING).flatMap(([good, [source, target, load]]) => {
      if (city.trade?.[good] === 'sell') return [[source, 'harbour', load]];
      return city.trade?.[good] === 'buy' ? [['harbour', target, load]] : [];
    });
    for (const [fromType, toType, load] of [...shipping, ...ROUTES]) {
      const targets = byType(toType).filter(busy).flatMap(doors);
      if (!targets.length) continue;
      for (const b of byType(fromType).filter(busy)) {
        const path = route(doors(b), targets);
        if (path && path.length > 1) {
          jobs.push({ id: `c${b.id}${toType}${load}`, kind: load + fromType, make: (id) => walker(id, 'carrier', path, { load }) });
        }
      }
    }
    for (const [type, kind] of Object.entries(SERVICES)) {
      for (const b of byType(type).filter(busy)) {
        const start = doors(b);
        if (start.length) jobs.push({ id: `s${b.id}`, kind, make: (id) => walker(id, kind, [pick(start)], { wander: 14 }) });
      }
    }
    for (const b of Object.keys(FIELDS).flatMap(byType).filter(busy)) {
      const [u, v] = FIELDS[b.type];
      for (let i = 0; i < 2; i++) {
        jobs.push({
          id: `f${b.id}.${i}`,
          kind: 'farmer',
          make: (id) => walker(id, 'farmer', [[b.x + u, b.y + v + i * 0.7], [b.x + u + 0.9, b.y + v + i * 0.7]], { loop: true }),
        });
      }
    }
    // Arbeitende deckeln, dabei reihum aus jeder Art nehmen.
    const groups = new Map();
    for (const job of jobs) {
      const type = job.id[0] + job.kind;
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type).push(job);
    }
    const mixed = [];
    while (mixed.length < MAX_WORKERS && [...groups.values()].some((g) => g.length)) {
      for (const g of groups.values()) if (g.length && mixed.length < MAX_WORKERS) mixed.push(g.shift());
    }
    // Soldaten stehen auf dem Hof ihrer Kaserne, auch ohne tätige Ausbilder.
    const guards = byType('barracks').flatMap((b) => Array.from({ length: Math.min(5, Math.ceil(b.residents / SOLDIERS_SHOWN)) }, (_, i) => ({
      id: `g${b.id}.${i}`,
      urgent: true,
      make: (id) => ({ job: id, kind: 'soldier', x: b.x + 0.42 + i * 0.29, y: b.y + 1.5, dx: 0, dy: 1, phase: 0, load: null, still: true, free: true }),
    })));
    // Der Löschtrupp hat Vorrang vor allen anderen.
    jobs = [...crews(city, info, busy), ...guards, ...mixed];
    // Spaziergänger: je acht Einwohner einer, verteilt auf die bewohnten Häuser.
    const homes = byType('house').filter((h) => h.residents > 0 && doors(h).length);
    const people = homes.reduce((n, h) => n + h.residents, 0);
    const count = homes.length ? Math.min(Math.ceil(people / 8), MAX_WALKERS - jobs.length) : 0;
    for (let i = 0; i < count; i++) {
      jobs.push({
        id: `p${i}`,
        make: (id) => walker(id, 'citizen', [pick(doors(homes[Math.floor(random() * homes.length)]))],
          { wander: 8 + Math.floor(random() * 16), tone: i % 5 }),
      });
    }
  }

  function sync(city, info) {
    if (!info || info === known) return;
    known = info;
    size = city.map.size;
    town = city;
    index = createIndex(city);
    plan(city, info);
    planRaid(city, info);
    const wanted = new Set(jobs.map((j) => j.id));
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      if (w.raider) continue;
      const onRoad = w.kind === 'farmer' || w.free || (w.still ? road(Math.round(w.x), Math.round(w.y))
        : w.path.slice(w.at, w.at + 2).every(([x, y]) => road(x, y)));
      if (!wanted.has(w.job) || !onRoad) list.splice(i, 1);
    }
  }

  /** Nächstes Feld beim Umherlaufen; kehrt nur in Sackgassen um. */
  function extend(w) {
    const [x, y] = w.path[w.at];
    const before = w.path[w.at - 1];
    const open = SIDES.map(([dx, dy]) => [x + dx, y + dy]).filter(([nx, ny]) => road(nx, ny));
    const onward = open.filter(([nx, ny]) => !before || nx !== before[0] || ny !== before[1]);
    const next = pick(onward.length ? onward : open);
    if (!next) return false;
    w.path = [[x, y], next];
    w.at = 0;
    return true;
  }

  function step(dt) {
    if (!(dt > 0)) return;
    const seconds = Math.min(dt, 0.25);
    // Neue Figuren treten nacheinander auf, nicht alle gleichzeitig.
    wait -= seconds;
    if (wait <= 0) {
      const present = new Set(list.map((w) => w.job));
      const missing = jobs.filter((j) => !present.has(j.id));
      if (missing.length) {
        const job = missing.find((j) => j.urgent) ?? missing[Math.floor(random() * missing.length)];
        list.push(job.make(job.id));
      }
      wait = missing.length > 5 ? 0.1 : 0.5;
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      if (w.raider) {
        w.phase += seconds * 9;
        if (!march(w, seconds)) list.splice(i, 1);
        continue;
      }
      if (w.free) continue;
      w.phase += seconds * 9;
      if (w.still) continue;
      if (w.at >= w.path.length - 1) {
        if (w.to) {
          // Nebeneinander vor dem Brand stehen bleiben, bis er gelöscht ist.
          [w.dx, w.dy] = w.to;
          w.x += w.slot * 0.24 * Math.abs(w.dy) + w.dx * 0.12;
          w.y += w.slot * 0.24 * Math.abs(w.dx) + w.dy * 0.12;
          w.still = true;
          continue;
        }
        if (w.loop) { w.path.reverse(); w.at = 0; }
        else if (!(w.wander && w.steps < w.wander && extend(w))) { list.splice(i, 1); continue; }
      }
      const [ax, ay] = w.path[w.at];
      const [bx, by] = w.path[w.at + 1];
      w.dx = bx - ax;
      w.dy = by - ay;
      w.t += (w.speed * seconds) / Math.max(0.1, Math.hypot(w.dx, w.dy));
      if (w.t >= 1) {
        w.t = 0;
        w.at += 1;
        w.steps += 1;
        w.x = bx;
        w.y = by;
      } else {
        w.x = ax + w.dx * w.t;
        w.y = ay + w.dy * w.t;
      }
    }
  }

  return {
    list,
    sync,
    step,
    clear() { list.length = 0; jobs = []; known = null; raid = null; },
  };
}
