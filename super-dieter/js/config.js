// Super Dieter – Definitionen und Grundwerte.
// Nur Daten: kein DOM, keine Imports. Längen in Feldern, Zeiten in Sekunden.

const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(freeze);
  return Object.freeze(value);
};

/** Bewegung. Volle Sprunghöhe = jump² / (2 × gravity), hier 3,6 Felder. */
export const PHYSICS = freeze({
  stepRate: 120,             // feste Rechenschritte je Sekunde
  maxFrameDt: 0.1,           // längere Pausen (Tab-Wechsel) werden gekappt
  runSpeed: 7, acceleration: 45, friction: 55, airControl: 0.75,
  gravity: 45, maxFall: 20,
  jump: 18,
  jumpCut: 0.45,             // Faktor aufs Tempo beim frühen Loslassen: kleiner Sprung
  coyote: 0.1,               // so lange nach der Kante geht ein Sprung noch
  jumpBuffer: 0.12,          // so früh vor der Landung zählt ein Tipp schon
  bounce: 13,                // Abprall vom Gegner
  spring: 25,                // Trampolin
  hurtTime: 1.5,             // unverwundbar nach einem Treffer
  crateStomp: 14,            // ab diesem Falltempo (gut 2 Felder) zerbricht eine Kiste von oben
  edgeNudge: 0.25,           // so weit weicht der Kopf an einer Kante zur Seite aus
});

/**
 * Bewegungen aus dem Ausbau. Startwerte für Paket 2; kein Tempo über 30 Felder je Sekunde
 * (ein Viertelfeld je Rechenschritt), sonst fällt jemand durch Wände.
 */
export const MOVES = freeze({
  wallSlide: 4.5,            // Falltempo, solange man in der Luft gegen eine Wand drückt
  wallJump: { x: 8, y: 16.5, lock: 0.16 },   // Absprung von der Wand; lock: so lange lenkt er selbst
  poundHang: 0.12, poundSpeed: 26, poundRest: 0.12,   // Stampfer: Schweben, Falltempo, Pause unten
  dropThrough: 0.2,          // so lange sind Bretter unter ihm durchlässig
  carrySpeed: 0.85,          // Faktor aufs Tempo mit Kürbis
  throwSpeed: { x: 12, y: 6 },
  iceGrip: 0.18,             // Faktor auf Beschleunigung und Bremsen auf Eis
  beltSpeed: 3,
});

/**
 * Hinweise, wenn eine neue Bewegung zum ersten Mal gebraucht wird (hints.js). Hat Dieter sie einmal gemacht,
 * merkt sich der Spielstand die id. keys und slide: Text je nach Steuerung (STEERINGS).
 */
const DOWN = { keys: 'Taste runter', slide: 'Kräftig nach unten ziehen' };
const hint = (text) => ({ keys: text(DOWN.keys), slide: text(DOWN.slide) });
export const HINTS = freeze({
  hatch: hint((down) => `Kellerluke! ${down}: hinein.`),
  slab: { keys: 'Rissige Platte! Springen, dann runter.', slide: 'Rissige Platte! Springen, dann nach unten ziehen.' },
  wall: hint(() => 'An der Wand noch einmal springen!'),
  lift: hint(() => 'Aktionstaste: Kürbis aufheben.'),
  toss: hint(() => 'Aktionstaste: Kürbis werfen.'),
  valve: hint(() => 'Wasserhahn: von unten anspringen.'),
  armor: hint(() => 'Oben gepanzert! Nur Stampfer oder Kürbis helfen.'),
});

/** Pixelgrafik: Bildpunkte je Feld, Mindesthöhe (9 Felder) und Mindestbreite (14 Felder). */
export const VIEW = freeze({ tile: 16, height: 144, minWidth: 224 });

/**
 * Level sind Zeilen gleicher Länge, ein Zeichen je Feld. TILES gehören zur
 * Landschaft, OBJECTS werden beim Start zu Figuren und Dingen auf leerem Feld.
 * solid: fest. oneWay: nur von oben fest. hurts: kostet ein Herz.
 * deadly: kostet ein Herz und setzt zurück zum letzten Halt (wie ein Sturz).
 * pound: zerbricht nur unter einem Stampfer. crumbles: fällt kurz nach dem Betreten.
 * belt: Förderband, Richtung. phase: fest nur bei Schalter aus (0) oder an (1).
 */
export const TILES = freeze({
  '.': { id: 'air' },
  '#': { id: 'ground', solid: true },
  'S': { id: 'stone', solid: true },
  '=': { id: 'plank', oneWay: true },
  'K': { id: 'crate', solid: true, breakable: true, holds: 'radish' },
  'T': { id: 'chest', solid: true, breakable: true, holds: 'power' },
  '^': { id: 'thorns', hurts: true },
  '~': { id: 'pond', deadly: true },
  // Aus dem Ausbau
  'Q': { id: 'slab', solid: true, pound: true },
  '-': { id: 'rotten', oneWay: true, crumbles: true },
  'I': { id: 'ice', solid: true, slippery: true },
  '(': { id: 'belt', solid: true, belt: -1 },
  ')': { id: 'belt', solid: true, belt: 1 },
  'A': { id: 'valve-a', phase: 0 },
  'B': { id: 'valve-b', phase: 1 },
});

