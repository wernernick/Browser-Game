// Flipper – eigene Leuchtschrift, nur Großbuchstaben. Die Zeichen stehen unten als Punkte.
//
//   glyph(char)             schmale Form für die Punktanzeige (display.js): Zeilen aus '#'
//                           und '.', 9 über und 2 unter der Grundlinie
//   boldGlyph(char)         dieselbe Schrift mit doppelt breiten Strichen
//   await loadFont()        meldet die breite Form als Schrift „Kirmes“ an (style.css,
//                           Beschriftung des Tisches). Schlägt das fehl, bleibt die
//                           Ersatzschrift; wirft nie.
//
// Kleinbuchstaben erscheinen groß. Ein Geviert hat 8 Punkte: Bei 16px ist ein Punkt 2px groß.

/** Zeichen, dann ihre Zeilen von oben. up: so viele Zeilen reichen über die Großbuchstaben. */
const SHEETS = [
  ['ABCDEFGHIJKLM', `
.###. ####. .###. ####. ##### ##### .###. #...# ### ..### #...# #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# .#. ...#. #..#. #.... ##.##
#...# #...# #.... #...# #.... #.... #.... #...# .#. ...#. #.#.. #.... #.#.#
##### ####. #.... #...# ####. ####. #.### ##### .#. ...#. ##... #.... #.#.#
#...# #...# #.... #...# #.... #.... #...# #...# .#. ...#. #.#.. #.... #...#
#...# #...# #...# #...# #.... #.... #...# #...# .#. #..#. #..#. #.... #...#
#...# ####. .###. ####. ##### #.... .###. #...# ### .##.. #...# ##### #...#`],
  ['NOPQRSTUVWXYZ', `
#...# .###. ####. .###. ####. .#### ##### #...# #...# #...# #...# #...# #####
##..# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# #...# #...# ....#
#.#.# #...# #...# #...# #...# #.... ..#.. #...# #...# #...# .#.#. .#.#. ...#.
#.#.# #...# ####. #...# ####. .###. ..#.. #...# #...# #.#.# ..#.. ..#.. ..#..
#..## #...# #.... #.#.# #.#.. ....# ..#.. #...# .#.#. #.#.# .#.#. ..#.. .#...
#...# #...# #.... #..#. #..#. ....# ..#.. #...# .#.#. ##.## #...# ..#.. #....
#...# .###. #.... .##.# #...# ####. ..#.. .###. ..#.. #...# #...# ..#.. #####`],
  ['0123456789', `
.###. ..#. .###. ####. ...#. ##### .###. ##### .###. .###.
#...# .##. #...# ....# ..##. #.... #.... ....# #...# #...#
#..## #.#. ....# ....# .#.#. ####. #.... ...#. #...# #...#
#.#.# ..#. ..##. .###. #..#. ....# ####. ...#. .###. .####
##..# ..#. .#... ....# ##### ....# #...# ..#.. #...# ....#
#...# ..#. #.... ....# ...#. #...# #...# ..#.. #...# ....#
.###. #### ##### ####. ...#. .###. .###. ..#.. .###. .###.`],
  ['ÄÖÜ', `
.#.#. .#.#. .#.#.
..... ..... .....
.###. .###. #...#
#...# #...# #...#
#...# #...# #...#
##### #...# #...#
#...# #...# #...#
#...# #...# #...#
#...# .###. .###.`, 2],
  ['.,:;!?-–+=/%()„“’\'"·×<>&…', `
. .. . .. # .###. ... ..... ..... .... ....# ##..# .# #. ... #.# # # #.# . ..... ...# #... .##.. .....
. .. . .. # #...# ... ..... ..#.. .... ...#. ##..# #. .# ... #.# # # #.# . ..... ..#. .#.. #..#. .....
. .. # .# # ....# ... ..... ..#.. #### ...#. ...#. #. .# ... ... . . ... . #...# .#.. ..#. #.#.. .....
. .. . .. # ..##. ### ##### ##### .... ..#.. ..#.. #. .# ... ... . . ... # .#.#. #... ...# .#... .....
. .. . .. # ..#.. ... ..... ..#.. #### .#... .#... #. .# ... ... . . ... . ..#.. .#.. ..#. #.#.# .....
. .# . .# . ..... ... ..... ..#.. .... .#... #..## #. .# #.# ... . . ... . .#.#. ..#. .#.. #..#. .....
# .# # .# # ..#.. ... ..... ..... .... #.... #..## .# #. #.# ... . . ... . #...# ...# #... .##.# #.#.#
. #. . #. . ..... ... ..... ..... .... ..... ..... .. .. ... ... . . ... . ..... .... .... ..... .....`],
];

