// Colonia Aurelia – 3D-Rundgang durch die Stadt, geführt oder frei (WebGL 2, ohne Bibliothek).
// Wird erst beim Öffnen geladen: const { openTour } = await import('./tour.js')
//
//   openTour(dialog, city, info)
//       dialog  #tour-modal; wird geöffnet, beim Schließen endet der Rundgang und gibt
//               den Grafikspeicher frei. info = analyze(city).
//       „Frei“ übernimmt an Ort und Stelle: Steuerknopf oder Pfeiltasten/WASD gehen und
//       lenken, Ziehen dreht den Blick. „Geführt“ setzt die Führung fort, wo sie war.
//       Die Wahl gilt bis zum Neuladen, gespeichert wird nichts.
//       Liest die Stadt nur. Ohne Straße oder WebGL 2 steht ein Hinweis im Fenster.
//
// Koordinaten: x = Karte x, z = Karte y, y nach oben, 1 = ein Feld.

import { BUILDINGS, HOUSE_LEVELS, MONUMENT_STAGES, TERRAIN } from './config.js';
import { createIndex } from './engine.js';
import { isRoad as carriesRoad } from './state.js';
import { setIcon } from './icons.js';
import { planTour, createWalk, createRoam, facing } from './tour-path.js';
import { blazeSpots, buildModels, groundMesh, WATER_LEVEL } from './tour-models.js';
import { createWalkers } from './walkers.js';

const EYE = 0.3;                 // Augenhöhe in Feldern
const VIEW = 27;                 // Sichtweite, dahinter Dunst
const SHADOW_SIZE = 2048;
const SHADOW_REACH = 15;         // Felder um die Kamera mit Schatten
const SHADOW_STEP = 3;           // so weit gehen, bis der Schatten neu entsteht
const MAX_RATIO = 2;             // Pixel je CSS-Pixel
const SLOW_FRAME = 1 / 42;       // langsamer im Schnitt: gröber zeichnen
const LOOK_BACK = 1.6;           // Sekunden nach dem Umsehen, bis der Blick zurückkehrt
const FLOATS = 12;               // je Exemplar: Ort 3, Zufall, cos, sin, Maß, Schritt, Farbe 3, Rauchhöhe
const SUN = normalize([-0.52, 0.6, 0.42]);

/** Durchsichtiges, wird zuletzt gezeichnet. Rauch: [unterer Rand, Höhe] in Feldern. */
const GLASSY = ['shadow', 'miasma', 'potterySmoke', 'bathsSmoke', 'fireSmoke'];
const SMOKE = { pottery: [0.4, 0.75], baths: [1.07, 0.74], fire: [0.7, 1.4] };

const TUNICS = ['#d9d2bd', '#b8472f', '#4f7d8c', '#c99a3a', '#7d8f4a'];
const DRESS = {
  carrier: '#9c6b3f', vendor: '#4f7d8c', collector: '#7a2f55', priest: '#f4f0e4', bearer: '#5f86a8',
  farmer: '#b58a3c', bather: '#e9efe9', actor: '#8e4f8a', fireman: '#b3301f', guard: '#4f6a86', builder: '#c08a3e',
  healer: '#f2efe2', pupil: '#7fae5a', scholar: '#4f8c92', senator: '#f8f4ea', soldier: '#a8392a', raider: '#5b5a3c',
};
/** Was eine Figur trägt, als eigene Körper. */
const GEAR = { fireman: ['helmet'], soldier: ['helmet', 'spear', 'shield'], guard: ['helmet'], raider: ['hood', 'club'] };

function normalize(v) {
  const length = Math.hypot(...v);
  return v.map((k) => k / length);
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Spaltenweise 4×4: Drehung aus rechts, oben, vorn und Verschiebung. */
function viewMatrix(eye, right, up, forward) {
  return [
    right[0], up[0], -forward[0], 0, right[1], up[1], -forward[1], 0, right[2], up[2], -forward[2], 0,
    -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
  ];
}
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

// --- Schattierung ----------------------------------------------------------------

const PLACE = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in vec4 iPlace;
layout(location=4) in vec4 iTurn;
layout(location=5) in vec4 iTint;
uniform float uTime;
vec3 placed(int mat) {
  vec3 p = aPos * iTurn.z;
  if (mat == 13 || mat == 14) {
    float swing = sin(iTurn.w) * (mat == 13 ? 1. : -1.);
    float hip = aPos.y > .115 ? .22 : .11;
    p.z += swing * (hip - aPos.y) * .55;
  }
  vec3 w = vec3(p.x * iTurn.x - p.z * iTurn.y, p.y, p.x * iTurn.y + p.z * iTurn.x) + iPlace.xyz;
  if (mat == 11) w.x += sin(uTime * 1.6 + w.x * 2. + w.z * 1.4) * p.y * .16;
  if (mat == 5) w.x += sin(uTime * .9 + iPlace.x * 3. + p.y * 3.) * p.y * .012;
  if (mat == 10) w.xz += vec2(sin(uTime * 9. + p.x * 40.), cos(uTime * 7. + p.z * 40.)) * p.y * .08;
  return w;
}`;

const VERTEX = `#version 300 es
precision highp float;
${PLACE}
uniform mat4 uCamera, uSun;
out vec3 vWorld, vLocal, vNormal, vLocalNormal, vColor, vShadow;
flat out int vMat;
flat out float vSeed;
out float vHeight;
void main() {
  int mat = int(aColor.a * 255. + .5);
  vec3 w = placed(mat);
  vec3 n = normalize(aNormal);
  vWorld = w;
  vLocal = aPos;
  vLocalNormal = n;
  vNormal = vec3(n.x * iTurn.x - n.z * iTurn.y, n.y, n.x * iTurn.y + n.z * iTurn.x);
  vColor = mat == 12 ? iTint.rgb : aColor.rgb;
  vHeight = iTint.w > 0. ? clamp((aPos.y - iTint.x) / iTint.w, 0., 1.) : 0.;
  vMat = mat;
  vSeed = iPlace.w;
  vec4 s = uSun * vec4(w + vNormal * .02, 1.);
  vShadow = s.xyz * .5 + .5;
  gl_Position = uCamera * vec4(w, 1.);
}`;

const SKY = `
uniform vec3 uSunDir;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.);
  vec3 c = mix(vec3(.93, .80, .62), vec3(.35, .56, .80), pow(h, .5));
  float sun = max(dot(d, uSunDir), 0.);
  return c + vec3(1., .75, .4) * (pow(sun, 12.) * .22 + pow(sun, 700.) * 2.);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${SKY}
