// Colonia Aurelia – deutsche Texte zu Gebäuden, Problemen und Warnungen.
// Reine Funktionen, kein DOM. info = analyze(city) aus engine.js; nur nach einem
// Umbau oder einem Monatsbericht neu berechnen.
//
//   describeBuilding(city, info, building)  { title, text, rows: [[Begriff, Wert]], problems: [Satz] }
//   moneyWarning(city, info)                Satz oder null
//   buildProblemText(problem, type)         zu buildProblem() aus state.js
//   eventMessage(started, city)             { title, text, good } zu report.started
//   eventsRunning(city, info)               [{ type, name, text, good, months, building, note }], Brände
//                                           zuerst; note ersetzt „noch n Mon.“
//   fireNews(report, city, info)            [{ title, text, good, sound, building }] zu ignited,
//                                           extinguished, burned; info nach dem Monat
//   buildingFacts(type)                     [[Begriff, Wert]] für das Handbuch, aus config.js
//   undoText(info)                          zu undo(): „3 Schritte zurückgenommen, +12 Denare“

import {
  BUILDINGS, HOUSE_LEVELS, GOODS, PRODUCTION, RULES, SETTINGS, EVENTS, HAZARDS, TERRAIN,
} from './config.js';
import { houseStatus } from './engine.js';
import { houseLacks } from './signs.js';
import { fireTone } from './layers.js';

const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const settingOf = (city, id) => city.settings?.[id] ?? SETTINGS[id].default;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const NEED_NAMES = Object.freeze({
  water: 'Wasser (Brunnen in der Nähe)',
  food: 'Nahrung (besetzter Markt und Getreide)',
  faith: 'Glaube (Tempel in der Nähe)',
  goods: 'Geschirr (Markt, dazu Töpferei oder Hafen)',
  beauty: 'Schönheit (Garten in der Nähe)',
  bath: 'Badehaus (Therme in der Nähe)',
  culture: 'Schauspiel (Theater in der Nähe)',
  road: 'eine Straße direkt am Haus',
  residents: 'mehr Bewohner (das Haus füllt sich noch)',
});

const FULL_TEXT = {
  farm: 'Kein Platz für Getreide: Baue einen weiteren Speicher und besetze ihn.',
  claypit: 'Das Tonlager ist voll. Eine Töpferei verbraucht den Ton.',
  pottery: 'Das Geschirrlager ist voll. Es wird erst gebraucht, wenn Häuser am Markt Geschirr abnehmen.',
};

/** Name und Restdauer des Ereignisses, das dieses Gebäude lahmlegt. */
function eventProblem(city, info, building) {
  const event = info.events.find((e) => e.target === building.id);
  if (!event) return 'Dieses Gebäude steht vorübergehend still.';
  return `${EVENTS[event.type].name}! Die Reparatur dauert noch ${plural(event.until - city.month, 'Monat', 'Monate')}.`;
}

/** Wann ein Haus mit Mangel absteigt; die Geduld ist ein Regler. */
function patienceText(city, house) {
  const left = Math.max(1, settingOf(city, 'patience') + 1 - Math.floor(house.progress));
  return left === 1 ? 'Ohne Abhilfe steigt das Haus zum Monatsende ab.'
    : `Ohne Abhilfe steigt das Haus in ${left} Monaten ab.`;
}

function problemText(type, problem) {
  switch (problem) {
    case 'road': return 'Kein Straßenanschluss: Lege eine Straße direkt an das Gebäude.';
    case 'residents': return 'An dieser Straße wohnt niemand. Verbinde sie mit bewohnten Häusern.';
    case 'workers': return 'Zu wenig Arbeiter: Mehr Einwohner werden gebraucht.';
    case 'input': return 'Es fehlt Ton. Baue eine Tongrube am Wasser oder kaufe Ton im Hafen.';
    case 'full': return FULL_TEXT[type] ?? 'Das Lager ist voll.';
    default: return null;
  }
}

