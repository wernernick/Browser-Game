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
  TERRAIN, BUILDINGS, EVENTS, GOODS, HAZARDS, HOUSE_LEVELS, MONUMENT_STAGES, PRODUCTION, RAIDS, RAID_PACE, RANKS, RULES,
  SETTINGS, TRADE,
} from './config.js';
import { houseStatus, createIndex, coverageRect } from './engine.js';
import { isRoad } from './state.js';
import { goalStatus, rankGoals } from './levels.js';

const TOP_LEVEL = HOUSE_LEVELS.length - 1;
const FIRST_HOUSES = 8;          // so viele Wohnplätze, bevor Betriebe sinnvoll sind
const DEFAULT_LEVEL = 3;         // Stadthaus: trägt sich über Steuern, wenn kein Ziel mehr verlangt
const DEBT_MONTHS = 6;           // so weit voraus warnt der Berater vor leerer Kasse
const TIGHT_SPOTS = 6;           // so wenige freie Wohnplätze gelten als zugebaut
const FIRE_WARNING = 4;          // so viele Monate vor dem ersten möglichen Brand warnt er
const SAVE_MONTHS = 4;           // so lange spart er höchstens auf eine Feuerwache
const FIRST_WATCH = 6;           // so viele gefährdete Gebäude rechtfertigen die erste Feuerwache ...
const NEXT_WATCH = 10;           // ... und jede weitere
const NEXT_GUARD = 14;           // ebenso für Arzt, Bauhütte und Präfektur
const EASY = { money: 2, net: 12 };   // Kasse und Überschuss, gemessen an Preis und Unterhalt
const RAID_WARNING = 14;         // so viele Monate vor dem ersten möglichen Überfall rät er zur Kaserne

/** Was bei Schulden zuerst weicht: [Gebäude, so viele bleiben stehen]. */
const CUTS = [['library', 0], ['school', 0], ['hospital', 0], ['senate', 0], ['prefecture', 0], ['engineer', 0], ['fountain', 0],
  ['reservoir', 0], ['doctor', 0], ['barracks', 0], ['winery', 0], ['vineyard', 0], ['oilpress', 0], ['olivegrove', 0], ['theatre', 0], ['baths', 0], ['temple', 0], ['firehouse', 0], ['harbour', 1], ['granary', 1], ['market', 1], ['pottery', 0], ['claypit', 0]];

/** Was für Senat und Wahrzeichen weichen darf, wenn sonst nirgends Platz ist. */
const MOVABLE = ['house', 'garden', 'market', 'farm', 'granary', 'temple', 'baths', 'theatre', 'doctor', 'school'];

/** Erste Hausstufe, die fließendes Wasser braucht. */
const FIRST_RUNNING = HOUSE_LEVELS.findIndex((level) => level.needs.includes('running'));

const FAR_MARKET = 'Dieses Viertel liegt zu weit vom Markt. Baue einen weiteren.';

/** Dienste, die ein einzelnes Gebäude im Umkreis erfüllt. */
const SERVICE_ADVICE = {
  water:   ['well', 'Hier fehlt Wasser. Setze einen Brunnen in die Nähe der Häuser.'],
  faith:   ['temple', 'Die Bürger wünschen sich einen Tempel in der Nähe.'],
  beauty:  ['garden', 'Ein Garten nebenan macht dieses Viertel schöner.'],
  bath:    ['baths', 'Eine Therme in der Nähe lässt Villen weiter aufsteigen.'],
  culture: ['theatre', 'Ein Theater in der Nähe fehlt noch zum Palast.'],
  doctor:  ['doctor', 'Residenzen verlangen einen Arzt in der Nähe.'],
  school:  ['school', 'Stadtpaläste verlangen eine Schule in der Nähe.'],
  library: ['library', 'Patrizierpaläste verlangen eine Bibliothek in der Nähe.'],
};

