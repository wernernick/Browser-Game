// Super Dieter – eigene Pixelbilder als Daten. Je Bild höchstens drei Farben, dazu
// durchsichtig ('.'); k ist immer die dunkle Umrissfarbe. Alles schaut nach rechts.
//
//   ART[name]          { colors, frames: [[Zeile, …], …] }
//   HAT_ART[hatId]     dasselbe, seine Oberkante liegt HAT_LIFT Pixel über der von Dieter
//   TILE_ART[name]     Kacheln; ihre Farben kommen je Welt aus LOOKS
//   LOOKS[worldId]     Farben und Kacheln einer Welt: [Bild, Farben, Bild für tiefer liegende Felder]. Zeichen wie
//                      in TILES, dazu a, b (Hahn-Blöcke, gerade leer) und q (Platte in einer Wand), siehe tileOf() in scene.js
//   paint(rows, colors)        → Canvas (nur im Browser)
//   pixelSvg(rows, colors)     → SVG-Text mit scharfen Kanten, für die Oberfläche

export const INK = '#1d2b3a';
const CREAM = '#fff8e0';

/** Spiegelt die linke Hälfte. */
const both = (rows) => rows.map((row) => row + [...row].reverse().join(''));
const lines = (text) => text.trim().split('\n').map((line) => line.trim());
const empty = (n, width = 16) => new Array(n).fill('.'.repeat(width));

// --- Dieter: gelbe Regenjacke, Gummistiefel. Die Mütze liegt als eigenes Bild darüber. ---

const HEAD = lines(`
  ....kkkkkkk.....
  ...kpppppppk....
  ...kpppppppk....
  ...kpppkpkppk...
  ...kpppkpkpppk..
  ....kpppppppk...
`);
const hero = (torso, head = HEAD) => [...empty(1), ...head, ...lines(torso)];

/** Beide Arme oben, dazu die Beine. */
const holding = (legs) => hero(`
  .kyykyyyyykyyk..
  ..kyyyyyyyyyk...
  ...kyyyyyyyk....
  ...kyyyyyyyk....
  ...kyyyyyyyk....
  ...kyyyyyyyk....
  ....kkkkkkk.....${legs}`, lines(`
  .kk.kkkkkkk.kk..
  kppkpppppppkppk.
  kppkpppppppkppk.
  .kpkppkpkppkpk..
  .kkkppkpkpppkk..
  .kpkpppppppkpk..`));

const HERO_FRAMES = {
  idle: hero(`
    ....kkkkkkk.....
    ...kyyyyyyyk....
    ..kyykyyyykyk...
    ..kyykyyyykyk...
    ..kppkyyyykpk...
    ...kkyyyyyykk...
    ....kkkkkkkk....
    ....kkk..kkk....
    ....kkkk.kkkk...`),
  run1: hero(`
    ....kkkkkkk.....
    ...kyyyyyyykk...
    ..kykyyyyyyypk..
    .kpkyyyyyyykk...
    ..kkyyyyyyyk....
    ...kyyyyyyyyk...
    ...kkkkkkkkkkk..
    ..kkk.....kkkk..
    ..kkkk.....kk...`),
  run2: hero(`
    ....kkkkkkk.....
    ...kyyyyyyyk....
    ...kyykyyyyk....
    ...kyykyyyyk....
    ...kykppkyyk....
    ...kyykkyyyk....
    ....kkkkkkk.....
    .....kkkkk......
    .....kkkkkk.....`),
  run3: hero(`
    ....kkkkkkk.....
    ...kyyyyyyyk....
    ..kyyykyyyykk...
    ..kpkyykyyyypk..
    ...kkyykppyyk...
    ...kyyyykkyyk...
    ....kkkkkkkkk...
    ...kkkk..kkk....
    ...kk....kkkk...`),
  jump: hero(`
    ...kkkkkkkkkkk..
    ..kyyyyyyyyypk..
    .kpykyyyyyykk...
    ..kkyyyyyyyk....
    ...kyyyyyyyyk...
    ...kyyyyyyyyk...
    ...kkkkkkkkkkk..
    ..kkkk...kkkkk..
    ..kk............`),
  fall: hero(`
    .kkkkkkkkkkkk...
    .kpkyyyyyyykpk..
    ..kkyyyyyyyykk..
    ...kyyyyyyyk....
    ...kyyyyyyyk....
    ..kyyyyyyyyyk...
    ..kkkkkkkkkkk...
    ...kkk...kkk....
    ...kkkk..kkkk...`),
  hurt: hero(`
    .kk.kkkkkkk.kk..
    .kpkyyyyyyykpk..
    ..kyyyyyyyyyk...
    ...kyyyyyyyk....
    ...kyyyyyyyk....
    ...kyyyyyyyk....
    ....kkkkkkk.....
    ..kkkk...kkkk...
    ..kkk.....kkk...`, lines(`
    ....kkkkkkk.....
    ...kpppppppk....
    ...kpppppppk....
    ...kpkkpkkppk...
    ...kppkpkppppk..
    ....kpppkppk....`)),
  cheer: hero(`
    .kpkkkkkkkkkpk..
    .kyykyyyyykyyk..
    ..kyyyyyyyyyk...
    ...kyyyyyyyk....
    ...kyyyyyyyk....
    ...kyyyyyyyk....
    ....kkkkkkk.....
    ....kkk.kkk.....
    ....kkkkkkkk....`, lines(`
    .kk.kkkkkkk.kk..
    kppkpppppppkppk.
    kppkpppppppkppk.
    .kpkppkpkppkpk..
    .kkkppkpkpppkk..
    .kpkpkkkkppkpk..`)),
  // Aus dem Ausbau: an der Wand, Stampfer, mit Kürbis über dem Kopf
  wall: hero(`
    ....kkkkkkk.....
    ...kyyyyyyykkkk.
    ...kyyyyyyyyyypk
    ...kyyyyyykkkkk.
    ...kyyyyyyyk....
    ...kyyyyyyyykk..
    ...kkkkkkkkkkkk.
    ....kkk...kkkk..
    ....kkkk...kk...`),
  pound: hero(`
    .kk.kkkkkkk.kk..
    .kpkyyyyyyykpk..
    ..kkyyyyyyykk...
    ...kyyyyyyyk....
    ...kyyyyyyykkk..
    ...kkkkkkkkkkkk.
    ...kkkkkkk.kkkk.
    ................
    ................`),
  carry: holding(`
    ....kkk..kkk....
    ....kkkk.kkkk...`),
  carry1: holding(`
    ..kkk.....kkkk..
    ..kkkk.....kk...`),
  carry2: holding(`
    .....kkkkk......
    .....kkkkkk.....`),
};

