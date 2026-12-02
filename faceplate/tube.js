import { CanvasTexture, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace } from './vendor/renderer.js';
import { emissiveInk, matrixText, registerText } from './optics.js';
import { SCALE_HZ } from './drive.js';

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
        if (edge>.016) discard;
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
        gl_FragColor=vec4(radiance,1.-smoothstep(.001,.016,edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  }));
  mesh.material.transparent = true;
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
  function line(points,color,lineWidth=2) {
    ctx.beginPath();
    ctx.moveTo(points[0],points[1]);
    for (let i=2;i<points.length;i+=2) ctx.lineTo(points[i],points[i+1]);
    ctx.lineWidth=lineWidth;
    ctx.strokeStyle=color;
    ctx.stroke();
  }
  function disc(x,y,r,color) {
    ctx.save();
    ctx.translate(x,y);
    ctx.transform(1,0,-.32,.72,0,0);
    for (const size of [r,r*.30]) {
      ctx.beginPath(); ctx.arc(0,0,size,0,2*Math.PI);
      ctx.strokeStyle=color; ctx.lineWidth=r*.15; ctx.stroke();
    }
    for(const angle of [-2.7,-2.25,-.58,-.32,1.1,1.4]) {
      const dx=Math.cos(angle),dy=Math.sin(angle);
      line([dx*r*.48,dy*r*.48,dx*r*.92,dy*r*.92],color,r*.115);
    }
    ctx.restore();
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
    const key = [night,state.selection,track,elapsed,transport,clockVisible,voltage,state.volume,...meters].join('/');
    if (key === previous) return false;
    previous = key;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const cyan = '#79ddf3';
    if (state.selection && !voltage) {
      registerText(ctx,state.selection,59,42,4.95,cyan,1266);
    } else {
      registerText(ctx,'CD   −'+track,59,42,4.95,cyan,530);
      ctx.strokeStyle = '#7bc9de';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.roundRect(610,61,250,84,7);
      ctx.stroke();
      registerText(ctx,voltage?'LEVEL':'P-TIME',736,49,4.45,'#8fd7e8',230,'center','Arial, sans-serif');
      const timer = voltage ? 'VOL-'+state.volume : clockVisible ? elapsed.replace(':',' : ') : '';
      registerText(ctx,timer,1348,42,4.95,'#8bdcf6',437,'right');
    }

    bar(73,168,1254,2,(night ? '#281a2b44' : '#72328c80'));
    bar(73,172,1254,1,(night ? '#18212936' : '#5085b548'));
    // Fixed annunciators follow the receiver's source, disc and position masks.
    const etched = night ? '#15151f' : '#584567';
    const trace = night ? '#242431' : '#716379';
    const ice = '#71c9de';
    const warm = '#ec7059';
    letters('IN',70,196,13,etched);
    letters('IN',142,196,13,warm);
    line([86,207,102,184,123,184,111,206,86,207],etched,2.6);
    disc(177,198,15,ice);
    matrixText(ctx,'CD',208,186,3.8,ice,'left',{scaleX:1.18,glow:.9});
    for(let n=0;n<4;n++) {
      const x=735+124*n, color=state.active && !state.ended ? warm : etched;
      letters(['DISP','D.REP','D.SCN','M.RDM'][n],x+35,184,13,trace,'center',0);
      line([x,207,x+72,207,x+69,201],color,2.6);
      if(n<3) {
        ctx.fillStyle=color;
        ctx.beginPath(); ctx.moveTo(x+84,190);ctx.lineTo(x+96,196);ctx.lineTo(x+84,202);
        ctx.fill();
      }
    }
    letters('SBF',61,237,16,trace,'center',0);
    letters('SRC',54,267,17,ice,'center',.6);
    letters('TUN',61,291,14,etched,'center',0);
    letters('MD CH',68,314,14,etched,'center',0);
    line([32,284,32,363,39,363],trace);
    letters('CD',62,336,18,ice,'center',.8);
    disc(62,397,16,ice);
    line([29,428,73,428,79,417],trace);
    letters('ST',1337,191,14,trace,'center',0);
    letters('MONO',1340,219,13,etched,'center',0);
    letters('AUTO',1340,239,13,etched,'center',0);
    letters('POSI',1342,275,14,'#6387bb','center',0);
    for(let side=0;side<2;side++) {
      letters(side?'R':'F',1307,307+side*25,15,'#567693','center',0);
      for(let seat=0;seat<2;seat++) {
        const x=1321+seat*26,y=299+side*25;
        ctx.strokeStyle=etched; ctx.lineWidth=2;
        ctx.strokeRect(x,y,12,12);
        bar(x+2,y+14,8,2,trace);
      }
    }
    line([1293,317,1365,317],trace);
    line([1345,285,1345,345],trace);
    for(let side=0;side<2;side++) {
      for(let i=0;i<11;i++) {
        const y=603-i*6.8,w=10+i*2.95;
        const x=side ? 1367-w : 31;
        const tone=i>7 ? warm : ice;
        bar(x,y,w,3.05,i<meters[side]?tone:etched);
      }
    }
    ctx.beginPath();
    ctx.moveTo(1340,615);ctx.lineTo(1378,615);ctx.lineTo(1357,647);
    ctx.fillStyle=state.active && !state.ended ? '#d5784f' : etched;
    ctx.fill();
    // The frequency numbers interrupt a row of short dashes on the mask.
    const low=SCALE_HZ[0],high=SCALE_HZ.at(-1);
    let lastEnd=38;
    for (const hz of SCALE_HZ) {
      const x=83+Math.log(hz/low)/Math.log(high/low)*1234;
      const label=hz<1000 ? String(hz) : (hz/1000)+'k';
      const half=label.length*4.7+6;
      if(x-half>lastEnd+4) bar(lastEnd,637,x-half-lastEnd,1.7,'#477787');
      letters(label,x,638,15,'#79b9ca','center',.65);
      lastEnd=x+half;
    }
    bar(lastEnd,637,Math.max(0,1337-lastEnd),1.7,'#477787');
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
      // The register and analyzer sit behind the same dyed window. Match the
      // printed characters to the complete Cycles scene at headlight brightness.
      const transmission=ink.material.uniforms.transmission.value;
      if (night) transmission.set(.57,.57,.72);
      else transmission.set(1,1,1);
      readout.setNight(night);
    },
    dispose() { texture.dispose(); }
  };
}
