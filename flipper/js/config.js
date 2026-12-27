// Flipper – Definitionen und Grundwerte. Nur Daten: kein DOM, keine Imports.
// Längen in cm wie an einem echten Automaten, Zeiten in Sekunden, Winkel in Grad.
// x wächst nach rechts, y nach unten (zum Spieler). Startwerte; Paket 2 und 3 stimmen ab.

const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(freeze);
  return Object.freeze(value);
};

/** Spielfeld. Darunter (y > height) ist die Kugel verloren. */
export const FIELD = freeze({ width: 52, height: 104 });

export const PHYSICS = freeze({
  stepRate: 960,             // feste Rechenschritte je Sekunde: höchstens 0,4 cm Weg je Schritt
  maxFrameDt: 0.1,           // längere Pausen (Tab-Wechsel) werden gekappt
  ballRadius: 1.35,
  gravity: 150,              // cm/s² entlang des geneigten Feldes
  drag: 0.12,                // Tempoverlust je Sekunde (Anteil)
  maxSpeed: 380,
  bounce: { wall: 0.45, rubber: 0.8, metal: 0.55, flipper: 0.5 },
  flipper: { length: 8.2, radius: 1, rest: 28, swing: 56, upSpeed: 1100, downSpeed: 600 },  // Grad, Grad/s
  plunger: { minSpeed: 90, maxSpeed: 300, chargeTime: 1.1 },
  bumperKick: 150, slingKick: 130,
  slingTrigger: 25,          // ab diesem Aufprall löst eine Schleuder aus
  targetTrigger: 12,         // ab diesem Aufprall zählt ein Ziel oder fällt ein Fallziel
  hole: { radius: 1.6, maxSpeed: 220, hold: 1 },   // schnellere Kugeln springen über das Loch
  nudge: 28,                 // Tempo, das ein Stoß gegen den Automaten gibt
  nudgeCalm: 1.2,            // ein Stoß, der früher auf den letzten folgt, gibt eine Verwarnung
  stuckTime: 4,              // so lange liegt eine Kugel still, bis sie angestoßen wird
});

/**
 * Bauteile eines Tisches (tables.js). Gemeinsam: id (eindeutig), type, group?
 * (für Aufgaben), layer? (0 Spielfeld, 1 Rampe). points = [x, y][], pos = [x, y].
 * score: Grundpunkte je Treffer.
 * Winkel: 0 zeigt nach rechts, größer werdend im Uhrzeigersinn (90 = nach unten,
 * 270 = nach oben). Ein Bogen läuft im Uhrzeigersinn von `from` bis `to`, to > from.
 * Flipper: rest = Grad unter der Waagerechten in Ruhe, swing = Ausschlag nach oben.
 * dir = Richtung, in der die Kugel durch Klappe oder Rampenlinie rollt.
 */
export const PARTS = freeze({
  wall:    { name: 'Bande', fields: 'points, bounce?: wall|rubber|metal', score: 0 },
  arc:     { name: 'Bogen', fields: 'pos, radius, from, to, bounce?', score: 0 },
  flipper: { name: 'Flipper', fields: 'pos, side: left|right, length?, rest?, swing?', score: 0 },
  plunger: { name: 'Abschuss', fields: 'pos', score: 0 },
  bumper:  { name: 'Bumper', fields: 'pos, radius', score: 100 },
  sling:   { name: 'Schleuder', fields: 'points', score: 10 },
  target:  { name: 'Ziel', fields: 'points', score: 500 },
  drop:    { name: 'Fallziel', fields: 'points', score: 500 },       // bleibt unten, bis die Regeln es aufstellen
  lane:    { name: 'Rollbahn', fields: 'points', score: 250 },
  spinner: { name: 'Drehtor', fields: 'points', score: 50 },         // je Umdrehung
  gate:    { name: 'Klappe', fields: 'points, dir: [x, y]', score: 0 },   // nur in Richtung dir offen
  hole:    { name: 'Fangloch', fields: 'pos, eject: [vx, vy], hold?', score: 1000 },
  ramp:    { name: 'Rampe', fields: 'points, dir: [x, y], from, to: layer', score: 2000 },  // zählt beim Verlassen (1 nach 0)
});

