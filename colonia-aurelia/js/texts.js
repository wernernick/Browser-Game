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
//   cityNews(report, city, info)            [{ title, text, good, sound, building }]: Schäden, Überfälle, Rang und
//                                           Monument eines Monats, Dringendes zuerst; info nach dem Monat
//   raidText(raid, defence)                 Satz zum angekündigten Überfall
//   rankText(city, info)                    { name, note } für das Fenster „Stadt“
//   goalsNote(level, city)                  Hinweis, wenn ein Ziel der Mission gerade entfällt, sonst null
//   buildingFacts(type)                     [[Begriff, Wert]] für das Handbuch, aus config.js
//   undoText(info)                          zu undo(): „3 Schritte zurückgenommen, +12 Denare“

import {
  BUILDINGS, COMBINED, HOUSE_LEVELS, GOODS, MONUMENT_STAGES, PRODUCTION, RAIDS, RANKS, RULES, SETTINGS, EVENTS, HAZARDS, TERRAIN,
} from './config.js';
import { houseStatus } from './engine.js';
import { houseLacks } from './signs.js';
import { hazardTone } from './layers.js';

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
  oil: 'Öl (Markt, dazu Ölmühle oder Hafen)',
  doctor: 'Arzt (in der Nähe)',
  running: 'fließendes Wasser (Brunnenhaus in der Nähe)',
  school: 'Schule (in der Nähe)',
  wine: 'Wein (Markt, dazu Kelterei oder Hafen)',
  library: 'Bibliothek (in der Nähe)',
  road: 'eine Straße direkt am Haus',
  residents: 'mehr Bewohner (das Haus füllt sich noch)',
});

