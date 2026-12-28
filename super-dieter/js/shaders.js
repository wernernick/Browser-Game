// Super Dieter – GLSL für render3d.js. Gemeinsame Rechnung: Ein Punkt in Bildpunkten des Spiels
// (x nach rechts, y nach unten, z zum Betrachter) wird von uEye aus gesehen. Alles in der Ebene
// z = 0 liegt genau auf dem Bildraster, was davor oder dahinter liegt, rückt vom Fluchtpunkt weg
// oder zu ihm hin. Farben wie auf dem Schirm, ohne Umrechnung: Von vorn sehen sie aus wie im
// klassischen Bild.

export const LAMPS = 6;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;
const VIEW = `
uniform vec4 uCam;               // linke obere Ecke, Spalten, Zeilen
uniform vec3 uEye;               // Fluchtpunkt im Bild, Abstand
vec4 project(vec3 p) {
  vec2 q = p.xy - uCam.xy;
  float w = (uEye.z - p.z) / uEye.z;
  vec2 s = uEye.xy * w + q - uEye.xy;
  const float near = 60.0, far = 900.0;
  return vec4(s.x * 2.0 / uCam.z - w, w - s.y * 2.0 / uCam.w, (far + near) / (far - near) * w - 2.0 * far * near / ((far - near) * uEye.z), w);
}
`;
// Schatten: am Licht entlang auf eine waagrechte Ebene geschoben; Tiefe ist die Höhe
const SHADOW = `
uniform vec4 uShadow;            // Anfang x und z, Breite, Tiefe
uniform vec4 uSlope;             // Lauf des Lichts je Höhe in x und z, Oberkante, Höhe
vec3 shadowSpot(vec3 p) {
  float down = p.y - uSlope.z;
  return vec3((p.x + down * uSlope.x - uShadow.x) / uShadow.z, (p.z + down * uSlope.y - uShadow.y) / uShadow.w, down / uSlope.w);
}
`;
const MODEL = `
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aColor;
layout(location = 3) in vec4 aTex;
uniform vec4 uPlace;             // Ort, Größe
uniform vec4 uTurn;              // cos, sin, Streckung x und y
vec3 turned(vec3 v) { return vec3(v.x * uTurn.x + v.z * uTurn.y, v.y, v.z * uTurn.x - v.x * uTurn.y); }
vec3 placed() { return turned(aPos * vec3(uTurn.zw, uTurn.z)) * uPlace.w + uPlace.xyz; }
`;

export const solid = {
  vertex: `${HEAD}${VIEW}${MODEL}
out vec3 vPos;
out vec3 vNormal;
out vec4 vColor;
out vec2 vUv;
flat out int vLayer;
flat out int vMove;
void main() {
  vPos = placed();
  vMove = int(aTex.w + 0.5);
  vNormal = turned(aNormal * vec3(1.0, sign(uTurn.w), 1.0));
  vColor = aColor;
  vUv = aTex.xy;
  vLayer = int(aTex.z + 0.5);
  gl_Position = project(vPos);
}`,
  fragment: `${HEAD}${SHADOW}
in vec3 vPos;
in vec3 vNormal;
in vec4 vColor;
in vec2 vUv;
flat in int vLayer;
flat in int vMove;
uniform float uRoll;              // so weit ist das Förderband gelaufen, Bildpunkte
uniform highp sampler2DArray uTiles;
uniform highp sampler2DShadow uShade;
uniform vec3 uSun, uLight, uSky, uGround;
uniform vec4 uFog;               // Farbe, Stärke
uniform vec4 uLamp[${LAMPS}];    // Ort, Reichweite
uniform vec3 uGlow[${LAMPS}];
uniform float uShaded;
uniform vec4 uFlash;              // Treffer und Düngerrausch: Farbe, Stärke
out vec4 color;

float sunlit(vec3 n) {
  if (uShaded < 0.5) return 1.0;
  vec3 s = shadowSpot(vPos + n * 0.8);
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return 1.0;
  float z = min(s.z, 1.0) - 0.8 / uSlope.w;
  vec2 d = vec2(0.8, 0.0) / vec2(textureSize(uShade, 0));
  return 0.25 * (texture(uShade, vec3(s.xy + d, z)) + texture(uShade, vec3(s.xy - d, z))
    + texture(uShade, vec3(s.xy + d.yx, z)) + texture(uShade, vec3(s.xy - d.yx, z)));
}

void main() {
  vec3 base = vColor.rgb;
  vec3 n = normalize(vNormal);
  float edge = 0.0;
  if (vLayer < 255) {
    ivec2 at = clamp(ivec2(vUv), 0, 15);
    if (vMove > 0 && at.y > 0 && at.y < 6) at.x = int(mod(floor(vUv.x + (vMove == 1 ? uRoll : -uRoll)), 16.0));
    vec4 texel = texelFetch(uTiles, ivec3(at, vLayer), 0);
    // Pixel neben einem Umriss bekommen eine Kante: oben und links hell, unten und rechts dunkel
    if (texel.a > 0.5) {
      vec2 up = vec2(texelFetch(uTiles, ivec3(at.x, max(at.y - 1, 0), vLayer), 0).a, texelFetch(uTiles, ivec3(max(at.x - 1, 0), at.y, vLayer), 0).a);
      vec2 low = vec2(texelFetch(uTiles, ivec3(at.x, min(at.y + 1, 15), vLayer), 0).a, texelFetch(uTiles, ivec3(min(at.x + 1, 15), at.y, vLayer), 0).a);
      edge = (2.0 - up.x - up.y) * 0.09 - (2.0 - low.x - low.y) * 0.07;
    }
    // Leichte Körnung je Pixel, sonst wirken große Erdflächen leer
    vec2 grain = floor(vPos.xy + 0.01);
    base *= texel.rgb * (0.96 + 0.08 * fract(sin(dot(grain, vec2(12.9898, 78.233))) * 43758.5453));
  }
  float high = -n.y * 0.5 + 0.5;
  vec3 light = mix(uGround, uSky, high) + uLight * max(dot(n, uSun), 0.0) * sunlit(n);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 to = uLamp[i].xyz - vPos;
    float far = length(to);
    float k = max(0.0, 1.0 - far / uLamp[i].w);
    light += uGlow[i] * k * k * (0.35 + 0.65 * max(dot(n, to / max(far, 0.01)), 0.0));
  }
  vec3 lit = base * mix(light, vec3(1.25), vColor.a) * (1.0 + edge);
  lit = mix(lit, uFog.rgb, uFog.a * clamp(-vPos.z / 16.0, 0.0, 1.0));
  color = vec4(mix(lit, uFlash.rgb, uFlash.a), 1.0);
}`,
};

