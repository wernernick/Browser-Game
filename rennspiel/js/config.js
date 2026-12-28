// Rennspiel – Definitionen und Grundwerte. Nur Daten: kein DOM, keine Imports.
// Das Fahrgefühl steht in HANDLING (car.js); hier stehen nur Faktoren darauf (1 = unverändert).
// ids nie umbenennen (Spielstand).

const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(freeze);
  return Object.freeze(value);
};

/** Gegner: speed = Tempo des besten im Vergleich zu sauberem Fahren mit einem gleich starken Auto. */
export const DIFFICULTIES = freeze({
  easy:   { name: 'Leicht', speed: 0.88, prize: 0.8 },
  normal: { name: 'Normal', speed: 0.935, prize: 1 },
  hard:   { name: 'Schwer', speed: 0.99, prize: 1.3 },
});

/** Wie schnell die Lenkung einschlägt (Faktor auf HANDLING.steerIn). */
export const STEERING = freeze({
  soft:   { name: 'Weich', factor: 0.75 },
  normal: { name: 'Normal', factor: 1 },
  direct: { name: 'Direkt', factor: 1.4 },
});

/** Licht und Wetter. grip: Faktor auf die Haftung, für alle Autos gleich. */
export const LIGHTS = freeze({
  evening: { name: 'Abendsonne', grip: 1 },
  night:   { name: 'Nacht', grip: 1 },
  rain:    { name: 'Regen', grip: 0.88 },
});

export const REGIONS = freeze({
  harbour: { name: 'Hafen' }, city: { name: 'Innenstadt' },
  highway: { name: 'Stadtautobahn' }, coast: { name: 'Küste' },
});

/**
 * Strecken; den Verlauf liefert tracks.js unter derselben id. rev bei jeder Änderung
 * am Verlauf erhöhen: alte Bestzeiten und Geister dieser Strecke entfallen dann.
 * pace: Faktor auf das Tempo der Gegner, damit jede Strecke etwa gleich schwer ist (ohne: 1).
 */
export const TRACKS = freeze({
  kai:      { name: 'Kairunde', region: 'harbour', light: 'evening', rev: 1 },   // aus dem Prototyp
  docks:    { name: 'Containerhof', region: 'harbour', light: 'night', rev: 1 },
  altstadt: { name: 'Altstadtring', region: 'city', light: 'rain', rev: 1 },
  neon:     { name: 'Lichterallee', region: 'city', light: 'night', rev: 1 },
  tangente: { name: 'Westtangente', region: 'highway', light: 'evening', rev: 1, pace: 1.03 },
  klippe:   { name: 'Klippenstraße', region: 'coast', light: 'evening', rev: 1, pace: 0.985 },
});

/** Autos, selbst entworfen. top, accel, grip, turbo: Faktoren auf HANDLING. */
export const CARS = freeze({
  falter:   { name: 'Falter', text: 'Klein und gutmütig, ideal zum Anfangen.', price: 0, top: 0.9, accel: 0.95, grip: 1, turbo: 0.95 },
  dachs:    { name: 'Dachs', text: 'Schwerer Kombi, der gut aus Kurven zieht.', price: 7000, top: 0.93, accel: 1.05, grip: 1, turbo: 0.95 },
  kiebitz:  { name: 'Kiebitz', text: 'Leichter Flitzer für enge Strecken.', price: 14000, top: 0.95, accel: 1.02, grip: 1.12, turbo: 1 },
  otter:    { name: 'Otter', text: 'Rutscht willig und lädt den Turbo schnell.', price: 22000, top: 0.99, accel: 1.05, grip: 1, turbo: 1.18 },
  bussard:  { name: 'Bussard', text: 'Gemacht für lange Geraden.', price: 30000, top: 1.07, accel: 1.06, grip: 1.02, turbo: 1.05 },
  nordwind: { name: 'Nordwind', text: 'Das schnellste Auto der Stadt.', price: 50000, top: 1.1, accel: 1.15, grip: 1.1, turbo: 1.1 },
});
export const FIRST_CAR = 'falter';

