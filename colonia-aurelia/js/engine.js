// Colonia Aurelia – Simulation. Rein rechnend, kein DOM.
//
// Nutzung
//   const reports = advance(state, dt)   je Frame, dt in Sekunden; beachtet state.speed
//   const info = analyze(city)           nach jedem Umbau und jedem Bericht neu abrufen
//   houseStatus(info, house)             { next, missing } für die Anzeige
//   coverageRect(type, x, y)             Wirkungsbereich, z. B. beim Platzieren
//   serviceReach(city, info, service)    ids der Gebäude, die ein Dienst erreicht
//   createIndex(city)                    Feld -> Gebäude, statt buildingAt() je Feld
//
// Regeln
// - Gerechnet wird am Monatsende: Verbrauch, Steuern und Unterhalt, Handel,
//   Häuser, Produktion, dann Ereignisse, Gefahren, Überfall und Rang. analyze() zeigt
//   genau das, was der nächste Monat verwendet.
// - Anschluss = eine Straße (auch Tor oder Kreuzung, isRoad) grenzt an eine Kante des Gebäudes.
//   Zusammenhängende Straßen bilden ein Netz; Dienste mit Straßenpflicht erreichen nur Gebäude
//   am selben Netz. Betriebe brauchen ein bewohntes Haus am selben Netz.
// - Umkreis: Felder in jede Richtung ab dem Rand des Gebäudes (Quadrat).
// - Arbeiter und Lager gelten für die ganze Stadt.
// - city.settings (Regler) gelten sofort, auch mitten im Spiel.
// - Brände (Regler „Brände“): Eine erreichende Feuerwache verhütet und löscht sie; sonst wird
//   das Gebäude nach burnMonths Monaten zur Ruine. Brennende Gebäude stehen still.
// - Weitere Gefahren (Regler „Weitere Gefahren“): Risse (Bauhütte), Seuche (Arzt, Hospital)
//   und Diebstahl (Präfektur). Je Gebäude höchstens ein Schaden zugleich.
// - Überfälle (Regler „Überfälle“): Monate vorher angekündigt. Soldaten wehren sie ab, eine
//   ringsum geschlossene Mauer schwächt den Angriff.
// - Der Zufall hängt nur von city.seed, Monat und Gebäude-id ab: Speichern und Laden ändert
//   den Verlauf nicht.
// - Das Gelände zählt nur beim Bauen und für den Weg der Angreifer.

import {
  TERRAIN, ECONOMY, TIME, BUILDINGS, HOUSE_LEVELS, GOODS, PRODUCTION, RULES,
  TRADE, SETTINGS, EVENTS, EVENT_PACE, HAZARDS, HAZARD_PACE,
  RAIDS, RAID_PACE, RANKS, MONUMENT_STAGES,
} from './config.js';
import { afflict, burnDown, collapse, ignite, isRoad } from './state.js';
import { goalStatus, rankGoals } from './levels.js';

/** Längste angerechnete Pause je Aufruf in Sekunden (Tab-Wechsel, Ruckler). */
export const MAX_FRAME_DT = 1;

const EPS = 1e-9;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TOP_LEVEL = HOUSE_LEVELS.length - 1;

const isKnown = (b) => Object.hasOwn(BUILDINGS, b?.type ?? '');
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const ruleOf = (city, id) => city.settings?.[id] ?? SETTINGS[id].default;
const clampMoney = (v) => clamp(finite(v), -ECONOMY.maxValue, ECONOMY.maxValue);

// ---------------------------------------------------------------------------
// Karte auswerten

/** Array mit size² Einträgen: Gebäude auf dem Feld (Index y × size + x) oder null. */
export function createIndex(city) {
  const { size } = city.map;
  const index = new Array(size * size).fill(null);
  for (const b of city.buildings) {
    if (!isKnown(b)) continue;
    const span = BUILDINGS[b.type].size;
    for (let y = Math.max(0, b.y); y < Math.min(size, b.y + span); y++) {
      for (let x = Math.max(0, b.x); x < Math.min(size, b.x + span); x++) index[y * size + x] = b;
    }
  }
  return index;
}

/** Nummeriert zusammenhängende Felder, die `kind` ('road' | 'water') weiterleiten: Feld -> Netznummer, 0 = keines. */
function findNetworks(index, size, kind) {
  const carries = (b) => b !== null && Boolean(BUILDINGS[b.type].carries?.includes(kind));
  const networks = new Uint16Array(size * size);
  let count = 0;
  for (let start = 0; start < index.length; start++) {
    if (!carries(index[start]) || networks[start]) continue;
    networks[start] = ++count;
    const queue = [start];
    while (queue.length) {
      const cell = queue.pop();
      const x = cell % size;
      const y = Math.floor(cell / size);
      for (const [dx, dy] of SIDES) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) continue;
        const next = (y + dy) * size + x + dx;
        if (!carries(index[next]) || networks[next]) continue;
        networks[next] = count;
        queue.push(next);
      }
    }
  }
  return networks;
}

/** Netze, die an eine Kante des Gebäudes grenzen. */
function networksAt(b, networks, size) {
  const span = BUILDINGS[b.type].size;
  const found = new Set();
  const look = (x, y) => {
    if (x >= 0 && y >= 0 && x < size && y < size && networks[y * size + x]) found.add(networks[y * size + x]);
  };
  for (let i = 0; i < span; i++) {
    look(b.x + i, b.y - 1);
    look(b.x + i, b.y + span);
    look(b.x - 1, b.y + i);
    look(b.x + span, b.y + i);
  }
  return found;
}

/** Wirkungsbereich eines Dienstes als Feldgrenzen (inklusive), oder null ohne Umkreis. */
export function coverageRect(type, x, y) {
  const def = Object.hasOwn(BUILDINGS, type) ? BUILDINGS[type] : null;
  if (!def?.radius) return null;
  return {
    x0: x - def.radius, y0: y - def.radius,
    x1: x + def.size - 1 + def.radius, y1: y + def.size - 1 + def.radius,
  };
}

const overlaps = (rect, b) => {
  const last = BUILDINGS[b.type].size - 1;
  return b.x <= rect.x1 && b.x + last >= rect.x0 && b.y <= rect.y1 && b.y + last >= rect.y0;
};

