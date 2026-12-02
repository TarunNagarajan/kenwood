import { createDeck } from './deck.js';
import { makeFlatDisplay } from './flat.js';
import { Scope } from './scope.js';
import { RED_PATTERNS, WHITE_PATTERNS } from './drive.js';

const $ = (id) => document.getElementById(id);
const presets = ['Cross Wave', 'Red Curtain', 'Heart Attack', 'Cyber Swing', 'Plasma', 'Scan'];
const scanDuration = 7800;
const layerNames = (color, count) => [
  'Follow preset', ...Array.from({length:count},(_,i)=>color+' '+(i+1)), 'Scan', 'Off'
];
const redNames = layerNames('Red',RED_PATTERNS);
const iceNames = layerNames('White',WHITE_PATTERNS);
// The receiver remembers separate character and analyzer settings for headlights on/off.
const dimmers = { night: {ink:4, analyzer:4}, bench: {ink:13, analyzer:13} };
let night = true;
const nightLooks = ['Cabin', 'Unlit road', 'Reference'];
let nightLook = nightLooks[0];
try {
  const saved = localStorage.getItem('night-look');
  if (nightLooks.includes(saved)) nightLook = saved;
} catch { /* Storage can be unavailable in a restricted web view. */ }
function showNightLook() {
  document.body.dataset.nightLook = nightLook;
  $('night-look').textContent = nightLook;
  $('night-look').setAttribute('aria-label', 'Night preset: ' + nightLook + '. Cycle preset (G)');
}
showNightLook();
let deck;
const stage = $('stage');
function applyLighting(renderer) {
  const bank = night ? dimmers.night : dimmers.bench;
  renderer.setLighting({
    night,
    ambient: night ? .024 : 1,
    ink: bank.ink / 13,
    analyzer: bank.analyzer / 13
  });
  document.body.classList.toggle('dark-cabin',night);
  $('lighting').textContent = night ? 'Bench lighting' : 'Night lighting';
  return renderer;
}
const scope = new Scope(
  (pixels) => deck = applyLighting(createDeck(stage, pixels)),
  (pixels) => deck = applyLighting(makeFlatDisplay(stage, pixels))
);
let mode = 0, red = 0, ice = 0, scanStart = 0, previous = 0, motionTime = 0;
let redChanged = 0, iceChanged = 0;
let grabbing = false, index = -1;
const play = $('play');
const position = $('position');
const queue = $('queue');
const post = (command, value) => window.ipc?.postMessage(JSON.stringify({command, value}));