export const shadow = {
  vertex: `${HEAD}${SHADOW}${MODEL}
void main() {
  gl_Position = vec4(shadowSpot(placed()) * 2.0 - 1.0, 1.0);
}`,
  fragment: `${HEAD}
void main() {}`,
};

export const water = {
  vertex: `${HEAD}${VIEW}${MODEL}
out vec3 vPos;
out vec3 vColor;
out vec2 vTex;
void main() {
  vPos = aPos;
  vColor = aColor.rgb;
  vTex = vec2(aTex.x, aTex.z);
  gl_Position = project(aPos);
}`,
  fragment: `${HEAD}
in vec3 vPos;
in vec3 vColor;
in vec2 vTex;
uniform vec4 uCam;
uniform sampler2D uMirror;
uniform vec4 uGleam;             // helle Farbe, Leuchten
uniform float uTime, uReflect;
out vec4 color;
void main() {
  // In Bildpunkten gerechnet, damit auch die Wellen Pixel bleiben
  vec2 p = floor(vPos.xy);
  if (vTex.y > 0.5) {
    float line = sin(p.x * 0.31 + floor(vPos.z) * 1.7 + uTime * 1.6) + sin(p.x * 0.13 - uTime * 1.1 + floor(vPos.z));
    color = vec4(mix(vColor, uGleam.rgb, line > 1.1 ? 0.85 : 0.42) * 1.05, 0.9);
    return;
  }
  float wave = sin(p.x * 0.4 + uTime * 2.4) * 0.6 + sin(p.x * 0.17 - uTime * 1.5) * 0.7;
  float depth = floor(vTex.x);
  float crest = 1.0 + floor(wave + 0.5);
  if (depth < crest) { color = vec4(mix(vColor, uGleam.rgb, 0.42), 0.9); return; }
  if (depth < crest + 1.0) { color = vec4(mix(uGleam.rgb, vec3(1.0), 0.45), 1.0); return; }
  float down = clamp(depth / 40.0, 0.0, 1.0);
  vec3 base = vColor * mix(1.0, 0.55, down);
  if (uReflect > 0.5) {
    float shift = floor(sin(depth * 0.9 + uTime * 2.0) * 1.6 + 0.5);
    vec2 seen = vec2(vPos.x + shift, vPos.y - vTex.x * 2.0 - 5.0) - uCam.xy;
    vec3 mirror = texture(uMirror, vec2(seen.x / uCam.z, 1.0 - seen.y / uCam.w)).rgb;
    base = mix(base, mirror * (0.45 + 0.55 * vColor), 0.5 * (1.0 - down) * step(0.0, seen.y));
  }
  float glint = sin(p.x * 0.23 + depth * 1.3 + uTime) * sin(p.x * 0.07 - depth * 0.8 - uTime * 0.7);
  base += uGleam.rgb * (glint > 0.86 ? 0.25 : 0.0) + uGleam.rgb * uGleam.a * (1.0 - down);
  color = vec4(base, 0.93);
}`,
};