export const HAT_ART = {
  bobble: { colors: { b: '#3a86d8', w: CREAM }, frames: [lines(`
    .....kkkk.......
    ....kwwwwk......
    ....kwwwwk......
    ...kkkkkkkk.....
    ..kbbbbbbbbk....
    ..kbbbbbbbbk....
    ..kwbwbwbwbk....
    ..kkkkkkkkkk....`)] },
  straw: { colors: { s: '#ffe08a', r: '#e2375a' }, frames: [lines(`
    ................
    ....kkkkkkk.....
    ...ksssssssk....
    ...ksssssssk....
    ...krrrrrrrk....
    kkkkkkkkkkkkkkk.
    kssssssssssssssk
    .kkkkkkkkkkkkkk.`)] },
  pot: { colors: { t: '#e0703a', g: '#6fd04a' }, frames: [lines(`
    ...kk...kk......
    ..kggk.kggk.....
    ...kggkgkk......
    ..kkkkgkkkkk....
    ...ktttttttk....
    ...ktttttttk....
    ..kkkkkkkkkkk...
    ..kttttttttttk..`)] },
  helmet: { colors: { c: '#35c2b0', w: CREAM }, frames: [lines(`
    ................
    .....kkkkkk.....
    ...kkccwccwkk...
    ..kccccwccwcck..
    ..kccccwccwccck.
    .kcccccwccwccck.
    .kkkkkkkkkkkkkk.
    ................`)] },
  crown: { colors: { g: '#8be04e', d: '#2f9e5b' }, frames: [lines(`
    ..kk..kkk..kk...
    .kggkkgggkkggk..
    .kgdgkgdgkgdgk..
    ..kgdggdggdgk...
    ..kggdgdgdggk...
    ..kdggdddggdk...
    ..kkkkkkkkkkk...
    ................`)] },
};

// --- Gegner --------------------------------------------------------------------------------

const mower = (wheels, blades) => lines(`
  .....kkkkkk.....
  ....krrrrrrk....
  ...krrrrrrrrkk..
  ..krrrrrrrrrrrk.
  .krrrrrrrkkkkkk.
  .krrrrrrkwwkwwwk
  .krrrrrrkwkkwkkk
  .kkkkkkkkkkkkkk.
  .krrrrrrrrrrrrk.
  kkkkkkkkkkkkkkkk
  ${wheels}
  ${blades}`);
const snail = (...foot) => lines(`
  ....kkkkk.......
  ..kkvvvvvkk.k.k.
  .kvvkkkkvvk.k.k.
  .kvkvvvvkvkkkkk.
  kvvkvkkvkvkggkgk
  kvvkvkvvkvkggkgk
  kvvkvvkkvvkggggk
  .kvvkkkvvkkgggk.
  ${foot[0]}
  ${foot[1]}
  ${foot[2]}`);
const wasp = (wings) => [...lines(wings), ...lines(`
  ...kkkkkkkkkk...
  ..kyykkyykkkkkk.
  kkyyykkyykkwkwk.
  .kyyykkyykkkkkkk
  ..kyykkyykkkkkk.
  ...kkkkkkkkkk...`)];
const mole = (hands) => lines(`
  .....kkkkkk.....
  ...kkbbbbbbkk...
  ..kbbbbbbbbbbk..
  ..kbbkbbbkbbbk..
  .kbbbkbbbkbbbbk.
  .kbbbbbpppbbbbk.
  .kbbbbkpppkbbbk.
  ${hands[0]}
  ${hands[1]}
  ${hands[2]}
  .kbbbbbbbbbbbbk.
  .kbbbbbbbbbbbbk.
  kkkkkkkkkkkkkkkk`);
const blower = (face, wheels) => lines(`
  ......kkkk......
  .....koooook....
  ...kkkkkkkkkk...
  ..koooooooooook.
  ..kookkkkkkkkok.
  ..kokwwkwwkkkok.
  ..kokwkkwkkkkok.
  ..kookkkkkkkook.
  ${face}
  ..kooooooooook..
  ...kkkkkkkkkk...
  ..koooooooooook.
  .kkkkkkkkkkkkkkk
  ${wheels}
  .kwkkwkkwkkwkkk.
  ..kkkkkkkkkkkk..`);

/** Oben Panzer mit Dornen: Draufspringen hilft hier sichtbar nicht. */
const hedger = (...rows) => lines(`
  ...k...k...k....
  ..kwk.kwk.kwk...
  .kwwwkwwwkwwwk..
  kwwwwwwwwwwwwwk.
  kkkkkkkkkkkkkkk.
  .kooookkkkkkk...
  .kooookwwkwwk...
  .kooookwkkwkkkkk
  ${rows[2]}
  .koooookkkkkkkkk
  .kkkkkkkkkkkkk..
  ${rows[0]}
  ${rows[1]}
  ..kk...kk...kk..`);

/** Endgegner, 32 × 29: ein Haufen aus Mähdach, Kessel und Rollen. */
const boss = (eyes, mouth, wheels) => [
  ...both(lines(`
    ..............kk
    .............kww
    ..............kk
    .......kkkkkkkkk
    .....kkmmmmmmmmm
    ....kmmmmmmmmmmm
    ...kmmmmmmmmmmmm
    ..kmmkkkkkkkkkkk
    ..kmkkkkkkkkkkkk
  `)),
  ...lines(eyes),
  ...both(lines(`
    ..kmkkkkkkkkkkkk
    ..kmmkkkkkkkkkkk
    .kkmmmmmmmmmmmmm
    kwkmmmmmmmmmmmmm
    kwkmmkkkkkkkkkkk
  `)),
  ...lines(mouth),
  ...both(lines(`
    kwkmmkkkkkkkkkkk
    kwkmmmmmmmmmmmmm
    .kkmmmmmmmmmmmmm
    ..kkkkkkkkkkkkkk
    .kmmmmmmmmmmmmmm
    kkkkkkkkkkkkkkkk
  `)),
  ...lines(wheels),
];
/** Zweiter Endgegner, 32 × 32: Kabine mit Lampe, davor Schild und Walze. */
const plough = (eyes, drum, tracks) => [
  ...both(lines(`
    .............kkk
    ............kwww
    ............kwww
    .............kkk
    .....kkkkkkkkkkk
    ....kmmmmmmmmmmm
    ...kmmmmmmmmmmmm
    ..kmmkkkkkkkkkkk
    ..kmkkkkkkkkkkkk`)),
  ...lines(eyes),
  ...both(lines(`
    ..kmkkkkkkkkkkkk
    ..kmmkkkkkkkkkkk
    ..kmmmmmmmmmmmmm
    .kkkkkkkkkkkkkkk
    kwwwwwwwwwwwwwww
    kwwwwwwwwwwwwwww
    kkkkkkkkkkkkkkkk`)),
  ...lines(drum),
  ...both(lines(`
    kkkkkkkkkkkkkkkk
    kwwwwwwwwwwwwwww
    kkkkkkkkkkkkkkkk
    ..kmmmmmmmmmmmmm
    .kkkkkkkkkkkkkkk`)),
  ...lines(tracks),
];
const DRUM = [`
  kwwkkkwwkkkwwkkkwwkkkwwkkkwwkkkk
  kkwwkkkwwkkkwwkkkwwkkkwwkkkwwkkk
  kkkwwkkkwwkkkwwkkkwwkkkwwkkkwwkk`, `
  kkkwwkkkwwkkkwwkkkwwkkkwwkkkwwkk
  kkwwkkkwwkkkwwkkkwwkkkwwkkkwwkkk
  kwwkkkwwkkkwwkkkwwkkkwwkkkwwkkkk`];
