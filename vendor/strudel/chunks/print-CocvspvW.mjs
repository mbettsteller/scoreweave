import { getTime, createParams } from '../core/index.mjs';
import { Pattern, silence, register, pure, freqToMidi, noteToMidi, isPattern, getFrequency, midiToFreq, logger, stringifyValues } from '../pattern/index.mjs';

/*
draw.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/canvas/draw.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const getDrawContext = (id = 'test-canvas', options) => {
  let { contextType = '2d', pixelated = false, pixelRatio = window.devicePixelRatio } = options || {};
  let canvas = document.querySelector('#' + id);
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = id;
    canvas.width = window.innerWidth * pixelRatio;
    canvas.height = window.innerHeight * pixelRatio;
    canvas.style = 'pointer-events:none;width:100%;height:100%;position:fixed;top:0;left:0';
    pixelated && (canvas.style.imageRendering = 'pixelated');
    document.body.prepend(canvas);
    let timeout;
    window.addEventListener('resize', () => {
      timeout && clearTimeout(timeout);
      timeout = setTimeout(() => {
        canvas.width = window.innerWidth * pixelRatio;
        canvas.height = window.innerHeight * pixelRatio;
      }, 200);
    });
  }
  return canvas.getContext(contextType, { willReadFrequently: true });
};

let animationFrames = {};
function stopAnimationFrame(id) {
  if (animationFrames[id] !== undefined) {
    cancelAnimationFrame(animationFrames[id]);
    delete animationFrames[id];
  }
}
function stopAllAnimations(replID) {
  Object.keys(animationFrames).forEach((id) => (!replID || id.startsWith(replID)) && stopAnimationFrame(id));
}

let memory = {};
Pattern.prototype.draw = function (fn, options) {
  if (typeof window === 'undefined') {
    return this;
  }
  let { id = 1, lookbehind = 0, lookahead = 0 } = options;
  let __t = Math.max(getTime(), 0);
  stopAnimationFrame(id);
  lookbehind = Math.abs(lookbehind);
  // init memory, clear future haps of old pattern
  memory[id] = (memory[id] || []).filter((h) => !h.isInFuture(__t));
  let newFuture = this.queryArc(__t, __t + lookahead).filter((h) => h.hasOnset());
  memory[id] = memory[id].concat(newFuture);

  let last;
  const animate = () => {
    const _t = getTime();
    const t = _t + lookahead;
    // filter out haps that are too far in the past
    memory[id] = memory[id].filter((h) => h.isInNearPast(lookbehind, _t));
    // begin where we left off in last frame, but max -0.1s (inactive tab throttles to 1fps)
    let begin = Math.max(last || t, t - 1 / 10);
    const haps = this.queryArc(begin, t).filter((h) => h.hasOnset());
    memory[id] = memory[id].concat(haps);
    last = t; // makes sure no haps are missed
    fn(memory[id], _t, t, this);
    animationFrames[id] = requestAnimationFrame(animate);
  };
  animationFrames[id] = requestAnimationFrame(animate);
  return this;
};

const cleanupDraw = (clearScreen = true, id) => {
  const ctx = getDrawContext();
  clearScreen && ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  stopAllAnimations(id);
};

Pattern.prototype.onPaint = function (painter) {
  return this.withState((state) => {
    if (!state.controls.painters) {
      state.controls.painters = [];
    }
    state.controls.painters.push(painter);
    return state;
  });
};

// TODO - Why isn't this pure deep copy not working?
// Pattern.prototype.onPaint = function (painter) {
//   return this.withState((state) => {
//     const painters = state.controls.painters ? [...state.controls.painters, painter] : [painter];
//     return new State(state.span, { ...state.controls, painters });
//   });
// };

Pattern.prototype.getPainters = function () {
  let painters = [];
  this.queryArc(0, 0, { painters });
  return painters;
};

// const round = (x) => Math.round(x * 1000) / 1000;

// encapsulates starting and stopping animation frames
class Framer {
  constructor(onFrame, onError) {
    this.onFrame = onFrame;
    this.onError = onError;
  }
  start() {
    const self = this;
    let frame = requestAnimationFrame(function updateHighlights(time) {
      try {
        self.onFrame(time);
      } catch (err) {
        self.onError(err);
      }
      frame = requestAnimationFrame(updateHighlights);
    });
    self.cancel = () => {
      cancelAnimationFrame(frame);
    };
  }
  stop() {
    if (this.cancel) {
      this.cancel();
    }
  }
}

// syncs animation frames to a cyclist scheduler
// see vite-vanilla-repl-cm6 for an example
class Drawer {
  constructor(onDraw, drawTime) {
    this.visibleHaps = [];
    this.lastFrame = null;
    this.drawTime = drawTime;
    this.painters = [];
    this.framer = new Framer(
      () => {
        if (!this.scheduler) {
          console.warn('Drawer: no scheduler');
          return;
        }
        const lookbehind = Math.abs(this.drawTime[0]);
        const lookahead = this.drawTime[1];
        // calculate current frame time (think right side of screen for pianoroll)
        const phase = this.scheduler.now() + lookahead;
        // first frame just captures the phase
        if (this.lastFrame === null) {
          this.lastFrame = phase;
          return;
        }
        // query haps from last frame till now. take last 100ms max
        const haps = this.scheduler.pattern.queryArc(Math.max(this.lastFrame, phase - 1 / 10), phase);
        this.lastFrame = phase;
        this.visibleHaps = (this.visibleHaps || [])
          // filter out haps that are too far in the past (think left edge of screen for pianoroll)
          .filter((h) => h.whole && h.endClipped >= phase - lookbehind - lookahead)
          // add new haps with onset (think right edge bars scrolling in)
          .concat(haps.filter((h) => h.hasOnset()));
        const time = phase - lookahead;
        onDraw(this.visibleHaps, time, this, this.painters);
      },
      (err) => {
        console.warn('draw error', err);
      },
    );
  }
  setDrawTime(drawTime) {
    this.drawTime = drawTime;
  }
  invalidate(scheduler = this.scheduler, t) {
    if (!scheduler) {
      return;
    }
    // TODO: scheduler.now() seems to move even when it's stopped, this hints at a bug...
    t = t ?? scheduler.now();
    this.scheduler = scheduler;
    let [_, lookahead] = this.drawTime;
    // +0.1 = workaround for weird holes in query..
    const [begin, end] = [Math.max(t, 0), t + lookahead + 0.1];
    // remove all future haps
    this.visibleHaps = this.visibleHaps.filter((h) => h.whole?.begin < t);
    this.painters = []; // will get populated by .onPaint calls attached to the pattern
    // query future haps
    const futureHaps = scheduler.pattern.queryArc(begin, end, { painters: this.painters });
    // append future haps
    this.visibleHaps = this.visibleHaps.concat(futureHaps);
  }
  start(scheduler) {
    this.scheduler = scheduler;
    this.invalidate();
    this.framer.start();
  }
  stop() {
    if (this.framer) {
      this.framer.stop();
    }
  }
}

function getComputedPropertyValue(name) {
  if (typeof window === 'undefined') {
    return '#fff';
  }
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

let theme = {
  background: '#222',
  foreground: '#75baff',
  caret: '#ffcc00',
  selection: 'rgba(128, 203, 196, 0.5)',
  selectionMatch: '#036dd626',
  lineHighlight: '#00000050',
  gutterBackground: 'transparent',
  gutterForeground: '#8a919966',
};
function getTheme() {
  return theme;
}
function setTheme(_theme) {
  theme = _theme;
}

let clearColor = '#22222210';

Pattern.prototype.animate = function ({ callback, sync = false, smear = 0.5 } = {}) {
  window.frame && cancelAnimationFrame(window.frame);
  const ctx = getDrawContext();
  let { clientWidth: ww, clientHeight: wh } = ctx.canvas;
  ww *= window.devicePixelRatio;
  wh *= window.devicePixelRatio;
  let smearPart = smear === 0 ? '99' : Number((1 - smear) * 100).toFixed(0);
  smearPart = smearPart.length === 1 ? `0${smearPart}` : smearPart;
  clearColor = `#200010${smearPart}`;
  const render = (t) => {
    let frame;
    /*     if (sync) {
      t = scheduler.now();
      frame = this.queryArc(t, t);
    } else { */
    t = Math.round(t);
    frame = this.slow(1000).queryArc(t, t);
    // }
    ctx.fillStyle = clearColor;
    ctx.fillRect(0, 0, ww, wh);
    frame.forEach((f) => {
      let { x, y, w, h, s, r, angle = 0, fill = 'darkseagreen' } = f.value;
      w *= ww;
      h *= wh;
      if (r !== undefined && angle !== undefined) {
        const radians = angle * 2 * Math.PI;
        const [cx, cy] = [(ww - w) / 2, (wh - h) / 2];
        x = cx + Math.cos(radians) * r * cx;
        y = cy + Math.sin(radians) * r * cy;
      } else {
        x *= ww - w;
        y *= wh - h;
      }
      const val = { ...f.value, x, y, w, h };
      ctx.fillStyle = fill;
      if (s === 'rect') {
        ctx.fillRect(x, y, w, h);
      } else if (s === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
      callback && callback(ctx, val, f);
    });
    window.frame = requestAnimationFrame(render);
  };
  window.frame = requestAnimationFrame(render);
  return silence;
};

