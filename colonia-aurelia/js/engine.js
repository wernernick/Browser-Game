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
//   Häuser, Produktion, dann Ereignisse, dann Brände. analyze() zeigt genau das, was der nächste
//   Monat verwendet.
// - Anschluss = eine Straße grenzt an eine Kante des Gebäudes. Zusammenhängende
//   Straßen bilden ein Netz; Dienste mit Straßenpflicht erreichen nur Häuser am
//   selben Netz. Betriebe brauchen ein bewohntes Haus am selben Netz.
// - Umkreis: Felder in jede Richtung ab dem Rand des Gebäudes (Quadrat).
// - Arbeiter und Lager gelten für die ganze Stadt.
// - city.settings (Regler) gelten sofort, auch mitten im Spiel.
// - Brände (nur mit dem Regler „Gefahren“): Eine tätige Feuerwache am selben Straßennetz
//   verhütet und löscht sie im Umkreis; sonst wird das Gebäude nach HAZARDS.fire.burnMonths
//   Monaten zur Ruine. Brennende Gebäude stehen still, ihre Bewohner arbeiten nicht.
// - Der Zufall von Ereignissen und Bränden hängt nur von city.seed, Monat und Gebäude-id
//   ab: Speichern und Laden ändert den Verlauf nicht.
// - Das Gelände spielt hier keine Rolle; es wird nur beim Bauen geprüft.

import {
  ECONOMY, TIME, BUILDINGS, HOUSE_LEVELS, GOODS, PRODUCTION, RULES,
  TRADE, SETTINGS, EVENTS, EVENT_PACE, HAZARDS, HAZARD_PACE,
} from './config.js';
import { burnDown, ignite } from './state.js';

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

