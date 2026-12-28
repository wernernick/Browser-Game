// Colonia Aurelia – Definitionen und Grundwerte.
// Nur Daten: kein DOM, keine Imports. Werte mit simulierten Partien abgestimmt.

/** Gelände: ein Zeichen je Feld in city.map.terrain (zeilenweise). */
export const TERRAIN = Object.freeze({
  '.': Object.freeze({ id: 'grass',   name: 'Wiese',    buildable: true }),
  'f': Object.freeze({ id: 'fertile', name: 'Ackerland', buildable: true }),
  't': Object.freeze({ id: 'trees',   name: 'Wald',     buildable: false, clearCost: 5 }),
  '~': Object.freeze({ id: 'water',   name: 'Wasser',   buildable: false }),
  'r': Object.freeze({ id: 'rock',    name: 'Fels',     buildable: false }),
});

export const MAP = Object.freeze({ minSize: 12, maxSize: 40, defaultSize: 24 });

export const ECONOMY = Object.freeze({
  startMoney: 1200,
  refundRatio: 0.5,          // Erstattung beim Abriss (abgerundet)
  maxValue: 1e12,
});

export const TIME = Object.freeze({
  secondsPerMonth: 10,        // bei Tempo 1
  speeds: Object.freeze([0, 1, 3]),
});

/**
 * Gebäude. size = Kantenlänge in Feldern, upkeep = Denare je Monat.
 * on: Gelände unter dem Gebäude (alle Felder). nextTo: Gelände, das angrenzen muss.
 * service/radius: versorgt Häuser im Umkreis. road: braucht Straßenanschluss.
 * placeable: false = kann man nicht bauen, es entsteht im Spiel.
 */
const building = (def) => Object.freeze({
  size: 1, workers: 0, upkeep: 0, road: true, placeable: true, on: Object.freeze(['grass', 'fertile']), ...def,
});

export const BUILDINGS = Object.freeze({
  road:    building({ name: 'Straße',     description: 'Verbindet Gebäude.', cost: 4, road: false }),
  house:   building({ name: 'Wohnplatz',  description: 'Hier siedeln Bürger.', cost: 15 }),
  well:    building({ name: 'Brunnen',    description: 'Wasser für Häuser in der Nähe.', cost: 40, upkeep: 1, road: false, service: 'water', radius: 3 }),
  farm:    building({ name: 'Weizenhof',  description: 'Erntet Getreide auf Ackerland.', cost: 150, size: 2, workers: 8, upkeep: 4, on: Object.freeze(['fertile']) }),
  granary: building({ name: 'Speicher',   description: 'Lagert Getreide.', cost: 160, size: 2, workers: 4, upkeep: 3 }),
  market:  building({ name: 'Markt',      description: 'Verteilt Nahrung und Waren.', cost: 120, workers: 5, upkeep: 4, service: 'food', radius: 6 }),
  temple:  building({ name: 'Tempel',     description: 'Beistand der Götter.', cost: 300, size: 2, workers: 4, upkeep: 8, service: 'faith', radius: 7 }),
  claypit: building({ name: 'Tongrube',   description: 'Gräbt Ton am Wasser.', cost: 140, workers: 6, upkeep: 3, nextTo: 'water' }),
  pottery: building({ name: 'Töpferei',   description: 'Macht aus Ton Geschirr.', cost: 180, workers: 6, upkeep: 3 }),
  forum:   building({ name: 'Forum',      description: 'Zieht Steuern im Umkreis ein.', cost: 200, size: 2, workers: 6, upkeep: 6, service: 'tax', radius: 8 }),
  garden:  building({ name: 'Garten',     description: 'Verschönert die Nachbarschaft.', cost: 25, road: false, service: 'beauty', radius: 2 }),
  baths:   building({ name: 'Therme',     description: 'Badehaus: hält die Bürger gesund.', cost: 350, size: 2, workers: 6, upkeep: 10, service: 'bath', radius: 6 }),
  theatre: building({ name: 'Theater',    description: 'Schauspiel für die Nachbarschaft.', cost: 450, size: 2, workers: 8, upkeep: 12, service: 'culture', radius: 7 }),
  firehouse: building({ name: 'Feuerwache', description: 'Verhütet Brände im Umkreis und löscht sie.', cost: 180, workers: 5, upkeep: 5, service: 'fire', radius: 7 }),
  harbour: building({ name: 'Hafen',      description: 'Kauft und verkauft Waren per Schiff.', cost: 300, size: 2, workers: 8, upkeep: 6, nextTo: 'water' }),
  ruin:    building({ name: 'Brandruine', description: 'Abreißen, um hier neu zu bauen.', cost: 0, road: false, placeable: false }),
});