/** Waren, die Häuser verlangen: Bedürfnis, Rohstoff- und Handwerksbetrieb. */
const CHAINS = {
  pottery: { need: 'goods', raw: 'claypit', maker: 'pottery', perResident: RULES.potteryPerResident,
    wish: 'Villen verlangen Geschirr.', rawText: 'Grabe am Wasser Ton.', makerText: 'Eine Töpferei macht es aus Ton.' },
  oil: { need: 'oil', raw: 'olivegrove', maker: 'oilpress', perResident: RULES.oilPerResident,
    wish: 'Residenzen verlangen Öl.', rawText: 'Lege einen Olivenhain an.', makerText: 'Eine Ölmühle presst es aus Oliven.' },
  wine: { need: 'wine', raw: 'vineyard', maker: 'winery', perResident: RULES.winePerResident,
    wish: 'Patrizierpaläste verlangen Wein.', rawText: 'Lege einen Weinberg an.', makerText: 'Eine Kelterei macht ihn aus Trauben.' },
};

/** Schutz gegen weitere Gefahren: Gefahr, Dienst, Gebäude, Rat. */
const GUARDS = [
  ['plague', 'doctor', 'doctor', 'Hier kann eine Seuche ausbrechen. Ein Arzt beugt vor und heilt.'],
  ['collapse', 'repair', 'engineer', 'Hier drohen Einstürze. Eine Bauhütte bessert Risse rechtzeitig aus.'],
  ['crime', 'order', 'prefecture', 'Diebe haben es auf deine Kasse abgesehen. Eine Präfektur hält sie fern.'],
];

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
  index.forEach((b, cell) => { if (b && isRoad(b.type)) reachable.add(cell); });
  for (const cell of reachable) {              // wächst während der Schleife
    const x = cell % size;
    const y = Math.floor(cell / size);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const next = ny * size + nx;
      if ((!index[next] || ['aqueduct', 'wall'].includes(index[next].type)) && BUILDINGS.road.on.includes(id(nx, ny))) reachable.add(next);
    }
  }
  /** Häuser, die einem Bau hier im Weg stehen ([] = frei), oder null, wenn er nie passt. */
  const blockers = (def, x, y, movable = ['house']) => {
    const found = new Set();
    let shore = !def.nextTo;
    let access = !def.road;
    for (let cy = y; cy < y + def.size; cy++) {
      for (let cx = x; cx < x + def.size; cx++) {
        const there = index[cy * size + cx];
        if ((there && !movable.includes(there.type)) || !def.on.includes(id(cx, cy))) return null;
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
  /** Die wenigsten Häuser (oder anderes aus movable), die für diesen Bau weichen müssten, oder null. */
  const inTheWay = (type, movable) => {
    const def = BUILDINGS[type];
    let best = null;
    for (let y = 0; y <= size - def.size; y++) {
      for (let x = 0; x <= size - def.size; x++) {
        const found = blockers(def, x, y, movable);
        if (found && (best === null || found.length < best.length)) best = found;
      }
    }
    return best;
  };
  return { hasSpot, inTheWay };
}

/** Rang und Monument setzen Einwohner und Häuser voraus: Die Bedingungen werden zu eigenen Zielen. */
function withRankGoals(goals, size) {
  const rank = Math.max(goals.rank ?? 0, goals.monument ? BUILDINGS.monument.rank : 0);
  if (rank === 0) return goals;
  const { population, houses } = rankGoals(rank, size);
  return {
    ...goals,
    population: Math.max(goals.population ?? 0, population),
    houses: (goals.houses?.level ?? 0) >= houses.level ? goals.houses : houses,
  };
}

export function advice(city, info, level) {
  const goals = withRankGoals(level?.goals ?? {}, city.map.size);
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
  // Erst bauen, wenn der Unterhalt ein Jahr lang gedeckt ist. Forum, Brunnen und Tempel
  // bringen selbst höhere Steuern. lost = Steuern, die ein weichendes Haus noch zahlt.
  const burdenOf = (type) => (['forum', 'well', 'temple'].includes(type) ? 0
    : BUILDINGS[type].upkeep * (city.settings?.upkeep ?? SETTINGS.upkeep.default));
  const covered = (type, lost = 0) => city.money - BUILDINGS[type].cost + 12 * (net - burdenOf(type) - lost) >= 0;
  /** Darf dafür etwas weichen? Nur, wenn der Neubau sofort folgen kann: Sonst rückt wieder ein Haus nach. */
  const worthClearing = (type, victim) => city.money >= BUILDINGS[type].cost
    && covered(type, victim.type === 'house' ? victim.residents * HOUSE_LEVELS[victim.level].tax * (city.settings?.taxes ?? SETTINGS.taxes.default) : 0);
  const build = (type, text, building) => {
    const { name, cost } = BUILDINGS[type];
    if (type !== 'road' && !hasSpot(type)) return null;
    const at = building ? { building: building.id } : {};
    if (city.money >= cost && !covered(type) && burdenOf(type) > 0) {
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
    return cutBack() ?? say('broke', 'Es kommt kein Geld herein. Reiße ab, was du nicht brauchst, oder starte neu.');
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
  const alarm = fireAlarm() ?? damageAlarm();
  if (alarm) return alarm;
  const ruin = all.find((b) => b.type === 'ruin' || b.type === 'rubble');
  if (ruin) {
    return say('ruin', `Räume ${ruin.type === 'ruin' ? 'die Brandruine' : 'den Schutt'} weg. Der Abriss kostet nichts, und der Platz wird wieder frei.`,
      { tool: 'demolish', building: ruin.id });
  }

  // --- Grundlagen ---------------------------------------------------------------
  if (!all.some((b) => isRoad(b.type))) return build('road', 'Ziehe zuerst eine Straße. An ihr wächst deine Stadt.');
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
  const untaxed = houses.filter((b) => !entryOf(b).taxed && !burning(b) && !(entryOf(b).sick > 0));

  const water = service('water');
  if (water) return water;
  for (const good of Object.keys(CHAINS)) {
    const importing = city.trade?.[good] === 'buy' && count('harbour') > 0
      && (info.trade.amounts[good] > 0 || goodsNeed(good) > monthly(CHAINS[good].maker));
    if (importing && !canImport(good, goodsNeed(good), DEBT_MONTHS)) {
      return say(`stop-${good}`, `${GOODS[good].name} aus dem Ausland leert die Kasse. Stelle im Hafen den Einkauf ab.`, { building: port().id });
    }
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
    const cut = cutBack();
    if (cut) return cut;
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
    // Kranke und Ereignisse nehmen nur vorübergehend Arbeiter weg; neue Häuser blieben für immer.
    const passing = houses.some((b) => entryOf(b).sick > 0) || info.events.some((e) => EVENTS[e.type].effect.workforce);
    const idle = !passing && all.find((b) => entryOf(b)?.problem === 'workers');
    const taxFree = untaxed.length > 3 && untaxed.find((b) => hasSpot('forum', b));
    for (const step of [
      // Ist das Geld da, geht der Großbau vor: Sonst füllten Gärten und Häuser den frei gemachten Platz.
      () => city.money >= BUILDINGS.senate.cost * 1.2 && seekRank(),
      // Ebenso das Quellhaus, wenn die ersten Häuser so weit sind und nur das Ufer zugebaut ist.
      () => clearsShore() && runningWater(),
      () => idle && moreHouses(`${BUILDINGS[idle.type].name}: Es fehlen Arbeiter.`),
      () => count('forum') === 0 && staffed('forum', 'Ein Forum zieht Steuern ein. Baue es mitten ins Wohnviertel.', untaxed[0]),
      () => count('temple') === 0 && info.houses[2] >= FIRST_HOUSES && service('faith'),
      feed,
      () => taxFree && staffed('forum', 'Diese Häuser zahlen keine Steuern. Ein weiteres Forum hilft.', taxFree),
      preventFires, defend, preventDangers,
      () => service('faith'), () => supply('pottery'), () => service('beauty'), seekRank,
      () => service('bath'), () => service('culture'), () => service('doctor'), () => supply('oil'),
      runningWater, () => service('school'), () => supply('wine'), () => service('library')]) {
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
    const next = watchFor('firehouse', houses.filter((b) => b.residents > 0 && !entryOf(b).guarded), 1,
      'Für das Ziel müssen mehr Häuser im Umkreis einer Feuerwache liegen.')
      ?? moreHouses('Für das Ziel braucht es mehr Häuser im Umkreis der Feuerwachen.');
    if (next) return next;
  }
  if (open('secured')) {
    const homes = houses.filter((b) => b.residents > 0);
    const missing = (service) => homes.filter((b) => !entryOf(b).reachedBy.has(service));
    for (const [service, type] of [['fire', 'firehouse'], ...GUARDS.map(([, ...guard]) => guard)]) {
      const next = watchFor(type, missing(service), 1, `Für das Ziel fehlt diesen Häusern noch Schutz: ${BUILDINGS[type].name}.`);
      if (next) return next;
    }
    const next = moreHouses('Für das Ziel braucht es mehr rundum geschützte Häuser.');
    if (next) return next;
  }
  if (open('wine')) {
    const next = moreGoods('wine', Math.max(goodsNeed('wine') * 1.5, 7), 'Für den Vorrat brauchst du Wein.');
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
  // Vor dem Hunger: Sonst spräche er bei vollen Kassen nur vom Getreide, obwohl allein das Wasser zum Ziel fehlt.
  if (open('houses') && lacking('running') && houses.some((b) => b.level === FIRST_RUNNING - 1)) {
    return say('full', 'Es fehlt fließendes Wasser, und für Quellhaus, Brunnenhaus oder Leitung ist kein Platz. Reiße dort Entbehrliches ab.');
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
  const site = all.find((b) => b.type === 'monument');
  if (waiting?.id === 'monument' && site) {
    return say('wait', 'Das Wahrzeichen wächst. Halte Arbeiter, Geld und Waren bereit und lass die Zeit laufen.', { building: site.id });
  }
  const crowded = 'Es ist kein Platz mehr. Rode Wald oder reiße Entbehrliches ab.';
  if (waiting && !hasSpot('house')) return say('full', crowded);
  if (waiting) return say('wait', `Alles läuft. Lass die Zeit laufen, bis das Ziel erreicht ist: ${waiting.label}.`);
  if (free) return moreHouses('Deine Stadt ist gut versorgt und kann wachsen.') ?? makeRoom() ?? say('full', crowded);
  return say('done', 'Alle Ziele sind erreicht. Baue weiter oder wähle die nächste Mission.');

  // --- Brandschutz ---------------------------------------------------------------------

  /** Reicht dieser Schutz (Feuerwache, Arzt ...) bis zu dem Gebäude? */
  function watches(post, b) {
    const { x0, y0, x1, y1 } = coverageRect(post.type, post.x, post.y);
    const last = BUILDINGS[b.type].size - 1;
    return b.x + last >= x0 && b.x <= x1 && b.y + last >= y0 && b.y <= y1;
  }

  /** Lässt sich sofort bezahlen, besetzen und ein Jahr lang unterhalten. */
  function canAfford(type) {
    const { cost, upkeep } = BUILDINGS[type];
    const burden = upkeep * (city.settings?.upkeep ?? SETTINGS.upkeep.default);
    return city.money >= cost && city.money - cost + 12 * (net - burden) >= 0 && canStaff(type);
  }

  /** Fällt kaum ins Gewicht: Vor Seuche, Einsturz und Dieben schützt sich nur, wer es sich leisten kann. */
  function isEasy(type) {
    const { cost, upkeep } = BUILDINGS[type];
    return canAfford(type) && city.money >= EASY.money * cost && net >= EASY.net * upkeep;
  }

  /** Es brennt, und keine Feuerwache kommt hin: noch schnell eine bauen oder den Brand eindämmen. */
  function fireAlarm() {
    const b = all.find((v) => burning(v) && !entryOf(v).guarded);
    if (!b) return null;
    const name = b.type === 'house' ? 'Wohnhaus' : BUILDINGS[b.type].name;
    const idle = all.some((v) => v.type === 'firehouse' && watches(v, b));
    if (!idle && entryOf(b).connected && canAfford('firehouse') && hasSpot('firehouse', b)) {
      return say('fire', `Es brennt: ${name}! Baue schnell eine Feuerwache in die Nähe, sie löscht den Brand.`,
        { tool: 'firehouse', building: b.id });
    }
    const why = !entryOf(b).connected ? 'Ohne Straße kommt keine Feuerwache hin.'
      : idle ? 'Die Feuerwache kann nicht ausrücken.' : 'Für eine Feuerwache fehlen gerade Geld, Platz oder Leute.';
    return say('firebreak', `Es brennt: ${name}! ${why} Reiße das Gebäude ab, bevor das Feuer übergreift.`,
      { tool: 'demolish', building: b.id });
  }

  /** Risse oder Seuche, und keine Hilfe kommt hin: Hilfe bauen, wenn es ohne Not geht. */
  function damageAlarm() {
    for (const [field, services, type, text] of [
      ['cracked', ['repair'], 'engineer', 'hat Risse und stürzt bald ein. Baue schnell eine Bauhütte in die Nähe.'],
      ['sick', ['doctor', 'hospital'], 'doctor', 'ist von einer Seuche betroffen. Ein Arzt in der Nähe stoppt die Ansteckung.'],
    ]) {
      if (!isEasy(type)) continue;
      const b = all.find((v) => entryOf(v)?.[field] > 0 && entryOf(v).connected
        && !services.some((service) => entryOf(v).reachedBy.has(service))
        && !all.some((post) => post.type === type && watches(post, v)) && hasSpot(type, v));
      const name = b?.type === 'house' ? 'Ein Wohnhaus' : BUILDINGS[b?.type]?.name;
      if (b) return say(field === 'sick' ? 'plague' : 'cracks', `${name} ${text}`, { tool: type, building: b.id });
    }
    return null;
  }

  /** Schutzgebäude dort, wo es die meisten dieser Gebäude neu erreicht, aber nur ab `least` Stück. */
  function watchFor(type, exposed, least, text) {
    const { radius } = BUILDINGS[type];
    const posts = all.filter((b) => b.type === type);
    const open = exposed.filter((b) => entryOf(b).connected && !posts.some((post) => watches(post, b)));
    const around = (b) => open.filter((v) => Math.abs(v.x - b.x) <= radius && Math.abs(v.y - b.y) <= radius).length;
    const best = open.map((b) => ({ b, saved: around(b) })).filter(({ saved }) => saved >= least)
      .sort((a, b) => b.saved - a.saved).find(({ b }) => hasSpot(type, b));
    return best ? staffed(type, text, best.b) : null;
  }

  /** Rechtzeitig vor dem ersten Brand; ohne Gefahren ist fireChance überall 0. */
  function preventFires() {
    const early = HAZARDS.fire.graceMonths - city.month;
    if (early > FIRE_WARNING) return null;
    // Dauert das Sparen zu lange, bringt Wachsen die Feuerwache schneller.
    if (city.money + SAVE_MONTHS * net < BUILDINGS.firehouse.cost) return null;
    const exposed = all.filter((b) => entryOf(b)?.fireChance > 0 && !entryOf(b).guarded);
    return watchFor('firehouse', exposed, count('firehouse') === 0 ? FIRST_WATCH : NEXT_WATCH,
      early > 0 ? 'Bald kann es brennen. Eine Feuerwache verhütet Brände in ihrem Umkreis und löscht sie.'
        : 'Hier schützt noch keine Feuerwache vor Bränden. Baue eine zwischen diese Häuser.');
  }

  /** Schutz vor Seuche, Einsturz und Diebstahl, aber nur, solange die Stadt ihn nebenbei bezahlen kann. */
  function preventDangers() {
    for (const [hazard, service, type, text] of GUARDS) {
      if (HAZARDS[hazard].graceMonths - city.month > FIRE_WARNING) continue;
      if (!isEasy(type)) continue;
      const exposed = all.filter((b) => entryOf(b)?.chances[hazard] > 0 && !entryOf(b).reachedBy.has(service));
      const next = watchFor(type, exposed, NEXT_GUARD, text);
      if (next) return next;
    }
    return null;
  }

  /** Kasernen, bevor Räuber kommen; bei Überfällen „aus“ nie. */
  function defend() {
    if (!RAID_PACE[city.settings?.raids ?? SETTINGS.raids.default]) return null;
    if (info.population < RAIDS.minPopulation || RAIDS.graceMonths - city.month > RAID_WARNING) return null;
    const { base, perResident, spread, max } = RAIDS.strength;
    const strongest = Math.min(max, (base + info.population * perResident) * (1 + spread));
    const attack = info.raid?.attack ?? strongest * (info.exposed.size === 0 ? RAIDS.wallFactor : 1);
    const { garrison, cost } = BUILDINGS.barracks;
    if (count('barracks') * garrison >= attack) return null;
    if (city.money + 2 * SAVE_MONTHS * net < cost) return null;
    const coming = info.raid && `Räuber sind unterwegs: Stärke ${info.raid.attack}, deine Soldaten: ${info.defence}.`;
    return staffed('barracks', `${coming ?? 'Räuber könnten die Stadt überfallen.'} ${count('barracks') === 0
      ? 'Eine Kaserne bildet Soldaten aus, das braucht Monate.' : 'Eine weitere Kaserne oder eine rundum geschlossene Mauer hilft.'}`);
  }

  // --- Senat und Wahrzeichen -------------------------------------------------------------

  /** Der Senat, sobald er einen Rang verleihen kann, danach das Wahrzeichen und sein Baumaterial. */
  function seekRank() {
    const wantedRank = free ? RANKS.length - 1 : Math.max(goals.rank ?? 0, goals.monument ? BUILDINGS.monument.rank : 0);
    const { index, next, goals: conditions } = info.rank;
    if (next !== null && index < wantedRank && count('senate') === 0 && conditions.every((goal) => goal.done)) {
      // Erst, wenn sich der Bau in absehbarer Zeit bezahlen lässt; vorher bringt Wachsen mehr.
      if (city.money + 12 * net < BUILDINGS.senate.cost) return null;
      return grand('senate', `Die Stadt ist reif für einen neuen Rang: ${RANKS[next].name}. Verleihen kann ihn nur ein Senat.`);
    }
    if (!(free || goals.monument) || index < BUILDINGS.monument.rank) return null;
    const monument = all.find((b) => b.type === 'monument');
    if (!monument) {
      if (city.money + 12 * net < BUILDINGS.monument.cost) return null;
      return grand('monument', 'Der Rang erlaubt ein Wahrzeichen. Es wächst in Abschnitten und braucht viel Geld und Waren.');
    }
    const stage = MONUMENT_STAGES[monument.level];
    if (!stage || entryOf(monument).problem !== 'input') return null;
    const short = Object.entries(stage.goods).find(([good, amount]) =>
      city.stock[good] < Math.ceil(amount / stage.months));
    if (!short) return null;
    const [good, amount] = short;
    const reason = `Dem Wahrzeichen fehlt ${GOODS[good].name}.`;
    if (CHAINS[good]) return moreGoods(good, goodsNeed(good) + amount / stage.months, reason);
    // Ton: Die Töpfereien nehmen, was sie bekommen.
    if (hasSpot('claypit')) {
      return count('claypit') <= count('pottery') + 1 ? staffed('claypit', `${reason} Grabe am Wasser mehr Ton.`) : null;
    }
    return buyGood(good, reason);
  }

  /** Großbau: Wo kein Platz ist, weicht anderes, sobald das Geld für den Bau da ist. */
  function grand(type, text, movable = MOVABLE) {
    if (hasSpot(type)) return staffed(type, text);
    const { name, cost, size } = BUILDINGS[type];
    const found = city.money >= cost * 1.2 && canStaff(type) ? inTheWay(type, movable) : null;
    if (!found || !worthClearing(type, found[0])) return null;
    return say('rebuild', `${text} Dafür fehlt Platz: Reiße dieses Gebäude ab, bis ${size} × ${size} Felder für ${name} frei sind.`,
      { tool: 'demolish', building: found[0].id });
  }

  // --- Fließendes Wasser ------------------------------------------------------------------

  /**
   * Darf für das erste Quellhaus etwas weichen? Nur dann geht es auch allem anderen vor;
   * sonst stünde das Abgerissene gleich wieder auf dem freien Platz.
   */
  function clearsShore() {
    return count('reservoir') === 0 && city.money >= BUILDINGS.reservoir.cost * 4
      && houses.some((b) => b.level === FIRST_RUNNING - 1);
  }

  /** Quellhaus, Brunnenhaus, Aquädukt: in dieser Reihenfolge, und nur, wenn eine Leitung möglich ist. */
  function runningWater() {
    const house = houses.find((b) => lacks(b, 'running') && !all.some((post) => post.type === 'fountain' && watches(post, b)) && hasSpot('fountain', b));
    const dry = all.find((b) => entryOf(b)?.problem === 'dry');
    if (!house && !dry) return null;
    if (count('reservoir') === 0) {
      const text = 'Stadtpaläste verlangen fließendes Wasser. Es beginnt mit einem Quellhaus am Ufer.';
      if (clearsShore()) return grand('reservoir', text, [...MOVABLE, 'claypit']);
      return hasSpot('reservoir') ? staffed('reservoir', text) : null;
    }
    if (dry) {
      const length = pipeLength(dry);
      if (length === null) return null;
      const cost = length * BUILDINGS.aqueduct.cost;
      const text = `Das Brunnenhaus ist trocken. Ziehe ein Aquädukt vom Quellhaus dorthin, es darf Straßen kreuzen: etwa ${cost} Denare.`;
      return city.money >= cost ? say('aqueduct', text, { tool: 'aqueduct', building: dry.id })
        : net > 0 ? say('save', `Spare auf: ${text}`, { building: dry.id }) : null;
    }
    if (pipeLength(house) === null) return null;
    return staffed('fountain', 'Stadtpaläste verlangen fließendes Wasser. Baue ein Brunnenhaus in ihre Nähe.', house);
  }

  /** So viele Felder Aquädukt fehlen mindestens zwischen einem Quellhaus und diesem Gebäude; null = kein Weg. */
  function pipeLength(goal) {
    const { size, terrain } = city.map;
    const index = createIndex(city);
    const carries = (b) => Boolean(BUILDINGS[b?.type]?.carries?.includes('water'));
    const passable = (cell) => carries(index[cell]) || (BUILDINGS.aqueduct.on.includes(TERRAIN[terrain[cell]].id)
      && (!index[cell] || ['road', 'wall'].includes(index[cell].type)));
    const around = (cell) => [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => [(cell % size) + dx, Math.floor(cell / size) + dy])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < size && y < size).map(([x, y]) => y * size + x);
    // Vorhandene Leitung kostet nichts und kommt darum in die laufende, Neues in die nächste Runde.
    let round = [];
    index.forEach((b, cell) => { if (b?.type === 'reservoir') round.push(cell); });
    const seen = new Set(round);
    for (let length = 0; round.length; length++) {
      const later = [];
      for (const cell of round) {
        for (const next of around(cell)) {
          if (index[next] === goal) return length;
          if (seen.has(next) || !passable(next)) continue;
          if (carries(index[next])) {
            seen.add(next);
            round.push(next);
          } else later.push(next);
        }
      }
      round = later.filter((cell) => !seen.has(cell) && seen.add(cell));
    }
    return null;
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
    if (halfEmpty || storeShort(info.population)) {
      if (hasSpot('granary')) return 'granary';
      if (halfEmpty) return null;
    }
    return hasSpot('harbour') ? 'harbour' : null;
  }

  /** Der halbe Speicher, bis zu dem Schiffe liefern, reicht keine zwei Monate. */
  function storeShort(population) {
    return count('granary') * RULES.granaryCapacity * TRADE.reserve / 2 < population * grainNeed();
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
    for (const type of count('harbour') > 0 && !shipsFull ? ['granary']
      : count('harbour') > 0 ? ['harbour', 'farm', 'granary'] : ['harbour', 'farm']) {
      const { name } = BUILDINGS[type];
      const [victim] = inTheWay(type) ?? [];
      // Ein Speicher hilft bei vollen Schiffen nur, solange er auch für die Übrigen zu klein ist.
      if (type === 'granary' && shipsFull && victim && !storeShort(info.population - victim.residents)) continue;
      if (!victim || !stillShort(victim) || !worthClearing(type, victim) || !canStaff(type, Math.ceil(victim.residents * RULES.workforceShare))) continue;
      return say('rebuild', `${reason} Reiße dieses Haus ab, damit Platz für etwas Wichtigeres wird: ${name}.`,
        { tool: 'demolish', building: victim.id });
    }
    return null;
  }

  /** Fehlte das Getreide auch ohne dieses Haus? Sonst wäre der Platz umsonst frei. */
  function stillShort(victim) {
    const saved = victim.residents * grainNeed();
    return grainSupply() < info.population * grainNeed() * 1.1 - saved * 1.1
      && houses.some((b) => b !== victim && lacks(b, 'food')
        && city.stock.grain - info.consumption.grain + saved < Math.max(1, b.residents) * grainNeed());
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

  function supply(good) {
    const { need, wish } = CHAINS[good];
    const house = lacking(need);
    if (!house) return null;
    if (city.stock[good] - info.consumption[good] >= house.residents * CHAINS[good].perResident * 1.5) {
      return anotherMarket(need);
    }
    if (city.trade?.[good] === 'buy' && count('harbour') > 0 && info.trade.amounts[good] > 0) return null;
    return moreGoods(good, goodsNeed(good), wish);
  }

  /** Verbrauch je Monat aller Häuser, die diese Ware schon verlangen. */
  function goodsNeed(good) {
    const { need, perResident } = CHAINS[good];
    const from = HOUSE_LEVELS.findIndex(({ needs }) => needs.includes(need)) - 1;
    return houses.filter((b) => b.level >= from).reduce((sum, b) => sum + b.residents, 0)
      * perResident * (city.settings?.appetite ?? SETTINGS.appetite.default);
  }

  function monthly(type) {
    return count(type) * PRODUCTION[type].amount / PRODUCTION[type].months;
  }

  /** Reicht die Kasse so viele Monate, wenn alles Fehlende von dieser Ware gekauft wird? */
  function canImport(good, need, months) {
    const { buy } = TRADE.prices[good];
    const already = Math.max(0, info.trade.amounts[good] ?? 0) * buy;
    const bill = Math.max(0, need - (CHAINS[good] ? monthly(CHAINS[good].maker) : 0)) * buy;
    return city.money + months * (net + already - bill) >= 0;
  }

  /** Ware im Hafen einkaufen; null, wenn das schon läuft oder nicht geht. */
  function buyGood(good, reason) {
    if (count('harbour') === 0) return hasSpot('harbour') ? staffed('harbour', `${reason} Ein Hafen kann es einkaufen.`) : null;
    if (city.trade[good] !== 'none') return null;   // kauft schon ein oder verkauft für ein Handelsziel
    return say(`buy-${good}`, `${reason} Stelle im Hafen ${GOODS[good].name} auf Einkauf.`, { building: port().id });
  }

  function moreGoods(good, need, reason) {
    const { raw, maker, rawText, makerText } = CHAINS[good];
    const moreRaw = count(raw) === 0 || (monthly(raw) < need && count(raw) <= count(maker));
    if (moreRaw && !hasSpot(raw)) {
      return count('harbour') === 0 || canImport(good, need, 12) ? buyGood(good, reason) : null;
    }
    if (moreRaw) return staffed(raw, `${reason} ${rawText}`);
    if (monthly(maker) < need || count(maker) === 0) return staffed(maker, `${reason} ${makerText}`);
    return say('wait', `${reason} Die Betriebe arbeiten schon daran. Lass die Zeit laufen.`);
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
    // Mit gesunden Bürgern gerechnet: Eine Seuche darf nicht zu Häusern raten, die danach überzählig sind.
    const workforce = Math.floor(info.population * RULES.workforceShare);
    return workforce - info.jobs - leaving >= BUILDINGS[type].workers * RULES.minStaff;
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

  /** Im Minus kauft auch der Hafen nichts mehr ein: Teures abstoßen, bevor alles hungert. */
  function cutBack() {
    const cut = city.money < 0 && CUTS.find(([type, keep]) => count(type) > keep);
    if (!cut) return null;
    const { name, upkeep } = BUILDINGS[cut[0]];
    return say('cut', `Die Stadt macht Schulden. Reiße ab, was am ehesten entbehrlich ist: ${name}, ${upkeep} Denare Unterhalt.`,
      { tool: 'demolish', building: all.filter((b) => b.type === cut[0]).at(-1).id });
  }

  /** Alles zugebaut: ein Haus opfern, damit seine Nachbarn bekommen, was ihnen fehlt. */
  function makeRoom() {
    for (const need of ['water', 'food', 'beauty']) {
      const type = need === 'food' ? 'market' : SERVICE_ADVICE[need][0];
      const { radius, name } = BUILDINGS[type];
      const group = houses.filter((b) => lacks(b, need));
      const victim = group.find((b) => worthClearing(type, b) && (need !== 'food' || (!grainShort(b)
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
    if (potteries < Math.min(most, need)) return moreGoods('pottery', Math.min(most, need), 'Für den Verkauf brauchst du mehr Geschirr.');
    if (need <= most) return null;
    if (city.trade.clay !== 'sell') return say('sell-clay', 'Stelle im Hafen auch Ton auf Verkauf.', { building: port().id });
    const spare = count('claypit') * PRODUCTION.claypit.amount - potteries;
    return spare < most ? staffed('claypit', 'Grabe mehr Ton, als die Töpfereien brauchen, und verkaufe ihn.') : null;
  }
}
