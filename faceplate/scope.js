import {
  DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, UnsignedByteType
} from './vendor/renderer.js';
import { LANES, ROWS, PhosphorDrive } from './drive.js';

export const gridSurface = {width: 103.4, height: 35.1, offsetY: -7.12};

const fragment = `
  uniform sampler2D cells;
  uniform float brightness;
  uniform float ambient;
  varying vec2 uvScreen;
  varying vec2 ray;
  const vec2 geometry = vec2(${LANES}.,${ROWS}.);
  const vec3 coolLight = vec3(.025,.51,1.37);
  const vec3 warmLight = vec3(1.69,.044,.126);

  float padShape(vec2 p,vec2 halfSize,float radius,vec2 pixel) {
    vec2 bounds = abs(p) - halfSize + radius;
    float d = length(max(bounds,0.)) + min(max(bounds.x,bounds.y),0.) - radius;
    float edge = clamp(max(pixel.x,pixel.y)*.62,.013,.085);
    return 1. - smoothstep(-edge,edge,d);
  }

  float gaussian(vec2 offset,vec2 spread) {
    return exp(-dot(offset*spread,offset*spread));
  }

  void main() {
    float y=(uvScreen.y-.035)/.928;
    float depth=clamp(y,0.,1.);
    float span=mix(.973,.826,depth);
    float warp=depth * (.885+.115*depth);
    vec2 grid=vec2(((uvScreen.x-.5)/span+.5)*geometry.x,
                   (warp+min(0.,y)+max(0.,y-1.))*geometry.y);
    vec2 index=floor(grid);
    vec2 local=grid-index-.5;
    vec2 pixel=fwidth(grid);
    float inside=step(0.,index.x)*step(index.x,geometry.x-1.)*
                 step(0.,index.y)*step(index.y,geometry.y-1.);
    bool nearField = index.x >= -1. && index.x <= geometry.x &&
                     index.y >= -1. && index.y <= geometry.y;
    if (!nearField) discard;
    vec2 level=texture2D(cells,(index+.5)/geometry).rg*inside;
    vec2 cool=local-vec2(-.011,-.196);
    vec2 warm=local-vec2(.021,.196);
    float lean=clamp((index.x-8.5)*.024,-.2,.2)*(.48+.52*depth);
    cool.y+=cool.x*lean;
    warm.y+=warm.x*lean;
    float width=.325-.015*depth;
    float coolPad=padShape(cool,vec2(width,.161),.066,pixel);
    float warmPad=padShape(warm,vec2(width*.985,.157),.074,pixel);
    float gain=.91+.13*fract(sin(dot(index,vec2(31.44,77.19)))*43758.5453);
    float coarseX=fract(local.x*63.31+.17);
    float coarseY=fract(local.y*32.27);
    float dust=(sin(130.*coarseX+41.*coarseY)*sin(19.*coarseX-71.*coarseY))*.018;
    float grain=1.+dust*(1.-smoothstep(.03,.105,max(pixel.x,pixel.y)));
    float coolCore=coolPad*level.r;
    float warmCore=warmPad*level.g;
    float particulate=.96+.065*cos(7.7*local.x+2.17*local.y);
    vec3 redCore=mix(vec3(1.67,.066,.139),vec3(1.82,.166,.068),smoothstep(.64,.98,level.g));
    vec3 core = (vec3(.055,.61,1.44)*coolCore + redCore*warmCore)
                * gain*grain*particulate*brightness;
    // The emissive coating is strongest at its center. Only a small fraction
    // scatters sideways before the camera's separate halation pass.
    vec3 nearGlow=(coolLight*level.r*gaussian(cool,vec2(2.65,5.4))+
                   warmLight*level.g*gaussian(warm,vec2(2.45,5.3)))*.24;
    vec3 wide=vec3(0.);
    for(int yy=-1; yy<=1; yy++){
      for(int xx=-1; xx<=1; xx++){
        vec2 cell=index+vec2(float(xx),float(yy));
        float valid=step(0.,cell.x)*step(cell.x,geometry.x-1.)*
                    step(0.,cell.y)*step(cell.y,geometry.y-1.);
        vec2 source=texture2D(cells,(cell+.5)/geometry).rg*valid;
        vec2 offset=grid-(cell+.5);
        wide+= (coolLight*source.r+warmLight*source.g)*gaussian(offset,vec2(1.12,1.38))*.066;
      }
    }
    // A dim second-surface image slips a fraction of a pad as the viewer moves.
    vec2 reflection = vec2(.066,-.105) + ray*vec2(.21,.18);
    vec3 echo = coolLight * level.r * gaussian(cool+reflection,vec2(2.9,4.9)) +
                warmLight * level.g * gaussian(warm+reflection,vec2(3.4,5.0));
    float pad=max(coolPad,warmPad)*inside;
    vec3 substrate=(vec3(.060,.011,.114)*coolPad + vec3(.103,.012,.090)*warmPad)
                   *inside*gain*(1.-max(level.r,level.g)*.48);
    vec3 radiance=ambient*substrate+core+(nearGlow+wide+echo*.072)*brightness;
    float luminance=max(max(coolCore,warmCore),max(nearGlow.b,nearGlow.r));
    float opacity=clamp(pad*.53+luminance*.81+.12*length(wide),0.,1.);
    gl_FragColor=vec4(radiance,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPhosphor(pixels) {
  const texture = new DataTexture(pixels, LANES, ROWS, RGBAFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  const mesh = new Mesh(new PlaneGeometry(gridSurface.width,gridSurface.height), new ShaderMaterial({
    uniforms: { cells: { value: texture }, brightness: { value: 1 }, ambient: { value: 1 } },
    vertexShader: `
        varying vec2 uvScreen;
        varying vec2 ray;
        void main() {
          uvScreen=uv;
          vec4 world=modelMatrix*vec4(position,1.);
          vec3 sight=cameraPosition-world.xyz;
          ray=sight.xy/max(1.,abs(sight.z));
          gl_Position=projectionMatrix*viewMatrix*world;
        }
    `,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false
  }));
  return { mesh, texture };
}

export function paintSpectrum(ctx, pixels, x, y, w, h, gain, night) {
  const colors = ['87,196,255','254,72,116'];
  for (let row=0; row<ROWS; row++) {
    const v = (row+.5)/ROWS;
    const depth = (Math.sqrt(.885*.885+.46*v)-.885)/.23;
    const span = w*(.973-.147*depth);
    const pitch = span/LANES, height = h*.0117;
    const centerY = y+h*(.965-.928*depth);
    for (let lane=0; lane<LANES; lane++) {
      const cell = 4*(row*LANES+lane);
      const left = x+w/2+(lane-LANES/2+.178)*pitch;
      for (let layer=0; layer<2; layer++) {
        const top = centerY+(layer===0?.22:-1.28)*height;
        ctx.fillStyle = layer===0 ? (night?'#05070c':'#27203f') : (night?'#0c0609':'#351631');
        ctx.fillRect(left,top,pitch*.644,height);
        const intensity = pixels[cell+layer]/255*gain;
        if (intensity <= .006) continue;
        ctx.fillStyle = `rgba(${colors[layer]},${intensity})`;
        ctx.fillRect(left,top,pitch*.644,height);
      }
    }
  }
}

export class Scope {
  constructor(makePrimary, makeFallback) {
    this.drive = new PhosphorDrive();
    this.input = {levels: [], peaks: [], active: false};
    const pixels=this.drive.pixels;
    try {
      this.renderer=makePrimary(pixels);
    } catch {
      this.renderer=makeFallback(pixels);
      return;
    }
    this.renderer.canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      this.renderer.dispose();
      this.renderer=makeFallback(pixels);
    },{once:true});
  }
  draw(time,dt,red,ice) {
    this.drive.step(this.input,time,dt,red,ice);
    this.renderer.draw();
  }
}