const TRACKS = [`
  .kwwkkwwkkwwkkwwkkwwkkwwkkwwkkk.
  .kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.
  .kkwkkwkkwkkwkkwkkwkkwkkwkkwkkk.
  ..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..`, `
  .kkwwkkwwkkwwkkwwkkwwkkwwkkwwkk.
  .kkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.
  .kwkkwkkwkkwkkwkkwkkwkkwkkwkkkk.
  ..kkkkkkkkkkkkkkkkkkkkkkkkkkkk..`];
const EYES = {
  roll: `
    ..kmkkwwwwwkkkkkkkkkkwwwwwkkmk..
    ..kmkkkwwwwwwkkkkkkwwwwwwkkkmk..
    ..kmkkkkwwkkwkkkkkkwwkkwkkkkmk..`,
  dizzy: `
    ..kmkkkwwkkwwkkkkkkwwkkwwkkkmk..
    ..kmkkkkkwwkkkkkkkkkkwwkkkkkmk..
    ..kmkkkwwkkwwkkkkkkwwkkwwkkkmk..`,
  asleep: `
    ..kmkkkkkkkkkkkkkkkkkkkkkkkkmk..
    ..kmkkwwwwwwkkkkkkkkwwwwwwkkmk..
    ..kmkkkkkkkkkkkkkkkkkkkkkkkkmk..`,
};
const TEETH = `
  kwkmkwwkwwkwwkwwkwwkwwkwwkwkmkwk
  kwkmkwwkwwkwwkwwkwwkwwkwwkwkmkwk`;
const ZZZ = `
  kwkmkkkkkkkkkkkkkkkkkkkkkkkkmkwk
  kwkmkkkkkkwwwwwwwwwwwwkkkkkkmkwk`;
const WHEELS = [`
  .kwwkkkwwkkkwwkkwwkkkwwkkkwwkkk.
  .kwkkkkwkkkkwkkkwkkkkwkkkkwkkkk.
  ..kkk..kkk..kkkkkkk..kkk..kkkk..`, `
  .kkkwkkkkwkkkkwkkkwkkkkwkkkkwkk.
  .kkwwkkkwwkkkwwkkwwkkkwwkkkwwkk.
  ..kkk..kkk..kkkkkkk..kkk..kkkk..`];

/** Gartentor, 32 × 32: Rankbogen mit Lattentür. */
const gate = (open) => both([
  '......kkkkkkkkkk',
  '...kkkgggggggggg',
  '..kggggkgggggggg',
  '.kggggggggggkggg',
  '.kggkgkkkkkkkkkk',
  '.kgggk..........',
  ...Array.from({ length: 5 }, (_, y) => `.k${y === 2 ? 'gkg' : 'ggg'}k..........`),
  ...Array.from({ length: 20 }, (_, y) => {
    if (open) return '.kgggkwk........';
    if (y === 0) return '.kgggk.kk..kk..k';
    if (y % 10 === 5 || y % 10 === 7) return '.kgggkkkkkkkkkkk';
    return y % 10 === 6 ? '.kgggkwwwwwwwwww' : '.kgggkwwkwwkwwkw';
  }),
  'kkkkkkkkkkkkkkkk',
]);

const valve = (wheel) => both([...lines(`
  kkkkkkkk
  kwwwwwww
  kwkkkkkk`), ...lines(wheel), ...lines(`
  kwkkkkkk
  kwwwwwww
  kbbbbbbb
  kbbbbbbb
  kkkkkkkk`)]);

/** Münze, 14 × 14, mit einem Zeichen von 12 × 6; ohne rechte Hälfte wird die linke gespiegelt. */
const medal = (left, right) => {
  const [l, r] = [lines(left), right ? lines(right) : null];
  const sign = l.map((row, y) => row + (r ? r[y] : [...row].reverse().join('')));
  const coin = both(lines(`
    ....kkk
    ..kkyyy
    .kyyyyy
    .kyyyyy
    kyyyyyy
    kyyyyyy
    kyyyyyy
    kyyyyyy
    kyyyyyy
    kyyyyyy
    .kyyyyy
    .koyyyy
    ..kkooo
    ....kkk`));
  return {
    colors: { y: '#ffd23f', o: '#e0803a' },
    frames: [coin.map((row, y) => [...row].map((c, x) => (sign[y - 4]?.[x - 1] === 'k' ? 'k' : c)).join(''))],
  };
};