const UP = 9;                    // Zeilen über der Grundlinie
const DOWN = 2;
const glyphs = new Map([[' ', new Array(UP + DOWN).fill('...')]]);
for (const [chars, sheet, up = 0] of SHEETS) {
  const lines = sheet.trim().split('\n').map((line) => line.split(' '));
  [...chars].forEach((char, i) => {
    const rows = lines.map((line) => line[i]);
    const blank = '.'.repeat(rows[0].length);
    while (rows.length < 7 + up + DOWN) rows.push(blank);
    glyphs.set(char, [...new Array(UP - 7 - up).fill(blank), ...rows]);
  });
}
glyphs.set('\u00a0', glyphs.get(' '));

/** Wo doppelte Striche zulaufen würden, ist die breite Form von Hand gezeichnet. */
const [BOLD_CHARS, BOLD_ROWS] = ['KMNQVWXY%?', `
##..## ##...## ##..## .####. ##..## ##...## ##..## ##..## ##...# .####.
##.##. ###.### ###.## ##..## ##..## ##...## ##..## ##..## ##..## ##..##
####.. ####### ###### ##..## ##..## ##.#.## .####. ##..## ...##. ....##
###... ##.#.## ###### ##..## ##..## ##.#.## ..##.. .####. ..##.. ...##.
####.. ##.#.## ##.### ##.### ##..## ####### .####. ..##.. .##... ..##..
##.##. ##...## ##..## ##..## .####. ###.### ##..## ..##.. ##..## ......
##..## ##...## ##..## .###.# ..##.. ##...## ##..## ..##.. #...## ..##..`];
const drawn = BOLD_ROWS.trim().split('\n').map((line) => line.split(' '));

/** Breite Form: jeder Punkt wird um einen nach rechts verlängert. */
const bold = new Map([...glyphs].map(([char, rows]) => [char, rows.map((row) =>
  [...`${row}.`].map((dot, x) => (dot === '#' || row[x - 1] === '#' ? '#' : '.')).join(''))]));
[...BOLD_CHARS].forEach((char, i) => {
  const rows = drawn.map((line) => line[i]);
  const blank = '.'.repeat(rows[0].length);
  bold.set(char, [blank, blank, ...rows, blank, blank]);
});
// Umlautpunkte getrennt halten
for (const char of 'ÄÖÜ') bold.get(char)[0] = '##..##';

const find = (map, char) => map.get(char) ?? map.get(char.toUpperCase()) ?? map.get('?');
export const glyph = (char) => find(glyphs, char);
export const boldGlyph = (char) => find(bold, char);

// --- Schriftdatei (TrueType) -----------------------------------------------------------

const DOT = 128;                 // Einheiten je Punkt
const EM = 8 * DOT;

/** Rechtecke eines Zeichens: waagerechte und senkrechte Reihen überlappen, so gibt es keine Fugen. */
function boxesOf(rows) {
  const on = (x, y) => rows[y]?.[x] === '#';
  const boxes = [];
  for (let y = 0; y < rows.length; y++) {
    for (let x = 0; x < rows[0].length; x++) {
      if (!on(x, y)) continue;
      const alone = !on(x, y - 1) && !on(x, y + 1);
      if (!on(x - 1, y) && (on(x + 1, y) || alone)) {
        let end = x;
        while (on(end, y)) end += 1;
        boxes.push([x, y, end, y + 1]);
      }
      if (!on(x, y - 1) && on(x, y + 1)) {
        let end = y;
        while (on(x, end)) end += 1;
        boxes.push([x, y, x + 1, end]);
      }
    }
  }
  return boxes.map(([x0, y0, x1, y1]) => [x0 * DOT, (UP - y1) * DOT, x1 * DOT, (UP - y0) * DOT]);
}

/** Sammelt Zahlen im Format der Schriftdatei (höchstes Byte zuerst). */
function bytes() {
  const list = [];
  const out = {
    list,
    u8: (...v) => { list.push(...v.map((n) => n & 255)); return out; },
    u16: (...v) => { for (const n of v) list.push((n >> 8) & 255, n & 255); return out; },
    u32: (...v) => { for (const n of v) out.u16(Math.floor(n / 65536), n % 65536); return out; },
  };
  return out;
}

