// NODEFLOW // INFINITE – Zahlenformat und DOM-Hilfen für ui.js und casino-ui.js.

const UNITS = [[1e18, 'Trio'], [1e15, 'Brd'], [1e12, 'Bio'], [1e9, 'Mrd'], [1e6, 'Mio']];
const whole = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
export const decimal = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });

export function formatNumber(value) {
  if (value >= 1e21) return value.toExponential(2).replace('.', ',').replace('+', '');
  for (const [size, unit] of UNITS) {
    if (value >= size) return `${decimal.format(Math.floor(value / size * 100) / 100)} ${unit}`;
  }
  return whole.format(Math.floor(value));
}

export const $ = (id) => document.getElementById(id);

export function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

export function create(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function button(className, text) {
  const el = create('button', className, text);
  el.type = 'button';
  return el;
}
