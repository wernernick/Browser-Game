// Rennspiel (Prototyp) – alle Shader (WebGL 2). Gerechnet wird in linearem Licht; tone()
// macht daraus am Ende das Bild. Alpha des Bildes: 1 = darf bei Tempo verwischen, 0 = nicht.

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
precision highp sampler2DArray;
`;

/** Gemeinsames: Himmel, Schatten, Dunst, Tonwerte. */
const COMMON = `
uniform vec3 uEye, uSun, uSunColor;
uniform samplerCube uSky;
uniform sampler2DShadow uShadow;
uniform mat4 uLight;
uniform sampler2D uNoise;
uniform int uPass;            // 0 Bild, 1 Spiegelbild der nassen Straße
uniform vec4 uPlane;
uniform float uSoft;

vec3 sky(vec3 d, float lod) { vec3 c = textureLod(uSky, d, lod).rgb; return c / max(1.02 - c, .02); }

float shade(vec3 p, vec3 n) {
  vec4 q = uLight * vec4(p + n * .07, 1.);
  vec3 s = q.xyz * .5 + .5;
  if (s.z > 1.) return 1.;
  float edge = max(abs(q.x), abs(q.y));
  if (edge > 1.) return 1.;
  float sum = texture(uShadow, s);
  if (uSoft > 0.) {
    sum += texture(uShadow, s + vec3(uSoft, uSoft * .4, 0.)) + texture(uShadow, s + vec3(-uSoft * .4, uSoft, 0.))
      + texture(uShadow, s + vec3(-uSoft, -uSoft * .4, 0.)) + texture(uShadow, s + vec3(uSoft * .4, -uSoft, 0.));
    sum /= 5.;
  }
  return mix(sum, 1., smoothstep(.8, 1., edge));
}

vec3 ambient(vec3 n) {
  return mix(vec3(.30, .235, .18), vec3(.42, .45, .52), n.y * .5 + .5) * 1.05
    + vec3(.30, .19, .09) * max(0., dot(n, normalize(vec3(uSun.x, 0., uSun.z))));
}

vec3 haze(vec3 c, vec3 p) {
  vec3 d = p - uEye;
  float far = length(d);
  d /= far;
  float f = 1. - exp(-pow(far * .0021, 1.25));
  vec3 air = sky(normalize(vec3(d.x, max(d.y, .03), d.z)), 5.) * .9;
  air += uSunColor * .10 * pow(max(dot(d, uSun), 0.), 6.);
  return mix(c, air, f);
}

