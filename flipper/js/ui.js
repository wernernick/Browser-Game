// Flipper – Bedienung der Menüs: Knöpfe [data-action], Tasten und Schutz vor Gesten des
// Browsers. Was ein Knopf bewirkt, steht in den Aktionen, die main.js übergibt.
//
//   const ui = createUI({ play() {…}, start({ id }) {…}, … }, { escape, typed, touched })
//       Aktionen bekommen die data-Werte des Knopfs. escape: Taste Esc oder P;
//       typed(key): Taste für die Namenseingabe, true = verbraucht;
//       touched: bei jeder Berührung oder Taste, für den Ton.
//   ui.show(name | null)      Bildschirm zeigen; mit Tastatur liegt der Fokus richtig

import { showScreen } from './screens.js';

export function createUI(actions, { escape, typed, touched }) {
  let withKeys = false;          // zuletzt mit der Tastatur bedient?

  for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, () => touched(), true);
  addEventListener('pointerdown', () => { withKeys = false; }, true);

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const { action, ...data } = button.dataset;
    if (!Object.hasOwn(actions, action)) return;
    actions[action](data);
    // Auswahlen entstehen nach jeder Änderung neu; der Fokus soll dabei nicht verloren gehen.
    if (withKeys && !button.isConnected && data.id) {
      const same = [...document.querySelectorAll(`[data-action="${action}"]`)]
        .find((el) => el.dataset.id === data.id && el.dataset.value === data.value && el.offsetParent);
      same?.focus();
    }
  });

  addEventListener('keydown', (event) => {
    withKeys = true;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const onButton = Boolean(event.target.closest?.('button, a'));
    if (!(onButton && ['Enter', ' '].includes(event.key)) && typed(event.key)) event.preventDefault();
    else if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) escape();
    } else if (event.repeat && onButton && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();    // gehaltene Taste soll keine Knöpfe auslösen
    }
  });

  // Kein Zoomen, Markieren, Kontextmenü. Im Spiel gehören alle Berührungen der Steuerung.
  for (const type of ['contextmenu', 'gesturestart', 'dblclick', 'selectstart', 'dragstart']) {
    document.addEventListener(type, (event) => event.preventDefault());
  }
  const app = document.getElementById('app');
  app.addEventListener('touchstart', (event) => {
    if (app.dataset.screenOpen || event.target.closest('[data-action]')) return;
    if (event.cancelable) event.preventDefault();
  }, { passive: false });

  return {
    show(name) {
      showScreen(name);
      document.activeElement?.blur?.();       // sonst drückt die Leertaste einen alten Knopf
      // Bei der Namenseingabe tippt die Tastatur Buchstaben, dort bekommt kein Knopf den Fokus.
      if (!name || !withKeys || name === 'name') return;
      const screen = document.querySelector(`[data-screen="${name}"]`);
      const shown = [...screen.querySelectorAll('.btn')].filter((el) => !el.disabled && el.offsetParent);
      (shown.find((el) => el.matches('.btn-main')) ?? shown[0])?.focus();
    },
  };
}
