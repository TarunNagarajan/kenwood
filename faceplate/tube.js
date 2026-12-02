import { CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace } from './vendor/renderer.js';
import { emissiveInk, matrixText } from './optics.js';
import { RED_PATTERNS, SCALE_HZ, WHITE_PATTERNS } from './drive.js';

export const tubeSurface = {width: 108, height: 52.8};
const {width,height} = tubeSurface;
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
      float sq(float x) { return x*x; }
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
        float ghost=exp(-sq((film.y-.155+angle.y*.091+p.x*.032)*8.))
                     *exp(-pow(abs(p.x+angle.x*.17)*2.6,4.));
        float violet=exp(-sq((film.y-.768-angle.y*.072-p.x*.033)*18.))
                     *exp(-pow(abs(p.x+angle.x*.21)*2.15,6.));
        float slit=line(film.y,.795+angle.y*.018,.008);
        float braze=(line(edge,-.012,.0018)*.60+line(edge,-.007,.0021)*.28)
                    * (.31+.50*pow(film.y,.4)+.18*sin(film.x*11.+angle.x*8.));
        float feed=smoothstep(.625,.63,film.y)*(1.-smoothstep(.768,.79,film.y));
        feed *= line(fract(film.x*76.),.51,.095) * .38 + .16;
        float topGuide=line(film.y,.822,.0018)*exp(-pow(abs(p.x)*2.18,6.));
        float wires=0.;
        for(int i=0;i<5;i++) {
          float f=float(i);
          wires+=line(film.y,.177+f*.135+angle.y*.014,.00048)
                 *exp(-pow(abs(p.x)*2.5,6.));
        }
        float register = smoothstep(.726,.738,film.y) * (1.-smoothstep(.884,.893,film.y));
        register *= 1.-smoothstep(.443,.464,abs(p.x));
        float glassSeats = exp(-abs(film.y-.921-angle.y*.012)*128.)
                         + .50*exp(-abs(film.y-.095+angle.y*.019)*99.);
        glassSeats *= exp(-pow(abs(p.x+angle.x*.20)*2.13,8.));
        vec3 black=vec3(.0018,.00145,.0035)*room;
        vec3 glass=vec3(.018,.0046,.036)*(.38+coating*.62+grain*.07);
        glass+=vec3(.106,.011,.136)*violet*.49;
        glass+=vec3(.017,.028,.059)*ghost*.57;
        glass+=vec3(.034,.011,.046)*(feed*.21+slit*.13+topGuide*.34+wires*.09)*.68;
        glass+=vec3(.071,.009,.097)*register*.84+
               vec3(.136,.031,.124)*glassSeats*.37;
        vec3 reflected = mix(black,glass*room,window)
          +vec3(.062,.026,.089)*braze*.79*room
          +vec3(.015,.011,.023)*exp(-abs(edge+.024)*46.)*.68*room;
        // Only emitted light can illuminate the inside of the tube in darkness.
        vec3 radiance=reflected+vec3(.005,.011,.021)*ghost*driveLight*window;
        gl_FragColor=vec4(radiance,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  mesh.position.set(...middle, 5.93);
  return mesh;
}

