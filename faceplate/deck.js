import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, Color, CylinderGeometry,
  ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RepeatWrapping,
  Scene, Shape, SRGBColorSpace, PointLight, Vector3, WebGLRenderer
} from './vendor/renderer.js';
import { createPhosphor, gridSurface } from './scope.js';
import { makeStudio } from './studio.js';
import { finishMap, formedSurface } from './surface.js';
import { cameraImage } from './imaging.js';
import { coatedCover } from './optics.js';
import { makeTube } from './tube.js';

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
const center = new Vector3();
const cameraPoint = new Vector3();

function brushedGrain() {
  const canvas = paint(512, 256);
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(canvas.width, canvas.height);
  let seed = 0x69d;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  for (let y = 0; y < canvas.height; y++) {
    let a = .955 + rnd() * .036;
    for (let x = 0; x < canvas.width; x++) {
      const i = 4 * (y * canvas.width + x);
      a += (rnd() - .5) * .0018;
      const n = Math.max(0, Math.min(255, 255 * (a + rnd() * .015)));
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
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  stage.prepend(renderer.domElement);

  const scene = new Scene();
  let studio;
  const optics = cameraImage(renderer);
  const camera = new PerspectiveCamera(27, 1, .5, 1800);
  const root = new Group();
  scene.add(root);

  const material = (color, metalness, roughness, extra = {}) => new MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const grain = brushedGrain();
  const satin = finishMap('satin');
  const molded = finishMap('molded');
  // The edge trim is painted, cast material. Only the chassis is brushed metal.
  const aluminum = new MeshPhysicalMaterial({
    color: '#a3a2a2', metalness: .66, roughness: .41, clearcoat: .18,
    roughnessMap: satin, bumpMap: satin, bumpScale: .025,
    clearcoatRoughness: .29, envMapIntensity: .91
  });
  const milledRim = new MeshPhysicalMaterial({
    color: '#b6b3ac', metalness: .83, roughness: .25,
    clearcoat: .29, clearcoatRoughness: .26, envMapIntensity: 1.13
  });
  const zinc = material('#a4a5a1', .89, .47, { map: grain, roughnessMap: grain });
  const edge = material('#909ba0', .85, .19);
  const china = new MeshPhysicalMaterial({
    color: '#0e1015', roughness: .34, metalness: .08, clearcoat: .51,
    clearcoatRoughness: .21, envMapIntensity: .73
  });
  const keyPlastic = new MeshPhysicalMaterial({
    color: '#15171a', roughness: .44, clearcoat: .38, clearcoatRoughness: .23,
    roughnessMap: molded, bumpMap: molded, bumpScale: .018
  });
  const blackout = material('#030306', 0, .84);
  const graphite = material('#101218', .17, .37);
  const glassBase = new MeshPhysicalMaterial({
    color: '#020106', metalness: .05, roughness: .18, clearcoat: .56,
    clearcoatRoughness: .19, envMapIntensity: .16, specularIntensity: .63
  });
  const slotLip = material('#202225', .66, .24);
  const gasket = material('#000002', .04, .75);
  const ceramic = material('#a7a9a0', .32, .32);
  const smokedChrome = material('#707980', .77, .16);
  const blue = new MeshPhysicalMaterial({
    color: '#254d8f', metalness: .25, roughness: .22, clearcoat: .82, clearcoatRoughness: .14,
    emissive: '#0d5fe5', emissiveIntensity: .49
  });
  const red = material('#b92427', .15, .38, { emissive: '#ff3648', emissiveIntensity: 1.15 });
  const green = material('#52a944', .02, .38, { emissive: '#6eff51', emissiveIntensity: 1.9 });

  function place(geometry, mat, x, y, z, parent = root) {
    const mesh = new Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    if (!mat.transparent) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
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
    const lines=txt.split('\n');
    ctx.font = `${opts.italic ? 'italic ' : ''}${opts.weight ?? 600} ${lines.length>1?68:106}px ${opts.font ?? 'Arial'}`;
    if (lines.length === 1) ctx.fillText(txt,384,76,740);
    else {
      const widest = Math.max(...lines.map(line=>ctx.measureText(line).width));
      ctx.save();
      ctx.translate(384,0);
      ctx.scale((opts.stroke ? 618 : 650)/widest,1);
      lines.forEach((line,i)=>ctx.fillText(line,0,76+(i-(lines.length-1)/2)*58));
      ctx.restore();
    }
    if (opts.stroke) {
      ctx.strokeStyle=opts.color ?? '#ded9c2';ctx.lineWidth=14;
      ctx.beginPath();ctx.roundRect(20,5,728,132,18);ctx.stroke();
    }
    const stencil = new MeshBasicMaterial({ map: colorMap(canvas), transparent: true, depthWrite: false, toneMapped: false });
    return place(new PlaneGeometry(w, h), stencil, x, y, z, opts.parent);
  }

  // Bent, plated steel and trim seams. The front is at z=0 and the back at z=-149.
  pad(175.6, 95.5, zinc, 0,48.3,-149,144, .8, 3.4);
  const top = curve(rect(175.3,143.5), 2.6);
  const slots = [[-52, 12.2, 12, 3], [32, 32.1, 7, 5]];
  for (const [fromX, fromY, columns, rows] of slots) {
    for (let row=0;row<rows;row++) for (let col=0;col<columns;col++) {
      const sx=fromX+col*4.15, sy=fromY+row*4.0;
      const cutout=rect(2.1,2.9).map(([x,y])=>[x+sx,y+sy]).reverse();
      top.holes.push(curve(cutout,.3));
    }
  }
  const topPanel=place(new ExtrudeGeometry(top,{
    depth:.95, bevelSize:.23, bevelThickness:.22, bevelSegments:2, curveSegments:4
  }),zinc,0,97.96,-76);
  topPanel.rotation.x=-Math.PI/2;
  const innerLiner=box(171,.25,139,blackout,0,97.65,-76);
  innerLiner.renderOrder=-1;
  for (const sx of [-83,83]) for (let z=-19;z>=-136;z-=9.6) {
    box(1.5,.18,6.3,edge,sx,99.15,z);
  }
  box(168,.16,1.08,edge,0,99.15,-11);
  box(167,.14,.9,aluminum,0,99.20,-13.05);
  pad(176, 98, aluminum, 0,49.4,-6,5,.95,4);
  pad(170.4, 92.4, blackout, 0,49.4,-1.1,1,.6,4);
  for (const side of [-1,1]) {
    const stamped = curve(rect(134.6,91),2.2);
    const apertures = [
      [-36,26,17.5,2.1],[-37,17,14.7,1.8],[-35,9,11.3,1.8],
      [21,23,18.8,2.1],[20,16.7,18.8,2.1],[21,10.4,18.8,2.1],
      [46,-18,7.6,5.7],[-40,-20,8.7,5.1]
    ];
    for (const [z,y,w,h] of apertures) {
      const outline=rect(w,h).map(([x,v])=>[x+z,v+y]).reverse();
      stamped.holes.push(curve(outline,1.1));
    }
    const sidePlate=place(new ExtrudeGeometry(stamped,{
      depth:.66, bevelSize:.22, bevelThickness:.18, bevelSegments:2, curveSegments:7
    }),zinc,side*88.30,48.4,-77);
    sidePlate.rotation.y=side*Math.PI/2;
    const liner=box(.19,89.8,134,gasket,side*88.63,48.4,-77);
    liner.castShadow=false;
    for (const z of [-12,-143]) box(.35,93.2,.54,graphite,side*89.15,48.8,z);
    for (const z of [-28,-73,-128]) {
      const socket = place(new CylinderGeometry(2.24,2.39,.43,28),edge,side*89.41,53,z);
      socket.rotation.z = Math.PI/2;
      box(.12,2.3,.43,blackout,side*89.67,53,z);
      box(.12,.43,2.3,blackout,side*89.68,53,z);
    }
  }
  for (const x of [-76,76]) {
    for (const z of [-22,-137]) {
      place(new CylinderGeometry(2.1,2.1,.39,18), edge, x,99.34,z);
      box(2.1,.12,.42,blackout,x,99.58,z);
      box(.42,.12,2.1,blackout,x,99.59,z);
    }
  }
  const tag = pad(41,13,material('#b9ac84',.04,.77),0,0,0,.03,.09,.9);
  tag.rotation.x = -Math.PI/2;
  tag.position.set(-35,99.19,-42);
  const tagCanvas=paint(580,185), tagContext=tagCanvas.getContext('2d');
  tagContext.fillStyle='#534936';
  tagContext.font='800 39px Arial'; tagContext.fillText('KENWOOD',19,48);
  tagContext.font='700 27px Arial';tagContext.fillText('DPX-990MD  /  DC 12V',19,93);
  tagContext.font='500 20px Arial';tagContext.fillText('MD / CD DIGITAL RECEIVER',19,128);
  for (let i=0;i<70;i++){
    let bit=((i*1327)^(i<<4))&7;
    if(bit<5)tagContext.fillRect(334+i*2.5,143,bit*.44+.5,26);
  }
  const tagPrint=place(new PlaneGeometry(41,13),new MeshBasicMaterial({
    map:colorMap(tagCanvas),transparent:true,depthWrite:false,color:'#aaa593'
  }),-35,99.36,-42);
  tagPrint.rotation.x=-Math.PI/2;

  // Upper door, separate lower key deck, and the asymmetric silver brackets.
  // Tipping the upper door exposes the media bay. The lower deck stays stationary.
  pad(166,73.1,blackout,0,59.4,-.35,1.25,.66,4);
  pad(147,4.1,edge,0,74.5,1.1,.75,.49,1.5);
  pad(138,2.35,blackout,0,74.6,2.0,.25,.19,.85);
  pad(95,4.3,edge,-10,56.4,1.12,.65,.49,1.2);
  pad(88,2.7,blackout,-10,56.4,1.99,.19,.17,.8);
  text('COMPACT DISC',24,2.7,-57,82.3,2.2,{weight:800,color:'#b4af9d'});
  text('MiniDisc',17,2.6,-43,63.7,2.18,{weight:800,color:'#b4af9d'});
  pad(2.2,1.1,green,73,74.6,2.1,.17,.14,.2);
  pad(2.2,1.1,green,40,56.4,2.1,.17,.14,.2);
  const upperStart=root.children.length;
  const upper = [[-84,23],[-86,56],[-84,94],[-81,97],[82,97],[85,93],[86,39],[82,24],[77,22],[-74,22]];
  relief(upper, china,0,0,-.2,3.3,1.1,4);
  const leftTrim=[[-86,23],[-88,43],[-87,84],[-85,96],[-80,97],[-82,84],
    [-82,64],[-79,38],[-78,24]];
  const rightTrim=[[80,22],[85,38],[86,62],[84,86],[84,93],[79,97],
    [86,97],[88,90],[88,23]];
  relief(leftTrim,aluminum,0,0,1,3.1,.65,3.2);
  relief(rightTrim,aluminum,0,0,.985,3.08,.75,2.3);
  const crown=(x,y,u,v)=>4.97 + 1.58 * Math.pow(Math.sin(Math.PI*u),.78) *
    (.59 + .39*Math.sin(Math.PI*v)) + .11*(u-.5);
  for (const [outline,radius] of [[leftTrim,3.2],[rightTrim,2.3]]) {
    const formed=formedSurface(curve(outline,radius).getPoints(8),crown,{columns:16,rows:35});
    place(formed,aluminum,0,0,0);
  }
  const lens = [
    [-65,24.5],[-74,31],[-77,48],[-77.5,73],[-80,87],[-82,93],
    [82,93],[80,83],[73,72],[70,57],[67,42],[60,29],[55,24.5]
  ];
  relief(lens, gasket,0,0,2.6,1.4,.66,5);
  relief(lens,glassBase,0,0,4.41,.77,.65,4.5);
  // The bright bead and its joint are part of the top casting, flush with the black insert.
  relief([[-82.6,95.6],[-78.4,96.35],[79.8,96.35],[84.6,94.5],[83.7,93.9],
          [79.1,95.0],[-78.1,95.06],[-82.3,94.94]],
    milledRim,0,0,2.65,.86,.21,1.65);
  relief([[-87.8,92.5],[-86.6,87.6],[-84.6,87.1],[-84.9,92.6],[-85.7,95.8]],
    milledRim,0,0,2.9,.9,.45,1.05);
  relief([[86.1,95.4],[87.85,91.5],[87.92,85.6],[86.2,84.5],[85.2,86.2],[85.25,91.8]],
    milledRim,0,0,2.8,1.3,.39,1.42);
  const upperEnd=root.children.length;
  relief([[-82,1],[-86,5],[-88,19],[-83,22],[83,22],[88,18],[88,4],[84,1]],aluminum,0,0,-.5,3.25,.75,4);
  relief([[-77,2],[-84,10],[-84,21],[82,21],[79,13],[73,2]],graphite,0,0,2.70,1.5,.8,3);
  pad(86,8.6,slotLip,-22,16.45,4.12,.29,.47,2.1);
  pad(81.5,6.5,blackout,-22,16.45,4.53,.28,.25,1.3);
  pad(79.4,.88,gasket,-22,18.78,4.91,.115,.10,.35);
  pad(75,.72,slotLip,-22,13.91,4.90,.13,.13,.4);
  pad(1.1,4.6,green,-60.8,16.5,4.8,.38,.18,.3);
  pad(.7,4.0,green,16.8,16.5,4.8,.36,.15,.3);
  const decalStart=root.children.length;
  text('KENWOOD', 30, 5.0, -1, 91.1, 5.94, { weight: 650 });
  text('DIGITAL SIGNAL PROCESSOR', 27, 2.2, 48.5, 91.8, 5.92, { weight: 550 });
  text('DSP', 12.6, 3.35, 72.8, 91.75, 5.93, { italic: true, weight: 900 });
  text('DPX-990MD', 28, 4.2, 44.8, 26.8, 6.00, { italic: true, font: 'Georgia' });
  text('Mini\nDisc',6.9,6.5,-68.5,55.3,6.16,{weight:850,stroke:true});
  text('PWR  OFF', 12,2.25, 65.5,83.7,6.03,{ color:'#b1ae9c' });
  text('CLK  ADJ', 11,2.15, 64.5,75.5,6.03,{ color:'#b1ae9c' });
  text('AUDIO',8,2,-68.5,36,6.08,{ color:'#b7ae91' });
  text('AF.S\nDEMO',8.0,4.1,-67.8,77.8,6.02,{color:'#aba79a'});
  text('NAME\nSET',8.4,4.1,60.8,34.1,6.02,{color:'#b1ae9c'});
  text('SFC LEVEL',10,1.8,-5,25.8,6.02,{color:'#5a3d60'});
  text('ROOM SIZE',10,1.8,7,25.8,6.02,{color:'#5a3d60'});
  text('POSITION',10,1.65,7,24.2,6.02,{color:'#5a3d60'});
  text('KBS',5.6,1.75,-18,25.8,6.02,{color:'#5a3d60'});

  const decalEnd=root.children.length;
  text('DIGITAL ANTI SHOCK CIRCUIT',47,1.8,-23,16.2,5.4,{color:'#b5b8a7',weight:650});
  text('OPEN / CLOSE',19.2,1.89,38.6,20.1,5.24,{color:'#aab0ad'});
  text('FM\nMULTI',6.7,3.2,34.1,3.7,6.29,{color:'#97a0a3'});
  text('MENU',7.8,1.9,53,9.9,6.42,{color:'#a9a8a0'});
  const doorMeshes=[...root.children.slice(upperStart,upperEnd), ...root.children.slice(decalStart,decalEnd)];
  const hits = [];
  const layer = stage.querySelector('.hit-layer');
  function key({ x,y,w,h,label,command,mode,ink,mat=keyPlastic,points=rect(w,h),z=5.61,d=.77, angle=0 }) {
    const group = new Group(); group.position.set(x,y,z); group.rotation.z=angle;
    root.add(group);
    relief(points,gasket,0,-.15,-.18,.28,.82,2.6,group);
    const keyCap=relief(points,mat,0,0,.15,d,.43,1.48,group);
    keyCap.receiveShadow=false;
    text(label,w*.80,Math.min(2.64,h*.55),0,0,d+.635,{ color: ink ?? '#c9cf9e', weight: 850, parent: group });
    const hit = document.createElement('button');
    if (command) hit.dataset.command=command;
    if (typeof mode === 'number') hit.dataset.mode=mode;
    hit.dataset.key=label;
    hit.setAttribute('aria-label', { files:'Open audio files', folder:'Open album folder', pause:'Play or pause', previous:'Previous track', next:'Next track', mode:'Cycle display patterns', ice:'Cycle ice layer', red:'Cycle red layer', queue:'Show play queue', demo:'Play demo', louder:'Increase volume', quieter:'Reduce volume', door:'Tilt the faceplate', back:'Seek back five seconds', forward:'Seek forward five seconds' }[command] || label);
    hit.title=hit.getAttribute('aria-label');
    layer.append(hit);
    hits.push({hit, group, w, h, z});
    const press = () => { group.position.z=z-.7; };
    const release = () => { group.position.z=z; };
    hit.addEventListener('pointerdown',press);
    ['pointerup','pointercancel','pointerleave','blur'].forEach(e=>hit.addEventListener(e,release));
    return group;
  }
  const upperKeyStart=root.children.length;
  key({x:-79,y:87,w:9.4,h:4.5,label:'DSP', command:'ice',angle:-.09});
  key({x:-79.4,y:79,w:8.8,h:4.2,label:'SBF', command:'red',angle:-.08});
  key({x:-78,y:58.3,w:10,h:19,points:[[-3.9,-9.3],[3.9,-8.8],[4.8,7.3],[1.3,9.7],[-4.9,7.7],[-5.8,1.4]],label:'▲   ▼',command:'door',mat:aluminum,ink:'#283130',z:5.48,d:.95});
  key({x:-77.5,y:30.4,w:4.8,h:5.4,label:'EQ',command:'mode',angle:.18});
  key({x:77,y:84,w:9.2,h:5,label:'SRC',command:'files',ink:'#79c7ec',angle:.08});
  key({x:75.5,y:75.4,w:8.6,h:4.5,label:'TI',command:'queue',angle:.11});
  const wedge = [[-6,-3.1],[5.6,-3.1],[5.5,2.3],[2.8,3.4],[-5.9,.5]];
  key({x:75,y:65.3,w:12,h:6.5,label:'▲  ANGLE',command:'louder',mat:ceramic,points:wedge,ink:'#efffc6',z:5.38,d:.82});
  key({x:74.2,y:54.7,w:12,h:6.2,label:'▼  ANGLE',command:'quieter',mat:ceramic,points:wedge,ink:'#ecebb1',z:5.40,d:.90,angle:-.18});
  key({x:70.5,y:37,w:6.4,h:4.7,label:'FNC',command:'demo',angle:.14});
  key({x:69.6,y:28.5,w:6.3,h:4.8,label:'DISP',command:'mode',angle:.15});
  doorMeshes.push(...root.children.slice(upperKeyStart));
  const loadDisc=key({x:74,y:77.4,w:9.5,h:4.1,label:'LOAD',command:'files',z:2,d:.55});
  const loadAlbum=key({x:43,y:59.4,w:9.5,h:4.1,label:'LOAD',command:'folder',z:2,d:.55});
  for (const {hit,group} of hits) if ([loadDisc,loadAlbum].includes(group)) hit.hidden=true;
  ['1','2 SCN','3 RDM','4 REP','5 D.SCN','6 M.RDM'].forEach((label,i)=>key({x:-58+i*13.17,y:5.2,w:10.9,h:4.35,label,mode:i,z:4.9,d:.8,angle:-.045}));
  relief([[-23,-10],[-17,1],[-9,8],[8,8],[16,2],[22,-10]],smokedChrome,53,11,4.03,1.2,.67,3);
  relief([[-21,-9],[-16,1],[-7,7],[8,7],[15,1],[20,-9]],keyPlastic,53,11,5.12,.54,.56,2.6);
  key({x:53,y:15.9,w:24,h:7.4,label:'CD EJECT',command:'door',mat:blue,
    points:[[-13,3.2],[13,3.2],[10,-.7],[4.7,-3.1],[-4.8,-3.1],[-10,-.8]],ink:'#d2ecfa',z:5.90,d:1.15});
  key({x:42.7,y:7.1,w:9,h:4.55,label:'|◀',command:'previous',angle:-.48,z:5.88});
  key({x:53.2,y:4.7,w:8.4,h:4.1,label:'▶Ⅱ',command:'pause',z:5.92});
  key({x:63,y:7.3,w:8.4,h:4.3,label:'▶|',command:'next',angle:.48,z:5.88});
  key({x:79.8,y:13.6,w:9,h:4.9,label:'AM–',command:'back',mat:aluminum,ink:'#2c312f',angle:-.19,z:5.2,d:.8});
  key({x:80,y:5.9,w:9,h:4.6,label:'FM+',command:'forward',mat:aluminum,ink:'#2c312f',angle:-.22,z:5.4,d:.81});
  const multi=place(new CylinderGeometry(2.2,2.2,.36,32),smokedChrome,31.9,4.7,6.2);
  multi.rotation.x=Math.PI/2;
  const multiKey=place(new CylinderGeometry(1.75,1.75,.37,32),blue,31.9,4.7,6.50);
  multiKey.rotation.x=Math.PI/2;
  text('M',2.35,1.95,31.9,4.7,6.72,{color:'#abd6ff',weight:800});
  pad(.9,1.85,red,-81.3,7,5.65,.25,.15,.2);

  const tube = makeTube();
  const lensCover = coatedCover(curve(lens, 4.5).getPoints(9));
  const phosphorSpill = new PointLight(0x3445ff,3,22,2);
  phosphorSpill.position.set(-1.5,37.1,9.9);
  root.add(tube.board, tube.ink, tube.envelope, lensCover, phosphorSpill);
  const { mesh: phosphor, texture: phosphorData } = createPhosphor(pixels);
  phosphor.position.set(-1.5,57.8+gridSurface.offsetY,6.03);
  phosphor.renderOrder=2;
  root.add(phosphor);
  for (const item of [tube.board,tube.ink,tube.envelope,phosphor,lensCover]) item.layers.enable(1);
  doorMeshes.push(tube.board, tube.ink, tube.envelope, phosphor, lensCover, phosphorSpill);
  const hinge=new Group();
  const door=new Group();
  hinge.position.set(0,23,3.35);
  door.position.set(0,-23,-3.35);
  root.add(hinge);
  hinge.add(door);
  door.add(...doorMeshes);
  let aperture=0, open=false;
  let analyzerGain=1;

  let yaw=.106, tilt=.116, distance=343, drag=null, front=false, night=null, changed=true;
  let macro=true, viewYaw=.015, viewTilt=.047, zoom=1;
  let room;
  const screenBackground = new Color('#050408');
  function setEnvironment() {
    if (!studio && (!macro || night === false)) {
      studio = makeStudio(renderer,scene);
      room = scene.background;
    }
    studio?.setNight(night);
    scene.background = macro ? screenBackground : room;
  }
  function activeView() {
    camera.layers.set(macro?1:0);
    setEnvironment();
    lensCover.material.uniforms.closeup.value=Number(macro);
    optics.setCloseup(macro);
    document.body.classList.toggle('screen-view',macro);
    stage.setAttribute('aria-label',macro?'Fluorescent playback display':'Interactive three-dimensional receiver');
    changed=true;
  }
  activeView();
  const vector = new Vector3();
  const focus = new Vector3();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function sizeCamera() {
    const w=Math.max(1,stage.clientWidth), h=Math.max(1,stage.clientHeight);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    // The shader is evaluated per drawing-buffer pixel, including on HiDPI.
    const cap = macro ? 3.8e6 : 3.0e6;
    const ratio = Math.min(devicePixelRatio,2,Math.sqrt(cap/(w*h)));
    renderer.setDrawingBufferSize(w,h,ratio);
    optics.resize(renderer.domElement.width, renderer.domElement.height);
    changed=true;
  }
  const resize=new ResizeObserver(sizeCamera);
  resize.observe(stage);
  const controls = new AbortController();
  const {signal} = controls;
  stage.addEventListener('pointerdown',(e)=>{
    if (e.target.closest('button')) return;
    drag={x:e.clientX,y:e.clientY,yaw:macro?viewYaw:yaw,tilt:macro?viewTilt:tilt};
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('orbiting');
  },{signal});
  stage.addEventListener('pointermove',(e)=>{
    if (!drag) return;
    if (macro) {
      viewYaw=Math.max(-.19,Math.min(.19,drag.yaw+(e.clientX-drag.x)*.002));
      viewTilt=Math.max(-.10,Math.min(.18,drag.tilt+(e.clientY-drag.y)*.002));
    } else {
      yaw=Math.max(-.95,Math.min(.95,drag.yaw+(e.clientX-drag.x)*.0055));
      tilt=Math.max(.015,Math.min(.78,drag.tilt+(e.clientY-drag.y)*.004));
    }
    changed=true;
  },{signal});
  ['pointerup','pointercancel','lostpointercapture'].forEach(e=>stage.addEventListener(e,()=>{drag=null;stage.classList.remove('orbiting');},{signal}));
  stage.addEventListener('wheel',(event)=>{
    if (event.ctrlKey) return;
    event.preventDefault();
    if (macro) zoom=Math.max(.89,Math.min(1.44,zoom*Math.exp(event.deltaY*.00062)));
    else distance=Math.max(278,Math.min(469,distance * Math.exp(event.deltaY*.00062)));
    changed=true;
  },{passive:false,signal});
  const project=(item,x,y)=>item.localToWorld(vector.set(x,y,2)).project(camera);
  function frameCamera() {
    if (!changed) return;
    if (macro) {
      center.set(-1.5,57.8,5.9);
      const viewHeight=Math.max(61,117/camera.aspect);
      const spread=zoom*viewHeight/(2*Math.tan(camera.fov*Math.PI/360));
      cameraPoint.set(Math.sin(viewYaw)*spread, Math.sin(viewTilt)*spread,
        Math.cos(viewYaw)*Math.cos(viewTilt)*spread);
    } else {
      const orbit = Math.abs(Math.sin(yaw));
      center.set(0,49,-10-68*orbit);
      const fit=Math.max(1,(1.55 + .21*orbit)/camera.aspect);
      const spread=distance*fit;
      cameraPoint.set(Math.sin(yaw)*spread, Math.sin(tilt)*spread, Math.cos(yaw)*Math.cos(tilt)*spread);
    }
    camera.position.copy(center).add(cameraPoint);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    root.updateMatrixWorld(true);
    const width=stage.clientWidth,height=stage.clientHeight;
    if (!macro) for (const {hit,group,w,h} of hits) {
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      for (const sx of [-1,1]) for (const sy of [-1,1]) {
        const p=project(group,sx*w/2,sy*h/2);
        const px=(p.x/2+.5)*width,py=(.5-p.y/2)*height;
        minX=Math.min(minX,px);minY=Math.min(minY,py);maxX=Math.max(maxX,px);maxY=Math.max(maxY,py);
      }
      Object.assign(hit.style,{left:minX+'px',top:minY+'px',width:(maxX-minX)+'px',height:(maxY-minY)+'px'});
    }
    changed=false;
  }
  function onLost(event) { event.preventDefault(); document.body.classList.remove('physical','screen-view'); }
  renderer.domElement.addEventListener('webglcontextlost',onLost,{once:true});
  document.body.classList.add('physical');
  return {
    canvas:renderer.domElement,
    toggleScreen() {
      macro=!macro;
      if (macro) {
        aperture=0;
        hinge.rotation.x=0;
      }
      activeView();
      sizeCamera();
      return macro;
    },
    toggleView() {
      front=!front; yaw=front?0:.106; tilt=front?.018:.116; changed=true;
      return front;
    },
    setLighting(settings) {
      if (night !== settings.night) {
        night = settings.night;
        optics.setNight(night);
        lensCover.material.uniforms.night.value = night;
        screenBackground.set(night ? '#020304' : '#050408');
        setEnvironment();
      }
      analyzerGain = settings.analyzer;
      phosphor.material.uniforms.brightness.value = analyzerGain;
      phosphor.material.uniforms.ambient.value = settings.ambient;
      lensCover.material.uniforms.roomLight.value = settings.ambient;
      tube.setLighting(settings);
    },
    toggleDoor() {
      if (macro) return;
      open=!open;
      for (const {hit,group} of hits) {
        if ([loadDisc,loadAlbum].includes(group)) hit.hidden=!open;
        if (doorMeshes.includes(group) && hit.dataset.command!=='door') hit.hidden=open;
        if (hit.dataset.command==='door') hit.setAttribute('aria-expanded',open);
      }
    },
    set: tube.set,
    draw() {
      const angle=open&&!macro?1.02:0;
      if(Math.abs(aperture-angle)>.001) {
        aperture=reduced.matches?angle:aperture+(angle-aperture)*.16;
        hinge.rotation.x=aperture;
        studio?.refreshShadows();
        changed=true;
      }
      frameCamera();
      phosphorData.needsUpdate=true;
      let intensity=0;
      for(let i=0;i<pixels.length;i+=4) intensity+=pixels[i]+pixels[i+1]*.37;
      intensity/=255*pixels.length/4;
      intensity*=analyzerGain;
      tube.update(intensity);
      const cover = lensCover.material.uniforms;
      cover.reflection.value=studio?.reflection || null;
      cover.photoReady.value=Boolean(studio?.reflection);
      phosphorSpill.intensity=(night?9.5:3.8)*intensity;
      tube.board.getWorldPosition(focus).applyMatrix4(camera.matrixWorldInverse);
      optics.draw(scene,camera,-focus.z);
    },
    dispose() {
      document.body.classList.remove('physical','screen-view');
      resize.disconnect();
      controls.abort();
      stage.classList.remove('orbiting');
      studio?.dispose(); optics.dispose();
      tube.dispose();
      for (const texture of [grain,satin,molded,phosphorData]) texture.dispose();
      root.traverse((item)=>{
        if (!item.isMesh) return;
        item.geometry.dispose();
        item.material.map?.dispose();
        item.material.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
