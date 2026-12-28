// Colonia Aurelia – Missionen. Nur Daten und reine Funktionen, kein DOM.
//
// Nutzung
//   startLevel(state, level)                       aus state.js
//   const goals = goalStatus(level, city, info)    info = analyze(city) aus engine.js
//   if (isWon(goals)) recordVictory(state)         aus state.js
//   isUnlocked(state, index)                       Mission wählbar?
//   startLevel(state, freeLevel({ size, landscape, seed }))   freies Spiel, Auswahl in FREE
//
// goals: population, houses { level, count }, money, trade (Verkaufserlös im nächsten
// Monat), grain (Getreide im Lager), guarded (bewohnte Häuser, die eine tätige Feuerwache
// erreicht, auch bei Gefahren „aus“), secured (bewohnte Häuser mit Feuerwache, Präfektur, Bauhütte
// und Arzt oder Hospital), wine (Wein im Lager), repelled (abgewehrte Überfälle; entfällt bei
// Überfällen „aus“), rank (Index in RANKS), monument (fertige Bauabschnitte). Alle Ziele müssen
// gleichzeitig erfüllt sein.
// safe: true hält Brände, Gefahren und Überfälle aus dieser Mission heraus, peaceful: true nur
// Überfälle (startLevel in state.js).
//
// Karten: eine Zeile je Kartenzeile, Zeichen siehe TERRAIN in config.js.

import { HOUSE_LEVELS, MAP, FREE, FREE_LEVEL_ID, RANKS } from './config.js';

const RANK_SIZE = 28;            // ab dieser Kantenlänge gelten die vollen Bedingungen aus RANKS

const level = ({ rows, ...def }) => Object.freeze({
  ...def, size: rows.length, terrain: rows.join(''), goals: Object.freeze(def.goals),
});

