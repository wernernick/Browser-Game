// NODEFLOW // INFINITE – DOM-Rendering und Touch-Steuerung.
//
// Tippen: leeres Feld = bauen, Node = auswählen, ausgewählten Node erneut =
// drehen (nicht drehbar: Details). Werkzeug „Entfernen“ löscht.
// Tasten: R drehen, Entf entfernen, Esc schließen/abwählen.

import {
  NODE_TYPES, AMPLIFIER_MODES, META_UPGRADES, REWARD_TYPES, PRESTIGE, DIR, GRID,
} from './config.js';
import {
  getNode, getBonuses, nodeCost, upgradeCost, refundValue, placeNode, removeNode, rotateNode,
  upgradeNode, unlockMode, setMode, expansionCost, expandGrid, kernelGain,
  metaUpgradeCost, buyMetaUpgrade,
} from './state.js';
import {
  contractStatus, describeGoal, describeReward, createTestGrid, createTestSimulation,
  placeTestNode, removeTestNode, rotateTestNode, setTestMode, playerNodes, checkSolution,
  submitContract,
} from './contracts.js';
import { nodeIcon, linkOverlay, icon } from './icons.js';
import { $, button, create, decimal, formatNumber, setText } from './dom.js';
import { createCasinoUI } from './casino-ui.js';
import { createSectorUI } from './sector-ui.js';

const REFRESH_MS = 250;
const SATURATED_HOLD_MS = 10000;
const DIR_NAMES = ['oben', 'rechts', 'unten', 'links'];
const FX = ['fx-place', 'fx-rotate', 'fx-upgrade', 'fx-emit', 'fx-amplify', 'fx-deliver', 'fx-remove', 'fx-lost', 'fx-denied'];
const FX_BY_ANIMATION = {
  place: ['fx-place'], 'spin-in': ['fx-rotate'], upgrade: ['fx-upgrade'],
  pulse: ['fx-emit', 'fx-amplify'], deliver: ['fx-deliver'],
  'flash-bad': ['fx-remove', 'fx-lost'], shake: ['fx-denied'],
};
const EVENT_FX = { emit: 'fx-emit', amplify: 'fx-amplify', deliver: 'fx-deliver', lost: 'fx-lost' };
const OVERCLOCK_TEXT = 'Mehr Ertrag nur neben einer Source. Neben Bus, Splitter, Merger oder '
  + 'Amplifier werden Pakete nur schneller, neben einem Core passiert nichts.';

// ---------------------------------------------------------------------------
// Formatierung

const formatRate = (v) => (v < 100 ? decimal.format(Math.round(v * 10) / 10) : formatNumber(v));
const percent = (v) => `${decimal.format(Math.round(v * 1000) / 10)} %`;

function formatDuration(seconds) {
  const total = Math.floor(seconds);
  const d = Math.floor(total / 86400);
  const h = Math.floor(total % 86400 / 3600);
  const m = Math.floor(total % 3600 / 60);
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  return m ? `${m} min` : `${total} s`;
}

// ---------------------------------------------------------------------------
// DOM-Hilfen

/** Füllt eine <dl> mit [Begriff, Wert]-Paaren, ohne sie neu aufzubauen. */
function setStats(list, rows) {
  if (list.children.length !== rows.length * 2) {
    list.replaceChildren(...rows.flatMap(() => [create('dt'), create('dd')]));
  }
  rows.forEach(([term, value], i) => {
    setText(list.children[i * 2], term);
    setText(list.children[i * 2 + 1], value);
  });
}

function card(title, text, reward, button) {
  const li = create('li', 'card');
  li.append(create('span', 'card-title', title), create('span', 'card-text', text),
    create('span', 'card-reward', reward), button);
  return li;
}

/** Startet die Animationsklasse einer Zelle neu. */
function restartFx(cell, name) {
  cell.classList.remove(name);
  void cell.offsetWidth;
  cell.classList.add(name);
}

// ---------------------------------------------------------------------------

