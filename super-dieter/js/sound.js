// Super Dieter – Ton: zwei Rechteckstimmen, eine Bassstimme, Rauschen. Alles entsteht im
// Gerät, die Melodien sind eigene.
//
//   const sound = createSound()
//   sound.unlock()             in der ersten Berührung aufrufen (pointerup, click, keydown);
//                              vorher gibt es keinen AudioContext und keinen Ton
//   sound.set({ sound, music })   Einstellungen; false schaltet sofort stumm
//   sound.handle(events)       Ereignisse aus drainEvents()
//   sound.play(name)           einzelner Klang, z. B. 'tap'
//   sound.music(name)          'title' | 'garden' | 'woods' | 'roofs' | 'factory' | 'glass' | 'frost' |
//                              'boss' | null;
//                              dieselbe noch einmal läuft einfach weiter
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
 * '.' ist Pause. drum: x Trommel, o Blech. Jede Stimme wiederholt sich für sich.
 */
const SONGS = {
  title: {
    tempo: 126, tone: 'square',
    lead: 'g4 . h4 d5 - h4 e5 - d5 - h4 . a4 - . . c5 . e5 g5 - e5 d5 - h4 - a4 . g4 - . . g4 . h4 d5 - h4 e5 - fis5 - g5 . d5 - . . c5 e5 . c5 h4 d5 . h4 a4 - c5 h4 g4 - . .',
    echo: 'h3 d4 h3 d4 h3 d4 h3 d4 a3 d4 a3 d4 a3 d4 a3 d4 c4 e4 c4 e4 c4 e4 c4 e4 a3 d4 a3 d4 h3 d4 h3 d4',
    bass: 'g2 . d3 . g2 . d3 . d2 . a2 . d2 . a2 . c3 . g2 . c3 . g2 . d2 . a2 . g2 . d3 .',
    drum: 'x . o . x x o .',
  },
  garden: {
    tempo: 132, tone: 'square',
    lead: 'e5 . c5 g4 . a4 c5 . d5 - . e5 d5 . g4 . f5 . d5 a4 . h4 d5 . c5 - e5 - g5 . . . a5 . g5 e5 . c5 d5 . e5 - . d5 c5 . a4 . h4 d5 g4 h4 d5 . f5 d5 c5 - . g4 c5 . . .',
    echo: 'g3 c4 e4 c4 g3 c4 e4 c4 g3 h3 d4 h3 g3 h3 d4 h3 a3 d4 f4 d4 a3 d4 f4 d4 g3 c4 e4 c4 g3 c4 e4 c4',
    bass: 'c3 . g2 . c3 . g2 . g2 . d3 . g2 . d3 . d3 . a2 . d3 . a2 . c3 . g2 . c3 . e3 g2',
    drum: 'x . o . x . o o',
  },
  woods: {
    tempo: 104, tone: 'triangle',
    lead: 'a4 - . c5 h4 - e4 . . . a4 c5 e5 - d5 . c5 - . h4 a4 - f4 . . . g4 h4 a4 - . . e5 - . f5 e5 - c5 . . . d5 c5 h4 - g4 . a4 - c5 - h4 - gis4 - a4 - - . . . . .',
    echo: 'a3 e4 . e4 a3 e4 . e4 g3 d4 . d4 g3 d4 . d4 f3 c4 . c4 f3 c4 . c4 e3 h3 . h3 e3 h3 . h3',
    bass: 'a2 - - . a2 - . e2 g2 - - . g2 - . d2 f2 - - . f2 - . c3 e2 - - . e2 - . h2',
    drum: 'x . . o . . o . x . . o . o . .',
  },
  roofs: {
    tempo: 148, tone: 'square',
    lead: 'd5 . a4 d5 . f5 e5 d5 c5 . g4 c5 . e5 d5 c5 b4 . f4 b4 . d5 c5 b4 a4 - . . a4 h4 cis5 e5 f5 . d5 f5 . a5 g5 f5 e5 . c5 e5 . g5 f5 e5 d5 f5 e5 d5 cis5 . a4 . d5 - - . . . . .',
    echo: 'f4 . d4 . f4 . d4 . e4 . c4 . e4 . c4 . d4 . b3 . d4 . b3 . cis4 . a3 . cis4 . e4 .',
    bass: 'd3 d3 . d3 a2 . d3 . c3 c3 . c3 g2 . c3 . b2 b2 . b2 f2 . b2 . a2 a2 . a2 e3 . a2 .',
    drum: 'x . o . x . o . x x o . x . o o',
  },
  factory: {
    tempo: 120, tone: 'square',
    lead: 'e4 . e4 g4 . e4 . b4 . a4 . g4 e4 . . . e4 . e4 g4 . h4 . d5 . c5 . h4 g4 . . . a4 . a4 c5 . a4 . e5 . d5 . c5 a4 . . . h4 . fis4 h4 . dis5 . fis5 e5 - . . . . . .',
    echo: '. . h3 . . . h3 . . . b3 . . . b3 . . . h3 . . . h3 . . . a3 . . . a3 .',
    bass: 'e2 . e3 e2 . e2 e3 . e2 . e3 e2 . d2 dis2 . e2 . e3 e2 . e2 e3 . a2 . a3 a2 . g2 fis2 .',
    drum: 'x . o x . x o .',
  },
  glass: {
    tempo: 116, tone: 'triangle',
    lead: 'c5 - a4 . f4 a4 c5 . d5 - . a4 . f4 a4 . d5 . f5 d5 . b4 d5 . c5 - - . g4 . e4 . a4 - c5 . f5 e5 c5 . d5 - . f5 . d5 a4 . b4 d5 g5 . e5 . c5 . f5 - - . . . . .',
    echo: 'f3 a3 c4 . a3 c4 . a3 d3 f3 a3 . f3 a3 . f3 f3 b3 d4 . b3 d4 . b3 e3 g3 c4 . g3 c4 . g3 f3 a3 c4 . a3 c4 . a3 d3 f3 a3 . f3 a3 . f3 g3 b3 d4 . e3 g3 b3 . f3 a3 c4 . a3 f3 . .',
    bass: 'f2 - . c3 . . f2 . d2 - . a2 . . d2 . b2 - . f2 . . b2 . c3 - . g2 . . c3 . f2 - . c3 . . f2 . d2 - . a2 . . d2 . g2 - . . c3 - . . f2 - . c3 f2 . . .',
    drum: 'x . o o . o x o',
  },
  frost: {
    tempo: 134, tone: 'square',
    lead: 'h4 . e5 . g5 . fis5 e5 d5 . . h4 . . d5 . c5 . e5 . a5 . g5 e5 fis5 - . dis5 . . h4 . e5 . g5 . h5 . a5 g5 fis5 . . d5 . . a4 . c5 e5 a4 . h4 dis5 fis5 . e5 - - . . . . .',
    echo: 'e4 h3 g3 h3 e4 h3 g3 h3 d4 h3 g3 h3 d4 h3 g3 h3 e4 c4 a3 c4 e4 c4 a3 c4 dis4 h3 fis3 h3 dis4 h3 fis3 h3 e4 h3 g3 h3 e4 h3 g3 h3 d4 a3 fis3 a3 d4 a3 fis3 a3 e4 c4 a3 c4 dis4 h3 fis3 h3 e4 h3 g3 h3 e4 . . .',
    bass: 'e2 . . e2 . e2 . . g2 . . g2 . g2 . . a2 . . a2 . a2 . . h2 . . h2 . h2 . . e2 . . e2 . e2 . . d2 . . d2 . d2 . . a2 . . . h2 . . . e2 . h2 . e2 . . .',
    drum: 'x . o . x o o .',
  },
  boss: {
    tempo: 160, tone: 'square',
    lead: 'a4 a4 . c5 . a4 dis5 . d5 . c5 . a4 . gis4 . a4 a4 . c5 . e5 f5 . e5 . dis5 . d5 . h4 . f5 . e5 f5 . d5 a4 . e5 . d5 e5 . c5 a4 . h4 c5 d5 h4 c5 d5 e5 gis4 a4 . a4 . a4 . . .',
    echo: 'e4 . e4 . f4 . f4 . e4 . e4 . dis4 . d4 .',
    bass: 'a2 a2 a3 a2 a2 a2 a3 a2 f2 f2 f3 f2 e2 e2 e3 gis2',
    drum: 'x x o x x x o o',
  },
};

