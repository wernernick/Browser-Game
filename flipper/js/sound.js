// Flipper – Ton: Glocken, Schlagwerk und Musik. Alles entsteht im Gerät, die Melodien sind
// eigene.
//
//   const sound = createSound(table)
//   sound.unlock()             in der ersten Berührung aufrufen (pointerup, click, keydown)
//                              und wenn Musik oder Klänge eingeschaltet werden; vorher gibt
//                              es keinen AudioContext und keinen Ton
//   sound.set({ sound, music })   Einstellungen; false schaltet sofort stumm
//   sound.handle(events)       Ereignisse der Physik und der Regeln, beide Listen
//   sound.play(name)           einzelner Klang: 'tap' (Knopf), 'count' (Abrechnung), 'trophy'
//                              (neuer Erfolg), 'over' (Spiel vorbei)
//   sound.music(name)          'title' | 'play' | 'mission' | 'multiball' | 'finale' | null;
//                              dasselbe noch einmal läuft einfach weiter
//   songFor(rules)             das passende Lied zum Spielstand, je Bild erlaubt
//   sound.pause(true|false)    Pause und verdeckter Tab: hält Musik und Klänge an

const NOTES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, h: 11 };
/** 'c4', 'fis5', 'b4' (= tiefes h) → Frequenz. */
function pitch(name) {
  const [, letter, sharp, octave] = /^(b|[cdefgah])(is)?(\d)$/.exec(name);
  const step = letter === 'b' ? 10 : NOTES[letter] + (sharp ? 1 : 0);
  return 440 * 2 ** ((step - 9) / 12 + Number(octave) - 4);
}

/**
 * Lieder: tempo = Schläge je Minute, ein Zeichen ist ein halber Schlag. '-' hält den Ton,
 * '.' ist Pause. drum: x Trommel, o Blech, h Becken. Jede Stimme wiederholt sich für sich.
 */
