// Rennspiel – Ton: Motor, Reifen, Turbo, Wind und Musik. Alles entsteht im Gerät, die Lieder
// sind eigene.
//
//   const sound = createSound()
//   sound.unlock()             in der ersten Berührung aufrufen (pointerup, click, keydown) und
//                              wenn Musik oder Klänge eingeschaltet werden; vorher gibt es
//                              keinen AudioContext und keinen Ton
//   sound.set({ sound, music })   Einstellungen; false schaltet sofort stumm
//   sound.drive(run, { carId, light })   je Bild während der Fahrt: Motor, Wind, Reifen, nahe
//                              Gegner; carId dein Auto, light aus dem race
//   sound.park()               Fahrgeräusche aus (Menü, Ergebnis)
//   sound.handle(events, run)  Ereignisse aus run.drainEvents()
//   sound.play(name)           'tap' (Knopf), 'buy' (gekauft), 'tune', 'paint', 'trophy',
//                              'win' (Treppchen), 'over' (dahinter), 'no' (geht nicht)
//   sound.music(name)          'menu' | 'drive' | 'neon' | 'coast' | null; dasselbe noch einmal
//                              läuft einfach weiter
//   songFor(race)              das Lied zur Strecke
//   sound.pause(true|false)    Pause und verdeckter Tab: hält Musik und Klänge an

import { PLAYER, TRACKS } from './config.js';

const NOTES = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, h: 11 };
/** 'c4', 'fis5', 'b4' (= tiefes h) → Frequenz. */
function pitch(name) {
  const [, letter, sharp, octave] = /^(b|[cdefgah])(is)?(\d)$/.exec(name);
  const step = letter === 'b' ? 10 : NOTES[letter] + (sharp ? 1 : 0);
  return 440 * 2 ** ((step - 9) / 12 + Number(octave) - 4);
}

/**
 * Lieder: tempo = Schläge je Minute, ein Zeichen ist ein Sechzehntel, ein Takt hat 16.
 * chords: ein Akkord je Takt (tiefster Ton zuerst), er steuert Bass, Fläche und Lauf.
 *   bass   r Grundton, o Oktave darüber, q Quinte     arp  Nummer des Akkordtons, 3 = Oktave
 *   kick, snare, hat   x                               lead ganze Noten, '-' hält, '.' ist Pause
 * form: Abschnitte zu je einem Durchlauf der Akkorde, darin die Stimmen, die spielen.
 */
