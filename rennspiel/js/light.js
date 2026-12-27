// Rennspiel – die drei Lichter als Zahlen für den Shader (linear, 1 = weiße Wand in der Sonne).
//
//   sun, color      Richtung zur Sonne (nachts zum Mond) und ihre Farbe
//   low, high, side Umgebungslicht von unten, von oben und von der Sonnenseite
//   haze            Dunst je Meter        gain    Belichtung
//   wet, pools      Nässe des Asphalts und Schwelle der Pfützen (kleiner = mehr)
//   lamps           Kraft der Laternen, Fenster und Schilder, dazu fahren alle mit Licht
//   street          Helligkeit der Häuser im Spiegelbild auf dem Lack
//   sky             0 Abend, 1 Nacht, 2 Regen; rain: fallende Tropfen

import { normalize } from './mesh.js';

export const LIGHT = {
  evening: {
    sun: normalize([-0.5, 0.42, 0.78]), color: [2.75, 1.78, 0.98],
    low: [0.315, 0.247, 0.189], high: [0.441, 0.473, 0.546], side: [0.3, 0.19, 0.09],
    haze: 0.0021, gain: 0.92, wet: 0.42, pools: 0.5, lamps: 0, street: 1, sky: 0, rain: 0,
  },
  night: {
    sun: normalize([0.42, 0.55, 0.72]), color: [0.2, 0.27, 0.42],
    low: [0.05, 0.043, 0.05], high: [0.055, 0.07, 0.12], side: [0.01, 0.014, 0.025],
    haze: 0.0019, gain: 1.15, wet: 0.5, pools: 0.52, lamps: 1, street: 0.22, sky: 1, rain: 0,
  },
  rain: {
    sun: normalize([-0.42, 0.72, 0.55]), color: [0.42, 0.43, 0.46],
    low: [0.19, 0.195, 0.21], high: [0.36, 0.4, 0.46], side: [0.03, 0.03, 0.035],
    haze: 0.0036, gain: 1, wet: 0.72, pools: 0.44, lamps: 0.6, street: 0.6, sky: 2, rain: 1,
  },
};
export const lightOf = (id) => LIGHT[id] ?? LIGHT.evening;
