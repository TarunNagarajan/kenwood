import { CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace } from './vendor/renderer.js';
import { emissiveInk, matrixText } from './optics.js';

const width = 108, height = 52.8;
const middle = [-1.5, 57.8];

function substrate() {
  const mesh = new Mesh(new PlaneGeometry(width + 3.5, height + 3.5), new ShaderMaterial({
    uniforms: { room: { value: .68 }, driveLight: { value: 0 } },
    vertexShader: `
      varying vec2 film;
      varying vec3 view;
      void main() {
        film=uv;
        vec4 world=modelMatrix*vec4(position,1.);
        view=cameraPosition-world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: `
      uniform float room;
      uniform float driveLight;
      varying vec2 film;
      varying vec3 view;
      float line(float x,float y,float halfWidth) {
        float aa=max(.00025,fwidth(x)*.55);
        return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(x-y));
      }
      float roundedBox(vec2 p,vec2 halfSize,float r) {
        vec2 q=abs(p)-halfSize+r;
        return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
      }
      void main() {
        vec2 angle=view.xy/max(1.,view.z);
        vec2 p=film-.5;
        float edge=roundedBox(p,vec2(.486,.466),.035);
        float window=1.-smoothstep(-.006,.002,edge);
        float coating=exp(-dot(p*vec2(2.52,2.3),p*vec2(2.52,2.3)));
        float grain=fract(sin(dot(floor(film*vec2(1409.,809.)),vec2(91.7,22.3)))*43758.5453);
        float ghost=exp(-pow((film.y-.155+angle.y*.091+p.x*.032)*8.,2.))
                     *exp(-pow((p.x+angle.x*.17)*2.6,4.));
        float violet=exp(-pow((film.y-.768-angle.y*.072-p.x*.033)*18.,2.))
                     *exp(-pow((p.x+angle.x*.21)*2.15,6.));
        float slit=line(film.y,.795+angle.y*.018,.008);
        float braze=(line(edge,-.012,.0018)*.60+line(edge,-.007,.0021)*.28)
                    * (.31+.50*pow(film.y,.4)+.18*sin(film.x*11.+angle.x*8.));
        float feed=smoothstep(.625,.63,film.y)*(1.-smoothstep(.768,.79,film.y));
        feed *= line(fract(film.x*76.),.51,.095) * .38 + .16;
        float topGuide=line(film.y,.822,.0018)*exp(-pow(p.x*2.18,6.));
        float wires=0.;
        for(int i=0;i<5;i++) {
          float f=float(i);
          wires+=line(film.y,.177+f*.135+angle.y*.014,.00048)
                 *exp(-pow(p.x*2.5,6.));
        }
        vec3 black=vec3(.0018,.00145,.0035);
        vec3 glass=vec3(.012,.0038,.030)*(.42+coating*.58+grain*.055);
        glass+=vec3(.043,.0084,.077)*violet*(room*.72+driveLight*.65);
        glass+=vec3(.011,.020,.054)*ghost*(.27+room*.35+driveLight*.62);
        glass+=vec3(.034,.011,.046)*(feed*.21+slit*.13+topGuide*.34+wires*.09)*room;
        vec3 radiance=mix(black,glass,window)
          +vec3(.062,.026,.089)*braze*(.22+room*.84)
          +vec3(.015,.011,.023)*exp(-abs(edge+.024)*46.)*room;
        gl_FragColor=vec4(radiance,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  mesh.position.set(...middle, 5.93);
  return mesh;
}

export function makeTube() {
  const board = substrate();
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 684;
  const ctx = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const ink = new Mesh(new PlaneGeometry(width,height), emissiveInk(texture));
  ink.position.set(...middle, 6.14);
  ink.renderOrder = 3;

  const bands = ['40','100','250','500','1k','2k','5k','16k'];
  const presets = [
    'CROSS WAVE', 'RED CURTAIN', 'HEART ATTACK', 'CYBER SWING', 'PLASMA'
  ];
  let previous = '';
  let state = {};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function letters(text,x,y,size,color,align='left',glow=2) {
    ctx.font = `600 ${size}px "Arial Narrow", "Segoe UI", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ctx.shadowColor = color;
    ctx.shadowBlur = glow;
    ctx.fillText(text,x,y);
    ctx.shadowBlur = 0;
  }
  function bar(x,y,w,h,color) {
    ctx.fillStyle = color;
    ctx.fillRect(x,y,w,h);
  }
  function update(intensity) {
    board.material.uniforms.driveLight.value = intensity;
    const voltage = performance.now() < state.volumeUntil;
    const transport = state.ended ? 'STOP' : state.active ? 'PLAY' : 'PAUSE';
    const elapsed = state.clock || '0:00';
    const track = state.track || '01';
    const clockVisible = transport !== 'PAUSE' || reduced.matches || Math.floor(performance.now()/430)%2 === 0;
    const key = [track,elapsed,transport,clockVisible,voltage,state.volume,state.mode,state.red,state.ice].join('/');
    if (key === previous) return;
    previous = key;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const cyan = '#70dff7';
    const coolDim = '#38354a';
    const ghost = '#38234275';
    const warm = '#ee734c';
    const shades = {ghost:true, scaleX:.71, glow:5};
    matrixText(ctx,'CD–'+track,85,78,10.3,cyan,'left',shades);
    matrixText(ctx,'P-TIME',555,91,6.8,'#86d5ef','left',{scaleX:.80,glow:2});
    const timer = voltage ? 'VOL-'+state.volume : clockVisible ? elapsed : '    ';
    matrixText(ctx,timer,1310,77,10.7,'#87dffb','right',shades);

    bar(117,173,1166,1,'#4384af38');
    bar(118,177,207,2,'#79c9f377');
    bar(1065,177,218,2,'#832a4297');
    letters('SPECTRUM',119,205,17,'#79ccea');
    letters('DIGITAL',269,205,13,'#4ab883');
    const mode = state.mode || presets[0];
    letters(mode,700,206,20,'#619ace','center',3);
    ['PLAY','PAUSE','STOP'].forEach((tag,i) => {
      letters(tag,1055+i*91,205,15,tag === transport ? cyan : ghost,'left');
    });
    const warmOn = state.red !== 6;
    const coolOn = state.ice !== 6;
    letters('RED',79,261,15,warmOn ? warm : coolDim,'center');
    letters('WHT',1320,261,15,coolOn ? '#76caf3' : coolDim,'center');
    for (let i=0; i<11; i++) {
      const y = 574-i*26;
      const long = i === 0 || i === 5 || i === 10;
      const tone = i > 7 ? '#a34c56' : i > 4 ? '#5269a4' : '#4b849e';
      bar(88-(long?12:7),y,long?12:7,long?2:1,tone);
      bar(1310,y,long?12:7,long?2:1,tone);
      if (long) {
        const level = ['−36','−18','0'][i/5];
        letters(level,67,y,11,'#766f91','right',0);
        letters(level,1333,y,11,'#766f91','left',0);
      }
    }
    for (let i=0; i<bands.length; i++) {
      const x = 132+i*(1136/(bands.length-1));
      bar(x-1,630,2,7,'#71addc');
      letters(bands[i],x,652,16,'#72bbd6','center');
    }
    for (let i=1; i<21; i++) {
      const x = 132+i*1136/21;
      bar(x,631,1,3,'#5682a17f');
    }
    texture.needsUpdate = true;
  }

  return {
    board, ink,
    set(next) {
      const volumeUntil = state.volume !== undefined && state.volume !== next.volume
        ? performance.now()+1450 : state.volumeUntil;
      state = {...next,volumeUntil};
    },
    update,
    setRoom(value) { board.material.uniforms.room.value=value; },
    dispose() { texture.dispose(); }
  };
}
