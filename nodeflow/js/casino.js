// NODEFLOW // INFINITE – Casino-Regeln: Kasse, Slots, Roulette, Blackjack.
// Kein DOM-Zugriff. Der Zustand liegt in state.casino und wird von state.js
// angelegt und geprüft.
//
// Schutz der Fabrik: Gespielt wird nur mit gekauften Chips. Gewinne laufen NICHT
// über earnCredits(), zählen also weder für Kernels noch für Aufträge. Ein Reboot
// setzt die Chips mit zurück, sonst ließen sich Credits hinüberretten.
//
// Jede Runde ist beim Aufruf entschieden und verbucht, die UI spielt das Ergebnis
// nur ab. Nach jedem Aufruf saveState(): Neuladen ändert dann nichts mehr.
// `rng` liefert Zahlen in [0, 1) und ist für Tests austauschbar.

import { CASINO, ECONOMY, SLOTS } from './config.js';

const clampValue = (v) => Math.min(ECONOMY.maxValue, v);

function secureRandom() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return n / 2 ** 32;
}
const pick = (rng, n) => Math.floor(rng() * n);

// ---------------------------------------------------------------------------
// Zustand

export function createCasino() {
  return {
    chips: 0,
    peak: 0,            // Höchststand seit Kauf, Auszahlung oder Comeback
    reserve: 0,         // Comeback-Topf
    jackpot: 0,         // Jackpot-Topf
    stake: CASINO.minStake,
    bought: 0,          // Bilanz: gekaufte …
    cashed: 0,          // … und ausgezahlte Chips
    blackjack: null,    // laufende Runde: {hands: [{cards, stake, done}], dealer, active}
  };
}

const amount = (v) => (typeof v === 'number' && v > 0 ? clampValue(v) : 0);
const isCard = (c) => Number.isInteger(c) && c >= 0 && c < 52;

function sanitizeRound(raw) {
  if (!raw || !Array.isArray(raw.hands) || raw.hands.length < 1 || raw.hands.length > 2) return null;
  if (!Array.isArray(raw.dealer) || raw.dealer.length !== 1 || !isCard(raw.dealer[0])) return null;
  const hands = [];
  for (const h of raw.hands) {
    if (!h || !Array.isArray(h.cards) || h.cards.length < 2 || h.cards.length > 21) return null;
    if (!h.cards.every(isCard) || amount(h.stake) === 0) return null;
    hands.push({ cards: [...h.cards], stake: Math.floor(amount(h.stake)), done: h.done === true });
  }
  // Gespeichert wird nur, solange eine Hand am Zug ist.
  const active = hands.findIndex((h) => !h.done);
  if (active === -1 || hands.some((h) => !h.done && handTotal(h.cards).total >= 21)) return null;
  return { hands, dealer: [...raw.dealer], active };
}

/** Baut aus beliebigen Daten einen gültigen Casino-Zustand. Wirft nie. */
export function sanitizeCasino(raw) {
  const casino = createCasino();
  if (raw === null || typeof raw !== 'object') return casino;
  for (const key of ['chips', 'peak', 'bought', 'cashed']) casino[key] = Math.floor(amount(raw[key]));
  casino.reserve = amount(raw.reserve);
  casino.jackpot = amount(raw.jackpot);
  casino.stake = Math.max(CASINO.minStake, Math.floor(amount(raw.stake)));
  casino.blackjack = sanitizeRound(raw.blackjack);
  return casino;
}

// ---------------------------------------------------------------------------
// Kasse und Einsatz

/** Chips für einen Anteil der Credits; 0, wenn das unter dem Mindesteinsatz läge. */
export function buyAmount(state, share) {
  const chips = Math.floor(state.credits * share);
  return chips >= CASINO.minStake ? chips : 0;
}

export function buyChips(state, share) {
  const c = state.casino;
  const chips = CASINO.buyShares.includes(share) ? buyAmount(state, share) : 0;
  if (chips === 0) return 0;
  state.credits -= chips;
  c.chips = clampValue(c.chips + chips);
  c.bought = clampValue(c.bought + chips);
  c.peak = c.chips;
  return chips;
}