uniform vec3 uEye;
uniform float uTime, uFar;
uniform sampler2DShadow uShadow;
in vec3 vWorld, vLocal, vNormal, vLocalNormal, vColor, vShadow;
flat in int vMat;
flat in float vSeed;
in float vHeight;
out vec4 color;

float lit() {
  vec3 s = vShadow;
  vec2 d = abs(s.xy - .5);
  float edge = 1. - smoothstep(.44, .5, max(d.x, d.y));
  if (edge <= 0. || s.z > 1.) return 1.;
  float t = 1. / float(${SHADOW_SIZE}), sum = 0.;
  s.z -= .0012;
  sum += texture(uShadow, s + vec3(-t, -t, 0.));
  sum += texture(uShadow, s + vec3(t, -t, 0.));
  sum += texture(uShadow, s + vec3(-t, t, 0.));
  sum += texture(uShadow, s + vec3(t, t, 0.));
  return mix(1., sum * .25, edge);
}
/** Fugen: 1 auf der Fläche, 0 in der Fuge; verschwinden in der Ferne. */
float joint(float x, float width) {
  float f = fract(x), w = fwidth(x) * 1.2;
  float line = smoothstep(0., width + w, f) * smoothstep(0., width + w, 1. - f);
  return mix(line, 1., clamp(w * 2.5, 0., 1.));
}
float grade(vec2 p) { return noise(p) * .6 + noise(p * 2.7) * .4; }

