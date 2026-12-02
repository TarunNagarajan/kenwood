import {
  DataTexture, Mesh, NearestFilter, PlaneGeometry, RGBAFormat, ShaderMaterial, UnsignedByteType
} from './vendor/renderer.js';
import { LANES, ROWS, PhosphorDrive } from './drive.js';

export const gridSurface = {width: 103.4, height: 32.85, offsetY: -6.40};

// Scene-linear primary strengths, fitted at headlight step 4 through the
// smoked cover in the editable Cycles study. The driver stores both banks.
export const phosphorColors = [[.285,.963,2.31],[1.64,.144,.28]];

const fragment = `
  uniform sampler2D cells;
  uniform float brightness;
  uniform float ambient;
  varying vec2 uvScreen;
  varying vec2 ray;
  const vec2 geometry = vec2(${LANES}.,${ROWS}.);
  const vec3 coolLight = vec3(${phosphorColors[0].join(",")});
  const vec3 warmLight = vec3(${phosphorColors[1].join(",")});

  float coverage(float distance, float aa) {
    // Distances are in millimetres. Each axis gets its own pixel footprint.
    return 1.-smoothstep(-aa,aa,distance);
  }
  float faceDistance(vec2 p,vec2 halfSize,vec2 pitch) {
    const float radius=.027;
    vec2 d=(abs(p)-halfSize)*pitch+radius;
    return length(max(d,0.))+min(max(d.x,d.y),0.)-radius;
  }
  float endDistance(vec2 p,float side,float reach,float drop,float width,vec2 pitch) {
    float along=p.x*side-width;
    float u=clamp(along/max(.001,reach),0.,1.);
    return max(max(-along,along-reach)*pitch.x,(abs(p.y+drop*u)-.326)*pitch.y);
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
    if (inside==0.) discard;
    vec2 level=texture2D(cells,(index+.5)/geometry).rg;
    // Use adjacent treads to keep overlapping traces distinct. A single
    // active bank can occupy consecutive treads all the way to the base.
    if(mod(index.y,2.)>.5) level.r*=1.-level.g;
    else level.g*=1.-level.r;
    float lane=(index.x+.5)*2./geometry.x-1.;
    float side=lane<0.?1.:-1.;
    float reach=abs(lane)*.17, drop=abs(lane)*.34;
    float width=.356-.44*reach;
    vec2 pitch=vec2(103.4*span/geometry.x,32.85*.928/(geometry.y*(.885+.23*depth)));
    local.x+=side*.43*reach;
    float front=faceDistance(local,vec2(width,.326),pitch);
    float end=endDistance(local,side,reach,drop,width,pitch);
    // Differentiate the continuous grid position. Differentiating across a
    // cell boundary creates bright one-pixel seams beside isolated electrodes.
    float aa=max(.009,.53*max(pixel.x*pitch.x,pixel.y*pitch.y));
    float face=coverage(front,aa), facet=coverage(end,aa);
    float pad=max(face,facet);
    float edge=max(0.,min(front,end));
    float surface=.972+.044*fract(sin(dot(index,vec2(31.44,77.19)))*43758.5453);
    float grit=1.+.024*sin(local.x*29.+index.x*1.7)*cos(local.y*7.+index.y);
    vec3 source=coolLight*level.r+warmLight*level.g;
    float bevel=.87+.13*smoothstep(0.,.065,-min(front,end));
    vec3 core=source*max(face,.58*facet)*surface*grit*bevel;
    // Short range scatter at the printed edge and a weak back-surface echo.
    float spread=.004*exp(-edge/.14);
    vec2 secondary=local+ray*vec2(.15,.40);
    float echoDistance=faceDistance(secondary,vec2(width,.326),pitch);
    float echo=.0016*exp(-max(0.,echoDistance)/.23);
    vec3 substrate=vec3(.061,.024,.090)*surface;
    // The pad shades the substrate directly. Scattered emission also reaches
    // the viewer through the clear gaps where there is no pad coverage.
    float opacity=pad*.73;
    vec3 emission=(core+source*(spread+echo))*brightness;
    gl_FragColor=vec4(ambient*substrate*opacity+emission,opacity);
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