/** Tauscht alle Chips in Credits. Eine laufende Blackjack-Runde bleibt liegen. */
export function cashOut(state) {
  const c = state.casino;
  const { chips } = c;
  state.credits = clampValue(state.credits + chips);
  c.cashed = clampValue(c.cashed + chips);
  c.chips = 0;
  c.peak = 0;
  return chips;
}

/** Einsatzstufen 10, 20, 50, 100 … */
const LADDER = [];
for (let e = 1; e < 300; e++) for (const m of [1, 2, 5]) LADDER.push(Number(`${m}e${e}`));

/** Größte Stufe, die mit diesen Chips noch geht (mindestens minStake). */
export const topStake = (chips) => LADDER.findLast((s) => s <= chips) ?? CASINO.minStake;

/** Setzt den Einsatz: dir +1/−1 = nächste Stufe, 'max' = alle Chips. */
export function changeStake(state, dir) {
  const c = state.casino;
  let next = dir === 'max' ? c.chips
    : dir > 0 ? LADDER.find((s) => s > c.stake) : LADDER.findLast((s) => s < c.stake);
  next ??= c.stake;
  c.stake = Math.max(CASINO.minStake, next > c.chips ? topStake(c.chips) : next);
}

/** Senkt den Einsatz, wenn die Chips dafür nicht mehr reichen. */
export function fitStake(state) {
  const c = state.casino;
  if (c.stake > c.chips) c.stake = topStake(c.chips);
}

const validStake = (state, stake) => Number.isFinite(stake) && Math.floor(stake) === stake
  && stake >= CASINO.minStake && stake <= state.casino.chips;

/**
 * Verbucht eine Runde, deren Einsatz schon abgezogen ist. Gibt den ausgezahlten
 * Comeback-Bonus zurück (meist 0).
 */
function settle(state, wager, payout, comebackRate) {
  const c = state.casino;
  c.chips = clampValue(c.chips + payout);
  c.reserve = clampValue(c.reserve + wager * comebackRate);
  c.peak = Math.max(c.peak, c.chips);
  const bonus = Math.floor(c.reserve);
  const low = c.chips < c.peak * CASINO.comeback.threshold
    && bonus >= c.peak * CASINO.comeback.minShare;
  if (bonus < CASINO.minStake || !(low || c.chips < CASINO.minStake)) return 0;
  c.reserve -= bonus;
  c.chips = clampValue(c.chips + bonus);
  c.peak = c.chips;
  return bonus;
}

// ---------------------------------------------------------------------------
// Slots

/** Sichtbare drei Zeichen einer Walze bei Stopp-Position `stop`. */
export const reelWindow = (strip, stop) =>
  [0, 1, 2].map((row) => strip[(stop + row) % strip.length]);

/**
 * Wertet ein Bild aus (grid[walze][zeile]).
 * tenths: Summe in Zehnteln des Einsatzes, cells: beteiligte Felder [walze, zeile].
 */
export function evaluateSlot(machine, grid) {
  const wins = [];
  machine.lines.forEach((line, index) => {
    let symbol = null;
    let count = 0;
    for (; count < line.length; count++) {
      const s = grid[count][line[count]];
      if (s === machine.wild) continue;
      if (symbol !== null && s !== symbol) break;
      symbol = s;
    }
    const tenths = machine.pays[symbol]?.[count] ?? 0;
    if (tenths > 0) wins.push({ line: index, symbol, count, tenths, cells: line.slice(0, count).map((row, reel) => [reel, row]) });
  });
  let free = 0;
  const { scatter } = machine;
  if (scatter) {
    const cells = grid.flatMap((reel, r) => reel.flatMap((s, row) => (s === scatter.symbol ? [[r, row]] : [])));
    free = scatter.free[cells.length] ?? 0;
    const tenths = scatter.pays[cells.length] ?? 0;
    if (tenths > 0) wins.push({ line: null, symbol: scatter.symbol, count: cells.length, tenths, cells });
  }
  return { wins, free, tenths: wins.reduce((sum, w) => sum + w.tenths, 0) };
}

/**
 * Dreht einmal, inklusive aller Freispiele. null, wenn der Einsatz nicht geht.
 * spins[0] ist der bezahlte Dreh. win enthält den Jackpot, nicht das Comeback.
 */