/** Klänge: Stücke [Wellenform, Beginn, Dauer, Frequenz, Zielfrequenz, Lautstärke]. */
const EFFECTS = {
  tap: [['square', 0, 0.05, 520, 700, 0.35]],
  jump: [['square', 0, 0.16, 260, 620, 0.4]],
  land: [['noise', 0, 0.05, 900, 400, 0.18]],
  spring: [['square', 0, 0.1, 200, 420, 0.5], ['square', 0.08, 0.2, 380, 1150, 0.45]],
  radish: [['square', 0, 0.05, 784, 784, 0.32], ['square', 0.05, 0.09, 1175, 1175, 0.32]],
  gnome: [['square', 0, 0.09, 587, 587, 0.45], ['square', 0.09, 0.09, 740, 740, 0.45], ['square', 0.18, 0.09, 880, 880, 0.45], ['square', 0.27, 0.3, 1175, 1175, 0.45]],
  crate: [['noise', 0, 0.14, 2400, 500, 0.6], ['square', 0, 0.08, 180, 90, 0.4]],
  power: [['square', 0, 0.08, 392, 392, 0.45], ['square', 0.08, 0.08, 523, 523, 0.45], ['square', 0.16, 0.08, 659, 659, 0.45], ['square', 0.24, 0.22, 988, 1047, 0.45]],
  powerLost: [['square', 0, 0.3, 520, 130, 0.45]],
  hurt: [['square', 0, 0.12, 240, 120, 0.55], ['noise', 0, 0.1, 1200, 300, 0.4], ['square', 0.12, 0.2, 160, 80, 0.5]],
  fall: [['square', 0, 0.45, 700, 90, 0.4]],
  shot: [['noise', 0, 0.12, 5200, 1500, 0.35]],
  soak: [['square', 0, 0.09, 900, 1300, 0.25]],
  hit: [['square', 0, 0.1, 320, 640, 0.5], ['noise', 0, 0.08, 2000, 900, 0.4]],
  defeat: [['square', 0, 0.07, 440, 660, 0.45], ['noise', 0.03, 0.12, 1600, 300, 0.4]],
  throw: [['square', 0, 0.12, 330, 520, 0.28]],
  gust: [['noise', 0, 0.9, 700, 1500, 0.3]],
  boss: [['square', 0, 0.3, 110, 82, 0.6], ['square', 0.3, 0.5, 98, 65, 0.6], ['noise', 0, 0.7, 300, 120, 0.4]],
  locked: [['square', 0, 0.08, 180, 180, 0.4], ['square', 0.1, 0.12, 140, 140, 0.4]],
  checkpoint: [['square', 0, 0.09, 523, 523, 0.4], ['square', 0.1, 0.09, 659, 659, 0.4], ['square', 0.2, 0.2, 784, 784, 0.4], ['noise', 0, 0.2, 3000, 800, 0.2]],
  wallJump: [['noise', 0, 0.05, 1800, 800, 0.3], ['square', 0.02, 0.15, 330, 760, 0.4]],
  airJump: [['square', 0, 0.07, 480, 820, 0.35], ['square', 0.06, 0.13, 640, 1240, 0.3]],
  pound: [['square', 0, 0.12, 300, 560, 0.3], ['square', 0.13, 0.16, 700, 160, 0.3]],
  poundLand: [['noise', 0, 0.18, 900, 120, 0.7], ['triangle', 0, 0.2, 130, 45, 1]],
  slab: [['noise', 0, 0.2, 1500, 250, 0.7], ['square', 0, 0.1, 120, 60, 0.45]],
  rotten: [['noise', 0, 0.16, 1100, 350, 0.45], ['square', 0.03, 0.08, 210, 120, 0.22]],
  valve: [['square', 0, 0.05, 620, 620, 0.35], ['square', 0.07, 0.05, 780, 780, 0.35], ['noise', 0.1, 0.35, 900, 3200, 0.28]],
  hatch: [['noise', 0, 0.1, 700, 250, 0.45], ['square', 0.05, 0.2, 420, 130, 0.32], ['square', 0.3, 0.16, 160, 420, 0.32]],
  lift: [['square', 0, 0.1, 200, 330, 0.35]],
  toss: [['square', 0, 0.14, 300, 620, 0.34], ['noise', 0, 0.08, 1600, 2600, 0.15]],
  splat: [['noise', 0, 0.16, 1400, 260, 0.6], ['square', 0, 0.09, 240, 90, 0.35]],
  rush: [['square', 0, 0.07, 523, 523, 0.42], ['square', 0.07, 0.07, 659, 659, 0.42], ['square', 0.14, 0.07, 784, 784, 0.42], ['square', 0.21, 0.07, 1047, 1047, 0.42], ['square', 0.28, 0.24, 1319, 1568, 0.42]],
  rushEnd: [['square', 0, 0.1, 784, 700, 0.3], ['square', 0.11, 0.16, 523, 392, 0.3]],
  clank: [['square', 0, 0.05, 1400, 1250, 0.35], ['square', 0.03, 0.12, 930, 880, 0.3]],
  won: [['square', 0, 0.12, 392, 392, 0.45], ['square', 0.13, 0.12, 494, 494, 0.45], ['square', 0.26, 0.12, 587, 587, 0.45], ['square', 0.42, 0.12, 523, 523, 0.45], ['square', 0.55, 0.12, 659, 659, 0.45], ['square', 0.68, 0.5, 784, 784, 0.45], ['triangle', 0, 0.35, 196, 196, 0.9], ['triangle', 0.42, 0.7, 131, 131, 0.9]],
  lost: [['square', 0, 0.2, 392, 380, 0.45], ['square', 0.24, 0.2, 330, 320, 0.45], ['square', 0.48, 0.5, 262, 196, 0.45], ['triangle', 0.48, 0.6, 98, 65, 0.9]],
};
/** Häufiges, das sonst übereinander lärmt: kleinster Abstand in Sekunden. */
const GAP = 0.03;
const AHEAD = 0.3;               // so weit im Voraus wird Musik eingeplant
const VOLUME = 0.3;              // Klänge
const LEVELS = { lead: 0.16, echo: 0.06, bass: 0.3, drum: 0.13 };