void main() {
  vec3 view = uEye - vWorld;
  float dist = length(view);
  vec3 base = pow(vColor, vec3(2.2));
  vec3 n = normalize(vNormal);
  vec3 ln = abs(vLocalNormal);
  // Fläche der Wand oder des Bodens für Muster
  vec2 wall = ln.y > .7 ? vLocal.xz : ln.x > ln.z ? vLocal.zy : vLocal.xy;
  float shine = 0., alpha = 1.;

  if (vMat == 1) {
    base *= .86 + .2 * grade(wall * 9. + vSeed) + (vSeed - .5) * .1;
    base = mix(base * vec3(.74, .66, .56), base, smoothstep(0., .2, vLocal.y + noise(wall * 14.) * .1));
  } else if (vMat == 2) {
    float along = ln.x > ln.z ? vLocal.z : vLocal.x;
    float slope = ln.y > .95 ? (ln.x > ln.z ? vLocal.x : vLocal.z) : vLocal.y;
    float rib = abs(fract(along * 15.) - .5) * 2.;
    float soft = clamp(fwidth(along * 15.) * 1.4, 0., 1.);
    base *= mix(.58 + .56 * smoothstep(.1, .75, rib), .95, soft);
    base *= mix(.8, 1., joint(slope * 13., .1)) * (.8 + .4 * hash(floor(vec2(along * 15., slope * 13.)) + vSeed));
  } else if (vMat == 3) {
    vec2 q = wall * vec2(6., 7.);
    q.x += step(1., mod(floor(q.y), 2.)) * .5;
    base *= (.72 + .28 * joint(q.x, .035) * joint(q.y, .045)) * (.86 + .26 * hash(floor(q) + vSeed));
  } else if (vMat == 4) {
    vec2 q = ln.y > .7 ? wall.yx : wall;
    base *= (.6 + .4 * joint(q.x * 13., .07)) * (.8 + .34 * noise(vec2(floor(q.x * 13.) * 7.3, q.y * 9.)) + .08 * noise(q * vec2(90., 6.)));
  } else if (vMat == 16) {
    base *= .62 + .6 * noise(vec2((ln.x > ln.z ? vLocal.z : vLocal.x) * 60., vLocal.y * 9.)) * mix(.8, 1., joint(vLocal.y * 9., .16));
  } else if (vMat == 5) {
    base *= .55 + .8 * grade(vLocal.xz * 15. + vLocal.y * 17.);
    n = normalize(n + (vec3(noise(vLocal.xy * 24.), noise(vLocal.yz * 24.), noise(vLocal.zx * 24.)) - .5) * .9);
  } else if (vMat == 7) {
    float blades = noise(vWorld.xz * vec2(46., 40.));
    base *= .5 + .3 * grade(vWorld.xz * 1.3) + .34 * mix(blades, .5, clamp(dist / 9., 0., 1.));
    base = mix(base, base * vec3(1.25, 1.05, .7), noise(vWorld.xz * .5 + 7.) * .5);
  } else if (vMat == 8) {
    base *= .68 + .5 * grade(vWorld.xz * 11.);
  } else if (vMat == 9) {
    // Unregelmäßiges Pflaster: jeder Punkt gehört zum nächsten Stein.
    vec2 q = vWorld.xz * 8.5, cell = floor(q);
    float a = 9., b = 9.;
    vec2 stone = cell;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = cell + vec2(i, j);
      vec2 o = c + .5 + (vec2(hash(c), hash(c + 17.)) - .5) * .7 - q;
      float d = dot(o, o);
      if (d < a) { b = a; a = d; stone = c; } else if (d < b) b = d;
    }
    float gap = smoothstep(.0, .22, sqrt(b) - sqrt(a));
    float far = clamp(dist / 14., 0., 1.);
    base *= mix((.42 + .58 * gap) * (.76 + .42 * hash(stone + 3.)), .86, far);
    shine = gap * .06;
  } else if (vMat == 6) {
    vec2 q = vWorld.xz * 5.;
    float t = uTime * .5;
    n = normalize(vec3(noise(q + t) + noise(q * 2.3 - t) - 1., 5., noise(q + 9. - t) + noise(q * 2.1 + t + 5.) - 1.));
    shine = 1.;
  } else if (vMat == 10) {
    color = vec4(vColor * (1.05 + .2 * sin(uTime * 13. + vLocal.y * 20.)), 1.);
    return;
  } else if (vMat == 15) {
    float r = length(vLocal.xz) / .07;
    color = vec4(.1, .06, .02, .4 * (1. - smoothstep(.2, 1., r)));
    return;
  } else if (vMat == 17) {
    // Dichte Mitte, weiche Ränder, nach oben dünner; vHeight läuft von 0 bis 1.
    float rim = abs(dot(normalize(vec3(n.x, 0., n.z)), normalize(vec3(view.x, 0., view.z))));
    float puff = grade(vec2(vWorld.x * 6. + vWorld.z * 6., vWorld.y * 6. - uTime * 1.1));
    alpha = smoothstep(.15, .9, rim) * smoothstep(.25, .7, puff) * (1. - vHeight) * smoothstep(0., .12, vHeight) * .7;
  }

  if (!gl_FrontFacing && dot(n, view) < 0.) n = -n;
  float sun = max(dot(n, uSunDir), 0.) * lit();
  vec3 sky = mix(vec3(.34, .27, .19), vec3(.47, .55, .68), n.y * .5 + .5);
  // Am Boden kommt weniger Himmelslicht an.
  if (vMat != 6 && vMat != 7 && vMat != 9) sky *= mix(.62, 1., smoothstep(0., .4, vWorld.y));
  vec3 c = base * (sky + vec3(2.2, 1.78, 1.2) * sun);
  if (shine > 0.) {
    vec3 v = view / dist;
    vec3 r = reflect(-v, n);
    r.y = abs(r.y);
    float f = .04 + .96 * pow(1. - max(dot(n, v), 0.), 4.);
    c = mix(c, pow(skyColor(r), vec3(2.2)), f * shine * .8);
  }
  c = pow(c / (1. + c * .28), vec3(1. / 2.2));
  vec3 dir = -view / dist;
  float haze = smoothstep(uFar * .3, uFar, dist);
  c = mix(c, skyColor(normalize(vec3(dir.x, max(dir.y, 0.) * .4, dir.z))), haze);
  color = vec4(c, alpha);
}`;

const SKY_VERTEX = `#version 300 es
uniform vec3 uForward, uRight, uUp;
out vec3 vDir;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  vDir = uForward + uRight * p.x + uUp * p.y;
  gl_Position = vec4(p, 1., 1.);
}`;

const SKY_FRAGMENT = `#version 300 es
precision highp float;
${SKY}
uniform float uTime;
in vec3 vDir;
out vec4 color;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyColor(d);
  if (d.y > .02) {
    vec2 p = d.xz / (d.y + .12) * 1.3 + uTime * .006;
    float cloud = noise(p) * .5 + noise(p * 2.1 + 3.) * .3 + noise(p * 4.3) * .2;
    c = mix(c, vec3(1., .96, .9), smoothstep(.52, .8, cloud) * .75 * smoothstep(.02, .25, d.y));
  }
  // Ferne Hügel
  float a = atan(d.z, d.x);
  vec2 ring = vec2(cos(a), sin(a));
  float back = .05 + .075 * noise(ring * 2.6 + 4.) + .02 * noise(ring * 9.);
  float front = .015 + .05 * noise(ring * 3.4 + 11.) + .012 * noise(ring * 14.);
  float soft = fwidth(d.y) * 1.5;
  c = mix(c, vec3(.66, .68, .70), (1. - smoothstep(back - soft, back + soft, d.y)) * .75);
  c = mix(c, vec3(.60, .63, .52), (1. - smoothstep(front - soft, front + soft, d.y)) * .8);
  c = mix(c, skyColor(vec3(d.x, 0., d.z)), 1. - smoothstep(-.01, .012, d.y));
  color = vec4(c, 1.);
}`;

const DEPTH_VERTEX = `#version 300 es
precision highp float;
${PLACE}
uniform mat4 uSun;
void main() {
  int mat = int(aColor.a * 255. + .5);
  gl_Position = mat == 15 || mat == 17 || mat == 10 ? vec4(2., 2., 2., 1.) : uSun * vec4(placed(mat), 1.);
}`;
const DEPTH_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}`;

function createProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(program)
      + gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('\n'));
  }
  const at = {};
  return { program, uniform: (name) => (at[name] ??= gl.getUniformLocation(program, name)) };
}

// --- Stadt in Exemplare übersetzen ---------------------------------------------------

/** Alles Feststehende: [{ model, x, y, z, cos, sin, seed }]. */
function placeCity(city, info) {
  const { size, terrain } = city.map;
  const index = createIndex(city);
  const at = (x, y) => (x >= 0 && y >= 0 && x < size && y < size ? y * size + x : -1);
  const isRoad = (x, y) => carriesRoad(index[at(x, y)]?.type);
  const isWater = (x, y) => at(x, y) >= 0 && TERRAIN[terrain[at(x, y)]].id === 'water';
  const list = [];
  const put = (model, x, z, [dx, dz] = [0, 1], y = 0) => list.push({
    model, x, y, z, cos: dz, sin: -dx, seed: (Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1 / 2 + 0.5,
  });

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const { id } = TERRAIN[terrain[at(x, y)]];
      if (index[at(x, y)] || (id !== 'trees' && id !== 'rock')) continue;
      const turn = [[0, 1], [1, 0], [0, -1], [-1, 0]][(x * 7 + y * 5) % 4];
      put(id === 'rock' ? 'rock0' : `trees${(x * 3 + y) % 3}`, x + 0.5, y + 0.5, turn);
    }
  }
  /** Leitungen, Mauern, Tore: Teile je nach Nachbarn. */
  const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const joins = {
    wall: ({ type }) => BUILDINGS[type]?.blocks,
    water: ({ type }) => BUILDINGS[type]?.carries?.includes('water') || type === 'reservoir' || type === 'fountain',
  };
  function placeLinked(b) {
    const near = (kind) => SIDES.filter(([dx, dy]) => {
      const other = index[at(b.x + dx, b.y + dy)];
      return other && joins[kind](other);
    });
    const [cx, cy] = [b.x + 0.5, b.y + 0.5];
    const all = (model, dirs) => { for (const dir of dirs) put(model, cx, cy, dir); };
    const { blocks, carries } = BUILDINGS[b.type];
    const roadDirs = SIDES.filter(([dx, dy]) => isRoad(b.x + dx, b.y + dy));
    if (roadDirs.length && carries?.includes('road')) {
      // Quer zur Straße; an Kreuzungen entscheidet, woher Mauer oder Leitung kommt.
      const straight = roadDirs.every(([dx]) => dx === roadDirs[0][0] || dx === -roadDirs[0][0]);
      const other = near(blocks ? 'wall' : 'water')[0];
      const [dx, dy] = straight || !other ? roadDirs[0] : [other[1], other[0]];
      put(blocks ? 'gate' : 'archway', cx, cy, [dx, dy]);
      if (!blocks) all('ductBare', [[dy, dx], [-dy, -dx]]);
      return;
    }
    if (carries?.includes('road')) {
      put(blocks ? 'gate' : 'archway', cx, cy);
      if (!blocks) all('ductBare', [[1, 0], [-1, 0]]);
      return;
    }
    const pair = (dirs) => (dirs.length ? dirs : [[1, 0], [-1, 0]]);
    if (blocks) {
      const dirs = pair(near('wall'));
      const straight = dirs.length === 2 && dirs[0][0] === -dirs[1][0] && dirs[0][1] === -dirs[1][1];
      all('wallArm', dirs);
      put(straight || carries ? 'wallCore' : 'wallTower', cx, cy);
      if (carries) all('ductBare', near('water').length ? near('water') : [[0, 1], [0, -1]]);
    } else {
      const dirs = pair(near('water'));
      all('ductArm', dirs);
      put('ductPost', cx, cy);
    }
  }
  const burning = new Set(info.events.filter((e) => e.type === 'fire').map((e) => e.target));
  for (const b of city.buildings) {
    if (b.type === 'road' || !BUILDINGS[b.type]) continue;
    if (BUILDINGS[b.type].blocks || BUILDINGS[b.type].carries) {
      placeLinked(b);
      continue;
    }
    const span = BUILDINGS[b.type].size;
    // Die Schauseite zeigt zur Straße, am Hafen zum Wasser.
    const wanted = b.type === 'harbour' ? isWater : isRoad;
    const { dir, hits } = facing(b, wanted);
    const entry = info.buildings.get(b.id);
    const [cx, cy] = [b.x + span / 2, b.y + span / 2];
    let model = b.type;
    if (b.type === 'house') model = b.level === 0 && b.residents <= 0 ? 'plot' : `house${b.level}`;
    if (b.type === 'monument') model = `monument${b.level}`;
    if (b.type === 'farm') model = `farm${Math.min(2, Math.floor((b.progress || 0) * 3))}`;
    if (b.type === 'theatre' && info.buildings.get(b.id)?.burning > 0) model = 'theatreEmpty';
    put(model, cx, cy, dir);
    const smoke = (type) => {
      put(`${type}Smoke`, cx, cy, dir);
      const [low, rise] = SMOKE[type];
      Object.assign(list.at(-1), { tint: [low, 0, 0], rise });
    };
    if (entry?.sick > 0) {
      put('miasma', cx, cy, dir);
      Object.assign(list.at(-1), { tint: [0, 0, 0], rise: 1.3 });
    }
    if (entry?.cracked > 0) {
      put('cracks', cx, cy, dir);
      list.at(-1).scale = span;
    }
    if (entry?.burning > 0) {
      const [dx, dz] = dir;
      const spots = blazeSpots(b.type === 'house' ? `house${b.level}` : b.type, span);
      for (const { u, v, z, scale } of spots) {
        put('blaze', cx + u * dz + v * dx, cy - u * dx + v * dz, dir, z);
        list.at(-1).scale = scale;
      }
      put('embers', cx, cy, dir);
      list.at(-1).scale = span;
      const { u, v, z } = spots[0];
      put('fireSmoke', cx + u * dz + v * dx, cy - u * dx + v * dz, dir, z - 0.5);
      Object.assign(list.at(-1), { tint: [SMOKE.fire[0], 0, 0], rise: SMOKE.fire[1] });
    } else if (burning.has(b.id)) {
      put('fire', cx, cy);
      smoke('fire');
    } else if (SMOKE[b.type] && info.buildings.get(b.id)?.active) smoke(b.type);
    if (b.type === 'harbour' && hits > 0 && info.buildings.get(b.id)?.active) {
      put('ship', cx + dir[0] * 1.45, cy + dir[1] * 1.45, dir, WATER_LEVEL + 0.02);
    }
  }
  return { list, isRoad };
}

