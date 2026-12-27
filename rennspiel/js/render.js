// Rennspiel – das Bild (WebGL 2). Reihenfolge je Bild: Schatten, Spiegelbild der nassen
// Straße, Szene mit Kantenglättung, Leuchten, Tempo-Unschärfe.
//
//   const view = createRenderer(canvas, world?)   wirft ohne WebGL 2
//   view.setWorld(world)          andere Strecke oder anderes Licht; gibt die alte frei
//   view.prepare(carId, own)      baut die Netze eines Autos vorab, damit es im Rennen nicht ruckt
//   view.setQuality(LEVELS[n]); view.resize(breite, höhe)   in Gerätepixeln
//   view.draw({ cars, camera, puffs, ghost, time })
//     cars[0] ist das eigene Auto (volles Netz), um das sich Schatten und Spiegelbild drehen.
//     Je Auto die Haltung aus shownCar(), dazu carId, color (colorOf), pitch, roll, slope,
//     roadDir, climb; ghost genauso; camera { eye, target, up, fov (senkrecht), blur }
//     Statt cars geht auch car: das einzelne Auto des Prototyps
//   view.stats                    Dreiecke im Hauptbild: { cars, world, calls }
//
// Zeichenbudget: Gegner unter 40 m mittel, sonst fern; Schatten und Spiegelbild nehmen eine
// Stufe weniger. Auf Stufe 0 und 1 sind nur die zwei nächsten mittel (LEVELS.near).

import * as S from './shaders.js';
import { STRIDE, add, cross, dot, normalize, scale, sub } from './mesh.js';
import { LAYER, LAYERS, SIZE, paintNoise, paintTextures } from './textures.js';
import { DEFAULT_CAR, buildCar, carSpec } from './model.js';
import { lightOf } from './light.js';

/** Von sparsam bis schön; pixels = Gerätepixel je CSS-Pixel. main.js wählt nach Bildrate. */
export const LEVELS = [
  { pixels: 0.8, samples: 0, mirror: 0, shadow: 1024, soft: false, near: 2, rain: 220 },
  { pixels: 1, samples: 2, mirror: 0, shadow: 1024, soft: true, near: 2, rain: 320 },
  { pixels: 1.3, samples: 4, mirror: 0, shadow: 1024, soft: true, near: 8, rain: 450 },
  { pixels: 1.6, samples: 4, mirror: 0.4, shadow: 2048, soft: true, near: 8, rain: 450 },
  { pixels: 2, samples: 4, mirror: 0.5, shadow: 2048, soft: true, near: 8, rain: 600 },
  { pixels: 2.5, samples: 4, mirror: 0.5, shadow: 2048, soft: true, near: 8, rain: 600 },
];

const PAINT = [0.012, 0.115, 0.15];
const SODIUM = [1.6, 0.98, 0.44];
const NEAR = 40;                   // Meter, bis zu denen Gegner das mittlere Netz bekommen
const VEIL = 0.16;                 // Deckkraft eines Gegners, der zwischen Kamera und Auto steckt
const DARK_CARS = 8;               // so viele Autos verdunkeln die Straße unter sich
const MAX_BEAMS = 4;
const SHADOW_SIZE = 62;            // halbe Breite des Schattenbereichs in Metern
const MAX_PUFFS = 160;

/** '#rrggbb' → lineare Farbe für den Lack; dunkler, weil Sonne, Himmel und Klarlack dazukommen. */
export const colorOf = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2 * 0.45);

// --- Matrizen, spaltenweise ------------------------------------------------------------

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  }
  return out;
}

/** Weicher Übergang von 0 bei a nach 1 bei b, auch mit a > b. */
function smooth(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}

function lookAt(eye, target, up = [0, 1, 0]) {
  const back = normalize(sub(eye, target));
  const right = normalize(cross(up, back));
  const over = cross(back, right);
  return {
    right, up: over, front: scale(back, -1),
    matrix: new Float32Array([right[0], over[0], back[0], 0, right[1], over[1], back[1], 0, right[2], over[2], back[2], 0,
      -dot(right, eye), -dot(over, eye), -dot(back, eye), 1]),
  };
}

