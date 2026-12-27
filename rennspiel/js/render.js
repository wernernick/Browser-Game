// Rennspiel (Prototyp) – das Bild (WebGL 2). Reihenfolge je Bild: Schatten, Spiegelbild der
// nassen Straße, Szene mit Kantenglättung, Leuchten, Tempo-Unschärfe.
//
//   const view = createRenderer(canvas, world)   wirft ohne WebGL 2
//   view.setQuality(LEVELS[n]); view.resize(breite, höhe)   in Gerätepixeln
//   view.draw({ car, camera, puffs })            camera { eye, target, fov } (fov senkrecht)

import * as S from './shaders.js';
import { STRIDE, add, cross, dot, normalize, scale, sub } from './mesh.js';
import { LAYER, LAYERS, SIZE, paintNoise, paintTextures } from './textures.js';
import { WHEELS, WHEEL_RADIUS, buildCar, buildWheel } from './model.js';

/** Von sparsam bis schön; pixels = Gerätepixel je CSS-Pixel. main.js wählt nach Bildrate. */
export const LEVELS = [
  { pixels: 0.8, samples: 0, mirror: 0, shadow: 1024, soft: false },
  { pixels: 1, samples: 2, mirror: 0, shadow: 1024, soft: true },
  { pixels: 1.3, samples: 4, mirror: 0, shadow: 1024, soft: true },
  { pixels: 1.6, samples: 4, mirror: 0.4, shadow: 2048, soft: true },
  { pixels: 2, samples: 4, mirror: 0.5, shadow: 2048, soft: true },
  { pixels: 2.5, samples: 4, mirror: 0.5, shadow: 2048, soft: true },
];

const SUN = normalize([-0.5, 0.42, 0.78]);
const SUN_COLOR = [2.75, 1.78, 0.98];
const PAINT = [0.012, 0.115, 0.15];
const SHADOW_SIZE = 62;            // halbe Breite des Schattenbereichs in Metern
const MAX_PUFFS = 160;

// --- Matrizen, spaltenweise ------------------------------------------------------------

function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  }
  return out;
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

