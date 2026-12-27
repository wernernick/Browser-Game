// Colonia Aurelia – deutsche Texte zu Gebäuden, Problemen und Warnungen.
// Reine Funktionen, kein DOM. info = analyze(city) aus engine.js; nur nach einem
// Umbau oder einem Monatsbericht neu berechnen.
//
//   describeBuilding(city, info, building)  { title, text, rows: [[Begriff, Wert]], problems: [Satz] }
//   moneyWarning(city, info)                Satz oder null
//   buildProblemText(problem, type)         zu buildProblem() aus state.js
//   eventMessage(started, city)             { title, text, good } zu report.started
//   eventsRunning(city, info)               [{ type, name, text, good, months, building }]
//   undoText(info)                          zu undo(): „3 Schritte zurückgenommen, +12 Denare“

import {
  BUILDINGS, HOUSE_LEVELS, GOODS, PRODUCTION, RULES, SETTINGS, EVENTS,
} from './config.js';
import { houseStatus } from './engine.js';
import { houseLacks } from './signs.js';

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

export function describeBuilding(city, info, building) {
  const def = BUILDINGS[building.type];
  const entry = info.buildings.get(building.id);
  const result = { title: def.name, text: def.description, rows: [], problems: [] };

  if (building.type === 'house') {
    const level = HOUSE_LEVELS[building.level];
    result.title = level.name;
    result.rows.push(['Bewohner', `${Math.floor(building.residents)} / ${level.capacity}`]);
    result.rows.push(['Im Forum-Bereich', entry?.taxed ? 'ja, zahlt Steuern' : 'nein, keine Steuern']);
    const used = [];
    const appetite = settingOf(city, 'appetite') * Math.floor(building.residents);
    if (entry?.supplies.has('food')) used.push(`${decimal.format(appetite * RULES.grainPerResident)} Getreide`);
    if (entry?.supplies.has('goods')) used.push(`${decimal.format(appetite * RULES.potteryPerResident)} Geschirr`);
    if (used.length) result.rows.push(['Verbrauch je Monat', used.join(', ')]);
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

/** Laufende Ereignisse zum Anzeigen; building ist das getroffene Gebäude oder null. */
export const eventsRunning = (city, info) => info.events.map(({ type, until, target }) => {
  const { name, text, good } = EVENTS[type];
  return { type, name, text, good, months: Math.max(1, until - city.month), building: buildingOf(city, target) };
});

export function undoText({ count, money }) {
  const change = money === 0 ? '' : `, ${money > 0 ? '+' : '−'}${plural(Math.abs(money), 'Denar', 'Denare')}`;
  return `${plural(count, 'Schritt', 'Schritte')} zurückgenommen${change}`;
}