function buildFont() {
  const small = [...bold.keys()].map((c) => c.toLowerCase());
  const chars = [...new Set([...bold.keys(), ...small])].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
  const all = ['?', ...chars].map(boldGlyph);
  const glyf = bytes();
  const loca = bytes();
  const hmtx = bytes();
  let [maxPoints, maxContours] = [0, 0];
  const right = [];
  for (const rows of all) {
    loca.u32(glyf.list.length);
    const boxes = boxesOf(rows);
    hmtx.u16((rows[0].length + 1) * DOT, boxes.length ? Math.min(...boxes.map((b) => b[0])) : 0);
    if (!boxes.length) continue;
    maxContours = Math.max(maxContours, boxes.length);
    maxPoints = Math.max(maxPoints, boxes.length * 4);
    const x1 = Math.max(...boxes.map((b) => b[2]));
    right.push(x1);
    glyf.u16(boxes.length, Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), x1, Math.max(...boxes.map((b) => b[3])));
    boxes.forEach((_, i) => glyf.u16(i * 4 + 3));
    glyf.u16(0);
    for (let i = 0; i < boxes.length * 4; i++) glyf.u8(1);
    const points = boxes.flatMap(([a, b, c, d]) => [[a, b], [a, d], [c, d], [c, b]]);
    for (const k of [0, 1]) points.forEach((p, i) => glyf.u16(p[k] - (points[i - 1]?.[k] ?? 0)));
    while (glyf.list.length % 4) glyf.u8(0);
  }
  loca.u32(glyf.list.length);

  // Zeichentabelle: je Zeichen ein Abschnitt, dazu der vorgeschriebene letzte
  const codes = [...chars.map((c) => c.codePointAt(0)), 0xffff];
  const n = codes.length;
  const log = Math.floor(Math.log2(n));
  const cmap = bytes().u16(0, 1, 3, 1).u32(12)
    .u16(4, 16 + n * 8, 0, n * 2, 2 ** log * 2, log, n * 2 - 2 ** log * 2)
    .u16(...codes).u16(0).u16(...codes)
    .u16(...codes.map((c, i) => (c === 0xffff ? 1 : i + 1 - c)))
    .u16(...codes.map(() => 0));

  const names = [[1, 'Kirmes'], [2, 'Regular'], [3, 'Kirmes 1'], [4, 'Kirmes'], [5, 'Version 1.0'], [6, 'Kirmes']];
  const name = bytes().u16(0, names.length, 6 + names.length * 12);
  let at = 0;
  for (const [id, text] of names) {
    name.u16(3, 1, 0x409, id, text.length * 2, at);
    at += text.length * 2;
  }
  for (const [, text] of names) name.u16(...[...text].map((c) => c.charCodeAt(0)));

  const [up, down] = [UP * DOT, DOWN * DOT];
  const wide = Math.max(...right) + DOT;
  const tables = {
    'OS/2': bytes().u16(4, 5 * DOT, 400, 5, 0, ...new Array(10).fill(DOT), 0).u8(...new Array(10).fill(0))
      .u32(3, 0, 0, 0).u8(32, 32, 32, 32).u16(64, 32, 0x2026, up, -down, 0, up, down).u32(1, 0)
      .u16(5 * DOT, 7 * DOT, 0, 32, 1),
    cmap,
    glyf,
    head: bytes().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(3, EM).u32(0, 0, 0, 0)
      .u16(0, -down, Math.max(...right), up, 0, 8, 2, 1, 0),
    hhea: bytes().u32(0x10000).u16(up, -down, 0, wide, 0, 0, Math.max(...right), 1, 0, 0, 0, 0, 0, 0, 0, all.length),
    hmtx,
    loca,
    maxp: bytes().u32(0x10000).u16(all.length, maxPoints, maxContours, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
    name,
    post: bytes().u32(0x30000, 0).u16(-DOT, DOT).u32(0, 0, 0, 0, 0),
  };

  const tags = Object.keys(tables).sort();
  const power = Math.floor(Math.log2(tags.length));
  const head = bytes().u32(0x10000).u16(tags.length, 2 ** power * 16, power, tags.length * 16 - 2 ** power * 16);
  const body = [];
  const start = 12 + tags.length * 16;
  const checksum = (list) => {
    let sum = 0;
    for (let i = 0; i < list.length; i += 4) {
      sum = (sum + (list[i] * 2 ** 24 + ((list[i + 1] ?? 0) << 16) + ((list[i + 2] ?? 0) << 8) + (list[i + 3] ?? 0))) % 2 ** 32;
    }
    return sum;
  };
  let headAt = 0;
  for (const tag of tags) {
    const { list } = tables[tag];
    if (tag === 'head') headAt = start + body.length;
    head.u8(...[...tag].map((c) => c.charCodeAt(0))).u32(checksum(list), start + body.length, list.length);
    for (const b of list) body.push(b);
    while (body.length % 4) body.push(0);
  }
  const file = [...head.list, ...body];
  const adjust = (0xb1b0afba - checksum(file) + 2 ** 32) % 2 ** 32;
  file.splice(headAt + 8, 4, ...bytes().u32(adjust).list);
  return new Uint8Array(file).buffer;
}

export async function loadFont() {
  try {
    const face = new FontFace('Kirmes', buildFont());
    await face.load();
    document.fonts.add(face);
    return true;
  } catch (error) {
    console.warn('Leuchtschrift nicht geladen', error);
    return false;
  }
}