const SONGS = {
  // Ruhig, nach Feierabend
  menu: {
    tempo: 92,
    chords: ['e3 g3 h3', 'c3 e3 g3', 'g3 h3 d4', 'd3 fis3 a3', 'e3 g3 h3', 'c3 e3 g3', 'a3 c4 e4', 'h3 dis4 fis4'],
    bass: 'r . . r . . r . . . o . r . q .', arp: '0 . 1 . 2 . 3 . 2 . 1 . 2 . 1 .',
    kick: 'x . . . . . . x x . . . . . . .', snare: '. . . . x . . . . . . . x . . .', hat: '. . x . . . x . . . x . . . x x',
    lead: 'h4 - - - g4 - - - e4 - - - - - . . | g4 - - - - - e4 - g4 - - - . . . . | h4 - - - d5 - - - g4 - - - - - . . | a4 - - - - - fis4 - d4 - - - . . . . | h4 - - - g4 - - - e5 - - - - - . . | d5 - - - c5 - - - g4 - - - . . . . | c5 - - - h4 - a4 - - - - - g4 - - - | fis4 - - - - - - - h4 - - - - - . .',
    form: ['pad arp', 'pad arp bass hat', 'pad arp bass kick snare hat', 'pad arp bass kick snare hat lead', 'pad bass kick hat lead'],
  },
  // Hafen und Autobahn: treibend, tiefer Bass
  drive: {
    tempo: 142,
    chords: ['a2 e3 a3', 'a2 e3 a3', 'f2 c3 a3', 'g2 d3 h3', 'a2 e3 c4', 'c3 g3 c4', 'f2 c3 a3', 'e2 h2 gis3'],
    bass: 'r . r r . r r . r . r r . o r q', arp: '. . 2 . . . 2 . . 3 . . 2 . 1 .',
    kick: 'x . . . x . . . x . . . x . . x', snare: '. . . . x . . . . . . . x . . .', hat: 'x . x . x . x x x . x . x . x .',
    lead: 'a4 - . a4 . c5 . d5 - - e5 - - - . . | . . e5 - d5 - c5 - a4 - - - . . . . | a4 - . a4 . c5 . f5 - - e5 - - - . . | d5 - - . h4 - - . g4 - - - - - . . | a4 - . a4 . c5 . d5 - - e5 - - - g5 - | . . g5 - e5 - d5 - c5 - - - . . . . | f5 - - e5 - - c5 - a4 - - - c5 - d5 - | e5 - - - - - - - gis4 - - - h4 - - -',
    form: ['bass hat', 'bass kick hat arp', 'bass kick snare hat arp', 'bass kick snare hat lead', 'bass kick snare hat lead pad', 'pad arp hat', 'bass kick snare hat lead arp'],
  },
  // Innenstadt bei Nacht: gebrochener Rhythmus, kühl
  neon: {
    tempo: 128,
    chords: ['d3 f3 a3', 'b2 d3 f3', 'f3 a3 c4', 'c3 e3 g3', 'd3 f3 a3', 'b2 d3 f3', 'g3 b3 d4', 'a2 cis3 e3'],
    bass: 'r . . r . . r . . . r . o . r .', arp: '0 1 2 3 2 1 0 1 2 3 2 1 2 3 1 2',
    kick: 'x . . . . . x . . . x . . . . .', snare: '. . . . x . . . . . . . x . . x', hat: 'x x . x x . x . x x . x x . x x',
    lead: 'a4 - - - - - f4 - g4 - a4 - - - . . | b4 - - - a4 - - - f4 - - - . . . . | c5 - - - - - a4 - b4 - c5 - - - . . | g4 - - - - - - - e4 - - - . . . . | a4 - - - - - f4 - g4 - a4 - - - d5 - | - - - - c5 - b4 - f4 - - - . . . . | b4 - - - d5 - - - g4 - - - b4 - - - | a4 - - - - - - - cis5 - - - e5 - - -',
    form: ['arp pad', 'arp bass hat', 'arp bass kick snare hat', 'arp bass kick snare hat lead', 'pad bass kick snare lead', 'arp pad hat', 'arp bass kick snare hat lead pad'],
  },
  // Küste: offen und hell
  coast: {
    tempo: 134,
    chords: ['d3 a3 d4', 'a2 e3 cis4', 'h2 fis3 d4', 'g2 d3 h3', 'd3 a3 fis4', 'a2 e3 cis4', 'g2 d3 h3', 'a2 e3 a3'],
    bass: 'r . r . r r . r r . r . r r o .', arp: '0 . 2 . 3 . 2 0 . 2 . 3 . 2 . 1',
    kick: 'x . . . x . . . x . . . x . . .', snare: '. . . . x . . . . . . . x . . .', hat: '. . x . . . x . . . x . . x x .',
    lead: 'fis4 - - a4 - - d5 - - - cis5 - d5 - - - | e5 - - - - - cis5 - a4 - - - . . . . | fis5 - - e5 - - d5 - - - cis5 - h4 - - - | d5 - - - - - h4 - g4 - - - . . . . | fis4 - - a4 - - d5 - - - e5 - fis5 - - - | e5 - - - - - a5 - e5 - - - . . . . | d5 - - h4 - - g4 - - - a4 - h4 - - - | a4 - - - - - - - e5 - - - cis5 - - -',
    form: ['bass arp', 'bass arp kick hat', 'bass arp kick snare hat lead', 'bass arp kick snare hat lead pad', 'pad arp hat', 'bass kick snare hat lead'],
  },
};
const SONG_OF_REGION = { harbour: 'drive', highway: 'drive', city: 'neon', coast: 'coast' };
export const songFor = (race) => SONG_OF_REGION[TRACKS[race.track]?.region] ?? 'drive';

