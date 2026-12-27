// Flipper – Regeln einer Kugel: Punkte, Aufgaben, Multiball, Bonus, Finale. Kein DOM.
//
// Nutzung, je Kugel ein neues Objekt
//   const rules = new Rules(table, machine, run)   run = state.run (state.js), wird nur gelesen
//   rules.start()                                  legt die Kugel an den Abschuss
//   je Frame: machine.advance(dt, input)
//             const events = machine.drainEvents()     (auch für den Ton)
//             rules.update(events)
//             for (const e of rules.drainEvents()) …   für Anzeige und Ton
//   Beim ersten 'launched' der Physik launchBall(state) aufrufen und speichern.
//   Nach 'ballOver' saveBall(state, rules.result) aufrufen und speichern, erst dann die
//   Abrechnung zeigen. 'trophy' mit unlockTrophy(state, e.id) buchen.
//   Zeit zählt allein nach machine.clock; Pause heißt: advance() nicht aufrufen.
//
// Anzeige
//   score, factor, bonus, tilted
//   mission      { mission, hits, left } oder null, finale { open: Set, left } oder null
//   multiball    { lit: Set der Rampen mit Jackpot } oder null
//   saverLeft    Sekunden; vor dem ersten Treffer die volle Zeit, 0 = vorbei;
//                nach einer geschafften Aufgabe leuchtet der Retter wieder
//   missionState(id)   'open' | 'ready' (Finale wartet) | 'active' | 'done'
//   lamps()      Map Bauteil-id -> 'on' | 'blink'
//
// Ereignisse { type, text?, points?, id? }
//   score         Punkte für einen Treffer (id = Bauteil), mit text bei Besonderem
//   missionStart, missionDone, missionFailed   id = Aufgabe
//   light         etwas ist jetzt offen: Losbude, Finale, Bonus-Faktor { factor }
//   lock          { count, need }     multiball      jackpot { super }
//   combo         { count }           ballSaved      extraBall { count }
//   finale, finaleWon, finaleFailed   trophy { id }
//   bonus         { points, base, factor }, nur ohne Tilt    ballOver { points: Gesamtstand }
//
// Fortschritt je Spieler (progress, nur Zahlen): done:<id>, hits:<id>, missions, locks,
//   lockLit, extra (verdiente Zusatzkugeln), warnings, tickets. Beim Lesen begrenzt.

import { PARTS, RULES, SCORING as S, DIFFICULTIES } from './config.js';
import { canEarnExtraBall } from './state.js';

const MAX_EVENTS = 256;
const MAX_COUNT = 1e6;
const TICKETS = [5000, 10000, 20000, 5000, 10000, 40000];   // Lose in fester Reihenfolge

const wholeNumber = (v, max) => (Number.isFinite(v) ? Math.floor(Math.min(max, Math.max(0, v))) : 0);

export class Rules {
  constructor(table, machine, run) {
    const player = run.players[run.current];
    this.table = table;
    this.machine = machine;
    this.run = run;
    this.parts = new Map(table.parts.map((p) => [p.id, p]));
    this.score = wholeNumber(player.score, RULES.maxScore);
    this.progress = this.readProgress(player.progress ?? {});
    this.events = [];
    this.clock = machine.clock;

    this.factor = 1;
    this.bonus = 0;
    this.earned = 0;               // Zusatzkugeln in dieser Kugel
    this.tilted = false;
    this.over = false;
    this.result = null;
    this.mission = null;
    this.multiball = null;
    this.finale = null;
    this.combo = { count: 0, until: 0 };
    this.saver = { used: false, until: null };
    this.release = null;           // Zeitpunkt, zu dem die Losbude die Kugel freigibt
    this.lights = this.idsOf(table.roles.lights);
    this.lit = new Set();
    this.skill = this.lights.length ? this.lights[(run.ball + run.current) % this.lights.length] : null;
  }

  readProgress(raw) {
    const limits = { missions: MAX_COUNT, locks: S.locksNeeded - 1, lockLit: 1, extra: RULES.extraBallsPerGame, warnings: MAX_COUNT, tickets: MAX_COUNT };
    for (const { id, start } of this.table.missions) {
      limits[`done:${id}`] = 1;
      limits[`hits:${id}`] = start.hits;
    }
    return Object.fromEntries(Object.entries(limits).map(([key, max]) => [key, wholeNumber(raw[key], max)]));
  }

