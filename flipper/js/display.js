// Flipper – Punktanzeige aus 128 × 32 Leuchtpunkten mit eigenen kleinen Bildern.
//
//   const display = createDisplay(canvas)
//   display.resize(maxWidth)            größte Breite in CSS-px; Rückgabe { width, height }.
//                                       Ein Punkt ist immer eine ganze Zahl Gerätepixel
//   display.handle(events)              Ereignisse der Regeln (rules.js) und tilt, warning der
//                                       Physik. Wichtiges verdrängt Unwichtiges
//   display.say(text, { points })       eigene Meldung, z. B. 'SPIELER 2'
//   display.draw(dt, { run, rules, machine })   je Bild; zeichnet nur, wenn sich etwas ändert
//   display.draw(dt, { best })          ohne rules: Titelbild mit Höchststand
//   display.clear()                     laufende Meldungen verwerfen (neue Kugel)
//   display.effects = false             keine Strahlen und kein Blinken

import { DIFFICULTIES } from './config.js';
import { glyph, boldGlyph } from './font.js';

export const COLS = 128;
export const ROWS = 32;

/** 0 aus, sonst Farbe des Punktes. */
const COLORS = ['#241345', '#8a4a10', '#ffa227', '#fff0b8', '#ff4fa3', '#35e0ff', '#6dffb0', '#ffe04a', '#9a72ff'];
const [DIM, AMBER, WHITE, PINK, CYAN, GREEN, YELLOW, VIOLET] = [1, 2, 3, 4, 5, 6, 7, 8];
const FRAME = 1 / 30;
const BLINK = 2.5;                 // je Sekunde

const picture = (text) => text.trim().split('\n').map((line) => line.trim());
const ART = {
  ghost: picture(`
    .....######.....
    .....######.....
    .....######.....
    ...##########...
    .....#.##.#.....
    #....#.##.#....#
    ##...######...##
    .##.###..###.##.
    ..############..
    ....########....
    ....########....
    .....#######....
    .....########...
    ......########..
    ........########
    ...........####.`),
  duck: picture(`
    .....####.......
    ....######......
    ...###.####.....
    ...###.######...
    ...##########...
    ....######......
    ....#####.......
    #..#######......
    ##.#########....
    #############...
    ###...#######...
    ####...######...
    .####....###....
    ..##########....
    ...########.....
    ................`),
  car: picture(`
    ...........###..
    ............#...
    ............#...
    ............#...
    ....####....#...
    ...#...##...#...
    ..#.....##..#...
    .##.....###.#...
    ##############..
    ###############.
    ###############.
    ###..#####..###.
    .#.##.###.##.#..
    ...##.....##....
    ################
    ................`),
  ticket: picture(`
    ................
    ................
    ###############.
    #.............#.
    #....#......#.#.
    #...###.....#.#.
    ##.#####......##
    .#..###.....#..#
    .#..#.#.....#..#
    ##............##
    #...........#.#.
    #...........#.#.
    #.............#.
    ###############.
    ................
    ................`),
  star: picture(`
    .......##.......
    .......##.......
    ......####......
    ......####......
    .....######.....
    ################
    .##############.
    ...##########...
    ....########....
    ....########....
    ...##########...
    ...####..####...
    ..###......###..
    ..#..........#..
    ................
    ................`),
  ball: picture(`
    ..####..
    .#..###.
    #..#####
    #.######
    ########
    ########
    .######.
    ..####..`),
};
const BOOTH_ART = { ghost: ['ghost', GREEN], wheel: ['wheel', CYAN], gallery: ['duck', YELLOW], scooter: ['car', PINK], lottery: ['ticket', AMBER] };

/** Meldungen: Rang (höher verdrängt), Dauer, Zeichenweise. */
const SCENES = {
  tilt: [9, 3, 'tilt'],
  finaleWon: [8, 5, 'wheelShow'],
  finale: [8, 3.6, 'wheelShow'],
  jackpot: [7, 2, 'rays'],
  multiball: [7, 2.6, 'balls'],
  extraBall: [6, 2.2, 'extra'],
  missionDone: [6, 2.6, 'booth'],
  ballSaved: [6, 1.8, 'saved'],
  missionStart: [5, 3.2, 'booth'],
  finaleFailed: [5, 2.4, 'words'],
  missionFailed: [4, 1.8, 'words'],
  warning: [5, 1.2, 'words'],
  lock: [5, 1.8, 'saved'],
  light: [3, 1.8, 'words'],
  combo: [2, 1.2, 'words'],
  score: [2, 1.3, 'words'],
  say: [5, 2, 'words'],
};