/**
 * Stufen der Wohnhäuser (building.level = Index). needs: nötige Versorgung.
 * tax = Denare je Einwohner und Monat (nur im Umkreis eines Forums).
 * Neue Stufen nur hinten anfügen und die Bedürfnisse der alten nicht ändern:
 * gespeicherte Städte merken sich den Index.
 */
export const HOUSE_LEVELS = Object.freeze([
  Object.freeze({ name: 'Zelt',     capacity: 5,  tax: 0.1, needs: Object.freeze([]) }),
  Object.freeze({ name: 'Hütte',    capacity: 10, tax: 0.15, needs: Object.freeze(['water']) }),
  Object.freeze({ name: 'Haus',     capacity: 18, tax: 0.2, needs: Object.freeze(['water', 'food']) }),
  Object.freeze({ name: 'Stadthaus', capacity: 26, tax: 0.3, needs: Object.freeze(['water', 'food', 'faith']) }),
  Object.freeze({ name: 'Villa',    capacity: 32, tax: 0.4, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty']) }),
  Object.freeze({ name: 'Domus',    capacity: 38, tax: 0.5, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty', 'bath']) }),
  Object.freeze({ name: 'Palast',   capacity: 44, tax: 0.6, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty', 'bath', 'culture']) }),
]);

/** Gemeinsame Lagerbestände der Stadt. */
export const GOODS = Object.freeze({
  grain:   Object.freeze({ name: 'Getreide' }),
  clay:    Object.freeze({ name: 'Ton' }),
  pottery: Object.freeze({ name: 'Geschirr' }),
});

/**
 * Betriebe. Ein Durchgang dauert `months` bei voller Besetzung und verbraucht
 * `input`, sobald er fertig ist. Fehlt Material oder Lagerplatz, wartet er.
 */
export const PRODUCTION = Object.freeze({
  farm:    Object.freeze({ months: 3, output: 'grain', amount: 48 }),
  claypit: Object.freeze({ months: 1, output: 'clay', amount: 10 }),
  pottery: Object.freeze({ months: 1, input: 'clay', inputAmount: 10, output: 'pottery', amount: 10 }),
});

/** Regeln der Simulation (engine.js). */
export const RULES = Object.freeze({
  workforceShare: 0.5,       // Anteil der Einwohner, der arbeitet
  minStaff: 0.5,             // ab diesem Anteil besetzt wirken Dienste und Speicher
  leaversPerMonth: 3,        // Wegzug je Haus ohne Straßenanschluss
  grainPerResident: 0.2,     // je Monat, nur Häuser, die Nahrung brauchen
  potteryPerResident: 0.03,  // je Monat, nur Häuser, die Waren brauchen
  granaryCapacity: 200,      // Getreide je besetztem Speicher
  goodsCapacity: 100,        // Ton und Geschirr, stadtweit
  /** Wer bei Arbeitermangel zuerst Leute bekommt. */
  workPriority: Object.freeze(['farm', 'granary', 'market', 'firehouse', 'forum', 'temple', 'claypit', 'pottery', 'harbour', 'baths', 'theatre']),
});

/**
 * Handel (city.trade, je Ware 'none' | 'buy' | 'sell'). Jeder besetzte Hafen
 * bewegt bis zu `amount` Einheiten je Ware und Monat. Verkauft wird nur, was über
 * `reserve` × Lagerplatz liegt, gekauft nur bis dorthin.
 */
export const TRADE = Object.freeze({
  amount: 40,
  reserve: 0.5,
  // Denare je Einheit. Jeder Verkaufspreis bleibt auch mit Händlerflotte unter dem
  // Kaufpreis, und Ton zu kaufen kostet so viel, wie das Geschirr daraus einbringt.
  prices: Object.freeze({
    grain:   Object.freeze({ buy: 0.5, sell: 0.35 }),
    clay:    Object.freeze({ buy: 2, sell: 0.6 }),
    pottery: Object.freeze({ buy: 4, sell: 2 }),
  }),
});
export const TRADE_MODES = Object.freeze(['none', 'buy', 'sell']);

/**
 * Regler je Stadt (city.settings), jederzeit änderbar; nur startMoney wirkt allein
 * beim Start. patience, growth sind absolute Werte, die übrigen Faktoren.
 */
const setting = (name, description, standard, options) => Object.freeze({
  name, description, default: standard,
  options: Object.freeze(options.map(([value, label]) => Object.freeze({ value, label }))),
});
export const SETTINGS = Object.freeze({
  patience: setting('Geduld der Bewohner', 'Monate mit Mangel, bevor ein Haus absteigt.', 2,
    [[0, 'keine'], [1, 'wenig'], [2, 'normal'], [4, 'viel'], [8, 'sehr viel']]),
  growth: setting('Zuzug', 'Neue Bewohner je Haus und Monat.', 1,
    [[1, 'normal'], [2, 'schnell'], [3, 'sehr schnell']]),
  appetite: setting('Verbrauch', 'Bedarf an Getreide und Geschirr.', 1,
    [[0.5, 'halb'], [0.75, 'wenig'], [1, 'normal'], [1.25, 'viel'], [1.5, 'sehr viel']]),
  taxes: setting('Steuern', 'Einnahmen aus Steuern.', 1,
    [[0.75, 'niedrig'], [1, 'normal'], [1.25, 'hoch'], [1.5, 'sehr hoch']]),
  upkeep: setting('Unterhalt', 'Laufende Kosten der Gebäude.', 1,
    [[0.5, 'halb'], [0.75, 'niedrig'], [1, 'normal'], [1.25, 'hoch'], [1.5, 'sehr hoch']]),
  startMoney: setting('Startkapital', 'Denare zu Beginn.', 1,
    [[0.75, 'knapp'], [1, 'normal'], [1.5, 'viel'], [3, 'sehr viel']]),
  events: setting('Ereignisse', 'Feuer, Dürre, Feste und mehr.', 'normal',
    [['off', 'aus'], ['rare', 'selten'], ['normal', 'normal'], ['often', 'häufig']]),
  hazards: setting('Gefahren', 'Gebäude können abbrennen, wenn keine Feuerwache in der Nähe ist.', 'normal',
    [['off', 'aus'], ['low', 'gering'], ['normal', 'normal'], ['high', 'hoch']]),
});

/** Schwierigkeitsgrade: Voreinstellungen; Fehlendes steht auf Standard. */
export const DIFFICULTIES = Object.freeze({
  easy:   Object.freeze({ name: 'Leicht', settings: Object.freeze({ patience: 4, growth: 2, appetite: 0.75, taxes: 1.25, upkeep: 0.75, startMoney: 1.5, events: 'rare', hazards: 'low' }) }),
  normal: Object.freeze({ name: 'Normal', settings: Object.freeze({}) }),
  hard:   Object.freeze({ name: 'Schwer', settings: Object.freeze({ patience: 1, appetite: 1.25, upkeep: 1.25, startMoney: 0.75, events: 'often', hazards: 'high' }) }),
});

/** Monate zwischen zwei Ereignissen [min, max] je Einstellung; null = keine. */
export const EVENT_PACE = Object.freeze({
  off: null, rare: Object.freeze([12, 20]), normal: Object.freeze([7, 12]), often: Object.freeze([3, 6]),
});

/**
 * Ereignisse. months = Dauer (0 = sofort vorbei). good: erfreulich.
 * effect: Faktoren, solange es wirkt – farm (Ernte), workforce, taxes, trade
 *   (Verkaufspreis); gift = Denare je Einwohner, einmalig.
 * targets: trifft ein Gebäude dieser Typen, das so lange stillsteht.
 * guard: Dienst, der schützt (Umkreis beim Ziel, sonst irgendwo in der Stadt aktiv).
 * requires: nur wenn ein solches Gebäude in Betrieb ist.
 * Das Unwetter wiegt die erfreulichen Ereignisse auf: Es trifft auch eine rundum
 * geschützte Stadt, sonst würden häufige Ereignisse reicher machen als gar keine.
 */
const event = (def) => Object.freeze({
  good: false, months: 0, effect: Object.freeze({}), targets: null, guard: null, requires: null, ...def,
});
export const EVENTS = Object.freeze({
  fire:     event({ name: 'Feuer', text: 'Ein Gebäude steht bis zur Reparatur still. Brunnen in der Nähe verhindern Brände.', months: 2, targets: Object.freeze(['farm', 'granary', 'market', 'claypit', 'pottery', 'harbour']), guard: 'water' }),
  drought:  event({ name: 'Dürre', text: 'Die Höfe ernten nur halb so viel.', months: 3, effect: Object.freeze({ farm: 0.5 }) }),
  fever:    event({ name: 'Fieber', text: 'Viele Arbeiter liegen krank. Eine Therme schützt davor.', months: 2, effect: Object.freeze({ workforce: 0.7 }), guard: 'bath' }),
  storm:    event({ name: 'Unwetter', text: 'Aufgeweichte Straßen: Die Steuereintreiber kommen kaum voran.', months: 3, effect: Object.freeze({ taxes: 0.7 }) }),
  harvest:  event({ name: 'Reiche Ernte', text: 'Die Höfe ernten mehr als sonst.', good: true, months: 3, effect: Object.freeze({ farm: 1.25 }) }),
  festival: event({ name: 'Stadtfest', text: 'Das Theater lockt Gäste an, die Steuern steigen.', good: true, months: 2, effect: Object.freeze({ taxes: 1.15 }), requires: 'theatre' }),
  merchants: event({ name: 'Händlerflotte', text: 'Der Hafen erzielt bessere Preise.', good: true, months: 3, effect: Object.freeze({ trade: 1.25 }), requires: 'harbour' }),
  gift:     event({ name: 'Geschenk des Senats', text: 'Rom belohnt den Fleiß deiner Bürger.', good: true, effect: Object.freeze({ gift: 0.1 }) }),
});

/** Faktor auf die Gefahr je Einstellung `hazards`; 0 = keine Gefahren. */
export const HAZARD_PACE = Object.freeze({ off: 0, low: 0.5, normal: 1, high: 1.6 });

/**
 * Gefahren für einzelne Gebäude. rates: Chance je Monat, bei Häusern je Stufe; andere
 * Typen sind sicher. guards: schützender Dienst -> Faktor auf die Chance.
 * Abgestimmt mit simulierten Partien, siehe PLAN.md „Festgelegt in Paket 3“.
 */
export const HAZARDS = Object.freeze({
  fire: Object.freeze({
    name: 'Brand',
    rates: Object.freeze({
      house: Object.freeze([0.0012, 0.0012, 0.001, 0.0008, 0.0006, 0.0005, 0.0004]),
      farm: 0.0008, granary: 0.0012, market: 0.0012, claypit: 0.0004, pottery: 0.0018, theatre: 0.0008, harbour: 0.0008,
    }),
    guards: Object.freeze({ fire: 0.1, water: 0.6 }),
    graceMonths: 12,         // so lange bleibt eine neue Stadt verschont
    maxStarts: 1,            // neue Brände je Monat, ohne Übergreifen
    burnMonths: 3,           // so lange brennt ein Gebäude, bevor es zur Ruine wird
    // Chance je Monat, auf ein angrenzendes Gebäude überzugreifen. Mal burnMonths muss es
    // deutlich unter 1 bleiben, sonst frisst sich ein Brand durch die ganze Stadt.
    spread: 0.15,
  }),
});

/** Kennung (levelId) der Stadt im freien Spiel. */
export const FREE_LEVEL_ID = 'frei';

/** Auswahl für das freie Spiel, siehe freeLevel() in levels.js. */
export const FREE = Object.freeze({
  money: 2000,
  sizes: Object.freeze([[20, 'klein'], [28, 'mittel'], [36, 'groß']]
    .map(([value, label]) => Object.freeze({ value, label }))),
  landscapes: Object.freeze({
    river:  Object.freeze({ name: 'Flussland', description: 'Ein Fluss, viel Platz auf einer Seite.' }),
    coast:  Object.freeze({ name: 'Küste', description: 'Offenes Land am Meer.' }),
    lakes:  Object.freeze({ name: 'Seenland', description: 'Mehrere Seen, reichlich Ackerland.' }),
    island: Object.freeze({ name: 'Insel', description: 'Ringsum Wasser, knapper Platz.' }),
  }),
});

/** Rückgängig: höchstens so viele Schritte und nur so viele Monate zurück. */
export const UNDO = Object.freeze({ maxSteps: 30, maxMonths: 1 });
