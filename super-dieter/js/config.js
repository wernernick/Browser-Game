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

/** Pixelgrafik: Bildpunkte je Feld, Mindesthöhe (9 Felder) und Mindestbreite (14 Felder). */
export const VIEW = freeze({ tile: 16, height: 144, minWidth: 224 });

/**
 * Level sind Zeilen gleicher Länge, ein Zeichen je Feld. TILES gehören zur
 * Landschaft, OBJECTS werden beim Start zu Figuren und Dingen auf leerem Feld.
 * solid: fest. oneWay: nur von oben fest. hurts: kostet ein Herz.
 * deadly: kostet ein Herz und setzt zurück zum letzten Halt (wie ein Sturz).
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
});

export const LIFT = freeze({ width: 3, distance: 4, speed: 2 });
export const LEVEL_LIMITS = freeze({ minWidth: 30, maxWidth: 400, minHeight: 12, maxHeight: 40, gnomes: 3 });

/** Dieter als Rechteck in Feldern: passt durch jede Lücke von einem Feld. */
export const HERO = freeze({ width: 0.7, height: 0.95 });

/**
 * Gegner. stomp: Draufspringen besiegt ihn. splash: die Gießkanne besiegt ihn.
 * width/height in Feldern. Übrige Werte steuern das Verhalten in engine.js:
 * mole: hidden/up Sekunden unter/über der Erde, range Sichtweite in Feldern.
 * blower: gust/calm Sekunden mit und ohne Wind, range Reichweite, push Windtempo.
 * boss: range weckt ihn, roll Dauer eines Anlaufs, dizzy Pause danach, hop Sprungtempo.
 */
export const ENEMIES = freeze({
  mower:  { name: 'Mähroboter', speed: 2, health: 1, stomp: true, splash: true, width: 0.9, height: 0.75, text: 'Fährt stur hin und her.' },
  snail:  { name: 'Panzerschnecke', speed: 0.8, health: 1, stomp: true, splash: false, width: 0.9, height: 0.7, text: 'Langsam, aber wasserfest.' },
  wasp:   { name: 'Wespe', speed: 2.5, health: 1, stomp: true, splash: true, width: 0.8, height: 0.6, swingX: 2.5, swingY: 0.7, text: 'Fliegt in Wellen.' },
  mole:   { name: 'Maulwurf', speed: 0, health: 1, stomp: true, splash: true, width: 0.8, height: 0.8, hidden: 1.4, up: 2, range: 11, text: 'Taucht auf und wirft Erde.' },
  blower: { name: 'Laubbläser', speed: 1.5, health: 2, stomp: false, splash: true, width: 0.9, height: 0.95, gust: 1.4, calm: 1.4, range: 5, push: 4, text: 'Pustet Dieter weg. Nur Wasser hilft.' },
  boss:   { name: 'Blitzblank 3000', speed: 3.4, health: 6, stomp: true, splash: true, width: 2, height: 1.8, range: 11, roll: 2.4, dizzy: 1.7, hop: 17, text: 'Der Chef aller Gartenroboter.' },
});

/**
 * Hilfsmittel, eines zur Zeit. Ein Treffer kostet zuerst das Hilfsmittel, dann Herzen.
 */
export const POWERS = freeze({
  coffee:   { name: 'Thermoskanne', text: 'Kaffee! Dieter rennt schneller.', runFactor: 1.3 },
  can:      { name: 'Gießkanne', text: 'Aktionsknopf: Wasser spritzen.', shotSpeed: 11, cooldown: 0.4 },
  umbrella: { name: 'Regenschirm', text: 'Springen halten: langsam gleiten.', glideFall: 3 },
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

export const WORLDS = freeze([
  { id: 'garden', name: 'Kolonie Morgentau' },
  { id: 'woods', name: 'Moorwald' },
  { id: 'roofs', name: 'Über den Dächern' },
  { id: 'factory', name: 'Werk Blitzblank' },
]);