  idsOf(group) { return this.table.parts.filter((p) => p.group === group || p.id === group).map((p) => p.id); }

  // --- Ablauf ------------------------------------------------------------------------

  start() {
    this.machine.resetDrops();
    this.machine.addBall();
  }

  update(events) {
    if (this.over) return;
    const dt = Math.max(0, this.machine.clock - this.clock);
    this.clock = this.machine.clock;
    for (const e of events) {
      this.handle(e);
      if (this.over) return;
    }
    this.tick(dt);
  }

  tick(dt) {
    if (this.release !== null && this.clock >= this.release) this.openHole();
    // Liegt keine Kugel frei, stehen die Aufgaben-Uhren.
    if (!this.machine.balls.some((b) => b.state === 'free')) return;
    if (this.mission) {
      this.mission.left -= dt;
      if (this.mission.left <= 0) this.failMission();
    }
    if (this.finale) {
      this.finale.left -= dt;
      if (this.finale.left <= 0) this.failFinale();
    }
  }

  handle(e) {
    if (e.type === 'warning') this.count('warnings');
    else if (e.type === 'tilt') this.tilt();
    else if (e.type === 'drain') this.lostBall(e);
    else if (this.tilted) return;
    else if (e.type === 'flip') this.shiftLights(e.side);
    else if (e.type === 'bank') this.finishBank(e.group);
    else if (['hit', 'spin', 'ramp', 'caught'].includes(e.type)) this.hit(e);
  }

  emit(type, data = {}) {
    if (this.events.length < MAX_EVENTS) this.events.push({ type, ...data });
  }

  /** Ereignisse seit dem letzten Abruf. */
  drainEvents() {
    const { events } = this;
    this.events = [];
    return events;
  }

  add(points) {
    const before = this.score;
    this.score = Math.min(RULES.maxScore, before + points);
    if (before < 1e6 && this.score >= 1e6) this.emit('trophy', { id: 'firstMillion' });
    if (before < 1e7 && this.score >= 1e7) this.emit('trophy', { id: 'tenMillion' });
  }

  /** Punkte mit Meldung. */
  award(type, points, text, data = {}) {
    this.add(points);
    this.emit(type, { points, text, ...data });
  }

  count(key, by = 1) { this.progress[key] = Math.min(MAX_COUNT, this.progress[key] + by); }

  // --- Treffer --------------------------------------------------------------------------

  hit(e) {
    const part = this.parts.get(e.id);
    if (!part || part.type === 'gate') return;             // Klappe der Abschussbahn zählt nie
    const first = this.saver.until === null;
    if (first) this.lightSaver(DIFFICULTIES[this.run.difficulty].saveTime);

    const points = part.score ?? PARTS[part.type].score;
    this.add(points);
    this.emit('score', { points, id: part.id });
    this.bonus += S.bonus[part.type] ?? 0;

    const { roles } = this.table;
    if (part.group === roles.lights) this.passLight(part.id);
    if (part.type !== 'spinner') this.skill = null;
    if (e.type === 'ramp') this.rideRamp(part);
    if (this.finale) this.lightBooth(part);
    else this.playMissions(part);
    if (e.type === 'caught' && part.group === roles.hole) this.visitHole(part);
  }

  passLight(id) {
    if (id === this.skill) this.award('score', S.skillShot, 'Meisterschuss!', { id });
    this.lit.add(id);
    if (this.lit.size < this.lights.length) return;
    this.lit.clear();
    if (this.factor < RULES.maxBonusFactor) {
      this.factor += 1;
      this.award('light', S.lights, `Bonus mal ${this.factor}`, { factor: this.factor });
    } else this.award('light', S.lightsAtMax, 'Lichterkette!', { factor: this.factor });
  }

  /** Flipper schieben die Lichter weiter, damit man die fehlende Bahn wählen kann. */
  shiftLights(side) {
    const n = this.lights.length;
    if (n === 0) return;
    const step = side === 'left' ? n - 1 : 1;
    const move = (id) => this.lights[(this.lights.indexOf(id) + step) % n];
    this.lit = new Set([...this.lit].map(move));
    if (this.skill) this.skill = move(this.skill);
  }

  finishBank(group) {
    this.machine.resetDrops(group);
    this.award('score', S.bank, 'Alle Enten erwischt!');
    if (group !== this.table.roles.bank || this.progress.lockLit || this.multiball || this.finale) return;
    this.progress.lockLit = 1;
    this.emit('light', { id: this.table.roles.hole, text: 'Die Losbude ist offen!' });
  }

