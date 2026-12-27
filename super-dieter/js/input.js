// Super Dieter – Steuerung: Tasten auf dem Bildschirm und Tastatur.
//
//   const input = createInput(controls)      controls = #controls mit [data-key]
//   input.enabled = true | false             nur im Spiel; aus lässt alles los
//   input.read()                             { left, right, jump, action } für advance()
//   input.taken()                            nach mindestens einem Rechenschritt aufrufen
//   input.release()                          alles loslassen
//
// Mehrere Finger zählen gleichzeitig. Ein Finger bleibt bei dem Tastenpaar, auf dem er
// begonnen hat, und trifft dort immer die nächste Taste: So rutscht der Daumen von links
// nach rechts, und ein Sprung geht nicht verloren, wenn er etwas abdriftet. Ein ganz kurzer
// Tipp zwischen zwei Bildern zählt trotzdem (taken).

const NEAR = 24;                 // so weit neben der Taste trifft ein Finger noch (CSS-Pixel)
const DRIFT = 90;                // so weit darf er danach abdriften

const CODES = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'jump', ArrowUp: 'jump', KeyW: 'jump',
  KeyX: 'action', ShiftLeft: 'action', ShiftRight: 'action',
};

export function createInput(controls) {
  const keys = [...controls.querySelectorAll('[data-key]')];
  const fingers = new Map();     // pointerId -> { pad, key }
  const codes = new Set();       // gedrückte Tasten der Tastatur
  const fresh = new Set();       // gedrückt, aber noch in keinem Rechenschritt gesehen
  let held = new Set();
  let enabled = false;

  function update() {
    const now = new Set([...codes].map((code) => CODES[code]));
    for (const { key } of fingers.values()) if (key) now.add(key);
    for (const key of now) if (!held.has(key)) fresh.add(key);
    held = now;
    for (const el of keys) el.classList.toggle('is-down', now.has(el.dataset.key));
  }

  /** Nächste sichtbare Taste, höchstens reach Pixel entfernt; pad: nur dieses Paar. */
  function keyAt({ clientX, clientY }, reach, pad = null) {
    let best = null;
    let least = reach;
    for (const el of keys) {
      if (pad && el.parentElement !== pad) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      const dx = Math.max(box.left - clientX, clientX - box.right, 0);
      const dy = Math.max(box.top - clientY, clientY - box.bottom, 0);
      const distance = Math.hypot(dx, dy);
      if (distance <= least && (distance < least || !best)) {
        best = el;
        least = distance;
      }
    }
    return best;
  }

  function track(event) {
    const finger = fingers.get(event.pointerId);
    const el = keyAt(event, finger?.pad ? DRIFT : NEAR, finger?.pad);
    fingers.set(event.pointerId, { pad: finger?.pad ?? el?.parentElement ?? null, key: el?.dataset.key ?? null });
    update();
  }

  function release() {
    fingers.clear();
    codes.clear();
    update();
    fresh.clear();
  }

  addEventListener('pointerdown', (event) => {
    if (!enabled || event.button > 0 || event.target.closest?.('button')) return;
    // iOS meldet das Ende einer Berührung nicht immer: Ein erster Finger beginnt neu.
    if (event.isPrimary && event.pointerType === 'touch') fingers.clear();
    fingers.delete(event.pointerId);
    track(event);
  });
  addEventListener('pointermove', (event) => {
    if (fingers.has(event.pointerId)) track(event);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, (event) => {
      if (fingers.delete(event.pointerId)) update();
    });
  }
  addEventListener('keydown', (event) => {
    if (!enabled || !Object.hasOwn(CODES, event.code) || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (event.repeat) return;
    codes.add(event.code);
    update();
  });
  addEventListener('keyup', (event) => {
    if (codes.delete(event.code)) update();
  });
  addEventListener('blur', release);

  return {
    get enabled() { return enabled; },
    set enabled(value) {
      enabled = value;
      release();
    },
    release,
    read() {
      const down = (key) => held.has(key) || fresh.has(key);
      return { left: down('left'), right: down('right'), jump: down('jump'), action: down('action') };
    },
    taken() { fresh.clear(); },
  };
}