const { x, y, w, h, angle, r, fill, smear } = createParams('x', 'y', 'w', 'h', 'angle', 'r', 'fill', 'smear');

const rescale = register('rescale', function (f, pat) {
  return pat.mul(x(f).w(f).y(f).h(f));
});

const moveXY = register('moveXY', function (dx, dy, pat) {
  return pat.add(x(dx).y(dy));
});

const zoomIn = register('zoomIn', function (f, pat) {
  const d = pure(1).sub(f).div(2);
  return pat.rescale(f).move(d, d);
});

/*
pianoroll.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/canvas/pianoroll.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const scale = (normalized, min, max) => normalized * (max - min) + min;
const getValue = (e) => {
  let { value } = e;
  if (typeof e.value !== 'object') {
    value = { value };
  }
  let { note, n, freq, s } = value;
  if (freq) {
    return freqToMidi(freq);
  }
  note = note ?? n;
  if (typeof note === 'string') {
    try {
      // TODO: n(run(32)).scale("D:minor") fails when trying to query negative time..
      return noteToMidi(note);
    } catch (err) {
      // console.warn(`error converting note to midi: ${err}`); // this spams to crazy
      return 0;
    }
  }
  if (typeof note === 'number') {
    return note;
  }
  if (s) {
    return '_' + s;
  }
  return value;
};

/**
 * Visualises a pattern as a scrolling 'pianoroll', displayed in the background of the editor. To show a pianoroll for all running patterns, use `all(pianoroll)`. To have a pianoroll appear below
 * a pattern instead, prefix with `_`, e.g.: `sound("bd sd")._pianoroll()`.
 *
 * @name pianoroll
 * @synonyms punchcard
 * @tags visualization
 * @param {object} [options] Object containing all the optional following parameters as key value pairs:
 * @param {number} [options.cycles=4] number of cycles to be displayed at the same time - defaults to 4
 * @param {number} [options.playhead=0.5] location of the active notes on the time axis - 0 to 1, defaults to 0.5
 * @param {boolean} [options.vertical=0] displays the roll vertically - 0 by default
 * @param {boolean} [options.labels=0] displays labels on individual notes (see the label function) - 0 by default
 * @param {boolean} [options.flipTime=0] reverse the direction of the roll - 0 by default
 * @param {boolean} [options.flipValues=0] reverse the relative location of notes on the value axis - 0 by default
 * @param {number} [options.overscan=1] lookup X cycles outside of the cycles window to display notes in advance - 1 by default
 * @param {boolean} [options.hideNegative=0] hide notes with negative time (before starting playing the pattern) - 0 by default
 * @param {boolean} [options.smear=0] notes leave a solid trace - 0 by default
 * @param {boolean} [options.fold=0] notes takes the full value axis width - 0 by default
 * @param {string} [options.active=#FFCA28] hexadecimal or CSS color of the active notes - defaults to #FFCA28
 * @param {string} [options.inactive='#7491D2'] hexadecimal or CSS color of the inactive notes - defaults to #7491D2
 * @param {string} [options.background='transparent'] hexadecimal or CSS color of the background - defaults to transparent
 * @param {string} [options.playheadColor='white'] hexadecimal or CSS color of the line representing the play head - defaults to white
 * @param {boolean} [options.fill=0] notes are filled with color (otherwise only the label is displayed) - 0 by default
 * @param {boolean} [options.fillActive=0] active notes are filled with color - 0 by default
 * @param {boolean} [options.stroke=0] notes are shown with colored borders - 0 by default
 * @param {boolean} [options.strokeActive=0] active notes are shown with colored borders - 0 by default
 * @param {boolean} [options.hideInactive=0] only active notes are shown - 0 by default
 * @param {boolean} [options.colorizeInactive=1] use note color for inactive notes - 1 by default
 * @param {string} [options.fontFamily='monospace'] define the font used by notes labels - defaults to 'monospace'
 * @param {number} [options.minMidi=10] minimum note value to display on the value axis - defaults to 10
 * @param {number} [options.maxMidi=90] maximum note value to display on the value axis - defaults to 90
 * @param {boolean} [options.autorange=0] automatically calculate the minMidi and maxMidi parameters - 0 by default
 * @see _pianoroll
 * @example
 * note("c2 a2 eb2")
 * .euclid(5,8)
 * .s('sawtooth')
 * .lpenv(4).lpf(300)
 * .pianoroll({ labels: 1 })
 */