  rideRamp(part) {
    const { combo } = this;
    combo.count = this.clock <= combo.until ? Math.min(S.maxCombo, combo.count + 1) : 1;
    combo.until = this.clock + S.comboTime;
    if (combo.count >= 2) this.award('combo', S.combo * combo.count, `Kombo mal ${combo.count}`, { count: combo.count });
    if (combo.count === 3) this.emit('trophy', { id: 'combo' });
    if (!this.multiball?.lit.delete(part.id)) return;
    this.award('jackpot', S.jackpot, 'Jackpot!', { super: false });
    this.emit('trophy', { id: 'jackpot' });
  }

  // --- Losbude: Finale, Multiball, Lose -----------------------------------------------------

  visitHole(part) {
    if (this.multiball && this.multiball.lit.size === 0) {
      this.award('jackpot', S.superJackpot, 'Super-Jackpot!', { super: true });
      this.multiball.lit = new Set(this.idsOf(this.table.roles.ramps));
    } else if (this.finale || this.multiball) return;
    else if (this.finaleReady) this.startFinale(part);
    else if (this.progress.lockLit) this.lockBall(part);
    else {
      const points = TICKETS[this.progress.tickets % TICKETS.length];
      this.count('tickets');
      this.award('score', points, `Los gezogen: ${points.toLocaleString('de-DE')}`, { id: part.id });
    }
  }

  /** Gefangen wird nur gezählt: So bleibt im Wechselspiel keine Kugel im Automaten liegen. */
  lockBall(part) {
    const { progress } = this;
    progress.lockLit = 0;
    progress.locks += 1;
    this.award('lock', S.lock, `Kugel ${progress.locks} gefangen`, { count: progress.locks, need: S.locksNeeded });
    if (progress.locks < S.locksNeeded) return;
    progress.locks = 0;
    this.emit('trophy', { id: 'multiball' });
    this.startMultiball(part);
    this.emit('multiball', { text: 'Multiball!' });
  }

  startMultiball(part) {
    this.multiball = { lit: new Set(this.idsOf(this.table.roles.ramps)) };
    this.machine.holdHole(part.id);
    this.release = this.clock + S.showTime;
    while (this.machine.ballCount < S.multiballBalls && this.machine.addBall({ auto: true }));
  }

  openHole() {
    this.release = null;
    for (const id of this.idsOf(this.table.roles.hole)) this.machine.releaseHole(id);
  }

  // --- Aufgaben --------------------------------------------------------------------------------

  isDone(id) { return this.progress[`done:${id}`] === 1; }

  get finaleReady() { return this.table.missions.length > 0 && this.table.missions.every((m) => this.isDone(m.id)); }

  missionState(id) {
    if (this.mission?.mission.id === id) return 'active';
    if (!this.isDone(id)) return 'open';
    return this.finaleReady && !this.finale ? 'ready' : 'done';
  }

  playMissions(part) {
    const matches = ({ group }) => group === part.group || group === part.id;
    if (this.mission) {
      if (!matches(this.mission.mission.goal)) return;
      this.mission.hits += 1;
      if (this.mission.hits >= this.mission.mission.goal.hits) this.finishMission();
      return;
    }
    let next = null;
    for (const mission of this.table.missions) {
      if (this.isDone(mission.id) || !matches(mission.start)) continue;
      const key = `hits:${mission.id}`;
      this.progress[key] = Math.min(mission.start.hits, this.progress[key] + 1);
      if (this.progress[key] >= mission.start.hits) next ??= mission;
    }
    if (!next) return;
    this.progress[`hits:${next.id}`] = 0;
    this.mission = { mission: next, hits: 0, left: next.time ?? Infinity };
    this.emit('missionStart', { id: next.id, text: `${next.name}: ${next.text}` });
  }

  finishMission() {
    const { mission } = this.mission;
    this.mission = null;
    this.progress[`done:${mission.id}`] = 1;
    this.count('missions');
    this.lightSaver(S.missionSaveTime);
    this.bonus += S.bonus.mission;
    this.award('missionDone', mission.score, `${mission.name} geschafft!`, { id: mission.id });
    if (S.extraBallMissions.includes(this.progress.missions)) this.giveExtraBall();
    if (!this.finaleReady) return;
    this.emit('trophy', { id: 'allMissions' });
    this.emit('light', { id: this.table.roles.hole, text: `Alle Buden leuchten: ${this.table.finale.name} in der Losbude!` });
  }