/** Gebäude, die mit mindestens einem Feld im Bereich liegen. */
function buildingsIn(index, size, { x0, y0, x1, y1 }) {
  const found = new Set();
  for (let y = Math.max(0, y0); y <= Math.min(size - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(size - 1, x1); x++) {
      if (index[y * size + x]) found.add(index[y * size + x]);
    }
  }
  return found;
}

const sharesNetwork = (a, b) => {
  for (const n of a) if (b.has(n)) return true;
  return false;
};

/** Welche Gebäude ein tätiger Dienst erreicht, für die eingefärbte Karte: Set der ids. */
export function serviceReach(city, info, service) {
  return new Set(city.buildings.filter((b) => info.buildings.get(b.id)?.reachedBy.has(service)).map((b) => b.id));
}

const paceOf = (city, hazardId) => HAZARD_PACE[ruleOf(city, HAZARDS[hazardId].setting)] ?? 0;

/** Chance je Monat auf diese Gefahr, ohne Regler und Schutz. */
function rateOf(hazardId, b) {
  const { rates } = HAZARDS[hazardId];
  if (!Object.hasOwn(rates, b.type)) return 0;
  return b.type === 'house' ? rates.house[Math.min(rates.house.length - 1, b.level)] : rates[b.type];
}

const NO_CHANCES = Object.freeze(Object.fromEntries(Object.keys(HAZARDS).map((id) => [id, 0])));
const DAMAGE_FIELDS = Object.values(HAZARDS).map((h) => h.field).filter(Boolean);
/** Kann gerade betroffen sein: empfindlich, ohne jeden Schaden, kein leerer Wohnplatz (wie afflict()). */
const isVulnerable = (hazardId, b) => isKnown(b) && Object.hasOwn(HAZARDS[hazardId].rates, b.type)
  && !DAMAGE_FIELDS.some((field) => b[field] > 0) && (b.type !== 'house' || residentsOf(b) > 0);

/** Gemeinsame Kante, nicht über Eck. */
const touches = (a, b) => {
  const [m, n] = [BUILDINGS[a.type].size, BUILDINGS[b.type].size];
  const [dx, dy] = [Math.max(b.x - a.x - m, a.x - b.x - n), Math.max(b.y - a.y - m, a.y - b.y - n)];
  return (dx === 0 && dy < 0) || (dy === 0 && dx < 0);
};

/** Alles, was Häuser je verlangen; andere Dienste sind keine Versorgung. */
const NEEDS = new Set(HOUSE_LEVELS.flatMap((level) => level.needs));

/** Was ein Haus verlangt: alles für die nächste Stufe (auf der höchsten: für diese). */
const wantsOf = (house) => HOUSE_LEVELS[Math.min(TOP_LEVEL, house.level + 1)].needs;

const residentsOf = (house) => Math.max(0, Math.floor(finite(house.residents)));

/** Laufende Ereignisse. Ohne sein Gebäude (Abriss, undo) gilt ein Ereignis als beendet. */
function activeEvents(city) {
  return (city.events ?? []).filter((e) => {
    if (!Object.hasOwn(EVENTS, e.type) || e.until <= city.month) return false;
    const { targets } = EVENTS[e.type];
    return !targets || city.buildings.some((b) => b.id === e.target && targets.includes(b.type));
  });
}

/** Gemeinsamer Faktor aller laufenden Ereignisse, z. B. für 'farm' oder 'taxes'. */
const effectOf = (events, key) =>
  events.reduce((factor, e) => factor * (EVENTS[e.type].effect[key] ?? 1), 1);

/**
 * Handel des nächsten Monats, nach Verbrauch, Steuern und Unterhalt. Ganze Einheiten;
 * verkauft wird zuerst, gekauft nur, solange die Kasse nicht ins Minus gerät.
 * amounts: je Ware > 0 gekauft, < 0 verkauft.
 */
function planTrade(city, { harbours, consumption, materials, granaries, grainCapacity, balance, sellFactor }) {
  const trade = { harbours, income: 0, cost: 0, amounts: {} };
  const limit = harbours * TRADE.amount;
  const goods = Object.keys(GOODS);
  const left = (good) => stockOf(city, good) - (consumption[good] ?? 0) - (materials[good] ?? 0);
  for (const good of goods) {
    trade.amounts[good] = 0;
    if (city.trade?.[good] !== 'sell') continue;
    // Auch stillstehende Speicher zählen zur Reserve, sonst räumt ein Brand das Lager leer.
    const reserve = TRADE.reserve * capacityOf(good, granaries * RULES.granaryCapacity);
    const amount = Math.floor(clamp(left(good) - reserve, 0, limit) + EPS);
    if (amount === 0) continue;
    trade.amounts[good] = -amount;
    trade.income += Math.floor(amount * TRADE.prices[good].sell * sellFactor + EPS);
  }
  let budget = Math.max(0, Math.floor(balance + trade.income));
  for (const good of goods) {
    if (city.trade?.[good] !== 'buy') continue;
    const { buy } = TRADE.prices[good];
    const wanted = TRADE.reserve * capacityOf(good, grainCapacity) - left(good);
    const amount = Math.floor(clamp(Math.min(wanted, budget / buy), 0, limit) + EPS);
    if (amount === 0) continue;
    const cost = Math.ceil(amount * buy - EPS);
    trade.amounts[good] = amount;
    trade.cost += cost;
    budget -= cost;
  }
  return trade;
}

const isFinished = (monument) => monument.level >= MONUMENT_STAGES.length;
/** Nötige Arbeiter; das fertige Monument braucht keine mehr. */
const workersOf = (b) => (b.type === 'monument' && isFinished(b) ? 0 : BUILDINGS[b.type].workers);

/**
 * Nächster Monatsschritt am Monument: { step, months, money, goods }. Die Anteile sind so
 * gerundet, dass die Schritte zusammen genau die Summen aus MONUMENT_STAGES ergeben.
 */
function monumentStep(b) {
  const { months, money, goods } = MONUMENT_STAGES[b.level];
  const step = Math.min(months, Math.round(clamp(finite(b.progress), 0, 1) * months) + 1);
  const share = (sum) => Math.round((sum * step) / months) - Math.round((sum * (step - 1)) / months);
  return {
    step, months, money: share(money),
    goods: Object.fromEntries(Object.entries(goods).map(([good, sum]) => [good, share(sum)])),
  };
}