Pattern.prototype.pianoroll = function (options = {}) {
  let { cycles = 4, playhead = 0.5, overscan = 0, hideNegative = false, ctx = getDrawContext(), id = 1 } = options;

  let from = -cycles * playhead;
  let to = cycles * (1 - playhead);
  const inFrame = (hap, t) => (!hideNegative || hap.whole.begin >= 0) && hap.isWithinTime(t + from, t + to);
  this.draw(
    (haps, time) => {
      __pianoroll({
        ...options,
        time,
        ctx,
        haps: haps.filter((hap) => inFrame(hap, time)),
      });
    },
    {
      lookbehind: from - overscan,
      lookahead: to + overscan,
      id,
    },
  );
  return this;
};

function pianoroll(arg) {
  if (isPattern(arg)) {
    // Single argument as a pattern
    // (to support `all(pianoroll)`)
    return arg.pianoroll();
  }
  // Single argument with option - return function to get the pattern
  // (to support `all(pianoroll(options))`)
  return (pat) => pat.pianoroll(arg);
}

function __pianoroll({
  time,
  haps,
  cycles = 4,
  playhead = 0.5,
  flipTime = 0,
  flipValues = 0,
  hideNegative = false,
  inactive = getTheme().foreground,
  active = getTheme().foreground,
  background = 'transparent',
  smear = 0,
  playheadColor = getTheme().foreground,
  minMidi = 10,
  maxMidi = 90,
  autorange = 0,
  timeframe: timeframeProp,
  fold = 1,
  vertical = 0,
  labels = false,
  fill = 1,
  fillActive = false,
  strokeActive = true,
  stroke,
  hideInactive = 0,
  colorizeInactive = 1,
  fontFamily,
  ctx,
  id,
} = {}) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  let from = -cycles * playhead;
  let to = cycles * (1 - playhead);

  if (id) {
    haps = haps.filter((hap) => hap.hasTag(id));
  }

  if (timeframeProp) {
    console.warn('timeframe is deprecated! use from/to instead');
    from = 0;
    to = timeframeProp;
  }
  const timeAxis = vertical ? h : w;
  const valueAxis = vertical ? w : h;
  let timeRange = vertical ? [timeAxis, 0] : [0, timeAxis]; // pixel range for time
  const timeExtent = to - from; // number of seconds that fit inside the canvas frame
  const valueRange = vertical ? [0, valueAxis] : [valueAxis, 0]; // pixel range for values
  let valueExtent = maxMidi - minMidi + 1; // number of "slots" for values, overwritten if autorange true
  let barThickness = valueAxis / valueExtent; // pixels per value, overwritten if autorange true
  let foldValues = [];
  flipTime && timeRange.reverse();
  flipValues && valueRange.reverse();

  // onQuery
  const { min, max, values } = haps.reduce(
    ({ min, max, values }, e) => {
      const v = getValue(e);
      return {
        min: v < min ? v : min,
        max: v > max ? v : max,
        values: values.includes(v) ? values : [...values, v],
      };
    },
    { min: Infinity, max: -Infinity, values: [] },
  );
  if (autorange) {
    minMidi = min;
    maxMidi = max;
    valueExtent = maxMidi - minMidi + 1;
  }
  foldValues = values.sort((a, b) =>
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : typeof a === 'number'
        ? 1
        : String(a).localeCompare(String(b)),
  );
  barThickness = fold ? valueAxis / foldValues.length : valueAxis / valueExtent;
  ctx.fillStyle = background;
  ctx.globalAlpha = 1; // reset!
  if (!smear) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillRect(0, 0, w, h);
  }
  haps.forEach((event) => {
    const isActive = event.whole.begin <= time && event.endClipped > time;
    let strokeCurrent = stroke ?? (strokeActive && isActive);
    let fillCurrent = (!isActive && fill) || (isActive && fillActive);
    if (hideInactive && !isActive) {
      return;
    }
    let color = event.value?.color;
    active = color || active;
    inactive = colorizeInactive ? color || inactive : inactive;
    color = isActive ? active : inactive;
    ctx.fillStyle = fillCurrent ? color : 'transparent';
    ctx.strokeStyle = color;
    const { velocity = 1, gain = 1 } = event.value || {};
    ctx.globalAlpha = velocity * gain;
    const timeProgress = (event.whole.begin - (flipTime ? to : from)) / timeExtent;
    const timePx = scale(timeProgress, ...timeRange);
    let durationPx = scale(event.duration / timeExtent, 0, timeAxis);
    const value = getValue(event);
    const valueProgress = fold
      ? foldValues.indexOf(value) / foldValues.length
      : (Number(value) - minMidi) / valueExtent;
    const valuePx = scale(valueProgress, ...valueRange);
    let margin = 0;
    const offset = scale(time / timeExtent, ...timeRange);
    let coords;
    if (vertical) {
      coords = [
        valuePx + 1 - (flipValues ? barThickness : 0), // x
        timeAxis - offset + timePx + margin + 1 - (flipTime ? 0 : durationPx), // y
        barThickness - 2, // width
        durationPx - 2, // height
      ];
    } else {
      coords = [
        timePx - offset + margin + 1 - (flipTime ? durationPx : 0), // x
        valuePx + 1 - (flipValues ? 0 : barThickness), // y
        durationPx - 2, // widith
        barThickness - 2, // height
      ];
    }
    /* const xFactor = Math.sin(performance.now() / 500) + 1;
      coords[0] *= xFactor; */

    if (strokeCurrent) {
      ctx.strokeRect(...coords);
    }
    if (fillCurrent) {
      ctx.fillRect(...coords);
    }
    //ctx.ellipse(...ellipseFromRect(...coords))
    if (labels) {
      const defaultLabel = event.value.note ?? event.value.s + (event.value.n ? `:${event.value.n}` : '');
      const { label: inactiveLabel, activeLabel } = event.value;
      const customLabel = isActive ? activeLabel || inactiveLabel : inactiveLabel;
      const label = customLabel ?? defaultLabel;
      let measure = vertical ? durationPx : barThickness * 0.75;
      ctx.font = `${measure}px ${fontFamily || 'monospace'}`;
      // font color
      ctx.fillStyle = /* isActive &&  */ !fillCurrent ? color : 'black';
      ctx.textBaseline = 'top';
      ctx.fillText(label, ...coords);
    }
  });
  ctx.globalAlpha = 1; // reset!
  const playheadPosition = scale(-from / timeExtent, ...timeRange);
  // draw playhead
  ctx.strokeStyle = playheadColor;
  ctx.beginPath();
  if (vertical) {
    ctx.moveTo(0, playheadPosition);
    ctx.lineTo(valueAxis, playheadPosition);
  } else {
    ctx.moveTo(playheadPosition, 0);
    ctx.lineTo(playheadPosition, valueAxis);
  }
  ctx.stroke();
  return this;
}