/** Monate, bis ein ungelöschter Brand das Gebäude zur Ruine macht. */
const monthsLeft = (burning) => Math.max(1, HAZARDS.fire.burnMonths + 1 - Math.floor(burning));
/** Name fürs Lesen: bei Häusern die Stufe. */
const nameOf = (b) => (b.type === 'house' && b.level !== undefined ? HOUSE_LEVELS[b.level].name : BUILDINGS[b.type].name);

function fireText({ burning, guarded, connected }) {
  if (guarded) return 'Es brennt! Der Löschtrupp ist da und löscht bis zum Monatsende.';
  const left = monthsLeft(burning);
  const time = left === 1 ? 'Zum Monatsende bleibt nur eine Ruine' : `In ${left} Monaten bleibt nur eine Ruine`;
  return `Es brennt! ${time}. ${connected ? 'Eine Feuerwache in der Nähe löscht den Brand.'
    : 'Ohne Straße kommt kein Löschtrupp hin.'}`;
}
const FIRE_RISK = { guarded: 'gering, Feuerwache in Reichweite', low: 'gering', mid: 'mittel', high: 'hoch' };

export function describeBuilding(city, info, building) {
  const def = BUILDINGS[building.type];
  const entry = info.buildings.get(building.id);
  const result = { title: def.name, text: def.description, rows: [], problems: [] };

  const tone = fireTone(entry);
  if (building.type === 'house') {
    const level = HOUSE_LEVELS[building.level];
    result.title = level.name;
    result.rows.push(['Bewohner', `${Math.floor(building.residents)} / ${level.capacity}`]);
  }
  if (entry?.burning > 0) {
    // Alles andere steht still, solange es brennt.
    result.problems.push(fireText(entry));
    return result;
  }
  if (building.type === 'house') {
    const level = HOUSE_LEVELS[building.level];
    result.rows.push(['Im Forum-Bereich', entry?.taxed ? 'ja, zahlt Steuern' : 'nein, keine Steuern']);
    const used = [];
    const appetite = settingOf(city, 'appetite') * Math.floor(building.residents);
    if (entry?.supplies.has('food')) used.push(`${decimal.format(appetite * RULES.grainPerResident)} Getreide`);
    if (entry?.supplies.has('goods')) used.push(`${decimal.format(appetite * RULES.potteryPerResident)} Geschirr`);
    if (used.length) result.rows.push(['Verbrauch je Monat', used.join(', ')]);
    if (tone) result.rows.push(['Brandgefahr', FIRE_RISK[tone]]);
    const names = (list) => list.map((need) => NEED_NAMES[need] ?? need).join(', ');
    // Zelte haben nichts zu verlieren, ohne Straße ziehen die Bewohner aber weg.
    const lacks = houseLacks(info, building);
    if (lacks.length) {
      result.problems.push(`Es fehlt: ${names(lacks)}.`);
      if (building.level > 0) result.problems.push(patienceText(city, building));
    }
    const { next, missing } = houseStatus(info, building);
    const wishes = missing.filter((need) => !lacks.includes(need));
    if (next !== null && wishes.length) {
      result.problems.push(`Für „${HOUSE_LEVELS[next].name}“ fehlt: ${names(wishes)}.`);
    }
    return result;
  }

  if (def.workers) result.rows.push(['Arbeiter', `${entry?.staff ?? 0} / ${def.workers}`]);
  if (def.upkeep) result.rows.push(['Unterhalt', `${decimal.format(def.upkeep * settingOf(city, 'upkeep'))} Denare je Monat`]);
  if (def.radius) result.rows.push(['Reichweite', `${def.radius} Felder`]);
  const recipe = PRODUCTION[building.type];
  if (recipe) {
    const amount = recipe.amount * (building.type === 'farm' ? info.farmFactor : 1);
    result.rows.push(['Erzeugt', `${decimal.format(amount)} ${GOODS[recipe.output].name} in ${recipe.months} Mon.`]);
    result.rows.push(['Fortschritt', `${Math.round(Math.min(1, building.progress) * 100)} %`]);
  }
  if (building.type === 'granary') result.rows.push(['Fasst', `${RULES.granaryCapacity} Getreide`]);
  if (building.type === 'harbour') {
    for (const [good, amount] of Object.entries(info.trade.amounts)) {
      const mode = city.trade[good];
      if (mode === 'none') continue;
      const moved = Math.abs(amount);
      result.rows.push([`${GOODS[good].name} (alle Häfen)`,
        moved ? `${mode === 'buy' ? 'kauft' : 'verkauft'} ${moved} je Monat`
          : mode === 'buy' ? 'kauft gerade nichts' : 'verkauft gerade nichts']);
    }
    if (Object.values(city.trade).every((mode) => mode === 'none')) {
      result.problems.push('Der Handel ruht. Lege fest, was gekauft und verkauft wird.');
    }
  }
  if (tone) result.rows.push(['Brandgefahr', FIRE_RISK[tone]]);
  const problem = entry?.problem === 'event' ? eventProblem(city, info, building)
    : problemText(building.type, entry?.problem);
  if (problem) result.problems.push(problem);
  return result;
}

