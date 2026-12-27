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
  nudge: 28,                 // Tempo, das ein Stoß gegen den Automaten gibt
});

/**
 * Bauteile eines Tisches (tables.js). Gemeinsam: id (eindeutig), type, group?
 * (für Aufgaben), layer? (0 Spielfeld, 1 Rampe). points = [x, y][], pos = [x, y].
 * score: Grundpunkte je Treffer.
 */
export const PARTS = freeze({
  wall:    { name: 'Bande', fields: 'points, bounce?: wall|rubber|metal', score: 0 },
  arc:     { name: 'Bogen', fields: 'pos, radius, from, to, bounce?', score: 0 },
  flipper: { name: 'Flipper', fields: 'pos, side: left|right, length?', score: 0 },
  plunger: { name: 'Abschuss', fields: 'pos', score: 0 },
  bumper:  { name: 'Bumper', fields: 'pos, radius', score: 100 },
  sling:   { name: 'Schleuder', fields: 'points', score: 10 },
  target:  { name: 'Ziel', fields: 'points', score: 500 },
  drop:    { name: 'Fallziel', fields: 'points', score: 500 },       // group fertig: stellt sich auf
  lane:    { name: 'Rollbahn', fields: 'points', score: 250 },
  spinner: { name: 'Drehtor', fields: 'points', score: 50 },         // je Umdrehung
  gate:    { name: 'Klappe', fields: 'points, dir: [x, y]', score: 0 },   // nur in Richtung dir offen
  hole:    { name: 'Fangloch', fields: 'pos, eject: [vx, vy], hold?', score: 1000 },
  ramp:    { name: 'Rampe', fields: 'points, from, to: layer', score: 2000 },  // Übergang zwischen Ebenen
});

/** Schwierigkeit: gilt für ein ganzes Spiel, eigene Bestenliste je Stufe. */
export const DIFFICULTIES = freeze({
  easy:   { name: 'Gemütlich', balls: 5, saveTime: 20, gravityFactor: 0.85, extraBalls: true },
  normal: { name: 'Normal', balls: 3, saveTime: 12, gravityFactor: 1, extraBalls: true },
  pro:    { name: 'Turnier', balls: 3, saveTime: 5, gravityFactor: 1.15, extraBalls: false },
});

export const RULES = freeze({
  maxPlayers: 4,
  maxExtraBalls: 3,          // so viele kann man auf Vorrat haben
  freeRetries: 1,            // so oft je Spiel wird eine abgebrochene Kugel wiederholt
  tiltWarnings: 2,           // der nächste harte Stoß danach sperrt die Flipper bis zum Kugelverlust
  tiltDecay: 3,              // Sekunden, bis eine Verwarnung verfällt
  maxBonusFactor: 6,
  maxBallsInPlay: 4,
  maxScore: 1e15,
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