vec3 tone(vec3 c) {
  c *= .92;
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
out vec3 vPos, vNormal, vColor;
out vec2 vUv;
flat out float vLayer;
void main() {
  vPos = aPos; vNormal = aNormal; vUv = aUv; vColor = aColor; vLayer = aLayer;
  gl_Position = uView * vec4(aPos, 1.);
}`;

export const WORLD_FS = `${HEAD}${COMMON}
uniform sampler2DArray uTex;
uniform float uLeaf, uLamp;
in vec3 vPos, vNormal, vColor;
in vec2 vUv;
flat in float vLayer;
out vec4 o;
void main() {
  if (uPass == 1 && dot(vec4(vPos, 1.), uPlane) < .02) discard;
  vec4 t = texture(uTex, vec3(vUv, vLayer));
  bool leaf = abs(vLayer - uLeaf) < .5;
  if (leaf && t.a < .42) discard;
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vPos);
  if (!leaf && !gl_FrontFacing && uPass == 0) n = -n;
  vec3 base = t.rgb * vColor;
  if (abs(vLayer - uLamp) < .5) { o = finish(base * 7., 1.); return; }
  float gloss = leaf ? 0. : t.a;
  // große helle und dunkle Flecken gegen sichtbare Wiederholung
  float spot = texture(uNoise, vPos.xz * .006 + vPos.y * .013).r;
  base *= .72 + .56 * spot;
  float lit = dot(n, uSun);
  float direct = leaf ? .35 + .65 * max(lit, 0.) + .5 * pow(max(dot(-v, uSun), 0.), 3.) : max(lit, 0.);
  float s = direct > 0. ? shade(vPos, n) : 1.;
  vec3 c = base * (ambient(n) + uSunColor * direct * s);
  if (gloss > .1) {
    vec3 r = reflect(-v, n);
    float f = .05 + .95 * pow(1. - max(dot(n, v), 0.), 5.);
    c += sky(vec3(r.x, abs(r.y), r.z), 1.5 + (1. - gloss) * 5.) * f * gloss * .85;
    c += uSunColor * pow(max(dot(r, uSun), 0.), 90. * gloss + 6.) * gloss * gloss * 2.4 * s * step(0., lit);
  }
  o = finish(haze(c, vPos), 1.);
}`;

export const ROAD_FS = `${HEAD}${COMMON}
uniform sampler2DArray uTex;
uniform sampler2D uMirror;
uniform vec2 uSize;
uniform float uMirrorOn;
uniform vec4 uCar;            // x, z, sin, cos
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
  float pool = smoothstep(.50, .60, big.r * .72 + mid.r * .28 + edge * .05);
  float wet = .42 + .58 * pool;
  vec3 n = normalize(vNormal);
  vec2 bump = (texture(uNoise, vPos.xz * .9).ba - .5) * .09 + (texture(uNoise, vPos.xz * .23).ba - .5) * .05;
  bump *= mix(1., .06, pool) * exp(-far * .02);
  n = normalize(n + vec3(bump.x, 0., bump.y));

  vec2 d = vPos.xz - uCar.xy;
  vec2 q = abs(vec2(d.x * uCar.w - d.y * uCar.z, d.x * uCar.z + d.y * uCar.w));
  float under = 1. - .85 * smoothstep(1.25, .45, q.x) * smoothstep(2.75, 1.7, q.y);

  float s = shade(vPos, vec3(0., 1., 0.));
  float lit = max(dot(n, uSun), 0.);
  vec3 c = base * (1. - wet * .45) * (ambient(n) * under + uSunColor * lit * s * min(1., under + .15));

  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + .01;
  float rough = mix(3.6, .4, pool);
  vec3 mirror = sky(r, rough) * .8;
  if (uMirrorOn > 0.) {
    vec2 at = gl_FragCoord.xy / uSize + bump * vec2(1.3, 2.6) * (1. - .6 * pool);
    vec3 e = textureLod(uMirror, at, 0.).rgb;
    if (pool < .99) {
      float k = (1. - pool) * .012;
      e = (e + textureLod(uMirror, at + vec2(k * .4, k * 2.), 0.).rgb + textureLod(uMirror, at - vec2(k * .4, k * 2.), 0.).rgb) / 3.;
    }
    mirror = mix(e / max(1.01 - e, .01), mirror, smoothstep(90., 190., far));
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
out vec3 vPos, vNormal, vLocal, vLocalNormal;
out vec2 vUv;
flat out float vPart;
void main() {
  vec4 p = uModel * vec4(aPos, 1.);
  vPos = p.xyz; vNormal = mat3(uModel) * aNormal; vLocal = aPos; vLocalNormal = aNormal; vUv = aUv; vPart = aLayer;
  gl_Position = uView * p;
}`;

/** Radkästen werden aus der Karosserie geschnitten; auch der Schattenwurf braucht das. */
export const CAR_FS = `${HEAD}${COMMON}
uniform vec3 uPaint;
uniform sampler2DArray uTex;
uniform float uPlate;
uniform float uBrake, uBoost, uAlong;
in vec3 vPos, vNormal, vLocal, vLocalNormal;
in vec2 vUv;
flat in float vPart;
out vec4 o;

float soft(float d) { return clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.); }
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }

/** Umgebung im Lack: Himmel, dazu vorbeiziehende Häuser und Bäume. */
vec3 around(vec3 r, float lod) {
  vec3 c = sky(vec3(r.x, max(r.y, -.35), r.z), lod);
  float place = atan(r.x, r.z) * .16 + (vPos.x * cos(.6) + vPos.z * sin(.6)) * .0045;
  float tall = .06 + .62 * smoothstep(.3, .75, texture(uNoise, vec2(place, .37)).b);
  float wall = smoothstep(tall + .05, tall - .05, r.y) * smoothstep(-.1, 0., r.y);
  vec3 street = mix(vec3(.10, .085, .07), vec3(.34, .22, .13), texture(uNoise, vec2(place * 4., r.y * .8)).r);
  c = mix(c, street, wall * .82);
  return mix(c, vec3(.075, .068, .062) + sky(vec3(r.x, .08, r.z), 5.) * .12, smoothstep(.0, -.12, r.y));
}