/** Tuning je Auto. gain: Zuwachs je Stufe auf den genannten Faktor. */
export const UPGRADES = freeze({
  engine: { name: 'Motor', stat: 'accel', gain: 0.02 },
  gears:  { name: 'Getriebe', stat: 'top', gain: 0.013 },
  tires:  { name: 'Reifen', stat: 'grip', gain: 0.02 },
  turbo:  { name: 'Turbo', stat: 'turbo', gain: 0.035 },
});
/** Preis der Stufen 1 bis 3: fester Teil plus Anteil am Autopreis. */
export const UPGRADE_PRICES = freeze([
  { base: 1500, share: 0.05 }, { base: 3000, share: 0.09 }, { base: 5000, share: 0.14 },
]);

/** Lacke, kostenlos. */
export const PAINTS = freeze({
  kupfer: { name: 'Kupfer', color: '#b5561f' }, rubin: { name: 'Rubin', color: '#9c1226' },
  nacht:  { name: 'Nachtblau', color: '#12284f' }, eis: { name: 'Eisblau', color: '#6fa9c4' },
  moos:   { name: 'Moos', color: '#2f5a34' }, gold: { name: 'Sandgold', color: '#c79a3c' },
  silber: { name: 'Silber', color: '#a9adb2' }, kohle: { name: 'Kohle', color: '#1d1f22' },
});

/**
 * Optisches Tuning je Auto, ohne Einfluss aufs Fahren. Der erste Eintrag jedes Teils ist der
 * Zustand ab Werk und kostet nichts. Ein gekaufter Eintrag gehört zu diesem Auto und lässt sich
 * beliebig wechseln. colorOf: Farbe zu diesem Teil. Je ein mittlerer Eintrag aus allen zehn Teilen
 * kostet zusammen etwa so viel wie das zweite Auto.
 */