/** Warnt, bevor Schulden eine Mission festfahren. */
export function moneyWarning(city, info) {
  const loss = info.upkeep - info.taxes + info.trade.cost - info.trade.income;
  if (city.money < 0) return 'Die Kasse ist leer! Reiße Teures ab oder fange neu an.';
  if (loss > 0 && city.money < loss * 12) {
    return `Das Geld wird knapp: ${plural(loss, 'Denar', 'Denare')} Verlust je Monat.`;
  }
  return null;
}

export function buildProblemText(problem, type) {
  const def = BUILDINGS[type];
  switch (problem) {
    case 'outside': return 'Das passt nicht mehr auf die Karte.';
    case 'occupied': return 'Hier steht schon etwas.';
    case 'terrain': return type === 'farm' ? 'Ein Weizenhof braucht Ackerland auf allen Feldern.'
      : 'Auf diesem Gelände kann nicht gebaut werden.';
    case 'water': return `${def.name}: nur direkt am Wasser.`;
    case 'money': return `Zu wenig Denare: ${def.name} kostet ${def.cost}.`;
    default: return 'Hier kann nicht gebaut werden.';
  }
}

const buildingOf = (city, id) => city.buildings.find((b) => b.id === id) ?? null;

export function eventMessage({ type, target, money }, city) {
  const { name, text, good } = EVENTS[type];
  const building = buildingOf(city, target);
  return {
    title: building ? `${name}: ${BUILDINGS[building.type].name}` : name,
    text: money > 0 ? `${text} +${plural(money, 'Denar', 'Denare')}` : text,
    good,
  };
}

/** Brände zum Antippen, ungeschützte zuerst; höchstens zwei Chips, damit die Karte frei bleibt. */
function firesRunning(city, info) {
  const fires = city.buildings.map((building) => ({ building, entry: info.buildings.get(building.id) }))
    .filter(({ entry }) => entry?.burning > 0)
    .sort((a, b) => a.entry.guarded - b.entry.guarded || b.entry.burning - a.entry.burning)
    .map(({ building, entry }) => {
      const months = monthsLeft(entry.burning);
      return {
        type: 'fire', name: `Brand: ${nameOf(building)}`, text: fireText(entry), good: false, months, building,
        note: entry.guarded ? 'wird gelöscht' : `noch ${months} Mon.`,
      };
    });
  if (fires.length <= 2) return fires;
  return [fires[0], { ...fires[1], name: `${fires.length - 1} weitere Brände`, note: '' }];
}

/** Laufende Brände und Ereignisse zum Anzeigen; building ist das getroffene Gebäude oder null. */
export const eventsRunning = (city, info) => [...firesRunning(city, info), ...info.events.map(({ type, until, target }) => {
  const { name, text, good } = EVENTS[type];
  return { type, name, text, good, months: Math.max(1, until - city.month), building: buildingOf(city, target) };
})];

