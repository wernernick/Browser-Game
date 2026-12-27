// Flipper – Steuerung: Finger auf dem Bildschirm und Tastatur.
//
//   const input = createInput(app, nudge)    app = #app, nudge = #nudge mit [data-nudge]
//   input.enabled = true | false             nur im Spiel; aus lässt alles los
//   input.aim(ready, rolling)                je Bild: liegt eine Kugel am Abschuss bereit,
//                                            rollt gerade eine andere?
//   input.read()                             { left, right, plunger, nudge } für advance()
//   input.taken()                            nach mindestens einem Rechenschritt aufrufen
//
// Jede Berührung bewegt sofort den Flipper ihrer Bildschirmhälfte und hält ihn, bis der
// Finger loslässt, auch wenn er dabei auf die andere Seite rutscht. Liegt nur eine Kugel am
// Abschuss, wartet der Flipper auf das Ende des Tippens: So verschiebt ein Zug nach unten
// nicht die Lichter für den Meisterschuss. Ein ganz kurzer Tipp zwischen zwei Bildern zählt
// trotzdem (taken).

const PULL_START = 16;           // ab diesem Weg nach unten ist es ein Zug (CSS-Pixel) …
const PULL_START_BUSY = 40;      // … und so weit, wenn der Finger gerade einen Flipper hält
const PULL_LENGTH = 110;         // danach: so weit bis zur vollen Kraft
const PULL_LEAST = 0.01;         // ein begonnener Zug bleibt einer, auch ganz zurückgeschoben

const CODES = {
  ArrowLeft: 'left', KeyA: 'left', ShiftLeft: 'left',
  ArrowRight: 'right', KeyD: 'right', ShiftRight: 'right',
  Space: 'plunger', ArrowDown: 'plunger',
  KeyQ: 'nudge-left', KeyE: 'nudge-right',
};

export function createInput(app, nudge) {
  const buttons = [...nudge.querySelectorAll('[data-nudge]')];
  const fingers = new Map();     // pointerId -> { key, x, y, waits, start, pull }
  const codes = new Set();       // gedrückte Tasten der Tastatur
  const fresh = new Set();       // gedrückt, aber noch in keinem Rechenschritt gesehen
  let held = new Set();
  let enabled = false;
  let ready = false;
  let rolling = false;

  function update() {
    const now = new Set([...codes].map((code) => CODES[code]));
    for (const { key, waits, pull } of fingers.values()) if (!waits && pull === 0) now.add(key);
    for (const key of now) if (!held.has(key)) fresh.add(key);
    held = now;
    for (const el of buttons) {
      el.classList.toggle('is-down', now.has(el.dataset.nudge === '-1' ? 'nudge-left' : 'nudge-right'));
    }
  }

  function press(event) {
    const button = event.target.closest?.('button, a');
    const dir = button?.dataset.nudge;
    if (button && !dir) return;
    const { left, width } = app.getBoundingClientRect();
    const side = event.clientX < left + width / 2 ? 'left' : 'right';
    fingers.set(event.pointerId, {
      key: dir ? (dir === '-1' ? 'nudge-left' : 'nudge-right') : side,
      x: event.clientX, y: event.clientY,
      waits: !dir && ready && !rolling,
      start: dir ? Infinity : rolling ? PULL_START_BUSY : PULL_START,
      pull: 0,
    });
    update();
  }

  function drag({ pointerId, clientX, clientY }) {
    const finger = fingers.get(pointerId);
    if (!finger) return;
    const way = clientY - finger.y;
    const starts = ready && way > finger.start && way > Math.abs(clientX - finger.x);
    if (finger.pull === 0 && !starts) return;
    finger.pull = Math.min(1, Math.max(PULL_LEAST, (way - finger.start) / PULL_LENGTH));
    update();
  }

  function lift({ pointerId }) {
    const finger = fingers.get(pointerId);
    if (!finger) return;
    if (finger.waits && finger.pull === 0) fresh.add(finger.key);
    fingers.delete(pointerId);
    update();
  }

  function release() {
    fingers.clear();
    codes.clear();
    update();
    fresh.clear();
  }

  addEventListener('pointerdown', (event) => {
    if (!enabled || event.button > 0) return;
    // iOS meldet das Ende einer Berührung nicht immer: Ein erster Finger beginnt neu.
    if (event.isPrimary && event.pointerType === 'touch') fingers.clear();
    press(event);
  });
  addEventListener('pointermove', drag);
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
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
    aim(isReady, isRolling) {
      ready = isReady;
      rolling = isRolling;
      if (ready && !rolling) return;
      // Die Kugel ist unterwegs: Wartende Finger halten jetzt ihren Flipper.
      let changed = false;
      for (const finger of fingers.values()) {
        if (!finger.waits || finger.pull > 0) continue;
        finger.waits = false;
        changed = true;
      }
      if (changed) update();
    },
    read() {
      const down = (key) => held.has(key) || fresh.has(key);
      const pull = Math.max(0, ...[...fingers.values()].map((finger) => finger.pull));
      return {
        left: down('left'),
        right: down('right'),
        plunger: pull > 0 ? pull : down('plunger'),
        nudge: Number(down('nudge-right')) - Number(down('nudge-left')),
      };
    },
    taken() { fresh.clear(); },
  };
}