function faceGlass() {
  const mesh = new Mesh(new PlaneGeometry(width+3.25,height+3.25),new ShaderMaterial({
    uniforms: {room:{value:.68}, activity:{value:0}},
    vertexShader: `
      varying vec2 surface;
      varying vec3 ray;
      void main() {
        surface = uv;
        vec4 world = modelMatrix * vec4(position,1.);
        ray = cameraPosition-world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float room;
      uniform float activity;
      varying vec2 surface;
      varying vec3 ray;

      float seal(vec2 p) {
        vec2 q=abs(p)-vec2(.478,.455)+.043;
        return length(max(q,0.))+min(max(q.x,q.y),0.)-.043;
      }
      void main() {
        vec3 sight=normalize(ray);
        vec2 p=surface-.5;
        float shoulder=seal(p);
        if (shoulder>.016) discard;
        vec2 refraction=sight.xy*.014;
        float backBead=exp(-abs(seal(p+refraction)+.007)*296.);
        float frontBead=exp(-abs(shoulder)*225.);
        float amber=pow(clamp(.52+.64*p.x-.43*p.y,0.,1.),3.);
        float grazing=pow(1.-abs(sight.z),5.);
        float bevel=frontBead*(.36+.86*pow(clamp(.48+p.y,0.,1.),3.));
        float deposit=sin(p.x*360.+.74*sin(p.x*17.+p.y*27.));
        deposit *= (1.-smoothstep(.001,.015,fwidth(p.x)));
        float rimGlare=(bevel+backBead*.44)*(1.+deposit*.095);
        vec3 edge=mix(vec3(.14,.067,.26), vec3(.18,.092,.136),amber);
        float blackSeal=exp(-abs(shoulder+.016)*223.);
        vec3 radiance=edge*rimGlare*(room+.35*grazing);
        radiance+=vec3(.027,.036,.092)*activity*backBead;
        float alpha=clamp(.019 + blackSeal*.18 + rimGlare*.31 + grazing*.22,0.,.5);
        gl_FragColor=vec4(radiance,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent:true, depthWrite:false
  }));
  mesh.position.set(...middle,6.45);
  mesh.renderOrder=4;
  return mesh;
}

export function makeReadout() {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 684;
  const ctx = canvas.getContext('2d');
  let night = false;
  let previous = '';
  let state = {};
  let meterAt = 0;
  let meters = [0,0];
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
  function update() {
    const now=performance.now();
    const voltage = now < state.volumeUntil;
    if (now >= meterAt) {
      meterAt = now+78;
      const levels = state.active && !state.ended ? state.levels || [] : [];
      const level = (values) => {
        if (!values.length) return 0;
        const mean = values.reduce((sum,v) => sum+v*v,0)/values.length;
        return Math.round(Math.sqrt(mean)*11);
      };
      meters = [level(levels.slice(0,10)),level(levels.slice(22,32))];
    }
    const transport = state.ended ? 'STOP' : state.active ? 'PLAY' : 'PAUSE';
    const elapsed = state.clock || '0:00';
    const track = state.track || '01';
    const clockVisible = transport !== 'PAUSE' || reduced.matches || Math.floor(now/430)%2 === 0;
    const key = [night,track,elapsed,transport,clockVisible,voltage,state.volume,state.mode,state.red,state.ice,...meters].join('/');
    if (key === previous) return false;
    previous = key;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const cyan = '#48d8ef';
    const coolDim = night ? '#0d0c14' : '#38354a';
    const ghost = night ? '#12101765' : '#38234275';
    const warm = '#ee734c';
    const shades = {ghost:!night, scaleX:1.02, glow:4};
    const trackText = 'CD  –'+track;
    const trackPitch = Math.min(10.3,452/((trackText.length*6-1)*shades.scaleX));
    matrixText(ctx,trackText,85,78,trackPitch,cyan,'left',shades);
    ctx.strokeStyle = '#56c0d4';
    ctx.lineWidth = 2.7;
    ctx.beginPath();
    ctx.roundRect(578,76,244,68,5);
    ctx.stroke();
    matrixText(ctx,voltage?'LEVEL':'P-TIME',700,83,7.9,'#65cde7','center',{scaleX:.81,glow:2});
    const timer = voltage ? 'VOL-'+state.volume : clockVisible ? elapsed.replace(':',' : ') : '      ';
    const clockShades = {...shades,scaleX:.79};
    const clockPitch = Math.min(10.7,432/((timer.length*6-1)*clockShades.scaleX));
    matrixText(ctx,timer,1310,77,clockPitch,'#87dffb','right',clockShades);

    bar(73,168,1254,2,(night ? '#281a2b44' : '#72328c80'));
    bar(73,172,1254,1,(night ? '#18212936' : '#5085b548'));
    const mode = state.mode ?? 0;
    const options = [
      ['WAVE',[1,2,4,4,2,1,2]],
      ['CURTAIN',[4,4,3,3,2,3,4]],
      ['HEART',[2,4,3,1,3,4,2]],
      ['SWING',[1,3,4,2,1,3,4]],
      ['PLASMA',[3,2,3,1,4,3,2]]
    ];
    for (let i=0; i<options.length; i++) {
      const [name,pattern] = options[i];
      const x = 364+i*154;
      const selected = i === mode;
      letters(name,x,194,14,selected ? '#fa9480' : (night ? '#201221' : '#784676'),'center',1);
      pattern.forEach((pad,j)=>{
        bar(x-28+j*8.1,217-pad*2.7,5.8,2.2,selected ? '#c96069' : (night ? '#171326' : '#54398c'));
        if (pad>1) bar(x-28+j*8.1,218,5.8,1.7,selected ? '#475d9b' : (night ? '#160f1d' : '#442c66'));
      });
    }
    letters('SPECTRUM',91,193,17,'#77addf');
    letters('PCM',92,214,14,'#4db4a5');
    ['PLAY','PAUSE','STOP'].forEach((tag,i) => {
      letters(tag,1170+i*77,197,15,tag === transport ? cyan : ghost,'left');
    });
    const warmOn = state.red !== RED_PATTERNS+2;
    const coolOn = state.ice !== WHITE_PATTERNS+2;
    letters('RED',47,253,16,warmOn ? warm : coolDim,'center');
    letters('WHT',1352,253,16,coolOn ? '#76caf3' : coolDim,'center');
    letters('LOW',48,282,12,night ? '#494458' : '#807aa2','center',0);
    letters('HIGH',1352,282,12,night ? '#494458' : '#807aa2','center',0);
    for (let side=0; side<2; side++) {
      const x=side ? 1337 : 31;
      for (let i=0; i<11; i++) {
        const y = 554-i*22;
        const tone = i > 7 ? '#f66755' : i > 4 ? '#6494f4' : '#57d4d9';
        bar(x,y,31,6,i<meters[side] ? tone : i>7?(night ? '#1c101a' : '#6d2a58'):(night ? '#141120' : '#473175'));
        bar(side?x-8:x+37,y+2,4,1,night ? '#2f283a' : '#71639b');
      }
      const id=side ? state.ice : state.red;
      const count=side ? WHITE_PATTERNS : RED_PATTERNS;
      const label=id===count+2 ? 'OFF' : id===count+1 ? 'SCN' : id ? String(id) : 'AUTO';
      letters(label,x+15,589,14,side ? '#68b9d5' : '#c76f6f','center',1);
    }
    for (const hz of SCALE_HZ) {
      const low=SCALE_HZ[0], high=SCALE_HZ.at(-1);
      const x = 69+Math.log(hz/low)/Math.log(high/low)*1262;
      const label=hz<1000 ? String(hz) : (hz/1000)+'k';
      bar(x-1,630,2,7,'#71addc');
      letters(label,x,652,16,'#72bbd6','center');
    }
    for (let i=1; i<21; i++) {
      const x = 69+i*1262/21;
      bar(x,631,1,3,'#5682a17f');
    }
    return true;
  }

  return {
    canvas, update,
    setNight(enabled) { night = enabled; },
    set(next) {
      const volumeUntil = state.volume !== undefined && state.volume !== next.volume
        ? performance.now()+1450 : state.volumeUntil;
      state = {...next,volumeUntil};
    }
  };
}

export function makeTube() {
  const board = substrate();
  const envelope = faceGlass();
  const readout = makeReadout();
  const texture = new CanvasTexture(readout.canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const ink = new Mesh(new PlaneGeometry(width,height), emissiveInk(texture));
  ink.position.set(...middle, 6.14);
  ink.renderOrder = 3;
  return {
    board, ink, envelope,
    set: readout.set,
    update(intensity) {
      board.material.uniforms.driveLight.value = intensity;
      envelope.material.uniforms.activity.value = intensity;
      if (readout.update()) texture.needsUpdate = true;
    },
    setLighting({night, ambient, ink: gain}) {
      board.material.uniforms.room.value=ambient;
      envelope.material.uniforms.room.value=.68*ambient;
      ink.material.uniforms.glow.value=gain;
      readout.setNight(night);
    },
    dispose() { texture.dispose(); }
  };
}