export const LEVELS = Object.freeze([
  level({
    id: 'tiber-furt', name: 'Die ersten Dächer', money: 1200, safe: true,
    text: 'Ein paar Familien lagern am See. Lege eine Straße an, weise Wohnplätze aus und grabe Brunnen in ihrer Nähe.',
    goals: { population: 80, houses: { level: 1, count: 8 } },
    rows: [
      '....ttt..ttt..tttt..',
      '...ttttt.ttt...ttt..',
      '..~~~~t...r...t.t...',
      '.~~~~t....rr........',
      '.~~~~~...........ttt',
      '..~~~~..........tttt',
      '..~~~...........t.t.',
      '...~..............t.',
      '..rr................',
      '.rrr................',
      '.rrr................',
      '...............f....',
      '..............ffff..',
      '..ttt........fffff..',
      '.ttttt.......ffffff.',
      '..ttt........ffffff.',
      '....t........fffff..',
      '..............tff...',
      '..............ttt...',
      '....................',
    ],
  }),
  level({
    id: 'kornfeld', name: 'Brot für die Siedlung', money: 1600, peaceful: true,
    text: 'Am Fluss liegt gutes Ackerland. Ein Hof erntet, ein Speicher lagert, ein Markt verteilt. Ein Forum zieht die Steuern ein, eine Feuerwache schützt vor Bränden.',
    goals: { population: 300, houses: { level: 2, count: 16 } },
    rows: [
      '~~.....ffff.........',
      '.~~...ffffff..tt.t..',
      '.~~...ffffff..tttt..',
      '.~~..ffffffff.ttt...',
      '..~~.fffffff...t....',
      '..~~tffffff.........',
      '..~~t.ffff..........',
      '.tt~~...............',
      '...~~...............',
      '...~~...............',
      '....~~..............',
      '....~~..............',
      '....~~..............',
      '..r~~..........ff...',
      '..r~~.........ffft..',
      '...~~........ffffff.',
      '...~~........ffffff.',
      '..~~.........ffffff.',
      '..~~t..r.....tffff..',
      '.~~tt.rrr...ttff....',
    ],
  }),
  level({
    id: 'suedufer', name: 'Tempel am Südufer', money: 1600, peaceful: true,
    text: 'Die Menschen wollen mehr als Brot. Wo ein Tempel steht, wachsen Stadthäuser.',
    goals: { population: 450, houses: { level: 3, count: 12 }, money: 500 },
    rows: [
      'ttt.....................',
      't.............t.........',
      't............ttt........',
      'tt..........ttttr.......',
      'tt...rrr.....ttrrr......',
      'tt...r..........r.......',
      '.t......................',
      '........................',
      '.....................ttt',
      '.....................ttt',
      '.....................ttt',
      '...t.t..................',
      '...ffff..........ff.....',
      't..ffffff.......fffff...',
      'ttfffffff......fffffff..',
      'ttfffffff......fffffff..',
      't.ffffff.......fffffff..',
      't..ffffff..~~~.fffffft..',
      '...ffff~~~~~~~~~~ffff...',
      '.....~~~~~~...~~~~~~....',
      '.~~~~~~..........~~~~~~~',
      '~~~~~...............~~~~',
      '~.......................',
      '........................',
    ],
  }),
  level({
    id: 'toepferviertel', name: 'Das Töpferviertel', money: 1800, peaceful: true,
    text: 'Villen verlangen Geschirr und Gärten. Grabe Ton am Wasser und baue eine Töpferei.',
    goals: { population: 600, houses: { level: 4, count: 10 }, money: 1000 },
    rows: [
      '....rttt...ffff.~~......',
      '....r.tt.fffffff~~......',
      '....ttt..fffffff.~~.....',
      '...tttt.ffffffff.~~.....',
      '....ttt..ffffff..~~.....',
      'tt...tt..ffffff...~~....',
      'ttt........fff....~~t...',
      'tttt..............~~ttt.',
      'ttt................~~ttt',
      't..................~~ttt',
      '...................~~...',
      '...................~~...',
      '....................~~..',
      '....................~~..',
      '...................~~...',
      '...................~~...',
      '....fff............~~...',
      '...ffffff..........~~...',
      '..fffffff.....ttt.~~....',
      '..fffffff.....ttt.~~....',
      '..fffffff.....tt..~~....',
      '...ffffff........~~.....',
      'tttffffft..rr....~~.....',
      'ttt...ttt.rr.....~~.....',
    ],
  }),
  level({
    id: 'seenland', name: 'Die Provinzstadt', money: 2000, peaceful: true,
    text: 'Zwei Gewässer, weites Land. Mehrere Viertel brauchen jeweils eigene Dienste.',
    goals: { population: 1200, houses: { level: 4, count: 25 }, money: 2500 },
    rows: [
      '................t...........',
      '...............ttt..........',
      '......r........ttt..........',
      '.....rrr....~~~tt...........',
      '......r..~~~~~~~~~~..tttr...',
      '....r.~~~~~~t..~~~~~~tttt...',
      '..~~~~~~~rttt......~~~~~~...',
      '~~~~~~.f...tt........~~~~~~~',
      '~~..ffff............fffff~~~',
      '.fffffffff.........fffffff..',
      '..ffffffff.........fffffff..',
      '.fffffffff........fffffffff.',
      '..fffffff.........ffffffff..',
      '..fffffff.........ffffffff..',
      '..fffff.............fffff...',
      '..ttff.f..............ftt.t.',
      '.......................tt.tt',
      '..........................tt',
      '...........................t',
      '.......................~~..t',
      '.......fffff.........~~~~...',
      '.....ffffff.....tttt.~~~~~~.',
      '.....fffffff....tttt.~~~~~~.',
      '....fffffffff....ttt~~~~~~..',
      '....fffffffff.....t...~~~~..',
      '.....ffffffff.....t.tr~r~rtt',
      '.....f.ffff........tt.r..ttt',
      '........f.........ttt....ttt',
    ],
  }),
  level({
    id: 'aurelia', name: 'Colonia Aurelia', money: 2500, peaceful: true,
    text: 'Der Senat erwartet eine Stadt, die ihren Namen verdient.',
    goals: { population: 1800, houses: { level: 4, count: 55 }, money: 20000 },
    rows: [
      '....tt.~~~rr............ttt.....',
      '...ttt.~~~ffffff.......ttttt....',
      '...ttt.~~~ffffff....rr..tttt~...',
      '......~~~.ffffffff..rrr..t~~~...',
      '.....r~~~ffffffff...rr..~~~~~~..',
      '......~~~fffffffff.......~~~~~..',
      '.....~~~tfffffffff.......~~~~~..',
      '.....~~~tfffffffff.......~~~~...',
      '.....~~~t..ffffff..........~....',
      '....~~~tt.t.fff.................',
      '....~~~ttt......................',
      '....~~~ttt.................f....',
      '.....~~~.................ffff...',
      '.....~~~................ffffff..',
      '.....~~~................fffffff.',
      '.....~~~................fffffff.',
      '....tt~~~...............fffffff.',
      '....tt~~~................fffff..',
      '....ttt~~~................ffff..',
      '.......~~~......................',
      '.......~~~...............rr.....',
      '.......~~~...............rrr....',
      '......tt~~~..............rfff...',
      '.....ttt~~~ff...........ffffftt.',
      '......tt~~~ffff.....t.fffffffff.',
      '.......~~~ffffff....ttfffffffff.',
      '....tt.~~~fffffff..tttfffffffff.',
      '....ttt~~~fffffff...ttffffffff..',
      '...ttt~~~fffffff......ffffffff..',
      '.....t~~~ffffffff.......fffff...',
      '.....t~~~ffffffff.......fff.....',
      '.....~~~r...ff..................',
    ],
  }),
  level({
    id: 'felsenhafen', name: 'Der Felsenhafen', money: 3600, peaceful: true,
    text: 'Zwischen Klippen und Meer wächst kein Halm. Baue einen Hafen und einen Speicher und lass Getreide einkaufen.',
    goals: { population: 550, houses: { level: 3, count: 14 } },
    rows: [
      '~~~~~...rrr....r........',
      '~~~~~~..rrr...rr...rrr..',
      '~~~~~~...rr.......rrrr..',
      '~~~~~~...r........rrrrr.',
      '~~~~~.............rrrrr.',
      '~~~~~...............rt..',
      '~~~~~..............ttt..',
      '~~~~...............ttttt',
      '~~~~...............ttttt',
      '~~~.....................',
      '~~~.....................',
      '~~~.................rrrr',
      '~~...................rrr',
      '~~..................rrrr',
      '~~~..................r..',
      '~~~.....................',
      '~~~..................ttt',
      '~~~~................tttt',
      '~~~~...............r.ttt',
      '~~~~~............rrr....',
      '~~~~~........t..rrrrr...',
      '~~~~~...r...ttt..rrrr...',
      '~~~~~~.rrr..ttt..rr.....',
      '~~~~~~..rr..ttt.........',
    ],
  }),
  level({
    id: 'quelltal', name: 'Das Tal der Quellen', money: 2400, peaceful: true,
    text: 'Fels von beiden Seiten, in der Mitte ein Bach: Platz ist knapp. Mit einer Therme werden Villen zum Domus.',
    goals: { population: 450, houses: { level: 5, count: 8 } },
    rows: [
      'rrrrrrrrrrrrrrrrrrrrrrrr',
      'rrrrrrrrrrrrrrrrrrrrrrrr',
      'rrrrrrrrrrrrrrrrrrrrrrrr',
      'rrrrrrrrrrrt~tttttrrrrrr',
      'ttrrrrrrrtt.~.....ttrrrr',
      '..ttttttt...~.......tttt',
      '............~.....f.....',
      '...ff.......~...ffff....',
      '..ffff......~...ffff....',
      '..fffff....~....fffff...',
      '..ffff.....~......f.....',
      '...fff..................',
      '....................f...',
      '..........~.......fff...',
      '..........~.......ffff..',
      '..........~......ffffff.',
      '..........~......fffff..',
      '..........~......fffff..',
      '......ttttt~tttt...f....',
      '....ttrrrrrrrrrrttt.....',
      'ttttrrrrrrrrrrrrrrrttttt',
      'rrrrrrrrrrrrrrrrrrrrrrrr',
      'rrrrrrrrrrrrrrrrrrrrrrrr',
      'rrrrrrrrrrrrrrrrrrrrrrrr',
    ],
  }),
  level({
    id: 'handelsbucht', name: 'Die Handelsbucht', money: 2200, peaceful: true,
    text: 'Rom will Waren sehen. Verkaufe Überschüsse über den Hafen und halte einen Vorrat für schlechte Zeiten.',
    goals: { population: 400, trade: 40, grain: 600 },
    rows: [
      '.r.......tt..tttt........rrr',
      'rrr.....ttt.tttt........rrrr',
      '.rr..f..t.t..ttt.........rrr',
      '...fffff.....t...........fr.',
      '..fffffff...........ffffff..',
      '..ffffff............ffffff..',
      '..ffffff............fffffff.',
      '...fffff.............fffff..',
      '...ff................ffffff.',
      '......................ff.f..',
      '............................',
      '............................',
      't...........................',
      'ttt......................ttt',
      'ttt......................ttt',
      'ttt.....................tttt',
      '..............~~........tttt',
      '............~~~~~~.......t.t',
      '..........~~~~~~~~..........',
      '.........~~~~~~~~~~.........',
      '..........~~~~~~~~~.........',
      '...~~~~~..~~~~~~~~~.....~~~~',
      '.~~~~~~~~~~~~~~~~~~~..~~~~~~',
      '~~~~~~~~~~~~~~~~~~~.~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
  }),
  level({
    id: 'spieleinsel', name: 'Die Insel der Spiele', money: 3000, peaceful: true,
    text: 'Künstler aus allen Provinzen kommen auf die Insel. Theater und Thermen sollen Paläste entstehen lassen.',
    goals: { population: 1000, houses: { level: 6, count: 12 }, money: 3000 },
    rows: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~.....~~t....~~~~~~~~~~',
      '~~~~~~~........ttt.......~~~~~~~',
      '~~~~~~........tttt........~~~~~~',
      '~~~~~.....f....ttt.........~~~~~',
      '~~~~..f.ffff.....t..........~~~~',
      '~~~~..ffffff................~~~~',
      '~~~...ffffffff........~~.~...~~~',
      '~~~..ffffffff........~~~~~...~~~',
      '~~~...ffffffff.......~~~~~...~~~',
      '~~....fffffff.........~~~.....~~',
      '~~......fff...........~~~~....~~',
      '~~...t........................~~',
      '~...ttt........................~',
      '~...ttt........................~',
      '~...ttt....................t...~',
      '~......................f..ttt..~',
      '....................fffff.tt....',
      '~........ffff.......ffffff.....~',
      '~......ffffff......fffffff.....~',
      '~.....ffffffff.....fffffff.....~',
      '~~....fffffffff...fffffffff...~~',
      '~~~....fffffff......ffffff...~~~',
      '~~~~....fffff.......fffff...~~~~',
      '~~~~~...fffff..............~~~~~',
      '~~~~~~~..f......ttt......~~~~~~~',
      '~~~~~~~~.......rtttt....~~~~~~~~',
      '~~~~~~~~~~....rr.t....~~~~~~~~~~',
      '~~~~~~~~~~~...rr.....~~~~~~~~~~~',
      '~~~~~~~~~~~~~~....~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
  }),
  level({
    id: 'trockenhuegel', name: 'Die trockenen Hügel', money: 2600, peaceful: true,
    text: 'Heißer Wind, viele Töpferöfen: Hier wird aus einem Funken schnell ein Brand. Stelle die Viertel unter den Schutz von Feuerwachen, damit deine Villen stehen bleiben.',
    goals: { population: 1100, houses: { level: 4, count: 30 }, guarded: 45, money: 4000 },
    rows: [
      'rrrrttt....tttt......ttrrrrr',
      'rrrttt......tt........ttrrrr',
      'rrttt..................tttrr',
      'rtt......................ttr',
      'tt....ffff.........t......tt',
      't....ffffff.......ttt......t',
      '....fffffffff......tt.......',
      '....fffffffff...............',
      '....ffffffff................',
      '.....ffffff..........rr.....',
      '......fff............rrr....',
      '.....................rr.....',
      '............................',
      'tt..........................',
      'ttt.........................',
      'tttt........................',
      'rttt...................ffff.',
      'rrt...................ffffff',
      'rr....................ffffff',
      'r.....rr..............ffffff',
      '......rrr..............ffff.',
      '.......rr...............ff..',
      '...........~~~~.............',
      't.......~~~~~~~~~~.........t',
      'tt....~~~~~~~~~~~~~.......tt',
      'ttt..~~~~~~~~~~~~~~~.....ttt',
      'rttt.~~~~~~~~~~~~~~~~...tttr',
      'rrttt~~~~~~~~~~~~~~~~..tttrr',
    ],
  }),
  level({
    id: 'fieberland', name: 'Zwischen den Sümpfen', money: 2800, peaceful: true,
    text: 'Schlechte Luft, morsche Balken, dunkle Gassen. Ein Arzt hält Seuchen fern, eine Bauhütte bessert Risse aus, eine Präfektur vertreibt Diebe.',
    goals: { population: 900, houses: { level: 5, count: 10 }, secured: 35 },
    rows: [
      '..............t.............',
      '............tttt............',
      '............ttt.......t.....',
      '.....................ttt....',
      '.....................ttt....',
      '......................tt...f',
      '.tt.................~~~~.fff',
      'tttt...............~~~~~.fff',
      '..tt.~~............~~~~~~fff',
      'ffff~~~~...........~~~~~ffff',
      'fff~~~~~............~~~..fff',
      'fft~~~~~.................ttt',
      'fttt~~~~................tttt',
      'ffftt~...................tt.',
      'ff...................fff....',
      '...................fffff....',
      '...................ffffff...',
      '...................ffffff...',
      '.r......f.ff.......fffff....',
      '.rr.....fffff......fffff....',
      '........fffff.....ff...f.rr.',
      '.......ffffffffffffff...trrt',
      '.......ffffffff~~~~ffft.tttt',
      '.......f.tttff~~~~~ftttt....',
      '.........ttftt~~~~~rtttt....',
      '.........ttfttt~~~~fr.t.....',
      '.........t..fttf~ffrr.......',
      '...............ffffff.......',
    ],
  }),
  level({
    id: 'oelberg', name: 'Öl und Wein', money: 3000, peaceful: true,
    text: 'Die Hänge tragen Oliven und Reben. Residenzen verlangen Öl und einen Arzt, und Rom hofft auf gut gefüllte Weinkeller.',
    goals: { population: 1000, houses: { level: 7, count: 6 }, wine: 50 },
    rows: [
      '..................~~........',
      '...............r..~~........',
      '...............rr..~~.......',
      '...........f...f...~~.......',
      '...........ffffff..~~.tt....',
      '..........ffffff...~~..tt...',
      'ff.....rr.fffffff...~~tttt..',
      'fff.....r.fffffff...~~tt....',
      'ffff.f.ff.ffffff.....~~.....',
      'fff...ffff...ff......~~...tt',
      'ftf..fffff...........~~..ttt',
      'ttttfffffff..........~~..ttt',
      '.ttt.fffff............~~....',
      '..t..ffff.............~~....',
      '...fffffff............~~rr..',
      '...fffffff...........~~.rr..',
      '...ffffff............~~.r...',
      '....ffff.............~~.....',
      '......ff............~~......',
      '....................~~......',
      '....................~~t.....',
      '...ttt.............~~ttt....',
      '...ttttt...........~~ttt....',
      '....tt.ttt.....t...~~t......',
      '.......ttt.t..tttt~~........',
      '........rttt...ttt~~........',
      '.......rrrtt....tt~~........',
      '.................tt~~.......',
    ],
  }),
  level({
    id: 'wasserweg', name: 'Der Weg des Wassers', money: 3200, peaceful: true,
    text: 'Vornehme Häuser wollen fließendes Wasser. Baue ein Quellhaus am Ufer und führe ein Aquädukt bis zum Brunnenhaus. Dazu braucht es Schulen.',
    goals: { population: 1200, houses: { level: 8, count: 8 } },
    rows: [
      '......ffffff....................',
      '......fffffff...................',
      '...fffffffffff..................',
      '..fffffffffff....t..............',
      '.ffffffrrfff....ttt.............',
      '.fffffffff.f....tttt....t.ttt...',
      '.fffffff..........t....tt.ttt...',
      '..fffff................ttt.tt...',
      '...ffff................tt....rr.',
      '....................ffffff......',
      '..tt..ffff..........fffffff.....',
      '.ttt.fffff..........fffffff.....',
      '.ttfffffff...........fffffff....',
      '.tttfffffff..........fffff......',
      '.tttfffffff...........fff.......',
      '...t.fffff......................',
      '......fff..................ttt..',
      '...........................tttt.',
      '............................tt..',
      '..t..t..........................',
      '.tt.tt..........................',
      'tt.tttt.........................',
      '..t.tt.......................t..',
      '....r.........................tt',
      '...rr........................ttt',
      '...r............~~~...t......tt.',
      '........rrr.t~~~~~~~~~tt........',
      '~~.......rt~~~~~~~~~~~~~........',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
  }),
  level({
    id: 'grenzland', name: 'An der Grenze', money: 3200,
    text: 'Jenseits der Hügel sammeln sich Räuber. Bilde rechtzeitig Soldaten aus, denn eine Kaserne braucht Monate. Eine ringsum geschlossene Mauer halbiert den Angriff.',
    goals: { population: 900, houses: { level: 4, count: 25 }, repelled: 2 },
    rows: [
      '...............fffffff.~~.....',
      '..............ttfffff...~~....',
      '.............ttt.fff....~~....',
      '.............tttttff....~~....',
      '.......ttt.....tttt.....~~....',
      '....rr..ttt....ttt......r~~...',
      '.........tt.............r~~...',
      '....tt...................~~...',
      '.t..ttt.................~~tttt',
      '.tttttt.................~~.ttt',
      'ttttt...................~~.ttt',
      'tttt...................~~...t.',
      '.......................~~....r',
      '.......................~~...rr',
      '......fffff...........~~......',
      '.....fffffff..........~~......',
      '...rr.ffffff..........~~......',
      '...rrfffffff..........~~......',
      '.....ffffff.......ff.~~.......',
      '......fffffff..ffffff~~.......',
      '.........ffffffffffff.~~......',
      '...........ffffffffff.~~......',
      '..........ffffffffffff~~......',
      '..........fffffffffff.~~......',
      '...........fffffffff...~~.t...',
      '...........ff.ff.......~~tt...',
      '.......................~~tt...',
      '................t......t~~....',
      '..............ttt.......~~....',
      '..............tttttt....~~....',
    ],
  }),
  level({
    id: 'wahrzeichen', name: 'Die Säule der Aurelia', money: 5000,
    text: 'Alles, was du gelernt hast, für ein Bauwerk: Führe die Stadt mit einem Senat zur Provinzhauptstadt und vollende ihr Wahrzeichen.',
    goals: { population: 1800, houses: { level: 7, count: 10 }, monument: 4 },
    rows: [
      '............ttrrrttt................',
      '............tttrttt.................',
      '..........f..t...tt.................',
      '........f.ffff~~~~..................',
      '........ffftt~~~~~~tt...............',
      '........ffftt~~~~~~tt.........tt....',
      '........fttf~~~~~~~t..........tt....',
      '.......ftttff~~~~~~....f......ttt...',
      '........fttff~~~~~~.fffff....ttttt..',
      '.......fttffff~~...fffffff......tt..',
      '......fffffffff....fffffff.......t..',
      '......fffffffff...ffffffff..........',
      '.......fffffff....fffffffff.........',
      '.......fffffff.....fffffff..........',
      '........fffff.......ffffff..........',
      '..........f.........ff.f............',
      '...r................................',
      '...rr...............................',
      '.ttr................................',
      '.ttt.........................~.~....',
      '..tt...................f..f.~~~~....',
      '..t...................ffff~~~~~~~...',
      '.....................ffffff~~~~~~~..',
      '........~~...........fffffff~~~~~fff',
      '........~~~.........ffffffff~~~~~fff',
      '....tt.~~~~~~.......ffffffff.~ffffff',
      '...ttt~~~~~~~.........ffffff...fffff',
      '....tt.~~~~~~........fffffff...fffff',
      '....tt~~~~~~...........f...tt..fffff',
      '....tt.~~~~................ttt..ffff',
      '....tt.....................ttt...fff',
      '....tt..............................',
      '........................ttt.........',
      '........................ttt.........',
      '...........rrr......r....t..........',
      '....................rr..............',
    ],
  }),
]);

/** Beschreibt das freie Spiel; die Karte selbst liefert freeLevel(). */
const FREE_LEVEL = Object.freeze({
  id: FREE_LEVEL_ID, name: 'Freies Spiel', money: FREE.money, goals: Object.freeze({}),
  text: 'Keine Ziele, keine Eile: Baue die Stadt, wie sie dir gefällt.',
});

/** Mission oder freies Spiel (dieses ohne size und terrain), sonst null. */
export const levelById = (id) =>
  (id === FREE_LEVEL_ID ? FREE_LEVEL : LEVELS.find((l) => l.id === id) ?? null);

/** Die erste Mission ist offen, jede weitere nach Abschluss der vorigen. */
export function isUnlocked(state, index) {
  if (index === 0) return true;
  const previous = LEVELS[index - 1];
  return Boolean(previous && Object.hasOwn(state.completed, previous.id));
}

/**
 * Stand der Ziele: [{ id, label, have, need, done }]. Häuser zählen ab der
 * verlangten Stufe aufwärts.
 */
export function goalStatus(mission, city, info) {
  const { population, houses, trade, grain, wine, guarded, secured, repelled, rank, monument, money } = mission.goals;
  const list = [];
  const add = (id, label, have, need) => list.push({ id, label, have, need, done: have >= need });
  if (population) add('population', 'Einwohner', info.population, population);
  if (houses) {
    const have = info.houses.slice(houses.level).reduce((sum, n) => sum + n, 0);
    const name = HOUSE_LEVELS[houses.level].name;
    const best = houses.level === HOUSE_LEVELS.length - 1;
    add('houses', `Wohnhäuser: ${name}${best ? '' : ' oder besser'}`, have, houses.count);
  }
  if (trade) add('trade', 'Verkaufserlös je Monat', info.trade.income, trade);
  if (grain) add('grain', 'Getreide im Speicher', Math.floor(city.stock.grain), grain);
  if (guarded) {
    const safe = (city.buildings ?? []).filter((b) => b.type === 'house' && b.residents > 0
      && info.buildings.get(b.id)?.guarded).length;
    add('guarded', 'Wohnhäuser im Schutz der Feuerwache', safe, guarded);
  }
  if (secured) {
    const safe = (city.buildings ?? []).filter((b) => b.type === 'house' && b.residents > 0
      && isSecured(info.buildings.get(b.id)?.reachedBy)).length;
    add('secured', 'Rundum geschützte Wohnhäuser', safe, secured);
  }
  if (wine) add('wine', 'Wein im Lager', Math.floor(city.stock.wine ?? 0), wine);
  // Wer nicht kämpfen möchte, schaltet Überfälle ab; dann entfällt das Ziel.
  if (repelled && city.settings?.raids !== 'off') add('repelled', 'Abgewehrte Überfälle', city.raids?.repelled ?? 0, repelled);
  if (rank) add('rank', `Rang: ${RANKS[rank].name}`, city.rank ?? 0, rank);
  if (monument) {
    const site = (city.buildings ?? []).find((b) => b.type === 'monument');
    add('monument', 'Bauabschnitte am Wahrzeichen', site?.level ?? 0, monument);
  }
  if (money) add('money', 'Denare in der Kasse', Math.floor(city.money), money);
  return list;
}

/** Feuerwache, Präfektur, Bauhütte und ein Arzt oder Hospital erreichen das Haus. */
const isSecured = (reachedBy) => Boolean(reachedBy) && ['fire', 'order', 'repair'].every((s) => reachedBy.has(s))
  && (reachedBy.has('doctor') || reachedBy.has('hospital'));

/** Bedingungen für einen Rang. Auf Karten unter der mittleren Größe ist weniger Platz, darum weniger verlangt. */
export function rankGoals(index, size) {
  const { population, houses } = RANKS[index].goals;
  const share = Math.min(1, (size / RANK_SIZE) ** 2);
  return {
    ...(population && { population: Math.round(population * share / 10) * 10 }),
    ...(houses && { houses: { level: houses.level, count: Math.max(1, Math.round(houses.count * share)) } }),
  };
}

export const isWon = (goals) => goals.length > 0 && goals.every((g) => g.done);

// ---------------------------------------------------------------------------
// Karten für das freie Spiel

/** Deterministische Zufallszahlen in [0, 1). */
function randomizer(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Größtes zusammenhängendes Stück Land (Wald zählt, er lässt sich roden) als Liste von Feldern. */
function mainland(cells, size) {
  const seen = new Set();
  let best = [];
  for (let start = 0; start < cells.length; start++) {
    if (seen.has(start) || cells[start] === '~' || cells[start] === 'r') continue;
    const region = [start];
    seen.add(start);
    for (const cell of region) {               // wächst während der Schleife
      const x = cell % size;
      const y = Math.floor(cell / size);
      for (const [dx, dy] of SIDES) {
        const next = (y + dy) * size + x + dx;
        if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) continue;
        if (seen.has(next) || cells[next] === '~' || cells[next] === 'r') continue;
        seen.add(next);
        region.push(next);
      }
    }
    if (region.length > best.length) best = region;
  }
  return best;
}

/** Gewässer je Landschaft. blob(x, y, radius, zeichen) malt einen unregelmäßigen Fleck. */
const WATERS = {
  river({ cells, size, random }) {
    const phase = random() * 6;
    const column = Math.round(size * (0.15 + random() * 0.1));
    const flip = random() < 0.5;
    for (let y = 0; y < size; y++) {
      const x = column + Math.round(1.6 * Math.sin(y / 4 + phase));
      for (const cx of [x, x + 1]) cells[y * size + (flip ? size - 1 - cx : cx)] = '~';
    }
  },
  coast({ cells, size, random }) {
    const phase = random() * 6;
    for (let x = 0; x < size; x++) {
      const depth = Math.round(size * 0.16 + 1.6 * Math.sin(x / 3.5 + phase));
      for (let d = 0; d < depth; d++) cells[(size - 1 - d) * size + x] = '~';
    }
  },
  lakes({ size, random, blob }) {
    const turn = random() * 6;
    for (let i = 0; i < 3; i++) {
      const angle = turn + i * 2.1;
      blob(size * (0.5 + 0.34 * Math.cos(angle)), size * (0.5 + 0.34 * Math.sin(angle)), size * 0.09, '~');
    }
  },
  island({ cells, size, random }) {
    const phase = random() * 6;
    const middle = (size - 1) / 2;
    for (let i = 0; i < cells.length; i++) {
      const dx = (i % size - middle) / (size * 0.47);
      const dy = (Math.floor(i / size) - middle) / (size * 0.47);
      if (Math.hypot(dx, dy) > 1 + 0.06 * Math.sin(Math.atan2(dy, dx) * 5 + phase)) cells[i] = '~';
    }
  },
};

/**
 * Karte für das freie Spiel, Format wie eine Mission. Gleiche Angaben ergeben die
 * gleiche Karte; Ungültiges fällt auf Standardwerte zurück. Acker liegt immer auf
 * dem größten zusammenhängenden Land, damit jede Karte spielbar ist.
 */
export function freeLevel({ size, landscape, seed } = {}) {
  const n = Number.isFinite(size)
    ? Math.min(MAP.maxSize, Math.max(FREE.sizes[0].value, Math.floor(size))) : MAP.defaultSize;
  const water = Object.hasOwn(WATERS, landscape ?? '') ? landscape : 'river';
  const random = randomizer(Number.isFinite(seed) ? Math.floor(seed) : 1);
  const cells = new Array(n * n).fill('.');
  const blob = (cx, cy, radius, char) => {
    for (let i = 0; i < cells.length; i++) {
      const distance = Math.hypot(i % n - cx, Math.floor(i / n) - cy);
      if (cells[i] === '.' && distance <= radius + random() * 1.2 - 0.6) cells[i] = char;
    }
  };
  WATERS[water]({ cells, size: n, random, blob });

  // Fels und Wald nur am Rand, die Mitte bleibt frei für die Stadt.
  const scatter = (char, count, radius) => {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const reach = n * (0.36 + random() * 0.14);
      blob(n / 2 + reach * Math.cos(angle), n / 2 + reach * Math.sin(angle), radius, char);
    }
  };
  scatter('r', Math.round(n / 7), 1);
  scatter('t', Math.round(n / 3), 1.6);

  // Mindestens ein Achtel des Landes ist Acker.
  const land = mainland(cells, n);
  const wanted = land.length / 8;
  const farmland = () => land.reduce((sum, i) => sum + (cells[i] === 'f' ? 1 : 0), 0);
  for (let tries = 0; tries < 40 && farmland() < wanted; tries++) {
    const at = land[Math.floor(random() * land.length)];
    const [x, y] = [at % n, Math.floor(at / n)];
    if (Math.hypot(x - n / 2, y - n / 2) > n * 0.18) blob(x, y, n / 9, 'f');
  }
  return { ...FREE_LEVEL, size: n, terrain: cells.join('') };
}