// ---------------------------------------------------------------------------
// Überfälle: Karte

const terrainOf = (city, x, y) => TERRAIN[city.map.terrain[y * city.map.size + x]]?.id;
const isPassable = (city, index, x, y) => !['water', 'rock'].includes(terrainOf(city, x, y))
  && !BUILDINGS[index[y * city.map.size + x]?.type]?.blocks;

/** Felder eines Kartenrands, das der Mitte nächste zuerst, bei Gleichstand die kleinere Koordinate. */
function edgeCells(size, side) {
  const last = size - 1;
  const at = { north: (i) => [i, 0], south: (i) => [i, last], west: (i) => [0, i], east: (i) => [last, i] }[side];
  return Array.from({ length: size }, (_, i) => i)
    .sort((a, b) => Math.abs(2 * a - last) - Math.abs(2 * b - last) || a - b)
    .map((i) => at(i));
}

/** Einfallsort { x, y }: begehbares Randfeld, sonst das nächste Mauerfeld. null, wenn es beides nicht gibt. */
function findEntry(city, index, side) {
  const cells = edgeCells(city.map.size, side);
  const cell = cells.find(([x, y]) => isPassable(city, index, x, y))
    ?? cells.find(([x, y]) => BUILDINGS[index[y * city.map.size + x]?.type]?.blocks);
  return cell ? { x: cell[0], y: cell[1] } : null;
}

/** Zählt für den Schutz durch Mauern: alles außer Straßen, Leitungen, Mauern und Trümmern. */
const countsAsTown = (b) => {
  const { placeable, carries, blocks } = BUILDINGS[b.type];
  return placeable && !carries && !blocks;
};

/** Ungeschützte Gebäude (ids), also vom Kartenrand aus erreichbar, und ihr Anteil am Schutz: { exposed, safeShare }. */
function findExposed(city, index) {
  const { size } = city.map;
  const seen = new Uint8Array(size * size);
  const queue = [];
  const visit = (x, y) => {
    if (x < 0 || y < 0 || x >= size || y >= size || seen[y * size + x] || !isPassable(city, index, x, y)) return;
    seen[y * size + x] = 1;
    queue.push(y * size + x);
  };
  for (const side of RAIDS.sides) for (const [x, y] of edgeCells(size, side)) visit(x, y);
  while (queue.length) {
    const cell = queue.pop();
    for (const [dx, dy] of SIDES) visit((cell % size) + dx, Math.floor(cell / size) + dy);
  }
  const exposed = new Set();
  index.forEach((b, cell) => {
    if (b && seen[cell] && countsAsTown(b)) exposed.add(b.id);
  });
  const total = city.buildings.filter((b) => isKnown(b) && countsAsTown(b)).length;
  return { exposed, safeShare: total > 0 ? 1 - exposed.size / total : 0 };
}

const attackOf = (strength, safeShare) => Math.round(strength * (1 - (1 - RAIDS.wallFactor) * safeShare));
const soldiersOf = (b) => (BUILDINGS[b.type].garrison > 0 ? residentsOf(b) : 0);
const countSoldiers = (city) => city.buildings.reduce((sum, b) => sum + (isKnown(b) ? soldiersOf(b) : 0), 0);

/**
 * Wertet die Stadt aus, ohne sie zu ändern.
 * {
 *   population, workforce, jobs, employed,
 *   houses: [Anzahl je Stufe],
 *   grainCapacity,
 *   consumption: { grain, pottery, oil, wine },  // Häuser im nächsten Monat
 *   construction: null | { step, months, money, goods },  // Bauschritt am Monument, nächster Monat
 *   taxes, upkeep,                     // im nächsten Monat
 *   trade: { harbours, income, cost, amounts },  // im nächsten Monat, siehe planTrade()
 *   events: [{ type, until, target }], // laufende Ereignisse, nur gültige
 *   farmFactor,                        // Ernte durch Ereignisse, 1 = normal
 *   fires,                             // Zahl der brennenden Gebäude
 *   raid: null | { from, arrives, strength, attack, entry: { x, y } },   // angekündigter Überfall
 *   defence,                           // alle Soldaten
 *   exposed: Set der ids,              // Gebäude, die keine geschlossene Mauer schützt
 *   rank: { index, next, goals },      // next: nächster Rang oder null, goals wie goalStatus()
 *   buildings: Map id -> { connected, staff, efficiency, active, problem, supplies, taxed,
 *                          burning, cracked, sick, guarded, reachedBy, chances, fireChance }
 * }
 * buildings enthält alles außer Straßen (isRoad). burning, cracked, sick: Monate mit diesem Schaden,
 * 0 = keiner. reachedBy: Set der Dienste, die es erreichen; guarded: reachedBy.has('fire').
 * chances: { fire, collapse, plague, crime }, Chance je Monat, für Karte und Berater schon in der
 *   Schonzeit (graceMonths) angegeben; 0 bei Regler „aus“, leeren Wohnplätzen und Gebäuden mit
 *   einem Schaden. fireChance = chances.fire.
 * problem: null | 'fire' (brennt) | 'sick' (Seuche) | 'event' (durch ein Ereignis lahmgelegt) |
 *   'road' (kein Straßenanschluss) | 'residents' (kein bewohntes Haus am Straßennetz) |
 *   'workers' (zu wenig Arbeiter) | 'dry' (Brunnenhaus ohne tätiges Quellhaus) | 'input'
 *   (Material fehlt, am Monument auch Geld) | 'full' (Lager voll bzw. kein besetzter Speicher).
 * supplies: Set der Versorgungen, nur bei Häusern.
 */