// --- Darstellung -----------------------------------------------------------------------

function createScene(canvas, city, info) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const main = createProgram(gl, VERTEX, FRAGMENT);
  const sky = createProgram(gl, SKY_VERTEX, SKY_FRAGMENT);
  const depth = createProgram(gl, DEPTH_VERTEX, DEPTH_FRAGMENT);

  const { list, isRoad } = placeCity(city, info);
  const meshes = { ...buildModels(), ground: groundMesh(city, isRoad) };
  const instances = gl.createBuffer();
  for (const mesh of Object.values(meshes)) {
    mesh.vao = gl.createVertexArray();
    gl.bindVertexArray(mesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    mesh.data = null;
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, 20, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    for (let i = 0; i < 6; i++) gl.enableVertexAttribArray(i);
    for (let i = 3; i < 6; i++) gl.vertexAttribDivisor(i, 1);
  }
  const skyVao = gl.createVertexArray();
  const solid = Object.keys(meshes).filter((name) => !GLASSY.includes(name));

  const shadowMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowMap);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  const shadowTarget = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let buffer = new Float32Array(FLOATS * 256);
  /** Zeichnet alle Exemplare dieser Modelle, gebündelt. */
  function drawAll(items, models) {
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.model)) groups.set(item.model, []);
      groups.get(item.model).push(item);
    }
    if (buffer.length < items.length * FLOATS) buffer = new Float32Array(items.length * FLOATS * 2);
    let n = 0;
    const starts = new Map();
    for (const name of models) {
      const group = groups.get(name);
      if (!group) continue;
      starts.set(name, n);
      for (const i of group) {
        const tint = i.tint ?? [1, 1, 1];
        buffer.set([i.x, i.y, i.z, i.seed ?? 0, i.cos, i.sin, i.scale ?? 1, i.phase ?? 0, tint[0], tint[1], tint[2], i.rise ?? 0], n * FLOATS);
        n += 1;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, buffer.subarray(0, n * FLOATS), gl.DYNAMIC_DRAW);
    for (const [name, start] of starts) {
      const mesh = meshes[name];
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      for (let i = 0; i < 3; i++) gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, FLOATS * 4, (start * FLOATS + i * 4) * 4);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.count, groups.get(name).length);
    }
  }

  const ground = { model: 'ground', x: 0, y: 0, z: 0, cos: 1, sin: 0 };
  let sunMatrix = null;
  let sunAt = null;
  function drawShadow(eye, time) {
    sunAt = [Math.round(eye[0]), 0, Math.round(eye[2])];
    const forward = SUN.map((k) => -k);
    const right = normalize(cross(forward, [0, 1, 0]));
    const up = cross(right, forward);
    const from = sunAt.map((k, i) => k + SUN[i] * 30);
    const s = 1 / SHADOW_REACH;
    const flat = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, -1 / 30, 0, 0, 0, -1, 1];
    sunMatrix = multiply(flat, viewMatrix(from, right, up, forward));
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowTarget);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth.program);
    gl.uniformMatrix4fv(depth.uniform('uSun'), false, sunMatrix);
    gl.uniform1f(depth.uniform('uTime'), time);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    drawAll(list.filter((i) => Math.hypot(i.x - sunAt[0], i.z - sunAt[2]) < SHADOW_REACH * 1.5), solid);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return {
    gl,
    draw({ eye, yaw, pitch, time, people }) {
      if (!sunAt || Math.hypot(eye[0] - sunAt[0], eye[2] - sunAt[2]) > SHADOW_STEP) drawShadow(eye, time);
      const aspect = canvas.width / canvas.height;
      // Hochkant etwas weiter, damit Dächer und Straße ins Bild passen.
      const half = Math.min(0.87, Math.max(0.49, Math.tan(0.49) / aspect));
      const forward = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
      const right = [-Math.sin(yaw), 0, Math.cos(yaw)];
      const up = cross(right, forward);
      const [near, far] = [0.03, 120];
      const lens = [1 / (half * aspect), 0, 0, 0, 0, 1 / half, 0, 0,
        0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
      const camera = multiply(lens, viewMatrix(eye, right, up, forward));

      // Nur zeichnen, was vor der Kamera und nicht im Dunst liegt.
      const wide = Math.hypot(half, half * aspect) + 0.12;
      const visible = [...list, ...people].filter((i) => {
        const [dx, dz] = [i.x - eye[0], i.z - eye[2]];
        const ahead = dx * Math.cos(yaw) + dz * Math.sin(yaw);
        const side = Math.abs(dz * Math.cos(yaw) - dx * Math.sin(yaw));
        return ahead > -1.8 && ahead < VIEW && side < Math.max(0, ahead) * wide * 1.3 + 2.6;
      });
      visible.push(ground);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(main.program);
      gl.bindTexture(gl.TEXTURE_2D, shadowMap);
      gl.uniformMatrix4fv(main.uniform('uCamera'), false, camera);
      gl.uniformMatrix4fv(main.uniform('uSun'), false, sunMatrix);
      gl.uniform3fv(main.uniform('uSunDir'), SUN);
      gl.uniform3fv(main.uniform('uEye'), eye);
      gl.uniform1f(main.uniform('uTime'), time);
      gl.uniform1f(main.uniform('uFar'), VIEW);
      drawAll(visible, solid);

      gl.useProgram(sky.program);
      gl.bindVertexArray(skyVao);
      gl.uniform3fv(sky.uniform('uForward'), forward);
      gl.uniform3fv(sky.uniform('uRight'), right.map((k) => k * half * aspect));
      gl.uniform3fv(sky.uniform('uUp'), up.map((k) => k * half));
      gl.uniform3fv(sky.uniform('uSunDir'), SUN);
      gl.uniform1f(sky.uniform('uTime'), time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(main.program);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      drawAll(visible, GLASSY);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

// --- Bedienung ------------------------------------------------------------------------------

/** Tasten beim freien Gehen: [vor, drehen]. */
const KEYS = {
  ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
  KeyW: [1, 0], KeyS: [-1, 0], KeyA: [0, -1], KeyD: [0, 1],
};
let free = false;                // zuletzt gewählte Art

export function openTour(dialog, city, info) {
  if (dialog.open) return;
  const $ = (name) => dialog.querySelector(`[data-tour="${name}"]`);
  const [holder, title, text, pause, modes, guided, roaming, stick, knob] =
    ['view', 'title', 'text', 'pause', 'modes', 'guided', 'free', 'stick', 'knob'].map($);
  const say = (heading, line) => {
    if (title.textContent !== heading) title.textContent = heading;
    if (text.textContent !== line) text.textContent = line;
  };
  const listeners = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: listeners.signal });
  let frame = 0;
  let scene = null;
  let observer = null;
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    listeners.abort();
    observer?.disconnect();
    scene?.dispose();
    holder.replaceChildren();
  }, { once: true });
  on($('close'), 'click', () => dialog.close());

  const fail = (line) => {
    cancelAnimationFrame(frame);
    for (const el of [pause, modes, stick]) el.hidden = true;
    say('Kein Rundgang möglich', line);
  };
  for (const el of [pause, modes, stick]) el.hidden = true;   // erst zeigen, wenn alles steht
  say('Rundgang', 'Ziehen, um dich umzusehen.');
  dialog.showModal();
  // Sonst leuchtet gleich der Schließen-Knopf auf.
  dialog.tabIndex = -1;
  dialog.focus();

  const tour = planTour(city);
  if (!tour) {
    fail('Baue zuerst eine Straße. Der Rundgang führt an ihr entlang.');
    return;
  }
  // Ein Canvas lässt sich nach dem Freigeben nicht wiederverwenden, daher stets neu.
  const canvas = document.createElement('canvas');
  holder.replaceChildren(canvas);
  try {
    scene = createScene(canvas, city, info);
  } catch (error) {
    console.error(error);
  }
  if (!scene) {
    fail('Dieses Gerät oder dieser Browser kann die 3D-Ansicht nicht zeigen.');
    return;
  }
  on(canvas, 'webglcontextlost', () => fail('Die 3D-Ansicht wurde unterbrochen. Schließe sie und öffne sie neu.'));

  const crowd = createWalkers();
  crowd.sync(city, info);
  for (let i = 0; i < 400; i++) crowd.step(0.1);

  let walk = createWalk(tour);
  let roam = null;               // gesetzt, solange man frei geht
  const steer = { id: null, ahead: 0, turn: 0 };
  const keys = new Set();
  let running = true;
  let time = 0;
  let last = null;
  let ratio = Math.min(MAX_RATIO, globalThis.devicePixelRatio || 1);
  const look = { yaw: 0, pitch: 0, held: null, rest: 0 };

  const resize = () => {
    const [w, h] = [holder.clientWidth, holder.clientHeight].map((k) => Math.max(1, Math.round(k * ratio)));
    // Schon das Setzen löscht das Bild.
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  };
  resize();

  // Zu langsame Geräte zeichnen gröber, statt zu ruckeln.
  let measured = 0;
  let spent = 0;
  function adapt(dt) {
    measured += 1;
    if (measured <= 10) return;                // die ersten Bilder sind immer langsam
    spent += dt;
    if (measured < 50) return;
    if (spent / 40 > SLOW_FRAME && ratio > 0.75) {
      ratio = Math.max(0.75, ratio * 0.8);
      resize();
    }
    measured = 0;
    spent = 0;
  }

  function people(eye) {
    const list = [];
    for (const w of crowd.list) {
      const field = w.kind === 'farmer' || w.free;
      const lane = w.still ? 0 : 0.24;
      const x = w.x + (field ? 0 : 0.5 - w.dy * lane);
      const z = w.y + (field ? 0 : 0.5 + w.dx * lane);
      if (Math.hypot(x - eye[0], z - eye[2]) < 0.32) continue;
      const length = Math.hypot(w.dx, w.dy) || 1;
      const at = { x, z, y: 0.008, cos: w.dy / length, sin: -w.dx / length, phase: w.still ? 0 : w.phase };
      list.push({ ...at, model: 'person', tint: rgb(DRESS[w.kind] ?? TUNICS[(w.tone ?? 0) % TUNICS.length]) });
      list.push({ ...at, model: 'shadow' });
      if (w.load) list.push({ ...at, model: 'basket' });
      for (const model of GEAR[w.kind] ?? []) list.push({ ...at, model });
      if (w.kind === 'fireman') {
        if (w.still && Math.sin(time * 4 + w.slot * 2) > -0.2) list.push({ ...at, model: 'water' });
      }
    }
    return list;
  }

  function describeBuilding(building) {
    const def = BUILDINGS[building.type];
    const { burning, guarded, sick, cracked, reachedBy } = info.buildings.get(building.id) ?? {};
    if (burning > 0) {
      say('Es brennt!', guarded ? 'Der Löschtrupp ist schon bei der Arbeit.' : 'Hier fehlt eine Feuerwache in der Nähe.');
    } else if (sick > 0) {
      say('Seuche!', reachedBy.has('hospital') || reachedBy.has('doctor') ? 'Die Kranken werden schon versorgt.' : 'Hier fehlt ein Arzt oder ein Hospital in der Nähe.');
    } else if (cracked > 0) {
      say(`${def.name}: Risse!`, reachedBy.has('repair') ? 'Die Baumeister sind unterwegs.' : 'Hier fehlt eine Bauhütte in der Nähe.');
    } else if (building.type === 'monument') {
      say(def.name, building.level < MONUMENT_STAGES.length ? `Noch im Bau: ${MONUMENT_STAGES[building.level].name}.` : 'Das Wahrzeichen der Stadt ist vollendet.');
    } else if (building.type === 'house') {
      const { name } = HOUSE_LEVELS[building.level];
      say(name, `Hier wohnen ${Math.floor(building.residents)} Menschen.`);
    } else say(def.name, def.description);
  }

  function describe() {
    if (roam) {
      const building = roam.facingBuilding();
      if (roam.way === 'choice') say('Abzweig', 'Lenke nach links oder rechts.');
      else if (roam.way === 'end') say('Ende der Straße', 'Dreh dich um oder geh rückwärts.');
      else if (building) describeBuilding(building);
      else say('Freier Rundgang', 'Knopf: gehen und lenken. Ziehen: umsehen.');
      return;
    }
    if (walk.stop) describeBuilding(walk.stop.building);
    else if (walk.done) {
      say('Ende des Rundgangs', 'Mit dem Pfeil beginnt er von vorn.');
    } else if (look.held || look.yaw || look.pitch) say('Rundgang', 'Der Blick kehrt gleich zum Weg zurück.');
    else say('Rundgang', running ? 'Ziehen, um dich umzusehen.' : 'Pause. Ziehen, um dich umzusehen.');
    const name = walk.done ? 'restart' : running ? 'pause' : 'play';
    setIcon(pause, name);
    pause.setAttribute('aria-label', { restart: 'Von vorn', pause: 'Pause', play: 'Weiter' }[name]);
  }

  function stroll(dt) {
    let { ahead, turn } = steer;
    for (const code of keys) {
      ahead += KEYS[code][0];
      turn += KEYS[code][1];
    }
    ahead = Math.max(-1, Math.min(1, ahead));
    turn = Math.max(-1, Math.min(1, turn));
    const guide = !look.held && look.rest <= 0;
    roam.step(dt, { ahead, turn, guide });
    // Beim Gehen kehrt der Blick auf Augenhöhe zurück.
    if (guide && ahead) look.pitch *= Math.exp(-dt * 2.5);
  }

  function release() {
    Object.assign(steer, { id: null, ahead: 0, turn: 0 });
    knob.style.transform = '';
    keys.clear();
  }

  function choose(value) {
    free = value;
    release();
    if (free && !roam) roam = createRoam(city, { x: walk.x, y: walk.y, yaw: walk.yaw + look.yaw });
    if (!free) roam = null;
    Object.assign(look, { yaw: 0, pitch: free ? look.pitch : 0, rest: 0 });
    guided.setAttribute('aria-pressed', String(!free));
    roaming.setAttribute('aria-pressed', String(free));
    pause.hidden = free;
    stick.hidden = !free;
    modes.hidden = false;
  }

  function step(now) {
    frame = requestAnimationFrame(step);
    const elapsed = last === null ? 0 : (now - last) / 1000;
    last = now;
    const dt = Math.min(0.1, elapsed);
    if (elapsed < 0.5) adapt(elapsed);
    if (roam || running) {
      time += dt;
      crowd.step(dt);
    }
    if (roam) stroll(dt);
    else if (running) walk.step(dt);
    if (roam) look.rest -= look.held ? 0 : dt;
    else if (!look.held) {
      look.rest -= dt;
      if (look.rest <= 0 && running) {
        for (const key of ['yaw', 'pitch']) {
          look[key] *= Math.exp(-dt * 2.5);
          if (Math.abs(look[key]) < 0.01) look[key] = 0;
        }
      }
    }
    describe();
    const guide = roam ?? walk;
    const eye = [guide.x, EYE, guide.y];
    // Hochkant ist viel Himmel und Pflaster im Bild: etwas höher schauen.
    const lift = canvas.height > canvas.width ? 0.1 : 0;
    const pitch = Math.max(-1.1, Math.min(1.1, guide.pitch + lift + look.pitch));
    scene.draw({ eye, yaw: guide.yaw + look.yaw, pitch, time, people: people(eye) });
  }

  on(canvas, 'pointerdown', (event) => {
    if (look.held && !event.isPrimary) return;
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    look.held = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  on(canvas, 'pointermove', (event) => {
    if (look.held?.id !== event.pointerId) return;
    const by = (event.clientX - look.held.x) * 0.006;
    if (roam) roam.yaw -= by;    // frei: Der Blick ist auch die Richtung
    else look.yaw = Math.atan2(Math.sin(look.yaw - by), Math.cos(look.yaw - by));
    look.pitch = Math.max(-1.1, Math.min(1.1, look.pitch + (event.clientY - look.held.y) * 0.004));
    look.held.x = event.clientX;
    look.held.y = event.clientY;
  });
  for (const type of ['pointerup', 'pointercancel']) {
    on(canvas, type, (event) => {
      if (look.held?.id !== event.pointerId) return;
      look.held = null;
      look.rest = LOOK_BACK;
    });
  }
  // Steuerknopf: hoch und runter geht, seitlich lenkt. Er läuft neben dem Umsehen her.
  const push = (event) => {
    const box = stick.getBoundingClientRect();
    const reach = box.width / 2 - 24;
    let [dx, dy] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2].map((k) => k / reach);
    const long = Math.max(1, Math.hypot(dx, dy));
    [dx, dy] = [dx / long, dy / long];
    knob.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
    // Kleine Abweichungen zählen nicht, sonst lenkt jeder Daumen ungewollt.
    const past = (k, dead) => (Math.abs(k) < dead ? 0 : Math.sign(k) * (Math.abs(k) - dead) / (1 - dead));
    steer.ahead = -past(dy, 0.18);
    steer.turn = past(dx, 0.3);
  };
  on(stick, 'pointerdown', (event) => {
    if (steer.id !== null) return;
    try { stick.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    steer.id = event.pointerId;
    look.rest = 0;
    push(event);
  });
  on(stick, 'pointermove', (event) => { if (steer.id === event.pointerId) push(event); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    on(stick, type, (event) => { if (steer.id === event.pointerId) release(); });
  }
  on(dialog, 'keydown', (event) => {
    if (!roam || !KEYS[event.code] || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    keys.add(event.code);
    look.rest = 0;
  });
  on(dialog, 'keyup', (event) => keys.delete(event.code));
  on(window, 'blur', release);
  on(document, 'visibilitychange', release);
  on(guided, 'click', () => choose(false));
  on(roaming, 'click', () => choose(true));
  choose(free);

  on(pause, 'click', () => {
    if (walk.done) {
      walk = createWalk(tour);
      running = true;
    } else running = !running;
  });
  observer = new ResizeObserver(resize);
  observer.observe(holder);
  frame = requestAnimationFrame(step);
}
