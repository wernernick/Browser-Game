// Super Dieter – eigene Pixelbilder als Daten. Je Bild höchstens drei Farben, dazu
// durchsichtig ('.'); k ist immer die dunkle Umrissfarbe. Alles schaut nach rechts.
//
//   ART[name]          { colors, frames: [[Zeile, …], …] }
//   HAT_ART[hatId]     dasselbe, seine Oberkante liegt HAT_LIFT Pixel über der von Dieter
//   TILE_ART[name]     Kacheln; ihre Farben kommen je Welt aus LOOKS
//   LOOKS[worldId]     Farben und Kacheln einer Welt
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
const STONE = ['stone', { a: '#c3cfdb', b: '#8598ab' }];

/**
 * tiles: Zeichen → [Kachel oben, Farben, Kachel darunter]. Dritter Eintrag: liegt
 * dasselbe darüber, wird er gezeichnet, und offene Seiten bekommen einen Umriss.
 */
export const LOOKS = {
  garden: {
    sky: '#8fe0ff',
    tiles: {
      '#': ['grassTop', { a: '#62d14e', b: '#b87043' }, 'soil'], S: STONE, K: CRATE, T: CHEST,
      '=': ['plank', { a: '#ffc861', b: '#d9782e' }], '^': ['thorns', { a: '#2fa866', b: '#1f7a4d' }],
      '~': ['water', { a: '#c9f3ff', b: '#3a96e8' }, 'deep'],
    },
  },
  woods: {
    sky: '#c4f0dc',
    tiles: {
      '#': ['grassTop', { a: '#2fc08a', b: '#8a5aa8' }, 'soil'], S: ['stone', { a: '#a9c4b8', b: '#6d9488' }], K: CRATE, T: CHEST,
      '=': ['plank', { a: '#c98a5a', b: '#8f5636' }], '^': ['thorns', { a: '#d05a9a', b: '#93316e' }],
      '~': ['water', { a: '#a5f0c8', b: '#2f8f8a' }, 'deep'],
    },
  },
  roofs: {
    sky: '#c9c2ff',
    tiles: {
      '#': ['roofTop', { a: '#f0604a', b: '#f3cfae' }, 'wall'], S: ['roofTop', { a: '#f0604a', b: '#f3cfae' }, 'wall'], K: CRATE, T: CHEST,
      '=': ['plank', { a: '#7ad0e8', b: '#3a86d8' }], '^': ['blades', { a: '#dfe8f0', b: '#8598ab' }],
      '~': ['water', { a: '#c9f3ff', b: '#3a96e8' }, 'deep'],
    },
  },
  factory: {
    sky: '#5a5fa8',
    tiles: {
      '#': ['steelTop', { a: '#5fe0d0', b: '#93a5cf' }, 'plate'], S: ['steelTop', { a: '#5fe0d0', b: '#93a5cf' }, 'plate'], K: CRATE, T: CHEST,
      '=': ['grate', { a: '#ff9f5a', b: '#c95f3a' }], '^': ['blades', { a: '#f4f8ff', b: '#a3b3cf' }],
      '~': ['water', { a: '#e0ff8a', b: '#7ac943' }, 'deep'],
    },
  },
};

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
