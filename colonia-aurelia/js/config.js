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
 * carries: leitet 'road' (Straßennetz) oder 'water' (Aquädukt) weiter. blocks: hält Angreifer auf.
 * extra: zweiter Dienst neben service. single: nur eines je Stadt. rank: nötiger Rang (RANKS).
 * garrison: so viele Soldaten passen hinein (building.residents).
 */
const building = (def) => Object.freeze({
  size: 1, workers: 0, upkeep: 0, road: true, placeable: true, carries: null, blocks: false,
  extra: null, single: false, rank: 0, garrison: 0, on: Object.freeze(['grass', 'fertile']), ...def,
});

export const BUILDINGS = Object.freeze({
  road:    building({ name: 'Straße',     description: 'Verbindet Gebäude.', cost: 4, road: false, carries: Object.freeze(['road']) }),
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
  prefecture: building({ name: 'Präfektur', description: 'Wächter halten Diebe fern.', cost: 130, workers: 4, upkeep: 3, service: 'order', radius: 8 }),
  engineer: building({ name: 'Bauhütte', description: 'Baumeister bessern Risse aus, bevor etwas einstürzt.', cost: 120, workers: 3, upkeep: 2, service: 'repair', radius: 9 }),
  doctor:  building({ name: 'Arzt', description: 'Beugt Krankheiten vor und heilt langsam.', cost: 160, workers: 4, upkeep: 4, service: 'doctor', radius: 6 }),
  hospital: building({ name: 'Hospital', description: 'Heilt Kranke sofort, auch weiter entfernt.', cost: 500, size: 2, workers: 10, upkeep: 14, service: 'hospital', radius: 9 }),
  olivegrove: building({ name: 'Olivenhain', description: 'Liefert Oliven für die Ölmühle.', cost: 160, size: 2, workers: 6, upkeep: 3 }),
  oilpress: building({ name: 'Ölmühle', description: 'Presst Oliven zu Öl.', cost: 220, workers: 6, upkeep: 4 }),
  vineyard: building({ name: 'Weinberg', description: 'Liefert Trauben für die Kelterei.', cost: 200, size: 2, workers: 8, upkeep: 4 }),
  winery:  building({ name: 'Kelterei', description: 'Macht aus Trauben Wein.', cost: 260, workers: 6, upkeep: 5 }),
  school:  building({ name: 'Schule', description: 'Unterricht für die Nachbarschaft.', cost: 300, workers: 6, upkeep: 8, service: 'school', radius: 6 }),
  library: building({ name: 'Bibliothek', description: 'Schriftrollen für kluge Köpfe.', cost: 600, size: 2, workers: 8, upkeep: 14, service: 'library', radius: 8 }),
  reservoir: building({ name: 'Quellhaus', description: 'Speist Aquädukte mit Wasser.', cost: 250, size: 2, workers: 4, upkeep: 6, nextTo: 'water' }),
  aqueduct: building({ name: 'Aquädukt', description: 'Leitet Wasser vom Quellhaus zum Brunnenhaus.', cost: 12, road: false, carries: Object.freeze(['water']), on: Object.freeze(['grass', 'fertile', 'water', 'rock']) }),
  fountain: building({ name: 'Brunnenhaus', description: 'Fließendes Wasser für ein ganzes Viertel.', cost: 180, workers: 2, upkeep: 4, service: 'water', extra: 'running', radius: 7 }),
  barracks: building({ name: 'Kaserne', description: 'Bildet Soldaten aus, die Überfälle abwehren.', cost: 400, size: 2, workers: 6, upkeep: 8, garrison: 20 }),
  wall:    building({ name: 'Mauer', description: 'Hält Angreifer auf, wenn sie die Stadt ringsum schließt.', cost: 10, road: false, blocks: true }),
  senate:  building({ name: 'Senat', description: 'Verleiht der Stadt höhere Ränge.', cost: 1200, size: 3, workers: 16, upkeep: 25, single: true }),
  monument: building({ name: 'Säule der Aurelia', description: 'Das Wahrzeichen der Stadt, gebaut in Abschnitten.', cost: 2000, size: 3, workers: 20, upkeep: 0, single: true, rank: 4 }),
  // Entstehen, wo sich zwei Bauteile kreuzen (COMBINED). cost: der Teil, der beim Abriss verschwindet.
  crossing: building({ name: 'Aquädukt über Straße', description: 'Der Abriss lässt die Straße stehen.', cost: 12, road: false, placeable: false, carries: Object.freeze(['road', 'water']) }),
  gate:    building({ name: 'Stadttor', description: 'Schließt sich bei Gefahr. Der Abriss lässt die Straße stehen.', cost: 10, road: false, placeable: false, carries: Object.freeze(['road']), blocks: true }),
  wallduct: building({ name: 'Aquädukt durch Mauer', description: 'Der Abriss lässt die Mauer stehen.', cost: 12, road: false, placeable: false, carries: Object.freeze(['water']), blocks: true }),
  rubble:  building({ name: 'Schutt', description: 'Abreißen, um hier neu zu bauen.', cost: 0, road: false, placeable: false }),
  ruin:    building({ name: 'Brandruine', description: 'Abreißen, um hier neu zu bauen.', cost: 0, road: false, placeable: false }),
});

