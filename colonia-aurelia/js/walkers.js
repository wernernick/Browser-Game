// Colonia Aurelia – sichtbare Bewohner. Reine Anzeige: liest city und analyze(),
// ändert nichts, wird nicht gespeichert und beeinflusst die Simulation nicht.
//
//   const crowd = createWalkers()
//   crowd.sync(city, info)    vor dem Zeichnen; plant nur neu, wenn info neu ist
//   crowd.step(dt)            dt in Spielsekunden (0 = stehen)
//   crowd.list                [{ x, y, kind, load, dx, dy, phase, still }] in Kartenfeldern
//                             still: Löschtrupp am Brand, dx, dy zeigt dann zum Gebäude
//   crowd.clear()

import { BUILDINGS } from './config.js';
import { createIndex, coverageRect } from './engine.js';

const MAX_WALKERS = 120;
const MAX_WORKERS = 50;          // Rest bleibt für die Spaziergänger
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const SPEED = { citizen: 0.7, carrier: 0.85, service: 0.6, farmer: 0.25 };

/** Lieferwege: Betrieb -> Ziel, mit der sichtbaren Last. */
const ROUTES = [
  ['farm', 'granary', 'grain'], ['granary', 'market', 'grain'],
  ['claypit', 'pottery', 'clay'], ['pottery', 'market', 'pots'],
];
/** Wege vom und zum Hafen: Ware -> [Herkunft beim Verkauf, Ziel beim Kauf, Last]. */
const SHIPPING = { grain: ['granary', 'granary', 'grain'], clay: ['claypit', 'pottery', 'clay'], pottery: ['pottery', 'market', 'pots'] };
/** Dienstgänger, die in der Nähe ihres Gebäudes umherlaufen. */
const SERVICES = { market: 'vendor', forum: 'collector', temple: 'priest', well: 'bearer', baths: 'bather', theatre: 'actor', firehouse: 'fireman' };
const CREW = 3;                  // Löschende je Brand

export function createWalkers(random = Math.random) {
  const list = [];
  let known = null;              // zuletzt verplante Auswertung
  let size = 0;
  let index = [];
  let jobs = [];                 // gewünschte Figuren: { id, make() }
  let wait = 0;

  const road = (x, y) => x >= 0 && y >= 0 && x < size && y < size && index[y * size + x]?.type === 'road';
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
    for (const b of byType('farm').filter(busy)) {
      for (let i = 0; i < 2; i++) {
        jobs.push({
          id: `f${b.id}.${i}`,
          kind: 'farmer',
          make: (id) => walker(id, 'farmer', [[b.x + 0.2, b.y + 0.35 + i * 0.7], [b.x + 1.1, b.y + 0.35 + i * 0.7]], { loop: true }),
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
    // Der Löschtrupp hat Vorrang vor allen anderen.
    jobs = [...crews(city, info, busy), ...mixed];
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
    index = createIndex(city);
    plan(city, info);
    const wanted = new Set(jobs.map((j) => j.id));
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      const onRoad = w.kind === 'farmer' || (w.still ? road(Math.round(w.x), Math.round(w.y))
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
    clear() { list.length = 0; jobs = []; known = null; },
  };
}