export function playSlot(state, id, stake, rng = secureRandom) {
  if (!Object.hasOwn(SLOTS, id) || !validStake(state, stake)) return null;
  const machine = SLOTS[id];
  const c = state.casino;
  c.chips -= stake;
  if (machine.jackpot) c.jackpot = clampValue(c.jackpot + stake * machine.jackpot.rate);

  const spinOnce = (multiplier) => {
    const stops = machine.strips.map((strip) => pick(rng, strip.length));
    const grid = machine.strips.map((strip, i) => reelWindow(strip, stops[i]));
    const { wins, free, tenths } = evaluateSlot(machine, grid);
    return { stops, grid, wins, free, win: Math.floor(stake * tenths * multiplier / 10) };
  };
  const spins = [spinOnce(1)];
  for (let i = 0; i < spins[0].free; i++) spins.push(spinOnce(machine.scatter.multiplier));

  let jackpot = 0;
  if (machine.jackpot && spins[0].wins.some((w) => w.symbol === machine.jackpot.symbol)) {
    jackpot = Math.floor(c.jackpot);
    c.jackpot -= jackpot;
  }
  const win = clampValue(spins.reduce((sum, s) => sum + s.win, jackpot));
  const comeback = settle(state, stake, win, machine.comebackRate);
  return { stake, spins, jackpot, win, comeback };
}

/** Risiko-Karte: verdoppelt oder verliert `stake`, 50:50 ohne Hausvorteil. */
export function gamble(state, stake, rng = secureRandom) {
  if (!validStake(state, stake)) return null;
  state.casino.chips -= stake;
  const won = rng() < 0.5;
  const win = won ? clampValue(stake * 2) : 0;
  const comeback = settle(state, stake, win, 0);
  return { won, win, comeback };
}

// ---------------------------------------------------------------------------
// Roulette (europäisch, eine Null)

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const WHEEL = Object.freeze([
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
]);
export const rouletteColor = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

/** Außenwetten: hit(zahl), pays = Rückzahlung inkl. Einsatz. Zahlen haben die Schlüssel '0'…'36'. */
export const OUTSIDE_BETS = Object.freeze({
  dozen1: { label: '1. 12', pays: 3, hit: (n) => n >= 1 && n <= 12 },
  dozen2: { label: '2. 12', pays: 3, hit: (n) => n >= 13 && n <= 24 },
  dozen3: { label: '3. 12', pays: 3, hit: (n) => n >= 25 },
  red: { label: 'Rot', pays: 2, hit: (n) => RED.has(n) },
  even: { label: 'Gerade', pays: 2, hit: (n) => n > 0 && n % 2 === 0 },
  low: { label: '1–18', pays: 2, hit: (n) => n >= 1 && n <= 18 },
  black: { label: 'Schwarz', pays: 2, hit: (n) => n > 0 && !RED.has(n) },
  odd: { label: 'Ungerade', pays: 2, hit: (n) => n % 2 === 1 },
  high: { label: '19–36', pays: 2, hit: (n) => n >= 19 },
});
const isNumberBet = (key) => /^\d{1,2}$/.test(key) && Number(key) <= 36 && String(Number(key)) === key;

/** bets: {schlüssel: Betrag}. null, wenn eine Wette ungültig oder zu hoch ist. */
export function playRoulette(state, bets, rng = secureRandom) {
  const entries = Object.entries(bets);
  if (!entries.every(([key, v]) => (Object.hasOwn(OUTSIDE_BETS, key) || isNumberBet(key))
    && Number.isFinite(v) && v >= CASINO.minStake && Math.floor(v) === v)) return null;
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  if (!validStake(state, total)) return null;
  state.casino.chips -= total;
  const number = pick(rng, 37);
  const won = entries.filter(([key]) => OUTSIDE_BETS[key]?.hit(number) ?? Number(key) === number);
  const win = clampValue(won.reduce((sum, [key, v]) => sum + v * (OUTSIDE_BETS[key]?.pays ?? 36), 0));
  const comeback = settle(state, total, win, CASINO.roulette.comebackRate);
  return { number, total, win, wonKeys: won.map(([key]) => key), comeback };
}

// ---------------------------------------------------------------------------
// Blackjack (Dealer bleibt bei 17, Blackjack zahlt 3:2, einmal teilen)
//
// Karte = 0…51: rang = karte % 13 (0 = Ass … 12 = König), farbe = karte / 13.
// Gezogen wird wie aus unendlich vielen Decks. Der Dealer zieht seine zweite
// Karte erst nach dem Spieler: verdoppelte und geteilte Einsätze verlieren also
// auch gegen einen Dealer-Blackjack.

