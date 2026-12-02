import {
  Mesh, ShaderMaterial, Vector3
} from './vendor/renderer.js';
import { formedSurface } from './surface.js';

export function coatedCover(contour) {
  const geometry = formedSurface(contour, (x,y) => {
    const edge = Math.pow((x+1.6)/88,4) + Math.pow((y-58)/43,6);
    return 6.98 - .52 * Math.min(1.5,edge);
  }, {columns:64, rows:48});
  const material = new ShaderMaterial({
    uniforms: {
      roomLight: { value: 1 }, night: { value: false }, closeup: { value: 0 },
      reflection: { value: null }, photoReady: { value: false }
    },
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
      uniform float roomLight;
      uniform bool night;
      uniform float closeup;
      uniform sampler2D reflection;
      uniform bool photoReady;
      varying vec3 positionWorld;
      varying vec3 normalWorld;
      varying vec2 coverUv;

      float strip(vec2 hit, vec2 middle, vec2 halfSize, float feather) {
        vec2 p = abs(hit - middle) - halfSize;
        return 1. - smoothstep(0., feather, length(max(p,vec2(0.))));
      }
      vec3 roomRadiance(vec3 direction) {
        // Sample the same HDR room that lights the case, at the reflected angle.
        float u=atan(direction.z,direction.x)*.15915494+.5;
        float v=asin(clamp(direction.y,-1.,1.))*.31830989+.5;
        vec2 at=vec2(fract(u+.14),v);
        vec3 image=texture2D(reflection,at).rgb*.48;
        image+=texture2D(reflection,at+vec2(.0034,.0050)).rgb*.26;
        image+=texture2D(reflection,at+vec2(-.0038,-.0048)).rgb*.26;
        return image/(1.+max(image.r,max(image.g,image.b))*.68);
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
        vec2 smudge = (coverUv - vec2(.735,.74)) * vec2(26.,19.);
        float print = exp(-dot(smudge,smudge)*.36) *
          pow(.5+.5*sin(26.*length(smudge)+3.*sin(smudge.y*2.3)),12.);
        wear += print * (.007 + .018*tubeSoft);
        float directional = step(.0,reflected.z);
        vec3 radiance = vec3(.069,.023,.091) * (.15 + grazing) +
          directional * (vec3(.93,1.07,1.29)*(tube*.82 + tubeSoft*.18 + second*.55)
                       + vec3(.83,.72,.56)*bounce*.11) +
          vec3(.95,.90,.83)*wear;
        float alpha = clamp(.26 + grazing*.28,0.,.46);
        if (closeup > .5) {
          // The close-up uses a large diffused source outside the active rows.
          // Its reflected position follows the viewing ray across the curved cover.
          vec2 aperture = (positionWorld.xy - vec2(-1.5,57.8)) / vec2(55.75,28.15);
          vec2 q = abs(aperture) - vec2(.945,.918) + .07;
          float d = length(max(q,0.)) + min(max(q.x,q.y),0.) - .07;
          float glass = 1. - smoothstep(-.005,.063,d);
          if (glass < .001) discard;
          if (night) {
            // The broad, dim ambient reflection is strongest at the formed edge.
            // The dye transmits the phosphor beneath the centre of the window.
            float bevel = exp(-abs(d+.032)*64.);
            float sky = smoothstep(-.12,.74,reflected.y);
            vec3 room = mix(vec3(.016,.013,.020),vec3(.14,.17,.22),sky);
            float fresnel = .042+.63*pow(1.-facing,5.);
            vec3 edgeLight = room * (.45+bevel*1.9);
            gl_FragColor = vec4(edgeLight*roomLight,glass*(fresnel+.10+bevel*.12));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
          float source = strip(hit,vec2(-21.,118.+hit.x*.063),vec2(50.,6.),31.);
          float rake = strip(hit,vec2(132.,14.+hit.x*.091),vec2(51.,10.),47.);
          float rim = exp(-abs(d+.029)*50.) * (.62+.38*sin(aperture.x*2.17+.8));
          float glaze = exp(-pow(abs(aperture.y-.58+.085*aperture.x)*3.2,2.)) *
                        exp(-pow(abs(aperture.x+.24)*1.48,4.));
          if (photoReady) source*=.25;
          radiance = vec3(.21,.229,.30)*source*.46 + vec3(.28,.12,.13)*rake*.095
                   + vec3(.067,.025,.081)*glaze + vec3(.142,.052,.196)*rim*.31
                   + vec3(.83,.74,.93)*wear*.36;
          if (photoReady) {
            float facingReflectance=.045+.62*pow(1.-facing,5.);
            radiance+=roomRadiance(reflected)*vec3(.81,.77,1.0)*
              (facingReflectance*2.65+wear*.78);
          }
          alpha = glass * (.13 + .13*source + .15*rim + grazing*.38);
        }
        gl_FragColor = vec4(radiance*roomLight, alpha);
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

export function emissiveInk(map) {
  return new ShaderMaterial({
    uniforms: { ink: { value: map }, glow: { value: 1 }, transmission: { value: new Vector3(1,1,1) } },
    vertexShader: `
      varying vec2 film;
      void main() {
        film = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D ink;
      uniform float glow;
      uniform vec3 transmission;
      varying vec2 film;
      void main() {
        vec4 pixel = texture2D(ink, film);
        gl_FragColor = vec4(pixel.rgb * transmission * 1.51 * glow, pixel.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true, depthWrite: false
  });
}

const glyphs = {
  '0':[14,17,17,17,17,17,14], '1':[4,12,4,4,4,4,14],
  '2':[14,17,1,2,4,8,31], '3':[30,1,1,14,1,1,30],
  '4':[2,6,10,18,31,2,2], '5':[31,16,30,1,1,17,14],
  '6':[7,8,16,30,17,17,14], '7':[31,1,2,4,8,8,8],
  '8':[14,17,17,14,17,17,14], '9':[14,17,17,15,1,2,28],
  '–':[0,0,0,14,0,0,0], ':':[0,4,4,0,4,4,0], '-':[0,0,0,31,0,0,0],
  'A':[14,17,17,31,17,17,17], 'H':[17,17,17,31,17,17,17],
  'R':[30,17,17,30,20,18,17], 'S':[15,16,16,14,1,1,30],
  'W':[17,17,17,21,21,21,10],
  'a':[0,0,14,1,15,17,15], 'b':[16,16,22,25,17,17,30],
  'c':[0,0,15,16,16,16,15], 'd':[1,1,13,19,17,17,15],
  'e':[0,0,14,17,31,16,14], 'f':[6,9,8,28,8,8,8],
  'g':[0,0,15,17,15,1,14], 'i':[4,0,12,4,4,4,14],
  'k':[16,16,18,20,24,20,18], 'l':[12,4,4,4,4,4,14],
  'm':[0,0,26,21,21,21,21], 'n':[0,0,22,25,17,17,17],
  'o':[0,0,14,17,17,17,14], 'r':[0,0,22,25,16,16,16],
  's':[0,0,15,16,14,1,30], 't':[8,8,28,8,8,9,6],
  'u':[0,0,17,17,17,19,13], 'v':[0,0,17,17,17,10,4],
  'w':[0,0,17,17,21,21,10], 'y':[0,0,17,17,15,1,14],
  'C':[15,16,16,16,16,16,15], 'D':[30,17,17,17,17,17,30],
  'P':[30,17,17,30,16,16,16], 'T':[31,4,4,4,4,4,4],
  'I':[14,4,4,4,4,4,14], 'M':[17,27,21,21,17,17,17],
  'E':[31,16,16,30,16,16,31], 'V':[17,17,17,17,17,10,4],
  'O':[14,17,17,17,17,17,14], 'L':[16,16,16,16,16,16,31]
};

export function matrixText(ctx, text, x, y, pitch, color, align='left',
  { ghost = false, scaleX = 1, glow = 6 } = {}) {
  const spacing = pitch * scaleX;
  const width = (text.length * 6 - 1) * spacing;
  if (align === 'right') x -= width;
  if (align === 'center') x -= width / 2;
  const lit = new Path2D();
  const dark = new Path2D();
  for (const char of text) {
    const glyph = glyphs[char];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        const on = glyph?.[row] & (1 << (4-col));
        if (!on && !ghost) continue;
        const px = x + (col + (6-row)*.032)*spacing;
        (on ? lit : dark).roundRect(px, y + row*pitch, spacing*.79, pitch*.76, spacing*.14);
      }
    }
    x += spacing*6;
  }
  ctx.fillStyle = 'rgba(77,35,90,.32)';
  ctx.fill(dark);
  ctx.fillStyle = ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  ctx.fill(lit);
  ctx.shadowBlur = 0;
}

// The main register uses a finer matrix than the small status symbols. Sample
// letterforms on that physical grid once per glyph, preserving their serifs.
const registerGlyphs = new Map();
function sampleGlyph(char, family) {
  const key = family + char;
  if (registerGlyphs.has(key)) return registerGlyphs.get(key);
  const tile = document.createElement('canvas');
  tile.width = 29; tile.height = 26;
  const ctx = tile.getContext('2d', {willReadFrequently:true});
  ctx.fillStyle = 'white';
  ctx.font = '23px ' + family;
  ctx.fillText(char, 1, 21);
  const pixels = ctx.getImageData(0,0,29,26).data;
  const points = [];
  for (let row=0; row<26; row++) for (let col=0; col<29; col++) {
    const coverage = pixels[(row*29+col)*4+3]/255;
    if (coverage>.16) points.push([col,row,coverage]);
  }
  const glyph = {points, advance:Math.max(4,Math.ceil(ctx.measureText(char).width)+1)};
  registerGlyphs.set(key,glyph);
  return glyph;
}

export function registerText(ctx,text,x,y,pitch,color,maxWidth,align='left',family='Times New Roman, serif') {
  const glyphs = Array.from(text, char=>sampleGlyph(char,family));
  const columns = glyphs.reduce((n,g)=>n+g.advance,0);
  const step = Math.min(pitch,maxWidth/Math.max(1,columns));
  if (align==='right') x -= columns*step;
  if (align==='center') x -= columns*step*.5;
  const strong = new Path2D(), edge = new Path2D();
  for (const glyph of glyphs) {
    for (const [col,row,coverage] of glyph.points) {
      (coverage>.52 ? strong : edge).rect(x+col*step,y+row*pitch,step*.88,pitch*.86);
    }
    x += glyph.advance*step;
  }
  ctx.save();
  ctx.fillStyle = color;
  ctx.fill(strong);
  ctx.globalAlpha *= .53;
  ctx.fill(edge);
  ctx.restore();
}
