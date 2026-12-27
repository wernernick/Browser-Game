// Rennspiel – die Anzeige während der Fahrt in #drive. Rechnet nichts, hört auf nichts.
//
//   const hud = createHud()
//   hud.start(run, { trial, best })   vor jedem Lauf, auch beim Neustart; best = Rekord oder null
//   hud.handle(events)                Ereignisse aus run.drainEvents(): Startzählung, Runden, Platz …
//   hud.draw(run)                     je Bild; ändert nur, was neu ist
//   hud.show(an)                      ein- und ausblenden (aus: hinter Menüs ohne Rennen)
//   hud.toast(text)                   kurze Meldung

import { shownCar } from './race.js';
import { timeText } from './screens.js';
import { trackPath } from './icons.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';

export function createHud() {
  const app = $('app');
  const texts = new Map();
  let dots = [];
  let trial = false;
  let best = null;
  let place = 0;
  let toastTimer = 0;
  let placeTimer = 0;

  function setText(id, text) {
    if (texts.get(id) === text) return;
    texts.set(id, text);
    $(id).textContent = text;
  }

  function start(run, options = {}) {
    trial = options.trial === true;
    best = options.best ?? null;
    place = 0;
    app.classList.toggle('is-trial', trial);
    $('place-box').hidden = trial;
    $('wrong').hidden = true;
    $('count').classList.remove('is-on');
    $('count').textContent = '';
    $('draft').classList.remove('is-on');
    $('toast').classList.remove('is-on');
    setText('field', `/${run.cars.length}`);
    const { path, box, size } = trackPath(run.track);
    $('map').setAttribute('viewBox', box);
    $('map').querySelectorAll('path').forEach((line, i) => {
      line.setAttribute('d', path);
      line.setAttribute('stroke-width', size * (i ? 0.018 : 0.042));
    });
    // Das eigene Auto zuletzt, damit es oben liegt
    dots = run.cars.map((_, i) => {
      const dot = document.createElementNS(SVG, 'circle');
      dot.setAttribute('r', size * (i ? 0.024 : 0.036));
      dot.setAttribute('fill', i ? '#17110c' : '#ff9d2e');
      dot.setAttribute('stroke', i ? '#fff4e2' : '#1a0d04');
      dot.setAttribute('stroke-width', size * 0.01);
      return dot;
    });
    $('dots').replaceChildren(...[...dots].reverse());
    draw(run);
  }

  function draw(run) {
    const me = shownCar(run, 0);
    setText('speed', String(Math.round(me.speed * 3.6)));
    if (!trial) setText('place', String(me.place));
    const laps = Number.isFinite(run.laps) ? `/${run.laps}` : '';
    setText('lap', `Runde ${Math.max(1, Math.min(me.lap, Number.isFinite(run.laps) ? run.laps : Infinity))}${laps}`);
    setText('time', timeText(trial ? (me.total < 0 ? 0 : me.lapTime) : run.time, 1));
    setText('best', best === null ? '' : `Beste ${timeText(best)}`);
    $('turbo').style.transform = `scaleX(${me.turbo.toFixed(3)})`;
    app.classList.toggle('is-boosting', me.boosting);
    dots.forEach((dot, i) => {
      const { x, z } = i === 0 ? me : run.cars[i];
      dot.setAttribute('cx', (-x).toFixed(1));
      dot.setAttribute('cy', (-z).toFixed(1));
    });
  }

  function count(text) {
    const el = $('count');
    el.textContent = text;
    el.classList.remove('is-on');
    void el.offsetWidth;            // Bewegung von vorn beginnen
    el.classList.add('is-on');
  }

  function toast(text) {
    $('toast').textContent = text;
    $('toast').classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('is-on'), 2400);
  }

  function handle(events) {
    for (const e of events) {
      if (e.type === 'finish' && e.car === 'player') { count(`${e.place}.`); $('wrong').hidden = true; }
      if (e.car !== 'player') continue;
      if (e.type === 'count') count(String(e.number));
      else if (e.type === 'go') count('Los!');
      else if (e.type === 'draft') $('draft').classList.toggle('is-on', e.on);
      else if (e.type === 'wrongWay') $('wrong').hidden = !e.on;
      else if (e.type === 'lap') {
        const record = best === null || e.time < best;
        if (record) best = e.time;
        toast(trial && record ? `Neue Bestzeit ${timeText(e.time)}` : `Runde ${e.lap}: ${timeText(e.time)}`);
      } else if (e.type === 'place') {
        const box = $('place-box');
        box.classList.remove('is-up', 'is-down');
        if (place) box.classList.add(e.place < place ? 'is-up' : 'is-down');
        clearTimeout(placeTimer);
        placeTimer = setTimeout(() => box.classList.remove('is-up', 'is-down'), 900);
        place = e.place;
      }
    }
  }

  return { start, draw, handle, toast, show(on) { $('drive').hidden = !on; } };
}