/** Nummeriert zusammenhängende Straßen: Feld -> Netznummer, 0 = keine Straße. */
function findNetworks(index, size) {
  const networks = new Uint16Array(size * size);
  let count = 0;
  for (let start = 0; start < index.length; start++) {
    if (index[start]?.type !== 'road' || networks[start]) continue;
    networks[start] = ++count;
    const queue = [start];
    while (queue.length) {
      const cell = queue.pop();
      const x = cell % size;
      const y = Math.floor(cell / size);
      for (const [dx, dy] of SIDES) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) continue;
        const next = (y + dy) * size + x + dx;
        if (index[next]?.type !== 'road' || networks[next]) continue;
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

const sharesNetwork = (a, b) => {
  for (const n of a) if (b.has(n)) return true;
  return false;
};

/**
 * Welche Gebäude ein tätiger Dienst erreicht, für die eingefärbte Karte: Set der ids.
 * Gleiche Regel wie in analyze(): Umkreis und, falls der Dienst eine Straße braucht,
 * dasselbe Straßennetz. info = analyze(city).
 */
export function serviceReach(city, info, service) {
  const { size } = city.map;
  const networks = findNetworks(createIndex(city), size);
  const list = city.buildings.filter((b) => isKnown(b) && b.type !== 'road');
  const near = new Map(list.map((b) => [b.id, networksAt(b, networks, size)]));
  const reached = new Set();
  for (const b of list) {
    const def = BUILDINGS[b.type];
    if (def.service !== service || !info.buildings.get(b.id)?.active) continue;
    const rect = coverageRect(b.type, b.x, b.y);
    for (const other of list) {
      if (overlaps(rect, other) && (!def.road || sharesNetwork(near.get(b.id), near.get(other.id)))) reached.add(other.id);
    }
  }
  return reached;
}

/** Chance auf einen Brand je Monat, ohne Regler und Schutz. */
const fireRate = (b) => {
  const { rates } = HAZARDS.fire;
  if (!Object.hasOwn(rates, b.type)) return 0;
  return b.type === 'house' ? rates.house[Math.min(rates.house.length - 1, b.level)] : rates[b.type];
};

/** Kann gerade Feuer fangen: brennbar, brennt noch nicht, kein leerer Wohnplatz (wie ignite()). */
const canIgnite = (b) => isKnown(b) && Object.hasOwn(HAZARDS.fire.rates, b.type)
  && !(b.burning > 0) && (b.type !== 'house' || residentsOf(b) > 0);

/** Gemeinsame Kante, nicht über Eck. */
const touches = (a, b) => {
  const [m, n] = [BUILDINGS[a.type].size, BUILDINGS[b.type].size];
  const [dx, dy] = [Math.max(b.x - a.x - m, a.x - b.x - n), Math.max(b.y - a.y - m, a.y - b.y - n)];
  return (dx === 0 && dy < 0) || (dy === 0 && dx < 0);
};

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
function planTrade(city, { harbours, consumption, granaries, grainCapacity, balance, sellFactor }) {
  const trade = { harbours, income: 0, cost: 0, amounts: {} };
  const limit = harbours * TRADE.amount;
  const goods = Object.keys(GOODS);
  const left = (good) => stockOf(city, good) - (consumption[good] ?? 0);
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

/**
 * Wertet die Stadt aus, ohne sie zu ändern.
 * {
 *   population, workforce, jobs, employed,
 *   houses: [Anzahl je Stufe],
 *   grainCapacity,
 *   consumption: { grain, pottery },   // im nächsten Monat
 *   taxes, upkeep,                     // im nächsten Monat
 *   trade: { harbours, income, cost, amounts },  // im nächsten Monat, siehe planTrade()
 *   events: [{ type, until, target }], // laufende Ereignisse, nur gültige
 *   farmFactor,                        // Ernte durch Ereignisse, 1 = normal
 *   fires,                             // Zahl der brennenden Gebäude
 *   buildings: Map id -> { connected, staff, efficiency, active, problem, supplies, taxed,
 *                          burning, guarded, fireChance }
 * }
 * burning: Monate, die es schon brennt, 0 = nicht. guarded: eine Feuerwache erreicht es.
 * fireChance: Chance auf einen Brand je Monat, für Karte und Berater schon in der Schonzeit
 *   (graceMonths) angegeben; 0 bei Gefahren „aus“, leeren Wohnplätzen und brennenden Gebäuden.
 * problem: null | 'fire' (brennt) | 'event' (durch ein Ereignis lahmgelegt) | 'road' (kein Straßenanschluss) | 'residents' (kein bewohntes Haus am
 *   Straßennetz) | 'workers' (zu wenig Arbeiter) | 'input' (Material fehlt) | 'full' (Lager voll
 *   bzw. kein besetzter Speicher). supplies: Set der Versorgungen, nur bei Häusern.
 */
export function analyze(city) {
  const { size } = city.map;
  const networks = findNetworks(createIndex(city), size);
  const list = city.buildings.filter((b) => isKnown(b) && b.type !== 'road');
  const houses = list.filter((b) => b.type === 'house');
  const events = activeEvents(city);
  const hit = new Set(events.map((e) => e.target).filter((id) => id !== null));
  const info = new Map();
  const reach = new Map();
  const inhabited = new Set();
  const perLevel = HOUSE_LEVELS.map(() => 0);
  const pace = HAZARD_PACE[ruleOf(city, 'hazards')] ?? 0;
  let population = 0;
  let idle = 0;                                // Bewohner brennender Häuser
  let fires = 0;

  for (const b of list) {
    const near = networksAt(b, networks, size);
    const connected = !BUILDINGS[b.type].road || near.size > 0;
    const burning = pace > 0 ? Math.max(0, finite(b.burning)) : 0;
    if (burning > 0) fires += 1;
    reach.set(b.id, near);
    info.set(b.id, {
      connected, staff: 0, efficiency: 0, active: false,
      problem: connected ? null : 'road', supplies: new Set(), taxed: false,
      burning, guarded: false, fireChance: 0,
    });
    if (burning > 0) info.get(b.id).problem = 'fire';
    if (b.type !== 'house') continue;
    perLevel[b.level] += 1;
    population += residentsOf(b);
    if (burning > 0) idle += residentsOf(b);
    else if (residentsOf(b) > 0) for (const n of near) inhabited.add(n);
  }

  // Arbeiter nach Rangfolge verteilen, innerhalb eines Typs in Baureihenfolge.
  const workforce = Math.floor((population - idle) * RULES.workforceShare * effectOf(events, 'workforce') + EPS);
  const rank = (b) => (RULES.workPriority.includes(b.type)
    ? RULES.workPriority.indexOf(b.type) : RULES.workPriority.length);
  let free = workforce;
  let jobs = 0;
  for (const b of list.filter((v) => v.type !== 'house').sort((a, c) => rank(a) - rank(c))) {
    const { workers } = BUILDINGS[b.type];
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

  for (const b of list) {
    if (BUILDINGS[b.type].service !== 'fire' || !info.get(b.id).active) continue;
    const rect = coverageRect(b.type, b.x, b.y);
    for (const other of list) {
      if (overlaps(rect, other) && sharesNetwork(reach.get(b.id), reach.get(other.id))) info.get(other.id).guarded = true;
    }
  }
  if (pace > 0) {
    const { guards } = HAZARDS.fire;
    const wells = list.filter((b) => BUILDINGS[b.type].service === 'water' && info.get(b.id).active)
      .map((b) => coverageRect(b.type, b.x, b.y));
    for (const b of list) {
      const entry = info.get(b.id);
      if (!canIgnite(b)) continue;
      entry.fireChance = Math.min(1, fireRate(b) * pace * (entry.guarded ? guards.fire : 1)
        * (wells.some((rect) => overlaps(rect, b)) ? guards.water : 1));
    }
  }

  // Umkreis-Dienste. Der Markt bringt Nahrung und Waren; ob genug da ist, folgt danach.
  const markets = new Set();
  for (const b of list) {
    const { service, road } = BUILDINGS[b.type];
    if (!service || service === 'fire' || !info.get(b.id).active) continue;
    const rect = coverageRect(b.type, b.x, b.y);
    for (const house of houses) {
      if (info.get(house.id).burning > 0 || !overlaps(rect, house)) continue;
      if (road && !sharesNetwork(reach.get(b.id), reach.get(house.id))) continue;
      const entry = info.get(house.id);
      if (service === 'tax') entry.taxed = true;
      else if (service === 'food') markets.add(house.id);
      else entry.supplies.add(service);
    }
  }

  // Vorräte reichen in Baureihenfolge der Häuser, damit nicht alle gleichzeitig hungern.
  const consumption = { grain: 0, pottery: 0 };
  const appetite = ruleOf(city, 'appetite');
  const hand = (house, need, good, perResident) => {
    if (!markets.has(house.id) || !wantsOf(house).includes(need)) return;
    const amount = residentsOf(house) * perResident * appetite;
    const left = stockOf(city, good) - consumption[good];
    if (left <= 0 || amount > left + EPS) return;
    consumption[good] += amount;
    info.get(house.id).supplies.add(need);
  };
  let income = 0;
  for (const house of houses) {
    hand(house, 'food', 'grain', RULES.grainPerResident);
    hand(house, 'goods', 'pottery', RULES.potteryPerResident);
    if (info.get(house.id).taxed) income += residentsOf(house) * HOUSE_LEVELS[house.level].tax;
  }

  const taxes = Math.round(income * ruleOf(city, 'taxes') * effectOf(events, 'taxes'));
  const upkeep = Math.round(ruleOf(city, 'upkeep')
    * city.buildings.reduce((sum, b) => sum + (isKnown(b) ? BUILDINGS[b.type].upkeep : 0), 0));
  const trade = planTrade(city, {
    harbours: countActive('harbour'),
    granaries: list.filter((b) => b.type === 'granary').length,
    consumption, grainCapacity,
    balance: finite(city.money) + taxes - upkeep,
    sellFactor: effectOf(events, 'trade'),
  });

  return {
    population, workforce, jobs, employed: workforce - free,
    houses: perLevel, grainCapacity, consumption,
    taxes, upkeep, trade, events, fires,
    farmFactor: effectOf(events, 'farm'),
    buildings: info,
  };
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
const RANDOM = Object.freeze({ pause: 1, type: 2, target: 3 });
/** Für Brände: je Gebäude und Frage eine eigene Zahl, unabhängig von allen anderen Gebäuden. */
const FIRE = Object.freeze({ start: 8, order: 9, spread: 10, neighbour: 11 });
const fireRandom = (city, b, question) => randomAt(city, b.id * 16 + question);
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
  const hazards = HAZARD_PACE[ruleOf(city, 'hazards')] > 0;
  const list = [];
  for (const [type, def] of Object.entries(EVENTS)) {
    // Zwei Ereignisse mit derselben Wirkung (Dürre und reiche Ernte) höben sich auf.
    const clash = running.some((other) => other === def
      || Object.keys(def.effect).some((key) => Object.hasOwn(other.effect, key)));
    if (type === 'fire' && hazards) continue;    // dann brennt es wirklich, siehe updateFires()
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

/** Löschen, Übergreifen, Abbrennen, dann neue Brände. info ist der Stand vor dem Monatsschritt. */
function updateFires(city, info, report) {
  if (!(HAZARD_PACE[ruleOf(city, 'hazards')] > 0)) {
    for (const b of city.buildings) if (b.burning > 0) b.burning = 0;
    return;
  }
  const { spread, burnMonths, graceMonths, maxStarts } = HAZARDS.fire;
  const note = ({ id, type, x, y }) => ({ id, type, x, y });
  const start = (b) => {
    if (ignite(city, b)) report.ignited.push(note(b));
  };

  // Nur was schon zu Monatsbeginn brannte; Übergegriffenes zählt erst ab dem Folgemonat.
  for (const b of city.buildings.filter((v) => info.buildings.get(v.id)?.burning > 0)) {
    if (info.buildings.get(b.id).guarded) {
      b.burning = 0;
      report.extinguished.push(note(b));
      continue;
    }
    if (fireRandom(city, b, FIRE.spread) < spread) {
      const near = city.buildings.filter((v) => canIgnite(v) && touches(b, v));
      if (near.length) start(pick(near, fireRandom(city, b, FIRE.neighbour)));
    }
    b.burning += 1;
    if (b.burning > burnMonths && burnDown(city, b)) report.burned.push(note(b));
  }

  if (city.month < graceMonths) return;
  city.buildings
    .filter((b) => canIgnite(b) && fireRandom(city, b, FIRE.start) < (info.buildings.get(b.id)?.fireChance ?? 0))
    .sort((a, b) => fireRandom(city, a, FIRE.order) - fireRandom(city, b, FIRE.order))
    .slice(0, maxStarts)
    .forEach(start);
}

/**
 * Rechnet genau einen Monat. Rückgabe:
 * { month, taxes, upkeep, consumed: {grain, pottery}, produced: {Ware: Menge},
 *   trade: wie in analyze(), upgraded: [id], downgraded: [id],
 *   started: [{ type, target, money }], ended: [{ type, target }],
 *   ignited, extinguished, burned: je [{ id, type, x, y }] }
 * started/ended sind Ereignisse; money ist ein einmaliges Geschenk (sonst 0),
 * target die id des getroffenen Gebäudes oder null. ignited enthält auch übergegriffene
 * Brände; nach burned steht dort eine Ruine, das Gebäude selbst gibt es nicht mehr.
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
  };
  for (const [good, amount] of Object.entries(info.consumption)) {
    city.stock[good] = Math.max(0, stockOf(city, good) - amount);
  }
  for (const [good, amount] of Object.entries(info.trade.amounts)) {
    city.stock[good] = Math.max(0, stockOf(city, good) + amount);
  }
  city.money = clampMoney(finite(city.money) + info.taxes - info.upkeep
    + info.trade.income - info.trade.cost);
  for (const b of city.buildings) {
    if (info.buildings.get(b.id)?.burning > 0) continue;
    if (b.type === 'house') updateHouse(city, b, info.buildings.get(b.id), report);
    else if (Object.hasOwn(PRODUCTION, b.type)) {
      produce(city, b, info, report);
    }
  }
  city.month += 1;
  updateEvents(city, info, report);
  updateFires(city, info, report);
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
