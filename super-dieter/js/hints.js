// Super Dieter – Hinweise beim ersten Mal: Wird eine neue Bewegung gebraucht, sagt eine kurze
// Meldung, wie sie geht. Texte in HINTS (config.js).
//
//   const hints = createHints(state)
//   hints.enter()                     bei jedem neuen Game
//   hints.update(game, events, dt)    je Frame im Spiel, nach den anderen Meldungen
//
// Je Lauf höchstens einmal, und nie wieder, sobald Dieter die Bewegung selbst gemacht hat:
// Dann steht die id in state.hints. Andere Meldungen gehen vor.

import { HINTS } from './config.js';
import { showBanner, hideBanner, bannerText } from './screens.js';

const SHOWN = 4;                 // Sekunden
const CLING = 0.12;              // so lange muss er an der Wand rutschen
const NEAR = 4;                  // so viele Felder vorher kommt der Hinweis

const near = (hero, x) => Math.abs(x + 0.5 - (hero.x + hero.w / 2)) <= NEAR;

/** Eine Platte im Boden, knapp unter Dieters Füßen und von oben frei. */
function slabAhead(game) {
  const { hero } = game;
  const row = Math.round(hero.y + hero.h);
  for (let x = Math.floor(hero.x) - NEAR; x <= hero.x + NEAR + 1; x++) {
    if (game.tileAt(x, row) === 'Q' && !game.isSolid(x, row - 1) && near(hero, x)) return true;
  }
  return false;
}

/** Nur an hohen Wänden: Eine Stufe schafft er auch ohne Wandsprung. */
function atHighWall(game) {
  const { hero } = game;
  if (hero.wall === 0 || hero.vy <= 0) return false;
  const x = Math.floor(hero.x + hero.w / 2) + hero.wall;
  const y = Math.floor(hero.y);
  return x >= 0 && x < game.width && [1, 2, 3].every((up) => game.isSolid(x, y - up));
}

const NEEDED = {
  hatch: (game) => game.items.some((i) => i.type === 'hatch' && i.active),
  toss: (game) => game.canAct === 'throw',
  lift: (game) => game.canAct === 'lift',
  slab: (game) => game.hero.ground && slabAhead(game),
  valve: (game) => game.items.some((i) => i.type === 'valve' && near(game.hero, i.x)
    && i.y < game.hero.y && i.y > game.hero.y - 6),
};

/** Ereignis, nach dem eine Bewegung als bekannt gilt. */
const LEARNED = { hatch: 'hatch', lift: 'lift', toss: 'toss', slab: 'slab', valve: 'valve', wallJump: 'wall' };

export function createHints(state) {
  let shown = new Set();
  let cling = 0;

  const text = (id) => HINTS[id][state.settings.steering];
  const open = (id) => !shown.has(id) && !state.hints.includes(id);

  function show(id) {
    shown.add(id);
    showBanner(text(id), SHOWN);
  }

  function learn(id) {
    if (!state.hints.includes(id)) state.hints.push(id);
    if (bannerText() === text(id)) hideBanner();
  }

  return {
    enter() {
      shown = new Set();
      cling = 0;
    },
    update(game, events, dt) {
      for (const { type, enemy } of events) {
        if (Object.hasOwn(LEARNED, type)) learn(LEARNED[type]);
        if (type === 'clank' && enemy === 'hedger' && open('armor')) {
          show('armor');
          state.hints.push('armor');       // einmal erklärt genügt
        }
      }
      cling = atHighWall(game) ? cling + dt : 0;
      if (game.status !== 'playing' || bannerText() !== null) return;
      const id = cling >= CLING && open('wall') ? 'wall'
        : Object.keys(NEEDED).find((key) => open(key) && NEEDED[key](game));
      if (id) show(id);
    },
  };
}
