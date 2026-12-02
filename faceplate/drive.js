// One physical lane contains separate cool and warm phosphor pads. Screen rows and
// lane count are inferred from the close-up, not a claim about the original driver IC.
export const LANES = 18;
export const ROWS = 32;
export const RED_PATTERNS = 6;
export const WHITE_PATTERNS = 5;
export const SCALE_HZ = [60,120,250,500,1000,2000,4000,8000,16000];
const LOW_HZ = SCALE_HZ[0];
const HIGH_HZ = SCALE_HZ.at(-1);
const FIRST_INPUT_HZ = 40;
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

  step(input, time, delta, warmPreset, coolPreset) {
    // Analysis is already band-smoothed by Rust. The latches sample it at the
    // display cadence, then the two phosphor responses are integrated each frame.
    const dt = Math.max(0, delta);
    this.clock += dt;
    const active = input.active && !input.ended;
    const step = Math.floor(this.clock * HZ);
    const modeKey = [warmPreset, coolPreset, Boolean(active)].join('/');
    const upperHz = Math.min(HIGH_HZ,Math.max(FIRST_INPUT_HZ+1,input.upperHz ?? HIGH_HZ));
    const sourceWidth = Math.log(upperHz/FIRST_INPUT_HZ);
    const span = Math.log(HIGH_HZ/LOW_HZ)/sourceWidth;
    const offset = BANDS*Math.log(LOW_HZ/FIRST_INPUT_HZ)/sourceWidth;
    // Sub-bass below the first marking joins the first cell. Bands beyond the
    // source's Nyquist remain dark rather than stretching to the 16 kHz label.
    const slew = 1 - Math.exp(-dt / .037);
    const latch = step !== this.frame || modeKey !== this.modeKey;
    for (let i = 0; i < BANDS; i++) {
      const from = i===0 ? 0 : offset+i*span;
      const to = offset+(i+1)*span;
      const signal = active ? logMean(input.levels,from,to) : 0;
      this.bands[i] += (signal - this.bands[i]) * slew;
      if (latch) this.peaks[i] = active ? logMean(input.peaks,from,to) : 0;
    }
    if (latch) {
      this.frame = step;
      this.modeKey = modeKey;
      this.latch(time, active, warmPreset, coolPreset);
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

  latch(t, active, warmPreset, coolPreset) {
    const bass = logMean(this.bands, 0, 7);
    const presence = active ? clamp((Math.max(...this.bands) - .028) / .44) : 0;
    const playing = presence > 0;
    const longPeak = logMean(this.peaks, 0, 12);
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
      const whiteTrace = .115+.49*f+.12*slant+.25*lift;
      const redTrace = .95-.62*f+.18*Math.sin(beat*.82+f*11)-.17*lift;
      const fallingRed = .94-power**1.23*(.55+.25*Math.sin(f*Math.PI*1.18+.26));
      const curtainEdge = .22+.19*Math.sin(t*1.8);
      const broadFloor=.10+.14*power+.048*slant;
      const upperWave=.80+.070*slant+.035*bass;
      const middleWave=.54+.06*Math.sin(beat*.94-f*9.3)+.045*power;
      for (let row=0; row<ROWS; row++) {
        const y = row/(ROWS-1);
        const cell = row*LANES+lane;
        const bar = row <= whiteTop && power > .075;
        let cool = 0, warm = 0;
        if (playing && coolPreset >= 0) {
          switch (coolPreset) {
            case 0:
              cool = bar ? .7 + .28*power : ribbon(y, whiteTrace, .062) ? presence*(.38 + power*.46) : 0;
              if (row===0) cool = Math.max(cool,presence*(.19+.29*power));
              break;
            case 1:
              cool = bar ? .64 + .33*power : ribbon(y,peak**1.45, .038) && peak>.18 ? .67 : 0;
              break;
            case 2: {
              const fromCenter = Math.abs(f-.5);
              const bed = .11+.21*bass+.072*slant+.085*power;
              if (fromCenter<.24+.065*bass && y<bed) cool=.55+.36*power;
              if (fromCenter>.25 && ribbon(y,.37+.22*slant+.16*peak,.068)) cool=.64+.26*power;
              break;
            }
            case 3:
              if (y<broadFloor) cool=.57+.35*power;
              if (ribbon(y,.17+.41*Math.abs(slant)+.13*peak,.079)) cool=Math.max(cool,.47+.39*power);
              break;
            case 4:
              if (y<broadFloor*.89 || ribbon(y,.20+.07*slant+.16*power,.045))
                cool=.45+.48*power;
              break;
          }
        }
        if (playing && warmPreset >= 0) {
          switch (warmPreset) {
            case 0:
              if (f < .36+.085*slant && power>.15 && interval(y,fallingRed,.964)) warm=.44+.49*power;
              if (ribbon(y,redTrace,.078)) warm=Math.max(warm,.36+.50*power);
              break;
            case 1: {
              const top = .88 + .07*Math.sin(1.9*t+f*6.1);
              const bottom=.67-.28*Math.max(bass*.87,lift)-.10*slant;
              const edge=clamp((f-curtainEdge+.066)/.135);
              if (interval(y,bottom,top)) warm=edge*(.39+.46*power);
              if (ribbon(y,peak**1.24,.035) && peak>.22) warm=Math.max(.67,warm);
              break;
            }
            case 2: {
              const scale=.76+.35*longPeak;
              const x=(f-.5)*3.38/scale, v=(y-.66)*3.55/scale;
              const heart=(x*x+v*v-1)**3-x*x*v**3;
              if (heart<.08 && (heart>-.42 || Math.cos(lane+row*.69-beat)>.44)) warm=.63+.34*bass;
              break;
            }
            case 3:
              if (ribbon(y,.53+.32*Math.sin(beat*.9-f*9.8)+.10*power,.082) ||
                  ribbon(y,.51+.29*Math.sin(beat*.84+f*9.6),.062))
                warm=.51+.43*power;
              break;
            case 4:
              if (ribbon(y,upperWave,.092) || ribbon(y,middleWave,.070) ||
                  (f>.12 && f<.88 && ribbon(y,.30-.072*slant,.044)))
                warm=.42+.38*power+.12*bass;
              break;
            case 5: {
              const arc = Math.abs(2*f-1);
              const underside = .55-.24*bass+.15*arc**1.7+.12*slant;
              const crown = .91-.14*arc**1.8+.043*Math.cos(beat-f*5.7);
              if (interval(y,underside,crown)) warm=.40+.40*power+.15*bass;
              break;
            }
          }
        }
        this.targetCool[cell] = clamp(cool * (.22 + .78*presence));
        this.targetWarm[cell] = clamp(warm * (.22 + .78*presence));
      }
    }
  }
}