export const ART = {
  hero: { colors: { y: '#ffd23f', p: '#ffc9a3' }, frames: Object.values(HERO_FRAMES) },
  mower: { colors: { r: '#ff6b4a', w: CREAM }, frames: [
    mower('.kwwk..kk..kwwk.', '.kkkk.k..k.kkkk.'), mower('.kwkk..kk..kwkk.', '.kkkk..kk..kkkk.')] },
  snail: { colors: { v: '#b07cff', g: '#9be36b' }, frames: [
    snail('.kkkkkkkkgggggk.', 'kgggggggggggggk.', 'kkkkkkkkkkkkkkk.'),
    snail('..kkkkkkkgggggk.', '.kgggggggggggggk', '.kkkkkkkkkkkkkkk')] },
  wasp: { colors: { y: '#ff9f1c', w: '#e9fbff' }, frames: [
    wasp(`
      ...kkkk.kkkk....
      ...kwwwkkwwwk...
      ...kwwwwkwwwk...
      ....kwwwkkwk....`),
    wasp(`
      ................
      ................
      .kkkkkkkk.......
      .kwwwwwwwkk.....`)] },
  mole: { colors: { b: '#a86cc9', p: '#ffb3c7' }, frames: [
    mole(['kppkbbbkkkbbkppk', 'kpppkbbbbbbkpppk', '.kkkbbbbbbbbkkk.']),
    mole(['.kbbbbbkkkbbbkpk', '.kkkbbbbbbbbkppk', 'kpppkbbbbbbbbkk.'])] },
  mound: { colors: { e: '#a9683c' }, frames: [
    lines(`
      .....kk..kk.....
      ...kkeekkeekk...
      ..keeekeeeeeek..
      .keeeeeeeekeeek.
      kkkkkkkkkkkkkkkk`)] },
  blower: { colors: { o: '#35b6c9', w: CREAM }, frames: [
    blower('..koooooookkkkkk', '.kkwkkwkkwkkwkk.'), blower('..koooooookkkkkk', '.kwkkwkkwkkwkkk.'),
    blower('..kooooookwwwwwk', '.kkwkkwkkwkkwkk.')] },
  boss: { colors: { m: '#e5527f', w: CREAM }, frames: [
    boss(`
      ..kmkkwwwwwkkkkkkkkkkwwwwwkkmk..
      ..kmkkkwwwwwwkkkkkkwwwwwwkkkmk..
      ..kmkkkkwwkkwkkkkkkwwkkwkkkkmk..`, TEETH, WHEELS[0]),
    boss(`
      ..kmkkwwwwwkkkkkkkkkkwwwwwkkmk..
      ..kmkkkwwwwwwkkkkkkwwwwwwkkkmk..
      ..kmkkkkwwkkwkkkkkkwwkkwkkkkmk..`, TEETH, WHEELS[1]),
    boss(`
      ..kmkkwkkkwkkkkkkkkkwkkkwkkkmk..
      ..kmkkkwkwkkkkkkkkkkkwkwkkkkmk..
      ..kmkkwkkkwkkkkkkkkkwkkkwkkkmk..`, ZZZ, WHEELS[0]),
    boss(`
      ..kmkkkkkkkkkkkkkkkkkkkkkkkkmk..
      ..kmkkwwwwwkkkkkkkkkwwwwwkkkmk..
      ..kmkkkkkkkkkkkkkkkkkkkkkkkkmk..`, ZZZ, WHEELS[0])] },

  // Aus dem Ausbau
  hopper: { colors: { t: '#7a7cf0', w: CREAM }, frames: [
    lines(`
      .......kk.......
      ......kttk......
      ..kkkkkkkkkkkk..
      .kttttttttttttk.
      .kttkkkkkkkkkkk.
      .kttkwwkkwwkkkk.
      .kttkwkkkwkkkkk.
      .kttttttttttttk.
      ..kkkkkkkkkkkk..
      ....kwwwwwwk....
      .....kkkkkk.....
      ..kkkkkkkkkkkk..
      .kwwwwwwwwwwwwk.
      .kkwkkwkkwkkwkk.`),
    lines(`
      .......kk.......
      ......kttk......
      ..kkkkkkkkkkkk..
      .kttttttttttttk.
      .kttkkkkkkkkkkk.
      .kttkwwkkwwkkkk.
      .kttkwkkkwkkkkk.
      .kttttttttttttk.
      ..kkkkkkkkkkkk..
      ....kwwk........
      .....kwwk.......
      ......kwwk......
      .......kwwk.....
      ......kwwk......
      ..kkkkkkkkkkkk..
      .kwwwwwwwwwwwwk.
      .kkwkkwkkwkkwkk.`)] },
  drone: { colors: { w: '#dfe8f2', r: '#ff4f4f' }, frames: [
    lines(`
      kkkkkkkkkkkkkkkk
      .......kk.......
      ..kkkkkkkkkkkk..
      .kwwwwwwwwwwwwk.
      kwwkkkkkkkkkkwwk
      kwwkrrkkkkrrkwwk
      kwwkkkkkkkkkkwwk
      .kwwwwwwwwwwwwk.
      ..kkkkkkkkkkkk..
      ...kwkwkkwkwk...
      ...kkkkkkkkkk...`),
    lines(`
      ....kkkkkkkk....
      .......kk.......
      ..kkkkkkkkkkkk..
      .kwwwwwwwwwwwwk.
      kwwkkkkkkkkkkwwk
      kwwkrrkkkkrrkwwk
      kwwkkkkkkkkkkwwk
      .kwwwwwwwwwwwwk.
      ..kkkkkkkkkkkk..
      ...kkwkwwkwkk...
      ...kkkkkkkkkk...`)] },
  hedger: { colors: { w: '#d3dce8', o: '#f0953a' }, frames: [
    hedger('.kwwk.kwwk.kwwk.', '.kwkk.kwkk.kwkk.', '..kookwwkkwwkkww'), hedger('.kwkk.kwkk.kwkk.', '.kwwk.kwwk.kwwk.', '..kookkwwkkwwkkw')] },
  plough: { colors: { m: '#ff8a3a', w: CREAM }, frames: [
    plough(EYES.roll, DRUM[0], TRACKS[0]), plough(EYES.roll, DRUM[1], TRACKS[1]),
    plough(EYES.dizzy, DRUM[0], TRACKS[0]), plough(EYES.asleep, DRUM[0], TRACKS[0])] },

  // --- Dinge -----------------------------------------------------------------------------
  radish: { colors: { r: '#f2476a', g: '#5fd04a' }, frames: [
    lines(`
      ..kkk..kkk..
      .kgggkkgggk.
      ..kkggggkk..
      ....kggk....
      ..kkkkkkkk..
      .krrkrrrrrk.
      .krkrrrrrrk.
      .krrrrrrrrk.
      ..krrrrrrk..
      ...kkrrkk...
      .....kk.....
      ......kk....`)] },
  gnome: { colors: { c: '#35c2d8', w: CREAM }, frames: [
    both(lines(`
      .......k
      ......kc
      .....kcc
      .....kcc
      ....kccc
      ...kcccc
      ...kkkkk
      ...kwkww
      ...kwwwc
      ..kwwwww
      .kckwwww
      .kcckwww
      .kccckww
      ..kkkkkk
      ...kkkkk
      ..kkkkkk`))] },
  barrel: { colors: { b: '#3a86d8', w: '#a8e6ff' }, frames: [
    both(lines(`
      ...kkkkk
      .kkwwwww
      kwwwwwww
      kkkwwwww
      kbbkkkkk
      kbbbbkbb
      kbbbbkbb
      kkkkkkkk
      kbbbbkbb
      kbbbbkbb
      kbbbbkbb
      kkkkkkkk
      kbbbbkbb
      .kbbbkbb
      .kbbbkbb
      ..kkkkkk`))] },
  duck: { colors: { y: '#ffe14d', o: '#ff8a2a' }, frames: [
    lines(`
      .....kkkk...
      ....kyyyyk..
      ....kyykyook
      k...kyyyykk.
      ykkkyyyyk...
      kyyyyyyyyk..
      .kyyyyyyyk..`)] },
  spring: { colors: { p: '#ff7ad1', w: CREAM }, frames: [
    both(lines(`
      kkkkkkkk
      kppppppp
      kwwwwwww
      kkkkkkkk
      ..kwk...
      ...kwk..
      ..kwk...
      kkkkkkkk`)),
    both(lines(`
      ........
      ........
      kkkkkkkk
      kppppppp
      kwwwwwww
      kkkkkkkk
      ..kwk.kw
      kkkkkkkk`)),
    both(lines(`
      kkkkkkkk
      kppppppp
      kwwwwwww
      kkkkkkkk
      ..kwk...
      ...kwk..
      ....kwk.
      ...kwk..
      ..kwk...
      ...kwk..
      ....kwk.
      ...kwk..
      ..kwk...
      kkkkkkkk`))] },
  gate: { colors: { g: '#46b85a', w: '#ffe9a8' }, frames: [gate(false), gate(true)] },
  lock: { colors: { a: '#ffd23f' }, frames: [
    both(lines(`
      ...kkk
      ..kaak
      ..kak.
      .kkkkk
      kaaaaa
      kaaaak
      kaaaak
      kaaaaa
      .kkkkk`))] },
  lift: { colors: { o: '#ffb84d', d: '#d9782e' }, frames: [
    [
      'k'.repeat(48),
      `k${'o'.repeat(14)}k${'o'.repeat(16)}k${'o'.repeat(14)}k`,
      `k${'o'.repeat(14)}k${'o'.repeat(16)}k${'o'.repeat(14)}k`,
      `k${'d'.repeat(14)}k${'d'.repeat(16)}k${'d'.repeat(14)}k`,
      'k'.repeat(48),
      `.kdk${'.'.repeat(40)}kdk.`,
      `..k${'.'.repeat(42)}k..`,
    ]] },
  drop: { colors: { b: '#3a86d8', w: '#d8f6ff' }, frames: [
    lines(`
      ..kkkk..
      kkwbbbk.
      kbbwbbbk
      kkbbbbk.
      ..kkkk..`)] },
  clod: { colors: { e: '#a9683c', d: '#7a4526' }, frames: [
    lines(`
      ..kkk...
      .keeekk.
      keeeedek
      kedeeeek
      keeeedk.
      .kkeek..
      ...kk...`)] },
  coffee: { colors: { r: '#e2375a', w: CREAM }, frames: [
    lines(`
      ...kkkkkk...
      ...kwwwwk...
      ..kkkkkkkk..
      ..krwrrrrk..
      ..krwrrrrkkk
      ..krwrrrrk.k
      ..krwrrrrk.k
      ..krwrrrrkkk
      ..krrrrrrk..
      ..kkkkkkkk..
      ..kwwwwwwk..
      ..kkkkkkkk..`)] },
  can: { colors: { g: '#46b85a', w: '#c9f5b8' }, frames: [
    lines(`
      ....kkkk....
      ...k....k...
      ..k......k..
      ..kkkkkkkk.k
      ..kgwgggkkgk
      ..kgwggggggk
      ..kgwgggkkk.
      ..kgwgggk...
      ..kgggggk...
      ..kkkkkkk...`)] },
  umbrella: { colors: { a: '#ff7ad1', w: CREAM }, frames: [
    [
      ...both(lines(`
        .........k
        ......kkkk
        ....kkawww
        ..kkaaawww
        .kaaaawwww
        kaaaaawwww
        kkkakkkwwk
        ...k...kk.`)),
      ...lines(`
        .........kk.........
        .........kk.........
        .........kk.........
        .........kk.........`),
    ]] },
  // Aus dem Ausbau
  snow: { colors: { e: '#ffffff', d: '#a9d8f0' }, frames: [
    lines(`
      ..kkkk..
      .keeeek.
      keeeeedk
      keeeeedk
      keeeeddk
      .kddddk.
      ..kkkk..`)] },
  pumpkin: { colors: { o: '#ff8f2e', g: '#4fae4a' }, frames: [
    both(lines(`
      .....k
      ....kg
      ..kkkk
      .kooko
      kookoo
      kookoo
      kookoo
      kookoo
      kookoo
      .kooko
      ..kkkk`))] },
  hatch: { colors: { b: '#d9813a', w: '#ffd9a0' }, frames: [
    both(lines(`
      .kkkkkkk
      kwwwwwwk
      kbbbbkbk
      kbbbbbbk
      kkkkkkkk`)),
    both(lines(`
      kkk.....
      kwbk....
      kwbk....
      kwbbk...
      kwbbkkkk
      kwbbkkkk
      kkkkkkkk`))] },
  arrow: { colors: { y: '#ffe14d' }, frames: [
    lines(`
      ..kkkkk..
      ..kyyyk..
      kkkyyykkk
      kyyyyyyyk
      .kyyyyyk.
      ..kyyyk..
      ...kyk...
      ....k....`)] },
  // Wasserhahn mit Handrad: aus, an
  valve: { colors: { w: '#dfe8f2', r: '#f2476a', b: '#8598ab' }, frames: [
    valve(`
      kwkkrrrr
      kwkrkkkr
      kwkrkkkr
      kwkrrrrr
      kwkrrrrr
      kwkrkkkr
      kwkrkkkr
      kwkkrrrr`),
    valve(`
      kwkkrrrr
      kwkrrkkk
      kwkrkrkk
      kwkrkkrr
      kwkrkkrr
      kwkrkrkk
      kwkrrkkk
      kwkkrrrr`)] },
  rush: { colors: { g: '#6fe04a', w: '#eaffd0' }, frames: [
    both(lines(`
      ....kk
      ....kw
      ...kkk
      ..kggg
      .kgggw
      .kggww
      .kgwww
      .kwwww
      .kgggw
      .kgggw
      .kgggg
      ..kkkk`))] },
  boots: { colors: { r: '#ff5fa2', w: CREAM }, frames: [
    lines(`
      ..kkkkk.....
      ..krrrk.....
      ..krrrk.....
      ..krrrkkkk..
      ..krrrrrrrk.
      ..kwwwwwwwk.
      ..kkkkkkkkk.
      ...kwk.kwk..
      ..kwk.kwk...
      ...kwk.kwk..
      ..kkkkkkkkk.`)] },
  magnet: { colors: { r: '#f2476a', w: '#eef4fb' }, frames: [
    lines(`
      .kkkk..kkkk.
      .kwwk..kwwk.
      .kwwk..kwwk.
      .krrk..krrk.
      .krrk..krrk.
      .krrrkkrrrk.
      .krrrrrrrrk.
      ..krrrrrrk..
      ...kkkkkk...`)] },
  // Medaillen: Zwerge, Zielzeit, ohne Kratzer
  'medal-gnomes': medal(`
      .....k
      ....kk
      ...kkk
      ...kkk
      ..kkkk
      ......`),
  'medal-time': medal(`
      .....k
      .....k
      .....k
      .....k
      ......
      ......`, `
      ......
      ......
      ......
      kkk...
      ......
      ......`),
  'medal-clean': medal(`
      ....kk
      .k..kk
      .kkkkk
      ..kkkk
      ...kkk
      ..kk..`),
  heart: { colors: { r: '#f2476a', w: CREAM }, frames: [
    lines(`
      ..kkk.kkk..
      .krrrkrrrk.
      krwwrrrrrrk
      krwrrrrrrrk
      krrrrrrrrrk
      .krrrrrrrk.
      ..krrrrrk..
      ...krrrk...
      ....krk....
      .....k.....`),
    lines(`
      ..kkk.kkk..
      .k...k...k.
      k.........k
      k.........k
      k.........k
      .k.......k.
      ..k.....k..
      ...k...k...
      ....k.k....
      .....k.....`)] },
  star: { colors: { y: '#ffe14d' }, frames: [
    lines(`
      ...k...
      ..kyk..
      kkyyykk
      kyyyyyk
      .kyyyk.
      .kykyk.
      .kk.kk.`)] },
};
export const HAT_LIFT = 4;
/** Bildnummern von Dieter. */
export const POSE = Object.fromEntries(Object.keys(HERO_FRAMES).map((name, i) => [name, i]));
export const BOSS_POSE = { roll: [0, 1], dizzy: 2, asleep: 3 };

