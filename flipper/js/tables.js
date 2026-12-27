// Flipper – Tische. Nur Daten: Aufbau, Beschriftung und Aufgaben. Bauteile und Winkel
// sind in config.js beschrieben, checkTable() in engine.js prüft einen Tisch.
//
// table = { id, rev, name, parts, missions, finale, roles }
//   id, rev   Der Spielstand merkt sich beides: id nie ändern, rev bei jeder Änderung an
//             parts oder missions um 1 erhöhen (ein offenes Spiel wird dann verworfen).
//   missions  { id, name, text, start: { group, hits }, goal: { group, hits }, time, score }
//             group meint eine Gruppe oder die id eines einzelnen Bauteils.
//   finale    { name, text, groups, time, score }: jede Gruppe einmal treffen
//   roles     Gruppen, die rules.js für Kombos, Faktor, Multiball und Finale braucht

const MIDDLE = 23.75;              // zwischen linker Wand und Abschussbahn (0 bis 47,5)
const flip = (points) => points.map(([x, y]) => [2 * MIDDLE - x, y]);

const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(freeze);
  return Object.freeze(value);
};

/** Dasselbe Bauteil links und rechts. */
const pair = (id, part) => [
  { id: `${id}-left`, ...part },
  { id: `${id}-right`, ...part, points: flip(part.points) },
];

/**
 * Eine Rampe: über der Auffahrt weitet sich die Schiene, damit die Kugel beim Wechsel der
 * Ebene nicht versetzt wird. Oben eine Kehre nach außen, dann hinab in die Innenbahn.
 */
function ramp(side, group) {
  const left = side === 'left';
  const at = (points) => (left ? points : flip(points));
  const turn = left ? 10.5 : 2 * MIDDLE - 10.5;
  const rail = (id, points) => ({ id: `${id}-${side}`, type: 'wall', layer: 1, points: at(points), bounce: 'metal' });
  const curve = (id, radius) => ({
    id: `${id}-${side}`, type: 'arc', layer: 1, pos: [turn, 30], radius, from: 180, to: 360, bounce: 'metal',
  });
  return [
    { id: `ramp-in-${side}`, type: 'ramp', points: at([[11.8, 45], [17.2, 45]]), dir: [0, -1], from: 0, to: 1 },
    rail('rail-up-a', [[10.5, 46], [10.5, 45], [12, 39], [12, 30]]),
    rail('rail-up-b', [[18.5, 46], [18.5, 45], [16, 39], [16, 30]]),
    curve('curve-a', 1.5),
    curve('curve-b', 5.5),
    rail('rail-down-a', [[9, 30], [9, 70.5]]),
    rail('rail-down-b', [[5, 30], [5, 70.5]]),
    { id: `ramp-${side}`, type: 'ramp', group, points: at([[5, 69.5], [9, 69.5]]), dir: [0, 1], from: 1, to: 0 },
  ];
}

