// Rennspiel – alle Shader (WebGL 2). Gerechnet wird in linearem Licht; tone()
// macht daraus am Ende das Bild. Alpha des Bildes: 1 = darf bei Tempo verwischen, 0 = nicht.

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
precision highp sampler2DArray;
`;

/** Gemeinsames: Himmel, Schatten, Umgebungslicht, Laternen, Scheinwerfer, Dunst, Tonwerte. */
const COMMON = `
uniform vec3 uEye, uSun, uSunColor;
uniform samplerCube uSky;
uniform sampler2DShadow uShadow;
uniform mat4 uLight;
uniform sampler2D uNoise;
#ifdef PASS
const int uPass = PASS;       // 0 Bild, 1 Spiegelbild der nassen Straße
#else
uniform int uPass;
#endif
uniform vec4 uPlane;
uniform float uSoft;
uniform vec3 uLow, uHigh, uSide, uLampColor;
uniform float uHaze, uGain, uLamps, uTime, uRain;
uniform vec4 uBeams[4];       // x, z, sin, cos je Auto mit Licht, das eigene zuerst
uniform float uBeamCount, uBeamY;

vec3 sky(vec3 d, float lod) { vec3 c = textureLod(uSky, d, lod).rgb; return c / max(1.02 - c, .02); }

float shade(vec3 p, vec3 n) {
  vec4 q = uLight * vec4(p + n * .07, 1.);
  vec3 s = q.xyz * .5 + .5;
  if (s.z > 1.) return 1.;
  float edge = max(abs(q.x), abs(q.y));
  if (edge > 1.) return 1.;
  float sum = texture(uShadow, s);
  if (uSoft > 0. && uPass == 0) {
    sum += texture(uShadow, s + vec3(uSoft, uSoft * .4, 0.)) + texture(uShadow, s + vec3(-uSoft * .4, uSoft, 0.))
      + texture(uShadow, s + vec3(-uSoft, -uSoft * .4, 0.)) + texture(uShadow, s + vec3(uSoft * .4, -uSoft, 0.));
    sum /= 5.;
  }
  return mix(sum, 1., smoothstep(.8, 1., edge));
}

vec3 ambient(vec3 n) {
  return mix(uLow, uHigh, n.y * .5 + .5) + uSide * max(0., dot(n, normalize(vec3(uSun.x, 0., uSun.z))));
}

/** Licht eines Scheinwerferpaars auf der Straße oder einer Wand; up = Höhe über der Straße. */
float beam(vec4 car, vec3 p, float up) {
  vec2 d = p.xz - car.xy;
  float ahead = dot(d, car.zw) - 2.;
  if (ahead < 0. || ahead > 90.) return 0.;
  float across = (abs(d.x * car.w - d.y * car.z) - .35) / (.9 + ahead * .26);
  float over = up / (.7 + ahead * .055);
  return exp(-across * across * 1.6 - over * over * 1.2) * smoothstep(0., 5., ahead) / (1. + ahead * ahead * .0016);
}

vec3 haze(vec3 c, vec3 p) {
  vec3 d = p - uEye;
  float far = length(d);
  d /= far;
  float f = 1. - exp(-pow(far * uHaze, 1.25));
  vec3 air = sky(normalize(vec3(d.x, max(d.y, .03), d.z)), 5.) * .9;
  air += uSunColor * .10 * pow(max(dot(d, uSun), 0.), 6.);
  return mix(c, air, f);
}

vec3 tone(vec3 c) {
  c *= uGain;
  c = clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.);
  float l = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(l), c, 1.06) * mix(vec3(.94, .98, 1.), vec3(1.03, 1., .93), l);
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}

vec4 finish(vec3 c, float blur) {
  if (uPass == 1) return vec4(c / (1. + c), 1.);
  return vec4(tone(c), blur);
}
`;

export const WORLD_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 aColor;
layout(location=4) in float aLayer;
uniform mat4 uView;
invariant gl_Position;
out vec3 vPos, vNormal, vColor;
out vec2 vUv;
flat out float vLayer;
out float vLamp;                // Laternenlicht, steckt hinter dem Komma der Schicht
void main() {
  vPos = aPos; vNormal = aNormal; vUv = aUv; vColor = aColor; vLayer = floor(aLayer); vLamp = fract(aLayer);
  gl_Position = uView * vec4(aPos, 1.);
}`;

// discard hindert Handy-Grafikchips daran, Verdecktes zu überspringen. Darum gibt es Umgebung und
// Autos je dreimal: ohne Löcher, mit Löchern (Laub, Radkästen) und für das Spiegelbild.
const OPAQUE = '#define PASS 0\n';
const HOLES = '#define PASS 0\n#define HOLES\n';
const MIRROR = '#define PASS 1\n#define HOLES\n';

