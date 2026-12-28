// Super Dieter – Steuerung: Tasten auf dem Bildschirm und Tastatur.
//
//   const input = createInput(controls, { onPad })   controls = #controls mit [data-key]
//       onPad(null | { x, y, dx, dy })       beim Wischen: movePad() aus screens.js
//   input.enabled = true | false             nur im Spiel; aus lässt alles los
//   input.read()                             { left, right, down, jump, action } für advance()
//   input.taken()                            nach mindestens einem Rechenschritt aufrufen
//   input.release()                          alles loslassen
//
// Mehrere Finger zählen gleichzeitig. Ein Finger bleibt bei dem Tastenpaar, auf dem er
// begonnen hat, und trifft dort immer die nächste Taste: So rutscht der Daumen von links
// nach rechts, und ein Sprung geht nicht verloren, wenn er etwas abdriftet. Ein ganz kurzer
// Tipp zwischen zwei Bildern zählt trotzdem (taken).
// „Runter“ liegt unter links und rechts. Damit es beim Laufen nie von selbst auslöst, zählt es
// für einen rutschenden Finger erst ein Stück innerhalb der Taste.
//
// Wischen (#controls.is-slide): Der erste Finger auf der Laufseite setzt das Pad. Seine Mitte folgt
// dem Finger, wenn er weit ausschlägt, und wandert senkrecht langsam mit: „Runter“ ist deshalb nur
// ein kräftiger Zug, kein Abdriften beim Laufen.

const NEAR = 24;                 // so weit neben der Taste trifft ein Finger noch (CSS-Pixel)
const DRIFT = 90;                // so weit darf er danach abdriften
const DOWN_INSET = 8;            // so tief in „runter“ muss ein rutschender Finger sein
const DOWN_ASIDE = 12;           // daneben gehen links und rechts um so viel vor

// Wischen, Anteile des Ausschlags (REACH × Größe des Pads)
const REACH = 0.32;
const RUN = 0.28;                // ab hier läuft Dieter
const FOLLOW = 0.7;              // weiter weg zieht der Finger die Mitte mit
const PULL = 0.8;                // so weit nach unten ist „runter“ …
const PULL_END = 0.45;           // … und bis hierhin bleibt es
const SETTLE = { up: 1.5, down: 0.5 };   // Sekunden, in denen die Mitte senkrecht nachkommt

