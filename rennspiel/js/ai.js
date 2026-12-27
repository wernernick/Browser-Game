// Rennspiel – die Gegner. Nur Rechnung. Sie fahren mit denselben Regeln wie du (car.js) und
// bekommen nur eine Eingabe: { steer, drift, turbo, brake, gas }. Kein Zufall.
//
//   const line = createLine(track)                 einmal je Strecke: die Ideallinie
//   const mind = createMind(style, number, pace)   style 0 vorsichtig … 1 draufgängerisch;
//                                                  pace 1 = so schnell es geht, darunter gemächlicher
//   driveCar(track, line, car, mind, others, time)  → Eingabe für diesen Rechenschritt

import { HANDLING as H, agility } from './car.js';
import { ROAD, pointAt, wayBetween, wrapAngle } from './track.js';

const EDGE = 6.2;                  // so weit außen verläuft die Ideallinie höchstens
const ROOM = ROAD.limit - 0.7;     // so weit außen fahren Gegner beim Überholen
const CARE = 3;                    // wie viel stärker ein gemächlicher Gegner in Kurven nachlässt als auf Geraden
const LANE = 2.7;                  // seitlicher Abstand beim Vorbeifahren
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** { side, curve } je Messpunkt der Strecke: möglichst weiche Kurven auf ganzer Straßenbreite. */
export function createLine(track) {
  const { samples, count } = track;
  const side = new Float64Array(count);
  const at = (i) => (i + count) % count;
  const place = (i) => {
    const p = samples[i];
    return [p.x + Math.cos(p.dir) * side[i], p.z - Math.sin(p.dir) * side[i]];
  };
  for (const [reach, rounds] of [[20, 120], [10, 60], [5, 40]]) {
    for (let round = 0; round < rounds; round++) {
      for (let i = 0; i < count; i++) {
        const [a, b, c, d, p] = [place(at(i - 2 * reach)), place(at(i - reach)), place(at(i + reach)), place(at(i + 2 * reach)), samples[i]];
        // So biegt sich die Linie am wenigsten: außen hinein, innen vorbei, außen hinaus
        const middle = (k) => (4 * (b[k] + c[k]) - a[k] - d[k]) / 6;
        const aim = (middle(0) - p.x) * Math.cos(p.dir) - (middle(1) - p.z) * Math.sin(p.dir);
        side[i] = clamp(side[i] + (aim - side[i]) * 0.6, -EDGE, EDGE);
      }
    }
  }
  const curve = new Float64Array(count);
  const k = 4;
  for (let i = 0; i < count; i++) {
    const [a, b, c] = [place(at(i - k)), place(i), place(at(i + k))];
    const turn = wrapAngle(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]));
    curve[i] = turn / ((Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(b[0] - a[0], b[1] - a[1])) / 2);
  }
  return { side, curve };
}

export const createMind = (style, number = 0, pace = 1) => ({ style, number, care: pace ** CARE, shift: 0, pass: 0, calm: 0, burning: false, sliding: 0, rest: 0 });

const indexAt = (track, s) => Math.floor((((s / track.length) % 1) + 1) % 1 * track.count) % track.count;

/** Höchstes Tempo, mit dem das Auto eine Kurve dieser Krümmung noch schafft. */
function cornerSpeed(setup, curve, drift) {
  const { turnSlow, turnFast, curveHelp } = setup;
  return (turnSlow * drift) / (Math.abs(curve) * (1 - curveHelp) + ((turnSlow - turnFast) * drift) / H.topSpeed + 1e-6);
}