export function createSound() {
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

  function unlock() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio || (!enabled.sound && !enabled.music)) return;
    if (!context) {
      context = new Audio();
      const out = context.createDynamicsCompressor();
      out.connect(context.destination);
      [effects, tune] = [enabled.sound ? VOLUME : 0, 0.5].map((volume) => {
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
    gain.gain.setValueAtTime(volume, at + length * 0.6);
    gain.gain.linearRampToValueAtTime(0.0001, at + length);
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
    source.onended = () => gain.disconnect();
    return source;
  }

  function play(name) {
    if (!context || !enabled.sound || paused || !Object.hasOwn(EFFECTS, name)) return;
    const now = context.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < GAP) return;
    lastPlayed.set(name, now);
    for (const [type, start, ...rest] of EFFECTS[name]) voice(effects, type, now + 0.005 + start, ...rest);
  }

  // --- Musik -------------------------------------------------------------------------------

  /** Stimme → Liste aus { at, length, value } je Durchlauf. */
  function parse(text) {
    const marks = text.split(' ');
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
            : voice(tune, 'noise', song.next, 0.05, 6000, 3000, volume);
        } else {
          const hz = pitch(note.mark);
          source = voice(tune, part === 'bass' ? 'triangle' : song.tone, song.next, length, hz, hz, volume * (song.tone === 'triangle' && part !== 'bass' ? 2.2 : 1));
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
    handle(events) { for (const e of events) play(e.type); },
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
