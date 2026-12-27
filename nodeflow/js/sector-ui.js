// NODEFLOW // INFINITE – Bedienung für Sektoren und Forschung (Endlos-Ausbau).
// Gehört zu den Elementen mit [data-sector-ui] und #panel-expand in index.html.
// Solange createSectorUI() nicht aufgerufen wird, bleibt alles davon verborgen.
//
// Einbau (ui.js)
//   const sectors = createSectorUI(game, { toast, onOpen, onSwitch, onChange })
//     onOpen()    Sheet mit #panel-expand öffnen
//     onSwitch()  anderer Sektor ist sichtbar: Sheet schließen, Auswahl lösen, Raster neu bauen
//     onChange()  etwas gekauft: neu zeichnen (gespeichert ist schon)
//   sectors.n                      sichtbarer Sektor, letztes Argument aller Raster-Aktionen
//   sectors.grid()                 {size, nodes} des sichtbaren Sektors
//   sectors.ampLimit()             Verstärkungen je Paket im sichtbaren Sektor
//   sectors.isBanned(type)         Node-Typ hier nicht baubar (Palette ausblenden)
//   sectors.refusal(x, y, type)    Grund, warum hier nicht gebaut werden kann, sonst null
//   sectors.decorate(cells)        nach jedem Zeichnen: gesperrte Felder markieren
//   sectors.summary()              Regeln des sichtbaren Sektors als ein Satz
//   sectors.renderBar()            nach renderHud() aufrufen (überschreibt Raster/Limit)
//   sectors.renderPanel()          solange #panel-expand offen ist

import { NODE_TYPES, RESEARCH } from './config.js';
import { researchCost } from './expansions.js';
import { amplifierLimit } from './engine.js';
import {
  getGrid, sectorRules, nextSector, buySector, buyResearch, canBuild,
} from './state.js';
import { $, button, create, decimal, formatNumber, setText } from './dom.js';

const nameOf = (n, rules) => (n === 1 ? 'Hauptfabrik' : rules.name);

/**
 * Die tatsächlich geltenden Werte, nicht die Texte der Module. size kommt
 * getrennt, weil factory.rulesOf(1) keine Rastergröße kennt.
 */
function ruleTags(rules, size) {
  const tags = [`${size}×${size}`, `Limit ${rules.amplifierLimit}× je Paket`];
  if (rules.blocked.length) tags.push(`${rules.blocked.length} Felder gesperrt`);
  for (const type of rules.banned) tags.push(`kein ${NODE_TYPES[type].name}`);
  if (rules.sourceRate !== 1) tags.push(`Pakete ×${decimal.format(rules.sourceRate)}`);
  if (rules.sourceValue !== 1) tags.push(`Grundwert ×${decimal.format(rules.sourceValue)}`);
  return tags;
}

const factorText = (rules) =>
  `Ertrag ×${formatNumber(rules.yieldFactor)} · Baukosten ×${formatNumber(rules.priceFactor)}`;

function card() {
  const el = create('li', 'card');
  const title = create('span', 'card-title');
  const text = create('span', 'card-text');
  const reward = create('span', 'card-reward');
  const action = button('btn');
  const tags = create('span', 'card-tags');
  el.append(title, text, reward, action, tags);
  return { el, title, text, reward, action, tags, tagKey: '' };
}

function setTags(entry, tags) {
  const key = tags.join('|');
  if (entry.tagKey === key) return;
  entry.tagKey = key;
  entry.tags.replaceChildren(...tags.map((t) => create('span', 'chip', t)));
}

