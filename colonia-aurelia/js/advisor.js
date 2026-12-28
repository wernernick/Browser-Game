// Colonia Aurelia – Berater: genau ein nächster Rat, das Wichtigste zuerst.
// Reine Funktion, kein DOM, nichts wird gespeichert. Die geführte erste Mission
// ergibt sich allein aus dem Zustand der Stadt.
//
// advice(city, info, level) -> { id, text, tool?, building? }
//   info = analyze(city), level = Mission oder freies Spiel aus levels.js.
//   id: bleibt gleich, solange der Rat derselbe ist (z. B. nur bei Wechsel einblenden).
//   tool: passendes Werkzeug (Gebäudetyp), building: id eines Gebäudes zum Hinspringen.
//   Ist ein Bau zu teuer, heißt der Rat 'save' und hat kein tool.

import {
  TERRAIN, BUILDINGS, HAZARDS, HOUSE_LEVELS, PRODUCTION, RULES, SETTINGS, TRADE,
} from './config.js';
import { houseStatus, createIndex, coverageRect } from './engine.js';
import { goalStatus } from './levels.js';

const TOP_LEVEL = HOUSE_LEVELS.length - 1;
const FIRST_HOUSES = 8;          // so viele Wohnplätze, bevor Betriebe sinnvoll sind
const DEFAULT_LEVEL = 3;         // Stadthaus: trägt sich über Steuern, wenn kein Ziel mehr verlangt
const DEBT_MONTHS = 6;           // so weit voraus warnt der Berater vor leerer Kasse
const TIGHT_SPOTS = 6;           // so wenige freie Wohnplätze gelten als zugebaut
const FIRE_WARNING = 4;          // so viele Monate vor dem ersten möglichen Brand warnt er
const SAVE_MONTHS = 4;           // so lange spart er höchstens auf eine Feuerwache
const FIRST_WATCH = 6;           // so viele gefährdete Gebäude rechtfertigen die erste Feuerwache ...
const NEXT_WATCH = 10;           // ... und jede weitere

/** Was bei Schulden zuerst weicht: [Gebäude, so viele bleiben stehen]. */
const CUTS = [['theatre', 0], ['baths', 0], ['temple', 0], ['firehouse', 0], ['harbour', 1], ['granary', 1], ['market', 1], ['pottery', 0], ['claypit', 0]];

const FAR_MARKET = 'Dieses Viertel liegt zu weit vom Markt. Baue einen weiteren.';

/** Dienste, die ein einzelnes Gebäude im Umkreis erfüllt. */
const SERVICE_ADVICE = {
  water:   ['well', 'Hier fehlt Wasser. Setze einen Brunnen in die Nähe der Häuser.'],
  faith:   ['temple', 'Die Bürger wünschen sich einen Tempel in der Nähe.'],
  beauty:  ['garden', 'Ein Garten nebenan macht dieses Viertel schöner.'],
  bath:    ['baths', 'Eine Therme in der Nähe lässt Villen weiter aufsteigen.'],
  culture: ['theatre', 'Ein Theater in der Nähe fehlt noch zum Palast.'],
};

/**
 * Findet, wo noch gebaut werden kann. Das Geld zählt nicht. Plätze mit Straßenpflicht
 * müssen über freie Felder mit dem Straßennetz zu verbinden sein.
 * near: nur Plätze, von denen aus der Dienst dieses Haus erreicht.
 */
