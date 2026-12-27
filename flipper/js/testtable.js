// Flipper – schlichter Prüftisch, nur für Tests der Physik. Enthält jedes Bauteil einmal.
// Das Spiel lädt ihn nicht; der echte Tisch steht in tables.js.

/** Spiegelt x an der Mitte zwischen linker Wand und Abschussbahn. */
const flip = (points) => points.map(([x, y]) => [47.5 - x, y]);

const guide = [[5, 70], [5, 82], [12.4, 86.2]];
const back = [[9, 70], [9, 78], [15, 81.6]];
const face = [[9, 70], [15, 81.6]];

export const TEST_TABLE = {
  id: 'test', rev: 1, name: 'Prüftisch', missions: [],
  parts: [
    { id: 'top', type: 'arc', pos: [26, 26], radius: 26, from: 180, to: 360, bounce: 'metal' },
    { id: 'lane-wall', type: 'wall', points: [[47.5, 104], [47.5, 31]], bounce: 'metal' },
    { id: 'lane-gate', type: 'gate', points: [[47.5, 31], [52, 25]], dir: [-0.8, -0.6] },
    { id: 'plunger', type: 'plunger', pos: [49.75, 98] },

    { id: 'left', type: 'flipper', side: 'left', pos: [13.3, 88] },
    { id: 'right', type: 'flipper', side: 'right', pos: [34.2, 88] },
    { id: 'upper', type: 'flipper', side: 'right', pos: [45.5, 56], length: 7 },
    { id: 'guide-left', type: 'wall', points: guide },
    { id: 'guide-right', type: 'wall', points: flip(guide) },
    { id: 'back-left', type: 'wall', points: back },
    { id: 'back-right', type: 'wall', points: flip(back) },
    { id: 'sling-left', type: 'sling', points: face },
    { id: 'sling-right', type: 'sling', points: flip(face) },
    { id: 'out-left', type: 'lane', group: 'outlanes', points: [[0, 74], [5, 74]] },
    { id: 'out-right', type: 'lane', group: 'outlanes', points: [[42.5, 74], [47.5, 74]] },

    { id: 'bumper-1', type: 'bumper', group: 'bumpers', pos: [19, 24], radius: 3 },
    { id: 'bumper-2', type: 'bumper', group: 'bumpers', pos: [28, 24], radius: 3 },
    { id: 'bumper-3', type: 'bumper', group: 'bumpers', pos: [23.5, 33], radius: 3 },
    { id: 'target', type: 'target', points: [[0.5, 40], [0.5, 45]] },
    { id: 'drop-1', type: 'drop', group: 'bank', points: [[17, 45], [20, 45]] },
    { id: 'drop-2', type: 'drop', group: 'bank', points: [[21, 45], [24, 45]] },
    { id: 'drop-3', type: 'drop', group: 'bank', points: [[25, 45], [28, 45]] },
    { id: 'spinner', type: 'spinner', points: [[0, 34], [5, 34]] },
    { id: 'hole', type: 'hole', pos: [43.5, 40], eject: [-60, 40] },

    { id: 'ramp-in', type: 'ramp', points: [[34, 44], [39, 44]], dir: [0, -1], from: 0, to: 1 },
    { id: 'rail-out', type: 'wall', layer: 1, points: [[39, 45], [39, 20]], bounce: 'metal' },
    { id: 'rail-in', type: 'wall', layer: 1, points: [[34, 45], [34, 20]], bounce: 'metal' },
    { id: 'curve-out', type: 'arc', layer: 1, pos: [23, 20], radius: 16, from: 180, to: 360, bounce: 'metal' },
    { id: 'curve-in', type: 'arc', layer: 1, pos: [23, 20], radius: 11, from: 180, to: 360, bounce: 'metal' },
    { id: 'rail-out-2', type: 'wall', layer: 1, points: [[7, 20], [7, 61]], bounce: 'metal' },
    { id: 'rail-in-2', type: 'wall', layer: 1, points: [[12, 20], [12, 61]], bounce: 'metal' },
    { id: 'ramp-out', type: 'ramp', points: [[7, 60], [12, 60]], dir: [0, 1], from: 1, to: 0 },
  ],
};