export const LOOKS = freeze({
  finish:  { name: 'Lackart', options: {
    stock: { name: 'Glanz', price: 0 }, metallic: { name: 'Metallic', price: 400 },
    pearl: { name: 'Perlmutt', price: 900 }, matte: { name: 'Matt', price: 600 } } },
  spoiler: { name: 'Spoiler', options: {
    stock: { name: 'Serie', price: 0 }, none: { name: 'Ohne', price: 0 },
    lip:   { name: 'Abrisskante', price: 300 }, low: { name: 'Flacher Flügel', price: 600 },
    high:  { name: 'Hoher Flügel', price: 1000 }, twin: { name: 'Doppelflügel', price: 1500 } } },
  rims:    { name: 'Felgen', options: {
    stock: { name: 'Serie', price: 0 }, star: { name: 'Fünfstern', price: 400 },
    fork:  { name: 'Gabelspeiche', price: 600 }, mesh: { name: 'Kreuzspeiche', price: 800 },
    blade: { name: 'Turbine', price: 1000 }, dish: { name: 'Tiefbett', price: 1300 } } },
  rimColor: { name: 'Felgenfarbe', colorOf: 'rims', options: {
    silver: { name: 'Silber', price: 0, color: '#cbccd0' }, black: { name: 'Schwarz', price: 0, color: '#17181a' },
    white:  { name: 'Weiß', price: 0, color: '#eceae4' }, gold: { name: 'Gold', price: 0, color: '#c2953a' },
    bronze: { name: 'Bronze', price: 0, color: '#7d5230' }, red: { name: 'Rot', price: 0, color: '#a3182a' } } },
  tint:    { name: 'Scheiben', options: {
    stock: { name: 'Klar', price: 0 }, smoke: { name: 'Rauchgrau', price: 250 },
    black: { name: 'Tiefschwarz', price: 400 }, mirror: { name: 'Silber verspiegelt', price: 700 },
    blue:  { name: 'Blau verspiegelt', price: 700 } } },
  kit:     { name: 'Karosserie', options: {
    stock: { name: 'Serie', price: 0 }, sport: { name: 'Sportpaket', price: 900 },
    wide:  { name: 'Breitbau', price: 2000 } } },
  hood:    { name: 'Motorhaube', options: {
    stock: { name: 'Serie', price: 0 }, vents: { name: 'Luftschlitze', price: 400 },
    scoop: { name: 'Lufthutze', price: 700 }, dark: { name: 'Schwarz abgesetzt', price: 500 } } },
  exhaust: { name: 'Auspuff', options: {
    stock: { name: 'Serie', price: 0 }, twin: { name: 'Doppelrohr', price: 300 },
    quad:  { name: 'Vier Rohre', price: 600 }, center: { name: 'Mittelrohr', price: 500 } } },
  stance:  { name: 'Fahrwerk', options: {
    stock: { name: 'Serie', price: 0 }, low: { name: 'Tiefer', price: 400 }, slammed: { name: 'Ganz tief', price: 800 } } },
  stripes: { name: 'Streifen', options: {
    stock: { name: 'Serie', price: 0 }, none: { name: 'Ohne', price: 0 },
    center: { name: 'Doppelstreifen', price: 250 }, side: { name: 'Seitenstreifen', price: 250 },
    wedge:  { name: 'Keil', price: 400 }, sprint: { name: 'Zielkaro', price: 500 } } },
  stripeColor: { name: 'Streifenfarbe', colorOf: 'stripes', options: {
    cream: { name: 'Creme', price: 0, color: '#ddd8cc' }, black: { name: 'Schwarz', price: 0, color: '#141517' },
    red:   { name: 'Rot', price: 0, color: '#b01c2c' }, orange: { name: 'Orange', price: 0, color: '#d9691c' },
    gold:  { name: 'Gold', price: 0, color: '#c79a3c' }, blue: { name: 'Blau', price: 0, color: '#2a62b0' } } },
  neon:    { name: 'Unterbodenlicht', options: {
    stock: { name: 'Ohne', price: 0 }, steady: { name: 'Dauerlicht', price: 800 },
    pulse: { name: 'Pulsierend', price: 1200 } } },
  neonColor: { name: 'Lichtfarbe', colorOf: 'neon', options: {
    blue:   { name: 'Blau', price: 0, color: '#2f7dff' }, green: { name: 'Grün', price: 0, color: '#33e06a' },
    violet: { name: 'Violett', price: 0, color: '#a044ff' }, red: { name: 'Rot', price: 0, color: '#ff3040' },
    amber:  { name: 'Bernstein', price: 0, color: '#ffa52a' }, white: { name: 'Weiß', price: 0, color: '#e6efff' } } },
});

export const PLAYER = 'player';

/** Die sieben Gegner. style: 0 vorsichtig bis 1 draufgängerisch, für ai.js. look (freiwillig): Teile aus LOOKS, Fehlendes ab Werk. */
export const DRIVERS = freeze({
  mira:  { name: 'Mira', car: 'kiebitz', paint: 'eis', style: 0.4,
    look: { spoiler: 'lip', rims: 'mesh', rimColor: 'white', stripes: 'side', stripeColor: 'black', stance: 'low' } },
  jonte: { name: 'Jonte', car: 'dachs', paint: 'moos', style: 0.2,
    look: { rims: 'fork', rimColor: 'bronze', tint: 'smoke', stripes: 'center' } },
  salka: { name: 'Salka', car: 'bussard', paint: 'rubin', style: 0.9,
    look: { finish: 'pearl', kit: 'wide', spoiler: 'high', rims: 'blade', rimColor: 'gold', tint: 'black', stance: 'slammed' } },
  bruno: { name: 'Bruno', car: 'dachs', paint: 'gold', style: 0.7,
    look: { finish: 'matte', kit: 'sport', spoiler: 'low', rims: 'dish', rimColor: 'black', tint: 'black', hood: 'scoop', stripes: 'wedge', stripeColor: 'black' } },
  ilvy:  { name: 'Ilvy', car: 'otter', paint: 'silber', style: 0.6,
    look: { finish: 'metallic', kit: 'sport', rims: 'star', rimColor: 'red', tint: 'blue', hood: 'vents', stripes: 'side', stripeColor: 'red' } },
  tarek: { name: 'Tarek', car: 'nordwind', paint: 'kohle', style: 0.8,
    look: { finish: 'matte', kit: 'wide', spoiler: 'twin', rims: 'blade', rimColor: 'black', tint: 'mirror', exhaust: 'quad', stripes: 'center', stripeColor: 'orange' } },
  oda:   { name: 'Oda', car: 'falter', paint: 'nacht', style: 0.1,
    look: { rimColor: 'white', stripes: 'center' } },
});

