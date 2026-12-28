// Colonia Aurelia – Bedienung: Anzeige, Dialoge und Gesten auf der Karte.
//
// Ein Finger verschiebt (mit Straße, Aquädukt und Mauer: zeichnet), zwei Finger zoomen
// und verschieben. „Ansehen“ und „Abriss“ treffen auch Dächer (view.pick), gebaut wird
// auf dem Bodenfeld (view.cellAt). Ab 44 px je Feld baut ein Tipp aus QUICK_BUILD
// sofort; sonst zeigt er erst eine Vorschau mit „Bauen“ / „Abbrechen“.
//
// Jedes Fenster gehört in `modals`: Solange eines offen ist, steht die Stadt still.

import { BUILDINGS, COMBINED, FREE_LEVEL_ID, MONUMENT_STAGES, SETTINGS, TRADE } from './config.js';
import {
  buildProblem, placeBuilding, demolish, buildingAt, terrainAt, refundValue,
  undo, undoInfo, cityOf, isFree, changeSetting,
} from './state.js';
import { coverageRect } from './engine.js';
import { LEVELS, isUnlocked, levelById, freeLevel, goalStatus } from './levels.js';
import { advice } from './advisor.js';
import {
  describeBuilding, moneyWarning, buildProblemText, eventMessage, eventsRunning, cityNews, goalsNote, rankText, undoText,
} from './texts.js';
import {
  createLayerBar, createSettingsForm, createTradeForm, renderEvents, renderGoalList, renderStock, setSwitch,
} from './panels.js';
import { setIcon } from './icons.js';
import { createBuildMenu, createHandbook } from './catalog.js';
import { createFeast } from './feast.js';

const TAP_CELL = 44;       // ab dieser Feldgröße trifft der Finger sicher
const DRAW_CELL = 32;      // Ziehen folgt dem Finger, das verzeiht kleinere Felder
const DRAG_START = 8;      // Pixel, ab denen ein Tipp zum Ziehen wird
const MIN_PINCH = 12;      // Fingerabstand, unter dem nicht gezoomt wird
const QUICK_BUILD = ['road', 'house', 'aqueduct', 'wall'];
/** Was man über die Karte zieht, mit dem Hinweis beim Wählen. */
const DRAG_BUILD = {
  road: 'Ziehen baut Straßen. Zwei Finger verschieben die Karte.',
  aqueduct: 'Ziehen baut Aquädukte, auch über Straßen, Wasser und Fels.',
  wall: 'Ziehen baut Mauern, über einer Straße entsteht ein Tor. Erst ein geschlossener Ring schützt.',
};
const QUICK_DEMOLISH = ['road', 'aqueduct', 'wall', 'ruin', 'rubble'];
const ADVICE_DELAY = 150;  // ms Ruhe nach einem Umbau, bis der Berater neu nachdenkt
const TOP_BAR = 56;        // Platz der Knöpfe oben auf der Karte