function getDrawOptions(drawTime, options = {}) {
  let [lookbehind, lookahead] = drawTime;
  lookbehind = Math.abs(lookbehind);
  const cycles = lookahead + lookbehind;
  const playhead = cycles !== 0 ? lookbehind / cycles : 0;
  return { fold: 1, ...options, cycles, playhead };
}

const getPunchcardPainter =
  (options = {}) =>
  (ctx, time, haps, drawTime) =>
    __pianoroll({ ctx, time, haps, ...getDrawOptions(drawTime, options) });

Pattern.prototype.punchcard = function (options) {
  return this.onPaint(getPunchcardPainter(options));
};

/**
 * Displays a vertical pianoroll with event labels.
 * Supports all the same options as pianoroll.
 *
 * @param {object} options
 * @param {number} options.vertical
 * @param {number} options.labels
 * @param {number} options.stroke
 * @param {number} options.fillActive
 * @param {string} options.active
 * @name wordfall
 * @tags visualization
 * @returns {Pattern}
 */
Pattern.prototype.wordfall = function (options) {
  return this.punchcard({ vertical: 1, labels: 1, stroke: 0, fillActive: 1, active: 'white', ...options });
};

/* Pattern.prototype.pianoroll = function (options) {
  return this.onPaint((ctx, time, haps, drawTime) =>
    pianoroll({ ctx, time, haps, ...getDrawOptions(drawTime, { fold: 0, ...options }) }),
  );
}; */