export function analyze(city) {
  const { size } = city.map;
  const index = createIndex(city);
  const networks = findNetworks(index, size, 'road');
  const list = city.buildings.filter((b) => isKnown(b) && !isRoad(b.type));
  const houses = list.filter((b) => b.type === 'house');
  const events = activeEvents(city);
  const hit = new Set(events.map((e) => e.target).filter((id) => id !== null));
  const info = new Map();
  const reach = new Map();
  const inhabited = new Set();
  const perLevel = HOUSE_LEVELS.map(() => 0);
  let population = 0;
  let idle = 0;                                // Bewohner brennender und kranker Häuser
  let fires = 0;

  // Ist ein Regler aus, gilt der Schaden sofort nicht mehr.
  const paces = Object.fromEntries(Object.keys(HAZARDS).map((id) => [id, paceOf(city, id)]));
  const months = (b, id) => (paces[id] > 0 ? Math.max(0, finite(b[HAZARDS[id].field])) : 0);

  for (const b of list) {
    const near = networksAt(b, networks, size);
    const connected = !BUILDINGS[b.type].road || near.size > 0;
    const [burning, cracked, sick] = [months(b, 'fire'), months(b, 'collapse'), months(b, 'plague')];
    if (burning > 0) fires += 1;
    reach.set(b.id, near);
    info.set(b.id, {
      connected, staff: 0, efficiency: 0, active: false,
      problem: connected ? null : 'road', supplies: new Set(), taxed: false,
      burning, cracked, sick, guarded: false, reachedBy: new Set(),
      chances: { ...NO_CHANCES }, fireChance: 0,
    });
    if (burning > 0) info.get(b.id).problem = 'fire';
    else if (sick > 0) info.get(b.id).problem = 'sick';
    if (b.type !== 'house') continue;
    perLevel[b.level] += 1;
    population += residentsOf(b);
    if (burning > 0 || sick > 0) idle += residentsOf(b);
    else if (residentsOf(b) > 0) for (const n of near) inhabited.add(n);
  }

  // Arbeiter nach Rangfolge verteilen, innerhalb eines Typs in Baureihenfolge.
  const workforce = Math.floor((population - idle) * RULES.workforceShare * effectOf(events, 'workforce') + EPS);
  const rank = (b) => (RULES.workPriority.includes(b.type)
    ? RULES.workPriority.indexOf(b.type) : RULES.workPriority.length);
  let free = workforce;
  let jobs = 0;
  for (const b of list.filter((v) => v.type !== 'house').sort((a, c) => rank(a) - rank(c))) {
    const workers = workersOf(b);
    const entry = info.get(b.id);
    jobs += workers;
    if (entry.burning > 0) continue;
    if (hit.has(b.id)) {
      entry.problem = 'event';
      continue;
    }
    if (!entry.connected) continue;
    if (workers > 0 && !sharesNetwork(reach.get(b.id), inhabited)) {
      entry.problem = 'residents';
      continue;
    }
    entry.staff = Math.min(free, workers);
    free -= entry.staff;
    entry.efficiency = workers > 0 ? entry.staff / workers : 1;
    // Betriebe laufen auch schwach besetzt, nur langsamer.
    entry.active = Object.hasOwn(PRODUCTION, b.type)
      ? entry.staff > 0 : entry.efficiency >= RULES.minStaff;
    if (!entry.active) entry.problem = 'workers';
  }

  const countActive = (type) => list.filter((b) => b.type === type && info.get(b.id).active).length;
  const grainCapacity = RULES.granaryCapacity * countActive('granary');
  for (const b of list) {
    const entry = info.get(b.id);
    const recipe = PRODUCTION[b.type];
    if (!recipe || !entry.active) continue;
    if (stockOf(city, recipe.output) >= capacityOf(recipe.output, grainCapacity)) entry.problem = 'full';
    else if (recipe.input && stockOf(city, recipe.input) < recipe.inputAmount) entry.problem = 'input';
  }

  // Brunnenhäuser brauchen Wasser: über ein Aquädukt oder Kante an Kante mit einem Quellhaus.
  if (list.some((b) => b.type === 'fountain')) {
    const pipes = findNetworks(index, size, 'water');
    const springs = list.filter((b) => b.type === 'reservoir' && info.get(b.id).active);
    const fed = new Set(springs.flatMap((b) => [...networksAt(b, pipes, size)]));
    for (const b of list) {
      const entry = info.get(b.id);
      if (b.type !== 'fountain' || !entry.active) continue;
      if (sharesNetwork(networksAt(b, pipes, size), fed) || springs.some((spring) => touches(spring, b))) continue;
      entry.active = false;
      entry.problem = 'dry';
    }
  }

  for (const b of list) {
    const { service, extra, road } = BUILDINGS[b.type];
    if (!service || !info.get(b.id).active) continue;
    const rect = coverageRect(b.type, b.x, b.y);
    for (const other of buildingsIn(index, size, rect)) {
      if (isRoad(other.type) || (road && !sharesNetwork(reach.get(b.id), reach.get(other.id)))) continue;
      const { reachedBy } = info.get(other.id);
      reachedBy.add(service);
      if (extra) reachedBy.add(extra);
    }
  }
  // Gegen Feuer genügt bei Wasser der Umkreis, auch beim Brunnenhaus.
  const wells = list.filter((b) => BUILDINGS[b.type].service === 'water' && info.get(b.id).active)
    .map((b) => coverageRect(b.type, b.x, b.y));
  const active = Object.entries(paces).filter(([, pace]) => pace > 0);
  for (const b of list) {
    const entry = info.get(b.id);
    entry.guarded = entry.reachedBy.has('fire');
    if (entry.burning > 0 || entry.cracked > 0 || entry.sick > 0 || (b.type === 'house' && residentsOf(b) === 0)) continue;
    for (const [id, pace] of active) {
      const rate = rateOf(id, b);
      if (rate === 0) continue;
      const shielded = (service) => (id === 'fire' && service === 'water'
        ? wells.some((rect) => overlaps(rect, b)) : entry.reachedBy.has(service));
      entry.chances[id] = Math.min(1, Object.entries(HAZARDS[id].guards)
        .reduce((chance, [service, factor]) => chance * (shielded(service) ? factor : 1), rate * pace));
    }
    entry.fireChance = entry.chances.fire;
  }

  // Der Markt bringt Nahrung und Waren; ob genug da ist, folgt danach.
  const markets = new Set();
  for (const house of houses) {
    const entry = info.get(house.id);
    if (entry.burning > 0) continue;
    entry.taxed = entry.sick === 0 && entry.reachedBy.has('tax');
    if (entry.reachedBy.has('food')) markets.add(house.id);
    for (const service of entry.reachedBy) if (service !== 'food' && NEEDS.has(service)) entry.supplies.add(service);
  }

  const income = houses.reduce((sum, house) =>
    sum + (info.get(house.id).taxed ? residentsOf(house) * HOUSE_LEVELS[house.level].tax : 0), 0);
  const taxes = Math.round(income * ruleOf(city, 'taxes') * effectOf(events, 'taxes'));
  const defence = countSoldiers(city);
  const raidsOn = Boolean(RAID_PACE[ruleOf(city, 'raids')]);
  const running = city.buildings.reduce((sum, b) => sum + (isKnown(b) ? BUILDINGS[b.type].upkeep : 0), 0);
  const upkeep = Math.round(ruleOf(city, 'upkeep') * (running + (raidsOn ? defence * RAIDS.soldierPay : 0)));
  let balance = finite(city.money) + taxes - upkeep;

  // Das Monument nimmt sein Material zuerst, alles oder nichts: Die Häuser einer großen Stadt
  // verbrauchen sonst das ganze Lager, und der Bau käme nie voran.
  let construction = null;
  const site = list.find((b) => b.type === 'monument');
  if (site && info.get(site.id).active && !isFinished(site)) {
    const step = monumentStep(site);
    const enough = balance >= step.money
      && Object.entries(step.goods).every(([good, amount]) => stockOf(city, good) >= amount - EPS);
    if (enough) {
      construction = step;
      balance -= step.money;
    } else info.get(site.id).problem = 'input';
  }

  // Vorräte reichen in Baureihenfolge der Häuser, damit nicht alle gleichzeitig hungern.
  const consumption = { grain: 0, pottery: 0, oil: 0, wine: 0 };
  const appetite = ruleOf(city, 'appetite');
  const hand = (house, need, good, perResident) => {
    if (!markets.has(house.id) || !wantsOf(house).includes(need)) return;
    const amount = residentsOf(house) * perResident * appetite;
    const left = stockOf(city, good) - (construction?.goods[good] ?? 0) - consumption[good];
    if (left <= 0 || amount > left + EPS) return;
    consumption[good] += amount;
    info.get(house.id).supplies.add(need);
  };
  for (const house of houses) {
    hand(house, 'food', 'grain', RULES.grainPerResident);
    hand(house, 'goods', 'pottery', RULES.potteryPerResident);
    hand(house, 'oil', 'oil', RULES.oilPerResident);
    hand(house, 'wine', 'wine', RULES.winePerResident);
  }

  const trade = planTrade(city, {
    harbours: countActive('harbour'),
    granaries: list.filter((b) => b.type === 'granary').length,
    consumption, grainCapacity, balance,
    materials: construction?.goods ?? {},
    sellFactor: effectOf(events, 'trade'),
  });

  const { exposed, safeShare } = findExposed(city, index);
  const coming = raidsOn ? city.raids?.coming : null;
  const entry = coming ? findEntry(city, index, coming.from) : null;
  const raid = entry ? { ...coming, attack: attackOf(coming.strength, safeShare), entry } : null;

  const result = {
    population, workforce, jobs, employed: workforce - free,
    houses: perLevel, grainCapacity, consumption, construction,
    taxes, upkeep, trade, events, fires,
    farmFactor: effectOf(events, 'farm'),
    raid, defence, exposed,
    buildings: info,
  };
  const rankIndex = city.rank ?? 0;
  const next = rankIndex + 1 < RANKS.length ? rankIndex + 1 : null;
  result.rank = { index: rankIndex, next, goals: next === null ? [] : goalStatus({ goals: rankGoals(next, size) }, city, result) };
  return result;
}