void main() {
  if (uPass == 1 && dot(vec4(vPos, 1.), uPlane) < .0) discard;
  int part = int(vPart + .5);
  vec3 p = vLocal;
  float side = abs(p.x);
  vec3 n = normalize(vNormal);
  vec3 v = normalize(uEye - vPos);
  if (part == 0 && side > .5) {
    float arch = min(length(p.zy - vec2(1.38, .345)), length(p.zy - vec2(-1.33, .345)));
    if (arch < .395 && p.y < .75) discard;
  }
  vec3 paint = uPaint, glow = vec3(0.);
  float metal = 0., coat = 1., dark = 0., rough = 0.;

  if (part == 0) {
    vec2 back = vec2(side, p.y);
    if (p.z < -2.05) {
      // Heck: Blende, Rückleuchten, Kennzeichen, Diffusor
      float panel = soft(box(back - vec2(0., .755), vec2(.78, .085), .05));
      dark = max(dark, panel);
      float lamp = soft(box(back - vec2(.545, .755), vec2(.2, .056), .05));
      float ring = soft(abs(length((back - vec2(.63, .755)) * vec2(1., 1.)) - .036) - .012) + soft(abs(length(back - vec2(.455, .755)) - .036) - .012);
      glow += lamp * (vec3(.30, .012, .008) + vec3(1.7, .06, .03) * min(ring, 1.) + uBrake * vec3(5., .22, .1) * (.35 + min(ring, 1.)));
      float third = soft(box(back - vec2(0., .755), vec2(.24, .009), .008));
      glow += third * vec3(1.1, .04, .02) * (.4 + 3. * uBrake);
      float plate = soft(box(back - vec2(0., .58), vec2(.25, .055), .012));
      paint = mix(paint, texture(uTex, vec3(.5 - p.x / .5, (p.y - .525) / .11, uPlate)).rgb, plate);
      coat *= 1. - plate * .8;
      dark = max(dark, soft(p.y - .44 - .05 * smoothstep(.5, .75, side)));
      dark = max(dark, .75 * soft(abs(p.y - .655) - .004) * step(side, .82));
    } else if (p.z > 1.7) {
      float lamp = soft(box(vec2(side, p.y) - vec2(.6 - (p.z - 2.) * .5, .60 - (p.z - 2.) * .3), vec2(.17, .035), .03)) * step(1.93, p.z);
      dark = max(dark, lamp * .8);
      glow += lamp * vec3(.75, .7, .6);
      dark = max(dark, soft(box(vec2(side, p.y) - vec2(0., .33), vec2(.46, .075), .05)) * step(2.05, p.z));
    }
    // Türfugen und Schweller
    float gap = max(soft(abs(p.z - .72 - (p.y - .5) * .12) - .004), soft(abs(p.z + .52 + (p.y - .5) * .25) - .004));
    if (side > .6 && p.y > .27 && p.y < .87) dark = max(dark, gap * .8);
    if (abs(p.z) < 1.9) dark = max(dark, soft(p.y - .235));
    if (p.y > .8 && p.z > .95 && p.z < 1.95) dark = max(dark, .7 * soft(abs(side - .66 + (p.z - 1.) * .12) - .004));
    if (p.y > .8 && p.z < -1.72 && p.z > -2.2) dark = max(dark, .7 * soft(abs(side - .68) - .004));
  } else if (part == 1) {
    float z = vUv.x, h = vUv.y;
    float sideGlass = soft(max(abs(h - .29) - .20, max(z - .62 + h * 1.0, -1.12 - z + h * .55)));
    sideGlass *= 1. - soft(abs(z + .42 + h * .1) - .028);
    float front = soft(max(.60 - h, max(.36 - z, z - 1.02)));
    float rear = soft(max(.64 - h, max(z + .74, -1.66 - z)));
    float glass = max(sideGlass, max(front, rear));
    paint = mix(paint, vec3(.012, .014, .016), glass);
    metal = -glass;
    dark = max(dark, soft(abs(max(max(abs(h - .29) - .20, max(z - .62 + h, -1.12 - z + h * .55)), 0.) - .012) - .012) * .8 * step(h, .6));
  } else if (part == 2) { paint = vec3(.025); coat = .25; rough = 4.; }
  else if (part == 3) { paint = vec3(.55, .53, .5); metal = 1.; rough = 2.; }
  else if (part == 4) { paint = vec3(.022); coat = .12; rough = 5.; }
  else if (part == 5) { paint = vec3(.62, .62, .64); metal = 1.; rough = 1.2; }
  else if (part == 6) { o = finish(haze(vec3(.006), vPos), 0.); return; }

  float low = smoothstep(.05, .75, vPos.y - uAlong);
  float s = shade(vPos, n);
  float lit = max(dot(n, uSun), 0.);
  float nv = max(dot(n, v), 0.);
  vec3 r = reflect(-v, n);
  vec3 c = paint * (ambient(n) * mix(.35, 1., low) * .8 + uSunColor * lit * s * .62);
  if (metal > .5) c = paint * (around(r, rough + 1.) * .95 + uSunColor * pow(max(dot(r, uSun), 0.), 40.) * 2. * s);
  else {
    // Flitter unter dem Klarlack
    vec3 h2 = normalize(v + uSun);
    float flake = pow(max(dot(n, h2), 0.), 14.) * s;
    if (metal > -.5 && coat > .9) c += paint * uSunColor * flake * .9 + paint * nv * .12;
    float f = .085 + .915 * pow(1. - nv, 5.);
    if (metal < -.5) f = min(1., f * 1.7 + .05);
    c += around(r, rough) * f * coat * mix(.5, 1., low);
    c += uSunColor * pow(max(dot(r, uSun), 0.), mix(350., 14., min(1., rough))) * coat * 5. * s;
  }
  c = mix(c, vec3(.008) + around(r, 2.) * .02, dark);
  o = finish(haze(c + glow, vPos), 0.);
}`;

export const DEPTH_FS = `${HEAD}
uniform sampler2DArray uTex;
uniform float uLeaf;
in vec3 vPos, vNormal, vColor;
in vec2 vUv;
flat in float vLayer;
void main() { if (abs(vLayer - uLeaf) < .5 && texture(uTex, vec3(vUv, vLayer)).a < .42) discard; }`;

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
in vec2 vUv;
out vec4 o;
void main() {
  vec3 d = normalize(uFace * vec3(vUv * 2. - 1., 1.));
  float up = max(d.y, 0.);
  float to = max(dot(d, uSun), 0.);
  float around = max(dot(normalize(d.xz), normalize(uSun.xz)), 0.);
  vec3 low = mix(vec3(.62, .50, .40), vec3(1.75, 1.02, .46), pow(around, 2.));
  vec3 c = mix(low, vec3(.20, .30, .46), pow(up, .48));
  c += vec3(1.5, .85, .35) * pow(to, 14.) * .75 + vec3(3., 2., 1.) * pow(to, 240.);
  if (d.y > 0.) {
    vec2 q = d.xz / (d.y + .16);
    float n = texture(uNoise, q * .055 + .2).r * .65 + texture(uNoise, q * .19).g * .35;
    float cover = smoothstep(.44, .66, n) * smoothstep(.0, .12, d.y);
    float inside = texture(uNoise, (q + uSun.xz * .35) * .055 + .2).r;
    vec3 cloud = mix(vec3(.95, .68, .45), vec3(.40, .37, .40), smoothstep(.40, .70, inside)) + vec3(1.5, .85, .4) * pow(to, 7.) * .7;
    c = mix(c, cloud, cover * .85);
  }
  // Stadt und Hügel in der Ferne, im Dunst
  float a = atan(d.x, d.z) / 6.2831853;
  float block = floor(a * 220.) / 220.;
  float hill = .012 + .05 * texture(uNoise, vec2(a * 2., .1)).r;
  float town = .015 + .11 * pow(texture(uNoise, vec2(block * 5., .55)).b, 2.4) * smoothstep(.38, .62, texture(uNoise, vec2(a * 2., .8)).g);
  float w = fwidth(d.y) + .0004;
  c = mix(c, mix(low * .62, vec3(.30, .27, .25), .35), smoothstep(hill + w, hill - w, d.y));
  c = mix(c, mix(low * .55, vec3(.24, .21, .20), .4), smoothstep(town + w, town - w, d.y));
  c = mix(c, vec3(.13, .115, .10), smoothstep(-.004, -.05, d.y));
  o = vec4(c / (1. + c), 1.);
}`;

export const SKY_FS = `${HEAD}${COMMON}
uniform vec3 uRight, uUp, uFront;
in vec2 vUv;
out vec4 o;
void main() {
  vec2 q = vUv * 2. - 1.;
  vec3 d = normalize(uFront + uRight * q.x + uUp * q.y);
  vec3 c = sky(d, 0.);
  c += uSunColor * smoothstep(.99965, .9998, dot(d, uSun)) * 7.;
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