/** Schwierigkeit: gilt für ein ganzes Spiel, eigene Bestenliste je Stufe. */
export const DIFFICULTIES = freeze({
  easy:   { name: 'Gemütlich', balls: 5, saveTime: 20, gravityFactor: 0.85, extraBalls: true },
  normal: { name: 'Normal', balls: 3, saveTime: 12, gravityFactor: 1, extraBalls: true },
  pro:    { name: 'Turnier', balls: 3, saveTime: 5, gravityFactor: 1.15, extraBalls: false },
});

export const RULES = freeze({
  maxPlayers: 1,             // der Spielstand kann mehr, die Oberfläche nicht
  maxExtraBalls: 3,          // so viele kann man auf Vorrat haben
  extraBallsPerGame: 3,      // so viele kann man je Spiel verdienen, danach gibt es Punkte
  freeRetries: 1,            // so oft je Spiel wird eine abgebrochene Kugel wiederholt
  tiltWarnings: 2,           // der nächste harte Stoß danach sperrt die Flipper bis zum Kugelverlust
  tiltDecay: 3,              // Sekunden, bis eine Verwarnung verfällt
  maxBonusFactor: 6,
  maxBallsInPlay: 4,
  maxScore: 1e15,
});

/** Punkte und Zeiten der Regeln (rules.js); Grundpunkte je Treffer stehen in PARTS. */
export const SCORING = freeze({
  skillShot: 25000,          // Abschuss genau durch die blinkende Lichterbahn
  lights: 5000,              // alle Lichterbahnen; dazu Bonus-Faktor + 1
  lightsAtMax: 25000,        // … wenn der Faktor schon ganz oben ist
  bank: 5000,                // alle Fallziele einer Gruppe
  combo: 5000,               // mal Länge der Kette
  comboTime: 8, maxCombo: 10,
  lock: 10000,
  locksNeeded: 2,            // so viele Kugeln fängt die Losbude bis zum Multiball
  multiballBalls: 3,
  jackpot: 50000,            // je Rampe im Multiball
  superJackpot: 150000,      // Losbude, wenn beide Rampen getroffen sind
  extraBall: 50000,          // statt einer Zusatzkugel, wenn es keine mehr gibt
  missionSaveTime: 20,       // Kugelretter nach einer geschafften Aufgabe, in Sekunden
  extraBallMissions: [2, 5], // nach so vielen geschafften Aufgaben im Spiel
  showTime: 1.5,             // so lange hält die Losbude die Kugel bei einem Start
  bonus: { target: 300, drop: 300, lane: 150, ramp: 1000, hole: 500, bumper: 30, spinner: 20, sling: 0, gate: 0, mission: 10000 },
});

export const HIGHSCORES = freeze({ entries: 10, nameLength: 8 });

/** Erfolge; die Bedingungen prüft rules.js. */
export const TROPHIES = freeze({
  firstMillion: { name: 'Erste Million', text: 'Erreiche 1.000.000 Punkte in einem Spiel.' },
  tenMillion:   { name: 'Großer Gewinn', text: 'Erreiche 10.000.000 Punkte in einem Spiel.' },
  multiball:    { name: 'Jongleur', text: 'Starte einen Multiball.' },
  jackpot:      { name: 'Hauptgewinn', text: 'Triff einen Jackpot.' },
  allMissions:  { name: 'Kirmeskönig', text: 'Schaffe alle Aufgaben in einem Spiel.' },
  finale:       { name: 'Letzter Gast', text: 'Gewinne das Finale.' },
  combo:        { name: 'Kettenreaktion', text: 'Triff drei Rampen hintereinander.' },
  steady:       { name: 'Ruhige Hand', text: 'Beende ein Turnierspiel ohne Verwarnung.' },
});