const stockOf = (city, good) => Math.max(0, finite(city.stock[good]));
const capacityOf = (good, grainCapacity) => (good === 'grain' ? grainCapacity : RULES.goodsCapacity);

/**
 * Nächste Stufe eines Hauses und was dafür fehlt: { next, missing }.
 * next = Index in HOUSE_LEVELS oder null auf der höchsten Stufe (missing nennt
 * dann, was zum Halten fehlt). missing kann außer Versorgungen 'road' und
 * 'residents' (Haus noch nicht voll) enthalten.
 */
export function houseStatus(info, house) {
  const entry = info.buildings.get(house.id);
  const next = house.level < TOP_LEVEL ? house.level + 1 : null;
  if (!entry) return { next, missing: [] };
  const missing = wantsOf(house).filter((need) => !entry.supplies.has(need));
  if (!entry.connected) missing.unshift('road');
  if (next !== null && residentsOf(house) < HOUSE_LEVELS[house.level].capacity) missing.push('residents');
  return { next, missing };
}

// ---------------------------------------------------------------------------
// Monatsschritt

/** house.progress zählt bei Häusern die Monate mit Mangel. */
function updateHouse(city, house, entry, report) {
  const has = (need) => entry.supplies.has(need);
  const { needs, capacity } = HOUSE_LEVELS[house.level];
  const residents = residentsOf(house);
  const content = entry.connected && needs.every(has);
  const lacking = house.level > 0 && !content;
  house.progress = lacking ? Math.max(0, finite(house.progress)) + 1 : 0;

  if (house.progress > ruleOf(city, 'patience')) {
    house.level -= 1;
    house.progress = 0;
    report.downgraded.push(house.id);
  } else if (content && house.level < TOP_LEVEL && residents >= capacity && wantsOf(house).every(has)) {
    house.level += 1;
    report.upgraded.push(house.id);
  }

  const moved = entry.connected ? residents + ruleOf(city, 'growth') : residents - RULES.leaversPerMonth;
  house.residents = clamp(moved, 0, HOUSE_LEVELS[house.level].capacity);
}

function produce(city, b, info, report) {
  const entry = info.buildings.get(b.id);
  const recipe = PRODUCTION[b.type];
  if (!entry.active) return;
  const progress = clamp(finite(b.progress), 0, 1) + entry.efficiency / recipe.months;
  b.progress = Math.min(1, progress);
  if (progress < 1 - EPS) return;

  const room = capacityOf(recipe.output, info.grainCapacity) - stockOf(city, recipe.output);
  if (room <= 0) return;                       // wartet fertig auf Lagerplatz
  if (recipe.input) {
    if (stockOf(city, recipe.input) < recipe.inputAmount) return;
    city.stock[recipe.input] = stockOf(city, recipe.input) - recipe.inputAmount;
  }
  const amount = Math.min(room, recipe.amount * (b.type === 'farm' ? info.farmFactor : 1));
  city.stock[recipe.output] = stockOf(city, recipe.output) + amount;
  report.produced[recipe.output] += amount;
  b.progress = clamp(progress - 1, 0, 1);
}