export function createRenderer(canvas, world) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 fehlt');

  const programs = {
    world: build(S.WORLD_VS, S.WORLD_FS), road: build(S.WORLD_VS, S.ROAD_FS), car: build(S.CAR_VS, S.CAR_FS),
    depth: build(S.WORLD_VS, S.DEPTH_FS), carDepth: build(S.CAR_VS, S.CAR_DEPTH_FS), sky: build(S.SCREEN_VS, S.SKY_FS),
    bake: build(S.SCREEN_VS, S.BAKE_FS), puff: build(S.PUFF_VS, S.PUFF_FS), bright: build(S.SCREEN_VS, S.BRIGHT_FS),
    blur: build(S.SCREEN_VS, S.BLUR_FS), final: build(S.SCREEN_VS, S.FINAL_FS),
  };
  const empty = gl.createVertexArray();
  const road = world.road.map(upload);
  const solid = world.solid.map(upload);
  const body = upload(buildCar());
  const wheel = upload(buildWheel());
  const puffs = createPuffs();
  const textures = uploadTextures();
  const noise = uploadNoise();
  const sky = bakeSky();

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
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  function upload(mesh) {
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    [[3, 0], [3, 3], [2, 6], [3, 8], [1, 11]].forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { array, count: mesh.index.length, center: mesh.center, radius: mesh.radius };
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

  function bakeSky() {
    const size = 1024;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, texture);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, Math.log2(size) + 1, gl.RGBA8, size, size);
    const buffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, size, size);
    const { program, uniforms } = programs.bake;
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.uniform1i(uniforms.uNoise, 0);
    gl.uniform3fv(uniforms.uSun, SUN);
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
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return texture;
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
      } else if (typeof value === 'number') {
        if (name === 'uPass') gl.uniform1i(at, value);
        else gl.uniform1f(at, value);
      } else if (value.length === 16) gl.uniformMatrix4fv(at, false, value);
      else gl[`uniform${value.length}fv`](at, value);
    }
    return uniforms;
  }

  const image = (texture) => ({ type: gl.TEXTURE_2D, texture });

  function drawMeshes(list, planes) {
    for (const mesh of list) {
      if (!visible(planes, mesh)) continue;
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    }
  }

  /** Auto mit vier Rädern. */
  function drawCar(uniforms, car, model) {
    const part = (matrix, mesh) => {
      gl.uniformMatrix4fv(uniforms.uModel, false, matrix);
      gl.bindVertexArray(mesh.array);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    };
    gl.disable(gl.CULL_FACE);
    part(model, body);
    const flat = place(car.x, car.y, car.z, car.dir, car.slope);
    for (const { x, z, front } of WHEELS) {
      // Rechte Räder umdrehen, damit die Felge außen liegt
      const turn = (front ? -car.steer * 0.42 - car.slip * 0.6 : 0) + (x < 0 ? Math.PI : 0);
      part(multiply(flat, place(x, WHEEL_RADIUS, z, turn, x < 0 ? -car.wheel : car.wheel)), wheel);
    }
    gl.enable(gl.CULL_FACE);
  }

  function shadowMatrix(car) {
    const ahead = [car.x + Math.sin(car.dir) * 34, car.y, car.z + Math.cos(car.dir) * 34];
    const texel = (2 * SHADOW_SIZE) / level.shadow;
    const axes = lookAt(SUN, [0, 0, 0]);
    // Auf ganze Schattenpunkte einrasten, sonst flimmern die Kanten
    const snap = (axis) => Math.round(dot(axis, ahead) / texel) * texel;
    const depth = dot(axes.front, ahead);
    const [r, u, f] = [axes.right, axes.up, axes.front];
    const k = 1 / SHADOW_SIZE;
    const d = 1 / 190;
    return new Float32Array([r[0] * k, u[0] * k, f[0] * d, 0, r[1] * k, u[1] * k, f[1] * d, 0, r[2] * k, u[2] * k, f[2] * d, 0,
      -snap(r) * k, -snap(u) * k, -depth * d - 0.15, 1]);
  }

  function draw({ car, camera, puffs: list = [] }) {
    if (gl.isContextLost() || !targets) return;
    const model = place(car.x, car.y, car.z, car.dir, car.slope + car.pitch, car.roll);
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
    drawMeshes(solid, frustum(light).slice(0, 4));
    gl.enable(gl.CULL_FACE);
    drawCar(use(programs.carDepth, { uView: light }), car, model);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // Ebene der Straße unter dem Auto
    const n = normalize([-Math.sin(car.roadDir) * car.climb, 1, -Math.cos(car.roadDir) * car.climb]);
    const plane = [...n, -dot(n, [car.x, car.y + 0.03, car.z])];
    const common = {
      uTex: array, uSky: { type: gl.TEXTURE_CUBE_MAP, texture: sky }, uShadow: image(shadow.texture), uNoise: image(noise),
      uEye: camera.eye, uSun: SUN, uSunColor: SUN_COLOR, uLight: light, uLeaf: LAYER.leaves, uLamp: LAYER.lamp, uPlate: LAYER.plate,
      uSoft: level.soft ? 1.1 / level.shadow : 0, uPlane: plane,
      uPaint: PAINT, uBrake: car.braking ? 1 : 0, uAlong: car.y,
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
      drawCar(use(programs.car, seen), car, model);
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
    drawCar(use(programs.car, main), car, model);
    use(programs.world, main);
    drawMeshes(solid, planes);
    use(programs.road, {
      ...main, uMirror: image(targets.mirror?.texture ?? noise), uMirrorOn: targets.mirror ? 1 : 0, uSize: [width, height],
      uCar: [car.x, car.z, Math.sin(car.dir), Math.cos(car.dir)],
    });
    drawMeshes(road, planes);
    gl.depthFunc(gl.LEQUAL);
    use(programs.sky, { ...main, ...skyAxes });
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    drawPuffs(list, view, look);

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
    const ahead = add(camera.eye, scale(normalize([Math.sin(car.dir + car.slip), 0, Math.cos(car.dir + car.slip)]), 200));
    const w = view[3] * ahead[0] + view[7] * ahead[1] + view[11] * ahead[2] + view[15];
    const center = [0, 1].map((i) => 0.5 + 0.5 * ((view[i] * ahead[0] + view[4 + i] * ahead[1] + view[8 + i] * ahead[2] + view[12 + i]) / w));
    screen({ buffer: null, w: width, h: height }, programs.final, {
      uImage: image(picture), uGlow: image(glowA.texture), uSpeed: camera.blur ?? 0, uHit: car.hit,
      uCenter: center,
    });
  }

  function screen({ buffer, w, h }, program, values) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, w, h);
    use(program, values);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function drawPuffs(list, view, look) {
    const count = Math.min(MAX_PUFFS, list.length);
    if (count === 0) return;
    for (let i = 0; i < count; i++) puffs.data.set(list[i], i * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, puffs.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, puffs.data, 0, count * 8);
    use(programs.puff, { uView: view, uRight: look.right, uUp: look.up });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.colorMask(true, true, true, false);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(puffs.array);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.depthMask(true);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.BLEND);
  }

  setQuality(level);
  return { draw, resize, setQuality, get size() { return [width, height]; } };
}