export function createUI(game) {
  const app = $('app');
  const board = $('board');
  const cellsEl = $('cells');
  const packetLayer = $('packets');
  const sheet = $('sheet');
  const backdrop = $('sheet-backdrop');
  const offlineModal = $('offline-modal');
  const confirmModal = $('confirm-modal');
  const tools = [...document.querySelectorAll('[data-tool]')];

  let tool = null;              // Node-Typ, 'erase' oder null
  let selected = null;          // {x, y}
  let brushDir = DIR.E;         // Richtung für neue Nodes
  let brushMode = 'x2';         // Art für neue Amplifier
  let contract = null;          // {offer, grid, sim, result, solved}
  const testGrids = new Map();  // Auftrags-ID -> Test-Grid
  let panel = null;             // 'node' | 'expand' | 'contracts' | 'prestige'
  let opener = null;
  let cells = [];
  const packets = new Map();    // id -> {el, tier, bundle, seen}
  const saturated = new Map();  // Zellindex -> Zeitpunkt
  let toldSaturated = false;
  let nextRefresh = 0;
  let toastTimer = 0;
  let listKey = null;

  const casino = createCasinoUI(game, { toast, onClose: () => setTab('factory') });

  // Alle Raster-Aktionen der Fabrik gelten für den sichtbaren Sektor sectors.n.
  const sectors = createSectorUI(game, {
    toast,
    onOpen: () => openSheet('expand'),
    onSwitch: showSector,
    onChange: () => { renderBoard(); refresh(); },
  });

  const inContract = () => contract !== null;
  const size = () => (inContract() ? contract.grid.size : sectors.grid().size);
  const sim = () => (inContract() ? contract.sim : game.factory.sim);
  const nodeAt = (x, y) => (inContract()
    ? contract.grid.nodes.find((n) => n.x === x && n.y === y) ?? null
    : getNode(game.state, x, y, sectors.n));
  const isFixed = (x, y) => inContract()
    && contract.offer.fixed.some((n) => n.x === x && n.y === y);
  const cellAt = (x, y) => (x >= 0 && y >= 0 && x < size() && y < size() ? cells[y * size() + x] : null);
  const selectedNode = () => (selected ? nodeAt(selected.x, selected.y) : null);

  function toast(text, ms = 2600) {
    const el = $('toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function deny(x, y, text) {
    const cell = cellAt(x, y);
    if (cell) restartFx(cell, 'fx-denied');
    toast(text);
  }

  // --- Spielfeld -------------------------------------------------------------

  function clearPackets() {
    packets.clear();
    packetLayer.replaceChildren();
  }

  function buildBoard() {
    const n = size();
    board.style.setProperty('--size', n);
    cells = Array.from({ length: n * n }, (_, i) => {
      const cell = button('cell');
      cell.dataset.x = i % n;
      cell.dataset.y = Math.floor(i / n);
      return cell;
    });
    cellsEl.replaceChildren(...cells);
    saturated.clear();
    clearPackets();
  }

  /** Zeichnet nur Zellen neu, deren Inhalt sich geändert hat. */
  function renderBoard() {
    const n = size();
    if (cells.length !== n * n) buildBoard();
    cells.forEach((cell, i) => {
      const x = i % n;
      const y = Math.floor(i / n);
      const node = nodeAt(x, y);
      const info = node ? sim().nodeInfo(x, y) : null;
      const fixed = node !== null && isFixed(x, y);
      const key = node
        ? [node.type, node.dir, node.level, node.mode, fixed, info?.inputs, info?.outputs].join('|')
        : '';
      cell.classList.toggle('is-selected', selected?.x === x && selected?.y === y);
      if (cell.dataset.key === key) return;
      cell.dataset.key = key;
      cell.classList.remove('is-saturated', ...FX);
      saturated.delete(i);
      const position = `Spalte ${x + 1}, Zeile ${y + 1}`;
      if (!node) {
        cell.innerHTML = '';
        cell.setAttribute('aria-label', `${position}: leer`);
        return;
      }
      const def = NODE_TYPES[node.type];
      cell.innerHTML = linkOverlay(info?.inputs, info?.outputs)
        + `<div class="node${fixed ? ' is-fixed' : ''}" data-type="${node.type}" style="--dir:${node.dir}">`
        + nodeIcon(node.type, { mode: node.mode })
        + (node.level > 1 ? `<span class="node-level">${node.level}</span>` : '')
        + (fixed ? `<span class="node-lock">${icon('lock')}</span>` : '')
        + '</div>';
      const facing = def.rotatable ? `, Ausgang ${DIR_NAMES[node.dir]}` : '';
      cell.setAttribute('aria-label', `${position}: ${def.name}${facing}${fixed ? ', fest' : ''}`);
    });
    if (!inContract()) sectors.decorate(cells);
  }

  /** Ein anderer Sektor ist sichtbar: auch bei gleicher Größe alles neu aufbauen. */
  function showSector() {
    closeSheet();
    selected = null;
    if (sectors.isBanned(tool)) tool = null;
    buildBoard();
    renderBoard();
    refresh();
  }

  /** Was gegen das Limit hilft, hängt vom Sektor ab. */
  const limitHint = () => (sectors.n === 1
    ? 'Ein größeres Raster hebt es an.' : 'Es gehört zu den Regeln dieses Sektors.');

  function renderEvents(now) {
    const events = sim().drainEvents();
    // Die Fabrik läuft im Auftrag weiter; ihre Ereignisse werden verworfen.
    if (inContract()) game.factory.sim.drainEvents();
    for (const event of events) {
      const cell = cellAt(event.x, event.y);
      if (!cell) continue;
      const index = event.y * size() + event.x;
      if (event.type === 'saturated') {
        saturated.set(index, now);
        cell.classList.add('is-saturated');
        if (!toldSaturated) {
          toldSaturated = true;
          toast(`Verstärkungs-Limit erreicht: höchstens ${sectors.ampLimit()}× je Paket. ${limitHint()}`, 5000);
        }
        continue;
      }
      if (event.type === 'amplify' && saturated.delete(index)) cell.classList.remove('is-saturated');
      cell.classList.add(EVENT_FX[event.type]);
    }
    for (const [index, at] of saturated) {
      if (now - at > SATURATED_HOLD_MS) {
        saturated.delete(index);
        cells[index]?.classList.remove('is-saturated');
      }
    }
  }

  function renderPackets(now) {
    sim().forEachPacket((id, x, y, value, count) => {
      let p = packets.get(id);
      if (!p) {
        p = { el: create('div', 'packet'), tier: -1, bundle: false };
        packets.set(id, p);
        packetLayer.append(p.el);
      }
      const tier = value < 2 ? 0 : value < 10 ? 1 : value < 100 ? 2 : 3;
      if (p.tier !== tier) p.el.dataset.tier = p.tier = tier;
      if (p.bundle !== count > 1) p.el.classList.toggle('is-bundle', p.bundle = count > 1);
      p.el.style.transform = `translate3d(${x * 100}%, ${y * 100}%, 0)`;
      p.seen = now;
    });
    for (const [id, p] of packets) {
      if (p.seen !== now) { p.el.remove(); packets.delete(id); }
    }
  }

  // --- Aktionen ---------------------------------------------------------------

  /** Nach jeder Änderung: neu zeichnen, messen bzw. speichern. */
  function changed() {
    if (inContract()) {
      contract.sim.reset();
      contract.result = checkSolution(contract.offer, contract.grid);
      contract.solved = false;
      contract.message = '';
      clearPackets();
    } else {
      game.persist();
    }
    renderBoard();
    refresh();
  }

  function place(x, y) {
    if (inContract()) {
      if (!contract.offer.allowed.includes(tool)) return;
      if (!placeTestNode(contract.offer, contract.grid, x, y, tool, brushDir, brushMode)) {
        deny(x, y, `Höchstens ${contract.offer.maxNodes} Nodes. Erst einen entfernen.`);
        return;
      }
    } else {
      const reason = sectors.refusal(x, y, tool);
      if (reason) { deny(x, y, reason); return; }
      const cost = nodeCost(game.state, tool, sectors.n);
      if (!placeNode(game.state, x, y, tool, brushDir, brushMode, sectors.n)) {
        deny(x, y, `Zu wenig Credits: ${NODE_TYPES[tool].name} kostet ${formatNumber(cost)} CR.`);
        return;
      }
    }
    selected = { x, y };
    changed();
    restartFx(cellAt(x, y), 'fx-place');
  }

  function rotate(x, y) {
    if (contract?.solved) return;
    const done = inContract()
      ? rotateTestNode(contract.offer, contract.grid, x, y)
      : rotateNode(game.state, x, y, sectors.n);
    if (!done) return;
    brushDir = nodeAt(x, y).dir;
    changed();
    restartFx(cellAt(x, y), 'fx-rotate');
  }

  function remove(x, y) {
    if (contract?.solved) return;
    if (isFixed(x, y)) { deny(x, y, 'Dieser Node ist fest vorgegeben.'); return; }
    const done = inContract()
      ? removeTestNode(contract.offer, contract.grid, x, y)
      : removeNode(game.state, x, y, sectors.n);
    if (!done) return;
    if (selected?.x === x && selected?.y === y) selected = null;
    if (panel === 'node') closeSheet();
    changed();
    restartFx(cellAt(x, y), 'fx-remove');
  }

  function upgrade() {
    const node = selectedNode();
    if (!node || inContract()) return;
    const { x, y } = node;
    const cost = upgradeCost(game.state, node, sectors.n);
    if (cost === null) return;
    if (!upgradeNode(game.state, x, y, sectors.n)) {
      deny(x, y, `Zu wenig Credits: Upgrade kostet ${formatNumber(cost)} CR.`);
      return;
    }
    changed();
    restartFx(cellAt(x, y), 'fx-upgrade');
  }

  function chooseMode(mode) {
    const node = selectedNode();
    if (node?.type !== 'amplifier') return;
    const { x, y } = node;
    if (inContract()) {
      if (!setTestMode(contract.offer, contract.grid, x, y, mode)) return;
    } else {
      if (!game.state.unlockedModes.includes(mode) && !unlockMode(game.state, mode)) {
        toast(`Zu wenig Credits: ${AMPLIFIER_MODES[mode].label} kostet ${formatNumber(AMPLIFIER_MODES[mode].unlockCost)} CR.`);
        return;
      }
      setMode(game.state, x, y, mode, sectors.n);
    }
    brushMode = mode;
    changed();
    restartFx(cellAt(x, y), 'fx-upgrade');
  }

  function tapCell(x, y) {
    // Der gelöste Auftrag ist verbucht; sein Raster bleibt, wie es ist.
    if (contract?.solved) { toast('Auftrag gelöst. Weiter mit „Zur Fabrik“.'); return; }
    const node = nodeAt(x, y);
    if (!inContract() && !node && cellAt(x, y).classList.contains('is-blocked')) {
      deny(x, y, 'Dieses Feld ist gesperrt.');
      return;
    }
    if (tool === 'erase') {
      if (node) remove(x, y);
      return;
    }
    if (!node) {
      if (tool) place(x, y);
      else { selected = null; renderBoard(); refresh(); toast('Wähle unten zuerst einen Node.'); }
      return;
    }
    const again = selected?.x === x && selected?.y === y;
    if (!again || isFixed(x, y)) {
      selected = { x, y };
      renderBoard();
      refresh();
    } else if (NODE_TYPES[node.type].rotatable) {
      rotate(x, y);
    } else {
      openSheet('node');
    }
  }

  function chooseTool(name) {
    tool = tool === name ? null : name;
    selected = null;
    renderBoard();
    refresh();
    tools.find((b) => b.dataset.tool === tool)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // --- Texte zu Nodes ---------------------------------------------------------

  const boostText = (node) => percent(NODE_TYPES.overclocker.boost
    + NODE_TYPES.overclocker.boostPerLevel * (node.level - 1));

  function ampText(node) {
    const mode = AMPLIFIER_MODES[node.mode] ?? AMPLIFIER_MODES.x2;
    const amount = decimal.format(mode.base + mode.perLevel * (node.level - 1));
    return mode.op === 'mul' ? `×${amount}` : `+${amount} CR`;
  }

  /** Kurztext für die Kontextzeile: das Wichtigste zuerst. */
  function nodeSummary(node) {
    const { x, y } = node;
    const info = sim().nodeInfo(x, y);
    if (isFixed(x, y)) return 'Fest vorgegeben, lässt sich nicht ändern.';
    const turnHint = 'Nochmal tippen: drehen.';
    switch (node.type) {
      case 'source':
        return info.outputs.length
          ? `${formatRate(info.rate)} Pakete/Sek. ${turnHint}`
          : `Nicht verbunden: Ausgang auf einen Node drehen. ${turnHint}`;
      case 'amplifier':
        if (cellAt(x, y).classList.contains('is-saturated')) {
          return `Über dem Limit (${sectors.ampLimit()}× je Paket): wirkt hier nicht.`;
        }
        return `${ampText(node)} je Paket. ${turnHint}`;
      case 'overclocker':
        return `+${boostText(node)}. Mehr Ertrag nur neben Source; bei Core wirkungslos.`;
      case 'core':
        return info.inputs.length
          ? `Sammelt Pakete, Wert +${percent(NODE_TYPES.core.valuePerLevel * (node.level - 1))}.`
          : 'Nicht verbunden: eine Leitung hierher führen.';
      default:
        return info.outputs.length ? turnHint : `Ausgang führt ins Leere. ${turnHint}`;
    }
  }

  function toolSummary(type) {
    const def = NODE_TYPES[type];
    if (type === 'overclocker') return 'Mehr Ertrag nur neben Source; neben Core wirkungslos.';
    if (type === 'amplifier') {
      const limit = inContract() ? '' : ` Max. ${sectors.ampLimit()}× je Paket.`;
      return `${def.description}${limit}`;
    }
    return def.description;
  }

  function renderContext() {
    const node = selectedNode();
    const upgradeButton = $('node-upgrade');
    let title = 'Bauen';
    let info = 'Node unten wählen, dann ein Feld antippen.';
    let cost = null;
    if (node) {
      const def = NODE_TYPES[node.type];
      title = def.maxLevel > 1 && !inContract() ? `${def.name} · Level ${node.level}` : def.name;
      info = nodeSummary(node);
      if (!inContract()) cost = upgradeCost(game.state, node, sectors.n);
    } else if (tool === 'erase') {
      title = 'Entfernen';
      info = inContract() ? 'Node antippen, um ihn zu entfernen.' : 'Node antippen: volle Erstattung.';
    } else if (tool) {
      title = `${NODE_TYPES[tool].name} bauen`;
      info = toolSummary(tool);
    } else if (!inContract() && sectors.grid().nodes.length === 0) {
      title = sectors.n === 1 ? 'Los geht’s' : 'Leerer Sektor';
      info = sectors.n === 1 ? 'Source setzen, rechts daneben einen Core. Die ersten sind gratis.'
        : 'Source und Core setzen. Die ersten sind gratis.';
    }
    setText($('context-title'), title);
    setText($('context-info'), info);
    const hasUpgrade = node !== null && !inContract() && NODE_TYPES[node.type].maxLevel > 1;
    upgradeButton.hidden = !hasUpgrade;
    if (hasUpgrade) {
      setText($('node-upgrade-label'), cost === null ? 'Max' : `${formatNumber(cost)} CR`);
      upgradeButton.disabled = cost === null;
      upgradeButton.classList.toggle('is-ready', cost !== null && game.state.credits >= cost);
    }
    $('node-details').hidden = node === null || isFixed(node.x, node.y);
  }

  // --- HUD und Palette --------------------------------------------------------

  function renderHud() {
    const { state } = game;
    setText($('credits'), formatNumber(state.credits));
    setText($('income-rate'), formatRate(state.stats.incomeRate));
    setText($('kernels'), formatNumber(state.kernels));
    const n = state.grid.size;
    setText($('grid-size'), `${n}×${n}`);
    const cost = expansionCost(state);
    const expand = $('expand-button');
    expand.disabled = cost === null || n >= GRID.maxSize;
    expand.classList.toggle('is-ready', cost !== null && state.credits >= cost);
    expand.setAttribute('aria-label', cost === null ? 'Raster ist maximal'
      : `Raster auf ${n + 1}×${n + 1} erweitern für ${formatNumber(cost)} CR`);
    setText($('expand-label'), cost === null ? 'Max' : `${formatNumber(cost)} CR`);
    const offers = state.contracts.offers.length;
    $('contract-badge').hidden = offers === 0;
    setText($('contract-badge'), String(offers));
  }

  function renderPalette() {
    for (const el of tools) {
      const name = el.dataset.tool;
      el.setAttribute('aria-pressed', String(tool === name));
      if (name === 'erase') continue;
      el.hidden = inContract() ? !contract.offer.allowed.includes(name) : sectors.isBanned(name);
      const cost = inContract() ? 0 : nodeCost(game.state, name, sectors.n);
      const label = inContract() ? '' : cost === 0 ? 'gratis' : formatNumber(cost);
      setText(el.querySelector('[data-cost]'), label);
      el.classList.toggle('is-unaffordable', !inContract() && game.state.credits < cost);
    }
  }

  // --- Aufträge ----------------------------------------------------------------

  function openContract(offer) {
    let grid = testGrids.get(offer.id);
    if (!grid) testGrids.set(offer.id, grid = createTestGrid(offer));
    game.factory.sim.drainEvents();
    contract = { offer, grid, sim: createTestSimulation(offer, grid), solved: false, message: '' };
    contract.result = checkSolution(offer, grid);
    tool = offer.allowed[0];
    brushMode = offer.amplifierModes?.[0] ?? 'x2';
    selected = null;
    closeSheet();
    document.body.dataset.view = 'contract';
    buildBoard();
    renderBoard();
    refresh();
    $('contract-check').focus({ preventScroll: true });
  }

  function closeContract() {
    contract = null;
    tool = null;
    selected = null;
    brushMode = 'x2';
    document.body.dataset.view = 'factory';
    game.factory.sim.drainEvents();
    buildBoard();
    renderBoard();
    refresh();
  }

  function renderContractBar() {
    if (!inContract()) return;
    const { offer, grid, result, solved, message } = contract;
    setText($('contract-title'), offer.name);
    setText($('contract-goal'), `${describeGoal(offer)} · ${describeReward(offer.reward)}`);
    setText($('contract-rate'), decimal.format(result.rate));
    const { minValue: lo, maxValue: hi } = result;
    setText($('contract-value'), result.rate === 0 ? '–'
      : lo === hi ? decimal.format(lo) : `${decimal.format(lo)}–${decimal.format(hi)}`);
    setText($('contract-nodes'), `${playerNodes(offer, grid).length}/${offer.maxNodes}`);
    const feedback = $('contract-feedback');
    feedback.hidden = message === '';
    feedback.classList.toggle('is-success', solved);
    setText(feedback, message);
    setText($('contract-check'), solved ? 'Zur Fabrik' : 'Lösung prüfen');
    $('contract-reset').disabled = solved;
  }

  function checkContract() {
    if (contract.solved) { closeContract(); return; }
    const { offer, grid } = contract;
    // Ein bereits gelöster Auftrag ist nicht mehr in der Liste.
    const result = submitContract(game.state, offer.id, grid);
    contract.result = result;
    if (result.reward) {
      contract.solved = true;
      contract.message = `Gelöst! ${describeReward(result.reward)} dauerhaft.`;
      testGrids.delete(offer.id);
      game.persist();
    } else {
      contract.message = result.errors.join(' ');
    }
    refresh();
  }

  function renderContractsPanel() {
    const { state } = game;
    const status = contractStatus(state);
    const { offers } = state.contracts;
    let text = '';
    if (!status.unlocked) text = `Aufträge gibt es ab ${formatNumber(status.waitingFor)} CR Gesamtertrag.`;
    else if (status.full) text = 'Mehr Aufträge passen nicht. Löse einen, damit neue kommen.';
    else if (status.waitingFor !== null) text = `Nächster Auftrag ab ${formatNumber(status.waitingFor)} CR Gesamtertrag.`;
    else if (status.secondsToNext > 0) text = `Nächster Auftrag in ${formatDuration(status.secondsToNext)}.`;
    setText($('contract-status'), text);

    const key = offers.map((o) => o.id).join();
    if (key !== listKey) {
      listKey = key;
      $('contract-list').replaceChildren(...offers.map((offer) => {
        const start = button('btn btn-primary', 'Starten');
        start.addEventListener('click', () => openContract(offer));
        return card(offer.name, describeGoal(offer), describeReward(offer.reward), start);
      }));
    }
    const { bonuses } = state.contracts;
    setStats($('bonus-list'), Object.entries(REWARD_TYPES).map(([type, def]) => [
      def.label, `${type === 'discount' ? '−' : '+'}${percent(bonuses[type])}`,
    ]));
  }

  // --- Reboot -------------------------------------------------------------------

  const metaCards = Object.entries(META_UPGRADES).map(([id, def]) => {
    const buy = button('btn');
    const li = card(def.name, def.description, '', buy);
    buy.addEventListener('click', () => {
      if (!buyMetaUpgrade(game.state, id)) { toast('Zu wenig Kernels.'); return; }
      game.persist();
      refresh();
    });
    $('meta-list').append(li);
    return { id, def, buy, level: li.querySelector('.card-reward') };
  });

  function renderPrestigePanel() {
    const { state } = game;
    const gain = kernelGain(state);
    setStats($('prestige-stats'), [
      ['Credits in diesem Lauf', `${formatNumber(state.stats.runCredits)} CR`],
      ['Reboot möglich ab', `${formatNumber(PRESTIGE.threshold)} CR`],
      ['Kernels beim Reboot', `+${formatNumber(gain)}`],
      ['Verfügbare Kernels', formatNumber(state.kernels)],
      ['Ertrags-Multiplikator', `×${decimal.format(getBonuses(state).incomeMultiplier)}`],
      ['Reboots', formatNumber(state.stats.reboots)],
    ]);
    $('prestige-button').disabled = gain <= 0;
    for (const { id, def, buy, level } of metaCards) {
      const cost = metaUpgradeCost(state, id);
      setText(level, `Level ${state.meta[id]} / ${def.maxLevel}`);
      setText(buy, cost === null ? 'Max' : `${formatNumber(cost)} K`);
      buy.disabled = cost === null || state.kernels < cost;
    }
  }

  function confirmReboot() {
    const gain = kernelGain(game.state);
    if (gain <= 0) return;
    const lost = game.state.sectors.length > 0 ? 'Fabrik, Credits, Raster und alle Sektoren' : 'Fabrik, Credits und Raster';
    setText($('confirm-text'), `${lost} werden zurückgesetzt. Forschung bleibt. Du erhältst ${formatNumber(gain)} Kernels.`
      + (game.state.casino.chips > 0 ? ' Auch deine Casino-Chips verfallen.' : ''));
    confirmModal.returnValue = '';
    confirmModal.showModal();
  }

  confirmModal.addEventListener('close', () => {
    if (confirmModal.returnValue !== 'ok' || !game.reboot()) return;
    tool = null;
    selected = null;
    brushMode = 'x2';
    brushDir = DIR.E;
    listKey = null;
    closeSheet();
    buildBoard();
    renderBoard();
    refresh();
    toast('System neu gestartet.');
  });

  // --- Node-Details --------------------------------------------------------------

  function renderNodePanel() {
    const node = selectedNode();
    if (!node) { closeSheet(); return; }
    const { state } = game;
    const def = NODE_TYPES[node.type];
    const info = sim().nodeInfo(node.x, node.y);
    setText($('sheet-title'), def.name);
    setText($('node-description'), def.description);
    const effects = {
      overclocker: OVERCLOCK_TEXT,
      amplifier: inContract() ? 'Im Auftrag gibt es kein Verstärkungs-Limit.'
        : `Hier wird jedes Paket höchstens ${sectors.ampLimit()}× verstärkt. Weitere Amplifier lassen es unverändert. ${limitHint()}`,
      bus: 'Nimmt nur eine Zuleitung an. Zum Vereinen dient der Merger.',
      splitter: 'Ist nur ein Ausgang verbunden, geht alles dorthin.',
    };
    setText($('node-effect'), effects[node.type] ?? '');

    const rows = [];
    if (!inContract() && def.maxLevel > 1) rows.push(['Level', `${node.level} / ${def.maxLevel}`]);
    if (node.type === 'source') rows.push(['Pakete/Sek.', formatRate(info.rate)]);
    if (node.type === 'amplifier') rows.push(['Wirkung', ampText(node)]);
    if (node.type === 'overclocker') rows.push(['Beschleunigung', `+${boostText(node)}`]);
    if (node.type === 'core') rows.push(['Wert-Bonus', `+${percent(def.valuePerLevel * (node.level - 1))}`]);
    if (info.boost > 1) rows.push(['Overclock hier', `+${percent(info.boost - 1)}`]);
    setStats($('node-stats'), rows);

    const modes = $('node-modes');
    modes.hidden = node.type !== 'amplifier';
    if (!modes.hidden) {
      const available = inContract() ? contract.offer.amplifierModes : Object.keys(AMPLIFIER_MODES);
      if (modes.dataset.modes !== available.join()) {
        modes.dataset.modes = available.join();
        modes.replaceChildren(...available.map((mode) => {
          const el = button('');
          el.dataset.mode = mode;
          el.addEventListener('click', () => chooseMode(mode));
          return el;
        }));
      }
      for (const el of modes.children) {
        const { label, unlockCost } = AMPLIFIER_MODES[el.dataset.mode];
        const locked = !inContract() && !state.unlockedModes.includes(el.dataset.mode);
        setText(el, locked ? `${label} · ${formatNumber(unlockCost)} CR` : label);
        el.setAttribute('aria-pressed', String((node.mode ?? 'x2') === el.dataset.mode));
      }
    }

    $('node-rotate').hidden = !def.rotatable;
    const upgradeButton = $('sheet-upgrade');
    upgradeButton.hidden = inContract() || def.maxLevel <= 1;
    if (!upgradeButton.hidden) {
      const cost = upgradeCost(state, node, sectors.n);
      setText($('sheet-upgrade-label'), cost === null ? 'Max-Level' : `${formatNumber(cost)} CR`);
      upgradeButton.disabled = cost === null || state.credits < cost;
    }
    setText($('node-remove-label'), inContract() ? 'Entfernen'
      : `Entfernen (+${formatNumber(refundValue(state, node, sectors.n))} CR)`);
  }

  // --- Sheet und Dialoge ----------------------------------------------------------

  const TITLES = { expand: 'Ausbau', contracts: 'Aufträge', prestige: 'System-Reboot' };

  function setTab(name) {
    for (const tab of document.querySelectorAll('.tab')) {
      if (tab.dataset.panel === name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  }

  function renderPanel() {
    if (panel === 'node') renderNodePanel();
    else if (panel === 'expand') sectors.renderPanel();
    else if (panel === 'contracts') renderContractsPanel();
    else if (panel === 'prestige') renderPrestigePanel();
  }

  function openSheet(name) {
    if (!panel) opener = document.activeElement;
    panel = name;
    for (const id of ['node', 'expand', 'contracts', 'prestige']) $(`panel-${id}`).hidden = id !== name;
    if (TITLES[name]) setText($('sheet-title'), TITLES[name]);
    sheet.hidden = false;
    backdrop.hidden = false;
    app.inert = true;
    setTab(name === 'node' ? 'factory' : name);
    renderPanel();
    if (panel) $('sheet-close').focus({ preventScroll: true });
  }

  function closeSheet() {
    if (!panel) return;
    panel = null;
    sheet.hidden = true;
    backdrop.hidden = true;
    app.inert = false;
    setTab('factory');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }

  function showOffline(report) {
    setText($('offline-earned'), formatNumber(report.earned));
    setText($('offline-elapsed'), formatDuration(report.elapsedSeconds));
    setText($('offline-counted'), formatDuration(report.countedSeconds));
    setText($('offline-rate'), percent(report.efficiency));
    $('offline-capped').hidden = !report.capped;
    if (!offlineModal.open) offlineModal.showModal();
    refresh();
  }

  // --- Aktualisieren ---------------------------------------------------------------

  function refresh() {
    renderHud();
    sectors.renderBar();       // nach renderHud(): Raster und Limit des Sektors
    renderPalette();
    renderContext();
    renderContractBar();
    renderPanel();
    casino.refresh();
  }

  function frame(dt, now) {
    if (inContract()) contract.sim.advance(dt);
    renderEvents(now);
    renderPackets(now);
    if (now >= nextRefresh) {
      nextRefresh = now + REFRESH_MS;
      renderBoard();
      refresh();
    } else {
      setText($('credits'), formatNumber(game.state.credits));
    }
  }

  // --- Eingaben ----------------------------------------------------------------------

  cellsEl.addEventListener('click', (event) => {
    const cell = event.target.closest('.cell');
    if (cell) tapCell(Number(cell.dataset.x), Number(cell.dataset.y));
  });
  cellsEl.addEventListener('animationend', (event) => {
    const cell = event.target.closest('.cell');
    const names = FX_BY_ANIMATION[event.animationName];
    if (cell && names) cell.classList.remove(...names);
  });

  for (const el of tools) el.addEventListener('click', () => chooseTool(el.dataset.tool));
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      if (tab.dataset.panel === 'factory') closeSheet();
      else if (tab.dataset.panel === 'casino') { setTab('casino'); casino.open(); }
      else openSheet(tab.dataset.panel);
    });
  }

  $('expand-button').addEventListener('click', () => {
    const cost = expansionCost(game.state);
    if (cost === null) return;
    if (!expandGrid(game.state)) {
      toast(`Zu wenig Credits: Erweitern kostet ${formatNumber(cost)} CR.`);
      return;
    }
    changed();
    toast(`Raster erweitert. Limit jetzt ${sectors.ampLimit()}× je Paket.`);
  });

  $('node-upgrade').addEventListener('click', upgrade);
  $('sheet-upgrade').addEventListener('click', upgrade);
  $('node-details').addEventListener('click', () => openSheet('node'));
  $('node-rotate').addEventListener('click', () => { if (selected) rotate(selected.x, selected.y); });
  $('node-remove').addEventListener('click', () => { if (selected) remove(selected.x, selected.y); });
  $('sheet-close').addEventListener('click', closeSheet);
  backdrop.addEventListener('click', closeSheet);
  $('prestige-button').addEventListener('click', confirmReboot);
  $('contract-exit').addEventListener('click', closeContract);
  $('contract-check').addEventListener('click', checkContract);
  $('contract-reset').addEventListener('click', () => {
    contract.grid.nodes = createTestGrid(contract.offer).nodes;
    selected = null;
    changed();
  });
  // Tipp neben ein Modal schließt es.
  for (const modal of [offlineModal, confirmModal]) {
    modal.addEventListener('click', (event) => {
      if (event.target !== modal) return;
      const box = modal.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX > box.right
        || event.clientY < box.top || event.clientY > box.bottom;
      if (outside) modal.close('cancel');
    });
  }

  document.addEventListener('keydown', (event) => {
    if (casino.isOpen() || offlineModal.open || confirmModal.open || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (panel) closeSheet();
      else if (selected || tool) { selected = null; tool = null; renderBoard(); refresh(); }
      else if (inContract()) closeContract();
    } else if (panel || !selected) {
      return;
    } else if (event.key === 'r' || event.key === 'R') {
      rotate(selected.x, selected.y);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(selected.x, selected.y);
    }
  });

  buildBoard();
  renderBoard();
  refresh();
  return { frame, refresh, toast, showOffline };
}
