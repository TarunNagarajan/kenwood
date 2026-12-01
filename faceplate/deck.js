import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, CircleGeometry, Color,
  CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight,
  RepeatWrapping, RoomEnvironment, Scene, Shape, SRGBColorSpace, Vector3, WebGLRenderer
} from './vendor/renderer.js';
import { createPhosphor } from './scope.js';

const curve = (points, radius) => {
  const shape = new Shape();
  points.forEach(([x, y], index) => {
    const p = points[(index + points.length - 1) % points.length];
    const n = points[(index + 1) % points.length];
    const prev = Math.min(.4, radius / Math.hypot(x - p[0], y - p[1]));
    const next = Math.min(.4, radius / Math.hypot(x - n[0], y - n[1]));
    const start = [x + (p[0] - x) * prev, y + (p[1] - y) * prev];
    const end = [x + (n[0] - x) * next, y + (n[1] - y) * next];
    if (!index) shape.moveTo(...start); else shape.lineTo(...start);
    shape.quadraticCurveTo(x, y, ...end);
  });
  shape.closePath();
  return shape;
};
const rect = (w, h) => [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
const paint = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return canvas;
};
const colorMap = (canvas) => {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
};
const center = new Vector3(0, 49, -36);
const cameraPoint = new Vector3();

function brushedGrain() {
  const canvas = paint(512, 256);
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(canvas.width, canvas.height);
  let seed = 0x69d;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  for (let y = 0; y < canvas.height; y++) {
    let a = .8 + rnd() * .18;
    for (let x = 0; x < canvas.width; x++) {
      const i = 4 * (y * canvas.width + x);
      a += (rnd() - .5) * .016;
      const n = Math.max(0, Math.min(255, 255 * (a + rnd() * .03)));
      data.data.set([n,n,n,255], i);
    }
  }
  ctx.putImageData(data, 0, 0);
  const texture = colorMap(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  // Extruded geometry uses millimetres for its planar UVs.
  texture.repeat.set(1/70, 1/32);
  return texture;
}

export function createDeck(stage, pixels) {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  stage.prepend(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#25242a');
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .07);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();
  const camera = new PerspectiveCamera(35, 1, .5, 1800);
  const root = new Group();
  scene.add(root);
  scene.add(new HemisphereLight(0xe2e7ff, 0x47404b, 1.25));
  function light(color, strength, position) {
    const key = new DirectionalLight(color, strength);
    key.position.set(...position);
    scene.add(key);
  }
  light(0xffebd5, 3.3, [-150, 180, 125]);
  light(0xaed6ff, 1.5, [180, 95, -90]);
  const warm = new PointLight(0xff243c, 9400, 340, 2);
  warm.position.set(-119, 32, 55);
  scene.add(warm);

  const material = (color, metalness, roughness, extra = {}) => new MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const grain = brushedGrain();
  const aluminum = material('#bfc1be', .92, .32, { map: grain, envMapIntensity: 1.32 });
  const zinc = material('#8d8b82', .75, .59, { map: grain });
  const edge = material('#575e62', .84, .33);
  const china = material('#131318', .36, .40);
  const keyPlastic = material('#17191a', .2, .29);
  const blackout = material('#050508', 0, .86);
  const graphite = material('#101015', .25, .32);
  const glassBase = new MeshPhysicalMaterial({
    color: '#170d26', metalness: .25, roughness: .21, clearcoat: 1,
    clearcoatRoughness: .13, envMapIntensity: .6
  });
  const blue = material('#043fbe', .15, .34, { emissive: '#063de1', emissiveIntensity: 1.5 });
  const red = material('#b92427', .15, .38, { emissive: '#ff3648', emissiveIntensity: 1.15 });
  const green = material('#52a944', .02, .38, { emissive: '#6eff51', emissiveIntensity: 1.9 });

  function place(geometry, mat, x, y, z, parent = root) {
    const mesh = new Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const box = (w, h, d, mat, x, y, z, parent) => place(new BoxGeometry(w, h, d), mat, x, y, z, parent);
  function relief(points, mat, x, y, z, depth, bevel = .55, radius = 2, parent) {
    const geometry = new ExtrudeGeometry(curve(points, radius), {
      depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel,
      bevelSegments: 3, steps: 1, curveSegments: 9
    });
    return place(geometry, mat, x, y, z, parent);
  }
  const pad = (w, h, mat, x, y, z, d, b = .6, r = 2, parent) => relief(rect(w,h), mat, x,y,z,d,b,r,parent);
  function text(txt, w, h, x, y, z, opts = {}) {
    const canvas = paint(768, 144);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = opts.color ?? '#ded9c2';
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight ?? 600} 106px ${opts.font ?? 'Arial'}`;
    ctx.fillText(txt, 384, 76, 740);
    const stencil = new MeshBasicMaterial({ map: colorMap(canvas), transparent: true, depthWrite: false, toneMapped: false });
    return place(new PlaneGeometry(w, h), stencil, x, y, z, opts.parent);
  }

  // Bent, plated steel and trim seams. The front is at z=0 and the back at z=-149.
  pad(175.6, 97.6, zinc, 0,49.4,-149,144, .9, 3.4);
  pad(176, 98, aluminum, 0,49.4,-6,5,.95,4);
  pad(170.4, 92.4, blackout, 0,49.4,-1.1,1,.6,4);
  for (const side of [-1,1]) {
    for (const z of [-12,-143]) box(.6, 92.5, .55, graphite, side * 88,49.3,z);
    for (const z of [-33,-55,-100,-125]) {
      const socket = place(new CylinderGeometry(2.4, 2.4, .45, 22), edge, side*88.4, 51,z);
      socket.rotation.z = Math.PI/2;
      box(.12,2.6,.45,blackout,side*88.68,51,z);
      box(.12,.45,2.6,blackout,side*88.7,51,z);
    }
    for (let i = 0; i < 9; i++) {
      box(.35, 1.1, 12, graphite, side*88.1, 74-i*3.1, -91);
    }
    for (let i = 0; i < 3; i++) {
      box(.43,1.25,20,edge,side*88.2,17 + 5*i,-39);
    }
  }
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 13; col++) {
      const x = -59 + col*9.9;
      box(5,.16,2.6,blackout,x,98.55,-65-row*7.5);
      box(5,.16,.35,edge,x,98.62,-63.7-row*7.5);
    }
  }
  for (const x of [-79,79]) {
    for (const z of [-22,-137]) {
      place(new CylinderGeometry(2.1,2.1,.44,18), edge, x,98.7,z);
      box(2.1,.12,.42,blackout,x,98.96,z);
      box(.42,.12,2.1,blackout,x,98.98,z);
    }
  }
  const tag = pad(32, 10, material('#b7a468',.11,.66), -22, 0,0,.03,.1,1);
  tag.rotation.x = -Math.PI/2;
  tag.position.set(-29,98.8,-35);

  // Upper door, separate lower key deck, and the asymmetric silver brackets.
  const upper = [[-84,23],[-86,56],[-84,94],[-81,97],[82,97],[85,93],[86,39],[82,24],[77,22],[-74,22]];
  relief(upper, china,0,0,-.2,3.3,1.1,4);
  relief([[-86,23],[-88,43],[-87,84],[-85,96],[-80,97],[-82,84],[-82,64],[-79,38],[-78,24]],aluminum,0,0,1,3.1,.65,3.2);
  relief([[80,22],[85,38],[86,62],[84,86],[84,93],[79,97],[86,97],[88,90],[88,23]],aluminum,0,0,1.1,3.2,.75,2.3);
  const lens = [[-73,27],[-77,39],[-78,66],[-68,89],[-62,91],[68,91],[71,86],[69,69],[65,45],[58,27]];
  relief(lens, blackout,0,0,2.9,1.3,1.3,5);
  relief(lens,glassBase,0,0,4.4,.8,.8,5);
  relief([[-82,1],[-86,5],[-88,19],[-83,22],[83,22],[88,18],[88,4],[84,1]],aluminum,0,0,-.5,3.25,.75,4);
  relief([[-77,2],[-84,10],[-84,21],[82,21],[79,13],[73,2]],graphite,0,0,2.70,1.5,.8,3);
  pad(82,7.1,blackout,-22,16.45,4.0,.65,.6,2);
  pad(75,1.0,edge,-22,14.05,4.80,.12,.14,.4);
  pad(1.1,4.6,green,-60.8,16.5,4.8,.38,.18,.3);
  pad(.7,4.0,green,16.8,16.5,4.8,.36,.15,.3);
  text('KENWOOD', 30, 5.2, -1, 94.2, 4.63, { weight: 650 });
  text('DIGITAL SIGNAL PROCESSOR', 27, 2.2, 48.5, 94.7, 4.62, { weight: 550 });
  text('DSP', 12.6, 3.35, 72.8, 94.6, 4.63, { italic: true, weight: 900 });
  text('DPX-990MD', 29, 4.5, 42.8, 25.9, 5.02, { italic: true, font: 'Georgia' });
  text('DIGITAL ANTI SHOCK CIRCUIT', 47, 1.8, -23, 16.2, 5.40, { color: '#62645a', weight: 500 });
  text('MiniDisc', 10.5,3.1, -74, 54,5.23,{ weight: 800, font: 'Georgia' });
  text('PWR  OFF', 12,2.25, 65.5,83.7,5,{ color:'#b1ae9c' });
  text('CLK  ADJ', 11,2.15, 64.5,75.5,5,{ color:'#b1ae9c' });
  text('AUDIO',8,2,-72.5,36,5,{ color:'#b7ae91' });
  text('NAME  SET',12,2,-61.8,84.75,5,{ color:'#b1ae9c' });

  const hits = [];
  const layer = stage.querySelector('.hit-layer');
  function key({ x,y,w,h,label,command,mode,ink,mat=keyPlastic,points=rect(w,h),z=4.3,d=1.5, angle=0 }) {
    const group = new Group(); group.position.set(x,y,z); group.rotation.z=angle;
    root.add(group);
    relief(points,blackout,0,-.15,-.18,.42,.85,2.6,group);
    relief(points,mat,0,0,.32,d,.6,1.48,group);
    text(label,w*.80,Math.min(2.64,h*.55),0,0,d+1.02,{ color: ink ?? '#c9cf9e', weight: 850, parent: group });
    const hit = document.createElement('button');
    if (command) hit.dataset.command=command;
    if (typeof mode === 'number') hit.dataset.mode=mode;
    hit.dataset.key=label;
    hit.setAttribute('aria-label', { files:'Open audio files', folder:'Open album folder', pause:'Play or pause', previous:'Previous track', next:'Next track', mode:'Cycle display patterns', ice:'Cycle ice layer', red:'Cycle red layer', queue:'Show play queue', demo:'Play demo', louder:'Increase volume', quieter:'Reduce volume' }[command] || label);
    hit.title=hit.getAttribute('aria-label');
    layer.append(hit);
    hits.push({hit, group, w, h, z});
    const press = () => { group.position.z=z-.7; };
    const release = () => { group.position.z=z; };
    hit.addEventListener('pointerdown',press);
    ['pointerup','pointercancel','pointerleave','blur'].forEach(e=>hit.addEventListener(e,release));
    return group;
  }
  key({x:-79,y:87,w:9.4,h:4.5,label:'DSP', command:'ice',angle:-.09});
  key({x:-79.4,y:79,w:8.8,h:4.2,label:'SBF', command:'red',angle:-.08});
  key({x:-78,y:58.3,w:10,h:19,points:[[-3.9,-9.3],[3.9,-8.8],[4.8,7.3],[1.3,9.7],[-4.9,7.7],[-5.8,1.4]],label:'OPEN',command:'folder',mat:aluminum,ink:'#283130',z:5.1,d:1.65});
  key({x:-77.5,y:30.4,w:4.8,h:5.4,label:'EQ',command:'mode',angle:.18});
  key({x:77,y:84,w:9.2,h:5,label:'SRC',command:'files',ink:'#79c7ec',angle:.08});
  key({x:75.5,y:75.4,w:8.6,h:4.5,label:'TI',command:'queue',angle:.11});
  const wedge = [[-6,-3.1],[5.6,-3.1],[5.5,2.3],[2.8,3.4],[-5.9,.5]];
  key({x:75,y:65.3,w:12,h:6.5,label:'▲',command:'louder',mat:aluminum,points:wedge,ink:'#efffc6',z:4.9,d:1.75});
  key({x:74.2,y:54.7,w:12,h:6.2,label:'▼',command:'quieter',mat:aluminum,points:wedge,ink:'#ecebb1',z:5.1,d:1.75,angle:-.18});
  key({x:70.5,y:37,w:6.4,h:4.7,label:'FNC',command:'demo',angle:.14});
  key({x:69.6,y:28.5,w:6.3,h:4.8,label:'DISP',command:'mode',angle:.15});
  ['1 SCN','2 RDM','3 REP','4 D.SCN','5 M.RDM','6 SCAN'].forEach((label,i)=>key({x:-58+i*13.17,y:5.2,w:10.9,h:4.35,label,mode:i,z:4.9,d:.8,angle:-.045}));
  relief([[-23,-10],[-17,1],[-9,8],[8,8],[16,2],[22,-10]],edge,53,11,4.03,1.2,.67,3);
  relief([[-21,-9],[-16,1],[-7,7],[8,7],[15,1],[20,-9]],keyPlastic,53,11,5.12,.88,.65,2.6);
  key({x:53,y:15.9,w:24,h:7.4,label:'AUD',command:'pause',mat:blue,
    points:[[-13,3.2],[13,3.2],[10,-.7],[4.7,-3.1],[-4.8,-3.1],[-10,-.8]],ink:'#7ac9ff',z:5.92,d:1.45});
  key({x:42.7,y:7.1,w:9,h:4.55,label:'|◀',command:'previous',angle:-.48,z:5.88});
  key({x:53.2,y:4.7,w:8.4,h:4.1,label:'▶Ⅱ',command:'pause',z:5.92});
  key({x:63,y:7.3,w:8.4,h:4.3,label:'▶|',command:'next',angle:.48,z:5.88});
  key({x:79.8,y:13.6,w:9,h:4.9,label:'AM–',command:'back',mat:aluminum,ink:'#2c312f',angle:-.19,z:5.2,d:.8});
  key({x:80,y:5.9,w:9,h:4.6,label:'FM+',command:'forward',mat:aluminum,ink:'#2c312f',angle:-.22,z:5.4,d:.81});
  place(new CylinderGeometry(2.05, 2.05, .55, 28), blue, 31.9,4.7,6.4).rotation.x=Math.PI/2;
  pad(.9,1.85,red,-81.3,7,5.65,.25,.15,.2);

  const { mesh: phosphor, texture: phosphorData } = createPhosphor(pixels, 103, 39.5, true);
  phosphor.position.set(-2.8,49.6,6.03);
  phosphor.renderOrder=2;
  root.add(phosphor);
  const readout = paint(1400, 640), ctx=readout.getContext('2d');
  const displayTexture=colorMap(readout);
  const print=place(new PlaneGeometry(111,50.75), new MeshBasicMaterial({
    map:displayTexture, transparent:true,depthWrite:false,toneMapped:false
  }), -2.6,57.3,6.11);
  print.renderOrder=3;
  const shade = paint(640,480);
  const shading=shade.getContext('2d');
  shading.save();
  shading.translate(365,152); shading.rotate(-.38);
  const glare=shading.createRadialGradient(0,0,1,0,0,242);
  glare.addColorStop(0,'rgba(197,170,230,.23)');
  glare.addColorStop(.33,'rgba(133,100,178,.12)');
  glare.addColorStop(1,'rgba(84,48,119,0)');
  shading.scale(1.55,.41); shading.fillStyle=glare; shading.fillRect(-270,-270,540,540); shading.restore();
  const lensOverlay=place(new PlaneGeometry(125,59),new MeshBasicMaterial({
    map:colorMap(shade), transparent:true, depthWrite:false,toneMapped:false
  }),-3,57.6,6.18);
  lensOverlay.renderOrder=4;

  const floor = place(new PlaneGeometry(2500,2500), material('#37343c',0,.86),0,-1.4,-15,scene);
  floor.rotation.x=-Math.PI/2;
  const contact=paint(512,384), contactCtx=contact.getContext('2d');
  contactCtx.translate(256,192); contactCtx.scale(1,.75);
  const shadow=contactCtx.createRadialGradient(0,0,40,0,0,220);
  shadow.addColorStop(0, 'rgba(0,0,0,.97)'); shadow.addColorStop(.55,'rgba(0,0,0,.84)'); shadow.addColorStop(1,'rgba(0,0,0,0)');
  contactCtx.fillStyle=shadow; contactCtx.fillRect(-256,-256,512,512);
  const shadowPlane=place(new PlaneGeometry(310,263),new MeshBasicMaterial({map:colorMap(contact),transparent:true,depthWrite:false}),0,-1.28,-68,scene);
  shadowPlane.rotation.x=-Math.PI/2;

  let yaw=.145, tilt=.127, distance=330, drag=null, front=false, changed=true;
  const vector = new Vector3();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const resize=new ResizeObserver(()=>{
    camera.aspect=stage.clientWidth/Math.max(1,stage.clientHeight);
    camera.updateProjectionMatrix(); renderer.setSize(stage.clientWidth,stage.clientHeight,false); changed=true;
  });
  resize.observe(stage);
  stage.addEventListener('pointerdown',(e)=>{
    if (e.target.closest('button')) return;
    drag={x:e.clientX,y:e.clientY,yaw,tilt};
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('orbiting');
  });
  stage.addEventListener('pointermove',(e)=>{
    if (!drag) return;
    yaw=Math.max(-.95,Math.min(.95,drag.yaw+(e.clientX-drag.x)*.0055));
    tilt=Math.max(.015,Math.min(.78,drag.tilt+(e.clientY-drag.y)*.004));
    changed=true;
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(e=>stage.addEventListener(e,()=>{drag=null;stage.classList.remove('orbiting');}));
  const project=(x,y,z)=>vector.set(x,y,z).project(camera);
  let previousReadout='', state={};
  function syncReadout() {
    const now = performance.now();
    const band=['40','100','250','500','1k','2k','5k','16k'];
    const vol=now<(state.volumeUntil||0);
    const displayed=state.ended?'STOP':state.active?'PLAY':'PAUSE';
    const codes=[state.track,state.clock,displayed,vol?state.volume:'',state.ice,state.red,state.mode,state.title,
      state.active?'solid':reduced.matches||Math.floor(now/430)%2===0?'on':'off'];
    const value = codes.join('|');
    if (value===previousReadout) return;
    previousReadout=value;
    ctx.clearRect(0,0,1400,640);
    function letters(str,x,y,size,col,align='left',blur=11) {
      ctx.font=`600 ${size}px Consolas, monospace`;ctx.textAlign=align;ctx.textBaseline='middle';
      ctx.fillStyle=col;ctx.shadowColor=col;ctx.shadowBlur=blur;
      ctx.fillText(str,x,y);ctx.shadowBlur=0;
    }
    letters('CD – '+(state.track||'01'),54,110,86,'#a0e8ff');
    if (vol) letters('VOL '+state.volume,1337,110,83,'#99e6ff','right',18);
    else if (codes.at(-1)!=='off') letters(state.clock||'0:00',1337,110,88,'#9be2ff','right',19);
    ctx.strokeStyle='#71b7db';ctx.lineWidth=3;ctx.strokeRect(592,78,216,64);
    letters(vol?'LEVEL':'P–TIME',700,111,47,'#80c9ef','center',8);
    letters('SPEANA',60,211,24,'#ff6d41');
    letters(state.mode||'CROSS WAVE',700,212,22,'#5b89dc','center',6);
    letters(displayed,1337,211,24,'#74cdff','right');
    ['DSP','SRC','PCM'].forEach((t,i)=>letters(t,22,266+i*41,22,i===1?'#ff6c41':'#44bddd'));
    ['D','L','R'].forEach((t,i)=>letters(t,1362,266+i*41,22,i===0?'#ff6c41':'#44bddd','center'));
    for (let i=0;i<band.length;i++) {
      const x=53+i*184.85;
      ctx.fillStyle='#429ec6';ctx.fillRect(x-3,593,6,8);
      letters(band[i],x,616,20,'#80dbef','center',4);
    }
    displayTexture.needsUpdate=true;
  }
  function frameCamera() {
    if (!changed) return;
    const fit=Math.max(1,1.55/camera.aspect);
    const spread=distance*fit;
    cameraPoint.set(Math.sin(yaw)*spread, Math.sin(tilt)*spread, Math.cos(yaw)*Math.cos(tilt)*spread);
    camera.position.copy(center).add(cameraPoint);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const width=stage.clientWidth,height=stage.clientHeight;
    for (const {hit,group,w,h,z} of hits) {
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      for (const sx of [-1,1]) for (const sy of [-1,1]) {
        const alongX=sx*w/2, alongY=sy*h/2;
        const c=Math.cos(group.rotation.z),s=Math.sin(group.rotation.z);
        const p=project(group.position.x+alongX*c-alongY*s,group.position.y+alongX*s+alongY*c,z+2);
        const px=(p.x/2+.5)*width,py=(.5-p.y/2)*height;
        minX=Math.min(minX,px);minY=Math.min(minY,py);maxX=Math.max(maxX,px);maxY=Math.max(maxY,py);
      }
      Object.assign(hit.style,{left:minX+'px',top:minY+'px',width:(maxX-minX)+'px',height:(maxY-minY)+'px'});
    }
    changed=false;
  }
  function onLost(event) { event.preventDefault(); document.body.classList.remove('physical'); }
  renderer.domElement.addEventListener('webglcontextlost',onLost,{once:true});
  document.body.classList.add('physical');
  return {
    canvas:renderer.domElement,
    toggleView() {
      front=!front; yaw=front?0:.145; tilt=front?.018:.127; changed=true;
      return front;
    },
    set(stateUpdate) {
      const volumeUntil = state.volume !== undefined && state.volume !== stateUpdate.volume ? performance.now()+1450 : state.volumeUntil;
      state={...stateUpdate,volumeUntil};
    },
    draw() {
      frameCamera();
      syncReadout();
      phosphorData.needsUpdate=true;
      renderer.render(scene,camera);
    },
    dispose() { document.body.classList.remove('physical'); resize.disconnect(); environment.dispose(); renderer.dispose(); }
  };
}
