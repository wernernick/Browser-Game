// Colonia Aurelia – kurze, selbst erzeugte Klänge (WebAudio, keine Dateien).
//
//   const sound = createSound(state.prefs.sound)
//   sound.play('build' | 'demolish' | 'undo' | 'upgrade' | 'good' | 'bad' | 'victory'
//     | 'alarm' (es brennt) | 'extinguish' (gelöscht) | 'collapse' (abgebrannt, eingestürzt)
//     | 'crack' (Risse) | 'sick' (Seuche) | 'theft' (Diebstahl) | 'horn' (Überfall naht)
//     | 'battle-won' | 'battle-lost' | 'rank' (Aufstieg der Stadt) | 'stage' (Bauabschnitt fertig))
//   sound.setEnabled(on)     im Klick auf den Tonknopf aufrufen, dann klingt es sofort
//
// Der Audio-Teil des Browsers wird erst bei der ersten Berührung angelegt (iPhone
// verlangt das) und nie, solange der Ton aus ist. play() davor verpufft ohne Fehler.

const GAP = 0.07;                // Mindestabstand gleicher Klänge in Sekunden
const VOLUME = 0.35;

/** Töne: [Beginn, Dauer, Frequenz, Zielfrequenz, Wellenform, Lautstärke]. Rauschen: 'noise'. */
const SOUNDS = Object.freeze({
  build: [[0, 0.09, 190, 90, 'triangle', 0.9], [0, 0.05, 1400, 700, 'noise', 0.35], [0.1, 0.08, 240, 120, 'triangle', 0.6]],
  demolish: [[0, 0.32, 900, 160, 'noise', 0.8], [0, 0.2, 120, 50, 'triangle', 0.8]],
  undo: [[0, 0.09, 520, 390, 'sine', 0.5], [0.08, 0.12, 390, 300, 'sine', 0.5]],
  upgrade: [[0, 0.22, 659, 659, 'sine', 0.4], [0.09, 0.32, 988, 988, 'sine', 0.35]],
  good: [[0, 0.2, 523, 523, 'triangle', 0.45], [0.12, 0.2, 659, 659, 'triangle', 0.45], [0.24, 0.4, 784, 784, 'triangle', 0.45]],
  bad: [[0, 0.3, 233, 220, 'sawtooth', 0.22], [0.26, 0.5, 175, 165, 'sawtooth', 0.22]],
  // Vier schnelle Schläge einer Feuerglocke: Grundton und zwei unreine Obertöne
  alarm: [0, 0.17, 0.34, 0.51].flatMap((at) => [
    [at, 0.34, 740, 735, 'triangle', 0.4], [at, 0.2, 1776, 1770, 'sine', 0.16], [at, 0.1, 3034, 3030, 'sine', 0.09],
  ]),
  extinguish: [[0, 0.45, 6500, 500, 'noise', 0.55], [0.12, 0.42, 3200, 300, 'noise', 0.35], [0.34, 0.3, 523, 784, 'sine', 0.28]],
  collapse: [[0, 0.45, 1300, 90, 'noise', 0.8], [0, 0.4, 95, 38, 'triangle', 0.9], [0.16, 0.4, 700, 80, 'noise', 0.6], [0.24, 0.3, 70, 34, 'triangle', 0.7]],
  // Knacken im Gemäuer, dann rieselt es
  crack: [[0, 0.06, 2600, 500, 'noise', 0.8], [0.09, 0.05, 1900, 400, 'noise', 0.6], [0.05, 0.16, 150, 60, 'triangle', 0.7], [0.2, 0.4, 5200, 1800, 'noise', 0.2]],
  sick: [[0, 0.4, 330, 294, 'triangle', 0.35], [0.32, 0.4, 311, 262, 'triangle', 0.32], [0.64, 0.6, 247, 220, 'triangle', 0.32]],
  // Huschende Schritte und klimpernde Münzen
  theft: [
    ...[0, 0.11, 0.22].map((at) => [at, 0.05, 700, 200, 'noise', 0.4]),
    [0.34, 0.12, 2637, 2620, 'sine', 0.22], [0.41, 0.14, 3136, 3110, 'sine', 0.2], [0.5, 0.2, 2349, 2330, 'sine', 0.18],
  ],
  // Zwei Rufe eines Signalhorns: Grundton und Quinte
  horn: [0, 0.62].flatMap((at) => [
    [at, 0.2, 196, 220, 'sawtooth', 0.2], [at + 0.16, 0.42, 294, 292, 'sawtooth', 0.24], [at + 0.16, 0.42, 147, 146, 'triangle', 0.4],
  ]),
  'battle-won': [
    ...[0, 0.13, 0.24].flatMap((at) => [[at, 0.09, 2093, 1980, 'triangle', 0.24], [at, 0.05, 4200, 1500, 'noise', 0.3]]),
    [0.42, 0.16, 392, 392, 'sawtooth', 0.2], [0.58, 0.16, 523, 523, 'sawtooth', 0.2], [0.74, 0.55, 659, 659, 'sawtooth', 0.22], [0.74, 0.55, 392, 392, 'triangle', 0.32],
  ],
  'battle-lost': [
    ...[0, 0.13].flatMap((at) => [[at, 0.09, 1976, 1800, 'triangle', 0.24], [at, 0.05, 4200, 1500, 'noise', 0.3]]),
    [0.28, 0.45, 1300, 90, 'noise', 0.7], [0.3, 0.4, 95, 40, 'triangle', 0.8], [0.6, 0.4, 247, 233, 'sawtooth', 0.2], [0.92, 0.6, 185, 165, 'sawtooth', 0.2],
  ],
  rank: [[0, 0.16, 523, 523, 'sawtooth', 0.18], [0.16, 0.1, 523, 523, 'sawtooth', 0.18], [0.27, 0.1, 659, 659, 'sawtooth', 0.18], [0.38, 0.6, 784, 784, 'sawtooth', 0.22], [0.38, 0.6, 1047, 1047, 'sine', 0.25]],
  stage: [[0, 0.07, 1500, 700, 'triangle', 0.4], [0.16, 0.07, 1500, 700, 'triangle', 0.4], [0.32, 0.07, 1500, 700, 'triangle', 0.4], [0.46, 0.3, 523, 523, 'triangle', 0.4], [0.58, 0.45, 784, 784, 'triangle', 0.4]],
  victory: [
    [0, 0.18, 392, 392, 'sawtooth', 0.2], [0.18, 0.18, 523, 523, 'sawtooth', 0.2],
    [0.36, 0.18, 659, 659, 'sawtooth', 0.2], [0.54, 0.7, 784, 784, 'sawtooth', 0.22],
    [0.54, 0.7, 523, 523, 'triangle', 0.35],
  ],
});