export const OBJECTS = freeze({
  'D': { id: 'start' },
  'G': { id: 'goal' },             // Gartentor
  'C': { id: 'checkpoint' },       // Regentonne
  'o': { id: 'radish' },
  'Z': { id: 'gnome' },            // drei je Level
  'F': { id: 'spring' },
  '>': { id: 'lift', axis: 'x' },  // bewegliche Bretter
  'v': { id: 'lift', axis: 'y' },
  'm': { id: 'mower' },
  's': { id: 'snail' },
  'w': { id: 'wasp' },
  'u': { id: 'mole' },
  'b': { id: 'blower' },
  'X': { id: 'boss' },
  // Aus dem Ausbau
  '1': { id: 'hatch', pair: 1 },   // Kellerluken: je Ziffer genau zwei, verbinden zwei Orte
  '2': { id: 'hatch', pair: 2 },
  '3': { id: 'hatch', pair: 3 },
  'H': { id: 'valve' },            // Wasserhahn: schaltet A und B im ganzen Level um
  'P': { id: 'pumpkin' },          // tragen und werfen
  'r': { id: 'rush' },             // Düngerrausch
  'h': { id: 'hopper' },
  'c': { id: 'drone' },
  'i': { id: 'hedger' },
  'Y': { id: 'plough' },
});

/** Morsche Bretter: Sekunden bis zum Fallen und bis sie wieder da sind. */
export const ROTTEN = freeze({ hold: 0.5, back: 3 });

/** Düngerrausch: kurz unverwundbar, wer Dieter berührt, ist besiegt (kein Endgegner). Kein Hilfsmittel, nie gespeichert. */
export const RUSH = freeze({ name: 'Düngerrausch', text: 'Düngerrausch! Jetzt hält Dieter nichts auf.', time: 8 });

/** Kellerluke: Dauer der Blende; in der Mitte wechselt Dieter den Ort. */
export const HATCH = freeze({ time: 0.5 });

/**
 * Kürbis: reach Griffweite vor Dieter; back so lange nach dem Zerplatzen wächst er am alten Platz nach;
 * idle so lange bleibt ein abgestellter liegen, bevor er von selbst zerplatzt.
 */
export const PUMPKIN = freeze({ size: 0.7, reach: 0.6, back: 5, idle: 15 });

export const LIFT = freeze({ width: 3, distance: 4, speed: 2 });
export const LEVEL_LIMITS = freeze({ minWidth: 30, maxWidth: 400, minHeight: 12, maxHeight: 40, gnomes: 3 });

/** Dieter als Rechteck in Feldern: passt durch jede Lücke von einem Feld. */
export const HERO = freeze({ width: 0.7, height: 0.95 });

/**
 * Gegner. stomp: Draufspringen besiegt ihn. splash: die Gießkanne besiegt ihn.
 * width/height in Feldern. Übrige Werte steuern das Verhalten in engine.js:
 * mole: hidden/up Sekunden unter/über der Erde, range Sichtweite in Feldern.
 * blower: gust/calm Sekunden mit und ohne Wind, range Reichweite, push Windtempo.
 * bounceTop: Draufspringen prallt ab, ohne dass jemand Schaden nimmt. pound: Stampfer besiegt ihn.
 * Der geworfene Kürbis trifft alle, ein Stampfer wirkt überall, wo auch Draufspringen wirkt.
 * hopper: rest Pause am Boden, hop Sprungtempo, range Sichtweite. drone: range Breite und depth Tiefe,
 * in der sie Dieter bemerkt, dive Sturztempo, stay Sekunden am Boden, rise Steigtempo.
 * boss: range weckt ihn, roll Dauer eines Anlaufs, dizzy Pause danach, hop Sprungtempo.
 * plough: wie boss, dazu spray Dauer des Schneewerfens.
 */