const worldFs = (kind) => `${HEAD}${kind}${COMMON}
uniform sampler2DArray uTex;
uniform float uLeaf, uLamp, uSigns, uWater;
in vec3 vPos, vNormal, vColor;
in vec2 vUv;
in float vLamp;
flat in float vLayer;
out vec4 o;
void main() {
#if PASS == 1
  if (dot(vec4(vPos, 1.), uPlane) < .02) discard;
#endif
  vec4 t = texture(uTex, vec3(vUv, vLayer));
#ifdef HOLES
  bool leaf = abs(vLayer - uLeaf - .5) < 1.;
  if (leaf && t.a < .42) discard;
#else
  const bool leaf = false;
#endif
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vPos);
  if (!leaf && !gl_FrontFacing && uPass == 0) n = -n;
  vec3 base = t.rgb * vColor;
  if (abs(vLayer - uLamp) < .5) { o = finish(base * 7., 1.); return; }
  if (abs(vLayer - uWater) < .5) {
    float far = length(uEye - vPos);
    vec2 w = (texture(uNoise, vPos.xz * .021 + uTime * .008).ba - .5) + (texture(uNoise, vPos.zx * .0067 - uTime * .003).ba - .5) * 1.4;
    n = normalize(vec3(w.x, 2.2 + far * .006, w.y));
    vec3 r = reflect(-v, n);
    r.y = abs(r.y) + .02;
    float f = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.);
    vec3 c = vec3(.012, .035, .042) * (uHigh * 2.2 + uSunColor * .25) + sky(r, 2.) * f;
    c += uSunColor * pow(max(dot(r, uSun), 0.), 160.) * 2.2;
    o = finish(haze(c, vPos), 1.);
    return;
  }
  float gloss = leaf ? 0. : t.a;
  // große helle und dunkle Flecken gegen sichtbare Wiederholung
  float spot = texture(uNoise, vPos.xz * .006 + vPos.y * .013).r;
  base *= .72 + .56 * spot;
  float lit = dot(n, uSun);
  float direct = leaf ? .35 + .65 * max(lit, 0.) + .5 * pow(max(dot(-v, uSun), 0.), 3.) : max(lit, 0.);
  float s = direct > 0. ? shade(vPos, n) : 1.;
  vec3 c = base * (ambient(n) + uSunColor * direct * s);
  if (uLamps > 0.) {
    c += base * uLampColor * vLamp * uLamps * 3.6;
    float front = max(dot(n.xz, -uBeams[0].zw), 0.) * .8 + .2;
    if (uBeamCount > 0.) c += base * vec3(2.6, 2.4, 2.) * beam(uBeams[0], vPos, max(0., vPos.y - uBeamY - .7)) * front * uLamps;
    // erleuchtete Fenster und Schilder
    if (vLayer > uSigns - .5) c += base * uLamps * 2.1;
    else if (t.a > .1) c += t.rgb * smoothstep(.22, .5, t.r - t.b) * uLamps * 1.5;
  }
  if (gloss > .1) {
    vec3 r = reflect(-v, n);
    float f = .05 + .95 * pow(1. - max(dot(n, v), 0.), 5.);
    c += sky(vec3(r.x, abs(r.y), r.z), 1.5 + (1. - gloss) * 5.) * f * gloss * .85;
    c += uSunColor * pow(max(dot(r, uSun), 0.), 90. * gloss + 6.) * gloss * gloss * 2.4 * s * step(0., lit);
  }
  o = finish(haze(c, vPos), 1.);
}`;

export const WORLD_FS = worldFs(OPAQUE);
export const LEAF_FS = worldFs(HOLES);
export const WORLD_MIRROR_FS = worldFs(MIRROR);

