// NODEFLOW // INFINITE – Casino-Oberfläche: Lobby, Kasse, Slots, Roulette, Blackjack.
//
// casino.js entscheidet und verbucht jede Runde sofort. Hier wird das Ergebnis nur
// abgespielt: Solange die Animation läuft, hält `pending` den Gewinn aus der
// Chip-Anzeige heraus. Verlassen bricht nur die Animation ab, nie die Runde.

import { CASINO, SLOTS, SLOT_SYMBOLS } from './config.js';
import {
  WHEEL, OUTSIDE_BETS, rouletteColor, buyAmount, buyChips, cashOut, changeStake, fitStake,
  playSlot, gamble, playRoulette, dealBlackjack, playBlackjack, blackjackOptions, handTotal,
  reelWindow,
} from './casino.js';
import { icon, slotIcon, suitIcon } from './icons.js';
import { $, button, create, decimal, formatNumber, setText } from './dom.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'];
const AUTO_SPINS = 10;
const BIG_WIN = [[100, 'MEGA WIN'], [20, 'BIG WIN']];   // ab dem Vielfachen des Einsatzes
const chipText = (n) => `${formatNumber(n)} ${n === 1 ? 'Chip' : 'Chips'}`;
const percent = (v) => `${decimal.format(v * 100)} %`;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createCasinoUI(game, { toast, onClose }) {
  const root = $('casino');
  const body = $('casino-body');
  const foot = $('casino-foot');

  let view = null;      // {name, refresh()}
  let run = 0;          // zählt hoch, sobald laufende Animationen ungültig werden
  let busy = false;     // Runde wird gerade abgespielt
  let pending = 0;      // verbucht, aber noch nicht angezeigt

  const casino = () => game.state.casino;

  /** Wartet; false, wenn die Ansicht inzwischen verlassen wurde. */
  function wait(ms) {
    const mine = run;
    return new Promise((resolve) => {
      setTimeout(() => resolve(mine === run), reducedMotion() ? Math.min(ms, 150) : ms);
    });
  }

  function reveal(sum) {
    pending = Math.max(0, pending - sum);
    refresh();
  }

  function finish(comeback) {
    pending = 0;
    busy = false;
    fitStake(game.state);
    if (comeback > 0) toast(`Comeback-Bonus: +${chipText(comeback)}`, 4000);
    refresh();
  }

  // --- Rahmen ----------------------------------------------------------------

  function show(name) {
    run++;
    if (pending > 0) toast(`Gutgeschrieben: +${chipText(pending)}`);
    pending = 0;
    busy = false;
    fitStake(game.state);
    body.replaceChildren();
    foot.replaceChildren();
    body.scrollTop = 0;
    root.dataset.view = name;
    foot.hidden = false;
    if (Object.hasOwn(SLOTS, name)) view = slotView(name);
    else view = { lobby: lobbyView, cashier: cashierView, roulette: rouletteView, blackjack: blackjackView }[name]();
    view.name = name;
    $('casino-back').hidden = name === 'lobby';
    refresh();
  }

  function open() {
    root.hidden = false;
    $('app').inert = true;
    show('lobby');
    $('casino-close').focus({ preventScroll: true });
  }

  function close() {
    show('lobby');
    root.hidden = true;
    $('app').inert = false;
    onClose();
    document.querySelector('.tab[data-panel="casino"]').focus({ preventScroll: true });
  }

  function refresh() {
    if (root.hidden || !view) return;
    const c = casino();
    setText($('casino-chips'), formatNumber(Math.max(0, c.chips - pending)));
    setText($('casino-credits'), formatNumber(game.state.credits));
    setText($('casino-reserve'), formatNumber(c.reserve));
    $('casino-cashier').hidden = view.name === 'cashier';
    view.refresh();
  }

  // --- Bausteine ---------------------------------------------------------------

  function action(text, className, onClick) {
    const el = button(`btn ${className}`, text);
    el.addEventListener('click', onClick);
    return el;
  }

  /** Einsatzwahl für die Fußzeile. */
  function stakeControl() {
    const el = create('div', 'stake');
    const change = (dir) => { changeStake(game.state, dir); game.persist(); refresh(); };
    const minus = action('−', 'btn-icon', () => change(-1));
    const plus = action('+', 'btn-icon', () => change(1));
    const max = action('Max', 'btn-small', () => change('max'));
    minus.setAttribute('aria-label', 'Einsatz senken');
    plus.setAttribute('aria-label', 'Einsatz erhöhen');
    const value = create('output');
    const text = create('div', 'stake-value');
    text.append(create('span', 'unit', 'Einsatz'), value);
    el.append(minus, text, plus, max);
    const update = (locked) => {
      const { stake, chips } = casino();
      setText(value, formatNumber(stake));
      minus.disabled = locked || stake <= CASINO.minStake;
      plus.disabled = max.disabled = locked || stake >= chips;
    };
    return { el, update };
  }

  /** Reicht es nicht für den Mindesteinsatz, führt der Hauptknopf zur Kasse. */
  const broke = () => casino().chips < CASINO.minStake;

  function details(title, ...content) {
    const el = create('details', 'casino-info');
    el.append(create('summary', '', title), ...content);
    return el;
  }

  function bigText(text) {
    const el = create('div', 'big-win', text);
    body.append(el);
    setTimeout(() => el.remove(), 1800);
  }

  // --- Lobby ---------------------------------------------------------------------

  function lobbyView() {
    setText($('casino-title'), 'Casino');
    foot.hidden = true;
    const list = create('ul', 'card-list');
    const jackpots = [];
    const add = (name, title, text, meta, art) => {
      const li = create('li');
      const el = button('game-card glass');
      const picture = create('span', 'game-art');
      picture.innerHTML = art;
      const info = create('span', 'game-text');
      const metaEl = create('span', 'card-reward', meta);
      info.append(create('strong', '', title), create('span', 'card-text', text), metaEl);
      el.append(picture, info);
      el.addEventListener('click', () => show(name));
      li.append(el);
      list.append(li);
      return metaEl;
    };
    const symbol = (key) => `<span data-symbol="${key}">${slotIcon(SLOT_SYMBOLS[key].icon)}</span>`;
    const art = { classic: 'S', stream: 'X', jackpot: 'K' };
    for (const [id, m] of Object.entries(SLOTS)) {
      const meta = `Quote ca. ${percent(m.rtp)} · Risiko ${m.risk}`;
      const el = add(id, m.name, m.description, meta, symbol(art[id]));
      if (m.jackpot) jackpots.push([el, meta]);
    }
    add('roulette', 'Roulette', 'Europäisch mit einer Null. Zahlen, Farben, Dutzende.',
      `Quote ca. ${percent(CASINO.roulette.rtp)}`, icon('wheel'));
    add('blackjack', 'Blackjack', 'Näher an 21 als der Dealer. Verdoppeln und Teilen möglich.',
      `Quote bis ca. ${percent(CASINO.blackjack.rtp)}, je nach Spielweise`, icon('cards'));
    body.append(list, create('p', 'note',
      'Gespielt wird nur mit Spielgeld aus deiner Fabrik. Auf Dauer gewinnt das Haus: Von 100 eingesetzten Chips kommen im Schnitt so viele zurück, wie die Quote sagt.'));
    return {
      refresh() {
        for (const [el, meta] of jackpots) {
          const pot = Math.floor(casino().jackpot);
          setText(el, pot > 0 ? `${meta} · Topf ${formatNumber(pot)}` : meta);
        }
      },
    };
  }

  // --- Kasse -----------------------------------------------------------------------

  function cashierView() {
    setText($('casino-title'), 'Kasse');
    foot.hidden = true;
    const row = create('div', 'btn-row');
    const buys = CASINO.buyShares.map((share) => {
      const el = action('', 'btn-buy', () => {
        const chips = buyChips(game.state, share);
        if (chips === 0) return;
        game.persist();
        refresh();
        toast(`${chipText(chips)} gekauft.`);
      });
      const value = create('small');
      el.append(create('b', '', percent(share)), value);
      row.append(el);
      return { share, el, value };
    });
    const out = action('', 'btn-primary btn-wide', () => {
      const chips = cashOut(game.state);
      fitStake(game.state);
      game.persist();
      refresh();
      toast(`${formatNumber(chips)} CR ausgezahlt.`);
    });
    const balance = create('p', 'note');
    const open = create('p', 'note', 'Deine offene Blackjack-Runde bleibt liegen, bis du sie zu Ende spielst.');
    body.append(
      create('h3', '', 'Chips kaufen (Anteil deiner Credits)'), row,
      create('p', 'note', '1 Chip = 1 CR. Deine Fabrik läuft weiter und kann nicht verspielt werden.'),
      create('h3', '', 'Auszahlen'), out, balance, open,
      create('h3', '', 'Gut zu wissen'),
      create('p', 'note', `Comeback-Topf: Ein kleiner Teil jedes Einsatzes wird für dich zurückgelegt. Fallen deine Chips unter ${percent(CASINO.comeback.threshold)} deines Höchststands und ist genug im Topf, bekommst du ihn ausgezahlt.`),
      create('p', 'note', 'Casino-Gewinne zählen nicht für Kernels und Aufträge. Bei einem System-Reboot verfallen Chips und Töpfe, genau wie deine Credits.'),
    );
    return {
      refresh() {
        const c = casino();
        for (const { share, el, value } of buys) {
          const chips = buyAmount(game.state, share);
          setText(value, chips > 0 ? formatNumber(chips) : 'zu wenig');
          el.disabled = chips === 0;
        }
        setText(out, c.chips > 0 ? `${chipText(c.chips)} auszahlen` : 'Keine Chips');
        out.disabled = c.chips === 0;
        open.hidden = !c.blackjack;
        const net = c.cashed + c.chips - c.bought;
        setText(balance, `Bilanz seit dem letzten Reboot: ${net < 0 ? '−' : '+'}${formatNumber(Math.abs(net))} CR`);
      },
    };
  }

  // --- Slots -------------------------------------------------------------------------

  function slotView(id) {
    const machine = SLOTS[id];
    const reels = machine.strips.length;
    setText($('casino-title'), machine.name);

    const cellHtml = (s) => `<div class="slot-cell" data-symbol="${s}">${slotIcon(SLOT_SYMBOLS[s].icon)}</div>`;
    const frameEl = create('div', 'slot glass');
    const pot = create('p', 'slot-pot');
    const win = create('p', 'slot-message', 'Viel Glück!');
    win.setAttribute('role', 'status');
    const windowEl = create('div', 'reels');
    windowEl.style.setProperty('--reels', reels);
    const reelEls = machine.strips.map((strip) => {
      const reel = create('div', 'reel');
      const track = create('div', 'reel-track');
      reel.append(track);
      windowEl.append(reel);
      return { reel, track, symbols: reelWindow(strip, Math.floor(Math.random() * strip.length)) };
    });
    const linesEl = create('div', 'slot-lines');
    linesEl.setAttribute('aria-hidden', 'true');
    windowEl.append(linesEl);
    if (machine.lines.length === 1) windowEl.classList.add('is-single-line');
    frameEl.append(pot, windowEl, win);
    body.append(frameEl, payTable(machine));

    const rest = (r) => {
      r.track.getAnimations().forEach((a) => a.cancel());
      r.track.innerHTML = r.symbols.map(cellHtml).join('');
    };
    reelEls.forEach(rest);

    let auto = 0;
    let lastWin = 0;      // Betrag für die Risiko-Karte
    let gambles = 0;
    const stake = stakeControl();
    const spinButton = action('Drehen', 'btn-primary btn-main', () => {
      if (broke()) show('cashier');
      else spin();
    });
    const autoButton = action('Auto', 'btn-small', () => {
      if (auto > 0) { auto = 0; refresh(); } else { auto = AUTO_SPINS; spin(); }
    });
    const riskButton = action('Risiko', 'btn-small', () => { gambles = 1; refresh(); });
    const playRow = create('div', 'foot-row');
    playRow.append(autoButton, spinButton, riskButton);
    const riskRow = create('div', 'foot-row');
    const guess = (text, className) => action(text, className, playGamble);
    const take = action('Nehmen', 'btn-main', endGamble);
    riskRow.append(guess('Rot', 'btn-red'), guess('Schwarz', 'btn-black'), take);
    foot.append(stake.el, playRow, riskRow);

    function endGamble() {
      lastWin = 0;
      gambles = 0;
      refresh();
    }

    async function playGamble() {
      if (busy) return;
      const result = gamble(game.state, lastWin);
      if (!result) { endGamble(); return; }
      game.persist();
      busy = true;
      pending = result.win + result.comeback;
      win.className = 'slot-message is-tease';
      setText(win, `Karte wird aufgedeckt … ${formatNumber(lastWin)}`);
      refresh();
      if (!await wait(900)) return;
      win.className = `slot-message ${result.won ? 'is-win' : 'is-loss'}`;
      if (result.won) {
        setText(win, `Verdoppelt: ${chipText(result.win)}`);
        lastWin = result.win;
        gambles += 1;
        if (gambles > CASINO.maxGambles) { lastWin = 0; gambles = 0; }
      } else {
        setText(win, 'Leider verloren.');
        lastWin = 0;
        gambles = 0;
      }
      finish(result.comeback);
    }

    function drawLines(wins) {
      const h = 100 / 3;
      const w = 100 / reels;
      linesEl.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${wins
        .filter((x) => x.line !== null)
        .map((x) => `<polyline points="${machine.lines[x.line].slice(0, x.count)
          .map((row, i) => `${(i + 0.5) * w},${(row + 0.5) * h}`).join(' ')}"/>`).join('')}</svg>`;
      for (const [reel, row] of wins.flatMap((x) => x.cells)) {
        reelEls[reel].track.children[row].classList.add('is-win');
      }
    }

    /** Wird die Walze `i` spannend? Hängt nur an dem, was schon zu sehen ist. */
    function isTease(grid, i) {
      if (i < 2) return false;
      if (machine.scatter) {
        const seen = grid.slice(0, i).flat().filter((s) => s === machine.scatter.symbol).length;
        return seen === 2;
      }
      return i === reels - 1 && machine.lines.some((line) => {
        const first = grid[0][line[0]];
        return machine.tease.includes(first) && grid[1][line[1]] === first;
      });
    }

    /** Spielt einen Dreh ab. false, wenn die Ansicht verlassen wurde. */
    async function animate(result) {
      const quick = reducedMotion();
      linesEl.innerHTML = '';
      let time = 0;
      let teased = false;
      const stops = reelEls.map((r, i) => {
        const tease = isTease(result.grid, i);
        teased ||= tease;
        const start = time;
        time += (i === 0 ? 650 : 220) + (tease ? 1300 : 0);
        const strip = machine.strips[i];
        const rolling = Array.from({ length: 10 + Math.round(time / 90) },
          (_, k) => strip[(result.stops[i] + 3 + k) % strip.length]);
        const cells = [...result.grid[i], ...rolling, ...r.symbols];
        r.symbols = result.grid[i];
        r.track.getAnimations().forEach((a) => a.cancel());
        if (!quick) {
          r.track.innerHTML = cells.map(cellHtml).join('');
          const from = -(cells.length - 3) / cells.length * 100;
          r.track.animate(
            [{ transform: `translateY(${from}%)` }, { transform: 'translateY(0)' }],
            { duration: time, easing: tease ? 'cubic-bezier(.15,.55,.3,1)' : 'cubic-bezier(.3,.4,.5,1.03)', fill: 'backwards' },
          );
        }
        return { r, tease, start, end: time };
      });
      let clock = 0;
      for (const { r, tease, start, end } of stops) {
        if (tease && !quick) {
          r.reel.classList.add('is-tease');
          win.className = 'slot-message is-tease';
          setText(win, 'Spannung …');
        }
        if (!await wait(end - Math.max(start, clock))) return false;
        clock = end;
        r.reel.classList.remove('is-tease');
        rest(r);
      }
      if (result.wins.length) drawLines(result.wins);
      return { teased };
    }

    async function spin() {
      if (busy) return;
      const amount = casino().stake;
      const result = playSlot(game.state, id, amount);
      if (!result) { auto = 0; refresh(); return; }
      game.persist();
      busy = true;
      if (auto > 0) auto -= 1;
      lastWin = 0;
      gambles = 0;
      pending = result.win + result.comeback;
      refresh();

      let sum = 0;
      for (const [i, one] of result.spins.entries()) {
        const freeCount = result.spins.length - 1;
        frameEl.classList.toggle('is-free', i > 0);
        win.className = 'slot-message';
        setText(win, i === 0 ? 'Die Walzen drehen sich …'
          : `Freispiel ${i} von ${freeCount} (×${machine.scatter.multiplier}) · ${formatNumber(sum)}`);
        const shown = await animate(one);
        if (!shown) return;
        const jackpot = i === 0 ? result.jackpot : 0;
        const gain = one.win + jackpot;
        sum += gain;
        if (gain > 0) {
          win.className = 'slot-message is-win';
          setText(win, `Gewinn: ${chipText(gain)}`);
          const isJackpot = machine.jackpot && one.wins.some((w) => w.symbol === machine.jackpot.symbol);
          const big = isJackpot ? 'JACKPOT' : BIG_WIN.find(([factor]) => gain >= amount * factor)?.[1];
          if (big) bigText(big);
          reveal(gain);
          if (!await wait(big ? 1800 : freeCount || auto ? 800 : 0)) return;
        } else {
          setText(win, shown.teased ? 'Knapp vorbei.' : 'Kein Gewinn.');
          if (freeCount && !await wait(350)) return;
        }
        if (i === 0 && freeCount > 0) {
          bigText(`${freeCount} FREISPIELE`);
          if (!await wait(1800)) return;
        }
      }
      frameEl.classList.remove('is-free');
      if (result.spins.length > 1) {
        win.className = 'slot-message is-win';
        setText(win, `Freispiele beendet. Gesamt: ${chipText(sum)}`);
      }
      lastWin = result.win;
      finish(result.comeback);
      // Auto hält an, wenn der Einsatz angepasst werden musste.
      if (auto > 0 && casino().stake === amount && !broke()) {
        if (!await wait(500)) return;
        if (auto > 0) spin();
      } else {
        auto = 0;
        refresh();
      }
    }

    return {
      refresh() {
        const risky = gambles > 0;
        const canRisk = !busy && auto === 0 && lastWin >= CASINO.minStake && lastWin <= casino().chips;
        stake.update(busy || risky || auto > 0);
        stake.el.hidden = risky;
        playRow.hidden = risky;
        riskRow.hidden = !risky;
        for (const el of riskRow.children) el.disabled = busy;
        setText(take, `${formatNumber(lastWin)} nehmen`);
        setText(spinButton, broke() && !busy ? 'Zur Kasse' : 'Drehen');
        spinButton.disabled = busy || auto > 0;
        setText(autoButton, auto > 0 ? `Stopp (${auto})` : `Auto ${AUTO_SPINS}×`);
        autoButton.disabled = auto === 0 && (busy || broke());
        riskButton.disabled = !canRisk;
        pot.hidden = !machine.jackpot;
        if (machine.jackpot) {
          const top = machine.pays[machine.jackpot.symbol][3] / 10;
          setText(pot, `Jackpot: ${formatNumber(casino().stake * top + casino().jackpot)}`);
        }
      },
    };
  }

  function payTable(machine) {
    const table = create('dl', 'pays');
    const row = (symbol, pays) => {
      const dt = create('dt');
      dt.innerHTML = `<span data-symbol="${symbol}">${slotIcon(SLOT_SYMBOLS[symbol].icon)}</span>`;
      dt.append(SLOT_SYMBOLS[symbol].name);
      table.append(dt, create('dd', '', Object.entries(pays)
        .map(([count, tenths]) => `${count}× = ${decimal.format(tenths / 10)}`).join('  ·  ')));
    };
    for (const [symbol, pays] of Object.entries(machine.pays).sort((a, b) => b[1][3] - a[1][3])) row(symbol, pays);
    if (machine.scatter) row(machine.scatter.symbol, machine.scatter.pays);
    const notes = [`Angegeben ist das Vielfache des Einsatzes je Linie, gezählt von links. ${
      machine.lines.length === 1 ? 'Es zählt die mittlere Reihe.' : `Alle ${machine.lines.length} Linien spielen immer mit.`}`];
    if (machine.scatter) {
      const { free, multiplier } = machine.scatter;
      notes.push(`Wild ersetzt alles außer Portal. Portale zählen überall: 3, 4 oder 5 bringen ${free[3]}, ${free[4]} oder ${free[5]} Freispiele mit ×${multiplier}.`);
    }
    if (machine.jackpot) {
      notes.push(`Drei Kernels zahlen zusätzlich den Topf aus. In ihn fließen ${percent(machine.jackpot.rate)} jedes Einsatzes.`);
    }
    notes.push('Risiko: Verdopple deinen letzten Gewinn mit 50 % Chance oder verliere ihn.');
    notes.push(`Auszahlungsquote ca. ${percent(machine.rtp)} inklusive Töpfen. Jeder Dreh ist unabhängig vom vorigen.`);
    return details('Gewinnplan und Quoten', table, ...notes.map((n) => create('p', 'note', n)));
  }

  // --- Roulette -------------------------------------------------------------------------

  function rouletteView() {
    setText($('casino-title'), 'Roulette');
    const bets = {};              // Wette -> Betrag, bleibt nach der Runde liegen
    const total = () => Object.values(bets).reduce((sum, v) => sum + v, 0);
    const step = 360 / WHEEL.length;

    const top = create('div', 'wheel-row');
    const wheel = create('div', 'wheel');
    const point = (radius, deg) => {
      const a = (deg - 90) * Math.PI / 180;
      return `${(100 + radius * Math.cos(a)).toFixed(2)} ${(100 + radius * Math.sin(a)).toFixed(2)}`;
    };
    wheel.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><g class="wheel-disc">${WHEEL.map((n, i) => {
      const a = (i - 0.5) * step;
      const b = (i + 0.5) * step;
      return `<path class="is-${rouletteColor(n)}" d="M${point(96, a)}A96 96 0 0 1 ${point(96, b)}L${point(62, b)}A62 62 0 0 0 ${point(62, a)}Z"/>`
        + `<text transform="rotate(${i * step} 100 100)" x="100" y="17">${n}</text>`;
    }).join('')}<circle cx="100" cy="100" r="62"/><path class="wheel-cross" d="M100 60V140M60 100H140"/></g>`
      + '<g class="wheel-ball"><circle cx="100" cy="31" r="5"/></g></svg>';
    const disc = wheel.querySelector('.wheel-disc');
    const ball = wheel.querySelector('.wheel-ball');
    const info = create('div', 'wheel-info');
    const last = create('div', 'wheel-number', '–');
    const message = create('p', 'slot-message', 'Setze auf ein Feld.');
    message.setAttribute('role', 'status');
    const history = create('div', 'wheel-history');
    info.append(last, message, history);
    top.append(wheel, info);

    const table = create('div', 'bet-table');
    const fields = new Map();
    const field = (key, text, className) => {
      const el = button(`bet ${className}`);
      const chip = create('span', 'bet-chip');
      el.append(create('span', '', text), chip);
      el.addEventListener('click', () => placeBet(key));
      fields.set(key, { el, chip, text });
      table.append(el);
    };
    field('0', '0', 'is-green bet-zero');
    for (let row = 0; row < 6; row++) {
      for (let n = row * 6 + 1; n <= row * 6 + 6; n++) field(String(n), String(n), `is-${rouletteColor(n)}`);
      if (row % 2 === 0) field(`dozen${row / 2 + 1}`, OUTSIDE_BETS[`dozen${row / 2 + 1}`].label, 'bet-dozen');
    }
    for (const key of ['red', 'even', 'low', 'black', 'odd', 'high']) {
      field(key, OUTSIDE_BETS[key].label, `bet-outside${key === 'red' || key === 'black' ? ` is-${key}` : ''}`);
    }
    body.append(top, table, details('Quoten',
      create('p', 'note', 'Rückzahlung inklusive Einsatz: einzelne Zahl ×36, Dutzend ×3, Rot/Schwarz, Gerade/Ungerade und Hälften ×2. Bei der Null verlieren alle Außenwetten.'),
      create('p', 'note', `Auszahlungsquote ca. ${percent(CASINO.roulette.rtp)} inklusive Comeback-Topf. Die Kugel hat kein Gedächtnis.`)));

    const stake = stakeControl();
    const clear = action('Leeren', 'btn-small', () => {
      for (const key of Object.keys(bets)) delete bets[key];
      markWins([]);
      refresh();
    });
    const spinButton = action('Drehen', 'btn-primary btn-main', () => {
      if (broke()) show('cashier');
      else spin();
    });
    const row = create('div', 'foot-row');
    row.append(clear, spinButton);
    foot.append(stake.el, row);

    function markWins(keys) {
      for (const [key, { el }] of fields) el.classList.toggle('is-win', keys.includes(key));
    }

    function placeBet(key) {
      if (busy) return;
      markWins([]);
      const { stake: amount, chips } = casino();
      if (total() + amount > chips) {
        toast(broke() ? 'Hol dir zuerst Chips an der Kasse.' : 'So viele Chips hast du nicht.');
        return;
      }
      bets[key] = (bets[key] ?? 0) + amount;
      refresh();
    }

    let discAngle = 0;
    let ballAngle = 0;
    function turn(number) {
      const ms = reducedMotion() ? 1 : 3600;
      const nextDisc = discAngle - 360 - Math.random() * 360;
      const target = nextDisc + WHEEL.indexOf(number) * step;
      // Kugel läuft gegen die Scheibe, mindestens drei Runden.
      const nextBall = target + Math.ceil((ballAngle + 1080 - target) / 360) * 360;
      const go = (el, from, to, easing) => el.animate(
        [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${to}deg)` }],
        { duration: ms, easing, fill: 'forwards' });
      go(disc, discAngle, nextDisc, 'cubic-bezier(.2,.5,.4,1)');
      go(ball, ballAngle, nextBall, 'cubic-bezier(.15,.5,.3,1)');
      discAngle = nextDisc;
      ballAngle = nextBall;
      return ms;
    }

    async function spin() {
      if (busy) return;
      if (total() === 0) { toast('Setze zuerst auf mindestens ein Feld.'); return; }
      const result = playRoulette(game.state, bets);
      if (!result) { toast('So viele Chips hast du nicht. Tippe auf „Leeren“.'); return; }
      game.persist();
      busy = true;
      pending = result.win + result.comeback;
      markWins([]);
      message.className = 'slot-message';
      setText(message, 'Nichts geht mehr …');
      last.className = 'wheel-number';
      setText(last, '…');
      refresh();
      // Auf kleinen Displays liegt das Rad sonst über dem sichtbaren Bereich.
      body.scrollTo({ top: 0, behavior: 'smooth' });
      if (!await wait(turn(result.number) + 150)) return;
      const color = rouletteColor(result.number);
      last.className = `wheel-number is-${color}`;
      setText(last, String(result.number));
      history.prepend(create('span', `is-${color}`, String(result.number)));
      if (history.children.length > 6) history.lastChild.remove();
      markWins(result.wonKeys);
      message.className = `slot-message ${result.win > 0 ? 'is-win' : 'is-loss'}`;
      setText(message, result.win > 0 ? `Zurück: ${chipText(result.win)}` : 'Kein Treffer.');
      if (result.win >= result.total * 20) bigText('BIG WIN');
      finish(result.comeback);
    }

    return {
      refresh() {
        const sum = total();
        stake.update(busy);
        for (const [key, { el, chip, text }] of fields) {
          const amount = bets[key] ?? 0;
          chip.hidden = amount === 0;
          setText(chip, shortNumber(amount));
          const name = `${text}${amount > 0 ? `, gesetzt ${formatNumber(amount)}` : ''}`;
          if (el.getAttribute('aria-label') !== name) el.setAttribute('aria-label', name);
        }
        clear.disabled = busy || sum === 0;
        spinButton.disabled = busy;
        setText(spinButton, broke() && !busy ? 'Zur Kasse' : sum > 0 ? `Drehen · ${formatNumber(sum)}` : 'Drehen');
      },
    };
  }

  /** Höchstens vier Zeichen für die Jetons auf dem Tisch. */
  function shortNumber(n) {
    if (n < 1000) return String(n);
    const units = ['', 'k', 'M', 'G', 'T'];
    const e = Math.floor(Math.log10(n) / 3 + 1e-9);
    if (e >= units.length) return `e${Math.floor(Math.log10(n))}`;
    return `${Math.floor(n / 1000 ** e)}${units[e]}`;
  }

  // --- Blackjack -------------------------------------------------------------------------

  function blackjackView() {
    setText($('casino-title'), 'Blackjack');
    const table = create('div', 'bj-table glass');
    const dealerEl = create('div', 'bj-hand');
    const message = create('p', 'slot-message');
    message.setAttribute('role', 'status');
    const handsEl = create('div', 'bj-hands');
    table.append(create('h3', '', 'Dealer'), dealerEl, message, create('h3', '', 'Du'), handsEl);
    body.append(table, details('Regeln und Quoten',
      create('p', 'note', `Der Dealer bleibt bei ${CASINO.blackjack.dealerStands} stehen und zieht seine zweite Karte erst nach dir. Blackjack zahlt 3:2, Gewinn 1:1, Gleichstand gibt den Einsatz zurück.`),
      create('p', 'note', 'Verdoppeln: doppelter Einsatz, genau eine Karte. Teilen: zwei gleichwertige Karten werden zwei Hände, geteilte Asse bekommen je eine Karte. B, D und K zählen 10, ein Ass 1 oder 11.'),
      create('p', 'note', `Auszahlungsquote mit guter Strategie ca. ${percent(CASINO.blackjack.rtp)}.`)));

    const LABELS = { natural: 'Blackjack!', win: 'Gewonnen', push: 'Gleichstand', lose: 'Verloren', bust: 'Überkauft' };
    let shown = casino().blackjack;   // zuletzt gezeigte Runde, auch nach dem Ende
    let outcomes = null;

    const stake = stakeControl();
    const deal = action('Karten geben', 'btn-primary btn-main', () => {
      if (broke()) show('cashier');
      else step(dealBlackjack(game.state, casino().stake));
    });
    const dealRow = create('div', 'foot-row');
    dealRow.append(deal);
    const act = (name, text, className = '') => action(text, className, () => step(playBlackjack(game.state, name)));
    const moves = {
      hit: act('hit', 'Karte', 'btn-primary'), stand: act('stand', 'Halten'),
      double: act('double', 'Doppeln'), split: act('split', 'Teilen'),
    };
    const moveRow = create('div', 'foot-row bj-moves');
    moveRow.append(...Object.values(moves));
    foot.append(stake.el, dealRow, moveRow);

    const cardEl = (card) => {
      const suit = Math.floor(card / 13);
      const el = create('div', `bj-card${suit === 1 || suit === 2 ? ' is-red' : ''}`);
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', `${['Pik', 'Herz', 'Karo', 'Kreuz'][suit]} ${RANKS[card % 13]}`);
      el.innerHTML = `<b>${RANKS[card % 13]}</b>${suitIcon(suit)}`;
      return el;
    };

    /** Ergänzt nur neue Karten, damit liegende nicht erneut hereinfliegen. */
    function drawHand(el, cards, text) {
      const key = cards.join();
      if (el.dataset.key !== key) {
        const old = el.dataset.key ? el.dataset.key.split(',') : [];
        const keep = old.every((c, i) => String(cards[i]) === c) ? old.length : 0;
        if (keep === 0) el.replaceChildren(create('span', 'bj-total'));
        for (const card of cards.slice(keep)) el.lastChild.before(cardEl(card));
        el.dataset.key = key;
      }
      setText(el.lastChild, text);
    }

    const totalText = (cards) => {
      const { total, soft } = handTotal(cards);
      return soft && total < 21 ? `${total - 10}/${total}` : String(total);
    };

    function draw(dealerCards) {
      if (!shown) return;
      drawHand(dealerEl, dealerCards, totalText(dealerCards));
      while (handsEl.children.length > shown.hands.length) handsEl.lastChild.remove();
      while (handsEl.children.length < shown.hands.length) handsEl.append(create('div', 'bj-hand'));
      const active = casino().blackjack?.active;
      shown.hands.forEach((hand, i) => {
        const el = handsEl.children[i];
        const result = outcomes ? ` · ${LABELS[outcomes[i]]}` : '';
        drawHand(el, hand.cards, `${totalText(hand.cards)} · Einsatz ${formatNumber(hand.stake)}${result}`);
        el.classList.toggle('is-active', shown.hands.length > 1 && active === i);
        el.classList.toggle('is-win', outcomes !== null && ['win', 'natural'].includes(outcomes[i]));
      });
    }

    async function step(turn) {
      if (!turn || busy) return;
      game.persist();
      const { result } = turn;
      if (!result) {
        shown = casino().blackjack;
        outcomes = null;
        prompt();
        draw(shown.dealer);
        refresh();
        return;
      }
      busy = true;
      pending = result.win + result.comeback;
      shown = result;
      outcomes = null;
      message.className = 'slot-message';
      setText(message, 'Der Dealer ist dran …');
      for (let n = 1; n <= result.dealer.length; n++) {
        draw(result.dealer.slice(0, n));
        refresh();
        if (!await wait(600)) return;
      }
      outcomes = result.outcomes;
      draw(result.dealer);
      const net = result.win - result.total;
      message.className = `slot-message ${net > 0 ? 'is-win' : net < 0 ? 'is-loss' : ''}`;
      setText(message, net > 0 ? `Gewinn: +${chipText(net)}`
        : net < 0 ? `Verloren: ${chipText(-net)}` : 'Einsatz zurück.');
      finish(result.comeback);
    }

    function prompt() {
      message.className = 'slot-message';
      setText(message, casino().blackjack ? 'Du bist dran.' : 'Wähle deinen Einsatz.');
    }
    prompt();
    if (shown) draw(shown.dealer);

    return {
      refresh() {
        const playing = casino().blackjack !== null;
        stake.el.hidden = dealRow.hidden = playing;
        moveRow.hidden = !playing;
        stake.update(busy);
        deal.disabled = busy;
        setText(deal, broke() && !busy ? 'Zur Kasse' : 'Karten geben');
        const options = blackjackOptions(game.state);
        for (const [name, el] of Object.entries(moves)) el.disabled = busy || !options[name];
      },
    };
  }

  // --- Eingaben ------------------------------------------------------------------------------

  $('casino-close').addEventListener('click', close);
  $('casino-back').addEventListener('click', () => show('lobby'));
  $('casino-cashier').addEventListener('click', () => show('cashier'));
  document.addEventListener('keydown', (event) => {
    if (root.hidden || event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (view.name === 'lobby') close();
    else show('lobby');
  });

  return { open, refresh, isOpen: () => !root.hidden };
}