function spotFinder(city) {
  const { size, terrain } = city.map;
  const index = createIndex(city);
  const id = (x, y) => (x >= 0 && y >= 0 && x < size && y < size ? TERRAIN[terrain[y * size + x]].id : null);
  const reachable = new Set();
  index.forEach((b, cell) => { if (b?.type === 'road') reachable.add(cell); });
  for (const cell of reachable) {              // wächst während der Schleife
    const x = cell % size;
    const y = Math.floor(cell / size);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const next = ny * size + nx;
      if (!index[next] && BUILDINGS.road.on.includes(id(nx, ny))) reachable.add(next);
    }
  }
  /** Häuser, die einem Bau hier im Weg stehen ([] = frei), oder null, wenn er nie passt. */
  const blockers = (def, x, y) => {
    const found = new Set();
    let shore = !def.nextTo;
    let access = !def.road;
    for (let cy = y; cy < y + def.size; cy++) {
      for (let cx = x; cx < x + def.size; cx++) {
        const there = index[cy * size + cx];
        if ((there && there.type !== 'house') || !def.on.includes(id(cx, cy))) return null;
        if (there) found.add(there);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (nx >= x && ny >= y && nx < x + def.size && ny < y + def.size) continue;
          const ground = id(nx, ny);
          if (ground === null) continue;
          shore ||= ground === def.nextTo;
          access ||= reachable.has(ny * size + nx);
        }
      }
    }
    return shore && access ? [...found] : null;
  };
  /** Gibt es wenigstens `least` freie Plätze? */
  const hasSpot = (type, near = null, least = 1) => {
    let found = 0;
    const def = BUILDINGS[type];
    const from = (v) => (near ? Math.max(0, v - def.radius - def.size + 1) : 0);
    const to = (v) => Math.min(size - def.size, near ? v + def.radius : size);
    for (let y = from(near?.y); y <= to(near?.y); y++) {
      for (let x = from(near?.x); x <= to(near?.x); x++) {
        if (blockers(def, x, y)?.length === 0 && ++found >= least) return true;
      }
    }
    return false;
  };
  /** Die wenigsten Häuser, die für diesen Bau weichen müssten, oder null. */
  const inTheWay = (type) => {
    const def = BUILDINGS[type];
    let best = null;
    for (let y = 0; y <= size - def.size; y++) {
      for (let x = 0; x <= size - def.size; x++) {
        const found = blockers(def, x, y);
        if (found && (best === null || found.length < best.length)) best = found;
      }
    }
    return best;
  };
  return { hasSpot, inTheWay };
}