export const ROAD_FS = `${HEAD}${OPAQUE}${COMMON}
uniform sampler2DArray uTex;
uniform sampler2D uMirror;
uniform vec2 uSize;
uniform float uMirrorOn;
uniform vec4 uCars[8];        // x, z, sin, cos: dunkel unter den Autos
uniform float uCarCount, uLampGap;
uniform vec4 uNeon;           // Unterbodenlicht des eigenen Autos: Farbe, halbe Länge
uniform vec2 uWet;            // Nässe, Schwelle der Pfützen
in vec3 vPos, vNormal, vColor;
in vec2 vUv;                  // Meter: quer (links +), längs
flat in float vLayer;
out vec4 o;

float band(float x, float middle, float width) {
  float w = max(fwidth(x), .001);
  return clamp((width * .5 - abs(x - middle)) / w + .5, 0., 1.);
}

void main() {
  vec2 m = vUv;
  vec3 v = normalize(uEye - vPos);
  float far = length(uEye - vPos);
  vec4 big = texture(uNoise, vPos.xz * .011);
  vec4 mid = texture(uNoise, vPos.xz * .05);
  vec3 base = mix(texture(uTex, vec3(m / 2.7, 0.)).rgb, texture(uTex, vec3(m / 11., 0.)).rgb, .4) * (.62 + .7 * big.g);
  // dunkle Fahrspuren, geflickte Stellen
  float lane = abs(fract(m.x / 5.6 + .5) - .5) * 5.6;
  base *= 1. - .22 * smoothstep(.5, .1, abs(lane - .85));
  base *= mix(1., .72, smoothstep(.60, .605, texture(uNoise, floor(m * vec2(.35, .11)) * .137).b));
  // Markierungen
  float paint = max(band(m.x, 8.2, .16), band(m.x, -8.2, .16));
  float dash = clamp((abs(fract(m.y / 12.) - .5) * 12. - 3.9) / max(fwidth(m.y), .001) + .5, 0., 1.);
  paint = max(paint, max(band(m.x, 2.8, .15), band(m.x, -2.8, .15)) * dash);
  paint *= smoothstep(.2, .48, mid.b + .12);
  base = mix(base, vec3(.62, .58, .5), paint * .85);
  if (m.y < 2.4) {
    vec2 q = floor(m / .8);
    base = mix(vec3(.03), vec3(.7), mod(q.x + q.y, 2.));
  }
  float edge = smoothstep(8.4, 9.3, abs(m.x));
  base *= 1. - .45 * edge;

  // Nässe: überall ein Film, dazu Pfützen
  float pool = smoothstep(uWet.y, uWet.y + .1, big.r * .72 + mid.r * .28 + edge * .05);
  float wet = uWet.x + (1. - uWet.x) * pool;
  vec3 n = normalize(vNormal);
  vec2 bump = (texture(uNoise, vPos.xz * .9).ba - .5) * .09 + (texture(uNoise, vPos.xz * .23).ba - .5) * .05;
  if (uRain > 0.) bump = bump * .7 + (texture(uNoise, vPos.xz * .7 + floor(uTime * 14.) * vec2(.37, .61)).ba - .5) * .10 * uRain;
  bump *= mix(1., mix(.06, .35, uRain), pool) * exp(-far * .02);
  n = normalize(n + vec3(bump.x, 0., bump.y));

  float under = 1.;
  for (int i = 0; i < int(uCarCount); i++) {
    vec2 d = vPos.xz - uCars[i].xy;
    if (dot(d, d) > 9.2) continue;
    vec2 q = abs(vec2(d.x * uCars[i].w - d.y * uCars[i].z, d.x * uCars[i].z + d.y * uCars[i].w));
    under *= 1. - .85 * smoothstep(1.25, .45, q.x) * smoothstep(2.75, 1.7, q.y);
  }

  float s = shade(vPos, vec3(0., 1., 0.));
  float lit = max(dot(n, uSun), 0.);
  vec3 light = ambient(n) * under + uSunColor * lit * s * min(1., under + .15);
  if (uLamps > 0.) {
    // Laternen stehen abwechselnd links und rechts, siehe LAMP in world.js
    float near = floor(m.y / uLampGap);
    for (float k = -1.; k <= 1.; k++) {
      float left = mod(near + k, 2.) < .5 ? -1. : 1.;
      vec2 l = vec2(m.x - left * 7.6, m.y - (near + k + .5) * uLampGap);
      float h = 1. + dot(l, l) / 80.;
      light += uLampColor * uLamps * 6.5 / (h * h) * under;
    }
    for (int i = 0; i < int(uBeamCount); i++) light += vec3(2.7, 2.5, 2.) * beam(uBeams[i], vPos, 0.) * uLamps * (i == 0 ? 1.25 : .8);
  }
  vec3 neon = vec3(0.);
  if (uNeon.w > 0.) {
    // Weicher Schein rund um das Auto, darunter am hellsten
    vec2 d = vPos.xz - uCars[0].xy;
    vec2 q = abs(vec2(d.x * uCars[0].w - d.y * uCars[0].z, d.x * uCars[0].z + d.y * uCars[0].w));
    float off = length(max(q - vec2(.62, uNeon.w - .35), 0.));
    neon = uNeon.rgb * (exp(-off * off * 2.6) + .16 * exp(-off * 1.1));
    light += neon * 2.2;
  }
  vec3 c = base * (1. - wet * .45) * light + neon * .035;

  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + .01;
  float rough = mix(3.6, .4, pool);
  // Nah zählt nur das Spiegelbild, fern nur der Himmel
  float away = uMirrorOn > 0. ? smoothstep(90., 190., far) : 1.;
  vec3 mirror = away > 0. ? sky(r, rough) * .8 : vec3(0.);
  if (away < 1.) {
    vec2 at = gl_FragCoord.xy / uSize + bump * vec2(1.3, 2.6) * (1. - .6 * pool);
    vec3 e = textureLod(uMirror, at, 0.).rgb;
    if (pool < .99) {
      float k = (1. - pool) * .012;
      e = (e + textureLod(uMirror, at + vec2(k * .4, k * 2.), 0.).rgb + textureLod(uMirror, at - vec2(k * .4, k * 2.), 0.).rgb) / 3.;
    }
    mirror = mix(e / max(1.01 - e, .01), mirror, away);
  }
  float f = .035 + .965 * pow(1. - max(dot(n, v), 0.), 5.);
  c += mirror * min(1., f * 1.25 + .05 * pool) * mix(.5, 1., pool) * min(1., under + .25);
  float shine = pow(max(dot(r, uSun), 0.), mix(28., 420., pool)) * mix(.55, 5., pool);
  c += uSunColor * shine * s * mix(f + .1, 1., .25);
  o = finish(haze(c, vPos), 1.);
}`;

export const CAR_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUv;
layout(location=4) in float aLayer;
uniform mat4 uView, uModel;
invariant gl_Position;
out vec3 vPos, vNormal, vLocal, vLocalNormal;
out vec2 vUv;
flat out float vPart;
void main() {
  vec4 p = uModel * vec4(aPos, 1.);
  vPos = p.xyz; vNormal = mat3(uModel) * aNormal; vLocal = aPos; vLocalNormal = aNormal; vUv = aUv; vPart = aLayer;
  gl_Position = uView * p;
}`;

/** Radkästen werden aus der Karosserie geschnitten; auch der Schattenwurf braucht das. */
const carFs = (kind) => `${HEAD}${kind}${COMMON}
uniform vec3 uPaint;
uniform sampler2DArray uTex;
uniform float uPlate;
uniform float uBrake, uAlong, uStreet;
uniform vec4 uShape[8];       // Maße des Autos, siehe shapeOf in model.js
uniform vec4 uLook[6];        // Farben und Muster, siehe styleOf in render.js
uniform vec4 uLampAt[2];      // die nächsten Laternen
in vec3 vPos, vNormal, vLocal, vLocalNormal;
in vec2 vUv;
flat in float vPart;
out vec4 o;

