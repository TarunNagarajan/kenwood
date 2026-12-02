import {
  Camera, DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat,
  Scene, ShaderMaterial, UnsignedByteType, WebGLRenderer
} from './vendor/renderer.js';
import { LANES, ROWS, PhosphorDrive } from './drive.js';

const fragment = `
  uniform sampler2D cells;
  uniform float emission;
  uniform float brightness;
  varying vec2 uvScreen;
  varying vec2 ray;
  const vec2 geometry = vec2(${LANES}.,${ROWS}.);
  const vec3 coolLight = vec3(.025,.51,1.37);
  const vec3 warmLight = vec3(1.69,.034,.139);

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
    vec2 cool=local-vec2(-.026,-.126);
    vec2 warm=local-vec2(.027,.128);
    float lean=clamp((index.x-8.5)*.024,-.2,.2)*(.48+.52*depth);
    cool.y+=cool.x*lean;
    warm.y+=warm.x*lean;
    float width=.325-.015*depth;
    float coolPad=padShape(cool,vec2(width,.176),.072,pixel);
    float warmPad=padShape(warm,vec2(width*.985,.174),.082,pixel);
    float gain=.94+.082*fract(sin(dot(index,vec2(31.44,77.19)))*43758.5453);
    float coarseX=fract(local.x*63.31+.17);
    float coarseY=fract(local.y*32.27);
    float dust=(sin(130.*coarseX+41.*coarseY)*sin(19.*coarseX-71.*coarseY))*.018;
    float grain=1.+dust*(1.-smoothstep(.03,.105,max(pixel.x,pixel.y)));
    float coolCore=coolPad*level.r;
    float warmCore=warmPad*level.g;
    vec3 core = (vec3(.055,.59,1.47)*coolCore + vec3(1.67,.086,.123)*warmCore)
                * gain*grain*brightness;
    // The emissive coating is strongest at its center. Only a small fraction
    // scatters sideways before the camera's separate halation pass.
    vec3 nearGlow=(coolLight*level.r*gaussian(cool,vec2(2.65,4.5))+
                   warmLight*level.g*gaussian(warm,vec2(2.45,4.08)))*.24;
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
    vec3 radiance=substrate+(core+(nearGlow+wide+echo*.072)*brightness)*emission;
    float luminance=max(max(coolCore,warmCore),max(nearGlow.b,nearGlow.r));
    float opacity=clamp(pad*.53+luminance*.81+.12*length(wide),0.,1.);
    gl_FragColor=vec4(radiance,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPhosphor(pixels, width, height, sceneSpace = false) {
  const texture = new DataTexture(pixels, LANES, ROWS, RGBAFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  const mesh = new Mesh(new PlaneGeometry(width,height), new ShaderMaterial({
    uniforms: {
      cells: { value: texture },
      emission: { value: sceneSpace ? 1 : .62 },
      brightness: { value: 1 }
    },
    vertexShader: sceneSpace
      ? `
        varying vec2 uvScreen;
        varying vec2 ray;
        void main() {
          uvScreen=uv;
          vec4 world=modelMatrix*vec4(position,1.);
          vec3 sight=cameraPosition-world.xyz;
          ray=sight.xy/max(1.,abs(sight.z));
          gl_Position=projectionMatrix*viewMatrix*world;
        }
      `
      : `
        varying vec2 uvScreen;
        varying vec2 ray;
        void main() {
          uvScreen=uv;
          ray=vec2(0.);
          gl_Position=vec4(position.xy,0.,1.);
        }
      `,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    toneMapped: sceneSpace
  }));
  return { mesh, texture };
}

function createWebGL(host, pixels) {
  const renderer = new WebGLRenderer({alpha:true,antialias:false});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setClearColor(0,0);
  const scene=new Scene(),camera=new Camera();
  const {mesh,texture}=createPhosphor(pixels,2,2);
  scene.add(mesh);
  host.replaceChildren(renderer.domElement);
  const resize=new ResizeObserver(()=>renderer.setSize(host.clientWidth,host.clientHeight,false));
  resize.observe(host);
  return {
    draw(){texture.needsUpdate=true;renderer.render(scene,camera);},
    dispose(){resize.disconnect();texture.dispose();mesh.geometry.dispose();mesh.material.dispose();renderer.dispose();},
    canvas:renderer.domElement
  };
}

function createCanvas(host,pixels) {
  const canvas=document.createElement('canvas');
  host.replaceChildren(canvas);
  const ctx=canvas.getContext('2d');
  const resize=new ResizeObserver(()=>{
    const ratio=Math.min(devicePixelRatio||1,2);
    canvas.width=host.clientWidth*ratio;
    canvas.height=host.clientHeight*ratio;
  });
  resize.observe(host);
  return {
    draw(){
      const w=canvas.width,h=canvas.height;
      ctx.clearRect(0,0,w,h);
      for(let row=0;row<ROWS;row++){
        const v=(row+.5)/ROWS;
        const depth=(Math.sqrt(.885*.885+.46*v)-.885)/.23;
        const width=w*(.973-.147*depth);
        const pitch=width/LANES, height=h*.0108;
        const y=h*(.965-.928*depth);
        for(let lane=0;lane<LANES;lane++){
          const i=4*(row*LANES+lane);
          const x=w/2+(lane-LANES/2+.178)*pitch;
          ctx.fillStyle='rgba(68,26,70,.36)';
          ctx.fillRect(x,y-height*.80,pitch*.644,height*1.60);
          if(pixels[i]){
            ctx.fillStyle=`rgba(100,202,255,${pixels[i]/255})`;
            ctx.fillRect(x,y-height*.02,pitch*.644,height*.83);
          }
          if(pixels[i+1]){
            ctx.fillStyle=`rgba(255,72,70,${pixels[i+1]/255})`;
            ctx.fillRect(x,y-height*.77,pitch*.644,height*.82);
          }
        }
      }
    },
    dispose(){resize.disconnect();},
    canvas
  };
}

export class Scope {
  constructor(host, displayFactory) {
    this.drive=new PhosphorDrive();
    this.pixels=this.drive.pixels;
    this.input={levels:[],peaks:[],active:false};
    try {
      this.renderer=displayFactory ? displayFactory(this.pixels) : createWebGL(host,this.pixels);
      this.renderer.canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        this.renderer.dispose();
        this.renderer=createCanvas(host,this.pixels);
      },{once:true});
    } catch {
      this.renderer=createCanvas(host,this.pixels);
    }
  }
  draw(time,dt,theme,red,ice) {
    this.drive.step(this.input,time,dt,theme,red,ice);
    this.renderer.draw();
  }
}