export function advice(city, info, level) {
  const goals = level?.goals ?? {};
  const status = goalStatus({ goals }, city, info);
  const free = status.length === 0;
  const all = city.buildings;
  const houses = all.filter((b) => b.type === 'house');
  const entryOf = (b) => info.buildings.get(b.id);
  const burning = (b) => entryOf(b)?.burning > 0;
  const count = (type) => all.filter((b) => b.type === type).length;
  const { hasSpot, inTheWay } = spotFinder(city);
  const net = info.taxes - info.upkeep + info.trade.income - info.trade.cost;

  const say = (id, text, extra = {}) => ({ id, text, ...extra });
  /** Rat zum Bauen, zum Sparen, wenn das Geld fehlt, oder null ohne freien Platz. */
  const build = (type, text, building) => {
    const { name, cost, upkeep } = BUILDINGS[type];
    if (type !== 'road' && !hasSpot(type)) return null;
    const at = building ? { building: building.id } : {};
    // Erst bauen, wenn der Unterhalt ein Jahr lang gedeckt ist. Forum, Brunnen und Tempel
    // bringen selbst höhere Steuern.
    const burden = ['forum', 'well', 'temple'].includes(type) ? 0
      : upkeep * (city.settings?.upkeep ?? SETTINGS.upkeep.default);
    const covered = city.money - cost + 12 * (net - burden) >= 0;
    if (city.money >= cost && !covered && burden > 0) {
      return moreHouses(`${name} kostet Unterhalt. Erst braucht es mehr Steuerzahler.`);
    }
    if (city.money >= cost) return say(type, text, { tool: type, ...at });
    // Kommt kaum etwas herein, bringen ein paar Steuerzahler mehr als langes Sparen.
    // Über das Einwohnerziel hinaus fehlte der Platz später für anderes.
    if (type !== 'house' && info.population < (goals.population ?? Infinity)
      && city.money + 12 * net < cost && city.money >= BUILDINGS.house.cost) {
      const next = moreHouses(`Für ${name} fehlt Geld. Mehr Bürger zahlen mehr Steuern.`);
      if (next) return next;
    }
    if (net > 0) return say('save', `Spare auf: ${name} für ${cost} Denare. ${text}`, at);
    return say('broke', 'Es kommt kein Geld herein. Reiße ab, was du nicht brauchst, oder starte neu.');
  };
  /** Betriebe brauchen Leute; ohne freie Arbeiter erst mehr Wohnplätze. */
  const staffed = (type, text, building) => {
    if (canStaff(type)) return build(type, text, building);
    return moreHouses('Für neue Betriebe fehlen Arbeiter.');
  };
  // fillGap() baut über build(), und build() kann wieder nach Häusern fragen: nur einmal je Rat.
  let askingForHouses = false;
  const moreHouses = (reason) => {
    if (askingForHouses) return null;
    askingForHouses = true;
    const next = findHouses(reason);
    askingForHouses = false;
    return next;
  };
  const findHouses = (reason) => {
    if (famine()) return null;
    // Auf den letzten Plätzen geht vor, was den Nachbarn fehlt. Sonst füllt ein neues Haus
    // die Lücke, die makeRoom() gerade geschaffen hat.
    if (!hasSpot('house', null, TIGHT_SPOTS)) {
      const gap = fillGap();
      if (gap) return gap;
    }
    const filling = houses.find((b) => entryOf(b).connected
      && b.residents < HOUSE_LEVELS[b.level].capacity);
    // Erst abwarten, wenn schon viele Häuser noch Platz haben.
    const room = houses.reduce((sum, b) => sum + HOUSE_LEVELS[b.level].capacity - b.residents, 0);
    if (filling && room > 20 + info.population / 4) {
      return say('wait', `${reason} Es ziehen noch Bürger zu, lass die Zeit laufen.`);
    }
    return build('house', `${reason} Weise neue Wohnplätze an einer Straße aus.`);
  };

  // --- Feuer und Ruinen -----------------------------------------------------------
  const alarm = fireAlarm();
  if (alarm) return alarm;
  const ruin = all.find((b) => b.type === 'ruin');
  if (ruin) {
    return say('ruin', 'Räume die Brandruine weg. Der Abriss kostet nichts, und der Platz wird wieder frei.',
      { tool: 'demolish', building: ruin.id });
  }

  // --- Grundlagen ---------------------------------------------------------------
  if (count('road') === 0) return build('road', 'Ziehe zuerst eine Straße. An ihr wächst deine Stadt.');
  if (houses.length === 0) {
    return build('house', 'Weise Wohnplätze direkt neben der Straße aus.')
      ?? say('full', 'An der Straße ist kein Platz für Häuser. Verlängere sie auf freies Land.', { tool: 'road' });
  }
  const loose = all.find((b) => entryOf(b)?.problem === 'road');
  if (loose) {
    return build('road', `${BUILDINGS[loose.type].name} ohne Anschluss: Führe eine Straße bis an die Kante.`, loose);
  }
  const lonely = all.find((b) => entryOf(b)?.problem === 'residents');
  if (lonely && info.population > 0) {
    return build('road', `${BUILDINGS[lonely.type].name} erreicht keine Bürger. Verbinde die Straße mit einem Wohnviertel.`, lonely);
  }

  // --- Was gerade gebraucht wird ---------------------------------------------------
  // Missionen verlangen nur, was ihre Ziele brauchen; im freien Spiel geht es bis ganz oben.
  const target = free ? TOP_LEVEL : goals.houses?.level ?? DEFAULT_LEVEL;
  const wanted = HOUSE_LEVELS[target].needs;
  const lacks = (b, need) => !burning(b) && (wanted.includes(need) || HOUSE_LEVELS[b.level].needs.includes(need))
    && houseStatus(info, b).missing.includes(need);
  const lacking = (need) => houses.find((b) => lacks(b, need));
  // Ist rundum alles zugebaut, geht es woanders weiter statt mit einem unmöglichen Rat.
  const service = (need) => {
    const [type, text] = SERVICE_ADVICE[need];
    const house = houses.find((b) => lacks(b, need) && hasSpot(type, b));
    return house ? staffed(type, text, house) : null;
  };
  const untaxed = houses.filter((b) => !entryOf(b).taxed && !burning(b));

  const water = service('water');
  if (water) return water;
  const importing = city.trade?.pottery === 'buy' && count('harbour') > 0
    && (info.trade.amounts.pottery > 0 || potteryNeed() > monthly('pottery'));
  if (importing && !canImportPottery(potteryNeed(), DEBT_MONTHS)) {
    return say('stop-pottery', 'Das Geschirr aus dem Ausland leert die Kasse. Stelle im Hafen den Einkauf ab.', { building: port().id });
  }
  if (city.money + DEBT_MONTHS * net < 0) {
    if (untaxed.length > 0 && city.money >= BUILDINGS.forum.cost) {
      const next = staffed('forum', 'Die Kasse leert sich. Ein Forum zieht Steuern ein.', untaxed[0]);
      if (next) return next;
    }
    if (city.money >= BUILDINGS.house.cost && !lacking('food')) {
      const next = moreHouses('Der Unterhalt übersteigt die Einnahmen.');
      if (next) return next;
    }
    const growing = houses.some((b) => entryOf(b).connected && (b.residents < HOUSE_LEVELS[b.level].capacity
      || (b.level < TOP_LEVEL && houseStatus(info, b).missing.length === 0)));
    const idle = (city.money < 0 || !growing) && useless();
    if (idle) {
      const { name, upkeep } = BUILDINGS[idle.type];
      return say('cut', `Die Kasse leert sich. Reiße ab, was nichts mehr nützt: ${name}, ${upkeep} ${upkeep === 1 ? 'Denar' : 'Denare'} Unterhalt.`,
        { tool: 'demolish', building: idle.id });
    }
    // Im Minus kauft auch der Hafen nichts mehr ein: Teures abstoßen, bevor alles hungert.
    const cut = city.money < 0 && CUTS.find(([type, keep]) => count(type) > keep);
    if (cut) {
      const { name, upkeep } = BUILDINGS[cut[0]];
      return say('cut', `Die Stadt macht Schulden. Reiße ab, was am ehesten entbehrlich ist: ${name}, ${upkeep} Denare Unterhalt.`,
        { tool: 'demolish', building: all.filter((b) => b.type === cut[0]).at(-1).id });
    }
    if (growing) return say('debt', 'Der Unterhalt frisst die Kasse auf. Baue nichts Neues und warte auf mehr Bürger.');
    if (city.money < 0) return say('broke', 'Die Stadt kommt aus den Schulden nicht mehr heraus: Alle Häuser sind voll. Starte neu.');
    return say('debt', 'Der Unterhalt übersteigt die Einnahmen, und alle Häuser sind voll. Reiße ab, worauf du am ehesten verzichten kannst.');
  }
  const firstHouses = Math.max(FIRST_HOUSES, target === 1 ? goals.houses?.count ?? 0 : 0);
  if (houses.length < firstHouses) {
    const next = build('house', `Baue weitere Wohnplätze: ${houses.length} von ${firstHouses}.`);
    if (next) return next;
  }

  if (target >= 2) {
    const idle = all.find((b) => entryOf(b)?.problem === 'workers');
    const taxFree = untaxed.length > 3 && untaxed.find((b) => hasSpot('forum', b));
    for (const step of [
      () => idle && moreHouses(`${BUILDINGS[idle.type].name}: Es fehlen Arbeiter.`),
      () => count('forum') === 0 && staffed('forum', 'Ein Forum zieht Steuern ein. Baue es mitten ins Wohnviertel.', untaxed[0]),
      () => count('temple') === 0 && info.houses[2] >= FIRST_HOUSES && service('faith'),
      feed,
      () => taxFree && staffed('forum', 'Diese Häuser zahlen keine Steuern. Ein weiteres Forum hilft.', taxFree),
      preventFires,
      () => service('faith'), supplyGoods, () => service('beauty'),
      () => service('bath'), () => service('culture')]) {
      const next = step();
      if (next) return next;
    }
  }

  // --- Ziele ------------------------------------------------------------------------
  const open = (id) => status.find((g) => g.id === id && !g.done);
  if (open('houses')) {
    // Häuser, die das Ziel erreicht haben oder denen dafür gerade nichts fehlt.
    const promising = houses.filter((b) => b.level >= target
      || houseStatus(info, b).missing.every((need) => need === 'residents')).length;
    if (promising < goals.houses.count) {
      const next = moreHouses(`Für das Ziel „${HOUSE_LEVELS[target].name}“ braucht es ein neues Viertel mit Platz für alles Nötige.`)
        ?? makeRoom();
      if (next) return next;
    }
  }
  if (open('population')) {
    const next = moreHouses('Für das Ziel fehlen Einwohner.');
    if (next) return next;
  }
  if (open('guarded')) {
    const next = watchFor(houses.filter((b) => b.residents > 0 && !entryOf(b).guarded), 1,
      'Für das Ziel müssen mehr Häuser im Umkreis einer Feuerwache liegen.')
      ?? moreHouses('Für das Ziel braucht es mehr Häuser im Umkreis der Feuerwachen.');
    if (next) return next;
  }
  if (open('trade')) {
    const next = exportGoods();
    if (next) return next;
  }
  if (open('grain')) {
    const next = info.grainCapacity < goals.grain * 1.2
      ? staffed('granary', 'Für den Vorrat brauchst du mehr Speicher.')
      : farmYield() <= info.consumption.grain * 1.1 ? moreGrain('Für den Vorrat muss mehr Getreide her.') : null;
    if (next) return next;
  }
  if (lacking('food')) {
    const room = famine() ? null : makeRoom();
    if (room) return room;
    return say('hungry', famine()
      ? 'Das Getreide reicht nicht für alle, und für Höfe, Häfen oder Speicher ist kein Platz. Baue keine Häuser mehr. Rode Wald oder reiße Entbehrliches ab.'
      : 'Dieses Viertel hungert: Kein Markt erreicht es, und daneben ist kein Platz. Reiße dort etwas ab und baue einen Markt.',
    { building: lacking('food').id });
  }
  const waiting = status.find((g) => !g.done);
  const crowded = 'Es ist kein Platz mehr. Rode Wald oder reiße Entbehrliches ab.';
  if (waiting && !hasSpot('house')) return say('full', crowded);
  if (waiting) return say('wait', `Alles läuft. Lass die Zeit laufen, bis das Ziel erreicht ist: ${waiting.label}.`);
  if (free) return moreHouses('Deine Stadt ist gut versorgt und kann wachsen.') ?? makeRoom() ?? say('full', crowded);
  return say('done', 'Alle Ziele sind erreicht. Baue weiter oder wähle die nächste Mission.');

  // --- Brandschutz ---------------------------------------------------------------------

  /** Reicht eine Feuerwache an diesem Platz bis zu dem Gebäude? */
  function watches(post, b) {
    const { x0, y0, x1, y1 } = coverageRect('firehouse', post.x, post.y);
    const last = BUILDINGS[b.type].size - 1;
    return b.x + last >= x0 && b.x <= x1 && b.y + last >= y0 && b.y <= y1;
  }

  /** Eine Feuerwache lässt sich sofort bezahlen, besetzen und ein Jahr lang unterhalten. */
  function canAffordWatch() {
    const { cost, upkeep } = BUILDINGS.firehouse;
    const burden = upkeep * (city.settings?.upkeep ?? SETTINGS.upkeep.default);
    return city.money >= cost && city.money - cost + 12 * (net - burden) >= 0 && canStaff('firehouse');
  }

  /** Es brennt, und keine Feuerwache kommt hin: noch schnell eine bauen oder den Brand eindämmen. */
  function fireAlarm() {
    const b = all.find((v) => burning(v) && !entryOf(v).guarded);
    if (!b) return null;
    const name = b.type === 'house' ? 'Wohnhaus' : BUILDINGS[b.type].name;
    const idle = all.some((v) => v.type === 'firehouse' && watches(v, b));
    if (!idle && entryOf(b).connected && canAffordWatch() && hasSpot('firehouse', b)) {
      return say('fire', `Es brennt: ${name}! Baue schnell eine Feuerwache in die Nähe, sie löscht den Brand.`,
        { tool: 'firehouse', building: b.id });
    }
    const why = !entryOf(b).connected ? 'Ohne Straße kommt keine Feuerwache hin.'
      : idle ? 'Die Feuerwache kann nicht ausrücken.' : 'Für eine Feuerwache fehlen gerade Geld, Platz oder Leute.';
    return say('firebreak', `Es brennt: ${name}! ${why} Reiße das Gebäude ab, bevor das Feuer übergreift.`,
      { tool: 'demolish', building: b.id });
  }

  /** Feuerwache dort, wo sie die meisten dieser Gebäude neu schützt, aber nur ab `least` Stück. */
  function watchFor(exposed, least, text) {
    const { radius } = BUILDINGS.firehouse;
    const posts = all.filter((b) => b.type === 'firehouse');
    const open = exposed.filter((b) => entryOf(b).connected && !posts.some((post) => watches(post, b)));
    const around = (b) => open.filter((v) => Math.abs(v.x - b.x) <= radius && Math.abs(v.y - b.y) <= radius).length;
    const best = open.map((b) => ({ b, saved: around(b) })).filter(({ saved }) => saved >= least)
      .sort((a, b) => b.saved - a.saved).find(({ b }) => hasSpot('firehouse', b));
    return best ? staffed('firehouse', text, best.b) : null;
  }

  /** Rechtzeitig vor dem ersten Brand; ohne Gefahren ist fireChance überall 0. */
  function preventFires() {
    const early = HAZARDS.fire.graceMonths - city.month;
    if (early > FIRE_WARNING) return null;
    // Dauert das Sparen zu lange, bringt Wachsen die Feuerwache schneller.
    if (city.money + SAVE_MONTHS * net < BUILDINGS.firehouse.cost) return null;
    const exposed = all.filter((b) => entryOf(b)?.fireChance > 0 && !entryOf(b).guarded);
    return watchFor(exposed, count('firehouse') === 0 ? FIRST_WATCH : NEXT_WATCH,
      early > 0 ? 'Bald kann es brennen. Eine Feuerwache verhütet Brände in ihrem Umkreis und löscht sie.'
        : 'Hier schützt noch keine Feuerwache vor Bränden. Baue eine zwischen diese Häuser.');
  }

  // --- Nahrung, Waren, Handel ----------------------------------------------------------

  function port() {
    return all.find((b) => b.type === 'harbour');
  }

  /** Getreide je Monat aller Höfe, voll besetzt und ohne Ereignisse. */
  function farmYield() {
    return count('farm') * PRODUCTION.farm.amount / PRODUCTION.farm.months;
  }

  /** Was als Nächstes mehr Getreide bringt, oder null, wenn dafür nirgends Platz ist. */
  function grainSource() {
    if (hasSpot('farm')) return 'farm';
    if (count('harbour') === 0) return hasSpot('harbour') ? 'harbour' : null;
    if (city.trade.grain !== 'buy') return 'buy';
    // Gekauft wird nur bis zum halben Speicher: Fahren die Schiffe nicht voll, hilft kein weiterer Hafen.
    const halfEmpty = info.trade.amounts.grain < info.trade.harbours * TRADE.amount;
    if (halfEmpty || count('granary') * RULES.granaryCapacity * TRADE.reserve / 2 < info.population * grainNeed()) {
      if (hasSpot('granary')) return 'granary';
      if (halfEmpty) return null;
    }
    return hasSpot('harbour') ? 'harbour' : null;
  }

  function moreGrain(reason) {
    switch (grainSource()) {
      case 'farm': return staffed('farm', `${reason} Baue einen Weizenhof auf Ackerland.`);
      case 'buy': return say('buy-grain', `${reason} Stelle im Hafen Getreide auf Einkauf.`, { building: port().id });
      case 'granary': return staffed('granary', `${reason} Mit einem weiteren Speicher kaufst du mehr auf Vorrat.`);
      case 'harbour': return staffed('harbour', count('harbour') === 0
        ? `${reason} Baue am Wasser einen Hafen, um es einzukaufen.` : `${reason} Ein weiterer Hafen bringt mehr Schiffe.`);
      default: return clearForGrain(reason);
    }
  }

  /** Kein Platz für mehr Getreide: Häuser weichen dem, was die übrigen satt macht. */
  function clearForGrain(reason) {
    const shipsFull = info.trade.amounts.grain >= info.trade.harbours * TRADE.amount;
    for (const type of count('harbour') > 0 && !shipsFull ? ['granary'] : ['harbour', 'farm', 'granary']) {
      const { name, cost } = BUILDINGS[type];
      const [victim] = inTheWay(type) ?? [];
      if (!victim || city.money < cost || !canStaff(type, Math.ceil(victim.residents * RULES.workforceShare))) continue;
      return say('rebuild', `${reason} Reiße dieses Haus ab, damit Platz für etwas Wichtigeres wird: ${name}.`,
        { tool: 'demolish', building: victim.id });
    }
    return null;
  }

  /** Getreide, das nach diesem Monat für das hungrige Haus noch da wäre, genügt nicht. */
  function grainShort(hungry) {
    return city.stock.grain - info.consumption.grain < Math.max(1, hungry.residents) * grainNeed();
  }

  /** Getreide je Monat aus Höfen und Einkauf. */
  function grainSupply() {
    return farmYield() + Math.max(0, info.trade.amounts.grain ?? 0);
  }

  /** Bürger hungern, und mehr Getreide ist nicht zu bekommen: Jedes neue Haus macht es schlimmer. */
  function famine() {
    const hungry = lacking('food');
    return Boolean(hungry) && grainShort(hungry)
      && grainSupply() < info.population * grainNeed() * 1.1 && grainSource() === null;
  }

  function grainNeed() {
    return RULES.grainPerResident * (city.settings?.appetite ?? SETTINGS.appetite.default);
  }

  function feed() {
    const need = info.population * grainNeed();
    if (count('farm') === 0 && city.trade?.grain !== 'buy') return moreGrain('Deine Bürger brauchen Getreide.');
    if (count('granary') === 0) return staffed('granary', 'Ohne Speicher verdirbt die Ernte. Baue einen.');
    if (count('market') === 0) return staffed('market', 'Ein Markt bringt das Getreide in die Häuser.', houses[0]);
    const hungry = lacking('food');
    if (!hungry) return null;
    if (count('granary') * RULES.granaryCapacity < need * 1.5) {
      const next = staffed('granary', 'Ein Speicher reicht für so viele Bürger nicht mehr.');
      if (next) return next;
    }
    if (grainShort(hungry)) {
      return grainSupply() < need * 1.1 ? moreGrain('Das Getreide reicht nicht.')
        : say('wait', 'Der Speicher füllt sich erst. Lass die Zeit laufen.');
    }
    return anotherMarket('food');
  }

  function anotherMarket(need) {
    const far = houses.find((b) => lacks(b, need) && hasSpot('market', b));
    return far ? staffed('market', FAR_MARKET, far) : null;
  }

  function supplyGoods() {
    const house = lacking('goods');
    if (!house) return null;
    if (city.stock.pottery - info.consumption.pottery >= house.residents * RULES.potteryPerResident * 1.5) {
      return anotherMarket('goods');
    }
    if (city.trade?.pottery === 'buy' && count('harbour') > 0 && info.trade.amounts.pottery > 0) return null;
    return moreGoods(potteryNeed(), 'Villen verlangen Geschirr.');
  }

  function potteryNeed() {
    return houses.filter((b) => b.level >= 3).reduce((sum, b) => sum + b.residents, 0)
      * RULES.potteryPerResident * (city.settings?.appetite ?? SETTINGS.appetite.default);
  }

  function monthly(type) {
    return count(type) * PRODUCTION[type].amount / PRODUCTION[type].months;
  }

  /** Reicht die Kasse so viele Monate, wenn alles fehlende Geschirr gekauft wird? */
  function canImportPottery(need, months) {
    const { buy } = TRADE.prices.pottery;
    const already = Math.max(0, info.trade.amounts.pottery ?? 0) * buy;
    const bill = Math.max(0, need - monthly('pottery')) * buy;
    return city.money + months * (net + already - bill) >= 0;
  }

  function moreGoods(need, reason) {
    const morePits = count('claypit') === 0 || (monthly('claypit') < need && count('claypit') <= count('pottery'));
    if (morePits && !hasSpot('claypit')) {
      if (count('harbour') === 0) return hasSpot('harbour') ? staffed('harbour', `${reason} Ein Hafen kann es einkaufen.`) : null;
      if (city.trade.pottery !== 'none') return null;   // kauft schon ein oder verkauft für ein Handelsziel
      if (!canImportPottery(need, 12)) return null;
      return say('buy-pottery', `${reason} Stelle im Hafen Geschirr auf Einkauf.`, { building: port().id });
    }
    if (morePits) {
      return staffed('claypit', `${reason} Grabe am Wasser Ton.`);
    }
    if (monthly('pottery') < need || count('pottery') === 0) {
      return staffed('pottery', `${reason} Eine Töpferei macht es aus Ton.`);
    }
    return say('wait', 'Die Töpfereien arbeiten schon. Lass die Zeit laufen.');
  }

  /** Dienst auf einem Feld, der einem Haus fehlt und neben ihm Platz hat. */
  function fillGap() {
    for (const need of ['water', 'food', 'beauty']) {
      const type = need === 'food' ? 'market' : SERVICE_ADVICE[need][0];
      const house = houses.find((b) => lacks(b, need) && hasSpot(type, b));
      if (!house || (need === 'food' && (grainShort(house) || !canStaff('market')))) continue;
      return build(type, need === 'food' ? FAR_MARKET : SERVICE_ADVICE[need][1], house);
    }
    return null;
  }

  function canStaff(type, leaving = 0) {
    return info.workforce - info.employed - leaving >= BUILDINGS[type].workers * RULES.minStaff;
  }

  /** Kostet Unterhalt und nützt nichts: Höfe ohne Speicher, Brunnen, deren Häuser ein anderer versorgt. */
  function useless() {
    if (count('granary') === 0 && count('farm') > 0) return all.findLast((b) => b.type === 'farm');
    const wells = all.filter((b) => b.type === 'well');
    const { radius } = BUILDINGS.well;
    const reaches = (well, b) => Math.abs(well.x - b.x) <= radius && Math.abs(well.y - b.y) <= radius;
    return wells.findLast((well) => houses.every((b) => !reaches(well, b)
      || wells.some((other) => other !== well && reaches(other, b))));
  }

  /** Alles zugebaut: ein Haus opfern, damit seine Nachbarn bekommen, was ihnen fehlt. */
  function makeRoom() {
    for (const need of ['water', 'food', 'beauty']) {
      const type = need === 'food' ? 'market' : SERVICE_ADVICE[need][0];
      const { radius, name } = BUILDINGS[type];
      const group = houses.filter((b) => lacks(b, need));
      const victim = group.find((b) => (need !== 'food' || (!grainShort(b)
        && canStaff('market', Math.ceil(b.residents * RULES.workforceShare)))) && group.some((other) => other !== b
        && Math.abs(other.x - b.x) <= radius && Math.abs(other.y - b.y) <= radius));
      if (victim) {
        return say('rebuild', `Hier fehlt Platz: Reiße dieses Haus ab und baue dort ${name}, dann steigen die Nachbarn auf.`,
          { tool: 'demolish', building: victim.id });
      }
    }
    return null;
  }

  function exportGoods() {
    if (count('harbour') === 0) return staffed('harbour', 'Ein Hafen am Wasser verkauft deine Überschüsse.');
    if (city.trade.pottery !== 'sell') {
      return say('sell-pottery', 'Stelle im Hafen Geschirr auf Verkauf.', { building: port().id });
    }
    if (info.trade.harbours * TRADE.amount < goals.trade / TRADE.prices.pottery.sell) {
      return staffed('harbour', 'Ein weiterer Hafen verkauft mehr.');
    }
    // Aus dem Lager geht im Monat höchstens, was darüber hinaus wieder hineinpasst.
    const most = RULES.goodsCapacity * (1 - TRADE.reserve);
    const need = goals.trade / TRADE.prices.pottery.sell + info.consumption.pottery;
    const potteries = count('pottery') * PRODUCTION.pottery.amount;
    if (potteries < Math.min(most, need)) return moreGoods(Math.min(most, need), 'Für den Verkauf brauchst du mehr Geschirr.');
    if (need <= most) return null;
    if (city.trade.clay !== 'sell') return say('sell-clay', 'Stelle im Hafen auch Ton auf Verkauf.', { building: port().id });
    const spare = count('claypit') * PRODUCTION.claypit.amount - potteries;
    return spare < most ? staffed('claypit', 'Grabe mehr Ton, als die Töpfereien brauchen, und verkaufe ihn.') : null;
  }
}