float soft(float d) { return clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.); }
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

/** Streifen als Anteil 0 bis 1. up: Oberseite, w: Abstand zur Mitte. Muster 1 ist der Streifen ab Werk. */
float stripes(float mode, vec3 p, float up, bool cabin) {
  float w = abs(p.x);
  float base = uShape[5].w;
  float flank = (1. - up) * step(.55, w) * (cabin ? 0. : 1.);
  if (mode < 1.5) return up * soft(abs(w - .16) - .09);
  if (mode < 2.5) return up * max(soft(abs(w - .165) - .115), soft(abs(w - .325) - .013));
  if (mode < 3.5) return flank * max(soft(abs(p.y - base - .115) - .035), soft(abs(p.y - base - .185) - .009));
  if (mode < 4.5) {
    // Keil: auf der Haube von der Schnauze zur Scheibe, an der Seite vom Heck nach vorn schmaler
    float t = clamp((p.z - uShape[6].x) / max(uShape[1].y - uShape[6].x, .1), 0., 1.);
    float hood = up * soft(w - .07 - .5 * t);
    float s = clamp((p.z - uShape[1].x) / (uShape[1].y - uShape[1].x), 0., 1.);
    return max(hood, flank * soft(abs(p.y - base - .045 - .10 * (1. - s)) - .115 * (1. - s)));
  }
  // Zielkaro: ein Band über Dach und Haube, an der Seite nach vorn auslaufend
  float s = clamp((p.z - uShape[1].x) / (uShape[1].y - uShape[1].x), 0., 1.);
  vec2 q = up > .5 ? vec2(p.x + .32, p.z) / .16 : vec2(p.z, p.y - base - .03) / .085;
  vec2 f = min(fwidth(q) * 1.5, vec2(1.));
  vec2 wave = clamp((abs(fract(q * .5) * 2. - 1.) - .5) / max(f, .02) + .5, 0., 1.);
  float check = mix(abs(wave.x - wave.y), .5, max(f.x, f.y));
  float band = up > .5 ? soft(w - .32) : flank * soft(max(-(p.y - base - .03), p.y - base - .03 - .17));
  float fade = up > .5 ? 1. : step(s * 1.35 - .1, 1. - .55 * fract(sin(dot(floor(q), vec2(12.9, 78.2))) * 43758.5));
  return band * check * fade;
}

/** Umgebung im Lack: Himmel, dazu vorbeiziehende Häuser und Bäume. */
vec3 around(vec3 r, float lod) {
  vec3 c = sky(vec3(r.x, max(r.y, -.35), r.z), lod);
  float place = atan(r.x, r.z) * .16 + (vPos.x * cos(.6) + vPos.z * sin(.6)) * .0045;
  float tall = .06 + .62 * smoothstep(.3, .75, texture(uNoise, vec2(place, .37)).b);
  float wall = smoothstep(tall + .05, tall - .05, r.y) * smoothstep(-.1, 0., r.y);
  vec3 street = mix(vec3(.10, .085, .07), vec3(.34, .22, .13), texture(uNoise, vec2(place * 4., r.y * .8)).r);
  if (uLamps > 0.) street = street * uStreet + vec3(1.1, .7, .3) * uLamps * .16 * smoothstep(.4, .9, texture(uNoise, vec2(place * 5., r.y * .9)).g);
  c = mix(c, street, wall * .82);
  return mix(c, vec3(.075, .068, .062) * uStreet + sky(vec3(r.x, .08, r.z), 5.) * .12, smoothstep(.0, -.12, r.y));
}

void main() {
#if PASS == 1
  if (dot(vec4(vPos, 1.), uPlane) < .0) discard;
#endif
  int part = int(vPart + .5);
  vec3 p = vLocal;
  float side = abs(p.x);
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vPos);
#ifdef HOLES
  // dieselbe Grenze wie nearArch in render.js
  if (part == 0 && side > .5) {
    float arch = min(length(p.zy - uShape[0].xz), length(p.zy - uShape[0].yz));
    if (arch < uShape[0].w && p.y < uShape[0].z * 2.2) discard;
  }
