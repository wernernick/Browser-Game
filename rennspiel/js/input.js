// Rennspiel (Prototyp) – Eingabe: linke und rechte Bildschirmhälfte lenken, die Tasten mit
// data-key="drift|turbo" liegen in beiden Ecken. Mehrere Finger gleichzeitig; dazu Tastatur.
//
//   const input = createInput(fläche)   input.read() → { steer, drift, turbo }
//   input.clear()                       alles loslassen (Pause, Tab-Wechsel)

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', ArrowDown: 'drift', KeyS: 'drift', ShiftLeft: 'turbo', ShiftRight: 'turbo', ArrowUp: 'turbo', KeyW: 'turbo',
};

export function createInput(area) {
  const fingers = new Map();        // pointerId -> 'left' | 'right' | 'drift' | 'turbo'
  const keys = new Set();
  const buttons = [...area.querySelectorAll('[data-key]')];
  const active = (name) => keys.has(name) || [...fingers.values()].includes(name);
  const show = () => buttons.forEach((b) => b.classList.toggle('is-down', active(b.dataset.key)));
  const half = (e) => (e.clientX < area.getBoundingClientRect().left + area.clientWidth / 2 ? 'left' : 'right');

  area.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('button:not([data-key])')) return;
    e.preventDefault();
    // Der Finger bleibt bei dieser Fläche, auch wenn er über den Rand rutscht
    try { area.setPointerCapture(e.pointerId); } catch { /* Finger schon wieder weg */ }
    fingers.set(e.pointerId, e.target.closest('[data-key]')?.dataset.key ?? half(e));
    show();
  });
  area.addEventListener('pointermove', (e) => {
    const held = fingers.get(e.pointerId);
    if (held === 'left' || held === 'right') fingers.set(e.pointerId, half(e));
  });
  const release = (e) => { if (fingers.delete(e.pointerId)) show(); };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) area.addEventListener(type, release);
  // iOS: kein Vergrößern, Markieren oder Zurückwischen während der Fahrt
  area.addEventListener('touchstart', (e) => { if (!e.target.closest('button:not([data-key])')) e.preventDefault(); }, { passive: false });
  area.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    const name = KEYS[e.code];
    if (!name || e.target.closest?.('button, a')) return;
    e.preventDefault();
    keys.add(name);
    show();
  });
  window.addEventListener('keyup', (e) => { if (keys.delete(KEYS[e.code])) show(); });

  return {
    read: () => ({ steer: Number(active('right')) - Number(active('left')), drift: active('drift'), turbo: active('turbo') }),
    clear() { fingers.clear(); keys.clear(); show(); },
  };
}