function drawPianoroll(options) {
  const { drawTime, ...rest } = options;
  __pianoroll({ ...getDrawOptions(drawTime), ...rest });
}

// polar coords -> xy
function fromPolar(angle, radius, cx, cy) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return [cx + Math.cos(radians) * radius, cy + Math.sin(radians) * radius];
}

const xyOnSpiral = (angle, margin, cx, cy, rotate = 0) => fromPolar((angle + rotate) * 360, margin * angle, cx, cy); // TODO: logSpiral

// draw spiral / segment of spiral
function spiralSegment(options) {
  let {
    ctx,
    from = 0,
    to = 3,
    margin = 50,
    cx = 100,
    cy = 100,
    rotate = 0,
    thickness = margin / 2,
    color = getTheme().foreground,
    cap = 'round',
    stretch = 1,
    fromOpacity = 1,
    toOpacity = 1,
  } = options;
  from *= stretch;
  to *= stretch;
  rotate *= stretch;
  ctx.lineWidth = thickness;
  ctx.lineCap = cap;
  ctx.strokeStyle = color;
  ctx.globalAlpha = fromOpacity;

  ctx.beginPath();
  let [sx, sy] = xyOnSpiral(from, margin, cx, cy, rotate);
  ctx.moveTo(sx, sy);

  const increment = 1 / 60;
  let angle = from;
  while (angle <= to) {
    const [x, y] = xyOnSpiral(angle, margin, cx, cy, rotate);
    //ctx.lineWidth = angle*thickness;
    ctx.globalAlpha = ((angle - from) / (to - from)) * toOpacity;
    ctx.lineTo(x, y);
    angle += increment;
  }
  ctx.stroke();
}