/** Klänge: Stücke [Wellenform, Beginn, Dauer, Frequenz, Zielfrequenz, Lautstärke]. */
const EFFECTS = {
  tap: [['noise', 0, 0.03, 2600, 1200, 0.3], ['triangle', 0, 0.05, 420, 300, 0.35]],
  no: [['square', 0, 0.09, 150, 130, 0.2], ['square', 0.11, 0.12, 130, 110, 0.2]],
  paint: [['noise', 0, 0.28, 6500, 3500, 0.35]],
  tune: [...[0, 0.07, 0.14].map((at) => ['noise', at, 0.035, 5200, 2200, 0.5]), ['triangle', 0.2, 0.16, 190, 150, 0.7]],
  buy: [['triangle', 0, 0.12, 660, 660, 0.45], ['triangle', 0.1, 0.3, 990, 990, 0.45], ['noise', 0, 0.05, 6000, 3000, 0.25]],
  count: [['square', 0, 0.16, 440, 440, 0.3], ['sine', 0, 0.22, 440, 440, 0.5]],
  go: [['square', 0, 0.45, 880, 880, 0.3], ['sine', 0, 0.55, 880, 880, 0.5], ['noise', 0, 0.3, 900, 200, 0.3]],
  lap: [['triangle', 0, 0.14, 784, 784, 0.45], ['triangle', 0.12, 0.3, 1175, 1175, 0.45]],
  record: [['triangle', 0, 0.14, 784, 784, 0.45], ['triangle', 0.11, 0.14, 988, 988, 0.45], ['triangle', 0.22, 0.4, 1568, 1568, 0.45]],
  up: [['sine', 0, 0.14, 520, 780, 0.35]],
  down: [['sine', 0, 0.16, 420, 280, 0.35]],
  hit: [['noise', 0, 0.22, 1500, 160, 1], ['triangle', 0, 0.2, 110, 42, 1.1]],
  bump: [['noise', 0, 0.12, 900, 200, 0.8], ['triangle', 0, 0.12, 140, 60, 0.9]],
  turbo: [['noise', 0, 0.5, 400, 5200, 0.55], ['sawtooth', 0, 0.22, 60, 120, 0.4]],
  valve: [['noise', 0, 0.2, 5200, 1400, 0.4]],
  draft: [['noise', 0, 0.45, 300, 1500, 0.4]],
  wrong: [['square', 0, 0.14, 330, 320, 0.3], ['square', 0.2, 0.2, 330, 310, 0.3]],
  trophy: [523, 659, 784, 1047].map((hz, i) => ['triangle', i * 0.09, 0.35, hz, hz, 0.4]),
  win: [[392, 0], [523, 0.13], [659, 0.26], [784, 0.39], [784, 0.62], [1047, 0.75]].flatMap(([hz, at]) => [['sawtooth', at, 0.22, hz, hz, 0.16], ['triangle', at, 0.4, hz, hz, 0.45]]),
  over: [[392, 0], [349, 0.18], [294, 0.36]].map(([hz, at]) => ['triangle', at, 0.35, hz, hz, 0.45]),
};
const GAP = 0.06;                // kleinster Abstand desselben Klangs
const AHEAD = 0.3;               // so weit im Voraus wird Musik eingeplant
const VOLUME = 0.5;
const MUSIC = 0.4;
const MAX_VOICES = 60;
const HEARD = 55;                // Meter, bis zu denen Gegner zu hören sind
const RIVALS = 2;

/** Motoren: low und high = Zündungen je Sekunde im Leerlauf und am Limit, rough = Rauheit. */
const ENGINES = {
  falter: { low: 34, high: 215, rough: 0.35 }, dachs: { low: 25, high: 150, rough: 0.6 }, kiebitz: { low: 40, high: 265, rough: 0.4 },
  otter: { low: 30, high: 190, rough: 0.55 }, bussard: { low: 26, high: 180, rough: 0.75 }, nordwind: { low: 34, high: 250, rough: 0.65 },
};
const GEARS = [0, 13, 24, 36, 49, 64, 95];      // m/s, bei denen geschaltet wird
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** Tempo → Gang und Drehzahl (0 bis 1). */
export function gearOf(speed) {
  let gear = 1;
  while (gear < GEARS.length - 1 && speed > GEARS[gear]) gear += 1;
  const span = clamp((speed - GEARS[gear - 1]) / (GEARS[gear] - GEARS[gear - 1]), 0, 1);
  return { gear, turn: gear === 1 ? 0.12 + 0.83 * span : 0.5 + 0.45 * span };
}