const format = (seconds) => {
  if (!Number.isFinite(seconds)) return '–:––';
  const s = Math.floor(Math.max(0, seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const setText = (id, text) => {
  const element = $(id);
  if (element.textContent !== String(text)) element.textContent = text;
};

let selection = '', selectionUntil = 0;
function announceSelection(label) {
  selection = label;
  selectionUntil = null;
}
function selectMode(next, announce = true) {
  mode = next;
  if (announce) announceSelection(presets[mode]);
  scanStart = performance.now();
  document.querySelectorAll('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', Number(button.dataset.mode) === mode));
}
function toggleQueue() {
  queue.hidden = !queue.hidden;
  document.querySelectorAll('[data-command=queue]').forEach((button) => button.setAttribute('aria-expanded', !queue.hidden));
}
function cycleLayer(color) {
  const warm = color === 'red';
  const names = warm ? redNames : iceNames;
  let choice;
  if (warm) {
    red = (red+1)%names.length;
    redChanged=performance.now();
    choice=red;
  } else {
    ice = (ice+1)%names.length;
    iceChanged=performance.now();
    choice=ice;
  }
  document.querySelectorAll(`[data-command=${color}]`).forEach((button) => {
    button.title = `${warm ? 'Red' : 'White'} layer: ${names[choice]}`;
    button.setAttribute('aria-label', button.title);
  });
  const count = warm ? RED_PATTERNS : WHITE_PATTERNS;
  const name = choice===0 ? 'Auto' : choice<=count ? String(choice) : choice===count+1 ? 'Scan' : 'Off';
  announceSelection((warm ? 'RED-' : 'WHT-')+name);
  const redOff=red === RED_PATTERNS+2, iceOff=ice === WHITE_PATTERNS+2;
  setText('color-status', redOff ? iceOff ? 'OFF' : 'ICE' : iceOff ? 'RED' : 'DUAL');
}
function scanFrame(elapsed, count) {
  return Math.floor(Math.max(0,elapsed)/scanDuration)%count;
}
function selectedPattern(choice, count, theme, now, changed) {
  if (choice === 0) return theme;
  if (choice <= count) return choice-1;
  if (choice === count+1) return scanFrame(now-changed,count);
  return -1;
}
function command(name) {
  switch (name) {
    case 'mode': selectMode((mode + 1) % presets.length); break;
    case 'red': case 'ice': cycleLayer(name); break;
    case 'queue': toggleQueue(); break;
    case 'door': deck?.toggleDoor?.(); break;
    case 'screen': if (deck) setText('display-view',deck.toggleScreen() ? 'Receiver view' : 'Screen view'); break;
    case 'light': night = !night; applyLighting(deck); break;
    case 'night-look':
      if (night && document.body.classList.contains('screen-view')) {
        nightLook = nightLooks[(nightLooks.indexOf(nightLook) + 1) % nightLooks.length];
        showNightLook();
        try { localStorage.setItem('night-look', nightLook); } catch { /* Session choice still applies. */ }
      }
      break;
    case 'angle': setText('angle', deck?.toggleView?.() ? 'Studio view' : 'Front view'); break;
    default: post(name);
  }
}

window.receiverFullscreen = (enabled) => {
  document.body.classList.toggle('fullscreen',enabled);
  if (enabled && document.body.classList.contains('screen-view')) stage.focus({preventScroll:true});
};
window.receiverQueue = (tracks) => {
  $('tracks').replaceChildren(...tracks.map((title, i) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = title;
    button.dataset.track = i;
    if (i === index) button.setAttribute('aria-current', 'true');
    item.append(button);
    return item;
  }));
};
window.receiverFrame = (state) => {
  scope.input = state;
  if (index !== state.index) {
    index = state.index;
    setText('track-announcement', state.title);
    $('tracks').querySelectorAll('button').forEach((btn, i) => btn.setAttribute('aria-current', i === index));
  }
  setText('track', `CD — ${String(index + 1).padStart(2, '0')}`);
  setText('title', state.title);
  setText('volume', state.volume);
  setText('elapsed', format(state.position));
  setText('total', format(state.duration));
  setText('notice', state.notice);
  setText('power-status', state.ended ? 'STOP' : state.active ? 'PLAY' : 'PAUSE');
  const label = state.active ? 'Pause' : 'Play';
  if (play.getAttribute('aria-label') !== label) play.setAttribute('aria-label', label);
  setText('play', state.active ? 'Ⅱ' : '▶');
  setText('screen-play', label);
  $('screen-play').setAttribute('aria-label', label);
  document.querySelectorAll('.hit-layer [data-command=pause]').forEach((button) => {
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
  });
  position.disabled = !state.duration || state.ended;
  if (state.duration && !grabbing) {
    position.max = state.duration;
    position.value = state.position;
  }
};

document.addEventListener('click', ({ target }) => {
  const button = target.closest('button');
  if (!button) return;
  if (button.dataset.command) command(button.dataset.command);
  if ('mode' in button.dataset) selectMode(Number(button.dataset.mode));
  if ('track' in button.dataset) post('track', Number(button.dataset.track));
});
document.addEventListener('keydown', (event) => {
  const { key, target } = event;
  if (event.ctrlKey && key.toLowerCase() === 'o') {
    event.preventDefault(); post('files'); return;
  }
  if (target === position && key.startsWith('Arrow')) return;
  if (target instanceof HTMLButtonElement && key === ' ') return;
  if (key === 'F11') {
    event.preventDefault();
    if (!event.repeat) post('fullscreen');
    return;
  }
  if (key.toLowerCase() === 'd' && !event.ctrlKey && !event.altKey && !event.metaKey && deck) {
    event.preventDefault();
    if (!event.repeat) {
      const bank = night ? dimmers.night : dimmers.bench;
      const channel = event.shiftKey ? 'ink' : 'analyzer';
      bank[channel] = bank[channel] > 1 ? bank[channel]-1 : 13;
      applyLighting(deck);
    }
    return;
  }
  const action = {
    F2: 'screen', ' ': 'pause', ArrowLeft: 'previous', ArrowRight: 'next',
    ArrowUp: 'louder', ArrowDown: 'quieter', '[': 'back', ']': 'forward',
    v: 'mode', o: 'door', n: 'light', g: 'night-look', r: 'red', w: 'ice', l: 'queue'
  }[key.length === 1 ? key.toLowerCase() : key];
  if (action) {
    event.preventDefault();
    if (!event.repeat || ['quieter', 'louder', 'back', 'forward'].includes(action)) command(action);
  } else if (/^[1-6]$/.test(key) && !event.repeat) selectMode(Number(key) - 1);
});
position.addEventListener('pointerdown', () => { grabbing = true; });
window.addEventListener('pointerup', () => { grabbing = false; });
position.addEventListener('pointercancel', () => { grabbing = false; });
position.addEventListener('input', () => setText('elapsed', format(position.valueAsNumber)));
position.addEventListener('change', () => { grabbing = false; post('seek', position.valueAsNumber); });

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function animate(now) {
  const dt = Math.min(.12, (now - (previous || now)) / 1000);
  previous = now;
  if (scope.input.active && !reduced.matches) motionTime += dt;
  const theme = mode === 5 ? scanFrame(now-scanStart,WHITE_PATTERNS) : mode;
  setText('pattern', mode === 5 ? `Scan / ${presets[theme]}` : presets[theme]);
  if (selectionUntil === null) selectionUntil = now + 1350;
  deck?.set({
    selection: now < selectionUntil ? selection : '',
    track: String(index + 1).padStart(2, '0'), clock: format(scope.input.position),
    active: scope.input.active, ended: scope.input.ended, volume: scope.input.volume,
    levels: scope.drive.bands
  });
  const bothScanning=red===RED_PATTERNS+1 && ice===WHITE_PATTERNS+1;
  const pairedSince=Math.max(redChanged,iceChanged);
  const redPattern=bothScanning ? scanFrame(now-pairedSince,WHITE_PATTERNS) :
    selectedPattern(red,RED_PATTERNS,theme,now,redChanged);
  const icePattern=selectedPattern(ice,WHITE_PATTERNS,theme,now,bothScanning?pairedSince:iceChanged);
  scope.draw(motionTime, dt, redPattern, icePattern);
  requestAnimationFrame(animate);
}
selectMode(0,false);
post('ready');
requestAnimationFrame(animate);