// --- Kacheln (16 × 16). a: Oberkante, b: Füllung, c: Schmuck – Farben je Welt -----------------

export const TILE_ART = {
  // Wiese: Gras in Büscheln über Erde mit Steinchen
  grassTop: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaaaaaaaaaaa
    aaaaaaaaaaaaaaaa
    aaaaaaaaaaaaaaaa
    akaaakaaaakaaaka
    kbkakbkaakbkakbk
    bbbkbbbkkbbbkbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbkkbbb
    bbbkbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbkkbbbbbbbb
    bbbbbbbbbbbbbbkb
    bkbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb`),
  soil: lines(`
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbkkbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbkbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbkkbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb`),
  // Dach: runde Ziegel über einer Mauer
  roofTop: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaakaaaaaaak
    aaaaaaakaaaaaaak
    aaaaaaakaaaaaaak
    kaaaaakkkaaaaakk
    akkkkkaaakkkkkaa
    aaakaaaaaaakaaaa
    aaakaaaaaaakaaaa
    akkkkkaaakkkkkaa
    kkbbbkkkkkbbbkkk
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    kkkkkkkkkkkkkkkk`),
  wall: lines(`
    bbbkbbbbbbbbbbbb
    bbbkbbbbbbbbbbbb
    bbbkbbbbbbbbbbbb
    bbbkbbbbbbbbbbbb
    bbbkbbbbbbbbbbbb
    bbbkbbbbbbbbbbbb
    bbbkbbbbbbbbbbbb
    kkkkkkkkkkkkkkkk
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    kkkkkkkkkkkkkkkk`),
  // Werk: Riffelblech über Platten mit Nieten
  steelTop: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaaaaaaaaaaa
    akkaaakkaaakkaaa
    aaaaaaaaaaaaaaaa
    aaakkaaakkaaakka
    aaaaaaaaaaaaaaaa
    kkkkkkkkkkkkkkkk
    bbbbbbbbbbbbbbbk
    bkbbbbbbbbbbbkbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bkbbbbbbbbbbbkbk
    bbbbbbbbbbbbbbbk
    kkkkkkkkkkkkkkkk`),
  plate: lines(`
    bbbbbbbbbbbbbbbk
    bkbbbbbbbbbbbkbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bkbbbbbbbbbbbkbk
    bbbbbbbbbbbbbbbk
    kkkkkkkkkkkkkkkk`),
  // Gewächshaus: Fliesen über Ziegeln, Träger aus Eisen
  tileTop: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaakaaaaaaak
    aaaaaaakaaaaaaak
    aaaaaaakaaaaaaak
    aaaaaaakaaaaaaak
    kkkkkkkkkkkkkkkk
    bbbkbbbbbbbbbbbb
    kkkkkkkkkkkkkkkk
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    bbbbbbbbbbbkbbbb
    kkkkkkkkkkkkkkkk`),
  beam: lines(`
    kkkkkkkkkkkkkkkk
    kaaaaaaaaaaaaaak
    kakaaaaaaaaaakak
    kaaaaaaaaaaaaaak
    kaakkkkkkkkkkaak
    kaakbbbbbbbbkaak
    kaakbbbbbbbbkaak
    kaakbbbbbbbbkaak
    kaakbbbbbbbbkaak
    kaakbbbbbbbbkaak
    kaakbbbbbbbbkaak
    kaakkkkkkkkkkaak
    kaaaaaaaaaaaaaak
    kakaaaaaaaaaakak
    kaaaaaaaaaaaaaak
    kkkkkkkkkkkkkkkk`),
  // Kühlhaus: Schnee auf Kühlplatten
  snowTop: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaaaaaaaaaaa
    aaaaaaaaaaaaaaaa
    aaaaaaaaaaaaaaaa
    aakkaaaaakaaaaaa
    kkbbkaakkbkaakka
    bbbbbkkbbbbkkbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    kkkkkkkkkkkkkkkk`),
  coldWall: lines(`
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbkkkkkkkkkbbbk
    bbbbbbbbbbbbbbbk
    bbbkkkkkkkkkbbbk
    bbbbbbbbbbbbbbbk
    bbbkkkkkkkkkbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    bbbbbbbbbbbbbbbk
    kkkkkkkkkkkkkkkk`),
  ice: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaaaaaaaaaaa
    aaaaaaaaaaaaaaaa
    bbbbbbbaabbbbbbb
    bbbbbbaabbbbbbab
    bbbbbaabbabbbabb
    bbbbaabbabbbabbb
    bbbaabbabbbbbbbb
    bbaabbabbbbbbbaa
    baabbabbbbbbbaab
    aabbabbbbbbbaabb
    bbbabbbbabbaabba
    bbabbbbabbaabbab
    bbbbbbabbaabbabb
    bbbbbabbaabbabbb
    kkkkkkkkkkkkkkkk`),
  // Förderband: Pfeile oben laufen mit (Zeilen 1 bis 5), darunter Rollen
  belt: lines(`
    kkkkkkkkkkkkkkkk
    bbaaaaaabbaaaaaa
    abbaaaaaabbaaaaa
    aabbaaaaaabbaaaa
    abbaaaaaabbaaaaa
    bbaaaaaabbaaaaaa
    kkkkkkkkkkkkkkkk
    cckkkkcccckkkkcc
    ckcccckcckcccckc
    ckckkckcckckkckc
    ckckkckcckckkckc
    ckcccckcckcccckc
    cckkkkcccckkkkcc
    cccccccccccccccc
    cccccccccccccccc
    kkkkkkkkkkkkkkkk`),
  // Bricht nur unter einem Stampfer oder Kürbis: Risse, und als Wand ein Kürbis darauf
  slab: lines(`
    kkkkkkkkkkkkkkkk
    kaaaaakaaaaaaaak
    kaaaaakkaaaaaabk
    kaaaaaakaaaaaabk
    kaaaakkaaakaaabk
    kkaakaaaakkaaabk
    kakkkaaaakaaaabk
    kaaakkaakkkkaabk
    kaaaakkkkaaakkbk
    kaaaaakaaaaaakkk
    kaaaakkaaaaaaabk
    kaaaakaaakkaaabk
    kaaakkaakkakaabk
    kaaakaaakaaakkbk
    kbbbkbbbkbbbbbbk
    kkkkkkkkkkkkkkkk`),
  slabWall: both(lines(`
    kkkkkkkk
    kaaaaaaa
    kakaaaak
    kaakkkkk
    kaakccck
    kakccckc
    kakcckcc
    kakcckcc
    kakcckcc
    kakcckcc
    kaakccck
    kaaakkkk
    kakaaaaa
    kkaaaaka
    kbbbbbkb
    kkkkkkkk`)),
  // Vom Wasserhahn geschaltet: gefüllt oder nur als Umriss
  tankFull: both(lines(`
    kkkkkkkk
    kaaaaaaa
    kabbbbbb
    kabbbbbk
    kabbbbkc
    kabbbbkc
    kabbbkcc
    kabbbkcc
    kabbkccc
    kabbkccc
    kabbkccc
    kabbbkcc
    kabbbbkk
    kabbbbbb
    kaaaaaaa
    kkkkkkkk`)),
  tankEmpty: both(lines(`
    aaaaa..a
    akkkk..k
    ak......
    ak......
    ak.....k
    ......ka
    ......ka
    ak...kaa
    ak...kaa
    .....kaa
    ......kk
    ak......
    ak......
    ak......
    akkkk..k
    aaaaa..a`)),
  rotten: lines(`
    kkkkkkkkkkkkkkkk
    aaakaaaaakaaaaaa
    aak.kaaakbaakkaa
    bbbkbbkk.kbbbkbb
    kkkkkk...kkkkkkk`),
  cactus: [...empty(4), ...lines(`
    ...cc......cc...
    ..kcck....kcck..
    ..kaak.cc.kaak..
    .kkaakkcckkaakk.
    kakaakkaakkaakak
    kaaaakkaakkaaaak
    kkaaakkaakkaaakk
    .kkaakkaakkaakk.
    kakaakaaaakaakak
    kaaaakaaaakaaaak
    kbbbbbbbbbbbbbbk
    kkkkkkkkkkkkkkkk`)],
  // Einzelner Steinblock in Garten und Moor
  stone: lines(`
    .kkkkkkkkkkkkkk.
    kaaaaaaaaaaaaaak
    kaaaaaaaaaaaaaak
    kaakaaaaaaaaaabk
    kaaakkaaaaaaaabk
    kaaaaaaaaaaaaabk
    kaaaaaaaaakaaabk
    kaaaaaaaakkaaabk
    kaaaaaaaaaaaaabk
    kaaaaaaaaaaaaabk
    kaakaaaaaaaaaabk
    kaaaaaaaaakkaabk
    kaaaaaaaaaaaaabk
    kaabbbbbbbbbbbbk
    kbbbbbbbbbbbbbbk
    .kkkkkkkkkkkkkk.`),
  crate: lines(`
    kkkkkkkkkkkkkkkk
    kaaaaaaaaaaaaaak
    kakkkkkkkkkkkkak
    kakaaabbbbbbbkak
    kakaaaabbbbbbkak
    kakbaaaabbbbbkak
    kakbbaaaabbbbkak
    kakbbbaaaabbbkak
    kakbbbbaaaabbkak
    kakbbbbbaaaabkak
    kakbbbbbbaaaakak
    kakbbbbbbbaaakak
    kakkkkkkkkkkkkak
    kaaaaaaaaaaaaaak
    kbbbbbbbbbbbbbbk
    kkkkkkkkkkkkkkkk`),
  // Werkzeugkasten mit einem Hilfsmittel darin
  chest: lines(`
    ....kkkkkkkk....
    ...kbbbbbbbbk...
    ...kbkkkkkkbk...
    kkkkkkkkkkkkkkkk
    kaaaaaaaaaaaaaak
    kaaaaaaaaaaaaaak
    kaaaaaaaaaaaaaak
    kkkkkkkkkkkkkkkk
    kaaaaakbbkaaaaak
    kaaaaakbbkaaaaak
    kaaaaaakkaaaaaak
    kaaaaaaaaaaaaaak
    kaaaaaaaaaaaaaak
    kaaaaaaaaaaaaaak
    kaaaaaaaaaaaaaak
    kkkkkkkkkkkkkkkk`),
  plank: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaaaaaakaaaa
    aaaaaaaaaaakaaaa
    bbbbbbbbbbbkbbbb
    kkkkkkkkkkkkkkkk`),
  grate: lines(`
    kkkkkkkkkkkkkkkk
    aaaaaaaaaaaaaaaa
    kkaakkaakkaakkaa
    bkbbkbbbkbbbkbbb
    kkkkkkkkkkkkkkkk`),
  thorns: [...empty(4), ...lines(`
    ...k.......k....
    ..kak.....kak...
    ..kak..k..kak...
    .kaaakkakkaaak..
    .kabakkakkabak.k
    kaabaakaaabaakak
    kabbaaaaabbaaaak
    aabbbaaabbbaabaa
    abbkbbabbkbbbbba
    bbbbkbbbbkbbbkbb
    bkbbbbkbbbbbkbbb
    kkkkkkkkkkkkkkkk`)],
  // Sägezähne aus dem Werk
  blades: [...empty(4), ...lines(`
    ...k.......k....
    ...kk......kk...
    ..kak.....kak...
    ..kaak....kaak..
    ..kaak....kaak..
    .kaabk...kaabk..
    .kaabbk..kaabbk.
    .kaabbk..kaabbk.
    kaaabbkkkaaabbkk
    kaaabbbkaaabbbkk
    kkkkkkkkkkkkkkkk
    bbbbbbbbbbbbbbbb`)],
  water: lines(`
    ................
    ................
    ................
    kkkk....kkkkkk..
    aaaakkkkaaaaaakk
    aaaaaaaaaabbbbaa
    bbbbaaaabbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbaaabbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbaaabbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb`),
  deep: lines(`
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbaaabb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbaaabbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbaaabbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb
    baabbbbbbbbbbbbb
    bbbbbbbbbbbbbbbb`),
};

const CRATE = ['crate', { a: '#ffc861', b: '#e0803a' }];
const CHEST = ['chest', { a: '#e2375a', b: CREAM }];
/** Zeilen 1 bis 5 des Förderbands laufen; n Punkte nach rechts verschoben. */
export const rollBelt = (rows, n) => rows.map((row, y) => (y < 1 || y > 5 ? row : row.slice(16 - n) + row.slice(0, 16 - n)));
TILE_ART.beltLeft = TILE_ART.belt.map((row, y) => (y < 1 || y > 5 ? row : [...row].reverse().join('')));

/** In allen Welten gleich: was die neuen Regeln trägt, soll man sofort wiedererkennen. a und b sind leere Hahn-Blöcke. */
const COMMON = {
  K: CRATE, T: CHEST,
  Q: ['slab', { a: '#d9b58a', b: '#a87f58' }], q: ['slabWall', { a: '#d9b58a', b: '#a87f58', c: '#ff8f2e' }],
  '-': ['rotten', { a: '#c4a06c', b: '#80603f' }],
  I: ['ice', { a: '#ffffff', b: '#8fe0fa' }],
  '(': ['beltLeft', { a: '#4d5674', b: '#ffe27a', c: '#93a5cf' }], ')': ['belt', { a: '#4d5674', b: '#ffe27a', c: '#93a5cf' }],
  A: ['tankFull', { a: '#a8e6ff', b: '#2f86e0', c: '#ffffff' }], a: ['tankEmpty', { a: '#5cc4ff' }],
  B: ['tankFull', { a: '#ffd3a8', b: '#e8703a', c: '#ffffff' }], b: ['tankEmpty', { a: '#ff9a5c' }],
};
const STONE = ['stone', { a: '#c3cfdb', b: '#8598ab' }];

/**
 * tiles: Zeichen → [Kachel oben, Farben, Kachel darunter]. Dritter Eintrag: liegt
 * dasselbe darüber, wird er gezeichnet, und offene Seiten bekommen einen Umriss.
 */
export const LOOKS = {
  garden: {
    sky: '#8fe0ff',
    tiles: {
      '#': ['grassTop', { a: '#62d14e', b: '#b87043' }, 'soil'], S: STONE, ...COMMON,
      '=': ['plank', { a: '#ffc861', b: '#d9782e' }], '^': ['thorns', { a: '#2fa866', b: '#1f7a4d' }],
      '~': ['water', { a: '#c9f3ff', b: '#3a96e8' }, 'deep'],
    },
  },
  woods: {
    sky: '#c4f0dc',
    tiles: {
      '#': ['grassTop', { a: '#2fc08a', b: '#8a5aa8' }, 'soil'], S: ['stone', { a: '#a9c4b8', b: '#6d9488' }], ...COMMON,
      '=': ['plank', { a: '#c98a5a', b: '#8f5636' }], '^': ['thorns', { a: '#d05a9a', b: '#93316e' }],
      '~': ['water', { a: '#a5f0c8', b: '#2f8f8a' }, 'deep'],
    },
  },
  roofs: {
    sky: '#c9c2ff',
    tiles: {
      '#': ['roofTop', { a: '#f0604a', b: '#f3cfae' }, 'wall'], S: ['roofTop', { a: '#f0604a', b: '#f3cfae' }, 'wall'], ...COMMON,
      '=': ['plank', { a: '#7ad0e8', b: '#3a86d8' }], '^': ['blades', { a: '#dfe8f0', b: '#8598ab' }],
      '~': ['water', { a: '#c9f3ff', b: '#3a96e8' }, 'deep'],
    },
  },
  factory: {
    sky: '#5a5fa8',
    tiles: {
      '#': ['steelTop', { a: '#5fe0d0', b: '#93a5cf' }, 'plate'], S: ['steelTop', { a: '#5fe0d0', b: '#93a5cf' }, 'plate'], ...COMMON,
      '=': ['grate', { a: '#ff9f5a', b: '#c95f3a' }], '^': ['blades', { a: '#f4f8ff', b: '#a3b3cf' }],
      '~': ['water', { a: '#e0ff8a', b: '#7ac943' }, 'deep'],
    },
  },
  glass: {
    sky: '#d4f5ec', tone: '#4fa27c',
    tiles: {
      '#': ['tileTop', { a: '#f2f7ee', b: '#c46f52' }, 'wall'], S: ['beam', { a: '#4fa27c', b: '#357a5c' }], ...COMMON,
      '=': ['plank', { a: '#e9b98a', b: '#b57a4e' }], '^': ['cactus', { a: '#4fb36a', b: '#b06a48', c: '#ff6fa5' }],
      '~': ['water', { a: '#c4fff0', b: '#2aa5a0' }, 'deep'],
    },
  },
  frost: {
    sky: '#5f9fd0', tone: '#8fe0fa',
    tiles: {
      '#': ['snowTop', { a: '#f7fdff', b: '#5a80b8' }, 'coldWall'], S: ['snowTop', { a: '#f7fdff', b: '#5a80b8' }, 'coldWall'], ...COMMON,
      '=': ['plank', { a: '#d9c8b0', b: '#93836f' }], '^': ['blades', { a: '#f4fdff', b: '#7cc8ee' }],
      '~': ['water', { a: '#d8f4ff', b: '#27639c' }, 'deep'],
    },
  },
};

/** Dieter mit Sprungstiefeln: Die Sohlen, also der Umriss der untersten Zeilen, sind bunt. */
export const bootsOn = (rows) => rows.map((row, y) => (y < 14 ? row : row.replace(/k/g, 'r')));
export const BOOT = ART.boots.colors.r;

export function paint(rows, colors) {
  const canvas = document.createElement('canvas');
  canvas.width = rows[0].length;
  canvas.height = rows.length;
  const g = canvas.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '.') return;
    g.fillStyle = c === 'k' ? INK : colors[c];
    g.fillRect(x, y, 1, 1);
  }));
  return canvas;
}

export function pixelSvg(rows, colors = {}) {
  const paths = {};
  rows.forEach((row, y) => {
    for (const { 0: run, index } of row.matchAll(/([^.])\1*/g)) {
      const color = run[0] === 'k' ? colors.k ?? INK : colors[run[0]];
      paths[color] = `${paths[color] ?? ''}M${index} ${y}h${run.length}v1h-${run.length}z`;
    }
  });
  const body = Object.entries(paths).map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join('');
  return `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
}
