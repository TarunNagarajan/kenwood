import { gridSurface } from './scope.js';
import { LANES, ROWS } from './drive.js';
import { makeReadout, tubeSurface } from './tube.js';

const {width,height} = tubeSurface;
const rimWidth = width+3.5, rimHeight=height+3.5;

function paintGlass(ctx, night) {
  const x = -rimWidth/2, y = -rimHeight/2;
  const board = ctx.createLinearGradient(0,y,0,-y);
  board.addColorStop(0,night ? '#060609' : '#25162f');
  board.addColorStop(.16,night ? '#09070d' : '#35183d');
  board.addColorStop(.28,night ? '#060609' : '#170b25');
  board.addColorStop(.47,night ? '#050609' : '#130e24');
  board.addColorStop(1,night ? '#050608' : '#120e22');
  ctx.beginPath();
  ctx.roundRect(x,y,rimWidth,rimHeight,2.6);
  ctx.fillStyle=board;
  ctx.fill();
  ctx.lineWidth=.24;
  ctx.strokeStyle=night ? '#100c14' : '#40234d';
  ctx.stroke();

  const register = ctx.createLinearGradient(0,-22,0,-14);
  register.addColorStop(0,night ? '#100b1520' : '#48245c29');
  register.addColorStop(.35,night ? '#150c1a60' : '#642674ac');
  register.addColorStop(.95,night ? '#100c142f' : '#4f175964');
  ctx.fillStyle=register;
  ctx.fillRect(-width*.474,-22,width*.948,9);
}

// Each lane has its own electrode silhouette. Rasterize it once, then use a
// lookup table to change the drive level without re-evaluating the geometry.
const stampWidth=88, stampHeight=56, stampSteps=4096;
function electrodeMask(lane) {
  const position=(lane+.5)*2/LANES-1;
  const reach=Math.abs(position)*.15, drop=Math.abs(position)*.32;
  const side=position<0 ? 1 : -1;
  const width=.315-.44*reach;
  const mask=new Uint16Array(stampWidth*stampHeight);
  for(let y=0;y<stampHeight;y++) for(let x=0;x<stampWidth;x++) {
    const u=((x+.5)/stampWidth-.5)*1.58+side*.41*reach;
    const v=((y+.5)/stampHeight-.5)*1.84;
    const edge=Math.max(Math.abs(u)-width,Math.abs(v)-.16);
    const head=Math.max(0,Math.min(1,.5-edge*40));
    const at=side*u-width;
    const endY=drop*Math.max(0,Math.min(1,at/Math.max(.001,reach)));
    const endEdge=Math.max(-at,at-reach,Math.abs(v-endY)-.157);
    const end=Math.max(0,Math.min(1,.5-endEdge*39));
    const crown=Math.exp(-(((u+.025)*2.65)**2+((v+.013)*5)**2));
    const tooth=1+.025*Math.cos(u*22+lane*2.1)*Math.cos(v*11);
    const core=Math.max(head,end*.55)*(.63+.49*crown)*tooth;
    const halo=.14*Math.exp(-((u*3.25)**2+(v*5.8)**2))+.022*Math.exp(-((u*1.15)**2+(v*1.38)**2));
    mask[y*stampWidth+x]=Math.min(stampSteps-1,Math.round((core+halo)*stampSteps/1.4));
  }
  return mask;
}

function emissionPalette(rgb,gain) {
  const bytes=new Uint8ClampedArray(stampSteps*4);
  for(let i=1;i<stampSteps;i++) {
    const radiance=i*1.4*gain/stampSteps;
    const channels=rgb.map(primary=>{
      const value=primary*radiance, over=Math.max(0,value-.46);
      const light=Math.min(.46,value)+.54*over/(.54+over);
      return 255*(light<=.0031308 ? light*12.92 : 1.055*light**(1/2.4)-.055);
    });
    const alpha=Math.max(...channels);
    for(let c=0;c<3;c++) bytes[i*4+c]=255*channels[c]/alpha;
    bytes[i*4+3]=alpha;
  }
  return new Uint32Array(bytes.buffer);
}

function electrodeStamp(mask) {
  const canvas=document.createElement('canvas');
  canvas.width=stampWidth; canvas.height=stampHeight;
  const ctx=canvas.getContext('2d'), bitmap=ctx.createImageData(stampWidth,stampHeight);
  const words=new Uint32Array(bitmap.data.buffer);
  return {
    canvas,
    recolor(palette) {
      for(let i=0;i<mask.length;i++) words[i]=palette[mask[i]];
      ctx.putImageData(bitmap,0,0);
    }
  };
}

function createFlatSpectrum() {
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
  const sprites=[];
  for(let lane=0;lane<LANES;lane++) {
    const mask=electrodeMask(lane);
    sprites.push(electrodeStamp(mask),electrodeStamp(mask));
  }
  let lastGain=-1;
  return function paint(ctx,pixels,gain,night) {
    const exposure=gain*(night ? 1.43 : 1.76);
    if(exposure!==lastGain) {
      const palettes=[emissionPalette([.12,.70,1.19],exposure),emissionPalette([1.56,.070,.075],exposure)];
      sprites.forEach((stamp,i)=>stamp.recolor(palettes[i%2]));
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
      ctx.drawImage(sprites[pad.channel].canvas,pad.x,pad.y,pad.w,pad.h);
    }
    ctx.restore();
  };
}

export function makeFlatDisplay(stage, pixels) {
  const readout=makeReadout();
  const paintSpectrum=createFlatSpectrum();
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  stage.querySelectorAll(':scope > canvas').forEach(item=>item.remove());
  stage.prepend(canvas);
  stage.setAttribute('aria-label','Fluorescent playback display');
  document.body.classList.add('physical','screen-view','flat');

  let lighting;
  function resize() {
    const ratio=Math.min(devicePixelRatio,2);
    const width=Math.max(1,Math.round(stage.clientWidth*ratio));
    const height=Math.max(1,Math.round(stage.clientHeight*ratio));
    if(canvas.width!==width || canvas.height!==height) {
      canvas.width=width;
      canvas.height=height;
    }
  }
  resize();
  const observer=new ResizeObserver(resize);
  observer.observe(stage);

  return {
    canvas,
    set:readout.set,
    toggleScreen() { return true; },
    setLighting(settings) {
      lighting=settings;
      readout.setNight(settings.night);
    },
    draw() {
      readout.update();
      ctx.setTransform(1,0,0,1,0,0);
      ctx.fillStyle=lighting.night?'#020304':'#050408';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      const scale=Math.min(canvas.width/117,canvas.height/61);
      ctx.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2);
      paintGlass(ctx,lighting.night);
      paintSpectrum(ctx,pixels,lighting.analyzer,lighting.night);
      ctx.globalAlpha=Math.min(1,Math.sqrt(lighting.ink*(lighting.night ? 1.70 : 1)));
      ctx.drawImage(readout.canvas,-width/2,-height/2,width,height);
      ctx.globalAlpha=1;
    },
    dispose() { observer.disconnect(); canvas.remove(); }
  };
}