const CODES = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'jump', ArrowUp: 'jump', KeyW: 'jump',
  ArrowDown: 'down', KeyS: 'down',
  KeyX: 'action', ShiftLeft: 'action', ShiftRight: 'action',
};

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function createInput(controls, { onPad = () => {} } = {}) {
  const keys = [...controls.querySelectorAll('[data-key]')];
  const movePart = controls.querySelector('.pad-move');
  const fingers = new Map();     // pointerId -> { pad, keys: [Name] } oder beim Wischen { slide, keys }
  const codes = new Set();       // gedrückte Tasten der Tastatur
  const fresh = new Set();       // gedrückt, aber noch in keinem Rechenschritt gesehen
  let held = new Set();
  let enabled = false;

  function update() {
    const now = new Set([...codes].map((code) => CODES[code]));
    for (const { keys: pressed } of fingers.values()) for (const key of pressed) now.add(key);
    for (const key of now) if (!held.has(key)) fresh.add(key);
    held = now;
    for (const el of keys) el.classList.toggle('is-down', now.has(el.dataset.key));
  }

  /** Nächste Taste; ein liegender Finger (finger) bleibt bei seinem Paar und kommt weiter. */
  function keyAt({ clientX, clientY }, finger) {
    let best = null;
    let least = finger?.pad ? DRIFT : NEAR;
    for (const el of keys) {
      if (finger?.pad && el.parentElement !== finger.pad) continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0) continue;               // beim Wischen gibt es keine Lauftasten
      const dx = Math.max(box.left - clientX, clientX - box.right, 0);
      const dy = Math.max(box.top - clientY, clientY - box.bottom, 0);
      let distance = Math.hypot(dx, dy);
      const { key } = el.dataset;
      const mine = finger?.keys.includes(key);
      // Verschwindet die Aktionstaste unter dem Finger, soll daraus kein Sprung werden.
      if (getComputedStyle(el).visibility === 'hidden' && !(finger?.pad ? mine : distance === 0)) continue;
      if (key === 'down') {
        if (finger?.pad && !mine && (dx > 0 || clientY < box.top + DOWN_INSET)) continue;
        if (distance > 0) distance += DOWN_ASIDE;
      }
      if (distance <= least && (distance < least || !best)) {
        best = el;
        least = distance;
      }
    }
    return best;
  }

  /** Liegt der Punkt auf der Seite mit den Lauftasten? */
  function onMoveSide({ clientX }) {
    const { left, width } = controls.getBoundingClientRect();
    return (clientX < left + width / 2) !== controls.classList.contains('is-swapped');
  }

  function startSlide(event) {
    for (const [id, finger] of fingers) if (finger.slide) fingers.delete(id);
    const { clientX: x, clientY: y, timeStamp: time } = event;
    fingers.set(event.pointerId, { slide: { x, y, fingerY: y, time }, keys: [] });
    moveSlide(event);
  }

  function moveSlide({ pointerId, clientX, clientY, timeStamp }) {
    const finger = fingers.get(pointerId);
    const { slide } = finger;
    const reach = Math.max(1, movePart.offsetWidth * REACH);
    // Bis eben lag der Finger bei fingerY: So lange ist die Mitte dorthin gewandert.
    const gap = slide.fingerY - slide.y;
    slide.y += gap * (1 - Math.exp(-Math.max(0, timeStamp - slide.time) / 1000 / (gap < 0 ? SETTLE.up : SETTLE.down)));
    slide.x = clamp(slide.x, clientX - reach * FOLLOW, clientX + reach * FOLLOW);
    slide.fingerY = clientY;
    slide.time = timeStamp;
    const dx = (clientX - slide.x) / reach;
    const dy = (clientY - slide.y) / reach;
    const pressed = [];
    if (Math.abs(dx) >= RUN) pressed.push(dx < 0 ? 'left' : 'right');
    if (dy >= (finger.keys.includes('down') ? PULL_END : PULL)) pressed.push('down');
    finger.keys = pressed;
    const box = controls.getBoundingClientRect();
    onPad({ x: slide.x - box.left, y: slide.y - box.top, dx: clamp(dx, -1, 1), dy: clamp(dy, -1, 1) });
    update();
  }

  function track(event) {
    const finger = fingers.get(event.pointerId);
    if (finger?.slide) {
      moveSlide(event);
      return;
    }
    const el = keyAt(event, finger);
    fingers.set(event.pointerId, { pad: finger?.pad ?? el?.parentElement ?? null, keys: el ? [el.dataset.key] : [] });
    update();
  }

  function release() {
    fingers.clear();
    codes.clear();
    onPad(null);
    update();
    fresh.clear();
  }

  addEventListener('pointerdown', (event) => {
    if (!enabled || event.button > 0 || event.target.closest?.('button')) return;
    // iOS meldet das Ende einer Berührung nicht immer: Ein erster Finger beginnt neu.
    if (event.isPrimary && event.pointerType === 'touch') {
      fingers.clear();
      onPad(null);
    }
    fingers.delete(event.pointerId);
    if (controls.classList.contains('is-slide') && onMoveSide(event)) startSlide(event);
    else track(event);
  });
  addEventListener('pointermove', (event) => {
    if (fingers.has(event.pointerId)) track(event);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, (event) => {
      if (fingers.get(event.pointerId)?.slide) onPad(null);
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
      return { left: down('left'), right: down('right'), down: down('down'), jump: down('jump'), action: down('action') };
    },
    taken() { fresh.clear(); },
  };
}
