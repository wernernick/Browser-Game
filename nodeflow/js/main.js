// NODEFLOW // INFINITE – App-Start, Game-Loop, Speichern und Offline-Ertrag.

import { SIM } from './config.js';
import {
  loadState, saveState, applyOffline, performPrestige, STORAGE_KEY,
} from './state.js';
import { Factory, startLoop } from './engine.js';
import { refreshContracts } from './contracts.js';
import { createUI } from './ui.js';

const AUTOSAVE_MS = 5000;
const CONTRACT_MS = 1000;
const CATCHUP_MS = 1500;   // längere Lücken zählen als Offline-Zeit

const STATUS_TEXT = {
  corrupt: 'Spielstand war beschädigt. Neues Spiel gestartet, eine Sicherung wurde angelegt.',
  newer: 'Spielstand stammt aus einer neueren Version. Eine Sicherung wurde angelegt.',
  unavailable: 'Speichern ist in diesem Browser nicht möglich.',
};

let { state, status } = loadState();
// Zeitpunkt, bis zu dem die Fabrik tatsächlich gerechnet ist. Genau dieser wird
// gespeichert, damit kein Speichervorgang eine Pause überspringt.
let lastAlive = Date.now();
const firstReport = applyOffline(state, lastAlive);
const factory = new Factory(state);
let saveFailed = false;
let stale = false;          // ein anderer Tab hat inzwischen gespeichert
let nextContractCheck = 0;
let ui = null;

function persist() {
  if (stale) return;
  const ok = saveState(state, undefined, lastAlive);
  if (!ok && !saveFailed) ui?.toast(STATUS_TEXT.unavailable);
  saveFailed = !ok;
}

/** Bucht eine lange Pause als Offline-Ertrag. true, wenn es eine gab. */
function catchUp(now) {
  if (now - lastAlive <= CATCHUP_MS) return false;
  state.lastSavedAt = lastAlive;
  const report = applyOffline(state, now);
  lastAlive = now;
  persist();
  if (report.show) ui.showOffline(report);
  return true;
}

function frame() {
  const now = Date.now();
  let dt = 0;
  if (!catchUp(now)) {
    dt = Math.max(0, (now - lastAlive) / 1000);
    lastAlive = now;
    // Auch gedrosselte Frames zählen voll: in Schritten der Engine nachrechnen.
    for (let rest = dt; rest > 0; rest -= SIM.maxFrameDt) {
      factory.advance(Math.min(rest, SIM.maxFrameDt));
    }
  }
  if (now >= nextContractCheck) {
    nextContractCheck = now + CONTRACT_MS;
    if (refreshContracts(state, now)) persist();
  }
  ui.frame(Math.min(dt, SIM.maxFrameDt), now);
}

const game = {
  get state() { return state; },
  factory,
  persist,
  reboot() {
    const next = performPrestige(state);
    if (!next) return false;
    state = next;
    factory.reset(state);
    refreshContracts(state);
    persist();
    return true;
  },
};

refreshContracts(state);    // vor der ersten Anzeige: verwirft ungültige Angebote
ui = createUI(game);
persist();
if (STATUS_TEXT[status]) ui.toast(STATUS_TEXT[status], 6000);
if (firstReport.show) ui.showOffline(firstReport);
startLoop(frame);

setInterval(() => { if (!document.hidden) persist(); }, AUTOSAVE_MS);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
  else if (stale) location.reload();
  else catchUp(Date.now());
});
// Ein verdeckter Tab hat beim Verstecken schon gespeichert.
window.addEventListener('pagehide', (event) => {
  if (!document.hidden) persist();
  // Der Browser kann die Seite eingefroren aufheben. Bis zur Rückkehr kann der Spielstand
  // weitergelaufen sein: dann nichts Altes speichern, sondern neu laden.
  if (event.persisted) stale = true;
});
window.addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY && document.hidden) stale = true;
});
