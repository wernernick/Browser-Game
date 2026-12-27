// Super Dieter – Bedienung der Menüs: Knöpfe [data-action], Esc und Schutz vor Gesten des
// Browsers. Was ein Knopf bewirkt, steht in den Aktionen, die main.js übergibt.
//
//   const ui = createUI({ play() {…}, level({ id }) {…}, … }, { escape() {…}, touched() {…} })
//       Aktionen bekommen die data-Werte des Knopfs. escape: Taste Esc oder P;
//       touched: bei jeder Berührung oder Taste, für den Ton.
//   ui.show(name | null)      Bildschirm zeigen; mit Tastatur liegt der Fokus richtig

import { showScreen } from './screens.js';

export function createUI(actions, { escape, touched }) {
  let withKeys = false;          // zuletzt mit der Tastatur bedient?

  for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => touched(), true);
  addEventListener('pointerdown', () => { withKeys = false; }, true);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const { action, ...data } = button.dataset;
    if (!Object.hasOwn(actions, action)) return;
    actions[action](data);
    // Listen entstehen nach jeder Änderung neu; der Fokus soll dabei nicht verloren gehen.
    if (withKeys && !button.isConnected && data.id) {
      const same = [...document.querySelectorAll(`[data-action="${action}"]`)]
        .find((el) => el.dataset.id === data.id && el.dataset.value === data.value);
      same?.focus();
    }
  });

  addEventListener('keydown', (event) => {
    withKeys = true;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) escape();
    } else if (event.repeat && event.target.closest?.('button')) {
      event.preventDefault();    // gehaltene Taste soll keine Knöpfe auslösen
    }
  });

  // Kein Zoomen, Markieren, Kontextmenü. Die Spielfläche reagiert nur auf Zeiger.
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'dragstart']) {
    document.addEventListener(type, (event) => event.preventDefault());
  }
  for (const id of ['controls', 'stage']) {
    document.getElementById(id).addEventListener('touchstart', (event) => {
      if (event.cancelable) event.preventDefault();
    }, { passive: false });
  }

  return {
    show(name) {
      showScreen(name);
      document.activeElement?.blur?.();       // sonst drückt die Leertaste einen alten Knopf
      if (name && withKeys) {
        const screen = document.querySelector(`[data-screen="${name}"]`);
        [...screen.querySelectorAll('.btn-main, .btn')].find((el) => !el.disabled && el.offsetParent)?.focus();
      }
    },
  };
}