const SONGS = {
  // Drehorgel im Dreivierteltakt, nachts und etwas verstimmt
  title: {
    tempo: 156, tone: 'square',
    lead: 'e5 - dis5 e5 - h4 | c5 - h4 a4 - . | d5 - cis5 d5 - a4 | h4 - a4 gis4 - . | a4 - c5 e5 - a5 | gis5 - f5 e5 - . | d5 - f5 e5 - gis4 | a4 - - . . .',
    echo: '. . c4 . c4 . | . . c4 . c4 . | . . d4 . d4 . | . . d4 . d4 . | . . c4 . c4 . | . . h3 . h3 . | . . d4 . d4 . | . . c4 . c4 .',
    bass: 'a2 - . . . . | e2 - . . . . | f2 - . . . . | e2 - . . . . | a2 - . . . . | e2 - . . . . | h2 - . e2 - . | a2 - . e2 - .',
    drum: 'x . h . h .',
  },
  play: {
    tempo: 128, tone: 'square',
    lead: 'a4 . . c5 . . e5 . | d5 - c5 . h4 . g4 . | a4 . . c5 . . f5 . | e5 - - . . . . . | a4 . . c5 . . e5 . | g5 - f5 . e5 . d5 . | c5 . h4 . c5 . d5 . | h4 - - . e4 . gis4 .',
    echo: 'a3 e4 a4 e4 a3 e4 a4 e4 | g3 d4 g4 d4 g3 d4 g4 d4 | f3 c4 f4 c4 f3 c4 f4 c4 | e3 h3 e4 h3 e3 h3 gis4 h3',
    bass: 'a2 . a2 a3 . a2 . a2 | g2 . g2 g3 . g2 . g2 | f2 . f2 f3 . f2 . f2 | e2 . e2 e3 . e2 gis2 .',
    drum: 'x h o h x x o h',
  },
  mission: {
    tempo: 144, tone: 'sawtooth',
    lead: 'e5 . e5 . d5 e5 . g5 | . e5 . d5 h4 . d5 . | c5 . c5 . h4 c5 . e5 | . d5 . c5 h4 . . . | e5 . e5 . d5 e5 . a5 | . g5 . e5 d5 . e5 . | f5 . e5 . d5 . c5 . | h4 . d5 . gis4 . . .',
    echo: 'e4 . h3 . e4 . h3 . | e4 . h3 . e4 . h3 . | c4 . a3 . c4 . a3 . | d4 . h3 . gis3 . h3 .',
    bass: 'e2 e3 e2 e3 e2 e3 e2 e3 | e2 e3 e2 e3 d2 d3 d2 d3 | c3 c3 a2 a2 c3 c3 a2 a2 | h2 h2 h2 h2 e2 e2 gis2 gis2',
    drum: 'x h x o x h x o',
  },
  multiball: {
    tempo: 168, tone: 'square',
    lead: 'a5 e5 c5 e5 a5 e5 c5 e5 | g5 d5 h4 d5 g5 d5 h4 d5 | f5 c5 a4 c5 f5 c5 a4 c5 | e5 h4 gis4 h4 e5 . e5 . | c6 . h5 . a5 . e5 . | h5 . a5 . g5 . d5 . | a5 . g5 . f5 . c5 . | e5 f5 e5 d5 h4 . gis4 .',
    echo: 'a4 . a4 . a4 . a4 . | g4 . g4 . g4 . g4 . | f4 . f4 . f4 . f4 . | e4 . e4 . gis4 . gis4 .',
    bass: 'a2 a2 a3 a2 a2 a2 a3 a2 | g2 g2 g3 g2 g2 g2 g3 g2 | f2 f2 f3 f2 f2 f2 f3 f2 | e2 e2 e3 e2 gis2 gis2 e3 e2',
    drum: 'x h o h x x o o',
  },
  // Alle Lichter an: dieselbe Kirmes in Dur
  finale: {
    tempo: 176, tone: 'square',
    lead: 'a4 . cis5 . e5 . a5 . | gis5 - fis5 . e5 . cis5 . | d5 . fis5 . a5 . fis5 . | e5 - - . h4 . e5 . | a5 . a5 . gis5 . fis5 . | e5 - cis5 . a4 . h4 . | cis5 . d5 . e5 . gis5 . | a5 - - - . . e5 .',
    echo: 'cis4 e4 a4 e4 cis4 e4 a4 e4 | cis4 e4 gis4 e4 cis4 e4 gis4 e4 | d4 fis4 a4 fis4 d4 fis4 a4 fis4 | h3 e4 gis4 e4 h3 e4 gis4 e4',
    bass: 'a2 . e3 . a2 . e3 . | cis3 . gis2 . cis3 . gis2 . | d3 . a2 . d3 . a2 . | e2 . h2 . e2 . gis2 .',
    drum: 'x o x o x x o o',
  },
};