const FULL_TEXT = {
  farm: 'Kein Platz für Getreide: Baue einen weiteren Speicher und besetze ihn.',
  claypit: 'Das Tonlager ist voll. Eine Töpferei verbraucht den Ton.',
  pottery: 'Das Geschirrlager ist voll. Es wird erst gebraucht, wenn Häuser am Markt Geschirr abnehmen.',
  olivegrove: 'Das Olivenlager ist voll. Eine Ölmühle verbraucht die Oliven.',
  oilpress: 'Das Öllager ist voll. Öl brauchen erst Residenzen und Paläste, der Hafen verkauft den Rest.',
  vineyard: 'Das Traubenlager ist voll. Eine Kelterei verbraucht die Trauben.',
  winery: 'Das Weinlager ist voll. Wein brauchen erst Patrizierpaläste, der Hafen verkauft den Rest.',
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

/** Welche Ware fehlt und woher sie kommt. */
function inputText(type) {
  const { input } = PRODUCTION[type];
  const source = Object.keys(PRODUCTION).find((id) => PRODUCTION[id].output === input);
  const { name, nextTo } = BUILDINGS[source];
  const article = { claypit: 'eine', olivegrove: 'einen', vineyard: 'einen' }[source] ?? 'mehr';
  return `Es fehlt: ${GOODS[input].name}. Baue ${article} ${name}${nextTo === 'water' ? ' am Wasser' : ''} oder kaufe die Ware im Hafen.`;
}

function problemText(type, problem) {
  switch (problem) {
    case 'road': return 'Kein Straßenanschluss: Lege eine Straße direkt an das Gebäude.';
    case 'residents': return 'An dieser Straße wohnt niemand. Verbinde sie mit bewohnten Häusern.';
    case 'workers': return 'Zu wenig Arbeiter: Mehr Einwohner werden gebraucht.';
    case 'input': return inputText(type);
    case 'dry': return 'Kein Wasser: Verbinde das Brunnenhaus über Aquädukte mit einem besetzten Quellhaus.';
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

/** Risse und Seuche: was gerade geschieht und was hilft. */
function crackText({ cracked, reachedBy, connected }) {
  if (reachedBy.has('repair')) return 'Risse im Mauerwerk! Die Baumeister bessern sie bis zum Monatsende aus.';
  const left = Math.max(1, HAZARDS.collapse.months + 1 - Math.floor(cracked));
  return `Risse im Mauerwerk! ${left === 1 ? 'Zum Monatsende' : `In ${left} Monaten`} stürzt das Gebäude ein. ${connected
    ? 'Eine Bauhütte in der Nähe repariert es.' : 'Ohne Straße kommen keine Baumeister hin.'}`;
}
function sickText({ sick, reachedBy }) {
  if (reachedBy.has('hospital')) return 'Seuche! Das Hospital heilt die Bewohner bis zum Monatsende.';
  const { months, monthsWithDoctor } = HAZARDS.plague;
  const doctor = reachedBy.has('doctor');
  const left = Math.max(1, (doctor ? monthsWithDoctor : months) + 1 - Math.floor(sick));
  return `Seuche! ${doctor ? 'Der Arzt ist da, sie dauert' : 'Sie dauert'} noch ${plural(left, 'Monat', 'Monate')}. Niemand hier arbeitet oder zahlt Steuern. ${doctor
    ? '' : 'Ein Hospital in der Nähe heilt sofort, ein Arzt schneller.'}`.trim();
}

const RISK = { guarded: 'gering, geschützt', low: 'gering', mid: 'mittel', high: 'hoch' };
const RISK_NAMES = { fire: 'Brandgefahr', collapse: 'Einsturzgefahr', plague: 'Seuchengefahr', crime: 'Diebstahl' };
const riskRows = (entry) => Object.keys(HAZARDS).flatMap((id) => {
  const tone = hazardTone(entry, id);
  return RISK[tone] ? [[RISK_NAMES[id] ?? HAZARDS[id].name, RISK[tone]]] : [];
});

const SIDE_NAMES = { north: 'Norden', east: 'Osten', south: 'Süden', west: 'Westen' };
export function raidText({ attack }, defence) {
  return defence >= attack ? `Angriff ${attack} gegen ${plural(defence, 'Soldat', 'Soldaten')}: Das reicht zur Abwehr.`
    : `Angriff ${attack} gegen ${plural(defence, 'Soldat', 'Soldaten')}: Es fehlen ${attack - defence}. Kasernen bilden Soldaten aus, eine geschlossene Mauer schwächt den Angriff.`;
}

const goodsText = (goods) => Object.entries(goods).filter(([, n]) => n > 0).map(([good, n]) => `${n} ${GOODS[good].name}`);
/** Stand der Baustelle: Zeilen und Hinweis. */
function monumentInfo(city, info, building, problem) {
  const total = MONUMENT_STAGES.length;
  const rows = [['Fertige Abschnitte', `${building.level} / ${total}`]];
  const stage = MONUMENT_STAGES[building.level];
  if (!stage) return { rows, problems: [], text: 'Das Wahrzeichen ist vollendet. Es macht die Stadt unsterblich.' };
  rows.push(['Im Bau', `${stage.name}, ${Math.round(building.progress * 100)} %`]);
  rows.push(['Braucht insgesamt', [`${stage.money} Denare`, ...goodsText(stage.goods)].join(', ')]);
  return { rows, problems: problem === 'input' ? [`Der Bau ruht: Es fehlen Denare oder Waren (${Object.keys(stage.goods).map((good) => GOODS[good].name).join(', ')}).`] : [] };
}

export function rankText(city, info) {
  const { index, next } = info.rank;
  const senate = city.buildings.some((b) => b.type === 'senate' && info.buildings.get(b.id)?.active);
  const { name, gift } = RANKS[next ?? index];
  return {
    name: RANKS[index].name,
    note: next === null ? 'Höher kann eine Stadt nicht steigen.'
      : `Nächster Rang: ${name}, dazu ${gift} Denare. ${senate ? 'Der Senat verleiht ihn zum Monatsende.' : 'Verliehen wird er nur mit einem besetzten Senat.'}`,
  };
}

export const goalsNote = (level, city) => (level.goals?.repelled && city.settings?.raids === 'off'
  ? 'Überfälle sind ausgeschaltet. Darum entfällt das Ziel „Abgewehrte Überfälle“, die übrigen genügen zum Sieg.' : null);

export function describeBuilding(city, info, building) {
  const def = BUILDINGS[building.type];
  const entry = info.buildings.get(building.id);
  const result = { title: def.name, text: def.description, rows: [], problems: [] };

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
  if (entry?.cracked > 0) result.problems.push(crackText(entry));
  if (entry?.sick > 0) result.problems.push(sickText(entry));
  if (building.type === 'house') {
    const level = HOUSE_LEVELS[building.level];
    result.rows.push(['Im Forum-Bereich', entry?.taxed ? 'ja, zahlt Steuern' : 'nein, keine Steuern']);
    const used = [];
    const appetite = settingOf(city, 'appetite') * Math.floor(building.residents);
    if (entry?.supplies.has('food')) used.push(`${decimal.format(appetite * RULES.grainPerResident)} Getreide`);
    if (entry?.supplies.has('goods')) used.push(`${decimal.format(appetite * RULES.potteryPerResident)} Geschirr`);
    if (entry?.supplies.has('oil')) used.push(`${decimal.format(appetite * RULES.oilPerResident)} Öl`);
    if (entry?.supplies.has('wine')) used.push(`${decimal.format(appetite * RULES.winePerResident)} Wein`);
    if (used.length) result.rows.push(['Verbrauch je Monat', used.join(', ')]);
    result.rows.push(...riskRows(entry));
    if (entry?.sick > 0) return result;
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
  if (building.type === 'monument') {
    const site = monumentInfo(city, info, building, entry?.problem);
    result.rows.push(...site.rows);
    result.problems.push(...site.problems);
    if (site.text) result.text = site.text;
  }
  if (def.garrison) {
    result.rows.push(['Soldaten', `${Math.floor(building.residents)} / ${def.garrison}`]);
    if (settingOf(city, 'raids') === 'off') result.problems.push('Überfälle sind ausgeschaltet. Darum wird hier niemand ausgebildet.');
    else if (info.raid) result.problems.push(`Überfall aus ${SIDE_NAMES[info.raid.from]}. ${raidText(info.raid, info.defence)}`);
  }
  if (building.type === 'senate') result.rows.push(['Rang der Stadt', RANKS[info.rank.index].name]);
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
  result.rows.push(...riskRows(entry));
  const problem = building.type === 'monument' && entry?.problem === 'input' ? null : entry?.problem === 'event' ? eventProblem(city, info, building)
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
    case 'single': return `${def.name}: Davon kann es nur einen Bau in der Stadt geben.`;
    case 'rank': return `${def.name}: erst ab dem Rang „${RANKS[def.rank].name}“. Ränge verleiht der Senat.`;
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

/** Je Schaden ein Chip, der zum dringendsten Fall springt. */
function damageRunning(city, info, field, describe) {
  const hurt = city.buildings.map((building) => ({ building, entry: info.buildings.get(building.id) }))
    .filter(({ entry }) => entry?.[field] > 0);
  if (!hurt.length) return [];
  const list = hurt.map(({ building, entry }) => ({ building, entry, ...describe(entry) }))
    .sort((a, b) => a.helped - b.helped || b.entry[field] - a.entry[field]);
  const [{ building, entry, text, type, one, many }] = list;
  return [{
    type, name: list.length === 1 ? `${one}: ${nameOf(building)}` : `${list.length} ${many}`, text, good: false,
    months: entry[field], building, note: list.every(({ helped }) => helped) ? 'Hilfe ist da' : '',
  }];
}
const cracksRunning = (city, info) => damageRunning(city, info, 'cracked', (entry) => ({
  type: 'cracked', one: 'Risse', many: 'Gebäude mit Rissen', text: crackText(entry), helped: entry.reachedBy.has('repair'),
}));
const plagueRunning = (city, info) => damageRunning(city, info, 'sick', (entry) => ({
  type: 'sick', one: 'Seuche', many: 'kranke Häuser', text: sickText(entry), helped: entry.reachedBy.has('hospital') || entry.reachedBy.has('doctor'),
}));

/** Der angekündigte Überfall; cell: Einfallsort, zu dem ein Tipp springt. */
function raidRunning(city, info) {
  if (!info.raid) return [];
  const { from, arrives, attack, entry } = info.raid;
  const months = Math.max(1, arrives - city.month);
  return [{
    type: 'raid', name: `Überfall aus ${SIDE_NAMES[from]}`, text: raidText(info.raid, info.defence), good: false, months, building: null, cell: entry,
    note: `${info.defence >= attack ? 'Abwehr steht' : `${info.defence}/${attack} Soldaten`}, ${months} Mon.`,
  }];
}

/** Laufende Schäden, Überfall und Ereignisse zum Anzeigen; building ist das getroffene Gebäude oder null. */
export const eventsRunning = (city, info) => [
  ...firesRunning(city, info), ...raidRunning(city, info), ...plagueRunning(city, info), ...cracksRunning(city, info), ...info.events.map(({ type, until, target }) => {
  const { name, text, good } = EVENTS[type];
  return { type, name, text, good, months: Math.max(1, until - city.month), building: buildingOf(city, target) };
  }),
];

const names = ([first, ...others]) => `${first.type === 'house' ? 'Wohnhaus' : BUILDINGS[first.type].name}${others.length ? ` und ${others.length} weitere` : ''}`;
const wreckAt = (city, { x, y }) => city.buildings.find((b) => ['ruin', 'rubble'].includes(b.type) && b.x === x && b.y === y) ?? null;

/** Was in diesem Monat brannte. building: wohin ein Tipp springt, oder null. */
function fireNews({ ignited, extinguished, burned }, city, info) {
  const news = [];
  if (burned.length) {
    news.push({
      title: `Abgebrannt: ${names(burned)}`, text: 'Die Ruine lässt sich kostenlos abreißen.', good: false, sound: 'collapse',
      building: wreckAt(city, burned[0]),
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

function raidNews({ raidWarning, raid }, city, info) {
  const news = [];
  if (raid) {
    const { from, attack, defence, won, soldiersLost, loot, destroyed } = raid;
    const fallen = soldiersLost ? ` ${plural(soldiersLost, 'Soldat kehrt', 'Soldaten kehren')} nicht zurück.` : '';
    news.push(won ? {
      title: `Überfall aus ${SIDE_NAMES[from]} abgewehrt`, text: `Angriff ${attack} gegen ${plural(defence, 'Soldat', 'Soldaten')}.${fallen}`,
      good: true, sound: 'battle-won', building: null,
    } : {
      title: `Räuber aus ${SIDE_NAMES[from]} plündern die Stadt`,
      text: `Angriff ${attack} gegen ${plural(defence, 'Soldat', 'Soldaten')}.${loot ? ` ${plural(loot, 'Denar', 'Denare')} geraubt.` : ''}${
        destroyed.length ? ` Zerstört: ${names(destroyed)}.` : ''}${fallen}`,
      good: false, sound: 'battle-lost', building: destroyed.length ? wreckAt(city, destroyed[0]) : null,
    });
  }
  if (raidWarning && info.raid) {
    const { from, arrives, entry } = info.raid;
    news.push({
      title: `Späher melden Räuber aus ${SIDE_NAMES[from]}`,
      text: `Sie greifen in ${plural(Math.max(1, arrives - city.month), 'Monat', 'Monaten')} an. ${raidText(info.raid, info.defence)}`,
      good: false, sound: 'horn', building: null, cell: entry,
    });
  }
  return news;
}

function damageNews({ cracked, repaired, collapsed, sickened, healed, robbed }, city, info) {
  const news = [];
  const helped = (list, ...services) => list.every(({ id }) => services.some((s) => info.buildings.get(id)?.reachedBy.has(s)));
  // Zuerst zeigen, wo niemand hilft.
  const urgent = (list, ...services) => list.find((item) => !helped([item], ...services)) ?? list[0];
  if (collapsed.length) {
    news.push({ title: `Eingestürzt: ${names(collapsed)}`, text: 'Den Schutt reißt du kostenlos ab. Eine Bauhütte beugt vor.', good: false, sound: 'collapse', building: wreckAt(city, collapsed[0]) });
  }
  if (sickened.length) {
    const safe = helped(sickened, 'doctor', 'hospital');
    news.push({ title: `Seuche: ${names(sickened)}`, text: safe ? 'Die Kranken werden schon versorgt.' : 'Weder Arzt noch Hospital erreichen die Kranken!', good: false, sound: 'sick', building: buildingOf(city, urgent(sickened, 'doctor', 'hospital').id) });
  }
  if (cracked.length) {
    news.push({ title: `Risse: ${names(cracked)}`, text: helped(cracked, 'repair') ? 'Die Baumeister sind schon unterwegs.' : `Ohne Bauhütte stürzt der Bau in ${HAZARDS.collapse.months} Monaten ein!`, good: false, sound: 'crack', building: buildingOf(city, urgent(cracked, 'repair').id) });
  }
  if (robbed.length) {
    const sum = robbed.reduce((n, { money }) => n + money, 0);
    news.push({ title: 'Diebstahl', text: `Diebe erbeuten ${plural(sum, 'Denar', 'Denare')} aus der Stadtkasse. Eine Präfektur in der Nähe hält sie fern.`, good: false, sound: 'theft', building: buildingOf(city, robbed[0].id) });
  }
  if (repaired.length) news.push({ title: `Repariert: ${names(repaired)}`, text: 'Die Risse sind ausgebessert.', good: true, sound: 'good', building: buildingOf(city, repaired[0].id) });
  const well = healed.filter(({ id }) => !sickened.some((s) => s.id === id));
  if (well.length) news.push({ title: `Wieder gesund: ${names(well)}`, text: 'Die Bewohner arbeiten wieder.', good: true, sound: 'good', building: buildingOf(city, well[0].id) });
  return news;
}

function progressNews({ promoted, stageDone }, city) {
  const news = [];
  if (promoted !== null) {
    const { name, gift } = RANKS[promoted];
    news.push({ title: `Neuer Rang: ${name}`, text: `Der Senat ehrt deine Stadt mit ${plural(gift, 'Denar', 'Denaren')}.`, good: true, sound: 'rank', building: null });
  }
  if (stageDone !== null) {
    const done = stageDone === MONUMENT_STAGES.length;
    news.push({
      title: done ? `${BUILDINGS.monument.name} vollendet` : `Bauabschnitt fertig: ${MONUMENT_STAGES[stageDone - 1].name}`,
      text: done ? 'Dein Wahrzeichen steht!' : `Als Nächstes: ${MONUMENT_STAGES[stageDone].name}.`,
      good: true, sound: done ? 'rank' : 'stage', building: city.buildings.find((b) => b.type === 'monument') ?? null,
    });
  }
  return news;
}

export function cityNews(report, city, info) {
  const news = [...raidNews(report, city, info), ...fireNews(report, city, info), ...damageNews(report, city, info), ...progressNews(report, city)];
  // Schlechtes zuerst: Klang und Sprung gehören zur ersten Meldung.
  return [...news.filter((n) => !n.good), ...news.filter((n) => n.good)];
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
  if (def.garrison) rows.push(['Bildet aus', `${RAIDS.recruits} Soldaten je Monat, bis ${def.garrison}`]);
  if (def.extra) rows.push(['Liefert auch', NEED_NAMES[def.extra].split(' (')[0]]);
  const joined = Object.entries(COMBINED).filter(([, { of }]) => of.includes(type)).map(([id]) => BUILDINGS[id].name);
  if (joined.length) rows.push(['Lässt sich kreuzen', joined.join(', ')]);
  if (def.single) rows.push(['Anzahl', 'nur einmal je Stadt']);
  if (def.rank) rows.push(['Verfügbar', `ab Rang „${RANKS[def.rank].name}“`]);
  const risks = Object.keys(HAZARDS).filter((id) => Object.hasOwn(HAZARDS[id].rates, type)).map((id) => HAZARDS[id].name);
  if (risks.length) rows.push(['Gefahren', risks.join(', ')]);
  return rows;
}

export function undoText({ count, money }) {
  const change = money === 0 ? '' : `, ${money > 0 ? '+' : '−'}${plural(Math.abs(money), 'Denar', 'Denare')}`;
  return `${plural(count, 'Schritt', 'Schritte')} zurückgenommen${change}`;
}