const cardValue = (card) => Math.min(10, card % 13 + 1);

export function handTotal(cards) {
  const hard = cards.reduce((sum, card) => sum + cardValue(card), 0);
  const soft = cards.some((card) => card % 13 === 0) && hard <= 11;
  return { total: soft ? hard + 10 : hard, soft };
}
const isNatural = (cards) => cards.length === 2 && handTotal(cards).total === 21;

export function blackjackOptions(state) {
  const { blackjack: round, chips } = state.casino;
  if (!round) return { hit: false, stand: false, double: false, split: false };
  const { cards, stake } = round.hands[round.active];
  const pair = cards.length === 2 && chips >= stake;
  return {
    hit: true,
    stand: true,
    double: pair,
    split: pair && round.hands.length === 1 && cardValue(cards[0]) === cardValue(cards[1]),
  };
}

/** Schließt fertige Hände ab. Liefert das Ergebnis oder null, wenn der Spieler dran ist. */
function continueRound(state, rng) {
  const c = state.casino;
  const round = c.blackjack;
  for (const hand of round.hands) if (handTotal(hand.cards).total >= 21) hand.done = true;
  round.active = round.hands.findIndex((h) => !h.done);
  if (round.active !== -1) return null;

  const { hands, dealer } = round;
  const natural = hands.length === 1 && isNatural(hands[0].cards);
  const draw = () => dealer.push(pick(rng, 52));
  if (natural) draw();
  else if (hands.some((h) => handTotal(h.cards).total <= 21)) {
    while (handTotal(dealer).total < CASINO.blackjack.dealerStands) draw();
  }
  const bank = handTotal(dealer).total;
  const outcomes = hands.map((hand) => {
    const { total } = handTotal(hand.cards);
    if (total > 21) return 'bust';
    if (natural) return isNatural(dealer) ? 'push' : 'natural';
    if (isNatural(dealer)) return 'lose';
    if (bank > 21 || total > bank) return 'win';
    return total === bank ? 'push' : 'lose';
  });
  const factor = { natural: CASINO.blackjack.naturalPays, win: 2, push: 1, lose: 0, bust: 0 };
  const total = hands.reduce((sum, h) => sum + h.stake, 0);
  const win = clampValue(hands.reduce((sum, h, i) => sum + Math.floor(h.stake * factor[outcomes[i]]), 0));
  c.blackjack = null;
  const comeback = settle(state, total, win, CASINO.blackjack.comebackRate);
  return { hands, dealer, outcomes, total, win, comeback };
}

/** Startet eine Runde. false, wenn das nicht geht, sonst {result} (null = Spieler am Zug). */
export function dealBlackjack(state, stake, rng = secureRandom) {
  if (state.casino.blackjack || !validStake(state, stake)) return false;
  state.casino.chips -= stake;
  const card = () => pick(rng, 52);
  state.casino.blackjack = {
    hands: [{ cards: [card(), card()], stake, done: false }], dealer: [card()], active: 0,
  };
  return { result: continueRound(state, rng) };
}

/** action: 'hit' | 'stand' | 'double' | 'split'. Rückgabe wie dealBlackjack. */
export function playBlackjack(state, action, rng = secureRandom) {
  if (!Object.hasOwn(blackjackOptions(state), action) || !blackjackOptions(state)[action]) return false;
  const c = state.casino;
  const round = c.blackjack;
  const hand = round.hands[round.active];
  const card = () => pick(rng, 52);
  if (action === 'hit') {
    hand.cards.push(card());
  } else if (action === 'stand') {
    hand.done = true;
  } else if (action === 'double') {
    c.chips -= hand.stake;
    hand.stake *= 2;
    hand.cards.push(card());
    hand.done = true;
  } else {
    c.chips -= hand.stake;
    // Geteilte Asse bekommen je genau eine Karte.
    const done = hand.cards[0] % 13 === 0;
    round.hands = hand.cards.map((first) => ({ cards: [first, card()], stake: hand.stake, done }));
  }
  return { result: continueRound(state, rng) };
}