function mirrorMatrix([x, y, z, d]) {
  return new Float32Array([1 - 2 * x * x, -2 * x * y, -2 * x * z, 0, -2 * x * y, 1 - 2 * y * y, -2 * y * z, 0,
    -2 * x * z, -2 * y * z, 1 - 2 * z * z, 0, -2 * d * x, -2 * d * y, -2 * d * z, 1]);
}

/** Ort, Drehung um y (dir), Nicken und Neigen. */
function place(x, y, z, dir, pitch = 0, roll = 0) {
  const [s, c] = [Math.sin(dir), Math.cos(dir)];
  const [sp, cp] = [Math.sin(pitch), Math.cos(pitch)];
  const [sr, cr] = [Math.sin(roll), Math.cos(roll)];
  const turn = new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, y, z, 1]);
  const nod = new Float32Array([1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1]);
  const lean = new Float32Array([cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return multiply(multiply(turn, nod), lean);
}

/** Sechs Ebenen des Sichtfelds. */
function frustum(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const w = row(3);
  return [0, 1, 2].flatMap((i) => [1, -1].map((sign) => {
    const p = row(i).map((v, k) => w[k] + sign * v);
    const length = Math.hypot(p[0], p[1], p[2]);
    return p.map((v) => v / length);
  }));
}

const visible = (planes, mesh) => planes.every((p) => dot(p, mesh.center) + p[3] > -mesh.radius);

// --- Aufbau ------------------------------------------------------------------------------

export function createRenderer(canvas, world = null) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 fehlt');

  const programs = {
    world: build(S.WORLD_VS, S.WORLD_FS), road: build(S.WORLD_VS, S.ROAD_FS), car: build(S.CAR_VS, S.CAR_FS),
    depth: build(S.WORLD_VS, S.DEPTH_FS), carDepth: build(S.CAR_VS, S.CAR_DEPTH_FS), sky: build(S.SCREEN_VS, S.SKY_FS),
    bake: build(S.SCREEN_VS, S.BAKE_FS), puff: build(S.PUFF_VS, S.PUFF_FS), bright: build(S.SCREEN_VS, S.BRIGHT_FS),
    blur: build(S.SCREEN_VS, S.BLUR_FS), final: build(S.SCREEN_VS, S.FINAL_FS),
    ghost: build(S.CAR_VS, S.GHOST_FS), rain: build(S.RAIN_VS, S.RAIN_FS),
  };
  const empty = gl.createVertexArray();
  const models = new Map();        // 'carId/detail' → { body, wheel, shape, wheels, radius }
  const puffs = createPuffs();
  const textures = uploadTextures();
  const noise = uploadNoise();
  const sky = createSky();
  const stats = { cars: 0, world: 0, calls: 0 };
  let scenery = null;               // { road, solid, lamps, lampGap, light } der Strecke
  let level = LEVELS[3];
  let shadow = null;
  let targets = null;
  let [width, height] = [0, 0];

  function build(vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`Shader: ${gl.getProgramInfoLog(program)}`);
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  function upload(mesh) {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const buffers = [gl.createBuffer(), gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    [[3, 0], [3, 3], [2, 6], [3, 8], [1, 11]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { array, buffers, count: mesh.index.length, center: mesh.center, radius: mesh.radius };
  }

  function setWorld(next) {
    for (const mesh of scenery ? [...scenery.road, ...scenery.solid] : []) {
      gl.deleteVertexArray(mesh.array);
      mesh.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
    }
    const old = scenery?.light;
    scenery = { road: next.road.map(upload), solid: next.solid.map(upload), lamps: next.lamps ?? [], lampGap: next.lampGap ?? 36, light: lightOf(next.light) };
    if (scenery.light !== old) bakeSky(scenery.light);
  }

  function modelOf(carId, detail) {
    const key = `${carId}/${detail}`;
    if (!models.has(key)) {
      const { body, wheel, shape } = buildCar(carId, detail);
      models.set(key, { body: upload(body), wheel: wheel && upload(wheel), shape, ...carSpec(carId) });
    }
    return models.get(key);
  }

  function prepare(carId, own = false) {
    for (const detail of own ? [0] : [1, 2]) modelOf(carId, detail);
  }

  function createPuffs() {
    const array = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_PUFFS * 32, gl.DYNAMIC_DRAW);
    for (const i of [0, 1]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return { array, buffer, data: new Float32Array(MAX_PUFFS * 8) };
  }

  function uploadTextures() {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    const levels = Math.log2(SIZE) + 1;
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.SRGB8_ALPHA8, SIZE, SIZE, LAYERS.length);
    // Bild oben = Texturkoordinate 1: Zeilen umdrehen
    const all = paintTextures();
    const row = SIZE * 4;
    const layer = new Uint8Array(SIZE * row);
    LAYERS.forEach((_, i) => {
      for (let y = 0; y < SIZE; y++) {
        const from = i * SIZE * row + (SIZE - 1 - y) * row;
        layer.set(all.subarray(from, from + row), y * row);
      }
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, SIZE, SIZE, 1, gl.RGBA, gl.UNSIGNED_BYTE, layer);
    });
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return texture;
  }

  function uploadNoise() {
    const { size, data } = paintNoise();
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return texture;
  }

  function createSky() {
    const size = 1024;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(size) + 1, gl.RGBA8, size, size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return { texture, size };
  }

  function bakeSky(light) {
    const { texture, size } = sky;
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, size, size);
    const { program, uniforms } = programs.bake;
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.uniform1i(uniforms.uNoise, 0);
    gl.uniform3fv(uniforms.uSun, light.sun);
    gl.uniform1f(uniforms.uKind, light.sky);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(empty);
    // Spalten: Richtung nach rechts, nach oben und in die Mitte der Seite
    const faces = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0],
      [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];
    faces.forEach((face, i) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, texture, 0);
      gl.uniformMatrix3fv(uniforms.uFace, false, face);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    gl.deleteFramebuffer(buffer);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }

  // --- Zwischenbilder ------------------------------------------------------------------------

  function colorTexture(w, h, format = gl.RGBA8) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  function target(w, h, { samples = 0, depth = false, texture = true } = {}) {
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    const out = { buffer, w, h, texture: null, stores: [] };
    if (texture) {
      out.texture = colorTexture(w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out.texture, 0);
    }
    const store = (format, attachment) => {
      const memory = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, memory);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, memory);
      out.stores.push(memory);
    };
    if (!texture) store(gl.RGBA8, gl.COLOR_ATTACHMENT0);
    if (depth) store(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    return out;
  }

  function free(t) {
    if (!t) return;
    gl.deleteFramebuffer(t.buffer);
    if (t.texture) gl.deleteTexture(t.texture);
    t.stores.forEach((store) => gl.deleteRenderbuffer(store));
  }

  function createShadow(size) {
    const buffer = gl.createFramebuffer();
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
    gl.drawBuffers([gl.NONE]);
    return { buffer, texture, size, stores: [] };
  }

  function setQuality(next) {
    level = next;
    if (shadow?.size !== level.shadow) {
      free(shadow);
      shadow = createShadow(level.shadow);
    }
    [width, height] = [0, 0];
  }

  function resize(w, h) {
    const most = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096;
    const nextW = Math.max(16, Math.min(most, Math.round(w)));
    const nextH = Math.max(16, Math.min(most, Math.round(h)));
    if (nextW === width && nextH === height) return;
    [width, height] = [nextW, nextH];
    canvas.width = width;
    canvas.height = height;
    if (targets) Object.values(targets).forEach(free);
    const part = (k) => [Math.max(8, Math.round(width * k)), Math.max(8, Math.round(height * k))];
    targets = {
      scene: target(width, height, { samples: level.samples, depth: true, texture: level.samples === 0 }),
      image: level.samples > 0 ? target(width, height) : null,
      mirror: level.mirror > 0 ? target(...part(level.mirror), { depth: true }) : null,
      glowA: target(...part(0.25)),
      glowB: target(...part(0.25)),
    };
  }

  // --- Zeichnen ----------------------------------------------------------------------------------

  function use({ program, uniforms }, values) {
    gl.useProgram(program);
    let unit = 0;
    for (const [name, value] of Object.entries(values)) {
      const at = uniforms[name];
      if (at === undefined) continue;
      if (value?.texture !== undefined) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(value.type, value.texture);
        gl.uniform1i(at, unit++);
      } else if (value.list) gl.uniform4fv(at, value.list);
      else if (typeof value === 'number') {
        if (name === 'uPass') gl.uniform1i(at, value);
        else gl.uniform1f(at, value);
      } else if (value.length === 16) gl.uniformMatrix4fv(at, false, value);
      else gl[`uniform${value.length}fv`](at, value);
    }
    return uniforms;
  }

  const image = (texture) => ({ type: gl.TEXTURE_2D, texture });

  function drawMeshes(list, planes, count = false) {
    for (const mesh of list) {
      if (!visible(planes, mesh)) continue;
      if (count) {
        stats.world += mesh.count / 3;
        stats.calls += 1;
      }
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    }
  }

  /** Rechnet einmal je Bild Lage, Räder und nächste Laternen eines Autos aus. */
  function pose(car) {
    const carId = car.carId ?? DEFAULT_CAR;
    const { wheels, radius } = carSpec(carId);
    const flat = place(car.x, car.y, car.z, car.dir, car.slope ?? 0);
    const { lamps, lampGap } = scenery;
    const lampAt = new Float32Array(8);
    if (lamps.length > 1 && scenery.light.lamps > 0) {
      const at = (car.s ?? 0) / lampGap;
      const first = Math.floor(at);
      [first, at - first > 0.5 ? first + 1 : first - 1].forEach((k, i) => {
        const l = lamps[((k % lamps.length) + lamps.length) % lamps.length];
        lampAt.set([l.x, l.y, l.z, 1], i * 4);
      });
    }
    return {
      car, carId, lampAt, paint: car.color ?? PAINT,
      model: place(car.x, car.y, car.z, car.dir, (car.slope ?? 0) + (car.pitch ?? 0), car.roll ?? 0),
      // Rechte Räder umdrehen, damit die Felge außen liegt
      wheels: wheels.map(({ x, z, front }) => multiply(flat, place(x, radius, z,
        (front ? -(car.steer ?? 0) * 0.42 - (car.slip ?? 0) * 0.6 : 0) + (x < 0 ? Math.PI : 0), x < 0 ? -(car.wheel ?? 0) : car.wheel ?? 0))),
    };
  }

  function drawCar(uniforms, { car, carId, model, wheels, lampAt, paint }, detail, count = false) {
    const mesh = modelOf(carId, detail);
    const part = (matrix, { array, count: n }) => {
      gl.uniformMatrix4fv(uniforms.uModel, false, matrix);
      gl.bindVertexArray(array);
      gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, 0);
      if (count) {
        stats.cars += n / 3;
        stats.calls += 1;
      }
    };
    if (uniforms.uShape) {
      gl.uniform4fv(uniforms.uShape, mesh.shape);
      gl.uniform4fv(uniforms.uLampAt, lampAt);
      gl.uniform3fv(uniforms.uPaint, paint);
      gl.uniform1f(uniforms.uBrake, car.braking ? 1 : 0);
      gl.uniform1f(uniforms.uAlong, car.y);
    }
    gl.disable(gl.CULL_FACE);
    part(model, mesh.body);
    if (mesh.wheel) for (const matrix of wheels) part(matrix, mesh.wheel);
    gl.enable(gl.CULL_FACE);
  }

  function shadowMatrix(car) {
    const ahead = [car.x + Math.sin(car.dir) * 34, car.y, car.z + Math.cos(car.dir) * 34];
    const texel = (2 * SHADOW_SIZE) / level.shadow;
    const axes = lookAt(scenery.light.sun, [0, 0, 0]);
    // Auf ganze Schattenpunkte einrasten, sonst flimmern die Kanten
    const snap = (axis) => Math.round(dot(axis, ahead) / texel) * texel;
    const depth = dot(axes.front, ahead);
    const [r, u, f] = [axes.right, axes.up, axes.front];
    const k = 1 / SHADOW_SIZE;
    const d = 1 / 190;
    return new Float32Array([r[0] * k, u[0] * k, f[0] * d, 0, r[1] * k, u[1] * k, f[1] * d, 0, r[2] * k, u[2] * k, f[2] * d, 0,
      -snap(r) * k, -snap(u) * k, -depth * d - 0.15, 1]);
  }

  /** Welches Netz jeder sichtbare Gegner bekommt: [{ shown, detail }], die nächsten zuerst. */
  function chooseDetail(others, eye, planes) {
    return others
      .map((shown) => ({ shown, far: Math.hypot(shown.car.x - eye[0], shown.car.y - eye[1], shown.car.z - eye[2]) }))
      .filter(({ shown: { car } }) => visible(planes, { center: [car.x, car.y + 0.7, car.z], radius: 2.8 }))
      .sort((a, b) => a.far - b.far)
      .map(({ shown, far }, i) => ({ shown, detail: far < NEAR && i < level.near ? 1 : 2 }));
  }

  /** 1 = normal, bis VEIL durchscheinend: Gegner zwischen Kamera und eigenem Auto verdecken sonst alles. */
  function veilOf(rival, car, eye) {
    const [ex, ez] = [eye[0] - car.x, eye[2] - car.z];
    const length = Math.hypot(ex, ez) || 1;
    const [dx, dz] = [rival.x - car.x, rival.z - car.z];
    const back = (dx * ex + dz * ez) / length;
    const side = Math.abs(dx * ez - dz * ex) / length;
    return 1 - (1 - VEIL) * smooth(2.2, 3.6, back) * smooth(2.7, 1.8, side);
  }

  /** Blendet ein Auto über das fertige Bild; erst nur die Tiefe, damit sein Inneres verborgen bleibt. */
  function drawVeiled({ shown, detail, veil }, values) {
    const uniforms = use(programs.car, values);
    gl.colorMask(false, false, false, false);
    drawCar(uniforms, shown, detail);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, veil);
    gl.blendFuncSeparate(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA, gl.ZERO, gl.ONE);
    gl.depthFunc(gl.LEQUAL);
    drawCar(uniforms, shown, detail, true);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
  }

  function draw({ car: single, cars = [single], camera, puffs: list = [], ghost = null, time = 0 }) {
    if (gl.isContextLost() || !targets || !scenery) return;
    const [car] = cars;
    const { light: weather, road, solid } = scenery;
    const [own, ...others] = cars.map(pose);
    Object.assign(stats, { cars: 0, world: 0, calls: 0 });
    const look = lookAt(camera.eye, camera.target, camera.up);
    const lens = perspective(camera.fov, width / height, 0.3, 1600);
    const view = multiply(lens, look.matrix);
    const light = shadowMatrix(car);
    const array = { type: gl.TEXTURE_2D_ARRAY, texture: textures };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.frontFace(gl.CCW);

    // 1. Schatten
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.buffer);
    gl.viewport(0, 0, shadow.size, shadow.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2, 4);
    use(programs.depth, { uView: light, uTex: array, uLeaf: LAYER.leaves });
    gl.disable(gl.CULL_FACE);
    const sunView = frustum(light).slice(0, 4);
    drawMeshes(solid, sunView);
    gl.enable(gl.CULL_FACE);
    const cast = use(programs.carDepth, { uView: light });
    drawCar(cast, own, 0);
    for (const { shown } of chooseDetail(others, camera.eye, sunView)) drawCar(cast, shown, 2);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // Ebene der Straße unter dem Auto
    const n = normalize([-Math.sin(car.roadDir) * car.climb, 1, -Math.cos(car.roadDir) * car.climb]);
    const plane = [...n, -dot(n, [car.x, car.y + 0.03, car.z])];
    // Scheinwerfer: das eigene Auto und die nächsten, deren Licht im Bild liegen kann
    const beams = new Float32Array(MAX_BEAMS * 4);
    const lit = weather.lamps > 0 ? [car, ...(level.near < 8 ? [] : cars.slice(1)
      .map((c) => [c, Math.hypot(c.x - car.x, c.z - car.z)]).filter(([, d]) => d < 90).sort((p, q) => p[1] - q[1]).slice(0, MAX_BEAMS - 1).map(([c]) => c))] : [];
    lit.forEach((c, i) => beams.set([c.x, c.z, Math.sin(c.dir), Math.cos(c.dir)], i * 4));
    const common = {
      uTex: array, uSky: { type: gl.TEXTURE_CUBE_MAP, texture: sky.texture }, uShadow: image(shadow.texture), uNoise: image(noise),
      uEye: camera.eye, uSun: weather.sun, uSunColor: weather.color, uLight: light, uLeaf: LAYER.leaves, uLamp: LAYER.lamp, uPlate: LAYER.plate,
      uSigns: LAYER.signA, uWater: LAYER.water, uSoft: level.soft ? 1.1 / level.shadow : 0, uPlane: plane,
      uLow: weather.low, uHigh: weather.high, uSide: weather.side, uLampColor: SODIUM, uHaze: weather.haze, uGain: weather.gain,
      uLamps: weather.lamps, uTime: time % 1000, uRain: weather.rain, uStreet: weather.street, uDisc: weather.sky === 0 ? 1 : 0,
      uBeams: { list: beams }, uBeamCount: lit.length, uBeamY: car.y,
    };
    const skyAxes = {
      uRight: scale(look.right, Math.tan(camera.fov / 2) * (width / height)), uUp: scale(look.up, Math.tan(camera.fov / 2)), uFront: look.front,
    };

    // 2. Spiegelbild
    if (targets.mirror) {
      const { mirror } = targets;
      const flipped = multiply(view, mirrorMatrix(plane));
      const seen = { ...common, uView: flipped, uPass: 1 };
      gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.buffer);
      gl.viewport(0, 0, mirror.w, mirror.h);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.frontFace(gl.CW);
      use(programs.world, seen);
      drawMeshes(solid, frustum(flipped));
      const inMirror = use(programs.car, seen);
      drawCar(inMirror, own, 0);
      for (const { shown } of chooseDetail(others, camera.eye, frustum(flipped))) drawCar(inMirror, shown, 2);
      gl.frontFace(gl.CCW);
      // Himmel, an der Straße gespiegelt
      const bounce = (a) => sub(a, scale(n, 2 * dot(a, n)));
      gl.depthFunc(gl.LEQUAL);
      use(programs.sky, { ...common, uPass: 1, uRight: bounce(skyAxes.uRight), uUp: bounce(skyAxes.uUp), uFront: bounce(skyAxes.uFront) });
      gl.bindVertexArray(empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthFunc(gl.LESS);
    }

    // 3. Szene
    const { scene } = targets;
    const main = { ...common, uView: view, uPass: 0 };
    const planes = frustum(view);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.buffer);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const inScene = use(programs.car, main);
    drawCar(inScene, own, 0, true);
    const rivals = chooseDetail(others, camera.eye, planes).map((r) => ({ ...r, veil: veilOf(r.shown.car, car, camera.eye) }));
    for (const { shown, detail, veil } of rivals) if (veil > 0.99) drawCar(inScene, shown, detail, true);
    use(programs.world, main);
    drawMeshes(solid, planes, true);
    const under = new Float32Array(DARK_CARS * 4);
    cars.slice(0, DARK_CARS).forEach((c, i) => under.set([c.x, c.z, Math.sin(c.dir), Math.cos(c.dir)], i * 4));
    use(programs.road, {
      ...main, uMirror: image(targets.mirror?.texture ?? noise), uMirrorOn: targets.mirror ? 1 : 0, uSize: [width, height],
      uCars: { list: under }, uCarCount: Math.min(DARK_CARS, cars.length), uLampGap: scenery.lampGap, uWet: [weather.wet, weather.pools],
    });
    drawMeshes(road, planes, true);
    gl.depthFunc(gl.LEQUAL);
    use(programs.sky, { ...main, ...skyAxes });
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    if (ghost) drawGhost(pose(ghost), view, camera.eye);
    drawPuffs(list, view, look);
    for (const rival of rivals) if (rival.veil <= 0.99) drawVeiled(rival, main);
    if (weather.rain > 0) drawRain(view, camera.eye, car, time);

    // 4. Kanten glätten, Leuchten
    let picture = scene.texture;
    if (targets.image) {
      picture = targets.image.texture;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.buffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.image.buffer);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.buffer);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(empty);
    const { glowA, glowB } = targets;
    screen(glowA, programs.bright, { uImage: image(picture), uTexel: [1 / width, 1 / height] });
    for (const step of [1, 2.2]) {
      screen(glowB, programs.blur, { uImage: image(glowA.texture), uTexel: [step / glowA.w, 0] });
      screen(glowA, programs.blur, { uImage: image(glowB.texture), uTexel: [0, step / glowA.h] });
    }

    // 5. Tempo-Unschärfe aufs Display
    const ahead = add(camera.eye, scale(normalize([Math.sin(car.dir + (car.slip ?? 0)), 0, Math.cos(car.dir + (car.slip ?? 0))]), 200));
    const w = view[3] * ahead[0] + view[7] * ahead[1] + view[11] * ahead[2] + view[15];
    const center = [0, 1].map((i) => 0.5 + 0.5 * ((view[i] * ahead[0] + view[4 + i] * ahead[1] + view[8 + i] * ahead[2] + view[12 + i]) / w));
    screen({ buffer: null, w: width, h: height }, programs.final, {
      uImage: image(picture), uGlow: image(glowA.texture), uSpeed: camera.blur ?? 0, uHit: car.hit ?? 0,
      uCenter: center,
    });
  }

  function screen({ buffer, w, h }, program, values) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, w, h);
    use(program, values);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Erst nur die Tiefe, dann die Farbe: so scheint nichts vom Inneren durch. */
  function drawGhost(ghost, view, eye) {
    const near = Math.hypot(ghost.car.x - eye[0], ghost.car.z - eye[2]);
    const uniforms = use(programs.ghost, { uView: view, uEye: eye, uGhost: Math.min(1, Math.max(0.15, (near - 3) / 9)) });
    gl.colorMask(false, false, false, false);
    drawCar(uniforms, ghost, 1);
    gl.colorMask(true, true, true, false);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    drawCar(uniforms, ghost, 1, true);
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LESS);
    gl.colorMask(true, true, true, true);
  }

  function drawRain(view, eye, car, time) {
    const way = car.dir + (car.slip ?? 0);
    const speed = car.speed ?? 0;
    use(programs.rain, { uView: view, uEye: eye, uTime: time % 1000, uWind: [-Math.sin(way) * speed, -17, -Math.cos(way) * speed].map((v) => v * 0.02) });
    overlay(() => {
      gl.bindVertexArray(empty);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, level.rain);
    });
  }

  /** Durchscheinendes ohne Tiefe; Alpha des Bildes (Unschärfe) bleibt. */
  function overlay(paint) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.colorMask(true, true, true, false);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    paint();
    gl.depthMask(true);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.BLEND);
  }

  function drawPuffs(list, view, look) {
    const count = Math.min(MAX_PUFFS, list.length);
    if (count === 0) return;
    for (let i = 0; i < count; i++) puffs.data.set(list[i], i * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, puffs.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffs.data, 0, count * 8);
    use(programs.puff, { uView: view, uRight: look.right, uUp: look.up });
    overlay(() => {
      gl.bindVertexArray(puffs.array);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    });
  }

  setQuality(level);
  if (world) setWorld(world);
  return { draw, resize, setQuality, setWorld, prepare, stats, get size() { return [width, height]; } };
}
