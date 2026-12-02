import {
  DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, UnsignedByteType
} from './vendor/renderer.js';
import { LANES, ROWS, PhosphorDrive } from './drive.js';

export const gridSurface = {width: 103.4, height: 32.85, offsetY: -6.40};

const fragment = `
  uniform sampler2D cells;
  uniform float brightness;
  uniform float ambient;
  varying vec2 uvScreen;
  varying vec2 ray;
  const vec2 geometry = vec2(${LANES}.,${ROWS}.);
  const vec3 coolLight = vec3(.12,.70,1.19);
  const vec3 warmLight = vec3(1.56,.070,.075);

  float padShape(vec2 p,vec2 halfSize,float radius,vec2 pixel) {
    vec2 bounds = abs(p) - halfSize + radius;
    float d = length(max(bounds,0.)) + min(max(bounds.x,bounds.y),0.) - radius;
    float edge = clamp(max(pixel.x,pixel.y)*.62,.013,.085);
    return 1. - smoothstep(-edge,edge,d);
  }

  float foldedEnd(vec2 p, float halfWidth, float height, float side, float reach, float drop) {
    float along = p.x*side-halfWidth;
    float u = clamp(along/max(.001,reach),0.,1.);
    float edge = max(max(-along,along-reach),abs(p.y+drop*u)-height);
    float aa = clamp(fwidth(edge)*.58,.008,.095);
    return (1.-smoothstep(-aa,aa,edge))*smoothstep(.003,.04,reach);
  }

  float gaussian(vec2 offset,vec2 spread) {
    return exp(-dot(offset*spread,offset*spread));
  }

  void main() {
    float y=(uvScreen.y-.035)/.928;
    float depth=clamp(y,0.,1.);
    float span=mix(.981,.803,depth);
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
    // Kenwood's pattern drawings show a horizontal tread and a short inward
    // facet on each electrode. The facet changes handedness across the centre.
    float lane=(index.x+.5)*2./geometry.x-1.;
    float side=lane<0.?1.:-1.;
    float reach=abs(lane)*(.158-.018*depth);
    float drop=abs(lane)*.32;
    float width=.323-.44*reach-.016*depth;
    cool.x+=side*.41*reach;
    warm.x+=side*.41*reach;
    float coolFace=padShape(cool,vec2(width,.161),.028,pixel);
    float warmFace=padShape(warm,vec2(width*.985,.157),.035,pixel);
    float coolEnd=foldedEnd(cool,width,.157,side,reach,drop);
    float warmEnd=foldedEnd(warm,width*.985,.153,side,reach,drop);
    float coolPad=max(coolFace,coolEnd);
    float warmPad=max(warmFace,warmEnd);
    float gain=.91+.13*fract(sin(dot(index,vec2(31.44,77.19)))*43758.5453);
    // The coating has a sloping border. Its brightest part lies just inside
    // the pad, with a slight horizontal variation anchored to the electrode.
    float coolCrown=gaussian(cool-vec2(-.025,.013),vec2(2.65,5.0));
    float warmCrown=gaussian(warm-vec2(-.025,.013),vec2(2.65,5.0));
    float tooth=1.+.025*cos(local.x*22.+index.x*2.1)*cos(local.y*11.+index.y);
    float coolCore=max(coolFace,.54*coolEnd)*level.r;
    float warmCore=max(warmFace,.58*warmEnd)*level.g;
    vec3 core = (coolLight*coolCore*(.63+.49*coolCrown) +
                 warmLight*warmCore*(.62+.50*warmCrown))*gain*tooth*brightness;
    vec3 nearGlow=(coolLight*level.r*gaussian(cool,vec2(3.25,5.8))+
                   warmLight*level.g*gaussian(warm,vec2(3.25,5.8)))*.14;
    vec3 wide=vec3(0.);
    for(int yy=-1; yy<=1; yy++){
      for(int xx=-1; xx<=1; xx++){
        vec2 cell=index+vec2(float(xx),float(yy));
        float valid=step(0.,cell.x)*step(cell.x,geometry.x-1.)*
                    step(0.,cell.y)*step(cell.y,geometry.y-1.);
        vec2 source=texture2D(cells,(cell+.5)/geometry).rg*valid;
        vec2 offset=grid-(cell+.5);
        wide+= (coolLight*source.r+warmLight*source.g)*gaussian(offset,vec2(1.12,1.38))*.021;
      }
    }
    // A dim second-surface image slips a fraction of a pad as the viewer moves.
    vec2 reflection = vec2(.066,-.105) + ray*vec2(.21,.18);
    vec3 echo = coolLight * level.r * gaussian(cool+reflection,vec2(2.9,4.9)) +
                warmLight * level.g * gaussian(warm+reflection,vec2(3.4,5.0));
    float pad=max(coolPad,warmPad)*inside;
    vec3 substrate=(vec3(.060,.011,.114)*coolPad + vec3(.103,.012,.090)*warmPad)
                   *inside*gain*(1.-max(level.r,level.g)*.48);
    // The pad shades the substrate directly. Scattered emission also reaches
    // the viewer through the clear gaps where there is no pad coverage.
    float coverage=pad*.73;
    vec3 emission=core+(nearGlow+wide+echo*.029)*brightness;
    gl_FragColor=vec4(ambient*substrate*coverage+emission,coverage);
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
    transparent: true, premultipliedAlpha: true,
    depthWrite: false
  }));
  return { mesh, texture };
}

// Cache a small emission image per lane and colour. Its transparent surround
// lets the glow add to neighbouring cells without blurring the sharp face.
function flatElectrode(lane, warm, gain) {
  const canvas=document.createElement('canvas');
  canvas.width=88; canvas.height=56;
  const ctx=canvas.getContext('2d'), bitmap=ctx.createImageData(canvas.width,canvas.height);
  const position=(lane+.5)*2/LANES-1;
  const reach=Math.abs(position)*.15, drop=Math.abs(position)*.32;
  const side=position<0 ? 1 : -1;
  const width=.315-.44*reach;
  const rgb=warm ? [1.56,.070,.075] : [.12,.70,1.19];
  function encode(v) {
    const over=Math.max(0,v-.46);
    const light=Math.min(.46,v)+.54*over/(.54+over);
    return 255*(light<=.0031308 ? light*12.92 : 1.055*light**(1/2.4)-.055);
  }
  for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++) {
    const u=((x+.5)/canvas.width-.5)*1.58+side*.41*reach;
    const v=((y+.5)/canvas.height-.5)*1.84;
    const edge=Math.max(Math.abs(u)-width,Math.abs(v)-.16);
    const head=Math.max(0,Math.min(1,.5-edge*40));
    const at=side*u-width;
    const endY=drop*Math.max(0,Math.min(1,at/Math.max(.001,reach)));
    const endEdge=Math.max(-at,at-reach,Math.abs(v-endY)-.157);
    const end=Math.max(0,Math.min(1,.5-endEdge*39));
    const crown=Math.exp(-(((u+.025)*2.65)**2+((v+.013)*5)**2));
    const pore=1+.025*Math.cos(u*22+lane*2.1)*Math.cos(v*11);
    const core=Math.max(head,end*.55)*(.63+.49*crown)*pore;
    const halo=.14*Math.exp(-((u*3.25)**2+(v*5.8)**2))+.022*Math.exp(-((u*1.15)**2+(v*1.38)**2));
    const radiance=(core+halo)*gain;
    const offset=(y*canvas.width+x)*4;
    const values=rgb.map(c=>encode(c*radiance));
    const alpha=Math.max(...values);
    if(alpha<1) continue;
    for(let channel=0;channel<3;channel++) bitmap.data[offset+channel]=255*values[channel]/alpha;
    bitmap.data[offset+3]=alpha;
  }
  ctx.putImageData(bitmap,0,0);
  return canvas;
}

export function createFlatSpectrum() {
  const pads=[], masks=[new Path2D(), new Path2D()];
  const {width:w,height:h,offsetY}=gridSurface;
  for(let row=0;row<ROWS;row++) {
    const depth=(Math.sqrt(.885**2+.46*(row+.5)/ROWS)-.885)/.23;
    const pitch=w*(.981-.178*depth)/LANES;
    const step=h*.928/(ROWS*(.885+.23*depth));
    const cy=-offsetY+h*(.465-.928*depth);
    for(let lane=0;lane<LANES;lane++) for(let color=0;color<2;color++) {
      const cx=(lane+.5-LANES/2+(color?.021:-.011))*pitch;
      const y=cy+(color?-.196:.196)*step;
      masks[color].roundRect(cx-.31*pitch,y-.16*step,.62*pitch,.32*step,.035*step);
      pads.push({x:cx-.79*pitch,y:y-.92*step,w:pitch*1.58,h:step*1.84,
                 channel:lane*2+color,index:4*(row*LANES+lane)+color});
    }
  }
  let lastGain=-1, sprites=[];
  return function paint(ctx,pixels,gain,night) {
    const exposure=gain*(night ? 1.43 : 1.76);
    if(exposure!==lastGain) {
      sprites=Array.from({length:LANES*2},(_,i)=>flatElectrode(i>>1,i%2,exposure));
      lastGain=exposure;
    }
    ctx.fillStyle=night?'#080911':'#27203f'; ctx.fill(masks[0]);
    ctx.fillStyle=night?'#10090e':'#351631'; ctx.fill(masks[1]);
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    for(const pad of pads) {
      const drive=pixels[pad.index]/255;
      if(!drive) continue;
      ctx.globalAlpha=drive**.53;
      ctx.drawImage(sprites[pad.channel],pad.x,pad.y,pad.w,pad.h);
    }
    ctx.restore();
  };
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
