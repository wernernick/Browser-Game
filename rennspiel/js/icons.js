// Rennspiel – Zeichen für die Oberfläche: gefüllte, schräg gestellte Formen in 24 × 24,
// selbst gezeichnet, dazu der Streckenplan als Linie.
//
//   iconSvg(name)        SVG-Text in der Schriftfarbe      fillIcons(root)  füllt alle [data-icon]
//   trackPath(track)     { path, box } für <svg viewBox>, Start unten nach oben gedreht wie im Rennen

const PATHS = {
  cup: 'M7 3h11l-.6 6.2q-.5 4.3-4.4 5l-.5 3.3h3.2l-.4 3H6.8l.4-3h2.7l.5-3.3Q6.3 13.5 6.4 9zM18.7 4.8h3q-.2 5-4 5.8zM5.8 4.8H2.9q.2 5 3.4 5.8z',
  flag: 'M6.2 2.5L3 21.5h2.4l1.3-7.8h3.8l.7-3.8h3.9l-.7 3.8h3.9l1.6-9.6h-3.8l-.6 3.4h-3.9l.6-3.4H8.5l.3-1.6z',
  watch: 'M10.5 1.5h5l-.4 2.3h-1.2l-.2 1.3a8.6 8.6 0 1 1-2.8 0l.3-1.3H10zM12.2 8l-1 6.4 4.4 2.2.9-1.7-3-1.5.8-5.4z',
  car: 'M2 14.2l1.2-3.4 4.4-1 3.1-3.6q.5-.6 1.4-.6h4.4q1 0 1.6.8l2 3 1.6.9.6 4.4-1.7.4a2.8 2.8 0 0 1-5.6.3H9a2.8 2.8 0 0 1-5.6-.2zM9.6 9.6h3.5l.5-2.2h-1.5zM14.8 9.6h3.4l-1.4-2.2h-1.5z',
  paint: 'M5 3h13l-.6 4.6H4.4zM19.3 4h2.4l-1.2 7.3-7.8 1.7-.4 2.4h1.5L12.7 22H9.6l1.1-6.6h1l.7-4.1 7-1.6z',
  spoiler: 'M3 5h17.5l-.6 3.4-2.3-.4-.7 4.2h-2.8l.7-4.2H8.5l-.7 4.2H5l.7-4.4-3.2.5zM4 14.2h15.5q1.6 3 1 5.8H2.6q-.2-3 1.4-5.8zM5 16v2h3.4v-2zM15 16v2h3.4v-2z',
  rims: 'M12 2.5a9.5 9.5 0 1 0 .01 0zM12 5a7 7 0 1 1-.01 0zM11 6.2h2l.6 4 3.8-1.6.9 1.8-3.3 2.4 2.5 3.2-1.5 1.4-3.4-2.3-1.2 3.9h-1.6l-.6-4.2-3.7 1.5-.9-1.7 3.4-2.4-2.5-3.2 1.5-1.4L10 9.9z',
  tint: 'M3 17.5L8.7 6.5Q9.3 5.5 10.5 5.5H20L21.5 17.5zM10.6 8L6.8 15.5H13L14.5 8zM16.8 8L15.3 15.5H18.9L18 8z',
  kit: 'M1.5 13.5l1.3-3.3 4-.9 3-3.3q.6-.6 1.5-.6h4.2q1 0 1.6.8l1.8 2.7 2.6.9.9 3.7H20a3.6 3.6 0 0 0-7 0h-1.5a3.6 3.6 0 0 0-7 0zM3 18.5h18.5l-.5 2.2H2.5zM8 12.5a2.2 2.2 0 1 0 .01 0zM16.5 12.5a2.2 2.2 0 1 0 .01 0z',
  hood: 'M7 3h10.5L22 20.5H2zM8.3 7l-.6 2.5h9.2L16.2 7zM7.2 11.5L6.6 14h11.6l-.7-2.5zM6 16l-.6 2.5h14.2L18.9 16z',
  exhaust: 'M7.5 7a5.2 5.2 0 1 0 .01 0zM7.5 9.5a2.7 2.7 0 1 1-.01 0zM17 7a5.2 5.2 0 1 0 .01 0zM17 9.5a2.7 2.7 0 1 1-.01 0z',
  stance: 'M10.3 2h3.8v5.5h3.4L12 13.5 6.7 7.5h3.6zM2.5 15.5h19.5l-.5 2.3H2zM2 19.5h19.3l-.4 2.2H1.5z',
  stripes: 'M8.5 2.5h3L8 21.5H3.5zM13.3 2.5h3l1.2 19H13z',
  neon: 'M4 6.5q.4-2 2.5-2h11.5q2 0 2.4 2l.8 5H3.2zM2.5 13.5h19.5l-.4 2.3H2.2zM5 17.5h2L6 21.5H3.5zM11 17.5h2.2v4h-2.4zM17 17.5h2l1.8 4h-2.5z',
  tune: 'M15.8 2.3q3.3-.5 5.4 1.8l-3.7 1.6-.2 2 1.6 1.3 3.7-1.5q-.2 3.3-3.3 4.6-1.7.6-3.4.2L7.6 20.8q-1.6 1.7-3.5.3-1.8-1.8-.2-3.5l8.4-8.4q-.5-1.7.2-3.5 1-2.6 3.3-3.4z',
  star: 'M12.8 2l2.2 6 6.4.4-5.1 4 1.5 6.3-5.4-3.5-5.7 3.3 1.7-6.2L3.8 8l6.3-.2z',
  gear: 'M10 2h5l-.3 2.8 1.7 1 2.6-1.2 2.2 4.2-2.4 1.6v2l2 1.8-3 3.8-2.4-1.4-1.9.8L13 20H8.2l.2-2.7-1.7-1.1-2.7 1-2-4.2 2.4-1.5.1-2-2-1.9L5.3 4l2.5 1.5 1.8-.7zM12 8.3a3 3 0 1 0 .01 0z',
  help: 'M8.3 8.8q.3-6 6.2-5.8 5 .3 4.7 4.5-.3 2.8-3.4 4.3-1.7.8-1.9 2.7H10.4q.1-3.3 3-4.9 2-1 2-2.3 0-1.2-1.5-1.2-1.9 0-2.2 2.7zM10 16.7h3.7L13.2 20.5H9.5z',
  games: 'M5 3.5h6.5l-1 7H4zM14 3.5h6.5l-1 7H13zM3.7 13h6.5l-1 7H2.7zM12.7 13h6.5l-1 7h-6.5z',
  back: 'M13.5 3.5h4.6L11.6 11H21l-.5 3.5h-9.6l4.5 6.5h-4.8L4 12.7z',
  prev: 'M14.5 3.5h4.2L11 12l5 8.5h-4.2L5.5 12z',
  next: 'M9.5 20.5H5.3L13 12 8 3.5h4.2L18.5 12z',
  play: 'M7.5 3l13 9L5 21z',
  pause: 'M7 4h4.3L9 20H4.7zM15 4h4.3L17 20h-4.3z',
  restart: 'M13 3.5q4.5 0 7 3l1.7-1.7-1 7.2h-7l2.3-2.3Q15 8 12.7 8 9 8.2 8.3 12q-.2 4 3.7 4.3 2.3 0 4-2l3 2.4Q16 21 11.5 20.7 3.5 20 3.8 12 5 4 13 3.5z',
  close: 'M6.5 4h4.4l1.9 4.8L16 4h4.5l-5.7 8 3.7 8h-4.4L12 15l-3.5 5H4l6-8.3z',
  lock: 'M7 10l.5-3q.8-4.8 5.5-4.8T17.3 7l-.5 3h1.7L17 21H4.5L6 10zM10.3 10h3.8l.5-3q.2-1.8-1.7-1.8-1.8 0-2.1 1.8z',
  check: 'M18.5 4H22.7L11 20H7.5L3 12.5h4.2l2.3 3.7z',
  coin: 'M13 3.5a8.5 8.5 0 1 0 .01 0zM9 8.5h8.3l-.4 2.3h-5l-.2 1.1h4.3l-.4 2.2h-4.3l-.6 3H8z',
  speed: 'M12.5 4Q22 4.5 22 14.5l-.7 3.5H3.2Q1 14 3.5 9.5 6.5 4.3 12.5 4zM17 7.5l-5.5 5a2 2 0 1 0 2 2.7z',
  bolt: 'M14.5 2L4.5 13.5h5.8L8 22 19.5 9.5h-6z',
  grip: 'M8.5 3h9.3l-2.6 18H6zM10.7 5.5l-.3 2.5 4.4 1.5.3-2.3zM10 11l-.4 2.5 4.4 1.5.4-2.3zM9.2 16.2l-.2 2 3 1 .3-2z',
  sun: 'M12 7.5a4.5 4.5 0 1 0 .01 0zM11 1.5h2.2L12.8 5h-1.4zM11 22.5h2.2L12.8 19h-1.4zM1.5 11v2.2L5 12.8v-1.4zM22.5 11v2.2L19 12.8v-1.4zM3.9 5.5l1.6-1.6L7.7 6.8l-1 1zM20.1 18.5l-1.6 1.6-2.2-2.9 1-1zM18.5 3.9l1.6 1.6-2.9 2.2-1-1zM5.5 20.1l-1.6-1.6 2.9-2.2 1 1z',
  moon: 'M15.5 2.5Q8 1.8 4.5 8 2 14.5 6.5 19 12 23 18 19.5q2-1.3 3-3.2-6.5 1.3-8.8-3.5Q10 7 15.5 2.5z',
  rain: 'M8 4.2q2.5-3 6-1.7 2.7 1 3 3.6 4 .2 4.3 3.6-.2 3.5-3.8 3.8H6.3Q2.5 13.3 2.7 9.7 3.3 6 7 6zM7 15.5h2.5L7.7 21H5.2zM12.3 15.5h2.5L13 21h-2.5zM17.6 15.5h2.5L18.3 21h-2.5z',
};

export const iconSvg = (name) =>
  `<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="${PATHS[name] ?? PATHS.star}"/></svg>`;

export function fillIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.dataset.drawn === el.dataset.icon) continue;
    el.innerHTML = iconSvg(el.dataset.icon);
    el.dataset.drawn = el.dataset.icon;
  }
}

export const LIGHT_ICONS = { evening: 'sun', night: 'moon', rain: 'rain' };

export function trackPath(track, border = 45) {
  const xs = track.samples.map((p) => -p.x);
  const zs = track.samples.map((p) => -p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map(Math.round);
  return {
    box: `${x0 - border} ${z0 - border} ${x1 - x0 + 2 * border} ${z1 - z0 + 2 * border}`,
    size: Math.max(x1 - x0, z1 - z0) + 2 * border,
    path: `M${track.samples.filter((_, i) => i % 5 === 0).map((p) => `${Math.round(-p.x)} ${Math.round(-p.z)}`).join('L')}Z`,
  };
}
