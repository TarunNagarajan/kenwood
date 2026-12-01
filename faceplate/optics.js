import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial,
  PlaneGeometry, ShaderMaterial, SRGBColorSpace
} from './vendor/renderer.js';

function pixelCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas;
}

export function coatedCover(contour) {
  const ys = contour.map((point) => point.y);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const countX = 64, countY = 48;
  const xyz = [], uv = [], tris = [];
  for (let row = 0; row <= countY; row++) {
    const y = y0 + .012 + (y1-y0-.024) * row / countY;
    const crossings = [];
    for (let n = 0; n < contour.length; n++) {
      const a = contour[n], b = contour[(n + 1) % contour.length];
      if ((a.y > y) === (b.y > y)) continue;
      crossings.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
    }
    const left = Math.min(...crossings), right = Math.max(...crossings);
    for (let col = 0; col <= countX; col++) {
      const x = left + (right - left) * col / countX;
      const edge = Math.pow((x+1.6)/88, 4) + Math.pow((y-58)/43, 6);
      xyz.push(x, y, 6.98 - .52 * Math.min(1.5, edge));
      uv.push((x+86)/172, (y-y0)/(y1-y0));
      if (row === countY || col === countX) continue;
      const i = row*(countX+1)+col;
      tris.push(i, i+1, i+countX+1, i+1, i+countX+2, i+countX+1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(tris);
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();

  const material = new ShaderMaterial({
    vertexShader: `
      varying vec3 positionWorld;
      varying vec3 normalWorld;
      varying vec2 coverUv;
      void main() {
        positionWorld = (modelMatrix * vec4(position,1.)).xyz;
        normalWorld = normalize(mat3(modelMatrix) * normal);
        coverUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(positionWorld,1.);
      }
    `,
    fragmentShader: `
      varying vec3 positionWorld;
      varying vec3 normalWorld;
      varying vec2 coverUv;

      float strip(vec2 hit, vec2 middle, vec2 halfSize, float feather) {
        vec2 p = abs(hit - middle) - halfSize;
        return 1. - smoothstep(0., feather, length(max(p,vec2(0.))));
      }
      void main() {
        vec3 incoming = normalize(positionWorld - cameraPosition);
        vec3 n = normalize(normalWorld);
        vec3 reflected = reflect(incoming,n);
        // Project the reflected ray into the plane of the shop's overhead fixtures.
        vec2 hit = positionWorld.xy + reflected.xy * (230. - positionWorld.z) / max(.12, reflected.z);
        float facing = clamp(dot(n,-incoming),0.,1.);
        float grazing = pow(1. - facing, 3.6);
        float slant = (hit.x + 35.) * .11;
        float tube = strip(hit,vec2(-55.,98.+slant),vec2(68.,.81),2.8);
        float tubeSoft = strip(hit,vec2(-55.,98.+slant),vec2(69.,1.7),13.);
        float second = strip(hit,vec2(108.,113.-hit.x*.09),vec2(43.,.55),2.6);
        float bounce = strip(hit,vec2(-83.,62.),vec2(36.,6.4),15.);
        float noise = fract(sin(dot(floor(coverUv * vec2(2203.,1289.)),
                           vec2(12.9898,78.233))) * 43758.5453);
        float wear = step(.9984,noise) * (.02 + (tubeSoft + bounce) * .08);
        float directional = step(.0,reflected.z);
        vec3 radiance = vec3(.069,.023,.091) * (.15 + grazing) +
          directional * (vec3(.93,1.07,1.29)*(tube*.82 + tubeSoft*.18 + second*.55)
                       + vec3(.83,.72,.56)*bounce*.11) +
          vec3(.95,.90,.83)*wear;
        float alpha = clamp(.26 + grazing*.28,0.,.46);
        gl_FragColor = vec4(radiance, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false
  });
  const cover = new Mesh(geometry, material);
  cover.renderOrder = 7;
  return cover;
}

export function violetFilter() {
  const canvas = pixelCanvas(1024, 542);
  const ctx = canvas.getContext('2d');
  const tint = ctx.createRadialGradient(511, 261, 49, 511, 261, 516);
  tint.addColorStop(0,'rgba(87, 9, 116, .55)');
  tint.addColorStop(.35,'rgba(72, 7, 109, .54)');
  tint.addColorStop(.67,'rgba(47, 7, 71, .42)');
  tint.addColorStop(1,'rgba(18, 3, 36, 0)');
  ctx.fillStyle = tint;
  ctx.fillRect(0,0,1024,542);
  // Three surfaces inside the display leave narrow purple reflections at its edges.
  ctx.lineWidth = 2;
  ctx.shadowBlur = 8;
  ctx.shadowColor = '#9d2bac50';
  ctx.strokeStyle = '#6b226b55';
  ctx.strokeRect(51,47,921,439);
  ctx.strokeStyle = '#3d166377';
  ctx.strokeRect(43,39,936,454);
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#832e9d31';
  ctx.strokeRect(58,54,906,424);
  ctx.shadowBlur = 0;
  const stripe = ctx.createLinearGradient(0,55,0,111);
  stripe.addColorStop(0,'rgba(117, 29, 153, 0)');
  stripe.addColorStop(.66,'rgba(150, 49, 148, .28)');
  stripe.addColorStop(1,'rgba(72, 21, 96, 0)');
  ctx.fillStyle = stripe;
  ctx.fillRect(58,55,909,56);
  ctx.fillStyle = 'rgba(25, 4, 38, .22)';
  for (let i = 0; i < 7; ++i) ctx.fillRect(52,64+i*4.7,921,.6);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const filter = new Mesh(new PlaneGeometry(111,56.3), new MeshBasicMaterial({
    map, transparent: true, depthWrite: false, toneMapped: false
  }));
  filter.position.set(-1.5,57.8,5.93);
  filter.renderOrder = 1;
  return filter;
}

export function emissiveInk(map) {
  return new ShaderMaterial({
    uniforms: { ink: { value: map } },
    vertexShader: `
      varying vec2 film;
      void main() {
        film = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D ink;
      varying vec2 film;
      void main() {
        vec4 pixel = texture2D(ink, film);
        gl_FragColor = vec4(pixel.rgb * 1.51, pixel.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false
  });
}

const glyphs = {
  '0':[14,17,19,21,25,17,14], '1':[4,12,4,4,4,4,14],
  '2':[14,17,1,2,4,8,31], '3':[30,1,1,14,1,1,30],
  '4':[2,6,10,18,31,2,2], '5':[31,16,30,1,1,17,14],
  '6':[7,8,16,30,17,17,14], '7':[31,1,2,4,8,8,8],
  '8':[14,17,17,14,17,17,14], '9':[14,17,17,15,1,2,28],
  ':':[0,4,4,0,4,4,0], '-':[0,0,0,31,0,0,0],
  'C':[15,16,16,16,16,16,15], 'D':[30,17,17,17,17,17,30],
  'P':[30,17,17,30,16,16,16], 'T':[31,4,4,4,4,4,4],
  'I':[14,4,4,4,4,4,14], 'M':[17,27,21,21,17,17,17],
  'E':[31,16,16,30,16,16,31], 'V':[17,17,17,17,17,10,4],
  'O':[14,17,17,17,17,17,14], 'L':[16,16,16,16,16,16,31]
};

export function matrixText(ctx, text, x, y, pitch, color, align='left') {
  const units = text.length * 6 - 1;
  if (align === 'right') x -= pitch * units;
  if (align === 'center') x -= pitch * units / 2;
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  for (const char of text) {
    const glyph = glyphs[char];
    if (glyph) for (let row=0; row<7; row++) {
      for (let col=0; col<5; col++) if (glyph[row] & (1 << (4-col))) {
        const sx = x + (col + (6-row)*.032)*pitch;
        ctx.roundRect(sx, y + row*pitch, pitch*.76, pitch*.74, pitch*.15);
      }
    }
    x += pitch*6;
  }
  ctx.fill();
  ctx.shadowBlur = 0;
}
