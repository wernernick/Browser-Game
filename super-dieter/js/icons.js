// Super Dieter – Pixelsymbole für die Oberfläche, als SVG mit scharfen Kanten.
//
//   setIcon(el, name)      füllt ein Element mit einem Symbol
//   fillIcons(root)        füllt alle [data-icon] darunter, auch nach dem Umbau von Listen
// Einfarbige Symbole nehmen die Schriftfarbe an, bunte (radish, gnome, heart …) kommen
// aus sprites.js, 'dieter-wall' ist Dieter in dieser Haltung. 'throw' und 'lift' zeigen einen Kürbis mit
// Pfeil, 'water' die Gießkanne: das Zeichen der Aktionstaste, siehe canAct. 'hat-straw' usw. zeigt die Mütze auf Dieters Kopf.

import { ART, HAT_ART, HAT_LIFT, POSE, pixelSvg } from './sprites.js';

const lines = (text) => text.trim().split('\n').map((line) => line.trim());

const PLAIN = {
  left: `
    ......kk....
    .....kkk....
    ....kkkk....
    ...kkkkk....
    ..kkkkkkkkkk
    .kkkkkkkkkkk
    .kkkkkkkkkkk
    ..kkkkkkkkkk
    ...kkkkk....
    ....kkkk....
    .....kkk....
    ......kk....`,
  jump: `
    .....kk.....
    ....kkkk....
    ...kkkkkk...
    ..kkkkkkkk..
    .kkkkkkkkkk.
    kkkkkkkkkkkk
    ....kkkk....
    ....kkkk....
    ....kkkk....
    ............
    .kkkkkkkkkk.
    .kkkkkkkkkk.`,
  pause: `
    ............
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    ............`,
  play: `
    ..kk........
    ..kkkk......
    ..kkkkkk....
    ..kkkkkkkk..
    ..kkkkkkkkk.
    ..kkkkkkkkkk
    ..kkkkkkkkkk
    ..kkkkkkkkk.
    ..kkkkkkkk..
    ..kkkkkk....
    ..kkkk......
    ..kk........`,
  restart: `
    ....kkkkk.k.
    ..kkkkkkkkk.
    .kkk....kkk.
    .kk....kkkk.
    kkk.........
    kk..........
    kk........kk
    kkk......kkk
    .kk......kk.
    .kkk....kkk.
    ..kkkkkkkk..
    ....kkkk....`,
  games: `
    ............
    ............
    ..kkkkkkkk..
    .kkkkkkkkkk.
    kkk.kkkk.kkk
    kk...kkkkkkk
    kkk.kkk.kkkk
    kkkkkkkkkkkk
    kkkk....kkkk
    kkk......kkk
    .k........k.
    ............`,
  map: `
    .......kkkkk
    .......kkkkk
    .......kkkkk
    .......k....
    .......k....
    ..kk...k..k.
    .kkkk.kkkkkk
    kkkkkkkkkkkk
    kk.kkkkkk.kk
    kkkkkkkkkkkk
    kkkk.kkkkkkk
    kkkkkkkkkkkk`,
  gear: `
    ....kkkk....
    .kk.kkkk.kk.
    .kkkkkkkkkk.
    ..kkkkkkkk..
    kkkkk..kkkkk
    kkkk....kkkk
    kkkk....kkkk
    kkkkk..kkkkk
    ..kkkkkkkk..
    .kkkkkkkkkk.
    .kk.kkkk.kk.
    ....kkkk....`,
  close: `
    .kk......kk.
    kkkk....kkkk
    .kkkk..kkkk.
    ..kkkkkkkk..
    ...kkkkkk...
    ....kkkk....
    ....kkkk....
    ...kkkkkk...
    ..kkkkkkkk..
    .kkkk..kkkk.
    kkkk....kkkk
    .kk......kk.`,
  lock: `
    ....kkkk....
    ...kk..kk...
    ...k....k...
    ...k....k...
    .kkkkkkkkkk.
    .kkkkkkkkkk.
    .kkkk..kkkk.
    .kkkk..kkkk.
    .kkkkkkkkkk.
    .kkkkkkkkkk.
    ............`,
  check: `
    ..........kk
    .........kkk
    ........kkk.
    .......kkk..
    kk....kkk...
    kkk..kkk....
    .kkkkkk.....
    ..kkkk......
    ...kk.......`,
  clock: `
    ...kkkkkk...
    .kkk....kkk.
    .k...kk...k.
    kk...kk...kk
    k....kk....k
    k....kkkk..k
    k....kkkk..k
    kk........kk
    .k........k.
    .kkk....kkk.
    ...kkkkkk...`,
};