const MIDNIGHT_FAIR = {
  id: 'midnight-fair', rev: 2, name: 'Mitternachtskirmes',
  roles: { lights: 'lights', ramps: 'ramps', bank: 'ducks', hole: 'lottery' },
  parts: [
    // Rahmen und Abschuss
    { id: 'top', type: 'arc', pos: [26, 26], radius: 26, from: 180, to: 360, bounce: 'metal' },
    { id: 'lane-wall', type: 'wall', points: [[47.5, 104], [47.5, 31]], bounce: 'metal' },
    { id: 'lane-gate', type: 'gate', points: [[47.5, 31], [52, 25]], dir: [-0.8, -0.6] },
    { id: 'plunger', type: 'plunger', pos: [49.75, 98] },

    // Unten: Flipper, Schleudern, Innen- und Außenbahnen
    // Auch halb gehoben muss zwischen den Flippern mehr als eine Kugel Platz sein: Sonst
    // sperren sie beim blinden Dauerdrücken die Mitte.
    { id: 'flipper-left', type: 'flipper', side: 'left', pos: [13.3, 88], length: 7.8, rest: 22, swing: 50 },
    { id: 'flipper-right', type: 'flipper', side: 'right', pos: [34.2, 88], length: 7.8, rest: 22, swing: 50 },
    ...pair('guide', { type: 'wall', points: [[3.4, 70.3], [3.4, 81.5], [12.4, 86.2]] }),
    ...pair('sling-back', { type: 'wall', points: [[9, 70], [9, 78], [15, 81.6]] }),
    ...pair('sling', { type: 'sling', group: 'slings', points: [[9, 70], [15, 81.6]] }),
    ...pair('outlane', { type: 'lane', group: 'outlanes', points: [[0, 75], [3.4, 75]] }),
    ...pair('inlane', { type: 'lane', group: 'inlanes', points: [[3.4, 75], [9, 75]] }),

    // Oberer Flipper
    { id: 'flipper-upper', type: 'flipper', side: 'right', pos: [46, 58], length: 5.6 },
    { id: 'upper-guide', type: 'wall', points: [[47.5, 52], [46.6, 56.6]] },
    { id: 'upper-block', type: 'wall', points: [[46.4, 59.4], [43.1, 62]] },
    { id: 'star-bottom', type: 'wall', points: [[43.1, 66], [47.5, 68.5]] },

    // Schießbude: drei Fallziele an der linken Wand
    { id: 'gallery-top', type: 'wall', points: [[0, 51], [4.4, 56]] },
    { id: 'gallery-back', type: 'wall', points: [[3.8, 56], [3.8, 66]] },
    { id: 'gallery-bottom', type: 'wall', points: [[4.4, 66], [0, 68.5]] },
    { id: 'duck-1', type: 'drop', group: 'ducks', points: [[4.8, 56], [4.8, 59]] },
    { id: 'duck-2', type: 'drop', group: 'ducks', points: [[4.8, 59.5], [4.8, 62.5]] },
    { id: 'duck-3', type: 'drop', group: 'ducks', points: [[4.8, 63], [4.8, 66]] },

    // Inseln zwischen Umlauf und Rampe, unten mit Zielen, oben schräg zur Mitte
    ...pair('island', { type: 'wall', points: [[10.8, 50], [10.8, 34]] }),
    ...pair('island-side', { type: 'wall', points: [[5.5, 50], [5.5, 27]] }),
    ...pair('island-roof', { type: 'wall', points: [[5.5, 27], [18.2, 41.5], [18.2, 47]], bounce: 'rubber' }),
    ...pair('star', { type: 'target', group: 'stars', points: [[5.5, 50], [10.8, 50]] }),
    { id: 'star-side', type: 'target', group: 'stars', points: [[42.7, 62], [42.7, 66]] },

    // Umläufe: links mit Drehtor
    { id: 'wheel', type: 'spinner', group: 'wheel', points: [[0, 43], [5.5, 43]] },
    { id: 'orbit-left', type: 'lane', group: 'orbits', points: [[0, 31], [5.5, 31]] },
    { id: 'orbit-right', type: 'lane', group: 'orbits', points: [[42, 36], [47.5, 36]] },

    ...ramp('left', 'ramps'),
    ...ramp('right', 'ramps'),

    // Oben: drei Lichterbahnen, darunter der Autoscooter
    { id: 'post-1', type: 'wall', points: [[15.5, 9], [15.5, 14]], bounce: 'rubber' },
    { id: 'post-2', type: 'wall', points: [[21, 9], [21, 14]], bounce: 'rubber' },
    { id: 'post-3', type: 'wall', points: [[26.5, 9], [26.5, 14]], bounce: 'rubber' },
    { id: 'post-4', type: 'wall', points: [[32, 9], [32, 14]], bounce: 'rubber' },
    { id: 'light-1', type: 'lane', group: 'lights', points: [[15.5, 12], [21, 12]] },
    { id: 'light-2', type: 'lane', group: 'lights', points: [[21, 12], [26.5, 12]] },
    { id: 'light-3', type: 'lane', group: 'lights', points: [[26.5, 12], [32, 12]] },
    { id: 'scooter-1', type: 'bumper', group: 'scooters', pos: [18, 21], radius: 3 },
    { id: 'scooter-2', type: 'bumper', group: 'scooters', pos: [29.5, 21], radius: 3 },
    { id: 'scooter-3', type: 'bumper', group: 'scooters', pos: [23.75, 29], radius: 3 },

    // Losbude
    { id: 'lottery', type: 'hole', group: 'lottery', pos: [23.75, 41], eject: [-55, 30] },
  ],
  missions: [
    {
      id: 'ghost', name: 'Geisterbahn', text: 'Fahre zwei Rampen und fange den Geist.',
      start: { group: 'ramp-left', hits: 1 }, goal: { group: 'ramps', hits: 2 }, time: 45, score: 100000,
    },
    {
      id: 'wheel', name: 'Riesenrad', text: 'Bring das Drehtor in Schwung.',
      start: { group: 'ramp-right', hits: 1 }, goal: { group: 'wheel', hits: 15 }, time: 45, score: 100000,
    },
    {
      id: 'gallery', name: 'Schießbude', text: 'Triff sechs Enten.',
      start: { group: 'ducks', hits: 3 }, goal: { group: 'ducks', hits: 6 }, time: 45, score: 100000,
    },
    {
      id: 'scooter', name: 'Autoscooter', text: 'Remple, bis die Funken sprühen.',
      start: { group: 'scooters', hits: 20 }, goal: { group: 'scooters', hits: 15 }, time: 40, score: 75000,
    },
    {
      id: 'lottery', name: 'Losbude', text: 'Triff drei Sterne und löse den Hauptgewinn ein.',
      start: { group: 'lottery', hits: 2 }, goal: { group: 'stars', hits: 3 }, time: 45, score: 75000,
    },
  ],
  finale: {
    name: 'Lichtermeer', text: 'Bring alle Buden zum Leuchten!',
    groups: ['ramp-left', 'ramp-right', 'ducks', 'scooters', 'stars', 'lottery'], time: 75, score: 1000000,
  },
};

export const TABLES = freeze([MIDNIGHT_FAIR]);

export const tableById = (id) => TABLES.find((t) => t.id === id) ?? null;