/** Klänge: Stücke [Wellenform, Beginn, Dauer, Frequenz, Zielfrequenz, Lautstärke]. */
const bell = (hz, at = 0, length = 0.28, volume = 0.4) => [['triangle', at, length, hz, hz, volume], ['sine', at, length * 0.6, hz * 2.76, hz * 2.76, volume * 0.35]];
const EFFECTS = {
  tap: [['square', 0, 0.04, 660, 880, 0.25]],
  count: [['square', 0, 0.025, 1200, 1200, 0.14]],
  // Mechanik
  flip: [['noise', 0, 0.045, 1800, 500, 0.55], ['square', 0, 0.03, 120, 70, 0.4]],
  launched: [['noise', 0, 0.22, 700, 4200, 0.4], ['triangle', 0, 0.18, 90, 260, 0.6]],
  wall: [['noise', 0, 0.035, 900, 400, 0.3]],
  nudge: [['triangle', 0, 0.12, 85, 45, 0.9], ['noise', 0, 0.08, 500, 200, 0.4]],
  warning: [['square', 0, 0.12, 200, 190, 0.45], ['square', 0.17, 0.16, 200, 180, 0.45]],
  tilt: [['sawtooth', 0, 0.9, 260, 40, 0.5], ['noise', 0, 0.5, 900, 100, 0.4]],
  drain: [['triangle', 0, 0.5, 330, 65, 0.7], ['square', 0.05, 0.4, 220, 55, 0.2]],
  unstuck: [['triangle', 0, 0.1, 120, 200, 0.6]],
  // Bauteile
  bumper: [['noise', 0, 0.04, 2600, 900, 0.4], ...bell(988, 0, 0.2, 0.5), ['square', 0, 0.06, 180, 420, 0.3]],
  sling: [['noise', 0, 0.05, 3000, 700, 0.4], ['square', 0, 0.07, 300, 520, 0.28]],
  target: bell(1319, 0, 0.3, 0.45),
  drop: [['noise', 0, 0.07, 1500, 400, 0.5], ['square', 0, 0.12, 900, 420, 0.28]],
  lane: bell(1568, 0, 0.18, 0.3),
  spin: [['square', 0, 0.03, 1400, 1700, 0.16]],
  ramp: [['sawtooth', 0, 0.3, 300, 1250, 0.2], ...bell(1760, 0.22, 0.3, 0.35)],
  caught: [['triangle', 0, 0.22, 420, 110, 0.7], ...bell(784, 0.16, 0.4, 0.35)],
  ejected: [['noise', 0, 0.09, 700, 2600, 0.5], ['triangle', 0, 0.1, 110, 300, 0.7]],
  bank: [...bell(784, 0), ...bell(988, 0.08), ...bell(1175, 0.16), ...bell(1568, 0.24, 0.45)],
  // Regeln
  special: [...bell(1175, 0, 0.2), ...bell(1568, 0.09, 0.3)],
  light: [...bell(880, 0, 0.2), ...bell(1319, 0.1, 0.35)],
  lock: [['triangle', 0, 0.3, 196, 98, 0.8], ...bell(659, 0.12), ...bell(988, 0.24, 0.4)],
  combo: [['square', 0, 0.06, 660, 660, 0.3], ['square', 0.07, 0.06, 880, 880, 0.3], ['square', 0.14, 0.14, 1320, 1320, 0.3]],
  ballSaved: [['square', 0, 0.1, 392, 392, 0.35], ['square', 0.1, 0.1, 523, 523, 0.35], ['square', 0.2, 0.25, 784, 784, 0.35]],
  extraBall: [523, 659, 784, 1047, 784, 1047, 1319].flatMap((hz, i) => bell(hz, i * 0.09, 0.3, 0.45)),
  missionStart: [['sawtooth', 0, 0.12, 220, 220, 0.28], ['sawtooth', 0.13, 0.12, 330, 330, 0.28], ['sawtooth', 0.26, 0.3, 440, 440, 0.28], ...bell(1760, 0.26, 0.4, 0.3)],
  missionDone: [440, 554, 659, 880, 1109, 1319].flatMap((hz, i) => [['square', i * 0.08, 0.1, hz, hz, 0.32], ...bell(hz * 2, i * 0.08, 0.3, 0.2)]),
  missionFailed: [['sawtooth', 0, 0.2, 330, 311, 0.28], ['sawtooth', 0.22, 0.4, 262, 196, 0.28]],
  multiball: [['sawtooth', 0, 0.7, 110, 880, 0.3], ['noise', 0, 0.7, 400, 6000, 0.25], ...bell(1760, 0.7, 0.5, 0.45), ...bell(2217, 0.8, 0.5, 0.35)],
  jackpot: [...[880, 1109, 1319, 1760, 1319, 1760, 2217].flatMap((hz, i) => [['square', i * 0.075, 0.09, hz, hz, 0.34]]), ['triangle', 0, 0.6, 110, 110, 0.9], ['noise', 0, 0.5, 6000, 1500, 0.25]],
  finale: [['triangle', 0, 1, 110, 110, 0.9], ...[440, 554, 659, 880].flatMap((hz, i) => bell(hz, i * 0.16, 0.8, 0.45)), ['noise', 0, 0.9, 500, 7000, 0.25]],
  finaleWon: [440, 554, 659, 880, 659, 880, 1109, 1319, 1109, 1319, 1760].flatMap((hz, i) => [['square', i * 0.11, 0.14, hz, hz, 0.32], ...bell(hz, i * 0.11, 0.5, 0.3)]),
  trophy: [...bell(1047, 0), ...bell(1319, 0.1), ...bell(1568, 0.2), ...bell(2093, 0.3, 0.6)],
  over: [['triangle', 0, 0.3, 440, 440, 0.6], ['triangle', 0.32, 0.3, 349, 349, 0.6], ['triangle', 0.64, 0.8, 262, 220, 0.7]],
};
const PART_SOUNDS = new Set(['bumper', 'sling', 'target', 'drop', 'lane']);
/** Ereignisse, die so heißen wie ihr Klang. */
const PLAIN = new Set(['flip', 'launched', 'nudge', 'warning', 'tilt', 'unstuck', 'spin', 'ramp', 'caught', 'ejected', 'bank', 'light',
  'lock', 'combo', 'ballSaved', 'extraBall', 'missionStart', 'missionDone', 'missionFailed', 'multiball', 'jackpot', 'finale', 'finaleWon']);