/**
 * Meisterschaft. Ein Pokal öffnet sich, sobald der vorige auf dem Treppchen beendet wurde
 * (Schwierigkeit egal). Strecken öffnen sich mit dem ersten Pokal, der sie enthält.
 * strength: Stärke der Gegnerautos (gleicher Maßstab wie carStrength in state.js).
 */
export const CUPS = freeze({
  hafen:  { name: 'Hafenpokal', strength: 0.92, prize: 1400, bonus: 3000,
    races: [{ track: 'kai', laps: 2 }, { track: 'docks', laps: 3 }, { track: 'kai', laps: 3, light: 'night' }] },
  stadt:  { name: 'Stadtpokal', strength: 0.94, prize: 2200, bonus: 6000,
    races: [{ track: 'altstadt', laps: 3 }, { track: 'neon', laps: 3 }, { track: 'docks', laps: 3, light: 'rain' }] },
  kueste: { name: 'Küstenpokal', strength: 0.99, prize: 3200, bonus: 10000,
    races: [{ track: 'tangente', laps: 3 }, { track: 'klippe', laps: 3 }, { track: 'altstadt', laps: 3, light: 'evening' }, { track: 'klippe', laps: 3, light: 'rain' }] },
  nacht:  { name: 'Großer Nachtpreis', strength: 1.06, prize: 4500, bonus: 16000,
    races: [{ track: 'neon', laps: 3 }, { track: 'tangente', laps: 3, light: 'night' }, { track: 'kai', laps: 3, light: 'rain' }, { track: 'klippe', laps: 3, light: 'night' }] },
});

export const RACING = freeze({
  cupPoints: [10, 8, 6, 5, 4, 3, 2, 1],                       // je Rennen, nach Platz
  prizeByPlace: [1, 0.8, 0.65, 0.55, 0.45, 0.38, 0.32, 0.26],   // Anteil am Preisgeld
  podium: 3,
  singlePrize: 900,          // Einzelrennen über defaultLaps, mal carStrength; mehr Runden zahlen anteilig mehr
  minLaps: 1, defaultLaps: 3, maxLaps: 5,
  maxMoney: 1e9,
});

export const GHOST = freeze({ rate: 5, maxSeconds: 180 });     // Aufnahmen je Sekunde; längere Runden zählen nicht

/** Erfolge; count: Zähler aus state.stats, der den Wert erreichen muss. Andere meldet race.js. */
export const TROPHIES = freeze({
  firstWin:   { name: 'Erster Sieg', text: 'Gewinne ein Rennen.', count: 'wins', goal: 1 },
  wins25:     { name: 'Seriensieger', text: 'Gewinne 25 Rennen.', count: 'wins', goal: 25 },
  km500:      { name: 'Dauerläufer', text: 'Fahre 500 Kilometer.', count: 'meters', goal: 500000 },
  drift10:    { name: 'Querfahrer', text: 'Drifte insgesamt 10 Kilometer.', count: 'driftMeters', goal: 10000 },
  cleanRace:  { name: 'Kratzerfrei', text: 'Gewinne ein Rennen, ohne eine Leitplanke zu berühren.' },
  comeback:   { name: 'Von ganz hinten', text: 'Gewinne, nachdem du in der letzten Runde Letzter warst.' },
  fullGarage: { name: 'Volle Garage', text: 'Besitze alle Autos.' },
  allCups:    { name: 'Stadtmeister', text: 'Gewinne alle vier Pokale.' },
  hardCups:   { name: 'Unschlagbar', text: 'Gewinne alle vier Pokale auf Schwer.' },
});
