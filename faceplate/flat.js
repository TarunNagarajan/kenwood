import { gridSurface, paintSpectrum } from './scope.js';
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

export function makeFlatDisplay(stage, pixels) {
  const readout=makeReadout();
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  stage.querySelectorAll(':scope > canvas').forEach(item=>item.remove());
  stage.prepend(canvas);
  stage.setAttribute('aria-label','Fluorescent playback display');
  document.body.classList.add('physical','screen-view','flat');

  let lighting;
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
      paintSpectrum(ctx,pixels,-gridSurface.width/2,-gridSurface.offsetY-gridSurface.height/2,
        gridSurface.width,gridSurface.height,lighting.analyzer,lighting.night);
      ctx.globalAlpha=Math.sqrt(lighting.ink);
      ctx.drawImage(readout.canvas,-width/2,-height/2,width,height);
      ctx.globalAlpha=1;
    },
    dispose() { observer.disconnect(); canvas.remove(); }
  };
}
