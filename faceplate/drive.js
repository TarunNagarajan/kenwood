// One physical lane contains separate cool and warm phosphor pads. Screen rows and
// lane count are inferred from the close-up, not a claim about the original driver IC.
export const LANES = 18;
export const ROWS = 25;
const BANDS = 32;
const HZ = 32;
const clamp = (v) => Math.max(0, Math.min(1, v));
const interval = (v, a, b) => v >= a && v <= b;
const ribbon = (v, at, width) => interval(v, at - width / 2, at + width / 2);

function logMean(values, a, b) {
  let sum = 0;
  for (let i = Math.floor(a); i < Math.min(values.length,Math.ceil(b)); i++) {
    const weight = Math.min(b, i + 1) - Math.max(a, i);
    sum += (values[i] || 0) * weight;
  }
  return sum / (b - a);
}

export class PhosphorDrive {
  constructor() {
    const cells = LANES * ROWS;
    this.pixels = new Uint8Array(cells * 4);
    this.cool = new Float32Array(cells);
    this.warm = new Float32Array(cells);
    this.targetCool = new Float32Array(cells);
    this.targetWarm = new Float32Array(cells);
    this.clock = 0;
    this.bands = new Float32Array(BANDS);
    this.peaks = new Float32Array(BANDS);
    this.frame = -1;
    this.modeKey = '';
  }

  step(input, time, delta, mode, warmMode, coolMode) {
    // Analysis is already band-smoothed by Rust. The latches sample it at the
    // display cadence, then the two phosphor responses are integrated each frame.
    const dt = Math.max(0, delta);
    this.clock += dt;
    const active = input.active && !input.ended;
    const step = Math.floor(this.clock * HZ);
    const modeKey = [mode, warmMode, coolMode, Boolean(active)].join('/');
    const upperHz = Math.min(16000,Math.max(41,input.upperHz ?? 16000));
    const span = Math.log(16000/40)/Math.log(upperHz/40);
    const slew = 1 - Math.exp(-dt / .037);
    for (let i = 0; i < BANDS; i++) {
      const signal = active ? logMean(input.levels, i*span, (i+1)*span) : 0;
      this.bands[i] += (signal - this.bands[i]) * slew;
    }
    if (step !== this.frame || modeKey !== this.modeKey) {
      this.frame = step;
      this.modeKey = modeKey;
      for (let i=0; i<BANDS; i++) {
        this.peaks[i] = active ? logMean(input.peaks, i*span, (i+1)*span) : 0;
      }
      this.latch(time, active, mode, warmMode, coolMode);
    }
    const attack = 1 - Math.exp(-dt / .008);
    const fallCool = 1 - Math.exp(-dt / .049);
    const fallWarm = 1 - Math.exp(-dt / .067);
    for (let cell = 0; cell < this.cool.length; cell++) {
      const coolChange = this.targetCool[cell] - this.cool[cell];
      const warmChange = this.targetWarm[cell] - this.warm[cell];
      this.cool[cell] += coolChange * (coolChange > 0 ? attack : fallCool);
      this.warm[cell] += warmChange * (warmChange > 0 ? attack : fallWarm);
      this.pixels[cell * 4] = Math.round(255 * this.cool[cell]);
      this.pixels[cell * 4 + 1] = Math.round(255 * this.warm[cell]);
    }
  }

  latch(t, active, mode, warmMode, coolMode) {
    const bass = logMean(this.bands, 0, 7);
    const presence = active ? clamp((Math.max(...this.bands) - .028) / .44) : 0;
    const playing = presence > 0;
    const longPeak = logMean(this.peaks, 0, 12);
    const coolPreset = coolMode === 0 ? mode : coolMode - 1;
    const warmPreset = warmMode === 0 ? mode : warmMode - 1;
    for (let lane=0; lane<LANES; lane++) {
      const f = lane / (LANES - 1);
      const from = lane*BANDS/LANES;
      const to = (lane+1)*BANDS/LANES;
      const power = clamp(logMean(this.bands, from, to));
      const peak = clamp(logMean(this.peaks, from, to));
      const lift = power ** 1.13;
      const beat = t * 4.1;
      const slant = Math.sin(beat - f*10.8);
      const whiteTop = Math.floor(lift * (ROWS - 1));
      const whiteTrace = .13 + .48*f + .125*slant + .27*lift;
      const redTrace = .94 - .56*f + .16*Math.sin(beat*.82 + f*11) - .21*lift;
      const fallingRed = .93 - power**1.33 * (.45 + .28 * Math.sin(f*Math.PI*.95 + .18));
      for (let row=0; row<ROWS; row++) {
        const y = row/(ROWS-1);
        const cell = row*LANES+lane;
        const bar = row <= whiteTop && power > .075;
        let cool = 0, warm = 0;
        if (playing && coolPreset < 5) {
          switch (coolPreset) {
            case 0:
              cool = bar ? .7 + .28*power : ribbon(y, whiteTrace, .062) ? presence*(.38 + power*.46) : 0;
              if (row===0) cool = Math.max(cool,presence*(.19+.29*power));
              break;
            case 1:
              cool = bar ? .64 + .33*power : ribbon(y,peak**1.45, .038) && peak>.18 ? .67 : 0;
              break;
            case 2: {
              const dist = Math.hypot((f-.5)*1.36,(y-.39)*.76);
              cool = ribbon(dist,.15+.25*bass + .04*slant,.057) ? .52+.37*longPeak : bar && y<.20 ? .71 : 0;
              break;
            }
            case 3:
              cool = ribbon(y,.42+.29*slant+(power-.45)*.24,.091) && power>.065 ? .65+.31*power : bar&&y<.18 ? .63 : 0;
              break;
            case 4:
              cool = Math.sin(9*f+8*y-beat)+Math.cos(15*y-7*f+beat*.58)+power>1.36 ? .56+.40*power : 0;
              break;
          }
        }
        if (playing && warmPreset < 5) {
          switch (warmPreset) {
            case 0:
              if (power>.17 && interval(y,fallingRed,.956)) warm=.47+.42*power;
              if (ribbon(y,redTrace,.076)) warm=Math.max(warm,presence*(.38+.42*power));
              break;
            case 1:
              if (power>.105 && interval(y,.96-lift*.78,.962)) warm=.48+.50*power;
              if (ribbon(y,peak**1.24,.035) && peak>.18) warm=Math.max(.73,warm);
              break;
            case 2: {
              const scale=.89+.34*longPeak;
              const x=(f-.5)*3.65/scale, v=(y-.53)*2.83/scale;
              const heart=(x*x+v*v-1)**3-x*x*v**3;
              if (heart<.08 && (heart>-.42 || Math.cos(lane+row*.69-beat)>.44)) warm=.63+.34*bass;
              break;
            }
            case 3:
              if (ribbon(y,.57-.26*Math.sin(beat*.96-f*10.8)+.16*power,.085)) warm=.57+.4*power;
              break;
            case 4:
              if (Math.sin(9*f+8*y-beat)+Math.cos(15*y-7*f+beat*.58)-power<-.95) warm=.61+.38*bass;
              break;
          }
        }
        this.targetCool[cell] = clamp(cool * (.22 + .78*presence));
        this.targetWarm[cell] = clamp(warm * (.22 + .78*presence));
      }
    }
  }
}
