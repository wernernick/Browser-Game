// Rennspiel – Eingabe während der Fahrt: linke und rechte Bildschirmhälfte lenken, die Tasten
// mit data-key="drift|turbo" liegen in beiden Ecken. Mehrere Finger gleichzeitig; dazu Tastatur.
//
//   const input = createInput(fläche)
//   input.enabled = true | false     nur im Rennen an; jeder Wechsel lässt alles los
//   input.read()                     { steer: -1 | 0 | 1, drift, turbo }
//   input.clear()                    alles loslassen (Pause, verlassene Seite)

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', ArrowDown: 'drift', KeyS: 'drift',
  ShiftLeft: 'turbo', ShiftRight: 'turbo', ArrowUp: 'turbo', KeyW: 'turbo',
};

export function createInput(area) {
  const fingers = new Map();        // pointerId -> 'left' | 'right' | 'drift' | 'turbo'
  const keys = new Set();           // gehaltene Tasten nach event.code
  const buttons = [...area.querySelectorAll('[data-key]')];
  let enabled = false;

  const active = (name) => [...keys].some((code) => KEYS[code] === name) || [...fingers.values()].includes(name);
  const show = () => buttons.forEach((b) => b.classList.toggle('is-down', active(b.dataset.key)));
  const half = (e) => (e.clientX < area.getBoundingClientRect().left + area.clientWidth / 2 ? 'left' : 'right');
  const isMenu = (e) => Boolean(e.target.closest('[data-action]'));

  function clear() {
    fingers.clear();
    keys.clear();
    show();
  }

  area.addEventListener('pointerdown', (e) => {
    if (!enabled || (e.pointerType === 'mouse' && e.button !== 0) || isMenu(e)) return;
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
  area.addEventListener('touchstart', (e) => { if (!isMenu(e) && e.cancelable) e.preventDefault(); }, { passive: false });

  addEventListener('keydown', (e) => {
    if (!enabled || !Object.hasOwn(KEYS, e.code) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('button, a')) return;
    e.preventDefault();
    keys.add(e.code);
    show();
  });
  addEventListener('keyup', (e) => { if (keys.delete(e.code)) show(); });

  return {
    clear,
    read: () => ({ steer: Number(active('right')) - Number(active('left')), drift: active('drift'), turbo: active('turbo') }),
    get enabled() { return enabled; },
    set enabled(on) {
      enabled = on;
      clear();
    },
  };
}