export function songFor(rules) {
  if (rules.tilted || rules.over) return null;
  return rules.finale ? 'finale' : rules.multiball ? 'multiball' : rules.mission ? 'mission' : 'play';
}

/** Häufiges, das sonst übereinander lärmt: kleinster Abstand in Sekunden. */
const GAP = 0.045;
const AHEAD = 0.3;               // so weit im Voraus wird Musik eingeplant
const VOLUME = 0.34;             // Klänge
const MUSIC = 0.36;
const LEVELS = { lead: 0.1, echo: 0.045, bass: 0.26, drum: 0.12 };
const MAX_VOICES = 48;           // viele Kugeln an vielen Bumpern sollen das Gerät nicht bremsen

export function createSound(table) {
  const types = new Map(table.parts.map((p) => [p.id, p.type]));
  let context = null;
  let effects = null;            // Lautstärke der Klänge und der Musik
  let tune = null;
  let noise = null;
  let timer = 0;
  let paused = false;
  let song = null;               // { name, voices, step, next }
  let wanted = null;
  const enabled = { sound: true, music: true };
  const lastPlayed = new Map();
  let voices = 0;

  function unlock() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio || (!enabled.sound && !enabled.music)) return;
    if (!context) {
      context = new Audio();
      const out = context.createDynamicsCompressor();
      out.connect(context.destination);
      [effects, tune] = [enabled.sound ? VOLUME : 0, MUSIC].map((volume) => {
        const gain = context.createGain();
        gain.gain.value = volume;
        gain.connect(out);
        return gain;
      });
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
      const data = noise.getChannelData(0);
      // Grobes Rauschen: je vier Werte gleich
      for (let i = 0; i < data.length; i++) data[i] = i % 4 ? data[i - 1] : Math.random() * 2 - 1;
    }
    if (!paused && context.state !== 'running') context.resume().catch(() => {});
    refresh();
  }

  function voice(target, type, at, length, from, to, volume) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, at);
    if (target === effects && (type === 'triangle' || type === 'sine')) {
      gain.gain.exponentialRampToValueAtTime(volume * 0.02, at + length);       // klingt aus wie eine Glocke
    } else {
      gain.gain.setValueAtTime(volume, at + length * 0.6);
      gain.gain.linearRampToValueAtTime(0.0001, at + length);
    }
    let source;
    if (type === 'noise') {
      source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(from, at);
      filter.frequency.linearRampToValueAtTime(to, at + length);
      source.connect(filter).connect(gain);
    } else {
      source = context.createOscillator();
      source.type = type;
      source.frequency.setValueAtTime(from, at);
      if (to !== from) source.frequency.exponentialRampToValueAtTime(to, at + length);
      source.connect(gain);
    }
    gain.connect(target);
    source.start(at);
    source.stop(at + length + 0.02);
    voices += 1;
    source.onended = () => {
      voices -= 1;
      gain.disconnect();
    };
    return source;
  }

  function play(name, volume = 1) {
    if (!context || voices > MAX_VOICES || !enabled.sound || paused || !Object.hasOwn(EFFECTS, name)) return;
    const now = context.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < GAP) return;
    lastPlayed.set(name, now);
    for (const [type, start, length, from, to, level] of EFFECTS[name]) {
      voice(effects, type, now + 0.005 + start, length, from, to, level * volume);
    }
  }

  // --- Musik -------------------------------------------------------------------------------

  /** Stimme → Liste aus { at, length, value } je Durchlauf. */
  function parse(text) {
    const marks = text.split(' ').filter((mark) => mark !== '|');
    return {
      size: marks.length,
      notes: marks.map((mark, i) => {
        if (mark === '.' || mark === '-') return null;
        let length = 1;
        while (marks[i + length] === '-') length += 1;
        return { mark, length };
      }),
    };
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
    for (const source of song?.playing ?? []) {
      try { source.stop(); } catch { /* schon zu Ende */ }
    }
    song = null;
  }

  function start(name) {
    const { tempo, tone, ...voices } = SONGS[name];
    song = {
      name, tone, beat: 30 / tempo, step: 0, next: context.currentTime + 0.08, playing: new Set(),
      voices: Object.entries(voices).map(([part, text]) => [part, parse(text)]),
    };
    timer = setInterval(plan, 100);
    plan();
  }

  function plan() {
    if (!song || context.state !== 'running') return;
    // Nach einer langen Drossel des Tabs nicht alles nachholen
    if (song.next < context.currentTime) song.next = context.currentTime + 0.05;
    for (; song.next < context.currentTime + AHEAD; song.step += 1, song.next += song.beat) {
      for (const [part, { size, notes }] of song.voices) {
        const note = notes[song.step % size];
        if (!note) continue;
        const length = note.length * song.beat * 0.92;
        const volume = LEVELS[part];
        let source;
        if (part === 'drum') {
          source = note.mark === 'x' ? voice(tune, 'triangle', song.next, 0.09, 150, 50, volume * 3)
            : note.mark === 'o' ? voice(tune, 'noise', song.next, 0.09, 5000, 1800, volume)
              : voice(tune, 'noise', song.next, 0.025, 9000, 7000, volume * 0.45);
        } else {
          const hz = pitch(note.mark);
          source = voice(tune, part === 'bass' ? 'triangle' : song.tone, song.next, length, hz, hz, volume);
        }
        const { playing } = song;
        playing.add(source);
        source.addEventListener('ended', () => playing.delete(source));
      }
    }
  }

  /** Gleicht an, was laufen soll. */
  function refresh() {
    const name = context && enabled.music && Object.hasOwn(SONGS, wanted ?? '') ? wanted : null;
    if (song?.name === name) return;
    if (song) stop();
    if (name) start(name);
  }

  return {
    unlock,
    play,
    handle(events) {
      for (const e of events) {
        const type = types.get(e.id);
        if (e.type === 'hit' && PART_SOUNDS.has(type)) play(type);
        else if (e.type === 'wall') play('wall', Math.min(1, e.speed / 200));
        else if (e.type === 'drain' && e.left === 0) play('drain');
        else if (e.type === 'score' && e.text) play('special');
        else if (e.type === 'finaleFailed') play('missionFailed');
        else if (PLAIN.has(e.type)) play(e.type);
      }
    },
    music(name) {
      wanted = name;
      refresh();
    },
    set({ sound = enabled.sound, music = enabled.music }) {
      Object.assign(enabled, { sound, music });
      if (effects) effects.gain.value = sound ? VOLUME : 0;
      refresh();
    },
    pause(value) {
      paused = value;
      if (!context) return;
      if (value) context.suspend().catch(() => {});
      else if (enabled.sound || enabled.music) context.resume().catch(() => {});
    },
    get running() { return context?.state === 'running'; },
  };
}
