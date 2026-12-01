import {
  Camera, DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat,
  Scene, ShaderMaterial, UnsignedByteType, WebGLRenderer
} from './vendor/renderer.js';

const COLUMNS = 24;
const ROWS = 15;
const SIZE = COLUMNS * ROWS;
const clamp = (x, low = 0, high = 1) => Math.max(low, Math.min(high, x));
const mean = (values, first, last) => {
  let sum = 0;
  for (let i = first; i < last; i++) sum += values[i] || 0;
  return sum / (last - first);
};

const fragment = `
  uniform sampler2D cells;
  uniform float emission;
  varying vec2 uvScreen;
  void main() {
    float vertical = (uvScreen.y - .075) / .85;
    float depth = clamp(vertical, 0., 1.);
    float width = mix(.955, .699, depth);
    // Rows get narrower and more closely spaced toward the rear of the glass.
    vec2 grid = vec2(((uvScreen.x - .5) / width + .5) * 24.,
                     pow(clamp(vertical, 0., 1.12), .79) * 15.);
    vec2 index = floor(grid);
    float inside = step(0., index.x) * step(index.x, 23.) *
                   step(0., vertical) * step(index.y, 14.);
    vec2 d = abs(fract(grid) - .5);
    float aa = max(fwidth(grid.y) * .62, .025);
    float corner = length(max(d - vec2(.315,.143),vec2(0.)));
    float box = 1. - smoothstep(.051 - aa*.30, .056 + aa*.56, corner);
    float nearGlow = exp(-dot(d * vec2(2.8, 4.0), d * vec2(2.8, 4.0)));
    vec2 level = texture2D(cells, (index + .5) / vec2(24., 15.)).rg;
    vec3 cold = vec3(.055, .22, 1.);
    vec3 hot = vec3(1., .065, .103);
    vec3 light = level.r * cold + level.g * hot;
    vec3 core = vec3(.23, .61, 1.) * level.r + vec3(1., .21, .16) * level.g;
    vec3 unlit = vec3(.22, .085, .27) * (1. - max(level.r, level.g));
    float brightness = max(level.r, level.g);
    vec3 farGlow = vec3(0.);
    for (int row = -1; row <= 1; row++) {
      for (int col = -1; col <= 1; col++) {
        vec2 other = index + vec2(float(col), float(row));
        vec2 offset = grid - other - .5;
        vec2 power = texture2D(cells, (other + .5) / vec2(24., 15.)).rg;
        farGlow += (cold * power.r + hot * power.g) * exp(-dot(offset, offset) * 1.65) * .07;
      }
    }
    vec3 color = inside * (box * (unlit + core * 1.2) + nearGlow * light * .67
                            + farGlow * 1.36);
    gl_FragColor = vec4(color * emission, clamp(inside * (box * (.28 + brightness * .70) +
                                       brightness * nearGlow * .56 + length(farGlow)), 0., 1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPhosphor(pixels, width, height, sceneSpace = false) {
  const texture = new DataTexture(pixels, COLUMNS, ROWS, RGBAFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  const mesh = new Mesh(new PlaneGeometry(width, height), new ShaderMaterial({
    uniforms: { cells: { value: texture }, emission: { value: sceneSpace ? 1.34 : .85 } },
    vertexShader: sceneSpace
      ? 'varying vec2 uvScreen; void main(){ uvScreen = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'
      : 'varying vec2 uvScreen; void main(){ uvScreen = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    toneMapped: sceneSpace
  }));
  return { mesh, texture };
}

function createWebGL(host, pixels) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0, 0);
  const scene = new Scene();
  const camera = new Camera();
  const { mesh, texture } = createPhosphor(pixels, 2, 2);
  scene.add(mesh);
  host.replaceChildren(renderer.domElement);
  const resize = new ResizeObserver(() => renderer.setSize(host.clientWidth, host.clientHeight, false));
  resize.observe(host);
  return {
    draw() { texture.needsUpdate = true; renderer.render(scene, camera); },
    dispose() { resize.disconnect(); texture.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); renderer.dispose(); },
    canvas: renderer.domElement
  };
}

function createCanvas(host, pixels) {
  const canvas = document.createElement('canvas');
  host.replaceChildren(canvas);
  const ctx = canvas.getContext('2d');
  const resize = new ResizeObserver(() => {
    canvas.width = host.clientWidth * Math.min(devicePixelRatio || 1, 2);
    canvas.height = host.clientHeight * Math.min(devicePixelRatio || 1, 2);
  });
  resize.observe(host);
  return {
    draw() {
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      for (let y = 0; y < ROWS; y++) {
        const depth = Math.pow((y + .5) / ROWS, 1 / .79);
        const spread = w * (.955 - .256 * depth);
        const dx = spread / COLUMNS, dy = h * .022 * (1.18 - depth * .37);
        for (let x = 0; x < COLUMNS; x++) {
          const i = 4 * (y * COLUMNS + x);
          const ice = pixels[i] / 255, red = pixels[i + 1] / 255;
          ctx.fillStyle = `rgb(${40 + 110 * ice + 135 * red},${22 + 202 * ice + 104 * red},${49 + 206 * ice + 18 * red})`;
          ctx.fillRect(w / 2 + (x - COLUMNS / 2 + .17) * dx, h * (.925 - .85 * depth) - dy / 2, dx * .66, dy);
        }
      }
    },
    dispose() { resize.disconnect(); },
    canvas
  };
}

export class Scope {
  constructor(host, displayFactory) {
    this.pixels = new Uint8Array(SIZE * 4);
    this.ice = new Float32Array(SIZE);
    this.red = new Float32Array(SIZE);
    this.levels = new Float32Array(32);
    this.input = { levels: [], peaks: [], active: false };
    try {
      this.renderer = displayFactory ? displayFactory(this.pixels) : createWebGL(host, this.pixels);
      this.renderer.canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        this.renderer.dispose();
        this.renderer = createCanvas(host, this.pixels);
      }, { once: true });
    } catch {
      this.renderer = createCanvas(host, this.pixels);
    }
  }

  draw(time, dt, theme, redMode, iceMode) {
    const { levels, peaks, active } = this.input;
    const glide = 1 - Math.exp(-dt / .055);
    for (let i = 0; i < 32; i++) this.levels[i] += ((active ? levels[i] || 0 : 0) - this.levels[i]) * glide;
    const bass = mean(this.levels, 0, 8);
    const phase = time * 4.6;
    const decay = Math.exp(-dt / .092);
    for (let x = 0; x < COLUMNS; x++) {
      const u = x / (COLUMNS - 1);
      const start = Math.floor(x * 32 / COLUMNS);
      const stop = Math.floor((x + 1) * 32 / COLUMNS);
      const level = mean(this.levels, start, stop);
      const peak = mean(peaks, start, stop);
      const icePattern = iceMode === 0 ? theme : iceMode - 1;
      const redPattern = redMode === 0 ? theme : redMode - 1;
      for (let y = 0; y < ROWS; y++) {
        const v = y / (ROWS - 1);
        const i = y * COLUMNS + x;
        const pulse = Math.sin(phase - u * 9.0);
        const bar = v <= Math.pow(level, 1.36) * .91;
        let ice = 0, red = 0;
        if (active && icePattern < 5) {
          switch (icePattern) {
            case 0: ice = bar ? .36 + .57 * level : Math.abs(v - (.12 + u * .46 + pulse * .12 + level * .27)) < .046 ? .48 + level * .39 : 0; break;
            case 1: ice = bar ? .25 + .72 * level : 0; break;
            case 2: {
              const radius = Math.hypot((u - .5) * 1.45, (v - .42) * .72);
              const ring = .18 + bass * .22 + .045 * Math.sin(phase);
              ice = Math.abs(radius - ring) < .041 ? .40 + .47 * bass : bar && v < .16 ? .58 : 0;
              break;
            }
            case 3: ice = Math.abs(v - (.43 + .26 * Math.sin(phase - u * 11.7) + (level - .4) * .25)) < .065 ? .8 : bar && v < .14 ? .69 : 0; break;
            case 4: ice = Math.sin(10 * u + 7 * v - phase) + Math.cos(13 * v - 6 * u + phase * .66) + level > 1.29 ? .67 + .31 * level : 0; break;
          }
        }
        if (active && redPattern < 5) {
          switch (redPattern) {
            case 0: red = level > .12 && v >= 1 - Math.pow(level, 1.58) * (.38 + .43 * u) ? .39 + .55 * level : Math.abs(v - (.83 - u * .42 + .15 * Math.sin(phase + u * 8))) < .041 && level > .18 ? .65 : 0; break;
            case 1: red = v >= 1 - Math.pow(level, 1.26) * .84 ? .50 + .47 * level : Math.abs(v - peak * .9) < .033 && peak > .16 ? .76 : 0; break;
            case 2: {
              const scale = .85 + bass * .44;
              const a = (u - .5) * 3.5 / scale, b = (v - .49) * 2.75 / scale;
              const heart = (a * a + b * b - 1) ** 3 - a * a * b ** 3;
              red = heart < .07 && (heart > -.38 || Math.sin(x * 1.3 + y * .65 - phase) > .55) ? .48 + .51 * bass : 0;
              break;
            }
            case 3: red = Math.abs(v - (.55 - .28 * Math.sin(phase * .91 - u * 11.7) + level * .18)) < .066 ? .49 + .4 * level : 0; break;
            case 4: red = Math.sin(10 * u + 7 * v - phase) + Math.cos(13 * v - 6 * u + phase * .66) - level < -.91 ? .62 + .35 * bass : 0; break;
          }
        }
        this.ice[i] = Math.max(ice, this.ice[i] * decay);
        this.red[i] = Math.max(red, this.red[i] * decay);
        this.pixels[i * 4] = Math.round(255 * clamp(this.ice[i]));
        this.pixels[i * 4 + 1] = Math.round(255 * clamp(this.red[i]));
      }
    }
    this.renderer.draw();
  }
}