function drawSpiral(options) {
  let {
    stretch = 1,
    size = 80,
    thickness = size / 2,
    cap = 'butt', // round butt squar,
    inset = 3, // start angl,
    playheadColor = '#ffffff',
    playheadLength = 0.02,
    playheadThickness = thickness,
    padding = 0,
    steady = 1,
    activeColor = getTheme().foreground,
    inactiveColor = getTheme().gutterForeground,
    colorizeInactive = 0,
    fade = true,
    // logSpiral = true,
    ctx,
    time,
    haps,
    drawTime,
    id,
  } = options;

  if (id) {
    haps = haps.filter((hap) => hap.hasTag(id));
  }

  const [w, h] = [ctx.canvas.width, ctx.canvas.height];
  ctx.clearRect(0, 0, w * 2, h * 2);
  const [cx, cy] = [w / 2, h / 2];
  const settings = {
    margin: size / stretch,
    cx,
    cy,
    stretch,
    cap,
    thickness,
  };

  const playhead = {
    ...settings,
    thickness: playheadThickness,
    from: inset - playheadLength,
    to: inset,
    color: playheadColor,
  };

  const [min] = drawTime;
  const rotate = steady * time;
  haps.forEach((hap) => {
    const isActive = hap.whole.begin <= time && hap.endClipped > time;
    const from = hap.whole.begin - time + inset;
    const to = hap.endClipped - time + inset - padding;
    const hapColor = hap.value?.color || activeColor;
    const color = colorizeInactive || isActive ? hapColor : inactiveColor;
    const opacity = fade ? 1 - Math.abs((hap.whole.begin - time) / min) : 1;
    spiralSegment({
      ctx,
      ...settings,
      from,
      to,
      rotate,
      color,
      fromOpacity: opacity,
      toOpacity: opacity,
    });
  });
  spiralSegment({
    ctx,
    ...playhead,
    rotate,
  });
}

/**
 * Displays a spiral visual.
 *
 * @name spiral
 * @tags visualization
 * @param {object} options Object containing all the optional following parameters as key value pairs:
 * @param {number} options.stretch controls the rotations per cycle ratio, where 1 = 1 cycle / 360 degrees
 * @param {number} options.size the diameter of the spiral
 * @param {number} options.thickness line thickness
 * @param {string} options.cap style of line ends: butt (default), round, square
 * @param {string} options.inset number of rotations before spiral starts (default 3)
 * @param {string} options.playheadColor color of playhead, defaults to white
 * @param {number} options.playheadLength length of playhead in rotations, defaults to 0.02
 * @param {number} options.playheadThickness thickness of playheadrotations, defaults to thickness
 * @param {number} options.padding space around spiral
 * @param {number} options.steady steadyness of spiral vs playhead. 1 = spiral doesn't move, playhead does.
 * @param {number} options.activeColor color of active segment. defaults to foreground of theme
 * @param {number} options.inactiveColor color of inactive segments. defaults to gutterForeground of theme
 * @param {boolean} options.colorizeInactive wether or not to colorize inactive segments, defaults to 0
 * @param {boolean} options.fade wether or not past and future should fade out. defaults to 1
 * @param {boolean} options.logSpiral wether or not the spiral should be logarithmic. defaults to 0
 * @returns {Pattern}
 * @example
 * note("c2 a2 eb2")
 * .euclid(5,8)
 * .s('sawtooth')
 * .lpenv(4).lpf(300)
 * ._spiral({ steady: .96 })
 */
Pattern.prototype.spiral = function (options = {}) {
  return this.onPaint((ctx, time, haps, drawTime) => drawSpiral({ ctx, time, haps, drawTime, ...options }));
};