/** Zufallszahl in [0, 1), allein aus Startwert, Monat und Zweck. */
function randomAt(city, purpose) {
  let h = (finite(city.seed) >>> 0) ^ Math.imul(city.month + 1, 0x9E3779B1) ^ Math.imul(purpose, 0x85EBCA6B);
  h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
  h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const RANDOM = Object.freeze({ pause: 1, type: 2, target: 3, raidPause: 4, raidStrength: 5, raidSide: 6 });
/** Für Gefahren: je Gebäude und Frage (0 bis 15) eine eigene Zahl, unabhängig von allen anderen Gebäuden. */
const ASK = Object.freeze({
  fire: Object.freeze({ start: 8, order: 9, spread: 10, neighbour: 11 }),
  collapse: Object.freeze({ start: 0, order: 1 }),
  plague: Object.freeze({ start: 2, order: 3, spread: 4, neighbour: 5 }),
  crime: Object.freeze({ start: 6, order: 7 }),
});
const chanceFor = (city, b, question) => randomAt(city, b.id * 16 + question);
const pick = (list, random) => list[Math.floor(random * list.length)];

/** Erreicht ein tätiger Dienst dieser Art das Gebäude (ohne Gebäude: gibt es ihn überhaupt)? */
function isGuarded(city, info, service, building = null) {
  return city.buildings.some((b) => {
    if (!isKnown(b) || BUILDINGS[b.type].service !== service) return false;
    if (!info.buildings.get(b.id)?.active) return false;
    return !building || overlaps(coverageRect(b.type, b.x, b.y), building);
  });
}

/** Ereignisse, die jetzt eintreten könnten: [{ type, victims }], victims nur bei Gebäudeschäden. */
function possibleEvents(city, info) {
  if (info.population === 0) return [];
  const running = city.events.map((e) => EVENTS[e.type]);
  const hasActive = (type) => city.buildings.some((b) => b.type === type && info.buildings.get(b.id).active);
  const list = [];
  for (const [type, def] of Object.entries(EVENTS)) {
    // Zwei Ereignisse mit derselben Wirkung (Dürre und reiche Ernte) höben sich auf.
    const clash = running.some((other) => other === def
      || Object.keys(def.effect).some((key) => Object.hasOwn(other.effect, key)));
    // Dann gibt es echte Brände und Seuchen, siehe updateHazards().
    if ((type === 'fire' && paceOf(city, 'fire') > 0) || (type === 'fever' && paceOf(city, 'plague') > 0)) continue;
    if (clash || (def.requires && !hasActive(def.requires))) continue;
    if (def.effect.farm && !hasActive('farm')) continue;
    if (def.targets) {
      const victims = city.buildings.filter((b) => def.targets.includes(b.type)
        && !(def.guard && isGuarded(city, info, def.guard, b))
        && !(type === 'fire' && info.buildings.get(b.id).guarded));
      if (victims.length) list.push({ type, victims });
    } else if (!def.guard || !isGuarded(city, info, def.guard)) {
      list.push({ type, victims: null });
    }
  }
  return list;
}

/** Beendet abgelaufene Ereignisse und löst fällige neue aus. city.month ist schon weitergezählt. */
function updateEvents(city, info, report) {
  const running = activeEvents(city);
  for (const e of city.events ?? []) {
    if (!running.includes(e)) report.ended.push({ type: e.type, target: e.target });
  }
  city.events = running;

  const pace = EVENT_PACE[ruleOf(city, 'events')];
  if (!pace) {
    city.nextEvent = 0;                        // wird beim Einschalten neu ausgelost
    return;
  }
  const [min, max] = pace;
  const schedule = () => {
    city.nextEvent = city.month + min + Math.floor(randomAt(city, RANDOM.pause) * (max - min + 1));
  };
  // Noch offen, oder der Regler wurde auf häufigere Ereignisse gestellt.
  if (!(city.nextEvent > 0) || city.nextEvent > city.month + max) {
    schedule();
    return;
  }
  if (city.nextEvent > city.month) return;
  schedule();
  const event = pick(possibleEvents(city, info), randomAt(city, RANDOM.type));
  if (!event) return;

  const { months, effect } = EVENTS[event.type];
  const target = event.victims ? pick(event.victims, randomAt(city, RANDOM.target)).id : null;
  const money = Math.round((effect.gift ?? 0) * info.population);
  city.money = clampMoney(city.money + money);
  if (months > 0) city.events.push({ type: event.type, until: city.month + months, target });
  report.started.push({ type: event.type, target, money });
}

const note = ({ id, type, x, y }) => ({ id, type, x, y });

/**
 * Brand, Einsturz, Seuche, Diebstahl: je Gefahr erst die laufenden Schäden, dann neue. info ist
 * der Stand vor dem Monatsschritt; was erst jetzt beginnt oder übergreift, zählt ab dem Folgemonat.
 */
function updateHazards(city, info, report) {
  const isOn = (id) => paceOf(city, id) > 0;
  for (const [id, { field }] of Object.entries(HAZARDS)) {
    if (field && !isOn(id)) for (const b of city.buildings) if (b[field] > 0) b[field] = 0;
  }
  if (isOn('fire')) {
    updateFires(city, info, report);
    startHazard(city, info, 'fire', (b) => ignite(city, b) && report.ignited.push(note(b)));
  }
  if (isOn('collapse')) {
    updateCracks(city, info, report);
    startHazard(city, info, 'collapse', (b) => afflict(city, b, 'collapse') && report.cracked.push(note(b)));
  }
  if (isOn('plague')) {
    updatePlague(city, info, report);
    startHazard(city, info, 'plague', (b) => afflict(city, b, 'plague') && report.sickened.push(note(b)));
  }
  if (isOn('crime')) startHazard(city, info, 'crime', (b) => rob(city, b, report));
}

const damagedBy = (city, info, field) =>
  city.buildings.filter((b) => b[field] > 0 && info.buildings.get(b.id)?.[field] > 0);

/** Lässt neue Fälle beginnen: höchstens maxStarts, bei mehreren Treffern entscheidet der Zufall. */
function startHazard(city, info, id, begin) {
  const { graceMonths, maxStarts } = HAZARDS[id];
  if (city.month < graceMonths) return;
  city.buildings
    .filter((b) => isVulnerable(id, b) && chanceFor(city, b, ASK[id].start) < (info.buildings.get(b.id)?.chances[id] ?? 0))
    .sort((a, b) => chanceFor(city, a, ASK[id].order) - chanceFor(city, b, ASK[id].order))
    .slice(0, maxStarts)
    .forEach(begin);
}

/** Springt vielleicht auf ein angrenzendes, unversehrtes Gebäude über, das `isShielded` nicht ausnimmt. */
function spreadHazard(city, source, id, begin, isShielded = () => false) {
  if (chanceFor(city, source, ASK[id].spread) >= HAZARDS[id].spread) return;
  const near = city.buildings.filter((b) => isVulnerable(id, b) && touches(source, b) && !isShielded(b));
  if (near.length) begin(pick(near, chanceFor(city, source, ASK[id].neighbour)));
}

function updateFires(city, info, report) {
  for (const b of damagedBy(city, info, 'burning')) {
    if (info.buildings.get(b.id).guarded) {
      b.burning = 0;
      report.extinguished.push(note(b));
      continue;
    }
    spreadHazard(city, b, 'fire', (other) => ignite(city, other) && report.ignited.push(note(other)));
    b.burning += 1;
    if (b.burning > HAZARDS.fire.burnMonths && burnDown(city, b)) report.burned.push(note(b));
  }
}

function updateCracks(city, info, report) {
  for (const b of damagedBy(city, info, 'cracked')) {
    if (info.buildings.get(b.id).reachedBy.has('repair')) {
      b.cracked = 0;
      report.repaired.push(note(b));
      continue;
    }
    b.cracked += 1;
    if (b.cracked > HAZARDS.collapse.months && collapse(city, b)) report.collapsed.push(note(b));
  }
}

function updatePlague(city, info, report) {
  const { months, monthsWithDoctor, lost } = HAZARDS.plague;
  const isTreated = (b) => {
    const reachedBy = info.buildings.get(b.id)?.reachedBy;
    return Boolean(reachedBy?.has('doctor') || reachedBy?.has('hospital'));
  };
  for (const b of damagedBy(city, info, 'sick')) {
    const { reachedBy } = info.buildings.get(b.id);
    if (!reachedBy.has('hospital')) {
      b.residents = Math.max(1, residentsOf(b) - lost);
      if (!reachedBy.has('doctor')) {
        spreadHazard(city, b, 'plague',
          (other) => afflict(city, other, 'plague') && report.sickened.push(note(other)), isTreated);
      }
      b.sick += 1;
      if (b.sick <= (reachedBy.has('doctor') ? monthsWithDoctor : months)) continue;
    }
    b.sick = 0;
    report.healed.push(note(b));
  }
}

function rob(city, b, report) {
  const { share, max } = HAZARDS.crime.loot;
  const money = Math.floor(Math.min(Math.max(0, finite(city.money)) * share, max));
  if (money <= 0) return;
  city.money -= money;
  report.robbed.push({ id: b.id, money });
}

/** Plant, kündigt an und führt Überfälle aus. city.month ist schon weitergezählt. */
function updateRaids(city, info, report) {
  const { raids } = city;
  const pace = RAID_PACE[ruleOf(city, 'raids')];
  if (!pace) {
    raids.next = 0;                            // wird beim Einschalten neu ausgelost
    raids.coming = null;
    return;
  }
  const [min, max] = pace;
  const { graceMonths, minPopulation, warnMonths, strength } = RAIDS;
  const schedule = () => {
    const pause = min + Math.floor(randomAt(city, RANDOM.raidPause) * (max - min + 1));
    raids.next = Math.max(graceMonths, city.month + pause);
  };
  if (raids.coming) {
    if (raids.coming.arrives > city.month) return;
    report.raid = fight(city, raids.coming);
    raids.coming = null;
    schedule();
    return;
  }
  // Noch offen, oder der Regler wurde auf häufigere Überfälle gestellt.
  if (!(raids.next > 0) || raids.next > Math.max(graceMonths, city.month + max)) {
    schedule();
    return;
  }
  if (raids.next > city.month) return;
  const index = createIndex(city);
  const sides = RAIDS.sides.filter((side) =>
    edgeCells(city.map.size, side).some(([x, y]) => isPassable(city, index, x, y)));
  if (info.population < minPopulation || sides.length === 0) {
    schedule();
    return;
  }
  const luck = 1 + strength.spread * (2 * randomAt(city, RANDOM.raidStrength) - 1);
  raids.coming = {
    from: pick(sides, randomAt(city, RANDOM.raidSide)),
    arrives: city.month + warnMonths,
    strength: Math.min(strength.max, Math.round((strength.base + info.population * strength.perResident) * luck)),
  };
  report.raidWarning = { ...raids.coming };
}

/** Soldaten fallen einzeln, jeweils in der vollsten Kaserne, bei Gleichstand der mit kleinerer id. */
function loseSoldiers(city, count) {
  const barracks = city.buildings.filter((b) => isKnown(b) && soldiersOf(b) > 0);
  for (let i = 0; i < count; i++) {
    barracks.sort((a, b) => b.residents - a.residents || a.id - b.id)[0].residents -= 1;
  }
}

/** Verschont: Einmalige Bauten und das Forum, ohne das eine Stadt nicht mehr zu Geld käme. */
const SPARED = ['forum', 'senate', 'monument'];

/** Der Überfall trifft ein. Rückgabe für report.raid, null ohne Einfallsort. */
function fight(city, { from, strength }) {
  const index = createIndex(city);
  const entry = findEntry(city, index, from);
  if (!entry) return null;
  const { exposed, safeShare } = findExposed(city, index);
  const attack = attackOf(strength, safeShare);
  const defence = countSoldiers(city);
  const won = defence >= attack;
  const soldiersLost = Math.ceil(defence * (won ? RAIDS.losses.won : RAIDS.losses.lost) - EPS);
  loseSoldiers(city, soldiersLost);
  const result = { from, entry, attack, defence, won, soldiersLost, loot: 0, destroyed: [] };
  if (won) {
    city.raids.repelled += 1;
    return result;
  }

  const { share, perStrength } = RAIDS.loot;
  result.loot = Math.floor(Math.min(Math.max(0, finite(city.money)) * share, attack * perStrength));
  city.money -= result.loot;
  const count = Math.min(RAIDS.maxDestroyed, Math.ceil((attack - defence) / RAIDS.perBuilding));
  const steps = (b) => {
    const last = BUILDINGS[b.type].size - 1;
    return Math.max(b.x - entry.x, 0, entry.x - b.x - last) + Math.max(b.y - entry.y, 0, entry.y - b.y - last);
  };
  const targets = city.buildings.filter((b) => isKnown(b) && (exposed.size > 0
    ? exposed.has(b.id) && !SPARED.includes(b.type) : BUILDINGS[b.type].blocks));
  for (const b of targets.sort((a, c) => steps(a) - steps(c) || a.id - c.id).slice(0, count)) {
    if (collapse(city, b)) result.destroyed.push(note(b));
  }
  return result;
}

/** Ein Rang je Monat, solange ein Senat tätig ist; Bedingungen nach dem Stand vor dem Monatsschritt. */
function updateRank(city, info, report) {
  const { next, goals } = info.rank;
  const hasSenate = city.buildings.some((b) => b.type === 'senate' && info.buildings.get(b.id).active);
  if (next === null || !hasSenate || !goals.every((goal) => goal.done)) return;
  city.rank = next;
  city.money = clampMoney(city.money + RANKS[next].gift);
  report.promoted = next;
}

/** Schließt den bezahlten Bauschritt am Monument ab. */
function buildMonument(b, { step, months }, report) {
  b.progress = step / months;
  if (step < months) return;
  b.level += 1;
  b.progress = 0;
  report.stageDone = b.level;
}

/**
 * Rechnet genau einen Monat. Rückgabe:
 * { month, taxes, upkeep, consumed: {Ware: Menge}, produced: {Ware: Menge},
 *   trade: wie in analyze(), upgraded: [id], downgraded: [id],
 *   started: [{ type, target, money }], ended: [{ type, target }],
 *   ignited, extinguished, burned, cracked, repaired, collapsed, sickened, healed:
 *     je [{ id, type, x, y }],
 *   robbed: [{ id, money }],
 *   construction: wie in analyze(),
 *   raidWarning: null | { from, arrives, strength },
 *   raid: null | { from, entry, attack, defence, won, soldiersLost, loot, destroyed: [{ id, type, x, y }] },
 *   promoted: null | neuer Rang (Index in RANKS), stageDone: null | fertige Abschnitte des Monuments }
 * started/ended sind Ereignisse; money ist ein einmaliges Geschenk (sonst 0),
 * target die id des getroffenen Gebäudes oder null. ignited und sickened
 * enthalten auch Übergegriffenes; nach burned, collapsed und destroyed stehen dort Trümmer, das
 * Gebäude selbst gibt es nicht mehr.
 */
export function stepMonth(city) {
  const info = analyze(city);
  const report = {
    month: city.month + 1,
    taxes: info.taxes,
    upkeep: info.upkeep,
    consumed: info.consumption,
    produced: Object.fromEntries(Object.keys(GOODS).map((good) => [good, 0])),
    trade: info.trade,
    upgraded: [],
    downgraded: [],
    started: [],
    ended: [],
    ignited: [],
    extinguished: [],
    burned: [],
    cracked: [],
    repaired: [],
    collapsed: [],
    sickened: [],
    healed: [],
    robbed: [],
    construction: info.construction,
    raidWarning: null,
    raid: null,
    promoted: null,
    stageDone: null,
  };
  for (const [good, amount] of Object.entries(info.consumption)) {
    city.stock[good] = Math.max(0, stockOf(city, good) - amount);
  }
  for (const [good, amount] of Object.entries(info.construction?.goods ?? {})) {
    city.stock[good] = Math.max(0, stockOf(city, good) - amount);
  }
  for (const [good, amount] of Object.entries(info.trade.amounts)) {
    city.stock[good] = Math.max(0, stockOf(city, good) + amount);
  }
  city.money = clampMoney(finite(city.money) + info.taxes - info.upkeep
    + info.trade.income - info.trade.cost - (info.construction?.money ?? 0));
  const trains = Boolean(RAID_PACE[ruleOf(city, 'raids')]);
  for (const b of city.buildings) {
    const entry = info.buildings.get(b.id);
    if (!entry || entry.burning > 0 || entry.sick > 0) continue;
    if (b.type === 'house') updateHouse(city, b, entry, report);
    else if (Object.hasOwn(PRODUCTION, b.type)) produce(city, b, info, report);
    else if (b.type === 'monument' && info.construction) buildMonument(b, info.construction, report);
    else if (BUILDINGS[b.type].garrison > 0 && trains && entry.active) {
      b.residents = Math.min(BUILDINGS[b.type].garrison, residentsOf(b) + RAIDS.recruits);
    }
  }
  city.month += 1;
  updateEvents(city, info, report);
  updateHazards(city, info, report);
  updateRaids(city, info, report);
  updateRank(city, info, report);
  return report;
}

/**
 * Lässt die Zeit laufen: dt Sekunden × state.speed. Ohne offene Stadt oder bei
 * Pause geschieht nichts. Rückgabe: Berichte der abgeschlossenen Monate.
 */
export function advance(state, dt) {
  const { city } = state;
  const reports = [];
  const speed = Math.max(0, finite(state.speed));
  if (!city || speed === 0 || !(dt > 0)) return reports;
  city.monthProgress = Math.max(0, finite(city.monthProgress))
    + Math.min(MAX_FRAME_DT, dt) * Math.min(speed, Math.max(...TIME.speeds)) / TIME.secondsPerMonth;
  while (city.monthProgress >= 1 - EPS) {
    city.monthProgress = Math.max(0, city.monthProgress - 1);
    reports.push(stepMonth(city));
  }
  return reports;
}