const plain = (n) => Math.round(n).toLocaleString('de-DE');

export function createDisplay(canvas) {
  const ctx = canvas.getContext('2d');
  const dots = new Uint8Array(COLS * ROWS);
  const shown = new Uint8Array(COLS * ROWS);
  const small = document.createElement('canvas');
  small.width = COLS;
  small.height = ROWS;
  const smallCtx = small.getContext('2d');
  const image = smallCtx.createImageData(COLS, ROWS);
  const colors = COLORS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  let mask = null;
  let time = 0;
  let wait = 0;
  let scene = null;
  let next = null;

  // --- Punkte setzen ---------------------------------------------------------------------

  const set = (x, y, color) => {
    if (x >= 0 && y >= 0 && x < COLS && y < ROWS) dots[(y | 0) * COLS + (x | 0)] = color;
  };
  const fill = (x, y, w, h, color) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, color); };
  function art(name, x, y, color) {
    ART[name].forEach((row, j) => [...row].forEach((dot, i) => { if (dot === '#') set(x + i, y + j, color); }));
  }

  /** Schriften: small 7 Punkte hoch, wide mit breiten Strichen, tall doppelt so hoch. */
  const glyphOf = (style, char) => (style === 'small' ? glyph(char) : boldGlyph(char));
  const widthOf = (text, style = 'small') => [...text].reduce((sum, c) => sum + glyphOf(style, c)[0].length + 1, -1);
  /** y = oberste Zeile der Großbuchstaben. */
  function write(text, x, y, color, style = 'small') {
    const step = style === 'tall' ? 2 : 1;
    for (const char of text) {
      const rows = glyphOf(style, char);
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          if (row[i] === '#') for (let k = 0; k < step; k++) set(x + i, y + (j - 2) * step + k, color);
        }
      });
      x += rows[0].length + 1;
    }
  }
  /** Mittig in der größten Schrift, die passt. Zu langer Text läuft durch. */
  function center(text, y, color, style = 'small', from = 0, to = COLS) {
    const room = to - from;
    if (style !== 'small' && widthOf(text, style) > room) {
      if (style === 'tall') y += 3;
      style = widthOf(text, 'wide') <= room ? 'wide' : 'small';
    }
    const width = widthOf(text, style);
    if (width <= room) return write(text, from + ((room - width) >> 1), y, color, style);
    // Laufschrift: steht kurz still, läuft dann bis zum Ende
    const shift = Math.min(width - room + 2, Math.max(0, ((scene?.age ?? time % 8) - 0.6) * 55));
    return write(text, from - Math.round(shift), y, color, style);
  }

  const blinking = (age) => !api.effects || (age * BLINK) % 1 < 0.6;

  function ring(cx, cy, radius, color, turn = 0, cabins = 8) {
    for (let a = 0; a < 48; a++) set(Math.round(cx + Math.cos(a * Math.PI / 24) * radius), Math.round(cy + Math.sin(a * Math.PI / 24) * radius), color);
    for (let i = 0; i < cabins; i++) {
      const a = turn + (i * 2 * Math.PI) / cabins;
      const [x, y] = [Math.round(cx + Math.cos(a) * radius), Math.round(cy + Math.sin(a) * radius)];
      for (let r = 2; r < radius - 1; r += 2) set(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), DIM);
      fill(x - 1, y - 1, 2, 2, [PINK, YELLOW, GREEN, AMBER][i % 4]);
    }
  }

  // --- Meldungen -------------------------------------------------------------------------------

  const DRAW = {
    words({ text, points, color = AMBER }, age) {
      if (points > 0) {
        center(text.toUpperCase(), 3, color, 'wide');
        center(plain(points), 15, WHITE, 'tall');
        return;
      }
      const [title, ...rest] = text.toUpperCase().split(': ');
      if (rest.length) {
        center(title, 5, color, 'wide');
        center(rest.join(': '), 18, WHITE);
      } else center(title, 9, blinking(age) ? color : DIM, 'tall');
    },
    tilt(_, age) {
      const sway = api.effects ? Math.round(Math.sin(age * 9) * 3) : 0;
      write('TILT', 50 + sway, 9, PINK, 'tall');
      for (const x of [8, 100]) for (let i = 0; i < 10; i++) set(x + i + 5, 21 - Math.abs(5 - i) * 2, PINK);
      for (const x of [8, 100]) fill(x + 2, 23, 16, 2, PINK);
    },
    rays({ text, points }, age) {
      const reach = Math.min(70, 8 + age * 90);
      for (let i = 0; i < 20; i++) {
        const a = (i * Math.PI) / 10 + (api.effects ? age * 0.6 : 0);
        for (let r = 6; r < reach; r += 1.5) set(64 + Math.cos(a) * r, 16 + Math.sin(a) * r * 0.6, i % 2 ? DIM : VIOLET);
      }
      fill(14, 8, 100, 15, 0);
      if (age < 0.9) center(text.toUpperCase(), 9, YELLOW, 'tall', 8, 120);
      else center(plain(points), 9, WHITE, 'tall', 8, 120);
    },
    balls({ text }, age) {
      for (let i = 0; i < 3; i++) {
        const y = 22 - Math.abs(Math.sin(age * 3.2 + i * 1.05)) * 20;
        art('ball', 26 + i * 34, Math.round(y), [WHITE, CYAN, PINK][i]);
      }
      if (age > 0.7) {
        fill(20, 8, 88, 16, 0);
        center(text.toUpperCase(), 9, blinking(age) ? CYAN : VIOLET, 'tall');
      }
    },
    extra({ text }, age) {
      const lift = Math.round(Math.max(0, 1 - age * 2) * 18);
      art('star', 4, 8 + lift, YELLOW);
      art('ball', 108, 11 - Math.round(Math.abs(Math.sin(age * 5)) * 8), WHITE);
      center(text.toUpperCase(), 9, GREEN, 'wide', 24, 104);
      center('NOCH EINMAL', 19, AMBER, 'small', 24, 104);
    },
    saved({ type, text, points }, age) {
      // Kugel fällt und wird vom Netz zurückgeworfen; bei 'lock' bleibt sie liegen
      const drop = Math.min(1, age * 2.2);
      const back = type === 'lock' ? 0 : Math.max(0, Math.min(1, (age - 0.55) * 2.5));
      art('ball', 8, Math.round(-6 + drop * 24 - back * 22), WHITE);
      for (let x = 0; x < 20; x++) set(2 + x, 27 - Math.round(Math.abs(x - 10) / 5), CYAN);
      if (points > 0) {
        center(text.toUpperCase(), 5, CYAN, 'wide', 26);
        center(plain(points), 18, WHITE, 'wide', 26);
      } else center(text.toUpperCase(), 12, GREEN, 'wide', 26);
    },
    booth({ type, id, text, points }, age) {
      const [name, color] = BOOTH_ART[id] ?? ['star', VIOLET];
      const slide = Math.round(Math.max(0, 1 - age * 4) * -20);
      const wobble = type === 'missionDone' && api.effects ? Math.round(Math.abs(Math.sin(age * 6)) * -3) : 0;
      if (name === 'wheel') ring(11 + slide, 15, 9, color, age * 1.5, 6);
      else art(name, 3 + slide, 8 + wobble, color);
      if (points > 0) {
        for (let i = 0; i < 26; i++) set(24 + ((i * 41) % 104), (i * 13 + age * 26) % ROWS, [PINK, CYAN, YELLOW, GREEN][i % 4]);
        fill(26, 4, 98, 9, 0);
        fill(26, 14, 98, 16, 0);
        center('GESCHAFFT!', 5, color, 'wide', 24);
        center(plain(points), 15, WHITE, 'tall', 24);
        return;
      }
      const [title, ...rest] = text.split(': ');
      center(title.toUpperCase(), 5, color, 'wide', 24);
      center(rest.join(': ').toUpperCase(), 19, WHITE, 'small', 24);
      if (widthOf(rest.join(': ')) > 104) {      // läuft hinter dem Bild hervor
        fill(0, 17, 23, 11, 0);
        if (name === 'wheel') ring(11 + slide, 15, 9, color, age * 1.5, 6);
        else art(name, 3 + slide, 8 + wobble, color);
      }
    },
    wheelShow({ type, text, points }, age) {
      const turn = age * (api.effects ? 1.4 : 0.5);
      for (const cx of [13, 114]) ring(cx, 16, 11, CYAN, turn);
      for (let x = 28; x < 100; x += 4) {
        const on = (x / 4 + Math.floor(age * 5)) % 3;
        for (const y of [1, 30]) set(x, y, [PINK, YELLOW, DIM][on]);
      }
      const [title] = text.split(': ');
      if (type === 'finaleWon') {
        center(age < 2 ? 'GEWONNEN!' : plain(points), 9, age < 2 ? YELLOW : WHITE, 'tall', 27, 101);
      } else center((age < 1.2 ? 'FINALE' : title).toUpperCase(), 9, YELLOW, 'tall', 27, 101);
    },
  };

  function push(type, data) {
    if (!Object.hasOwn(SCENES, type)) return;
    const [rank, seconds, draw] = SCENES[type];
    const fresh = { type, rank, length: seconds, draw, age: 0, ...data };
    // Durchlaufender Text bekommt genug Zeit
    const [, detail = ''] = fresh.text?.split(': ') ?? [];
    fresh.length = Math.max(seconds, detail ? 1.6 + widthOf(detail) / 55 : 0);
    if (!scene || rank > scene.rank || (rank === scene.rank && rank < 6)) scene = fresh;
    else if (!next || rank >= next.rank) next = fresh;
  }

  function handle(events) {
    for (const e of events) {
      if (e.type === 'tilt') push('tilt', {});
      else if (e.type === 'warning') push('warning', { text: 'Vorsicht!', color: PINK });
      else if (e.type === 'missionFailed' || e.type === 'finaleFailed') push(e.type, { text: e.text, color: VIOLET });
      else if (e.type === 'light') push('light', { ...e, points: 0, color: GREEN });
      else if (e.type === 'combo') push('combo', { ...e, color: CYAN });
      else if (e.text && e.type !== 'bonus') push(e.type, e);
    }
  }

  // --- Grundbild ----------------------------------------------------------------------------------

  function base({ run, rules, machine, best = 0 }) {
    if (!rules) return attract(best);
    center(plain(rules.score), 2, rules.tilted ? DIM : WHITE, 'tall');
    const waiting = machine?.balls.some((b) => b.state === 'ready' && !b.auto);
    const clock = rules.finale ?? rules.mission;
    if (rules.tilted) center('TILT', 22, PINK);
    else if (clock) {
      const { mission, hits, left, open } = clock;
      const [name, color] = mission ? BOOTH_ART[mission.id] ?? ['', VIOLET] : ['', YELLOW];
      const goal = mission ? `${mission.name} ${hits}/${mission.goal.hits}` : `${rules.table.finale.name} ${rules.table.finale.groups.length - open.size}/${rules.table.finale.groups.length}`;
      write(goal.toUpperCase(), 1, 22, color);
      if (Number.isFinite(left)) {
        const text = String(Math.ceil(left));
        write(text, COLS - 1 - widthOf(text), 22, left > 10 || blinking(time) ? WHITE : DIM);
        const whole = mission?.time ?? rules.table.finale.time;
        fill(0, 19, Math.round((COLS * left) / whole), 1, left > 10 ? color : PINK);
      }
    } else if (rules.multiball) {
      const { size } = rules.multiball.lit;
      center(size ? `JACKPOT: ${size === 1 ? 'EINE RAMPE' : `${size} RAMPEN`}` : 'SUPER-JACKPOT: LOSBUDE', 22, blinking(time) ? CYAN : VIOLET);
    } else if (waiting) center('ZIEHEN UND LOSLASSEN', 22, blinking(time) ? AMBER : DIM);
    else {
      const { balls } = DIFFICULTIES[run.difficulty];
      const ball = `KUGEL ${Math.min(run.ball, balls)}/${balls}`;
      const extra = run.players[run.current].extraBalls + rules.earned;
      const right = rules.factor > 1 ? `BONUS ×${rules.factor}` : extra ? `+${extra} KUGEL${extra > 1 ? 'N' : ''}` : '';
      if (run.players.length > 1) {
        write(`SPIELER ${run.current + 1}`, 1, 22, CYAN);
        write(ball, COLS - 1 - widthOf(ball), 22, AMBER);
      } else if (right) {
        write(ball, 1, 22, AMBER);
        write(right, COLS - 1 - widthOf(right), 22, YELLOW);
      } else center(ball, 22, AMBER);
    }
  }

  function attract(best) {
    const page = Math.floor(time / 4) % (best > 0 ? 3 : 2);
    if (page === 0) {
      ring(14, 16, 12, CYAN, time * 0.8);
      ring(113, 16, 12, CYAN, -time * 0.8);
      center('FLIPPER', 9, PINK, 'tall', 28, 100);
    } else if (page === 1) {
      center('MITTERNACHTS-', 5, YELLOW, 'wide');
      center('KIRMES', 18, YELLOW, 'wide');
      art('ghost', 3, 14 + Math.round(Math.sin(time * 3)), GREEN);
      art('ghost', 110, 14 - Math.round(Math.sin(time * 3)), GREEN);
    } else {
      center('HÖCHSTSTAND', 3, CYAN);
      center(plain(best), 14, WHITE, 'tall');
    }
  }

  function draw(dt, state) {
    time += dt;
    wait += dt;
    if (scene) {
      scene.age += dt;
      if (scene.age >= scene.length) {
        scene = next;
        next = null;
      }
    }
    if (wait < FRAME && dt > 0) return;
    wait = 0;
    dots.fill(0);
    if (scene) DRAW[scene.draw](scene, scene.age);
    else base(state);
    paint();
  }

  // --- Auf die Leinwand -------------------------------------------------------------------------------

  function paint(force = false) {
    if (!mask) return;
    if (!force && dots.every((v, i) => v === shown[i])) return;
    shown.set(dots);
    for (let i = 0; i < dots.length; i++) {
      const [r, g, b] = colors[dots[i]];
      image.data.set([r, g, b, 255], i * 4);
    }
    smallCtx.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
    ctx.drawImage(mask, 0, 0);
  }

  function resize(maxWidth) {
    const ratio = globalThis.devicePixelRatio || 1;
    const pitch = Math.max(1, Math.floor((maxWidth * ratio) / COLS));
    canvas.width = COLS * pitch;
    canvas.height = ROWS * pitch;
    const size = { width: canvas.width / ratio, height: canvas.height / ratio };
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    // Maske: alles schwarz außer runden Löchern, durch die die Farbe leuchtet
    const hole = document.createElement('canvas');
    hole.width = hole.height = pitch;
    const h = hole.getContext('2d');
    h.fillStyle = '#07020f';
    h.fillRect(0, 0, pitch, pitch);
    h.globalCompositeOperation = 'destination-out';
    if (pitch < 4) h.fillRect(0, 0, Math.max(1, pitch - 1), Math.max(1, pitch - 1));
    else {
      h.beginPath();
      h.arc(pitch / 2, pitch / 2, pitch * 0.46, 0, Math.PI * 2);
      h.fill();
    }
    mask = document.createElement('canvas');
    mask.width = canvas.width;
    mask.height = canvas.height;
    const m = mask.getContext('2d');
    m.fillStyle = m.createPattern(hole, 'repeat');
    m.fillRect(0, 0, mask.width, mask.height);
    paint(true);
    return size;
  }

  const api = {
    effects: true, resize, handle, draw,
    say(text, { points = 0, color = AMBER } = {}) { push('say', { text, points, color }); },
    clear() { scene = null; next = null; },
    get busy() { return scene !== null; },
  };
  return api;
}