const c = midiToFreq(36);

const circlePos = (cx, cy, radius, angle) => {
  angle = angle * Math.PI * 2;
  const x = Math.sin(angle) * radius + cx;
  const y = Math.cos(angle) * radius + cy;
  return [x, y];
};

const freq2angle = (freq, root) => {
  return 0.5 - (Math.log2(freq / root) % 1);
};

function pitchwheel({
  haps,
  ctx,
  id,
  hapcircles = 1,
  circle = 0,
  edo = 12,
  root = c,
  thickness = 3,
  hapRadius = 6,
  mode = 'flake',
  margin = 10,
} = {}) {
  const connectdots = mode === 'polygon';
  const centerlines = mode === 'flake';
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  const color = getTheme().foreground;

  const size = Math.min(w, h);
  const radius = size / 2 - thickness / 2 - hapRadius - margin;
  const centerX = w / 2;
  const centerY = h / 2;

  if (id) {
    haps = haps.filter((hap) => hap.hasTag(id));
  }
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = 1;
  ctx.lineWidth = thickness;

  if (circle) {
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
    ctx.stroke();
  }

  if (edo) {
    edo = haps.length >= 1 && haps[0].value && haps[0].value.edo ? haps[0].value.edo : edo;
    root = haps.length >= 1 && haps[0].value && haps[0].value.root ? haps[0].value.root : root;
    const degreeIndexes =
      haps.length >= 1 && haps[0].value && haps[0].value.degreeIndexes ? haps[0].value.degreeIndexes : null;
    const intLabels = haps.length >= 1 && haps[0].value && haps[0].value.intLabels ? haps[0].value.intLabels : null;
    ctx.font = '20px sans-serif';
    const label = `${edo} EDO`;
    // Draw EDO label:
    ctx.fillText(label, centerX + radius - ctx.measureText(label).width + 15, centerY + radius);
    Array.from({ length: edo }, (_, i) => {
      const angle = freq2angle(root * Math.pow(2, i / edo), root);

      const [x, y] = circlePos(centerX, centerY, radius, angle);
      ctx.beginPath();
      // Draw interval label for degree i when it exists:
      if (degreeIndexes === null || degreeIndexes.includes(i)) {
        ctx.globalAlpha = 1;
        ctx.arc(x, y, hapRadius, 0, 2 * Math.PI);
        if (intLabels !== null) {
          const degree = degreeIndexes.indexOf(i);
          if (intLabels[degree]) {
            if (angle < 0.32 && angle > 0.125) {
              ctx.fillText(intLabels[degree], x - 34, y);
            } else {
              if (angle < 0.1 && angle > -1.125) {
                ctx.fillText(intLabels[degree], x - 7, y - 12);
              } else {
                ctx.fillText(intLabels[degree], x + 9, y);
              }
            }
          }
        }
      } else {
        ctx.globalAlpha = 0.15;
        ctx.arc(x, y, hapRadius, 0, 2 * Math.PI);
      }
      ctx.fill();
    });
    ctx.stroke();
  }

  let shape = [];
  ctx.lineWidth = hapRadius;
  haps.forEach((hap) => {
    let freq;
    try {
      freq = getFrequency(hap);
    } catch (err) {
      return;
    }
    const angle = freq2angle(freq, root);
    const [x, y] = circlePos(centerX, centerY, radius, angle);
    const hapColor = hap.value.color || color;
    ctx.strokeStyle = hapColor;
    ctx.fillStyle = hapColor;
    const { velocity = 1, gain = 1 } = hap.value || {};
    const alpha = velocity * gain;
    ctx.globalAlpha = alpha;
    shape.push([x, y, angle, hapColor, alpha]);
    ctx.beginPath();
    if (hapcircles) {
      ctx.moveTo(x + hapRadius, y);
      ctx.arc(x, y, hapRadius, 0, 2 * Math.PI);
      ctx.fill();
    }
    if (centerlines) {
      ctx.moveTo(centerX, centerY);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  ctx.strokeStyle = color;
  ctx.globalAlpha = 1;
  if (connectdots && shape.length) {
    shape = shape.sort((a, b) => a[2] - b[2]);
    ctx.beginPath();
    ctx.moveTo(shape[0][0], shape[0][1]);
    shape.forEach(([x, y, _, color, alpha]) => {
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineTo(x, y);
    });
    ctx.lineTo(shape[0][0], shape[0][1]);
    ctx.stroke();
  }

  return;
}

/**
 * Renders a pitch circle to visualize frequencies within one octave
 * @name pitchwheel
 * @tags visualization
 * @param {object} options
 * @param {number} options.hapcircles
 * @param {number} options.circle
 * @param {number} options.edo
 * @param {string} options.root
 * @param {number} options.thickness
 * @param {number} options.hapRadius
 * @param {string} options.mode
 * @param {number} options.margin
 * @returns {Pattern}
 * @example
 * n("0 .. 12").scale("C:chromatic")
 * .s("sawtooth")
 * .lpf(500)
 * ._pitchwheel()
 */
Pattern.prototype.pitchwheel = function (options = {}) {
  let { ctx = getDrawContext(), id = 1 } = options;
  return this.tag(id).onPaint((_, time, haps) =>
    pitchwheel({
      ...options,
      time,
      ctx,
      haps: haps.filter((hap) => hap.isActive(time)),
      id,
    }),
  );
};

/*
print.mjs - prints hap values to the console or a scrollable inline widget
Copyright (C) 2022 Strudel contributors - see
<https://codeberg.org/uzu/strudel/src/branch/main/packages/draw/print.mjs> This
program is free software: you can redistribute it and/or modify it under the
terms of the GNU Affero General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version. This program is distributed in the hope that it will be useful, but
WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for
more details. You should have received a copy of the GNU Affero General Public
License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const printed = {};

// counts .print() calls within one synchronous evaluation, then resets for the
// next
let printIndex = 0;
let printIndexResetQueued = false;
function nextPrintIndex() {
  const index = printIndex++;
  if (!printIndexResetQueued) {
    printIndexResetQueued = true;
    queueMicrotask(() => {
      printIndex = 0;
      printIndexResetQueued = false;
    });
  }
  return index;
}

function formatTime(hap, round, padding) {
  const begin = hap.wholeOrPart().begin;
  if (round === 0) {
    return String(begin.sam().valueOf()).padEnd(padding);
  }
  const factor = 10 ** round;
  const time = Math.round(begin.valueOf() * factor) / factor;
  return String(time).padEnd(padding + round + 1);
}

function appendLine(el, text, maxLines) {
  const line = document.createElement('div');
  line.textContent = text;
  el.appendChild(line);
  while (el.childElementCount > maxLines) {
    el.removeChild(el.firstChild);
  }
  if (el.follow) {
    el.scrollTop = el.scrollHeight;
  }
}

/**
 * Prints the values of a pattern's events. Without a leading underscore, prints
 * to the existing console panel, labeled with its position among other
 * `print()` calls, e.g. `[print(line:1)]`. With the `_` prefix, it shows a
 * scrollable widget inside the code instead, and its content resets on
 * every (re-)evaluation.
 *
 * @name print
 * @tags visualization
 * @param {object} options object that may have the following arguments
 * @param {number} options.width widget width in px, `_print` only. defaults to 600
 * @param {number} options.height widget height in px, `_print` only. defaults to 100
 * @param {number} options.maxLines max lines kept, `_print` only. defaults to 500
 * @param {number} options.round decimal digits for the event time. defaults to 4. `0`
 *     shows only the cycle
 * @param {number} options.padding integer digits reserved for the cycle, so it stays
 *     aligned once cycles reach 10 or 100. defaults to 3
 * @returns {Pattern}
 * @example
 * s("bd sd hh cp").print()
 * @example
 * s("bd sd hh*2 cp")._print({ round: 5 })
 */
Pattern.prototype.print = function (options = {}) {
  const { el, id = 1, maxLines = 500, round = 4, padding = 3 } = options;
  if (!el) {
    const label = `print(line:${nextPrintIndex() + 1})`;
    return this.onTrigger((hap) => {
      logger(`[${label}] ${formatTime(hap, round, padding)}: ${stringifyValues(hap.value, true)}`);
    }, false);
  }
  printed[id] = new WeakSet();
  return this.draw(
    (haps) => {
      haps
        .filter((hap) => !printed[id].has(hap))
        .forEach((hap) => {
          printed[id].add(hap);
          appendLine(el, `${formatTime(hap, round, padding)}: ${stringifyValues(hap.value, true)}`, maxLines);
        });
    },
    { lookbehind: 0, lookahead: 0, id },
  );
};

export { Drawer as D, Framer as F, __pianoroll as _, angle as a, rescale as b, cleanupDraw as c, getComputedPropertyValue as d, getTheme as e, fill as f, getDrawContext as g, h, setTheme as i, getDrawOptions as j, getPunchcardPainter as k, drawPianoroll as l, moveXY as m, pitchwheel as n, pianoroll as p, r, smear as s, w, x, y, zoomIn as z };