export const ENEMIES = freeze({
  mower:  { name: 'Mähroboter', speed: 2, health: 1, stomp: true, splash: true, width: 0.9, height: 0.75, text: 'Fährt stur hin und her.' },
  snail:  { name: 'Panzerschnecke', speed: 0.8, health: 1, stomp: true, splash: false, width: 0.9, height: 0.7, text: 'Langsam, aber wasserfest.' },
  wasp:   { name: 'Wespe', speed: 2.5, health: 1, stomp: true, splash: true, width: 0.8, height: 0.6, swingX: 2.5, swingY: 0.7, text: 'Fliegt in Wellen.' },
  mole:   { name: 'Maulwurf', speed: 0, health: 1, stomp: true, splash: true, width: 0.8, height: 0.8, hidden: 1.4, up: 2, range: 11, text: 'Taucht auf und wirft Erde.' },
  blower: { name: 'Laubbläser', speed: 1.5, health: 2, stomp: false, splash: true, width: 0.9, height: 0.95, gust: 1.4, calm: 1.4, range: 5, push: 4, text: 'Pustet Dieter weg. Nur Wasser hilft.' },
  boss:   { name: 'Blitzblank 3000', speed: 3.4, health: 6, stomp: true, splash: true, width: 2, height: 1.8, range: 11, roll: 2.4, dizzy: 1.7, hop: 17, text: 'Der Chef aller Gartenroboter.' },
  hopper: { name: 'Sprunghacke', speed: 3, health: 1, stomp: true, splash: true, width: 0.8, height: 0.9, rest: 0.9, hop: 14, range: 9, text: 'Hüpft Dieter hinterher.' },
  drone:  { name: 'Saugdrohne', speed: 0, health: 1, stomp: true, splash: true, width: 0.9, height: 0.6, range: 1.6, depth: 9, dive: 12, stay: 0.8, rise: 3, text: 'Lauert oben und stürzt herab.' },
  hedger: { name: 'Heckenschere', speed: 1.6, health: 1, stomp: false, bounceTop: true, pound: true, splash: false, width: 0.95, height: 0.8, text: 'Oben gepanzert. Nur ein Stampfer oder ein Kürbis hilft.' },
  plough: { name: 'Frostfräse 9000', speed: 2.6, health: 5, stomp: false, bounceTop: true, pound: true, splash: false, width: 2, height: 2, range: 11, roll: 2.6, dizzy: 2.4, hop: 15, spray: 2.6, text: 'Räumt alles weg, was ihr im Weg steht.' },
});

/**
 * Hilfsmittel, eines zur Zeit. Ein Treffer kostet zuerst das Hilfsmittel, dann Herzen.
 */
export const POWERS = freeze({
  coffee:   { name: 'Thermoskanne', text: 'Kaffee! Dieter rennt schneller.', runFactor: 1.3 },
  can:      { name: 'Gießkanne', text: 'Aktionsknopf: Wasser spritzen.', shotSpeed: 11, cooldown: 0.4 },
  umbrella: { name: 'Regenschirm', text: 'Springen halten: langsam gleiten.', glideFall: 3 },
  boots:    { name: 'Sprungstiefel', text: 'In der Luft noch einmal springen.', airJump: 15.5 },
  magnet:   { name: 'Magnet', text: 'Radieschen fliegen Dieter zu.', range: 4, pull: 14 },
});

/** Herzen je Schwierigkeit; restart: wo es ohne Herzen weitergeht. */
export const DIFFICULTIES = freeze({
  easy:   { name: 'Gemütlich', hearts: 5, enemySpeed: 0.8, restart: 'checkpoint' },
  normal: { name: 'Normal', hearts: 3, enemySpeed: 1, restart: 'checkpoint' },
  hard:   { name: 'Knackig', hearts: 2, enemySpeed: 1.25, restart: 'start' },
});

/** Mützen: reine Zierde, bezahlt mit gesammelten Radieschen. */
export const HATS = freeze({
  bobble: { name: 'Bommelmütze', cost: 0 },
  straw:  { name: 'Strohhut', cost: 100 },
  pot:    { name: 'Blumentopf', cost: 250 },
  helmet: { name: 'Fahrradhelm', cost: 500 },
  crown:  { name: 'Salatkrone', cost: 1000 },
});

/** Größe der Tasten auf dem Bildschirm (Faktor). */
export const BUTTON_SCALES = freeze([0.85, 1, 1.2]);

/** Laufen mit festen Tasten oder mit einem Pad, das dort entsteht, wo der Daumen aufsetzt. */
export const STEERINGS = freeze({ keys: { name: 'Tasten' }, slide: { name: 'Wischen' } });

/** Bild: plastisch mit Tiefe und Licht oder die flache Pixelgrafik der ersten Fassung. */
export const GRAPHICS = freeze({ modern: { name: 'Modern' }, classic: { name: 'Klassisch' } });

/** Medaillen je Level: alle Zwerge, Zielzeit (level.par), ohne Treffer und Sturz. */
export const MEDALS = freeze({
  gnomes: { name: 'Alle Zwerge' }, time: { name: 'Zielzeit' }, clean: { name: 'Ohne Kratzer' },
});

export const WORLDS = freeze([
  { id: 'garden', name: 'Kolonie Morgentau' },
  { id: 'woods', name: 'Moorwald' },
  { id: 'roofs', name: 'Über den Dächern' },
  { id: 'factory', name: 'Werk Blitzblank' },
  { id: 'glass', name: 'Das große Gewächshaus' },
  { id: 'frost', name: 'Kühlhaus Nord' },
]);