export function createSound() {
  let context = null;
  let effects = null;            // Lautstärke der Klänge und der Musik
  let tune = null;
  let echo = null;
  let noise = null;
  let road = null;               // Dauertöne der Fahrt
  let timer = 0;
  let paused = false;
  let song = null;               // { name, step, next, playing }
  let wanted = null;
  let voices = 0;
  const enabled = { sound: true, music: true };
  const lastPlayed = new Map();

  function unlock() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio || (!enabled.sound && !enabled.music)) return;
    if (!context) build(new Audio());
    if (!paused && context.state !== 'running') context.resume().catch(() => {});
    refresh();
  }

  const volume = (value) => {
    const gain = context.createGain();
    gain.gain.value = value;
    return gain;
  };

  function build(next) {
    context = next;
    const out = context.createDynamicsCompressor();
    out.threshold.value = -16;
    out.ratio.value = 5;
    out.connect(context.destination);
    effects = volume(enabled.sound ? VOLUME : 0);
    tune = volume(enabled.music ? MUSIC : 0);
    effects.connect(out);
    tune.connect(out);
    // Echo für Melodie und Lauf
    echo = context.createDelay(1);
    echo.delayTime.value = 0.32;
    const back = volume(0.32);
    echo.connect(back).connect(echo);
    echo.connect(volume(0.35)).connect(tune);
    noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  // --- Einzelne Klänge -----------------------------------------------------------------------

  function hiss(type, frequency, q = 0.7) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter);
    return { source, filter };
  }

  function voice(target, type, at, length, from, to, level, { cutoff = 0, attack = 0.004, send = null } = {}) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + Math.min(attack, length / 2));
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * (attack > 0.02 ? 0.5 : 0.04)), at + length);
    gain.gain.linearRampToValueAtTime(0, at + length + 0.02);
    let source;
    if (type === 'noise') {
      const { source: raw, filter } = hiss(from > 7000 ? 'highpass' : 'lowpass', from);
      if (from <= 7000) {
        filter.frequency.setValueAtTime(from, at);
        filter.frequency.exponentialRampToValueAtTime(to, at + length);
      }
      source = raw;
      filter.connect(gain);
    } else {
      source = context.createOscillator();
      source.type = type;
      source.frequency.setValueAtTime(from, at);
      if (to !== from) source.frequency.exponentialRampToValueAtTime(to, at + length);
      if (cutoff) {
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(cutoff, at);
        filter.frequency.exponentialRampToValueAtTime(cutoff * 0.35, at + length);
        filter.Q.value = 2;
        source.connect(filter).connect(gain);
      } else source.connect(gain);
    }
    gain.connect(target);
    if (send) gain.connect(send);
    if (type === 'noise') source.start(at, Math.random() * 1.5);
    else source.start(at);
    source.stop(at + length + 0.04);
    voices += 1;
    source.onended = () => {
      voices -= 1;
      gain.disconnect();
    };
    return source;
  }

  function play(name, level = 1) {
    if (!context || voices > MAX_VOICES || !enabled.sound || paused || !Object.hasOwn(EFFECTS, name)) return;
    const now = context.currentTime;
    if (now - (lastPlayed.get(name) ?? -1) < GAP) return;
    lastPlayed.set(name, now);
    for (const [type, start, length, from, to, part] of EFFECTS[name]) voice(effects, type, now + 0.005 + start, length, from, to, part * level);
  }

  // --- Fahrgeräusche ---------------------------------------------------------------------------

  /** Ein Motor: zwei Schwingungen (Zündung und halbe Drehzahl), verzerrt und gefiltert. */
  function createEngine({ rough }) {
    const out = volume(0);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    filter.Q.value = 1.2;
    const bend = context.createWaveShaper();
    bend.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * (1.5 + 3 * rough)));
    const main = context.createOscillator();
    main.type = 'sawtooth';
    const half = context.createOscillator();
    half.type = 'square';
    const parts = [[main, 0.5], [half, 0.18 + 0.3 * rough]];
    for (const [source, level] of parts) source.connect(volume(level)).connect(bend);
    bend.connect(filter);
    const pan = context.createStereoPanner?.() ?? null;
    if (pan) filter.connect(out).connect(pan).connect(effects);
    else filter.connect(out).connect(effects);
    for (const [source] of parts) source.start();
    return { out, filter, main, half, pan, sources: [main, half] };
  }

  /** Dauerrauschen für Wind, Reifen, Nässe, Schleifen, Turbo. */
  function createHiss(type, frequency, q) {
    const { source, filter } = hiss(type, frequency, q);
    const out = volume(0);
    filter.connect(out).connect(effects);
    source.start();
    return { out, filter, sources: [source] };
  }

  function startRoad(carId) {
    road = {
      carId, gear: 1, shift: 0,
      own: createEngine(ENGINES[carId] ?? ENGINES.falter),
      rivals: Array.from({ length: RIVALS }, () => createEngine({ rough: 0.5 })),
      wind: createHiss('lowpass', 500, 0.5), squeal: createHiss('bandpass', 1050, 7), rub: createHiss('bandpass', 2100, 5),
      wet: createHiss('highpass', 2600, 0.5), scrape: createHiss('bandpass', 3100, 2.5), jet: createHiss('bandpass', 900, 1.5),
    };
  }

  function park() {
    if (!road) return;
    const { own, rivals, wind, squeal, rub, wet, scrape, jet } = road;
    const now = context.currentTime;
    for (const part of [own, ...rivals, wind, squeal, rub, wet, scrape, jet]) {
      part.out.gain.cancelScheduledValues(now);
      part.out.gain.setTargetAtTime(0, now, 0.04);
      part.sources.forEach((source) => source.stop(now + 0.3));
      part.sources[0].onended = () => { part.out.disconnect(); part.pan?.disconnect(); };
    }
    road = null;
  }

  function drive(run, { carId, light }) {
    if (!context || !enabled.sound || paused || context.state !== 'running') return;
    if (road && road.carId !== carId) park();
    if (!road) startRoad(carId);
    const [me] = run.cars;
    const now = context.currentTime;
    const to = (param, value, time = 0.05) => param.setTargetAtTime(value, now, time);
    const rain = light === 'rain';

    const waiting = run.phase === 'countdown';
    const { gear, turn } = gearOf(me.speed);
    if (gear !== road.gear) { road.shift = now + 0.13; road.gear = gear; }
    // Vor dem Start spielt der Fahrer mit dem Gas
    const revs = waiting ? 0.2 + 0.28 * Math.max(0, Math.sin(now * 5.2)) ** 3 : turn + (me.boosting ? 0.06 : 0);
    const { low, high } = ENGINES[carId] ?? ENGINES.falter;
    const hz = low + (high - low) * revs;
    const load = me.braking ? 0.35 : now < road.shift ? 0.3 : 1;
    to(road.own.main.frequency, hz, 0.035);
    to(road.own.half.frequency, hz / 2, 0.035);
    to(road.own.filter.frequency, (260 + 1500 * revs ** 1.4) * (0.45 + 0.55 * load) * (me.boosting ? 1.35 : 1));
    to(road.own.out.gain, (0.15 + 0.12 * revs) * (0.55 + 0.45 * load));

    const pace = clamp(me.speed / 80, 0, 1.1);
    to(road.wind.out.gain, 0.34 * pace ** 2.2 * (1 - 0.35 * me.draft));
    to(road.wind.filter.frequency, 300 + 900 * pace);
    const slide = clamp((Math.abs(me.slip) - 0.08) * 3, 0, 1) * clamp(me.speed / 20, 0, 1);
    const brake = me.braking && me.speed > 12 ? 0.35 : 0;
    const grip = rain ? 0.45 : 1;
    to(road.squeal.out.gain, Math.max(slide, brake) * 0.62 * grip);
    to(road.squeal.filter.frequency, 900 + 260 * slide + 60 * Math.sin(now * 23), 0.03);
    to(road.rub.out.gain, Math.max(slide, brake) * 0.3 * grip);
    to(road.wet.out.gain, (rain ? 0.13 : 0.02) * clamp(pace * 1.4, 0, 1) + (rain ? 0.025 : 0));
    to(road.scrape.out.gain, me.scrape ? 0.42 * clamp(me.speed / 30, 0.2, 1) : 0, 0.02);
    to(road.jet.out.gain, me.boosting ? 0.4 : 0, 0.08);
    to(road.jet.filter.frequency, 700 + 1500 * pace, 0.1);

    // Die nächsten Gegner: Seite, Abstand, Tonhöhe je nach Annäherung
    const [s, c] = [Math.sin(me.dir), Math.cos(me.dir)];
    const near = run.cars.slice(1)
      .map((car) => ({ car, dx: car.x - me.x, dz: car.z - me.z }))
      .map((r) => ({ ...r, far: Math.hypot(r.dx, r.dz) })).sort((a, b) => a.far - b.far);
    road.rivals.forEach((part, i) => {
      const rival = near[i];
      const level = rival ? clamp(1 - rival.far / HEARD, 0, 1) ** 1.6 : 0;
      to(part.out.gain, level * 0.15, 0.08);
      if (!level) return;
      const { car, dx, dz, far } = rival;
      const engine = ENGINES[car.carId] ?? ENGINES.falter;
      const ahead = (dx * s + dz * c) / Math.max(1, far);
      const doppler = clamp(1 - ((car.speed - me.speed) * ahead) / 340, 0.8, 1.25);
      const rate = (engine.low + (engine.high - engine.low) * (waiting ? 0.18 + 0.1 * Math.max(0, Math.sin(now * 4 + i * 2)) : gearOf(car.speed).turn)) * doppler;
      to(part.main.frequency, rate, 0.05);
      to(part.half.frequency, rate / 2, 0.05);
      to(part.filter.frequency, 900);
      // Links ist +x bei Richtung 0, also dx * c - dz * s > 0
      if (part.pan) to(part.pan.pan, clamp(-(dx * c - dz * s) / 9, -0.85, 0.85), 0.08);
    });
  }

  function handle(events, run = null) {
    const me = run?.cars[0];
    for (const e of events) {
      if (e.car !== PLAYER) {
        // Gegner untereinander: nur in der Nähe
        if (!me || (e.type !== 'bump' && e.type !== 'hit') || e.other === PLAYER) {
          if (e.type === 'bump' && e.other === PLAYER) play('bump', clamp(e.speed / 9, 0.3, 1));
          continue;
        }
        const car = run.cars.find(({ id }) => id === e.car);
        const far = car ? Math.hypot(car.x - me.x, car.z - me.z) : Infinity;
        if (far < 40) play(e.type, 0.35 * (1 - far / 40));
      } else if (e.type === 'count') play('count');
      else if (e.type === 'go') play('go');
      else if (e.type === 'lap') play(e.best === e.time && e.lap > 1 ? 'record' : 'lap');
      else if (e.type === 'place') play(e.place < (road?.place ?? 8) ? 'up' : 'down');
      else if (e.type === 'hit') play('hit', clamp(e.speed / 14, 0.25, 1));
      else if (e.type === 'bump') play('bump', clamp(e.speed / 9, 0.3, 1));
      else if (e.type === 'turbo') play(e.on ? 'turbo' : 'valve');
      else if (e.type === 'draft' && e.on) play('draft');
      else if (e.type === 'wrongWay' && e.on) play('wrong');
      else if (e.type === 'finish') play(e.place <= 3 ? 'win' : 'over');
      if (e.type === 'place' && e.car === PLAYER && road) road.place = e.place;
    }
  }

  // --- Musik ---------------------------------------------------------------------------------------

  const marks = (text) => text.split(' ').filter((mark) => mark !== '|');

  /** Zerlegt ein Lied einmal in schnelle Listen. */
  function parse({ tempo, chords, lead, form, ...patterns }) {
    const notes = marks(lead);
    return {
      beat: 15 / tempo, form: form.map((part) => new Set(part.split(' '))),
      chords: chords.map((chord) => chord.split(' ').map(pitch)),
      patterns: Object.fromEntries(Object.entries(patterns).map(([id, text]) => [id, marks(text)])),
      lead: notes.map((mark, i) => {
        if (mark === '.' || mark === '-') return null;
        let length = 1;
        while (notes[i + length] === '-') length += 1;
        return { hz: pitch(mark), length };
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
    song = { name, ...parse(SONGS[name]), step: 0, next: context.currentTime + 0.08, playing: new Set() };
    echo.delayTime.value = song.beat * 3;
    timer = setInterval(plan, 100);
    plan();
  }

  function plan() {
    if (!song || context.state !== 'running') return;
    // Nach einer langen Drossel des Tabs nicht alles nachholen
    if (song.next < context.currentTime) song.next = context.currentTime + 0.05;
    for (; song.next < context.currentTime + AHEAD; song.step += 1, song.next += song.beat) playStep(song.step, song.next);
  }

  function playStep(step, at) {
    const { chords, patterns, lead, form, beat } = song;
    const bar = Math.floor(step / 16);
    const round = Math.floor(bar / chords.length);
    // Nach dem ersten Durchlauf ohne den leisen Anfang
    const part = round < form.length ? form[round] : form[1 + ((round - form.length) % (form.length - 1))];
    const chord = chords[bar % chords.length];
    const now = (id) => (part.has(id) ? patterns[id][step % 16] : '.');
    const add = (...args) => {
      const source = voice(tune, ...args);
      const { playing } = song;
      playing.add(source);
      source.addEventListener('ended', () => playing.delete(source));
    };
    if (now('kick') === 'x') add('sine', at, 0.16, 150, 44, 0.85);
    if (now('snare') === 'x') {
      add('noise', at, 0.13, 6800, 1800, 0.36);
      add('triangle', at, 0.08, 230, 140, 0.35);
    }
    if (now('hat') === 'x') add('noise', at, 0.035, 8500, 8500, step % 4 === 2 ? 0.13 : 0.08);
    const bass = now('bass');
    if (bass !== '.') {
      let root = chord[0];
      while (root > 90) root /= 2;
      const hz = root * { r: 1, o: 2, q: 1.5 }[bass];
      add('sawtooth', at, beat * 1.5, hz, hz, 0.4, { cutoff: 620 });
      add('sine', at, beat * 1.5, hz, hz, 0.3);
    }
    const run = now('arp');
    if (run !== '.') {
      const hz = run === '3' ? chord[0] * 4 : chord[Number(run)] * 2;
      add('square', at, beat * 1.1, hz, hz, 0.075, { cutoff: 2600, send: echo });
    }
    if (part.has('pad') && step % 16 === 0) {
      for (const hz of chord) for (const off of [0.996, 1.004]) add('sawtooth', at, beat * 15.5, hz * off, hz * off, 0.06, { cutoff: 1500, attack: 0.25 });
    }
    const note = part.has('lead') ? lead[step % lead.length] : null;
    if (note) for (const off of [0.997, 1.003]) add('sawtooth', at, note.length * beat * 0.95, note.hz * off, note.hz * off, 0.1, { cutoff: 3400, attack: 0.025, send: echo });
  }

  /** Gleicht an, was laufen soll. */
  function refresh() {
    const name = context && enabled.music && Object.hasOwn(SONGS, wanted ?? '') ? wanted : null;
    if (song?.name === name) return;
    if (song) stop();
    if (name) start(name);
  }

  return {
    unlock, play, handle, drive, park,
    music(name) {
      wanted = name;
      refresh();
    },
    set({ sound = enabled.sound, music = enabled.music }) {
      Object.assign(enabled, { sound, music });
      if (effects) effects.gain.value = sound ? VOLUME : 0;
      if (tune) tune.gain.value = music ? MUSIC : 0;
      if (!sound) park();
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