  failMission() {
    const { mission } = this.mission;
    this.mission = null;
    this.emit('missionFailed', { id: mission.id, text: `${mission.name}: Zeit abgelaufen` });
  }

  giveExtraBall() {
    if (this.progress.extra < RULES.extraBallsPerGame && canEarnExtraBall(this.run, this.earned)) {
      this.progress.extra += 1;
      this.earned += 1;
      this.emit('extraBall', { text: 'Zusatzkugel!', count: this.earned });
    } else this.award('score', S.extraBall, 'Sonderpunkte!');
  }

  // --- Finale ------------------------------------------------------------------------------------

  startFinale(part) {
    const { finale } = this.table;
    this.finale = { open: new Set(finale.groups), left: finale.time };
    this.progress.lockLit = 0;
    this.startMultiball(part);
    this.emit('finale', { text: `${finale.name}: ${finale.text}` });
  }

  lightBooth(part) {
    const { open } = this.finale;
    if (!open.delete(part.id) && !open.delete(part.group)) return;
    if (open.size > 0) {
      this.emit('light', { id: part.id, text: `Noch ${open.size} dunkel` });
      return;
    }
    this.finale = null;
    for (const { id } of this.table.missions) {
      this.progress[`done:${id}`] = 0;
      this.progress[`hits:${id}`] = 0;
    }
    this.award('finaleWon', this.table.finale.score, 'Die ganze Kirmes leuchtet!');
    this.emit('trophy', { id: 'finale' });
    this.giveExtraBall();
  }

  /** Die Aufgaben bleiben geschafft: Die Losbude startet das Finale noch einmal. */
  failFinale() {
    this.finale = null;
    this.emit('finaleFailed', { text: `${this.table.finale.name}: Versuch es noch einmal!` });
  }

  // --- Kugelverlust ----------------------------------------------------------------------------------

  get saverLeft() {
    const { used, until } = this.saver;
    if (used || this.tilted) return 0;
    return until === null ? DIFFICULTIES[this.run.difficulty].saveTime : Math.max(0, until - this.clock);
  }

  /** Der Retter leuchtet ab dem ersten Treffer und nach jeder geschafften Aufgabe neu. */
  lightSaver(time) {
    this.saver = { used: false, until: this.clock + time };
  }

  tilt() {
    this.tilted = true;
    this.mission = null;
    this.multiball = null;
    this.finale = null;
    this.skill = null;
    this.openHole();
  }

  lostBall({ left }) {
    if (left <= 1) this.multiball = null;
    if (left > 0) return;
    if (this.saverLeft > 0) {
      this.saver.used = true;
      this.machine.addBall({ auto: true });
      this.emit('ballSaved', { text: 'Kugel gerettet!' });
    } else this.endBall();
  }

  endBall() {
    this.over = true;
    this.openHole();
    if (this.mission) this.failMission();
    if (this.finale) this.failFinale();
    if (!this.tilted) {
      const points = this.bonus * this.factor;
      this.award('bonus', points, 'Bonus', { base: this.bonus, factor: this.factor });
    }
    this.checkSteady();
    this.result = { score: this.score, progress: { ...this.progress }, earned: this.earned };
    this.emit('ballOver', { points: this.score });
  }

  checkSteady() {
    const { run } = this;
    const last = run.ball >= DIFFICULTIES[run.difficulty].balls;
    if (last && run.difficulty === 'pro' && this.progress.warnings === 0) this.emit('trophy', { id: 'steady' });
  }

  // --- Lampen ----------------------------------------------------------------------------------------

  /** Leuchtende Bauteile: an oder blinkend (jetzt lohnt sich der Schuss). */
  lamps() {
    const lamps = new Map();
    const blink = (group) => this.idsOf(group).forEach((id) => lamps.set(id, 'blink'));
    for (const id of this.lit) lamps.set(id, 'on');
    if (this.tilted || this.over) return new Map();
    if (this.skill) blink(this.skill);
    if (this.mission) blink(this.mission.mission.goal.group);
    if (this.finale) this.finale.open.forEach(blink);
    this.multiball?.lit.forEach(blink);
    const holeCalls = this.multiball ? this.multiball.lit.size === 0
      : !this.finale && (this.finaleReady || this.progress.lockLit === 1);
    if (holeCalls) blink(this.table.roles.hole);
    return lamps;
  }
}