export function driveCar(track, line, car, mind, others, time) {
  const { setup, speed } = car;
  const { style } = mind;
  const input = { steer: 0, drift: false, turbo: false, brake: false, gas: 1 };

  // Bremsen, bevor die Kurve zu eng wird. Vorsichtige Fahrer lassen mehr Luft.
  const drift = 0.92 + 0.12 * style;
  let straight = true;
  for (let d = 0; d <= 100; d += 6) {
    const curve = line.curve[indexAt(track, car.s + d)];
    const limit = mind.care * cornerSpeed(setup, curve, drift);
    if (speed > Math.sqrt(limit * limit + 2 * H.brake * 0.7 * Math.max(0, d - 4))) input.brake = true;
    if (d < 20 + speed * 0.5 && cornerSpeed(setup, curve, 1.3) < setup.boost) straight = false;
  }

  // Verkehr: vorbei, wo Platz ist, sonst dahinter bleiben
  const ideal = line.side[indexAt(track, car.s + 8)];
  mind.calm = Math.max(0, mind.calm - 1 / 120);
  let blocker = null;
  let gap = Infinity;
  let shove = 0;
  for (const other of others) {
    if (other === car) continue;
    const ahead = wayBetween(track, car.s, other.s);
    const beside = other.side - car.side;
    if (Math.abs(ahead) < 5.2 && Math.abs(beside) < 3) shove -= (Math.sign(beside) || (mind.number % 2 ? 1 : -1)) * (3 - Math.abs(beside));
    const closing = speed - other.speed;
    if (ahead > 2 && ahead < 14 + Math.max(0, closing) * 1.6 && ahead < gap && Math.abs(beside) < LANE) [blocker, gap] = [other, ahead];
  }
  if (blocker && mind.calm === 0) {
    const free = (lane) => Math.abs(lane) <= ROOM && !others.some((o) => o !== car && o !== blocker
      && Math.abs(o.side - lane) < 2.1 && Math.abs(wayBetween(track, car.s, o.s) - gap / 2) < gap / 2 + 6);
    const lanes = [blocker.side - LANE, blocker.side + LANE].filter(free);
    lanes.sort((a, b) => Math.abs(a - car.side) + 0.5 * Math.abs(a - ideal) - Math.abs(b - car.side) - 0.5 * Math.abs(b - ideal));
    mind.pass = lanes.length ? lanes[0] - ideal : 0;
    mind.calm = lanes.length ? 0.7 : 0.25;
  } else if (!blocker && mind.calm === 0) mind.pass = 0;
  if (blocker && gap < 9 && Math.abs(blocker.side - car.side) < 2) {
    if (speed > blocker.speed + 7 - 3 * style) input.brake = input.brake || gap < 7;
    if (speed > blocker.speed) input.gas = 0.2;
  }
  mind.shift += clamp(mind.pass + shove * 0.8 - mind.shift, -5 / 120, 5 / 120);

  // Driften: kurz vor einer engen Kurve hinein, an ihrem Ende wieder hinaus. Das lädt Turbo.
  // Draufgänger driften auch in weiteren Kurven.
  const bend = pointAt(track, car.s + speed * 0.7).curve;
  const tight = 0.013 - 0.004 * style;
  // Danach rollt das Auto dorthin, wohin die Nase zeigt: aufhören, bevor sie zu weit nach innen dreht
  const nose = mind.sliding * wrapAngle(car.dir - pointAt(track, car.s + speed * 0.5).dir);
  mind.rest = Math.max(0, mind.rest - 1 / 120);
  if (mind.sliding !== 0) {
    if (Math.sign(bend) !== mind.sliding || Math.abs(bend) < tight * 0.3 || input.brake || nose > 0) {
      mind.sliding = 0;
      mind.rest = 0.4;
    }
  } else if (Math.abs(bend) > tight && speed > 24 && !input.brake && mind.rest === 0) mind.sliding = Math.sign(bend);

  // Lenken: auf einen Punkt voraus zielen. Jeder fährt seine Linie etwas anders.
  const ahead = 9 + speed * 0.36;
  const own = (0.75 + 0.15 * style) * line.side[indexAt(track, car.s + ahead)] + 0.7 * Math.sin(time * 0.31 + mind.number * 2.1);
  const target = pointAt(track, car.s + ahead, clamp(own + mind.shift + mind.sliding, -ROOM, ROOM));
  const angle = wrapAngle(Math.atan2(target.x - car.x, target.z - car.z) - car.dir - car.slip * 0.5);
  const help = pointAt(track, car.s).curve * speed * setup.curveHelp;
  const wanted = ((2 * speed * Math.sin(angle)) / ahead - help) / (agility(setup, speed) * Math.min(1, Math.max(0.1, speed / 8)));
  input.steer = -Math.sign(wanted) * Math.min(1, Math.abs(wanted) ** (1 / H.steerCurve));
  input.drift = !input.brake && speed > 24 && (Math.abs(wanted) > 1.2
    || (mind.sliding !== 0 && Math.sign(input.steer) === -mind.sliding && Math.abs(input.steer) > 0.25));

  // Turbo auf der Geraden; einmal gezündet, brennt er eine Weile
  if (car.turbo < 0.03 || !straight) mind.burning = false;
  else if (car.turbo > 0.75 - 0.45 * style) mind.burning = true;
  input.turbo = mind.burning && input.gas === 1;
  return input;
}