const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== String(text)) el.textContent = text; };
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
function create(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function createUI(game) {
  const { state, view } = game;
  const canvas = $('map');
  const menu = createBuildMenu($('tools'));
  const layerBar = createLayerBar($('layers'), pickLayer);
  const tools = [...document.querySelectorAll('[data-tool]')];
  const modals = {
    goals: $('goals-modal'), missions: $('missions-modal'),
    victory: $('victory-modal'), confirm: $('confirm-modal'),
    start: $('start-modal'), settings: $('settings-modal'), trade: $('trade-modal'),
    tour: $('tour-modal'), handbook: $('handbook-modal'), hazards: $('hazards-modal'),
    dangers: $('dangers-modal'),
  };

  let tool = 'look';
  let selected = null;       // Gebäude, dessen Infos offen sind
  let pending = null;        // {kind: 'build' | 'demolish', type, x, y}
  let layer = null;          // Kennung aus layers.js: Karte ist eingefärbt
  let lastLayer = 'fire';
  let marked = null;         // Gebäude, zu dem der Berater gesprungen ist
  let toastTimer = 0;
  let adviceTimer = 0;
  let currentAdvice = null;
  let damage = '';           // Schäden und Überfall beim letzten Umbau oder Monat
  let confirmAction = null;
  let tourLoading = false;
  let startAction = null;    // was „Starten“ im Startfenster auslöst

  const blocked = () => tourLoading || Object.values(modals).some((m) => m.open);

  /** building oder cell: Dorthin springt ein Tipp auf die Meldung. */
  function toast(text, ms = 2600, building = null, cell = null) {
    const el = $('toast');
    el.textContent = text;
    el.classList.toggle('is-link', building !== null || cell !== null);
    el.onclick = (building || cell) && (() => {
      el.hidden = true;
      if (cell) showCell(cell);
      if (state.city.buildings.includes(building)) jumpTo(building);
    });
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  // --- Anzeige ----------------------------------------------------------------

  function progress() {
    $('month-progress').value = state.city.monthProgress;
  }

  function renderHud() {
    const { city } = state;
    setText($('money'), number.format(city.money));
    $('money').parentElement.classList.toggle('is-low', city.money < 0);
    setText($('population'), number.format(game.info.population));
    setText($('month'), number.format(city.month));
    const goals = game.goals;
    const free = isFree(city);
    setText($('goals-label'), free ? 'Stadt' : 'Ziele');
    setText($('goals-count'), free ? '' : `${goals.filter((g) => g.done).length}/${goals.length}`);
    $('undo-button').disabled = undoInfo(city) === null;
    renderEvents($('events'), eventsRunning(city, game.info), pickEvent);
    const warning = moneyWarning(city, game.info);
    $('warning').hidden = warning === null;
    setText($('warning-text'), warning ?? '');
    progress();
  }

  function pickEvent({ name, text, building, cell }) {
    // Beim getroffenen Gebäude steht alles im Infofeld; eine Meldung verdeckte es nur.
    if (building) jumpTo(building);
    else toast(`${name}: ${text}`, 5000);
    if (cell) showCell(cell);
  }

  function renderSwitches() {
    const { sound, guide } = state.prefs;
    setIcon($('sound-button'), sound ? 'sound-on' : 'sound-off');
    $('sound-button').setAttribute('aria-pressed', String(sound));
    setSwitch($('sound-switch'), sound);
    setSwitch($('guide-switch'), guide);
  }

  // --- Berater ------------------------------------------------------------------

  function renderAdvice() {
    clearTimeout(adviceTimer);
    adviceTimer = 0;
    const on = Boolean(state.city) && state.prefs.guide;
    currentAdvice = on ? advice(state.city, game.info, game.level) : null;
    $('advisor').hidden = !on;
    if (!on) return;
    setText($('advisor-text'), currentAdvice.text);
    $('advisor-go').disabled = !currentAdvice.tool && !currentAdvice.building;
  }

  /** In großen Städten rechnet der Berater einige ms: nicht bei jedem Feld eines Straßenzugs. */
  function planAdvice() {
    clearTimeout(adviceTimer);
    // Ein neuer Schaden oder ein angekündigter Überfall duldet keinen Aufschub.
    const now = [game.info.raid?.arrives, ...state.city.buildings
      .filter((b) => b.burning > 0 || b.cracked > 0 || b.sick > 0 || b.type === 'ruin' || b.type === 'rubble')
      .map((b) => b.id)].join(' ');
    if (now !== damage) {
      damage = now;
      renderAdvice();
      return;
    }
    adviceTimer = setTimeout(renderAdvice, ADVICE_DELAY);
  }

  function followAdvice() {
    if (!currentAdvice) return;
    const { tool: wanted, building: id } = currentAdvice;
    const building = state.city.buildings.find((b) => b.id === id) ?? null;
    if (wanted) {
      chooseTool(wanted);
      menu.show(wanted);
    }
    if (!building) return;
    if (wanted === 'demolish') {
      selected = building;
      pending = { kind: 'demolish', type: building.type, x: building.x, y: building.y };
      renderPanel();
      showCell(building);
    } else if (wanted) {
      marked = building;
      showCell(building);
    } else {
      jumpTo(building);
    }
  }

  function renderTools() {
    for (const el of tools) {
      const type = el.dataset.tool;
      el.setAttribute('aria-pressed', String(type === tool));
      const def = BUILDINGS[type];
      if (!def) continue;
      setText(el.querySelector('.tool-cost'), def.cost);
      el.classList.toggle('is-unaffordable', Boolean(state.city) && state.city.money < def.cost);
    }
    for (const el of document.querySelectorAll('[data-speed]')) {
      el.setAttribute('aria-pressed', String(Number(el.dataset.speed) === state.speed));
    }
  }

  function renderGoals() {
    const { city } = state;
    const { info } = game;
    setText($('goals-title'), game.level.name);
    setText($('goals-text'), game.level.text);
    renderGoalList($('goals-list'), game.goals);
    const note = goalsNote(game.level, city);
    $('goals-note').hidden = note === null;
    setText($('goals-note'), note ?? '');
    const rank = rankText(city, info);
    setText($('rank-name'), rank.name);
    setText($('rank-note'), rank.note);
    renderGoalList($('rank-goals'), info.rank.goals);
    renderStock($('stock-list'), city, info);
    setText($('stat-soldiers'), number.format(info.defence));
    setText($('stat-workers'), `${info.workforce} / ${info.jobs}`);
    setText($('stat-taxes'), number.format(info.taxes));
    setText($('stat-upkeep'), number.format(info.upkeep));
    setText($('stat-trade'), number.format(info.trade.income - info.trade.cost));
    $('goals-list').hidden = game.goals.length === 0;
    setText($('restart-label'), isFree(city) ? 'Neue Karte anlegen' : 'Mission neu starten');
  }

  function showPanel({ title, text = '', rows = [], problems = [] }, confirmLabel = null, enabled = true) {
    setText($('info-title'), title);
    setText($('info-text'), text);
    $('info-rows').replaceChildren(...rows.flatMap(([term, value]) =>
      [create('dt', '', term), create('dd', '', value)]));
    $('info-problems').replaceChildren(...problems.map((p) => create('li', '', p)));
    $('info-actions').hidden = confirmLabel === null;
    if (confirmLabel !== null) {
      setText($('info-confirm'), confirmLabel);
      $('info-confirm').disabled = !enabled;
    }
    $('info').hidden = false;
  }

  function closePanel() {
    selected = null;
    pending = null;
    marked = null;
    $('info').hidden = true;
    game.requestDraw();
  }

  /** Zeichnet das offene Infofeld neu; nach Monatswechsel kann sich alles ändern. */
  function renderPanel() {
    const { city } = state;
    if (selected && !city.buildings.includes(selected)) closePanel();
    if (selected && !pending) {
      showPanel(describeBuilding(city, game.info, selected));
    } else if (pending?.kind === 'build') {
      const { type, x, y } = pending;
      const def = BUILDINGS[type];
      const problem = buildProblem(city, type, x, y);
      showPanel({
        title: `${def.name} bauen?`,
        text: `Kostet ${def.cost} Denare. ${def.description}`,
        problems: problem ? [buildProblemText(problem, type)] : [],
      }, 'Bauen', !problem);
    } else if (pending) {
      const { type, x, y } = pending;
      const clearCost = terrainAt(city, x, y).clearCost;
      if (type) {
        const refund = refundValue(buildingAt(city, x, y));
        const left = COMBINED[type] ? ` Stehen bleibt: ${BUILDINGS[COMBINED[type].leaves].name}.` : '';
        showPanel({
          title: `${BUILDINGS[type].name} abreißen?`,
          text: (type === 'ruin' || type === 'rubble' ? 'Der Abriss ist kostenlos.'
            : refund > 0 ? `Du bekommst ${refund} Denare zurück.` : 'Dafür gibt es nichts zurück.') + left,
        }, 'Abreißen');
      } else {
        const poor = city.money < clearCost;
        showPanel({ title: 'Wald roden?', text: `Kostet ${clearCost} Denare.`, problems: poor ? ['Zu wenig Denare.'] : [] }, 'Roden', !poor);
      }
    }
    $('info-trade').hidden = pending !== null || selected?.type !== 'harbour';
  }

  function refresh() {
    if (!state.city) return;
    renderHud();
    renderTools();
    renderPanel();
    if (modals.goals.open) renderGoals();
    if (layer) layerBar.set(layer, state.city, game.info);
    planAdvice();
  }

  /** Monatsberichte: Brände und Ereignisse melden, Aufstiege hören lassen. */
  function report(reports) {
    const news = [];
    let finished = false;
    for (const month of reports) {
      if (month.upgraded.length > 0) game.sound.play('upgrade');
      // Das fertige Wahrzeichen bekommt statt der Meldung ein Fest.
      const done = month.stageDone === MONUMENT_STAGES.length;
      finished ||= done;
      news.push(...cityNews(done ? { ...month, stageDone: null } : month, state.city, game.info));
      for (const event of month.started) {
        const { title, text, good } = eventMessage(event, state.city);
        news.push({ title, text, sound: good ? 'good' : 'bad', building: null });
      }
    }
    if (finished) showFeast();
    if (news.length === 0) return;
    // Eine Meldung für alles; Klang und Sprung gehören zum Dringendsten, das vorne steht.
    toast(news.map(({ title, text }) => `${title}. ${text}`).join('\n'), 6000, news[0].building, news[0].cell ?? null);
    if (!finished) game.sound.play(news[0].sound);
  }

  // --- Karte einfärben ----------------------------------------------------------

  /** id = null: Karte wieder normal zeigen. */
  function pickLayer(id) {
    layer = id;
    if (id) {
      lastLayer = id;
      closePanel();
    }
    $('layer-button').setAttribute('aria-pressed', String(id !== null));
    layerBar.set(id, state.city, game.info);
    game.requestDraw();
  }

  /** Was die Karte zusätzlich zeichnen soll. */
  function overlay() {
    if (pending?.kind === 'build') {
      const { type, x, y } = pending;
      return {
        ghost: { type, x, y, ok: !buildProblem(state.city, type, x, y) },
        coverage: coverageRect(type, x, y),
        layer,
      };
    }
    return {
      selected: selected ?? marked,
      coverage: selected ? coverageRect(selected.type, selected.x, selected.y) : null,
      layer,
    };
  }

  /** Rückt ein Feld in die Mitte dessen, was Infofeld und Knöpfe von der Karte frei lassen. */
  function showCell({ x, y }) {
    const map = canvas.getBoundingClientRect();
    view.centerOn(x, y);
    if (!$('info').hidden) {
      const info = $('info').getBoundingClientRect();
      const above = info.top - map.top - TOP_BAR;
      const beside = map.right - info.right;
      // Hochformat: Platz über dem Infofeld. Querformat: rechts daneben.
      if (Math.min(beside, map.height - TOP_BAR) > Math.min(above, map.width)) {
        view.panBy(info.right + beside / 2 - (map.left + map.width / 2), TOP_BAR / 2);
      } else {
        view.panBy(0, TOP_BAR + above / 2 - map.height / 2);
      }
    }
    game.requestDraw();
  }

  /** Verschiebt die Karte nur, falls das Infofeld die angetippte Stelle verdeckt. */
  function reveal(cell, { clientX, clientY }) {
    const info = $('info').getBoundingClientRect();
    const gap = view.cellSize;
    if (clientY < info.top - gap || clientX > info.right + gap || clientX < info.left - gap) return;
    showCell(cell);
  }

  function jumpTo(building) {
    chooseTool('look');
    selected = building;
    renderPanel();
    showCell(building);
  }

  /** Nach dem Drehen des Geräts liegt das Infofeld woanders. */
  let wide = null;
  function resized() {
    const now = innerWidth > innerHeight;
    const turned = wide !== null && now !== wide;
    wide = now;
    if (turned && !$('info').hidden && (pending || selected)) showCell(pending ?? selected);
  }

  // --- Bauen und Ansehen --------------------------------------------------------

  function build(type, x, y) {
    const problem = buildProblem(state.city, type, x, y);
    if (problem) {
      toast(buildProblemText(problem, type));
      return false;
    }
    placeBuilding(state.city, type, x, y);
    game.sound.play('build');
    game.changed();
    return true;
  }

  function tap({ x, y }, event) {
    const { city } = state;
    const building = buildingAt(city, x, y);
    const close = view.cellSize >= TAP_CELL;

    if (tool === 'look') {
      closePanel();
      if (!building) return;
      selected = building;
    } else if (tool === 'demolish') {
      const forest = !building && terrainAt(city, x, y).clearCost !== undefined;
      if (!building && !forest) {
        closePanel();
        toast('Hier gibt es nichts abzureißen.');
        return;
      }
      if (close && QUICK_DEMOLISH.includes(building?.type)) {
        closePanel();
        demolish(city, x, y);
        game.sound.play('demolish');
        game.changed();
        return;
      }
      selected = building;
      pending = { kind: 'demolish', type: building?.type ?? null, x, y };
    } else {
      // Zweiter Tipp auf die Vorschau bestätigt.
      if (pending?.kind === 'build' && pending.type === tool && pending.x === x && pending.y === y) {
        confirmPending();
        return;
      }
      if (close && QUICK_BUILD.includes(tool)) {
        closePanel();
        build(tool, x, y);
        return;
      }
      selected = null;
      pending = { kind: 'build', type: tool, x, y };
    }
    renderPanel();
    reveal({ x, y }, event);
    game.requestDraw();
  }

  function confirmPending() {
    if (!pending) return;
    const { kind, type, x, y } = pending;
    if (kind === 'build') {
      if (build(type, x, y)) closePanel();
    } else if (demolish(state.city, x, y)) {
      closePanel();
      game.sound.play('demolish');
    } else {
      toast('Zu wenig Denare.');
      return;
    }
    game.changed();
  }

  function chooseTool(name) {
    tool = name;
    closePanel();
    renderTools();
    if (DRAG_BUILD[name]) toast(DRAG_BUILD[name], name === 'wall' ? 5000 : undefined);
  }

  $('undo-button').addEventListener('click', () => {
    const done = state.city && undo(state.city);
    if (!done) return;
    closePanel();
    game.sound.play('undo');
    toast(undoText(done));
    game.changed();
  });

  // --- Gesten ---------------------------------------------------------------------

  const pointers = new Map();     // id -> {x, y}
  let gesture = null;             // {startX, startY, moved, multi, mode, cell}; zugleich ein Bauschritt

  const midpoint = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  /** Straße, Aquädukt oder Mauer auf dem Feld, falls möglich. false = Geld reicht nicht (mehr). */
  function paveCell({ x, y }) {
    const problem = buildProblem(state.city, tool, x, y);
    if (problem === 'money') {
      toast(buildProblemText(problem, tool));
      return false;
    }
    if (!problem) {
      placeBuilding(state.city, tool, x, y, gesture);
      game.sound.play('build');
      game.changed();
    }
    return true;
  }

  /** Baut bis zum Zielfeld, Schritt für Schritt ohne diagonale Lücken. */
  function paveTo(target) {
    const at = { ...gesture.cell };
    while (at.x !== target.x || at.y !== target.y) {
      if (Math.abs(target.x - at.x) >= Math.abs(target.y - at.y)) at.x += Math.sign(target.x - at.x);
      else at.y += Math.sign(target.y - at.y);
      if (!paveCell(at)) {
        gesture.mode = 'done';
        return;
      }
    }
    gesture.cell = at;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!state.city || (event.pointerType === 'mouse' && event.button > 2)) return;
    // Ein erster Finger beginnt neu: iOS meldet das Ende einer Berührung nicht immer.
    if (event.isPrimary) {
      pointers.clear();
      gesture = null;
    }
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      gesture = {
        startX: event.clientX, startY: event.clientY, moved: false, multi: false,
        mode: null, button: event.button, cell: view.cellAt(event.clientX, event.clientY),
      };
    } else if (gesture) {
      gesture.multi = true;
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = pointers.get(event.pointerId);
    if (!point || !gesture) return;
    const next = { x: event.clientX, y: event.clientY };
    if (pointers.size >= 2) {
      const before = midpoint();
      pointers.set(event.pointerId, next);
      const after = midpoint();
      view.panBy(after.x - before.x, after.y - before.y);
      // Zwei Finger auf einem Punkt ergäben 0 oder unendlich als Faktor.
      if (before.d >= MIN_PINCH && after.d >= MIN_PINCH) view.zoomAt(after.d / before.d, after.x, after.y);
      game.requestDraw();
      return;
    }
    if (!gesture.moved) {
      if (Math.hypot(next.x - gesture.startX, next.y - gesture.startY) < DRAG_START) return;
      gesture.moved = true;
      const draws = Object.hasOwn(DRAG_BUILD, tool) && !gesture.multi && gesture.button === 0
        && gesture.cell && view.cellSize >= DRAW_CELL;
      gesture.mode = draws ? 'draw' : 'pan';
      if (draws) {
        closePanel();
        if (!paveCell(gesture.cell)) gesture.mode = 'done';
      }
    }
    if (gesture.mode === 'draw' && !gesture.multi) {
      const cell = view.cellAt(next.x, next.y);
      if (cell) paveTo(cell);
    } else if (gesture.mode === 'pan' || gesture.multi) {
      view.panBy(next.x - point.x, next.y - point.y);
      game.requestDraw();
    }
    pointers.set(event.pointerId, next);
  });

  function release(event, cancelled) {
    if (!pointers.delete(event.pointerId) || pointers.size > 0 || !gesture) return;
    const { moved, multi, button } = gesture;
    gesture = null;
    if (cancelled || moved || multi || button !== 0) return;
    const onThing = tool === 'look' || tool === 'demolish';
    const cell = onThing ? view.pick(event.clientX, event.clientY)
      : view.cellAt(event.clientX, event.clientY);
    if (cell) tap(cell, event);
  }
  canvas.addEventListener('pointerup', (event) => release(event, false));
  canvas.addEventListener('pointercancel', (event) => release(event, true));
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (!state.city || !Number.isFinite(event.deltaY)) return;
    view.zoomAt(Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) / 400), event.clientX, event.clientY);
    game.requestDraw();
  }, { passive: false });

  // --- Dialoge ---------------------------------------------------------------------

  function ask(text, action) {
    confirmAction = action;
    setText($('confirm-text'), text);
    modals.confirm.returnValue = '';
    modals.confirm.showModal();
  }
  modals.confirm.addEventListener('close', () => {
    const action = confirmAction;
    confirmAction = null;
    if (modals.confirm.returnValue === 'ok') action?.();
    else if (!state.city) showMissions();
  });

  /** Weiter mit der offenen oder abgelegten Stadt dieser Art. */
  function resume(city) {
    modals.missions.close();
    if (city !== state.city) game.switchCity();
  }

  /** Startfenster: Schwierigkeit und Ereignisse wählen; level = null: freies Spiel. */
  function openStart(level) {
    const free = level === null;
    const { name, text } = level ?? levelById(FREE_LEVEL_ID);
    setText($('start-title'), name);
    setText($('start-text'), text);
    // Nur Namen und Zahlen der Ziele: Die Stadt gibt es noch nicht.
    const goals = free ? [] : goalStatus(level, { money: 0, stock: { grain: 0 } },
      { population: 0, houses: [], trade: { income: 0 } });
    $('start-goals').hidden = free;
    $('start-goals').replaceChildren(...goals.map(({ label, need }) => {
      const li = create('li');
      li.append(create('span', '', label), create('span', '', number.format(need)));
      return li;
    }));
    const settings = { ...state.prefs.city };
    const showNote = () => {
      const note = free ? null : goalsNote(level, { settings });
      $('start-note').hidden = note === null;
      setText($('start-note'), note ?? '');
    };
    const form = createSettingsForm(settings, {
      free, safe: level?.safe === true, peaceful: level?.peaceful === true, onChange: showNote,
    });
    showNote();
    $('start-form').replaceChildren(form.el);
    startAction = () => {
      const start = () => {
        modals.start.close();
        modals.missions.close();
        game.openMission(level ?? freeLevel({ ...form.map, seed: Math.floor(Math.random() * 2 ** 32) }), settings);
      };
      // Mission und freies Spiel haben je einen Platz; verloren geht nur die Stadt derselben Art.
      const lost = cityOf(state, free);
      if (!lost?.buildings.length) start();
      else if (free) ask('Deine jetzige freie Stadt geht dabei verloren. Neue Karte anlegen?', start);
      else ask(`Deine Stadt in „${levelById(lost.levelId).name}“ geht dabei verloren. Mission starten?`, start);
    };
    modals.start.showModal();
    modals.start.scrollTop = 0;
  }
  $('start-confirm').addEventListener('click', () => startAction?.());
  $('start-cancel').addEventListener('click', () => modals.start.close());

  const cityText = (city) => (city === state.city ? 'Läuft – antippen zum Weiterspielen'
    : `Wartet in Monat ${number.format(city.month)} – antippen zum Weiterspielen`);

  function showMissions() {
    const running = cityOf(state, false);
    const freeCity = cityOf(state, true);
    setText($('free-status'), freeCity ? cityText(freeCity) : 'Ohne Ziele, auf einer eigenen Karte');
    $('mission-list').replaceChildren(...LEVELS.map((level, i) => {
      const open = isUnlocked(state, i);
      const best = state.completed[level.id];
      const mine = running?.levelId === level.id;
      const status = mine ? cityText(running)
        : best !== undefined ? `Geschafft in ${best} Monaten`
          : open ? 'Offen' : 'Erst die vorige Mission abschließen';
      const button = create('button', 'mission');
      button.type = 'button';
      button.disabled = !open && !mine;
      button.append(create('strong', '', `${i + 1}. ${level.name}`), create('span', '', status));
      button.addEventListener('click', () => (mine ? resume(running) : openStart(level)));
      const li = create('li');
      li.append(button);
      return li;
    }));
    if (!modals.missions.open) modals.missions.showModal();
  }
  $('free-button').addEventListener('click', () => {
    const city = cityOf(state, true);
    if (city) resume(city);
    else openStart(null);
  });
  // Ohne offene Stadt muss eine Mission gewählt werden.
  modals.missions.addEventListener('close', () => { if (!state.city) showMissions(); });

  function openGoals() {
    renderGoals();
    modals.goals.showModal();
    modals.goals.scrollTop = 0;    // der vorgewählte Knopf steht ganz unten
  }

  const feast = createFeast($('feast'));

  function showVictory() {
    $('feast').hidden = true;
    setText($('victory-title'), 'Ziel erreicht!');
    setText($('victory-text'), `„${game.level.name}“ in ${state.city.month} Monaten geschafft.`);
    openVictory();
  }

  function openVictory() {
    for (const modal of [modals.goals, modals.settings, modals.trade]) modal.close();
    game.sound.play('victory');
    modals.victory.returnValue = '';
    if (!modals.victory.open) modals.victory.showModal();
  }

  /** Fest zum fertigen Wahrzeichen. Gewinnt die Stadt im selben Monat die Mission, teilen sich beide das Fenster. */
  function showFeast() {
    const won = modals.victory.open;
    setText($('victory-title'), 'Die Säule der Aurelia steht!');
    setText($('victory-text'), `${won ? `${$('victory-text').textContent} ` : ''}Die ganze Stadt feiert ihr Wahrzeichen, vollendet in Monat ${number.format(state.city.month)}. ${
      won ? 'Du kannst hier ohne Ende weiterbauen.' : 'Weiterbauen kannst du ohne Ende.'}`);
    $('feast').hidden = false;
    if (!won) openVictory();
    feast.start();
    const monument = state.city.buildings.find((b) => b.type === 'monument');
    if (monument) showCell(monument);
  }
  modals.victory.addEventListener('close', () => {
    feast.stop();
    if (modals.victory.returnValue === 'missions') showMissions();
  });

  $('goals-button').addEventListener('click', () => { if (state.city) openGoals(); });
  $('restart-button').addEventListener('click', () => {
    modals.goals.close();
    openStart(isFree(state.city) ? null : game.level);
  });
  $('missions-button').addEventListener('click', () => {
    modals.goals.close();
    showMissions();
  });

  $('settings-button').addEventListener('click', () => {
    const { settings } = state.city;
    const risks = ['hazards', 'dangers', 'raids'];
    const before = Object.fromEntries(risks.map((id) => [id, settings[id]]));
    const form = createSettingsForm(settings, {
      running: true,
      safe: game.level.safe === true,
      peaceful: game.level.peaceful === true,
      onChange() {
        // Die nächste Stadt beginnt mit den zuletzt gewählten Reglern. Gefahren zählen nur, wenn
        // sie hier gewählt wurden: In alten Städten und der ersten Mission sind sie ohne Zutun aus.
        const kept = Object.fromEntries(risks.map((id) => [id, settings[id] === before[id] ? state.prefs.city[id] : settings[id]]));
        for (const id of risks) before[id] = settings[id];
        state.prefs.city = { ...settings, startMoney: state.prefs.city.startMoney, ...kept };
        game.changed();
      },
    });
    $('settings-form').replaceChildren(form.el);
    modals.goals.close();
    modals.settings.showModal();
  });

  function openTrade() {
    const form = createTradeForm(state.city, game.info, () => {
      game.changed();
      form.refresh(game.info);
    });
    const { harbours } = game.info.trade;
    setText($('trade-text'), harbours === 0
      ? 'Kein Hafen ist in Betrieb. Er braucht Wasser nebenan, eine Straße und Arbeiter. Was du hier einstellst, gilt, sobald er läuft.'
      : `${harbours === 1 ? 'Ein Hafen bewegt' : `${harbours} Häfen bewegen`} bis zu ${harbours * TRADE.amount} Stück je Ware und Monat. Verkauft wird, was über das halbe Lager hinausgeht, gekauft bis zum halben Lager.`);
    $('trade-form').replaceChildren(form.el);
    modals.goals.close();
    modals.trade.showModal();
  }
  $('trade-button').addEventListener('click', openTrade);
  $('info-trade').addEventListener('click', openTrade);

  $('handbook-button').addEventListener('click', () => {
    $('handbook-body').replaceChildren(createHandbook());
    modals.goals.close();
    modals.handbook.showModal();
    modals.handbook.scrollTop = 0;
  });

  /** Einmaliges Angebot an ältere Städte: Brände, weitere Gefahren und Überfälle, in einem Fenster. */
  let offered = [];          // Regler, um die es im offenen Fenster geht
  function offerRisks() {
    const { city } = state;
    if (!city || game.level.safe || blocked()) return;
    const off = (id) => city.settings[id] === 'off';
    const fires = city.offerHazards && off('hazards');
    const more = city.offerDangers && off('dangers') && off('raids');
    const raids = more && !game.level.peaceful;
    offered = [fires && 'hazards', more && 'dangers', raids && 'raids'].filter(Boolean);
    if (offered.length === 0) return;
    const modal = more ? modals.dangers : modals.hazards;
    if (more) {
      $('dangers-fires').hidden = !fires;
      $('dangers-raids').hidden = !raids;
      $('dangers-only').hidden = !raids;
      setText($('dangers-title'), raids ? 'Neu: Gefahren und Überfälle' : 'Neu: Gefahren und Schutz');
      setText($('dangers-all'), raids ? 'Alles einschalten' : 'Einschalten');
    }
    modal.returnValue = '';
    modal.showModal();
  }
  function answerOffer(answer) {
    const { city, prefs } = state;
    city.offerHazards = false;
    city.offerDangers = false;
    const wanted = offered.filter((id) => answer === 'all' || (answer === 'dangers' && id !== 'raids'));
    offered = [];
    for (const id of wanted) changeSetting(city.settings, id, prefs.city[id] === 'off' ? 'normal' : prefs.city[id]);
    if (wanted.length > 0) {
      menu.show('firehouse');
      toast(`Eingeschaltet: ${wanted.map((id) => SETTINGS[id].name).join(', ')}. Was davor schützt, findest du unter „Sicherheit“.`, 5000);
    }
    game.changed();
  }
  for (const modal of [modals.hazards, modals.dangers]) {
    modal.addEventListener('close', () => answerOffer(modal.returnValue));
  }

  /** Der Rundgang ist groß und wird erst jetzt geladen; bis dahin steht die Stadt schon still. */
  $('tour-button').addEventListener('click', async () => {
    if (tourLoading) return;
    modals.goals.close();
    toast('Der Rundgang wird vorbereitet …');
    tourLoading = true;
    let tour = null;
    try {
      tour = await import('./tour.js');
    } catch {
      toast('Der Rundgang ließ sich nicht laden. Prüfe die Verbindung und versuche es noch einmal.', 5000);
    } finally {
      tourLoading = false;
    }
    tour?.openTour(modals.tour, state.city, game.info);
  });

  // Tipp neben ein Fenster schließt es.
  for (const modal of Object.values(modals)) {
    modal.addEventListener('click', (event) => {
      if (event.target !== modal) return;
      const box = modal.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX > box.right
        || event.clientY < box.top || event.clientY > box.bottom;
      if (outside && (modal !== modals.missions || state.city)) modal.close();
    });
  }

  // --- Knöpfe -----------------------------------------------------------------------

  for (const el of tools) el.addEventListener('click', () => chooseTool(el.dataset.tool));
  for (const el of document.querySelectorAll('[data-speed]')) {
    el.addEventListener('click', () => {
      state.speed = Number(el.dataset.speed);
      game.persist();
      renderTools();
    });
  }
  function toggleSound() {
    state.prefs.sound = !state.prefs.sound;
    game.sound.setEnabled(state.prefs.sound);
    renderSwitches();
    game.persist();
  }
  function toggleGuide() {
    state.prefs.guide = !state.prefs.guide;
    renderSwitches();
    renderAdvice();
    game.persist();
  }
  $('sound-button').addEventListener('click', toggleSound);
  $('sound-switch').addEventListener('click', toggleSound);
  $('guide-switch').addEventListener('click', toggleGuide);
  $('advisor-go').addEventListener('click', followAdvice);
  $('advisor-close').addEventListener('click', () => {
    toggleGuide();
    toast('Berater ausgeblendet. Du findest ihn unter „Einstellungen“ wieder.', 4000);
  });
  $('layer-button').addEventListener('click', () => { if (state.city) pickLayer(layer ? null : lastLayer); });
  $('info-close').addEventListener('click', closePanel);
  $('info-cancel').addEventListener('click', closePanel);
  $('info-confirm').addEventListener('click', confirmPending);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || blocked()) return;
    if (!$('info').hidden) closePanel();
    else if (layer) pickLayer(null);
  });

  renderTools();
  renderSwitches();
  resized();
  return {
    toast, refresh, progress, report, overlay, blocked, resized, showMissions, showVictory, offerRisks,
    /** Nach dem Wechsel der Stadt. */
    reset() {
      chooseTool('look');
      pickLayer(null);
      // Gleiche Ereignisse in zwei Städten meinen verschiedene Gebäude.
      delete $('events').dataset.key;
      renderAdvice();
      $('toast').hidden = true;
    },
  };
}