export function createSectorUI(game, { toast, onOpen, onSwitch, onChange }) {
  const { factory } = game;
  let view = 'sectors';
  let sectorCards = [];          // Index 0 = Sektor 1, zuletzt der nächste kaufbare

  const active = () => factory.active;
  // Das Limit von Sektor 1 folgt sofort dem Raster; die Engine zieht erst beim nächsten Schritt nach.
  const rulesOf = (n) => (n === 1
    ? { ...factory.rulesOf(1), amplifierLimit: amplifierLimit(game.state.grid.size) }
    : sectorRules(game.state, n));
  const rules = () => rulesOf(active());
  const grid = () => getGrid(game.state, active());
  const isBlocked = (x, y) => active() > 1 && rules().blocked.some((c) => c.x === x && c.y === y);
  const isBanned = (type) => active() > 1 && rules().banned.includes(type);
  const ampLimit = () => rules().amplifierLimit;
  const summary = () => `${nameOf(active(), rules())}: ${ruleTags(rules(), grid().size).join(', ')}.`;

  function refusal(x, y, type) {
    if (canBuild(game.state, x, y, type, active())) return null;
    if (isBlocked(x, y)) return 'Dieses Feld ist gesperrt.';
    if (isBanned(type)) return `${NODE_TYPES[type].name} ist in diesem Sektor nicht erlaubt.`;
    return 'Hier kann nicht gebaut werden.';
  }

  function decorate(cells) {
    const { size } = grid();
    cells.forEach((cell, i) => {
      const blocked = isBlocked(i % size, Math.floor(i / size));
      cell.classList.toggle('is-blocked', blocked);
      if (blocked) {
        cell.setAttribute('aria-label',
          `Spalte ${i % size + 1}, Zeile ${Math.floor(i / size) + 1}: gesperrt`);
      }
    });
  }

  function select(n) {
    if (n !== factory.active) {
      if (!factory.setActive(n)) return;
    }
    onSwitch();
    toast(summary(), 4000);
  }

  function buy() {
    const next = nextSector(game.state);
    if (!next) return;
    if (!buySector(game.state)) {
      toast(`Zu wenig Credits: ${next.name} kostet ${formatNumber(next.unlockCost)} CR.`);
      return;
    }
    game.persist();
    onChange();
    select(next.n);
  }

  function renderBar() {
    const n = active();
    const { size } = grid();
    setText($('sector-label'), `S${n} · ${size}×${size}`);
    $('sector-button').setAttribute('aria-label',
      `${nameOf(n, rules())}, Raster ${size}×${size}. Sektoren anzeigen`);
    setText($('amp-limit'), String(ampLimit()));
    $('expand-button').hidden = n !== 1;
    setText($('sector-yield'), n === 1 ? '' : `Ertrag ×${formatNumber(rules().yieldFactor)}`);
    $('sector-yield').hidden = n === 1;
  }

  function sectorList() {
    const { state } = game;
    const next = nextSector(state);
    const owned = 1 + state.sectors.length;
    const total = owned + (next ? 1 : 0);
    // Neu aufbauen, sobald sich die Anzahl ändert (Kauf oder Reboot).
    if (sectorCards.length !== total) {
      sectorCards = Array.from({ length: total }, (_, i) => {
        const entry = card();
        entry.action.addEventListener('click', () => {
          if (i < 1 + game.state.sectors.length) select(i + 1);
          else buy();
        });
        return entry;
      });
      $('sector-list').replaceChildren(...sectorCards.map((c) => c.el));
    }
    sectorCards.forEach((entry, i) => {
      const n = i + 1;
      const isNext = n > owned;
      const r = isNext ? next : rulesOf(n);
      setText(entry.title, `${n}. ${nameOf(n, r)}`);
      setTags(entry, ruleTags(r, isNext ? r.size : getGrid(state, n).size));
      setText(entry.text, n === 1 ? 'Dein erstes Raster, ohne Sonderregeln.'
        : `${r.modules.map((m) => m.name).join(' + ')} · ${factorText(r)}`);
      entry.el.classList.toggle('is-active', n === active());
      entry.el.classList.toggle('is-locked', isNext);
      if (isNext) {
        setText(entry.reward, `Neuer Sektor · ${formatNumber(r.unlockCost)} CR`);
        setText(entry.action, 'Kaufen');
        entry.action.disabled = state.credits < r.unlockCost;
        entry.action.classList.toggle('is-ready', state.credits >= r.unlockCost);
      } else {
        const rate = factory.sectorRate(n);
        setText(entry.reward, rate === null ? 'Ertrag wird gemessen …' : `${formatNumber(rate)} CR/s`);
        setText(entry.action, n === active() ? 'Offen' : 'Öffnen');
        entry.action.disabled = false;
      }
    });
  }

  const researchCards = Object.entries(RESEARCH).map(([id, def]) => {
    const entry = card();
    entry.action.addEventListener('click', () => {
      if (!buyResearch(game.state, id)) { toast('Zu wenig Credits.'); return; }
      game.persist();
      onChange();
    });
    $('research-list').append(entry.el);
    return { id, def, entry };
  });

  function researchList() {
    const { state } = game;
    for (const { id, def, entry } of researchCards) {
      const level = state.research[id];
      const cost = researchCost(id, level);
      setText(entry.title, def.name);
      setText(entry.text, def.description);
      setText(entry.reward, def.maxLevel === null ? `Stufe ${level}` : `Stufe ${level} / ${def.maxLevel}`);
      setText(entry.action, cost === null ? 'Max' : `${formatNumber(cost)} CR`);
      entry.action.disabled = cost === null || state.credits < cost;
    }
  }

  function renderPanel() {
    for (const el of $('expand-switch').children) {
      el.setAttribute('aria-pressed', String(el.dataset.view === view));
    }
    $('sector-view').hidden = view !== 'sectors';
    $('research-view').hidden = view !== 'research';
    if (view === 'sectors') sectorList();
    else researchList();
  }

  for (const el of $('expand-switch').children) {
    el.addEventListener('click', () => { view = el.dataset.view; renderPanel(); });
  }
  $('sector-button').addEventListener('click', () => { view = 'sectors'; onOpen(); });
  for (const el of document.querySelectorAll('[data-sector-ui]')) el.hidden = false;
  $('grid-chip').hidden = true;          // Rastergröße steht jetzt im Sektor-Knopf

  return {
    get n() { return active(); },
    grid, ampLimit, isBanned, refusal, decorate, summary, renderBar, renderPanel,
  };
}