#endif
  // durch den Radkasten sieht man die Innenseite: dunkel
  if (part == 0 && dot(n, v) < -.25) { o = finish(haze(vec3(.006), vPos), 0.); return; }
  vec3 paint = uPaint, glow = vec3(0.);
  float metal = 0., coat = 1., dark = 0., rough = 0., mirror = 0.;
  float up = step(.5, vLocalNormal.y);
  bool painted = part < 2 || part == 7;

  if (part == 0) {
    vec4 tail = uShape[2], look = uShape[3], lampF = uShape[4], grill = uShape[5];
    float rear = uShape[1].x, nose = uShape[1].y;
    vec2 back = vec2(side, p.y);
    float top = step(.5, vLocalNormal.y);
    if (p.z < rear + .19 && top < .5) {
      // Heck: Blende, Rückleuchten, Kennzeichen, Diffusor
      dark = max(dark, soft(box(back - vec2(0., tail.y), look.yz, .05)));
      vec2 at = back - tail.xy;
      float lamp = soft(box(at, tail.zw, min(.05, tail.w * .9)));
      float hot;
      dark = max(dark, lamp * .95);
      if (look.x < .5) hot = soft(abs(length(at - vec2(.085, 0.)) - .036) - .012) + soft(abs(length(at + vec2(.09, 0.)) - .036) - .012);
      else if (look.x < 1.5) hot = soft(box(at, tail.zw * vec2(.5, .8), .02)) * (1. - soft(abs(at.y + .02) - .008));
      else if (look.x < 2.5) hot = soft(abs(box(at, tail.zw * .72, .02)) - .009);
      else if (look.x < 3.5) hot = soft(abs(length(at) - .058) - .016) + soft(length(at) - .02);
      else if (look.x < 4.5) hot = step(.35, fract(at.x * 16.)) * soft(abs(at.y) - tail.w * .7);
      else hot = soft(abs(at.y) - .012);
      glow += lamp * (vec3(.30, .012, .008) + (vec3(1.7, .06, .03) * (1. + uLamps) * min(hot, 1.)) + uBrake * vec3(5., .22, .1) * (.35 + min(hot, 1.)));
      float third = soft(box(back - vec2(0., tail.y), vec2(max(.05, tail.x - tail.z - .1), .009), .008));
      glow += third * vec3(1.1, .04, .02) * (.4 + 3. * uBrake);
      float plate = soft(box(back - vec2(0., look.w), vec2(.25, .055), .012));
      paint = mix(paint, uLook[1].rgb, uLook[1].w > 2.5 ? stripes(uLook[1].w, p, top, false) : 0.);
      paint = mix(paint, texture(uTex, vec3(.5 - p.x / .5, (p.y - look.w + .055) / .11, uPlate)).rgb, plate);
      coat *= 1. - plate * .8;
      dark = max(dark, soft(p.y - look.w + .14 - .05 * smoothstep(.5, .75, side)));
      dark = max(dark, .75 * soft(abs(p.y - tail.y + tail.w + .045) - .004) * step(side, .82));
    } else if (p.z > nose - .62) {
      float z = p.z - nose + .32;
      vec2 at = vec2(side, p.y) - vec2(lampF.x - z * .5, lampF.y - z * .3);
      float lamp = soft(box(at, lampF.zw, .03)) * step(-.07, z);
      vec2 pair = vec2(abs(at.x) - lampF.z * .46, at.y);
      float size = min(lampF.z * .36, lampF.w * .74);
      float hot = soft(length(pair) - size) * .55 + soft(length(pair) - size * .5) * .8;
      dark = max(dark, lamp * .9);
      glow += lamp * (vec3(.07, .068, .062) + hot * vec3(1.1, 1.02, .88) * (.8 + 3. * uLamps));
      dark = max(dark, soft(box(vec2(side, p.y) - vec2(0., grill.x), grill.yz, .05)) * step(.05, z));
    }
    // Streifen, Türfugen, Hauben und Schweller
    float hood = top * soft(max(max(uShape[6].x - .1 - p.z, p.z - nose + .4), side - .64 + (p.z - 1.) * .12));
    if (uLook[4].w > .5) { paint = mix(paint, vec3(.012), hood); coat *= 1. - .55 * hood; rough = 3. * hood; }
    if (uLook[1].w > .5 && (top > .5 || p.z > rear + .19)) paint = mix(paint, uLook[1].rgb, stripes(uLook[1].w, p, top, false));
    float gap = max(soft(abs(p.z - uShape[1].z - (p.y - .5) * .12) - .004), soft(abs(p.z - uShape[1].w + (p.y - .5) * .25) - .004));
    if (side > .6 && p.y > .27 && top < .5) dark = max(dark, gap * .8);
    if (p.z > rear + .33 && p.z < nose - .4) dark = max(dark, soft(p.y - grill.w));
    if (top > .5 && p.z > uShape[6].x - .1 && p.z < nose - .4) dark = max(dark, .7 * soft(abs(side - .64 + (p.z - 1.) * .12) - .004));
    if (top > .5 && p.z < uShape[6].y + .05 && p.z > rear + .04) dark = max(dark, .7 * soft(abs(side - .66) - .004));
  } else if (part == 1) {
    float z = vUv.x, h = vUv.y;
    float sideGlass = soft(max(abs(h - .29) - .20, max(z - .62 + h * 1.0, -1.12 - z + h * .55)));
    sideGlass *= 1. - max(soft(abs(z + .42 + h * .1) - .028), soft(abs(z - uShape[6].z + h * .1) - .026));
    float front = soft(max(.60 - h, max(.36 - z, z - 1.02)));
    float rear = soft(max(.64 - h, max(z + .74, -1.66 - z)));
    float glass = max(sideGlass, max(front, rear));
    paint = mix(paint, vec3(.02), uShape[7].x * step(.55, h));
    if (uLook[1].w > .5) paint = mix(paint, uLook[1].rgb, stripes(uLook[1].w, p, step(.7, h), true));
    // Klares Glas zeigt innen hell und dunkel: Sitze, Armaturen, Himmel; Tönung deckt das zu
    vec3 inside = mix(vec3(.10, .105, .10), vec3(.46, .48, .47), smoothstep(.08, .5, h));
    float seat = smoothstep(.03, -.03, box(vec2(z + .22, h - .16), vec2(.13, .22), .08)) + smoothstep(.03, -.03, box(vec2(z + .86, h - .14), vec2(.12, .2), .08));
    if (sideGlass > .5) inside = mix(inside, vec3(.02), min(seat, 1.) * .85);
    else inside *= mix(.45, 1., smoothstep(.0, .4, abs(side - .36)));
    inside *= 1. - .7 * min(1., uLamps);            // nachts ist es innen dunkel
    paint = mix(paint, mix(uLook[2].rgb, inside, uLook[3].w), glass);
    mirror = uLook[2].w * glass;
    if (uLook[2].w < .5) coat *= mix(1., uLook[3].x, glass);
    metal = -glass;
    dark = max(dark, soft(abs(max(max(abs(h - .29) - .20, max(z - .62 + h, -1.12 - z + h * .55)), 0.) - .012) - .012) * .8 * step(h, .6));
  } else if (part == 2) { paint = vec3(.025); coat = .25; rough = 4.; }
  else if (part == 3) { paint = vec3(.55, .53, .5); metal = 1.; rough = 2.; }
  else if (part == 4) { paint = vec3(.022); coat = .12; rough = 5.; }
  else if (part == 5) { paint = uLook[0].rgb; metal = 1. - uLook[0].w; coat = .3; rough = 1.2 * metal; }
  else if (part == 6) { o = finish(haze(vec3(.006), vPos), 0.); return; }
  else if (p.z > .2 && side < .5) {
    // Hutze und Lamellen auf der Haube
    if (uLook[1].w > .5 && uLook[1].w != 3.) paint = mix(paint, uLook[1].rgb, stripes(uLook[1].w, p, up, false));
  }
  float dull = 0., glint = 0.;
  if (painted && metal > -.5) {
    vec3 kind = uLook[4].xyz;
    dull = kind.z;
    if (kind.x > 0.) {
      // Metallic: zur Kante hin dunkler, aus der Nähe einzelne Flocken
      paint *= mix(.3, 1.9, pow(max(dot(n, v), 0.), 1.5));
      vec3 cell = p * 170.;
      float close = clamp(1.6 - length(fwidth(cell)) * .5, 0., 1.);
      glint = kind.x * (.9 + 5. * close * smoothstep(.9, 1., fract(sin(dot(floor(cell), vec3(12.9, 78.2, 37.7))) * 43758.5)));
    }
    if (kind.y > 0.) {
      // Perlmutt: am Rand kippt die Farbe zum Nachbarton
      float rim = pow(1. - max(dot(n, v), 0.), 1.6);
      paint = mix(paint, mix(paint.gbr, vec3(dot(paint, vec3(.33))), .35) * 1.3 + vec3(.06, .025, .11), min(1., rim * 1.5) * kind.y);
      glint = .6;
    }
    coat *= 1. - .86 * dull;
    rough = max(rough, 4.5 * dull);
  }

  float low = smoothstep(.05, .75, vPos.y - uAlong);
  float s = shade(vPos, n);
  float lit = max(dot(n, uSun), 0.);
  float nv = max(dot(n, v), 0.);
  vec3 r = reflect(-v, n);
  vec3 c = paint * (ambient(n) * mix(.35, 1., low) * .8 + uSunColor * lit * s * .62);
  vec3 shine = vec3(0.);
  if (uLamps > 0.) {
    for (int i = 0; i < 2; i++) {
      vec3 l = uLampAt[i].xyz - vPos;
      float d = length(l);
      l /= d;
      float k = uLamps * uLampAt[i].w / (1. + d * d / 80.);
      c += paint * uLampColor * max(dot(n, l), 0.) * k * 3.2;
      shine += uLampColor * (pow(max(dot(r, l), 0.), 260.) * 14. + pow(max(dot(r, l), 0.), 24.) * .5) * k;
    }
    // Licht der Verfolger auf dem Heck
    if (dot(uBeams[0].zw, n.xz) < 0.) c += paint * vec3(4., 3.7, 3.) * beam(uBeams[0], vPos, max(0., vPos.y - uAlong - .7)) * uLamps * (metal < -.5 ? .12 : .8);
  }
  if (metal > .5) c = paint * (around(r, rough + 1.) * .95 + uSunColor * pow(max(dot(r, uSun), 0.), 40.) * 2. * s);
  else {
    // Flitter unter dem Klarlack
    vec3 h2 = normalize(v + uSun);
    float flake = pow(max(dot(n, h2), 0.), 14.) * s;
    if (metal > -.5 && coat > .9) c += paint * uSunColor * flake * .9 + paint * nv * .12;
    if (glint > 0.) c += (paint + .035) * glint * (uSunColor * flake * 1.1 + around(r, 3.5) * nv * nv * .55);
    if (dull > 0.) c += (paint * .3 + .022) * around(n, 5.) * dull;
    float f = .085 + .915 * pow(1. - nv, 5.);
    if (metal < -.5) f = min(1., f * 1.7 + .05);
    vec3 seen = vec3(f);
    if (mirror > 0.) seen = mix(seen, uLook[3].rgb * (.75 + .25 * f), mirror);
    c += around(r, rough) * seen * coat * mix(.5, 1., low);
    c += uSunColor * pow(max(dot(r, uSun), 0.), mix(350., 14., min(1., rough))) * coat * 5. * s;
    c += shine * coat * (1. - rough * .18);
  }
  c += uLook[5].rgb * (paint + .02) * max(0., .75 - n.y) * exp(-max(0., vPos.y - uAlong - .1) * 7.) * 1.6;
  c = mix(c, vec3(.008) + around(r, 2.) * .02, dark);
  o = finish(haze(c + glow, vPos), 0.);
}`;

export const CAR_FS = carFs(OPAQUE);
export const CAR_HOLES_FS = carFs(HOLES);
export const CAR_MIRROR_FS = carFs(MIRROR);

/** Schattenwurf ohne Löcher: nur die Tiefe. */
export const DEPTH_VS = `${HEAD}
layout(location=0) in vec3 aPos;
uniform mat4 uView;
void main() { gl_Position = uView * vec4(aPos, 1.); }`;
export const DEPTH_FS = `${HEAD}
void main() {}`;

export const LEAF_DEPTH_FS = `${HEAD}
uniform sampler2DArray uTex;
uniform float uLeaf;
in vec3 vPos, vNormal, vColor;
in vec2 vUv;
flat in float vLayer;
void main() { if (abs(vLayer - uLeaf - .5) < 1. && texture(uTex, vec3(vUv, vLayer)).a < .42) discard; }`;

export const CAR_DEPTH_FS = `${HEAD}
in vec3 vPos, vNormal, vLocal, vLocalNormal;
in vec2 vUv;
flat in float vPart;
void main() {}`;

export const SCREEN_VS = `${HEAD}
out vec2 vUv;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); vUv = p * .5 + .5; gl_Position = vec4(p, 1., 1.); }`;

/** Malt einmal beim Start den Himmel in den Würfel. */
export const BAKE_FS = `${HEAD}
uniform sampler2D uNoise;
uniform vec3 uSun;
uniform mat3 uFace;
uniform float uKind;           // 0 Abend, 1 Nacht, 2 Regen
in vec2 vUv;
out vec4 o;
void main() {
  vec3 d = normalize(uFace * vec3(vUv * 2. - 1., 1.));
  float up = max(d.y, 0.);
  float to = max(dot(d, uSun), 0.);
  float around = max(dot(normalize(d.xz), normalize(uSun.xz)), 0.);
  float a = atan(d.x, d.z) / 6.2831853;
  vec3 low, high, c;
  if (uKind < .5) {
    low = mix(vec3(.62, .50, .40), vec3(1.75, 1.02, .46), pow(around, 2.));
    high = vec3(.20, .30, .46);
  } else if (uKind < 1.5) {
    // über der Stadt leuchtet der Dunst, mal wärmer, mal kühler
    low = mix(vec3(.10, .085, .13), vec3(.30, .17, .10), texture(uNoise, vec2(a, .3)).r);
    high = vec3(.010, .016, .038);
  } else {
    low = vec3(.52, .56, .62);
    high = vec3(.24, .27, .32);
  }
  c = mix(low, high, pow(up, uKind > .5 && uKind < 1.5 ? .33 : .48));
  if (uKind < .5) c += vec3(1.5, .85, .35) * pow(to, 14.) * .75 + vec3(3., 2., 1.) * pow(to, 240.);
  else if (uKind < 1.5) {
    c += vec3(.10, .13, .2) * pow(to, 30.) + vec3(1.5, 1.7, 2.1) * smoothstep(.99955, .9997, to);
    float star = texture(uNoise, d.xz / (d.y + .4) * 2.7).b * texture(uNoise, d.xz / (d.y + .4) * 5.3 + .4).a;
    c += vec3(.8, .85, 1.) * smoothstep(.60, .72, star) * smoothstep(.15, .5, d.y);
  }
  if (d.y > 0.) {
    vec2 q = d.xz / (d.y + .16);
    float n = texture(uNoise, q * .055 + .2).r * .65 + texture(uNoise, q * .19).g * .35;
    float cover = smoothstep(.44, .66, n) * smoothstep(.0, .12, d.y);
    float inside = texture(uNoise, (q + uSun.xz * .35) * .055 + .2).r;
    vec3 cloud = mix(vec3(.95, .68, .45), vec3(.40, .37, .40), smoothstep(.40, .70, inside)) + vec3(1.5, .85, .4) * pow(to, 7.) * .7;
    if (uKind > 1.5) { cloud = mix(vec3(.62, .66, .71), vec3(.20, .22, .26), smoothstep(.32, .68, inside)); cover = smoothstep(.0, .2, d.y); }
    else if (uKind > .5) { cloud = mix(vec3(.075, .06, .075), vec3(.022, .024, .04), smoothstep(.4, .7, inside)); cover *= .8; }
    c = mix(c, cloud, cover * .85);
  }
  // Stadt und Hügel in der Ferne, im Dunst
  float block = floor(a * 220.) / 220.;
  float hill = .012 + .05 * texture(uNoise, vec2(a * 2., .1)).r;
  float town = .015 + .11 * pow(texture(uNoise, vec2(block * 5., .55)).b, 2.4) * smoothstep(.38, .62, texture(uNoise, vec2(a * 2., .8)).g);
  float w = fwidth(d.y) + .0004;
  vec3 stone = uKind < .5 ? vec3(.30, .27, .25) : uKind < 1.5 ? vec3(.02, .02, .035) : vec3(.33, .36, .40);
  c = mix(c, mix(low * .62, stone, .35), smoothstep(hill + w, hill - w, d.y));
  c = mix(c, mix(low * .55, stone * .8, .4), smoothstep(town + w, town - w, d.y));
  if (uKind > .5 && uKind < 1.5) {
    vec2 g = vec2(a * 1100., d.y * 260.);
    vec2 f = abs(fract(g) - .5);
    float on = step(.66, texture(uNoise, floor(g) * vec2(.0373, .0519)).b) * step(f.x, .3) * step(f.y, .3);
    c += on * vec3(1.1, .75, .35) * smoothstep(town, town - .006, d.y) * smoothstep(.0, .01, d.y) * .9;
  }
  c = mix(c, uKind < .5 ? vec3(.13, .115, .10) : uKind < 1.5 ? vec3(.018, .018, .024) : vec3(.12, .13, .14), smoothstep(-.004, -.05, d.y));
  o = vec4(c / (1. + c), 1.);
}`;

export const SKY_FS = `${HEAD}${COMMON}
uniform vec3 uRight, uUp, uFront;
uniform float uDisc;
in vec2 vUv;
out vec4 o;
void main() {
  vec2 q = vUv * 2. - 1.;
  vec3 d = normalize(uFront + uRight * q.x + uUp * q.y);
  vec3 c = sky(d, 0.);
  c += uSunColor * smoothstep(.99965, .9998, dot(d, uSun)) * 7. * uDisc;
  o = finish(c, 1.);
}`;

export const PUFF_VS = `${HEAD}
layout(location=0) in vec4 aPos;      // Mitte, Größe
layout(location=1) in vec4 aColor;
uniform mat4 uView;
uniform vec3 uRight, uUp;
out vec2 vUv;
out vec4 vColor;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vUv = q; vColor = aColor;
  gl_Position = uView * vec4(aPos.xyz + (uRight * q.x + uUp * q.y) * aPos.w, 1.);
}`;

export const PUFF_FS = `${HEAD}
in vec2 vUv;
in vec4 vColor;
out vec4 o;
void main() { float r = max(0., 1. - dot(vUv, vUv)); float a = r * r * abs(vColor.a); o = vec4(vColor.rgb * a, vColor.a < 0. ? 0. : a); }`;

/** Der Geist: durchscheinend, Kanten hell. */
export const GHOST_FS = `${HEAD}
uniform vec3 uEye;
uniform float uGhost;
in vec3 vPos, vNormal, vLocal, vLocalNormal;
in vec2 vUv;
flat in float vPart;
out vec4 o;
void main() {
  float edge = 1. - abs(dot(normalize(vNormal), normalize(uEye - vPos)));
  float a = (.16 + .7 * edge * edge) * uGhost;
  o = vec4(mix(vec3(.25, .62, .85), vec3(.85, .97, 1.), edge) * a, a);
}`;

/** Regen: Striche in einem Kasten um die Kamera, der mitwandert. */
export const RAIN_VS = `${HEAD}
uniform mat4 uView;
uniform vec3 uEye, uWind;      // uWind: Weg eines Tropfens gegenüber der Kamera je Strich
uniform float uTime;
out float vAlpha;
void main() {
  float i = float(gl_InstanceID);
  vec3 h = fract(sin(vec3(i, i + 311.7, i + 74.7) * vec3(12.9898, 78.233, 37.719)) * 43758.5453);
  vec3 size = vec3(26., 13., 26.);
  vec3 p = mod(h * size - vec3(0., uTime * (15. + h.x * 5.), 0.) - uEye, size) - size * .5;
  float far = length(p);
  float along = float(gl_VertexID >> 1), across = float(gl_VertexID & 1) - .5;
  vec3 side = normalize(cross(uWind, p));
  gl_Position = uView * vec4(uEye + p + uWind * along + side * across * (.006 + far * .0016), 1.);
  vAlpha = (.10 + .16 * h.y) * smoothstep(1., 3., far) * smoothstep(13., 8., far);
}`;
export const RAIN_FS = `${HEAD}
in float vAlpha;
out vec4 o;
void main() { o = vec4(vec3(.72, .77, .84) * vAlpha, vAlpha); }`;

export const BRIGHT_FS = `${HEAD}
uniform sampler2D uImage;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 o;
void main() {
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) c += min(texture(uImage, vUv + uTexel * vec2(i & 1, i >> 1) * 2. - uTexel).rgb, 1.);
  c *= .25;
  o = vec4(c * smoothstep(.72, 1., max(c.r, max(c.g, c.b))), 1.);
}`;

export const BLUR_FS = `${HEAD}
uniform sampler2D uImage;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 o;
void main() {
  vec3 c = texture(uImage, vUv).rgb * .227;
  c += (texture(uImage, vUv + uTexel * 1.385).rgb + texture(uImage, vUv - uTexel * 1.385).rgb) * .316;
  c += (texture(uImage, vUv + uTexel * 3.231).rgb + texture(uImage, vUv - uTexel * 3.231).rgb) * .07;
  o = vec4(c, 1.);
}`;

export const FINAL_FS = `${HEAD}
uniform sampler2D uImage, uGlow;
uniform float uSpeed, uHit;
uniform vec2 uCenter;
in vec2 vUv;
out vec4 o;
void main() {
  vec4 image = texture(uImage, vUv);
  vec3 c = image.rgb;
  vec2 d = vUv - uCenter;
  float far = smoothstep(.12, .75, length(d));
  float amount = uSpeed * far * image.a;
  if (amount > .001) {
    float sum = 1.;
    float shift = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    for (int i = 0; i < 7; i++) {
      vec4 t = texture(uImage, vUv - d * amount * (float(i) + shift) / 7.);
      c += t.rgb * t.a;
      sum += t.a;
    }
    c /= sum;
  }
  c += texture(uGlow, vUv).rgb * .55;
  c *= 1. - .42 * pow(length((vUv - .5) * vec2(1.05, 1.)), 2.4) * 1.6;
  c.r += uHit * .08;
  o = vec4(c, 1.);
}`;