/** Hintergrund: ein Rechteck über das ganze Bild. */
export const sky = {
  vertex: `${HEAD}
uniform vec2 uSize;
out vec2 vAt;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vAt = vec2(p.x, 1.0 - p.y) * uSize;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`,
  fragment: `${HEAD}
in vec2 vAt;
uniform vec2 uSize;
uniform vec3 uBand[4];
uniform vec4 uStop;              // Mitte jedes Streifens, Anteil der Höhe
uniform vec4 uSunSpot;           // Ort im Bild (Anteil), Größe, Stärke
uniform vec3 uSunColor;
uniform float uTime;
out vec4 color;
void main() {
  float y = vAt.y / uSize.y;
  vec3 c = uBand[0];
  for (int i = 1; i < 4; i++) c = mix(c, uBand[i], smoothstep(uStop[i - 1], uStop[i], y));
  vec2 to = (vAt - uSunSpot.xy * uSize) / uSize.y;
  float far = length(to);
  float turn = atan(to.y, to.x);
  float rays = 0.5 + 0.25 * sin(turn * 9.0 + uTime * 0.07) + 0.25 * sin(turn * 5.0 - uTime * 0.05);
  c += uSunColor * uSunSpot.w * (exp(-far * uSunSpot.z) * (0.9 + 0.1 * rays) + 0.14 * rays * exp(-far * 1.8));
  // Feines Rauschen gegen sichtbare Stufen im Verlauf
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  color = vec4(c, 1.0);
}`,
};

export const layer = {
  vertex: sky.vertex,
  fragment: `${HEAD}
in vec2 vAt;
uniform sampler2D uImage;
uniform vec4 uSpot;              // Verschiebung, Oberkante, Breite, Höhe
uniform vec4 uHaze;              // Dunst: Farbe, Stärke am Fuß
uniform vec4 uPit;               // Farbe, 1: vorderste Ebene
uniform vec2 uSize;
uniform float uSoft, uRim;
out vec4 color;
vec4 see(vec2 p) {
  vec2 uv = (p + vec2(uSpot.x, -uSpot.y)) / uSpot.zw;
  if (uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
  return textureLod(uImage, uv, uSoft);
}
void main() {
  vec4 here = see(vAt);
  float under = vAt.y - (uSpot.y + uSpot.w - 6.0);
  // Ebenen sind Kulissen aus dickem Karton: helle Oberkante, Schatten auf das, was dahinter liegt
  float rim = clamp(here.a - see(vAt + vec2(-1.5, -2.0)).a, 0.0, 1.0);
  float low = clamp(here.a - see(vAt + vec2(1.5, 2.0)).a, 0.0, 1.0);
  float shadow = see(vAt + vec2(-5.0, -5.0)).a * 0.16;
  float foot = smoothstep(uSpot.y + uSpot.w * 0.45, uSpot.y + uSpot.w, vAt.y);
  vec3 c = here.rgb + here.a * (rim * uRim - low * uRim * 0.6);
  c = mix(c, uHaze.rgb * here.a, uHaze.a * foot);
  color = vec4(c, here.a + shadow * (1.0 - here.a));
  if (uPit.a > 0.5 && under > 0.0) color = vec4(uPit.rgb * (1.0 - 0.35 * clamp(under / 50.0, 0.0, 1.0)), 1.0);
}`,
};

/** Kleinteile: Klötzchen, Leuchten, Staub, weiche Schatten. Ein Stapel Vierecke je Bild. */
export const dots = {
  vertex: `${HEAD}${VIEW}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aCorner;
layout(location = 2) in vec4 aColor;
out vec2 vCorner;
out vec4 vColor;
void main() {
  vCorner = aCorner;
  vColor = aColor;
  gl_Position = project(aPos);
}`,
  fragment: `${HEAD}
in vec2 vCorner;
in vec4 vColor;
out vec4 color;
void main() {
  // Ecken jenseits von 2 heißen: hartes Klötzchen
  float k = 1.0;
  if (abs(vCorner.x) < 1.5) { k = max(0.0, 1.0 - dot(vCorner, vCorner)); k *= k; }
  color = vColor * k;
}`,
};

export const blades = {
  vertex: `${HEAD}${VIEW}
uniform vec4 uSpot;              // Mitte unten, Breite, Höhe
uniform vec2 uLean;              // Abstand vor der Spielebene, Neigung
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUv = vec2(p.x, 1.0 - p.y);
  gl_Position = project(vec3(uSpot.x + (p.x - 0.5) * uSpot.z + uLean.y * p.y, uSpot.y - p.y * uSpot.w, uLean.x));
}`,
  fragment: `${HEAD}
in vec2 vUv;
uniform sampler2D uImage;
uniform vec3 uTint;
out vec4 color;
void main() {
  float a = smoothstep(0.1, 0.8, textureLod(uImage, vUv, 1.3).a) * 0.95;
  color = vec4(uTint * a, a);
}`,
};