/** Was entsteht, wenn man `of` auf dasselbe Feld baut, und was der Abriss übrig lässt. */
export const COMBINED = Object.freeze({
  crossing: Object.freeze({ of: Object.freeze(['road', 'aqueduct']), leaves: 'road' }),
  gate:     Object.freeze({ of: Object.freeze(['road', 'wall']), leaves: 'road' }),
  wallduct: Object.freeze({ of: Object.freeze(['wall', 'aqueduct']), leaves: 'wall' }),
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
  Object.freeze({ name: 'Residenz', capacity: 48, tax: 0.7, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty', 'bath', 'culture', 'oil', 'doctor']) }),
  Object.freeze({ name: 'Stadtpalast', capacity: 52, tax: 0.8, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty', 'bath', 'culture', 'oil', 'doctor', 'running', 'school']) }),
  Object.freeze({ name: 'Patrizierpalast', capacity: 56, tax: 0.9, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty', 'bath', 'culture', 'oil', 'doctor', 'running', 'school', 'wine', 'library']) }),
]);

/** Gemeinsame Lagerbestände der Stadt. */
export const GOODS = Object.freeze({
  grain:   Object.freeze({ name: 'Getreide' }),
  clay:    Object.freeze({ name: 'Ton' }),
  pottery: Object.freeze({ name: 'Geschirr' }),
  olives:  Object.freeze({ name: 'Oliven' }),
  oil:     Object.freeze({ name: 'Öl' }),
  grapes:  Object.freeze({ name: 'Trauben' }),
  wine:    Object.freeze({ name: 'Wein' }),
});

/**
 * Betriebe. Ein Durchgang dauert `months` bei voller Besetzung und verbraucht
 * `input`, sobald er fertig ist. Fehlt Material oder Lagerplatz, wartet er.
 */
export const PRODUCTION = Object.freeze({
  farm:    Object.freeze({ months: 3, output: 'grain', amount: 48 }),
  claypit: Object.freeze({ months: 1, output: 'clay', amount: 10 }),
  pottery: Object.freeze({ months: 1, input: 'clay', inputAmount: 10, output: 'pottery', amount: 10 }),
  olivegrove: Object.freeze({ months: 2, output: 'olives', amount: 16 }),
  oilpress:   Object.freeze({ months: 1, input: 'olives', inputAmount: 8, output: 'oil', amount: 8 }),
  vineyard:   Object.freeze({ months: 3, output: 'grapes', amount: 20 }),
  winery:     Object.freeze({ months: 1, input: 'grapes', inputAmount: 7, output: 'wine', amount: 7 }),
});

/** Regeln der Simulation (engine.js). */
export const RULES = Object.freeze({
  workforceShare: 0.5,       // Anteil der Einwohner, der arbeitet
  minStaff: 0.5,             // ab diesem Anteil besetzt wirken Dienste und Speicher
  leaversPerMonth: 3,        // Wegzug je Haus ohne Straßenanschluss
  grainPerResident: 0.2,     // je Monat, nur Häuser, die Nahrung brauchen
  potteryPerResident: 0.03,  // je Monat, nur Häuser, die Waren brauchen
  oilPerResident: 0.02,      // ebenso Öl und Wein
  winePerResident: 0.02,
  granaryCapacity: 200,      // Getreide je besetztem Speicher
  goodsCapacity: 100,        // je Ware außer Getreide, stadtweit
  /** Wer bei Arbeitermangel zuerst Leute bekommt. */
  workPriority: Object.freeze(['farm', 'granary', 'market', 'reservoir', 'fountain', 'firehouse', 'forum', 'barracks', 'doctor', 'prefecture', 'engineer',
    'temple', 'claypit', 'pottery', 'olivegrove', 'oilpress', 'vineyard', 'winery', 'harbour', 'baths', 'hospital', 'theatre', 'school', 'library', 'senate', 'monument']),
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
    olives:  Object.freeze({ buy: 3, sell: 0.8 }),
    oil:     Object.freeze({ buy: 5, sell: 2.4 }),
    grapes:  Object.freeze({ buy: 3.5, sell: 0.9 }),
    wine:    Object.freeze({ buy: 6, sell: 2.8 }),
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
  hazards: setting('Brände', 'Gebäude können abbrennen, wenn keine Feuerwache in der Nähe ist.', 'normal',
    [['off', 'aus'], ['low', 'gering'], ['normal', 'normal'], ['high', 'hoch']]),
  dangers: setting('Weitere Gefahren', 'Einstürze, Seuchen und Diebstahl, wenn der Schutz fehlt.', 'normal',
    [['off', 'aus'], ['low', 'gering'], ['normal', 'normal'], ['high', 'hoch']]),
  raids: setting('Überfälle', 'Räuber greifen an. Kasernen und Mauern schützen.', 'normal',
    [['off', 'aus'], ['rare', 'selten'], ['normal', 'normal'], ['often', 'häufig']]),
});

/** Schwierigkeitsgrade: Voreinstellungen; Fehlendes steht auf Standard. */
export const DIFFICULTIES = Object.freeze({
  easy:   Object.freeze({ name: 'Leicht', settings: Object.freeze({ patience: 4, growth: 2, appetite: 0.75, taxes: 1.25, upkeep: 0.75, startMoney: 1.5, events: 'rare', hazards: 'low', dangers: 'low', raids: 'rare' }) }),
  normal: Object.freeze({ name: 'Normal', settings: Object.freeze({}) }),
  hard:   Object.freeze({ name: 'Schwer', settings: Object.freeze({ patience: 1, appetite: 1.25, upkeep: 1.25, startMoney: 0.75, events: 'often', hazards: 'high', dangers: 'high', raids: 'often' }) }),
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

/** Faktor auf die Gefahr je Einstellung von `hazards` und `dangers`; 0 = keine. */
export const HAZARD_PACE = Object.freeze({ off: 0, low: 0.5, normal: 1, high: 1.6 });

/**
 * Gefahren für einzelne Gebäude. rates: Chance je Monat, bei Häusern je Stufe; andere
 * Typen sind sicher. guards: schützender Dienst -> Faktor auf die Chance.
 * setting: Regler, der sie steuert.
 * field: Feld am Gebäude, das die Monate mit diesem Schaden zählt (0 = keiner); höchstens
 * months bzw. burnMonths. Jedes Gebäude hat höchstens einen Schaden zugleich, siehe afflict().
 * Abgestimmt mit simulierten Partien, siehe PLAN.md „Festgelegt in Paket 3“.
 */
export const HAZARDS = Object.freeze({
  fire: Object.freeze({
    name: 'Brand',
    setting: 'hazards',
    field: 'burning',
    rates: Object.freeze({
      house: Object.freeze([0.0012, 0.0012, 0.001, 0.0008, 0.0006, 0.0005, 0.0004, 0.0004, 0.0003, 0.0003]),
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
  // Risse: Das Gebäude arbeitet weiter. Eine Bauhütte repariert, sonst stürzt es ein.
  // Das Forum ist sicher: Ohne Steuern käme eine arme Stadt nie wieder auf die Beine.
  collapse: Object.freeze({
    name: 'Einsturz',
    setting: 'dangers',
    field: 'cracked',
    rates: Object.freeze({
      house: Object.freeze([0, 0, 0.0002, 0.0003, 0.0003, 0.0004, 0.0004, 0.0004, 0.0004, 0.0004]),
      granary: 0.0008, market: 0.0005, temple: 0.0006, baths: 0.0008, theatre: 0.0008,
      harbour: 0.0005, hospital: 0.0006, school: 0.0005, library: 0.0006, reservoir: 0.0006, senate: 0.0004,
    }),
    guards: Object.freeze({ repair: 0.1 }),
    graceMonths: 30,           // die Gefahren setzen nacheinander ein
    maxStarts: 1,
    months: 4,
  }),
  // Kranke Häuser: Niemand arbeitet, jeden Monat gehen `lost` Bewohner verloren.
  plague: Object.freeze({
    name: 'Seuche',
    setting: 'dangers',
    field: 'sick',
    rates: Object.freeze({
      house: Object.freeze([0.0008, 0.0008, 0.0008, 0.0007, 0.0006, 0.0005, 0.0005, 0.0004, 0.0004, 0.0004]),
    }),
    guards: Object.freeze({ doctor: 0.2, hospital: 0.4, bath: 0.6 }),
    graceMonths: 24,
    maxStarts: 1,
    months: 4,                  // danach ist das Haus von selbst gesund
    monthsWithDoctor: 2,
    lost: 2,
    spread: 0.12,               // wie beim Brand, auf angrenzende bewohnte Häuser
  }),
  // Diebstahl geschieht auf einmal und beschädigt nichts, darum ohne field.
  crime: Object.freeze({
    name: 'Diebstahl',
    setting: 'dangers',
    field: null,
    rates: Object.freeze({
      house: Object.freeze([0.002, 0.0018, 0.0014, 0.001, 0.0007, 0.0005, 0.0004, 0.0004, 0.0003, 0.0003]),
    }),
    guards: Object.freeze({ order: 0.1, culture: 0.6 }),
    graceMonths: 18,
    maxStarts: 1,
    loot: Object.freeze({ share: 0.05, max: 300 }),   // Anteil der Kasse, höchstens so viele Denare
  }),
});

/** Monate zwischen zwei Überfällen [min, max] je Einstellung; null = keine. */
export const RAID_PACE = Object.freeze({
  off: null, rare: Object.freeze([40, 60]), normal: Object.freeze([26, 40]), often: Object.freeze([20, 32]),
});

/** Überfälle (city.raids), Regeln in PLAN.md „Teil B“. Abgestimmt mit simulierten Partien. */
export const RAIDS = Object.freeze({
  sides: Object.freeze(['north', 'east', 'south', 'west']),   // Kartenrand: y = 0, x = max, y = max, x = 0
  graceMonths: 48,
  minPopulation: 400,
  warnMonths: 4,             // so lange vorher melden Späher den Angriff
  strength: Object.freeze({ base: 6, perResident: 0.012, spread: 0.3, max: 80 }),
  wallFactor: 0.5,           // auf die Stärke, wenn die Mauer alle Gebäude einschließt; sonst anteilig
  recruits: 2,               // neue Soldaten je tätiger Kaserne und Monat
  soldierPay: 0.25,          // Denare je Soldat und Monat
  losses: Object.freeze({ won: 0.25, lost: 0.6 }),            // Anteil gefallener Soldaten
  loot: Object.freeze({ share: 0.12, perStrength: 12 }),      // Anteil der Kasse, höchstens Angriff × Denare
  perBuilding: 8,            // je so viel Übermacht ein zerstörtes Gebäude
  maxDestroyed: 3,
});

/**
 * Ränge (city.rank = Index, sinkt nie). Bedingungen wie bei Missionszielen; gift: Denare,
 * einmalig. Auf kleinen Karten wird weniger verlangt, siehe rankGoals() in levels.js. Verliehen nur, solange ein Senat tätig ist, höchstens einer je Monat.
 */
const rank = (name, gift = 0, goals = {}) => Object.freeze({ name, gift, goals: Object.freeze(goals) });
const homes = (level, count) => Object.freeze({ level, count });
export const RANKS = Object.freeze([
  rank('Siedlung'),
  rank('Dorf', 200, { population: 200 }),
  rank('Kleinstadt', 500, { population: 450, houses: homes(3, 10) }),
  rank('Stadt', 1000, { population: 800, houses: homes(4, 20) }),
  rank('Provinzhauptstadt', 2000, { population: 1200, houses: homes(5, 15) }),
  rank('Juwel des Reiches', 4000, { population: 1600, houses: homes(7, 12) }),
]);

/** Bauabschnitte des Monuments (building.level = fertige Abschnitte). Verbrauch über `months` verteilt. */
const stage = (name, months, money, goods) => Object.freeze({ name, months, money, goods: Object.freeze(goods) });
export const MONUMENT_STAGES = Object.freeze([
  stage('Fundament', 6, 1500, { clay: 60 }),
  stage('Sockel', 6, 2000, { clay: 60, pottery: 40 }),
  stage('Säule', 8, 3000, { pottery: 60, oil: 40 }),
  stage('Standbild', 8, 4000, { oil: 40, wine: 40 }),
]);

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
