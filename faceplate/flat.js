import { gridSurface, paintSpectrum } from './scope.js';
import { DIM_LEVELS, makeReadout, tubeSurface } from './tube.js';

const {width,height} = tubeSurface;
const rimWidth = width+3.5, rimHeight=height+3.5;

function paintGlass(ctx, night) {
  const x = -rimWidth/2, y = -rimHeight/2;
  const board = ctx.createLinearGradient(0,y,0,-y);
  board.addColorStop(0,night ? '#140e1f' : '#25162f');
  board.addColorStop(.16,night ? '#20102c' : '#35183d');
  board.addColorStop(.28,'#170b25');
  board.addColorStop(.47,'#130e24');
  board.addColorStop(1,'#120e22');
  ctx.beginPath();
  ctx.roundRect(x,y,rimWidth,rimHeight,2.6);
  ctx.fillStyle=board;
  ctx.fill();
  ctx.lineWidth=.24;
  ctx.strokeStyle=night ? '#2b163c' : '#40234d';
  ctx.stroke();

  const register = ctx.createLinearGradient(0,-22,0,-14);
  register.addColorStop(0,'#48245c29');
  register.addColorStop(.35,night ? '#57226787' : '#642674ac');
  register.addColorStop(.95,'#4f175964');
  ctx.fillStyle=register;
  ctx.fillRect(-width*.474,-22,width*.948,9);
}

export function makeFlatDisplay(stage, pixels) {
  const readout=makeReadout();
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  stage.querySelectorAll(':scope > canvas').forEach(item=>item.remove());
  stage.prepend(canvas);
  stage.setAttribute('aria-label','Fluorescent playback display');
  document.body.classList.add('physical','screen-view','flat');

  let night = false, analyzerGain = 0, inkGain = 0;
  const observer=new ResizeObserver(()=>{
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=Math.max(1,Math.round(stage.clientWidth*ratio));
    canvas.height=Math.max(1,Math.round(stage.clientHeight*ratio));
  });
  observer.observe(stage);

  return {
    canvas,
    set:readout.set,
    toggleScreen() { return true; },
    toggleLighting() {
      night=!night;
      return night;
    },
    dim(ink) {
      if (ink) inkGain=(inkGain+1)%DIM_LEVELS.length;
      else analyzerGain=(analyzerGain+1)%DIM_LEVELS.length;
    },
    draw() {
      readout.update();
      ctx.setTransform(1,0,0,1,0,0);
      ctx.fillStyle='#050408';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      const scale=Math.min(canvas.width/117,canvas.height/61);
      ctx.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2);
      paintGlass(ctx,night);
      paintSpectrum(ctx,pixels,-gridSurface.width/2,-gridSurface.offsetY-gridSurface.height/2,
        gridSurface.width,gridSurface.height,DIM_LEVELS[analyzerGain]);
      ctx.globalAlpha=DIM_LEVELS[inkGain];
      ctx.drawImage(readout.canvas,-width/2,-height/2,width,height);
      ctx.globalAlpha=1;
    },
    dispose() { observer.disconnect(); canvas.remove(); }
  };
}
