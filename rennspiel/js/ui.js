// Rennspiel – Bedienung der Menüs: Knöpfe [data-action], Tasten, Drehen des Autos in der Garage
// und Schutz vor Gesten des Browsers. Was ein Knopf bewirkt, steht in main.js.
//
//   const ui = createUI({ show({ id }) {…}, back() {…}, … }, { escape, touched, turned })
//       Aktionen bekommen die data-Werte des Knopfs. escape: Taste Esc oder P;
//       touched: bei jeder Berührung oder Taste, für den Ton; turned(winkel): Ziehen am Auto
//   ui.show(name | null)      Bildschirm zeigen; mit Tastatur liegt der Fokus richtig
//   ui.notice(text)           kurze Meldung über allen Bildschirmen

import { showScreen } from './screens.js';

const TURN = 0.011;              // Drehung des Autos je CSS-Pixel
const NOTICE_TIME = 5000;

export function createUI(actions, { escape, touched, turned }) {
  const noticeBox = document.getElementById('notice');
  let withKeys = false;          // zuletzt mit der Tastatur bedient?
  let noticeTimer = 0;

  for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => touched(), true);
  addEventListener('pointerdown', () => { withKeys = false; }, true);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const { action, ...data } = button.dataset;
    if (!Object.hasOwn(actions, action)) return;
    actions[action](data);
    // Auswahlen entstehen nach jeder Änderung neu; der Fokus soll dabei nicht verloren gehen.
    if (withKeys && !button.isConnected) {
      const same = [...document.querySelectorAll(`[data-action="${action}"]`)]
        .find((el) => el.dataset.id === data.id && el.dataset.value === data.value && el.offsetParent);
      same?.focus();
    }
  });

  addEventListener('keydown', (event) => {
    withKeys = true;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) escape();
    } else if (event.repeat && ['Enter', ' '].includes(event.key) && event.target.closest?.('button, a')) {
      event.preventDefault();    // gehaltene Taste soll keine Knöpfe auslösen
    }
  });

  // Das Auto in der Garage mit dem Finger drehen
  const spot = document.getElementById('spot');
  let drag = null;               // { id, x }
  spot.addEventListener('pointerdown', (event) => {
    if (drag || event.target.closest('button')) return;
    drag = { id: event.pointerId, x: event.clientX };
    try { spot.setPointerCapture(event.pointerId); } catch { /* Finger schon wieder weg */ }
  });
  spot.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    turned((drag.x - event.clientX) * TURN);
    drag.x = event.clientX;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    spot.addEventListener(type, (event) => { if (drag?.id === event.pointerId) drag = null; });
  }

  // Kein Zoomen, Markieren, Kontextmenü
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'dragstart']) {
    document.addEventListener(type, (event) => event.preventDefault());
  }

  return {
    show(name) {
      showScreen(name);
      drag = null;
      document.activeElement?.blur?.();       // sonst drückt die Leertaste einen alten Knopf
      if (!name || !withKeys) return;
      const shown = [...document.querySelectorAll(`[data-screen="${name}"] :is(button, a)`)]
        .filter((el) => !el.disabled && el.offsetParent);
      (shown.find((el) => el.matches('.is-main')) ?? shown[0])?.focus();
    },
    notice(text) {
      noticeBox.textContent = text;
      noticeBox.classList.add('is-on');
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => noticeBox.classList.remove('is-on'), NOTICE_TIME);
    },
  };
}