export function createSound(enabled = true, root = document) {
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  let context = null;
  let output = null;
  let hiss = null;
  const last = new Map();

  function start() {
    if (!enabled || !Context) return;
    try {
      if (!context) {
        // Achtet auf den Stummschalter am iPhone und unterbricht laufende Musik nicht.
        if (navigator.audioSession) navigator.audioSession.type = 'ambient';
        context = new Context();
        output = context.createGain();
        output.gain.value = VOLUME;
        output.connect(context.destination);
        hiss = context.createBuffer(1, Math.ceil(context.sampleRate * 0.5), context.sampleRate);
        const data = hiss.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      // Nach Anrufen oder App-Wechsel hält iOS den Ton an.
      if (context.state !== 'running') context.resume()?.catch(() => {});
    } catch {
      context = null;              // ohne Ton weiterspielen
    }
  }
  for (const type of ['pointerup', 'click', 'keydown']) root.addEventListener(type, start, { capture: true, passive: true });

  function note(at, [offset, length, from, to, wave, volume]) {
    const begin = at + offset;
    const end = begin + length;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, begin);
    gain.gain.exponentialRampToValueAtTime(volume, begin + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(output);
    let source;
    if (wave === 'noise') {
      source = context.createBufferSource();
      source.buffer = hiss;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(from, begin);
      filter.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(filter);
      filter.connect(gain);
    } else {
      source = context.createOscillator();
      source.type = wave;
      source.frequency.setValueAtTime(from, begin);
      source.frequency.exponentialRampToValueAtTime(to, end);
      source.connect(gain);
    }
    source.start(begin);
    source.stop(end + 0.02);
  }

  return {
    get enabled() { return enabled; },
    setEnabled(on) {
      enabled = Boolean(on);
      if (enabled) start();
      else if (context) context.suspend()?.catch(() => {});   // auch laufende Klänge verstummen
    },
    play(name) {
      if (!enabled || !context || context.state !== 'running' || !Object.hasOwn(SOUNDS, name)) return;
      const now = context.currentTime;
      if (now - (last.get(name) ?? -1) < GAP) return;
      last.set(name, now);
      for (const part of SOUNDS[name]) note(now, part);
    },
  };
}