const mirror = (rows) => rows.map((row) => [...row].reverse().join(''));

/** Dieter mit Mütze, ohne pose nur der Kopf. */
function portrait(hat, pose = null) {
  const { colors, frames } = HAT_ART[hat];
  const body = pose ? ART.hero.frames[POSE[pose]] : ART.hero.frames[0].slice(0, 8);
  const rows = Array.from({ length: HAT_LIFT + body.length }, (_, y) => {
    const under = body[y - HAT_LIFT] ?? '.'.repeat(16);
    const over = frames[0][y] ?? '.'.repeat(16);
    // Großbuchstaben: Farben der Mütze, damit sie sich nicht mit Dieters mischen
    return [...under].map((c, x) => (over[x] === '.' ? c : over[x] === 'k' ? 'k' : over[x].toUpperCase())).join('');
  });
  const hatColors = Object.fromEntries(Object.entries(colors).map(([key, color]) => [key.toUpperCase(), color]));
  return pixelSvg(rows, { ...ART.hero.colors, ...hatColors });
}

/** Kürbis mit Pfeil: up darüber zum Aufheben, sonst daneben zum Werfen. */
function pumpkin(up) {
  const { colors, frames: [fruit] } = ART.pumpkin;
  const wide = fruit[0].length;
  const arrow = up ? ['..kk..', '.kkkk.', 'kkkkkk', '..kk..'] : ['..k...', '..kk..', 'kkkkkk', 'kkkkkk', '..kk..', '..k...'];
  const pad = (row, n) => '.'.repeat(Math.max(0, Math.floor(n))) + row + '.'.repeat(Math.max(0, Math.ceil(n)));
  if (up) return pixelSvg([...arrow.map((row) => pad(row, (wide - 6) / 2)), '.'.repeat(wide), ...fruit], colors);
  const top = Math.floor((fruit.length - arrow.length) / 2) + 1;
  return pixelSvg(fruit.map((row, y) => `${row}.${arrow[y - top] ?? '......'}`), colors);
}

const cache = new Map();

function svgOf(name) {
  if (name === 'right') return pixelSvg(mirror(lines(PLAIN.left)), { k: 'currentColor' });
  if (name === 'down') {
    const rows = lines(PLAIN.left);
    return pixelSvg(rows.map((_, x) => rows.map((row) => row[x]).join('')).reverse(), { k: 'currentColor' });
  }
  if (name === 'throw' || name === 'lift') return pumpkin(name === 'lift');
  if (name === 'water') return svgOf('can');
  if (PLAIN[name]) return pixelSvg(lines(PLAIN[name]), { k: 'currentColor' });
  if (name === 'heart-empty') return pixelSvg(ART.heart.frames[1], {});
  if (name.startsWith('hat-') && HAT_ART[name.slice(4)]) return portrait(name.slice(4));
  if (name.startsWith('dieter-')) return portrait('bobble', name.slice(7));
  return ART[name] ? pixelSvg(ART[name].frames[0], ART[name].colors) : '';
}

export function setIcon(el, name) {
  if (el.dataset.shown === name) return;
  if (!cache.has(name)) cache.set(name, svgOf(name));
  el.innerHTML = cache.get(name);
  el.dataset.icon = name;
  el.dataset.shown = name;
}

export function fillIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) setIcon(el, el.dataset.icon);
}