/** Was in diesem Monat brannte. building: wohin ein Tipp springt, oder null. */
export function fireNews({ ignited, extinguished, burned }, city, info) {
  const news = [];
  const names = (list) => {
    const [first, ...others] = list;
    return `${first.type === 'house' ? 'Wohnhaus' : BUILDINGS[first.type].name}${others.length ? ` und ${others.length} weitere` : ''}`;
  };
  if (burned.length) {
    const { x, y } = burned[0];
    news.push({
      title: `Abgebrannt: ${names(burned)}`, text: 'Die Ruine lässt sich kostenlos abreißen.', good: false, sound: 'collapse',
      building: city.buildings.find((b) => b.type === 'ruin' && b.x === x && b.y === y) ?? null,
    });
  }
  if (ignited.length) {
    // Ein ungeschützter Brand geht vor, denn nur dort kann man etwas tun.
    const entryOf = ({ id }) => info.buildings.get(id);
    const list = [...ignited].sort((a, b) => Boolean(entryOf(a)?.guarded) - Boolean(entryOf(b)?.guarded));
    news.push({
      title: `Es brennt: ${names(list)}`,
      text: entryOf(list[0])?.guarded ? 'Der Löschtrupp ist unterwegs.' : 'Keine Feuerwache erreicht den Brand!',
      good: false, sound: 'alarm', building: buildingOf(city, list[0].id),
    });
  }
  if (extinguished.length) {
    news.push({
      title: `Gelöscht: ${names(extinguished)}`, text: 'Der Brand ist aus, nichts ging verloren.', good: true, sound: 'extinguish',
      building: buildingOf(city, extinguished[0].id),
    });
  }
  return news;
}

/** Steckbrief eines Gebäudes, allein aus config.js: Neue Gebäude brauchen hier nichts. */
export function buildingFacts(type) {
  const def = BUILDINGS[type];
  const rows = [['Kosten', plural(def.cost, 'Denar', 'Denare')]];
  if (def.upkeep) rows.push(['Unterhalt', `${plural(def.upkeep, 'Denar', 'Denare')} je Monat`]);
  if (def.workers) rows.push(['Arbeiter', String(def.workers)]);
  rows.push(['Größe', `${def.size} × ${def.size}`]);
  if (def.radius) rows.push(['Reichweite', `${def.radius} Felder`]);
  const recipe = PRODUCTION[type];
  if (recipe) {
    if (recipe.input) rows.push(['Verbraucht', `${recipe.inputAmount} ${GOODS[recipe.input].name}`]);
    rows.push(['Erzeugt', `${recipe.amount} ${GOODS[recipe.output].name} in ${plural(recipe.months, 'Monat', 'Monaten')}`]);
  }
  if (type === 'granary') rows.push(['Fasst', `${RULES.granaryCapacity} Getreide`]);
  const place = [];
  const ground = Object.values(TERRAIN).filter((t) => t.buildable);
  if (def.on.length < ground.length) place.push(`nur auf ${ground.filter((t) => def.on.includes(t.id)).map((t) => t.name).join(', ')}`);
  if (def.nextTo) place.push(`direkt am ${Object.values(TERRAIN).find((t) => t.id === def.nextTo).name}`);
  if (def.road) place.push('an einer Straße');
  if (place.length) rows.push(['Standort', place.join(', ')]);
  const rate = HAZARDS.fire.rates[type];
  if (rate !== undefined) rows.push(['Kann brennen', 'ja']);
  return rows;
}

export function undoText({ count, money }) {
  const change = money === 0 ? '' : `, ${money > 0 ? '+' : '−'}${plural(Math.abs(money), 'Denar', 'Denare')}`;
  return `${plural(count, 'Schritt', 'Schritte')} zurückgenommen${change}`;
}
