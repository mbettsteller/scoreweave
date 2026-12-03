if (typeof DelayNode !== 'undefined') {
  class FeedbackDelayNode extends DelayNode {
    constructor(ac, wet, time, feedback) {
      super(ac);
      wet = Math.abs(wet);
      this.delayTime.value = time;

      this.feedbackGain = ac.createGain();
      this.feedbackGain.gain.value = Math.min(Math.abs(feedback), 0.995);
      this.feedback = this.feedbackGain.gain;

      this.delayGain = ac.createGain();
      this.delayGain.gain.value = wet;

      this.connect(this.feedbackGain);
      this.connect(this.delayGain);
      this.feedbackGain.connect(this);

      this.connect = (target) => this.delayGain.connect(target);
      return this;
    }
    start(t) {
      this.delayGain.gain.setValueAtTime(this.delayGain.gain.value, t + this.delayTime.value);
    }
  }

  BaseAudioContext.prototype.createFeedbackDelay = function (wet, time, feedback) {
    return new FeedbackDelayNode(this, wet, time, feedback);
  };
}

/*
nodePools.mjs - Helper functions related to pooling and re-using audio nodes

Copyright (C) 2025 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/nodePools.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const nodePools = new Map();
const POOL_KEY = Symbol('nodePoolKey');

const isPoolable = (node) => !!node[POOL_KEY];

const clearNodePool = () => {
  for (const pool of nodePools) {
    for (const node of pool) {
      if (node instanceof AudioNode) {
        releaseAudioNode(node);
      }
    }
  }
  nodePools.clear();
};

const getNodeTime = (node) => {
  return node.context?.currentTime ?? 0;
};

const getParams = (node) => {
  const params = new Set();
  node.parameters?.forEach((param) => params.add(param));
  const visited = new Set(); // prioritize deepest definition
  let proto = node;
  // Move up the prototype chain
  while (proto !== Object.prototype) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (visited.has(key)) continue;
      visited.add(key);
      const value = node[key];
      if (value instanceof AudioParam) {
        params.add(value);
      }
    }
    proto = Object.getPrototypeOf(proto);
  }
  return params;
};

const releaseNodeToPool = (node) => {
  node.disconnect();
  if (node instanceof AudioScheduledSourceNode) {
    // not reusable
    return;
  }
  const key = node[POOL_KEY];
  if (key == null) return;
  const now = getNodeTime(node);
  getParams(node).forEach((param) => param.cancelScheduledValues(now));
  const pool = nodePools.get(key) ?? [];
  pool.push(new WeakRef(node));
  nodePools.set(key, pool);
};

// Audio worklets are given a grace period to survive (`return true`) after
// being released. This concludes at time `end + 0.5`. We test here whether we are
// within some safe distance of that (`end + 0.45`) and if so, permit the node to be
// released. This helps to prevent race conditions between node termination and node
// re-use
const isNodeAlive = (node) => {
  // Skip check if node is not a worklet
  if (!(node instanceof AudioWorkletNode)) return true;
  const now = getNodeTime(node);
  const end = node?.parameters?.get('end').value ?? 0;
  return now < end + 0.45;
};

// Attempt to get node from the pool. If this fails, fall back
// to building it with the factory
const getNodeFromPool = (key, factory) => {
  const pool = nodePools.get(key) ?? [];
  let node;
  let found = false;
  while (pool.length) {
    const ref = pool.pop();
    node = ref?.deref();
    if (node != null && isNodeAlive(node)) {
      found = true;
      break;
    }
  }
  if (!found) {
    node = factory();
  }
  node[POOL_KEY] = key;
  return node;
};

/*
clockbridge.mjs
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/index.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

// thanks freya https://youtu.be/LSNQuFEDOyQ?si=ukZI2IGgWV_NDZzP&t=2979
function expDecay(a, b, decay, dt) {
  return b + (a - b) * Math.exp(-decay * dt);
}

// translates between audio and performance clock
class ClockBridge {
  p; // smoothed clock offset
  lastTime;
  audioContext;
  constructor(audioContext) {
    this.audioContext = audioContext;
  }
  // delta between audio and performance time in ms
  getOffset() {
    const { contextTime, performanceTime } = this.audioContext.getOutputTimestamp();
    if (!contextTime || !performanceTime) {
      return;
    }
    const offset = performanceTime - contextTime * 1000; // clock offset in ms
    const dt = performanceTime - (this.lastTime ?? performanceTime); // delta time since last hap
    const deprivation = offset - this.p;
    // when the system sleeps, the audio and system clock get jumbled
    // so we dont smooth if the jump is too high, to snap the offset
    if (Math.abs(deprivation) > 20) {
      console.log(`[ClockBridge] snap with ${(deprivation / 1000).toFixed(2)}s deprivation`);
      this.p = offset;
    } else {
      const decay = 1 / 10000; // how fast offset changes have an effect
      this.p = expDecay(this.p ?? offset, offset, decay, dt); // smooth clock offset
    }
    this.lastTime = performanceTime;
    return this.p;
  }
  getPerformanceTime(audioContextTime) {
    const offset = this.getOffset();
    return audioContextTime * 1000 + offset; // this is now correct in performance time (ms)
  }
  getAudioContextTime(performanceTime) {
    const offset = this.getOffset();
    return (performanceTime - offset) / 1000; // this is now correct in audio context time (seconds)
  }
}

/*
audioContext.mjs - Audio Context manager

Sets up a common and accessible audio context for all superdough operations

Copyright (C) 2025 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/audiocontext.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


let audioContext, clockBridge;

const setDefaultAudioContext = () => {
  return setAudioContext(new AudioContext());
};

const setAudioContext = (context) => {
  // Existing nodes in the node pool contain references to the previous AudioContext,
  // so all the nodes in the pool must be cleared when we set a new AudioContext.
  clearNodePool();
  if (audioContext && audioContext.state !== 'closed') {
    audioContext.close();
  }
  audioContext = context;
  clockBridge = new ClockBridge(audioContext);
  return audioContext;
};

const getAudioContext = () => {
  if (!audioContext) {
    return setDefaultAudioContext();
  }

  return audioContext;
};

function getClockBridge() {
  if (!clockBridge) {
    getAudioContext(); // creates clockBridge
  }
  return clockBridge;
}

function getAudioContextCurrentTime() {
  return getAudioContext().currentTime;
}

let log = (msg) => console.log(msg);

function errorLogger(e, origin = 'superdough') {
  if (process.env.NODE_ENV === 'development') {
    console.error(e);
  }
  logger(`[${origin}] error: ${e.message}`);
}

const logger = (...args) => log(...args);

const setLogger = (fn) => {
  log = fn;
};

let noiseCache = {};

// lazy generates noise buffers and keeps them forever
function getNoiseBuffer(type, density) {
  const ac = getAudioContext();
  if (noiseCache[type]) {
    return noiseCache[type];
  }
  const bufferSize = 2 * ac.sampleRate;
  const noiseBuffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
  const output = noiseBuffer.getChannelData(0);
  let lastOut = 0;
  let b0, b1, b2, b3, b4, b5, b6;
  b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0.0;

  for (let i = 0; i < bufferSize; i++) {
    if (type === 'white') {
      output[i] = Math.random() * 2 - 1;
    } else if (type === 'brown') {
      let white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
    } else if (type === 'pink') {
      let white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      output[i] *= 0.11;
      b6 = white * 0.115926;
    } else if (type === 'crackle') {
      const probability = density * 0.01;
      if (Math.random() < probability) {
        output[i] = Math.random() * 2 - 1;
      } else {
        output[i] = 0;
      }
    }
  }

  // Prevent caching to randomize crackles
  if (type !== 'crackle') noiseCache[type] = noiseBuffer;
  return noiseBuffer;
}

// expects one of noises as type
function getNoiseOscillator(type = 'white', t, density = 0.02) {
  const ac = getAudioContext();
  const o = ac.createBufferSource();
  o.buffer = getNoiseBuffer(type, density);
  o.loop = true;
  o.start(t);
  return {
    node: o,
    stop: (time) => o.stop(time),
  };
}

function getNoiseMix(inputNode, wet, t) {
  const noiseOscillator = getNoiseOscillator('pink', t);
  const noiseMix = drywet(inputNode, noiseOscillator.node, wet);
  onceEnded(noiseOscillator.node, () => {
    releaseAudioNode(noiseOscillator.node);
  });
  return {
    node: noiseMix.node,
    stop: (time) => noiseOscillator?.stop(time),
    teardown: noiseMix.teardown,
  };
}

// currently duplicate with core util.mjs to skip dependency
// TODO: add separate util module?

const tokenizeNote = (note) => {
  if (typeof note !== 'string') {
    return [];
  }
  const [pc, acc = '', oct] = note.match(/^([a-gA-G])([#bsf]*)(-?[0-9]*)$/)?.slice(1) || [];
  if (!pc) {
    return [];
  }
  return [pc, acc, oct ? Number(oct) : undefined];
};
const chromas = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const accs = { '#': 1, b: -1, s: 1, f: -1 };

const getAccidentalsOffset = (accidentals) => {
  return accidentals?.split('').reduce((o, char) => o + accs[char], 0) || 0;
};

const noteToMidi = (note, defaultOctave = 3) => {
  const [pc, acc, oct = defaultOctave] = tokenizeNote(note);
  if (!pc) {
    throw new Error('not a note: "' + note + '"');
  }
  const chroma = chromas[pc.toLowerCase()];
  const offset = getAccidentalsOffset(acc);
  return (Number(oct) + 1) * 12 + chroma + offset;
};
const midiToFreq = (n) => {
  return Math.pow(2, (n - 69) / 12) * 440;
};
const clamp = (num, min, max) => Math.min(Math.max(num, min), max);

const freqToMidi = (freq) => {
  return (12 * Math.log(freq / 440)) / Math.LN2 + 69;
};

const valueToMidi = (value, fallbackValue) => {
  if (typeof value !== 'object') {
    throw new Error('valueToMidi: expected object value');
  }
  let { freq, note } = value;
  if (typeof freq === 'number') {
    return freqToMidi(freq);
  }
  if (typeof note === 'string') {
    return noteToMidi(note);
  }
  if (typeof note === 'number') {
    return note;
  }
  return fallbackValue;
};

function nanFallback(value, fallback = 0, silent) {
  if (isNaN(Number(value))) {
    !silent && logger(`"${value}" is not a number, falling back to ${fallback}`, 'warning');
    return fallback;
  }
  return value;
}
// modulo that works with negative numbers e.g. _mod(-1, 3) = 2. Works on numbers (rather than patterns of numbers, as @mod@ from pattern.mjs does)
const _mod$1 = (n, m) => ((n % m) + m) % m;

// round to nearest int, negative numbers will output a subtracted index
const getSoundIndex = (n, numSounds) => {
  return _mod$1(Math.round(nanFallback(n, 0)), numSounds);
};

function cycleToSeconds(cycle, cps) {
  return cycle / cps;
}

// deduces relevant info for sample loading from hap.value and sample definition
// it encapsulates the core sampler logic into a pure and synchronous function
// hapValue: Hap.value, bank: sample bank definition for sound "s" (values in strudel.json format)
function getCommonSampleInfo(hapValue, bank) {
  const { s, n = 0 } = hapValue;
  let midi = valueToMidi(hapValue, 36);
  let transpose = midi - 36; // C3 is middle C;
  let url;
  let index = 0;
  if (Array.isArray(bank)) {
    index = getSoundIndex(n, bank.length);
    url = bank[index];
  } else {
    const midiDiff = (noteA) => noteToMidi(noteA) - midi;
    // object format will expect keys as notes
    const closest = Object.keys(bank)
      .filter((k) => !k.startsWith('_'))
      .reduce(
        (closest, key, j) => (!closest || Math.abs(midiDiff(key)) < Math.abs(midiDiff(closest)) ? key : closest),
        null,
      );
    transpose = -midiDiff(closest); // semitones to repitch
    index = getSoundIndex(n, bank[closest].length);
    url = bank[closest][index];
  }
  const label = `${s}:${index}`;
  return { transpose, url, index, midi, label };
}

/** Selects entries from `source` and renames them via `map`
 * @tags internals
 * @param {object} source
 * @param {*} map
 * @returns {*}
 */
const pickAndRename = (source, map) => {
  return Object.fromEntries(Object.entries(map).map(([newKey, oldKey]) => [newKey, source[oldKey]]));
};

const getBaseURL = (url) => {
  try {
    // For real URLs
    return new URL('.', new URL(url)).href.replace(/\/$/, ''); // removes trailing slash
  } catch {
    // For pseudo URLS
    return url.split('/').slice(0, -1).join('/');
  }
};

const noises = ['pink', 'white', 'brown', 'crackle'];

function gainNode(value, audioContext = getAudioContext()) {
  const node = audioContext.createGain();
  node.gain.value = value;
  return node;
}

// this helper makes sure the audio context is "used", meaning it outputs something
// this prevents the browser from throttling timing accuracy
// it happened when only midi was running, the clock got more drifty without this
let constantNode, constantNodeAudioContext;
function ensureMinimalOutput() {
  if (constantNode && constantNodeAudioContext === getAudioContext()) {
    return;
  }
  constantNodeAudioContext = getAudioContext();
  constantNode = new ConstantSourceNode(constantNodeAudioContext);
  constantNode.offset.value = 1e-7;
  constantNode.connect(constantNodeAudioContext.destination);
  constantNode.start();
}

function effectSend(input, effect, wet) {
  const send = gainNode(wet);
  input.connect(send);
  send.connect(effect);
  return send;
}

const getSlope = (y1, y2, x1, x2) => {
  const denom = x2 - x1;
  if (denom === 0) {
    return 0;
  }
  return (y2 - y1) / (x2 - x1);
};

function getWorklet(ac, processor, params, config) {
  const node = new AudioWorkletNode(ac, processor, config);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) {
      node.parameters.get(key).value = value;
    }
  });
  return node;
}

const getParamADSR = (
  param,
  attack,
  decay,
  sustain,
  release,
  // min = value at start of attack, max = value at end of attack; it is possible that max < min
  min,
  max,
  begin,
  end,
  //exponential works better for frequency modulations (such as filter cutoff) due to human ear perception
  curve = 'exponential',
) => {
  attack = nanFallback(attack);
  decay = nanFallback(decay);
  sustain = nanFallback(sustain);
  release = nanFallback(release);
  const ramp = curve === 'exponential' ? 'exponentialRampToValueAtTime' : 'linearRampToValueAtTime';
  if (curve === 'exponential') {
    min = min === 0 ? 0.001 : min;
    max = max === 0 ? 0.001 : max;
  }
  const range = max - min;
  const sustainVal = min + sustain * range;
  const duration = end - begin;

  const envValAtTime = (time) => {
    let val;
    if (attack > time) {
      val = time * getSlope(min, max, 0, attack) + min;
    } else {
      val = (time - attack) * getSlope(max, sustainVal, 0, decay) + max;
    }
    if (curve === 'exponential') {
      val = val || 0.001;
    }
    return val;
  };

  param.setValueAtTime(min, begin);
  if (attack > duration) {
    //attack
    param[ramp](envValAtTime(duration), end);
  } else if (attack + decay > duration) {
    //attack
    param[ramp](envValAtTime(attack), begin + attack);
    //decay
    param[ramp](envValAtTime(duration), end);
  } else {
    //attack
    param[ramp](envValAtTime(attack), begin + attack);
    //decay
    param[ramp](envValAtTime(attack + decay), begin + attack + decay);
    //sustain
    param.setValueAtTime(sustainVal, end);
  }
  //release
  param[ramp](min, end + release);
};

function getModulationShapeInput(val) {
  if (typeof val === 'number') {
    return val % 5;
  }
  return { tri: 0, triangle: 0, sine: 1, ramp: 2, saw: 3, square: 4 }[val] ?? 0;
}

function getEnvelope(audioContext, properties = {}) {
  return getWorklet(audioContext, 'envelope-processor', properties);
}

function getLfo(audioContext, properties = {}) {
  const {
    shape = 0,
    begin = 0,
    end = 0,
    time,
    depth = 1,
    dcoffset = -0.5,
    frequency = 1,
    skew = 0.5,
    phaseoffset = 0,
    curve = 1,
    min,
    max,
    ...props
  } = properties;

  const lfoprops = {
    begin,
    end,
    time: time ?? begin,
    depth,
    dcoffset,
    frequency,
    skew,
    phaseoffset,
    curve,
    shape: getModulationShapeInput(shape),
    min: min ?? dcoffset * depth,
    max: max ?? dcoffset * depth + depth,
    ...props,
  };

  return getWorklet(audioContext, 'lfo-processor', lfoprops);
}

function getCompressor(ac, threshold, ratio, knee, attack, release) {
  const node = getNodeFromPool('compressor', () => new DynamicsCompressorNode(ac, {}));
  const options = {
    threshold: threshold ?? -3,
    ratio: ratio ?? 10,
    knee: knee ?? 10,
    attack: attack ?? 0.005,
    release: release ?? 0.05,
  };
  Object.entries(options).forEach(([key, value]) => {
    node[key].value = value;
  });
  return node;
}

// changes the default values of the envelope based on what parameters the user has defined
// so it behaves more like you would expect/familiar as other synthesis tools
// ex: sound(val).decay(val) will behave as a decay only envelope. sound(val).attack(val).decay(val) will behave like an "ad" env, etc.

const getADSRValues = (params, curve = 'linear', defaultValues) => {
  const envmin = curve === 'exponential' ? 0.001 : 0.001;
  const releaseMin = 0.01;
  const envmax = 1;
  const [a, d, s, r] = params;
  if (a == null && d == null && s == null && r == null) {
    return defaultValues ?? [envmin, envmin, envmax, releaseMin];
  }

  const sustain = s != null ? s : (a != null && d == null) || (a == null && d == null) ? envmax : envmin;
  return [Math.max(a ?? 0, envmin), Math.max(d ?? 0, envmin), Math.min(sustain, envmax), Math.max(r ?? 0, releaseMin)];
};

function getParamLfo(audioContext, param, start, end, lfoValues) {
  let { defaultDepth = 1, depth, dcoffset, ...getLfoInputs } = lfoValues;
  if (depth == null) {
    const hasLFOParams = Object.values(getLfoInputs).some((v) => v != null);
    depth = hasLFOParams ? defaultDepth : 0;
  }
  let lfo;
  if (depth) {
    lfo = getLfo(audioContext, {
      begin: start,
      end,
      depth,
      dcoffset,
      ...getLfoInputs,
    });
    lfo.connect(param);
  }
  return lfo;
}

// helper utility for applying standard modulators to a parameter
function applyParameterModulators(audioContext, param, start, end, envelopeValues, lfoValues) {
  let { amount, offset, defaultAmount = 1, curve = 'linear', values, holdEnd, defaultValues } = envelopeValues;

  if (amount == null) {
    const hasADSRParams = values.some((p) => p != null);
    amount = hasADSRParams ? defaultAmount : 0;
  }

  const min = offset ?? 0;
  const max = amount + min;
  const diff = Math.abs(max - min);
  if (diff) {
    const [attack, decay, sustain, release] = getADSRValues(values, curve, defaultValues);
    getParamADSR(param, attack, decay, sustain, release, min, max, start, holdEnd, curve);
  }
  const lfo = getParamLfo(audioContext, param, start, end, lfoValues);
  return lfo;
}
function createFilter(context, start, end, params, cps, cycle) {
  let {
    frequency,
    anchor,
    env,
    type,
    model,
    q = 1,
    drive = 0.69,
    depth,
    depthfrequency,
    dcoffset = -0.5,
    skew,
    shape,
    rate,
    sync,
  } = params;

  let frequencyParam, filter;
  if (model === 'ladder' && type === 'lowpass') {
    filter = getWorklet(context, 'ladder-processor', { frequency, q, drive });
    frequencyParam = filter.parameters.get('frequency');
  } else {
    const factory = () => context.createBiquadFilter();
    filter = getNodeFromPool('filter', factory);
    filter.type = type;
    Object.entries({ Q: q, frequency }).forEach(([key, value]) => {
      filter[key].value = value;
    });
    frequencyParam = filter.frequency;
  }
  const envelopeValues = [params.attack, params.decay, params.sustain, params.release];
  const [attack, decay, sustain, release] = getADSRValues(envelopeValues, 'exponential', [0.005, 0.14, 0, 0.1]);
  // envelope is active when any of these values is set
  const hasEnvelope = [...envelopeValues, env].some((v) => v !== undefined);
  // Apply ADSR to filter frequency
  if (hasEnvelope) {
    env = nanFallback(env, 1, true);
    anchor = nanFallback(anchor, 0, true);
    const envAbs = Math.abs(env);
    const offset = envAbs * anchor;
    let min = clamp(2 ** -offset * frequency, 0, 20000);
    let max = clamp(2 ** (envAbs - offset) * frequency, 0, 20000);
    if (env < 0) [min, max] = [max, min];
    getParamADSR(frequencyParam, attack, decay, sustain, release, min, max, start, end, 'exponential');
  }

  if (sync != null) {
    rate = cps * sync;
  }
  const hasLFO = [depth, depthfrequency, skew, shape, rate].some((v) => v !== undefined);
  let lfo;
  if (hasLFO) {
    depth = depth ?? 1;
    const time = cycle / cps;
    const modDepth = depthfrequency ?? (depth ?? 1) * frequency;
    const lfoValues = {
      depth: modDepth,
      dcoffset,
      skew,
      shape,
      frequency: rate ?? cps,
      min: -frequency + 30,
      max: 20000 - frequency,
      time,
      curve: 1,
    };
    lfo = getParamLfo(context, frequencyParam, start, end, lfoValues);
  }

  return { filter, lfo };
}

// stays 1 until .5, then fades out
let wetfade = (d) => (d < 0.5 ? 1 : 1 - (d - 0.5) / 0.5);

// mix together dry and wet nodes. 0 = only dry 1 = only wet
// still not too sure about how this could be used more generally...
function drywet(dry, wet, wetAmount = 0) {
  const ac = getAudioContext();
  if (!wetAmount) {
    return dry;
  }
  let dry_gain = ac.createGain();
  let wet_gain = ac.createGain();
  dry.connect(dry_gain);
  wet.connect(wet_gain);
  dry_gain.gain.value = wetfade(wetAmount);
  wet_gain.gain.value = wetfade(1 - wetAmount);
  let mix = ac.createGain();
  dry_gain.connect(mix);
  wet_gain.connect(mix);
  return {
    node: mix,
    teardown: () => {
      releaseAudioNode(dry_gain);
      releaseAudioNode(wet_gain);
      // it is not the responsability of drywet
      // to call `releaseAudioNode` on
      // the 2 external args dry and wet
      dry.disconnect(dry_gain);
      wet.disconnect(wet_gain);
    },
  };
}

let curves = ['linear', 'exponential'];
function getPitchEnvelope(param, value, t, holdEnd) {
  // envelope is active when any of these values is set
  const hasEnvelope = value.pattack ?? value.pdecay ?? value.psustain ?? value.prelease ?? value.penv;
  if (hasEnvelope === undefined) {
    return;
  }
  const penv = nanFallback(value.penv, 1, true);
  const curve = curves[value.pcurve ?? 0];
  let [pattack, pdecay, psustain, prelease] = getADSRValues(
    [value.pattack, value.pdecay, value.psustain, value.prelease],
    curve,
    [0.2, 0.001, 1, 0.001],
  );
  let panchor = value.panchor ?? psustain;
  const cents = penv * 100; // penv is in semitones
  const min = 0 - cents * panchor;
  const max = cents - cents * panchor;
  getParamADSR(param, pattack, pdecay, psustain, prelease, min, max, t, holdEnd, curve);
}

function getVibratoOscillator(param, value, t) {
  const { vibmod = 0.5, vib } = value;
  let vibratoOscillator;
  if (vib > 0) {
    vibratoOscillator = getAudioContext().createOscillator();
    vibratoOscillator.frequency.value = vib;
    const gain = getAudioContext().createGain();
    // Vibmod is the amount of vibrato, in semitones
    gain.gain.value = vibmod * 100;
    vibratoOscillator.connect(gain);
    gain.connect(param);
    onceEnded(vibratoOscillator, () => {
      releaseAudioNode(gain);
      releaseAudioNode(vibratoOscillator);
    });
    vibratoOscillator.start(t);
    return { stop: (t) => vibratoOscillator.stop(t), nodes: { vib: [vibratoOscillator], vib_gain: [gain] } };
  }
}

function scheduleAtTime(callback, targetTime, audioContext = getAudioContext()) {
  const currentTime = audioContext.currentTime;
  webAudioTimeout(audioContext, callback, currentTime, targetTime);
}
// ConstantSource inherits AudioScheduledSourceNode, which has scheduling abilities
// a bit of a hack, but it works very well :)
function webAudioTimeout(audioContext, onComplete, startTime, stopTime) {
  const constantNode = new ConstantSourceNode(audioContext);

  // Certain browsers requires audio nodes to be connected in order for their onended events
  // to fire, so we _mute it_ and then connect it to the destination
  const zeroGain = gainNode(0, audioContext);
  zeroGain.connect(audioContext.destination);
  constantNode.connect(zeroGain);

  // Schedule the `onComplete` callback to occur at `stopTime`
  onceEnded(constantNode, () => {
    releaseAudioNode(zeroGain);
    releaseAudioNode(constantNode);
    onComplete();
  });
  constantNode.start(startTime);
  constantNode.stop(stopTime);
  return constantNode;
}

const mod = (freq, type = 'sine') => {
  const ctx = getAudioContext();
  let osc;
  if (noises.includes(type)) {
    osc = ctx.createBufferSource();
    osc.buffer = getNoiseBuffer(type, 2);
    osc.loop = true;
  } else {
    osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
  }
  osc.start();
  return osc;
};

const fm = (frequencyparam, harmonicityRatio, wave = 'sine') => {
  const carrfreq = frequencyparam.value;
  const modfreq = carrfreq * harmonicityRatio;
  return { osc: mod(modfreq, wave), freq: modfreq };
};

function applyFM(param, value, begin) {
  const ac = getAudioContext();
  const toStop = []; // fm oscillators we will expose `stop` for
  const fms = {};
  const nodes = {};
  // Matrix
  for (let i = 1; i <= 8; i++) {
    for (let j = 0; j <= 8; j++) {
      let control;
      if (i === j + 1) {
        // Standard fm3 -> fm2 -> fm1 -> param usage
        const iS = i === 1 ? '' : i;
        control = `fmi${iS}`;
      } else {
        control = `fmi${i}${j}`;
      }
      const amt = value[control];
      if (!amt) continue;
      let io = [];
      for (let [isMod, idx] of [
        [true, i], // source
        [false, j], // target
      ]) {
        if (idx === 0) {
          io.push(param);
          continue;
        }
        if (!fms[idx]) {
          const idxS = idx === 1 ? '' : idx;
          const { osc, freq } = fm(param, value[`fmh${idxS}`] ?? 1, value[`fmwave${idxS}`] ?? 'sine');
          toStop.push(osc);
          const toCleanup = [osc]; // nodes we want to cleanup after oscillator `stop`
          const adsr = ['attack', 'decay', 'sustain', 'release'].map((s) => value[`fm${s}${idxS}`]);
          let output = osc;
          if (adsr.some((v) => v !== undefined)) {
            const envGain = ac.createGain();
            const [attack, decay, sustain, release] = getADSRValues(adsr);
            const holdEnd = begin + value.duration;
            const fmEnvelopeType = value[`fmenv${idxS}`] ?? 'exp';
            getParamADSR(
              envGain.gain,
              attack,
              decay,
              sustain,
              release,
              0,
              1,
              begin,
              holdEnd,
              fmEnvelopeType === 'exp' ? 'exponential' : 'linear',
            );
            toCleanup.push(envGain);
            output = osc.connect(envGain);
          }
          fms[idx] = { input: osc.frequency, output, freq, osc, toCleanup };
          nodes[`fm_${idx}`] = [osc];
        }
        const { input, output, freq, osc, toCleanup } = fms[idx];
        const gAmt = gainNode(amt);
        const gFreq = gainNode(freq);
        io.push(isMod ? output.connect(gAmt).connect(gFreq) : input);
        cleanupOnEnd(osc, [...toCleanup, gAmt, gFreq]);
        nodes[`fm_${idx}_gain`] = [gAmt];
      }
      if (!io[1]) {
        logger(
          `[superdough] control ${control} failed to connect FM ${i} to target ${j} due to missing frequency parameter (likely because fm${j} is noise)`,
          'warning',
        );
        continue;
      }
      io[0].connect(io[1]);
    }
  }
  return {
    nodes,
    stop: (t) => toStop.forEach((m) => m?.stop(t)),
  };
}

// Saturation curves

const __squash = (x) => x / (1 + x); // [0, inf) to [0, 1)
const _mod = (n, m) => ((n % m) + m) % m;

const _scurve = (x, k) => ((1 + k) * x) / (1 + k * Math.abs(x));
const _soft = (x, k) => Math.tanh(x * (1 + k));
const _hard = (x, k) => clamp((1 + k) * x, -1, 1);

const _fold = (x, k) => {
  // Closed form folding for audio rate
  let y = (1 + 0.5 * k) * x;
  const window = _mod(y + 1, 4);
  return 1 - Math.abs(window - 2);
};

const _sineFold = (x, k) => Math.sin((Math.PI / 2) * _fold(x, k));

const _cubic = (x, k) => {
  const t = __squash(Math.log1p(k));
  const cubic = (x - (t / 3) * x * x * x) / (1 - t / 3); // normalized to go from (-1, 1)
  return _soft(cubic, k);
};

const _diode = (x, k, asym = false) => {
  const g = 1 + 2 * k; // gain
  const t = __squash(Math.log1p(k));
  const bias = 0.07 * t;
  const pos = _soft(x + bias, 2 * k);
  const neg = _soft(asym ? bias : -x + bias, 2 * k);
  const y = pos - neg;
  // We divide by the derivative at 0 so that the distortion is roughly
  // the identity map near 0 => small values are preserved and undistorted
  const sech = 1 / Math.cosh(g * bias);
  const sech2 = sech * sech; // derivative of soft (i.e. tanh) is sech^2
  const denom = Math.max(1e-8, (asym ? 1 : 2) * g * sech2); // g from chain rule; 2 if both pos/neg have x
  return _soft(y / denom, k);
};

const _asym = (x, k) => _diode(x, k, true);

const _chebyshev = (x, k) => {
  const kl = 10 * Math.log1p(k);
  let tnm1 = 1;
  let tnm2 = x;
  let tn;
  let y = 0;
  for (let i = 1; i < 64; i++) {
    if (i < 2) {
      // Already set inital conditions
      y += i == 0 ? tnm1 : tnm2;
      continue;
    }
    tn = 2 * x * tnm1 - tnm2; // https://en.wikipedia.org/wiki/Chebyshev_polynomials#Recurrence_definition
    tnm2 = tnm1;
    tnm1 = tn;
    if (i % 2 === 0) {
      y += Math.min((1.3 * kl) / i, 2) * tn;
    }
  }
  // Soft clip
  return _soft(y, kl / 20);
};

const distortionAlgorithms = {
  scurve: _scurve,
  soft: _soft,
  hard: _hard,
  cubic: _cubic,
  diode: _diode,
  asym: _asym,
  fold: _fold,
  sinefold: _sineFold,
  chebyshev: _chebyshev,
};
const _algoNames = Object.freeze(Object.keys(distortionAlgorithms));

const getDistortionAlgorithm = (algo) => {
  let index = algo;
  if (typeof algo === 'string') {
    index = _algoNames.indexOf(algo);
    if (index === -1) {
      logger(`[superdough] Could not find waveshaping algorithm ${algo}.
        Available options are ${_algoNames.join(', ')}.
        Defaulting to ${_algoNames[0]}.`);
      index = 0;
    }
  }
  const name = _algoNames[index % _algoNames.length]; // allow for wrapping if algo was a number
  return distortionAlgorithms[name];
};

const getDistortion = (distort, postgain, algorithm) => {
  return getWorklet(getAudioContext(), 'distort-processor', { distort, postgain }, { processorOptions: { algorithm } });
};

const getFrequencyFromValue = (value, defaultNote = 36) => {
  let { note, freq, octave = 0 } = value;
  note = note || defaultNote;
  if (typeof note === 'string') {
    note = noteToMidi(note); // e.g. c3 => 48
  }
  // get frequency
  if (!freq && typeof note === 'number') {
    freq = midiToFreq(note); // + 48);
  }
  freq *= Math.pow(2, octave);
  return Number(freq);
};

// This helper should be used instead of the `node.onended = callback` pattern
// It adds a mechanism to help minimize gc retention
const onceEnded = (node, callback) => {
  const onended = callback;
  node.onended = function cleanup() {
    onended && onended();
    this.onended = null;
  };
};

const releaseAudioNode = (node) => {
  if (node == null) return;

  // check we received an AudioNode
  if (!(node instanceof AudioNode)) {
    throw new Error('releaseAudioNode can only release an AudioNode');
  }

  // https://developer.mozilla.org/en-US/docs/Web/API/AudioNode/disconnect
  node.disconnect();

  // make sure all AudioScheduledSourceNodes are in a stopped state
  // https://developer.mozilla.org/en-US/docs/Web/API/AudioScheduledSourceNode
  if (node instanceof AudioScheduledSourceNode) {
    if (process.env.NODE_ENV === 'development' && node.onended && node.onended.name !== 'cleanup') {
      logger(
        `[superdough] Deprecation warning: it seems your code path is setting 'node.onended = callback' instead of using the onceEnded helper`,
      );
    }
    try {
      node.stop();
    } catch (e) {
      // At the stage, `start` was not called on the node
      // but an `onended` callback releasing resources may exist
      // and we want it to fire :
      // - we force a start/stop cycle so that `onended` gets called
      // - we `lock` the node so that no-one can start it
      node.start(node.context.currentTime + 5); // will never happen
      node.stop();
    }
  }

  // https://www.w3.org/TR/webaudio-1.1/#AudioNode-actively-processing
  // An AudioWorkletNode is actively processing when its AudioWorkletProcessor's [[callable process]]
  // returns true and either its active source flag is true or
  // any AudioNode connected to one of its inputs is actively processing.
  if (node instanceof AudioWorkletNode) {
    // while `end` is not native to the web audio API, it is common practice in superdough
    // to use that param in the worklets to trigger returning false from the processor
    node.parameters.get('end')?.setValueAtTime(0, 0);
  }
};

// Once the `anchor` node has ended, release all nodes in `toCleanup`
const cleanupOnEnd = (anchor, toCleanup) => {
  onceEnded(anchor, () => toCleanup.forEach((n) => releaseAudioNode(n)));
};

// Copyright 2014 Alan deLespinasse
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.


var reverbGen = {};

/** Generates a reverb impulse response.

 @tags internals
 @param {!Object} params TODO: Document the properties.
 @param {!function(!AudioBuffer)} callback Function to call when
  the impulse response has been generated. The impulse response
  is passed to this function as its parameter. May be called
  immediately within the current execution context, or later. */
reverbGen.generateReverb = function (params, callback) {
  var audioContext = params.audioContext || new AudioContext();
  var sampleRate = audioContext.sampleRate;
  var numChannels = params.numChannels || 2;
  // params.decayTime is the -60dB fade time. We let it go 50% longer to get to -90dB.
  var totalTime = params.decayTime * 1.5;
  var decaySampleFrames = Math.round(params.decayTime * sampleRate);
  var numSampleFrames = Math.round(totalTime * sampleRate);
  var fadeInSampleFrames = Math.round((params.fadeInTime || 0) * sampleRate);
  // 60dB is a factor of 1 million in power, or 1000 in amplitude.
  var decayBase = Math.pow(1 / 1000, 1 / decaySampleFrames);
  var reverbIR = audioContext.createBuffer(numChannels, numSampleFrames, sampleRate);
  for (var i = 0; i < numChannels; i++) {
    var chan = reverbIR.getChannelData(i);
    for (var j = 0; j < numSampleFrames; j++) {
      chan[j] = randomSample() * Math.pow(decayBase, j);
    }
    for (var j = 0; j < fadeInSampleFrames; j++) {
      chan[j] *= j / fadeInSampleFrames;
    }
  }

  applyGradualLowpass(reverbIR, params.lpFreqStart || 0, params.lpFreqEnd || 0, params.decayTime, callback);
};

/** Creates a canvas element showing a graph of the given data.

 @tags internals
 @param {!Float32Array} data An array of numbers, or a Float32Array.
 @param {number} width Width in pixels of the canvas.
 @param {number} height Height in pixels of the canvas.
 @param {number} min Minimum value of data for the graph (lower edge).
 @param {number} max Maximum value of data in the graph (upper edge).
 @return {!CanvasElement} The generated canvas element. */
reverbGen.generateGraph = function (data, width, height, min, max) {
  var canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  var gc = canvas.getContext('2d');
  gc.fillStyle = '#000';
  gc.fillRect(0, 0, canvas.width, canvas.height);
  gc.fillStyle = '#fff';
  var xscale = width / data.length;
  var yscale = height / (max - min);
  for (var i = 0; i < data.length; i++) {
    gc.fillRect(i * xscale, height - (data[i] - min) * yscale, 1, 1);
  }
  return canvas;
};

/** Applies a constantly changing lowpass filter to the given sound.

 @private
 @param {!AudioBuffer} input
 @param {number} lpFreqStart
 @param {number} lpFreqEnd
 @param {number} lpFreqEndAt
 @param {!function(!AudioBuffer)} callback May be called
  immediately within the current execution context, or later.
 @tags internals
  */
var applyGradualLowpass = function (input, lpFreqStart, lpFreqEnd, lpFreqEndAt, callback) {
  if (lpFreqStart == 0) {
    callback(input);
    return;
  }
  var channelData = getAllChannelData(input);
  var context = new OfflineAudioContext(input.numberOfChannels, channelData[0].length, input.sampleRate);
  var player = context.createBufferSource();
  player.buffer = input;
  var filter = context.createBiquadFilter();

  lpFreqStart = Math.min(lpFreqStart, input.sampleRate / 2);
  lpFreqEnd = Math.min(lpFreqEnd, input.sampleRate / 2);

  filter.type = 'lowpass';
  filter.Q.value = 0.0001;
  filter.frequency.setValueAtTime(lpFreqStart, 0);
  filter.frequency.linearRampToValueAtTime(lpFreqEnd, lpFreqEndAt);

  player.connect(filter);
  filter.connect(context.destination);
  player.start();
  context.oncomplete = function (event) {
    callback(event.renderedBuffer);
    releaseAudioNode(filter);
    releaseAudioNode(player);
  };
  context.startRendering();

  window.filterNode = filter;
};

/** @private
 @param {!AudioBuffer} buffer
 @return {!Array.<!Float32Array>} An array containing the Float32Array of each channel's samples. */
var getAllChannelData = function (buffer) {
  var channels = [];
  for (var i = 0; i < buffer.numberOfChannels; i++) {
    channels[i] = buffer.getChannelData(i);
  }
  return channels;
};

/** @private
 @return {number} A random number from -1 to 1. */
var randomSample = function () {
  return Math.random() * 2 - 1;
};

if (typeof AudioContext !== 'undefined') {
  BaseAudioContext.prototype.adjustLength = function (duration, buffer, speed = 1, offsetAmount = 0) {
    const sampleOffset = Math.floor(clamp(offsetAmount, 0, 1) * buffer.length);
    const newLength = buffer.sampleRate * duration;
    const newBuffer = this.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      let oldData = buffer.getChannelData(channel);
      let newData = newBuffer.getChannelData(channel);

      for (let i = 0; i < newLength; i++) {
        // loop the buffer around to prevent
        let position = (sampleOffset + i * Math.abs(speed)) % oldData.length;
        if (speed < 1) {
          position = position * -1;
        }

        newData[i] = oldData.at(position) || 0;
      }
    }
    return newBuffer;
  };

  BaseAudioContext.prototype.createReverb = function (duration, fade, lp, dim, ir, irspeed, irbegin) {
    const convolver = this.createConvolver();
    convolver.generate = (d = 2, fade = 0.1, lp = 15000, dim = 1000, ir, irspeed, irbegin) => {
      convolver.duration = d;
      convolver.fade = fade;
      convolver.lp = lp;
      convolver.dim = dim;
      convolver.ir = ir;
      convolver.irspeed = irspeed;
      convolver.irbegin = irbegin;
      if (ir) {
        convolver.buffer = this.adjustLength(d, ir, irspeed, irbegin);
      } else {
        reverbGen.generateReverb(
          {
            audioContext: this,
            numChannels: 2,
            decayTime: d,
            fadeInTime: fade,
            lpFreqStart: lp,
            lpFreqEnd: dim,
          },
          (buffer) => {
            convolver.buffer = buffer;
          },
        );
      }
    };
    convolver.generate(duration, fade, lp, dim, ir, irspeed, irbegin);
    return convolver;
  };
}

// credits to webdirt: https://github.com/dktr0/WebDirt/blob/41342e81d6ad694a2310d491fef7b7e8b0929efe/js-src/Graph.js#L597
var vowelFormant = {
  a: { freqs: [660, 1120, 2750, 3000, 3350], gains: [1, 0.5012, 0.0708, 0.0631, 0.0126], qs: [80, 90, 120, 130, 140] },
  e: { freqs: [440, 1800, 2700, 3000, 3300], gains: [1, 0.1995, 0.1259, 0.1, 0.1], qs: [70, 80, 100, 120, 120] },
  i: { freqs: [270, 1850, 2900, 3350, 3590], gains: [1, 0.0631, 0.0631, 0.0158, 0.0158], qs: [40, 90, 100, 120, 120] },
  o: { freqs: [430, 820, 2700, 3000, 3300], gains: [1, 0.3162, 0.0501, 0.0794, 0.01995], qs: [40, 80, 100, 120, 120] },
  u: { freqs: [370, 630, 2750, 3000, 3400], gains: [1, 0.1, 0.0708, 0.0316, 0.01995], qs: [40, 60, 100, 120, 120] },
  ae: { freqs: [650, 1515, 2400, 3000, 3350], gains: [1, 0.5, 0.1008, 0.0631, 0.0126], qs: [80, 90, 120, 130, 140] },
  aa: { freqs: [560, 900, 2570, 3000, 3300], gains: [1, 0.5, 0.0708, 0.0631, 0.0126], qs: [80, 90, 120, 130, 140] },
  oe: { freqs: [500, 1430, 2300, 3000, 3300], gains: [1, 0.2, 0.0708, 0.0316, 0.01995], qs: [40, 60, 100, 120, 120] },
  ue: { freqs: [250, 1750, 2150, 3200, 3300], gains: [1, 0.1, 0.0708, 0.0316, 0.01995], qs: [40, 60, 100, 120, 120] },
  y: { freqs: [400, 1460, 2400, 3000, 3300], gains: [1, 0.2, 0.0708, 0.0316, 0.02995], qs: [40, 60, 100, 120, 120] },
  uh: { freqs: [600, 1250, 2100, 3100, 3500], gains: [1, 0.3, 0.0608, 0.0316, 0.01995], qs: [40, 70, 100, 120, 130] },
  un: { freqs: [500, 1240, 2280, 3000, 3500], gains: [1, 0.1, 0.1708, 0.0216, 0.02995], qs: [40, 60, 100, 120, 120] },
  en: { freqs: [600, 1480, 2450, 3200, 3300], gains: [1, 0.15, 0.0708, 0.0316, 0.02995], qs: [40, 60, 100, 120, 120] },
  an: { freqs: [700, 1050, 2500, 3000, 3300], gains: [1, 0.1, 0.0708, 0.0316, 0.02995], qs: [40, 60, 100, 120, 120] },
  on: { freqs: [500, 1080, 2350, 3000, 3300], gains: [1, 0.1, 0.0708, 0.0316, 0.02995], qs: [40, 60, 100, 120, 120] },
  get æ() {
    return this.ae;
  },
  get ø() {
    return this.oe;
  },
  get ɑ() {
    return this.aa;
  },
  get å() {
    return this.aa;
  },
  get ö() {
    return this.oe;
  },
  get ü() {
    return this.ue;
  },
  get ı() {
    return this.y;
  },
};
if (typeof GainNode !== 'undefined') {
  class VowelNode extends GainNode {
    constructor(ac, letter) {
      super(ac);
      if (!vowelFormant[letter]) {
        throw new Error('vowel: unknown vowel ' + letter);
      }
      const { gains, qs, freqs } = vowelFormant[letter];
      this.makeupGain = ac.createGain();
      this.filters = [];
      this.gains = [];
      for (let i = 0; i < 5; i++) {
        const gain = ac.createGain();
        gain.gain.value = gains[i];
        const filter = ac.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = qs[i];
        filter.frequency.value = freqs[i];
        super.connect(filter);
        filter.connect(gain);
        this.filters.push(filter);
        gain.connect(this.makeupGain);
        this.gains.push(gain);
      }
      this.makeupGain.gain.value = 8; // how much makeup gain to add?
      return this;
    }
    connect(target) {
      this.makeupGain.connect(target);
    }
    disconnect() {
      releaseAudioNode(this.makeupGain);
      this.filters.forEach(releaseAudioNode);
      this.gains.forEach(releaseAudioNode);
      super.disconnect();
      this.makeupGain = null;
      this.filters = null;
      this.gains = null;
    }
  }

  BaseAudioContext.prototype.createVowelFilter = function (letter) {
    return new VowelNode(this, letter);
  };
}

const workletsUrl = "data:text/javascript;base64,dmFyIF89ZnVuY3Rpb24oRSl7InVzZSBzdHJpY3QiO3ZhciBGZT1PYmplY3QuZGVmaW5lUHJvcGVydHk7dmFyIENlPShFLHEsJCk9PnEgaW4gRT9GZShFLHEse2VudW1lcmFibGU6ITAsY29uZmlndXJhYmxlOiEwLHdyaXRhYmxlOiEwLHZhbHVlOiR9KTpFW3FdPSQ7dmFyIEF0PShFLHEsJCk9PkNlKEUsdHlwZW9mIHEhPSJzeW1ib2wiP3ErIiI6cSwkKTtjbGFzcyAkIGV4dGVuZHMgQXVkaW9Xb3JrbGV0UHJvY2Vzc29ye2NvbnN0cnVjdG9yKHQpe3N1cGVyKHQpLHRoaXMuc3RhcnRlZD0hMSx0aGlzLm5iSW5wdXRzPXQubnVtYmVyT2ZJbnB1dHMsdGhpcy5uYk91dHB1dHM9dC5udW1iZXJPZk91dHB1dHMsdGhpcy5ibG9ja1NpemU9dC5wcm9jZXNzb3JPcHRpb25zLmJsb2NrU2l6ZSx0aGlzLmhvcFNpemU9MTI4LHRoaXMubmJPdmVybGFwcz10aGlzLmJsb2NrU2l6ZS90aGlzLmhvcFNpemUsdGhpcy5pbnB1dEJ1ZmZlcnM9bmV3IEFycmF5KHRoaXMubmJJbnB1dHMpLHRoaXMuaW5wdXRCdWZmZXJzSGVhZD1uZXcgQXJyYXkodGhpcy5uYklucHV0cyksdGhpcy5pbnB1dEJ1ZmZlcnNUb1NlbmQ9bmV3IEFycmF5KHRoaXMubmJJbnB1dHMpO2ZvcihsZXQgZT0wO2U8dGhpcy5uYklucHV0cztlKyspdGhpcy5hbGxvY2F0ZUlucHV0Q2hhbm5lbHMoZSwxKTt0aGlzLm91dHB1dEJ1ZmZlcnM9bmV3IEFycmF5KHRoaXMubmJPdXRwdXRzKSx0aGlzLm91dHB1dEJ1ZmZlcnNUb1JldHJpZXZlPW5ldyBBcnJheSh0aGlzLm5iT3V0cHV0cyk7Zm9yKGxldCBlPTA7ZTx0aGlzLm5iT3V0cHV0cztlKyspdGhpcy5hbGxvY2F0ZU91dHB1dENoYW5uZWxzKGUsMSl9cmVhbGxvY2F0ZUNoYW5uZWxzSWZOZWVkZWQodCxlKXtmb3IobGV0IHM9MDtzPHRoaXMubmJJbnB1dHM7cysrKXtsZXQgbj10W3NdLmxlbmd0aDtuIT10aGlzLmlucHV0QnVmZmVyc1tzXS5sZW5ndGgmJnRoaXMuYWxsb2NhdGVJbnB1dENoYW5uZWxzKHMsbil9Zm9yKGxldCBzPTA7czx0aGlzLm5iT3V0cHV0cztzKyspe2xldCBuPWVbc10ubGVuZ3RoO24hPXRoaXMub3V0cHV0QnVmZmVyc1tzXS5sZW5ndGgmJnRoaXMuYWxsb2NhdGVPdXRwdXRDaGFubmVscyhzLG4pfX1hbGxvY2F0ZUlucHV0Q2hhbm5lbHModCxlKXt0aGlzLmlucHV0QnVmZmVyc1t0XT1uZXcgQXJyYXkoZSk7Zm9yKGxldCBzPTA7czxlO3MrKyl0aGlzLmlucHV0QnVmZmVyc1t0XVtzXT1uZXcgRmxvYXQzMkFycmF5KHRoaXMuYmxvY2tTaXplKzEyOCksdGhpcy5pbnB1dEJ1ZmZlcnNbdF1bc10uZmlsbCgwKTt0aGlzLmlucHV0QnVmZmVyc0hlYWRbdF09bmV3IEFycmF5KGUpLHRoaXMuaW5wdXRCdWZmZXJzVG9TZW5kW3RdPW5ldyBBcnJheShlKTtmb3IobGV0IHM9MDtzPGU7cysrKXRoaXMuaW5wdXRCdWZmZXJzSGVhZFt0XVtzXT10aGlzLmlucHV0QnVmZmVyc1t0XVtzXS5zdWJhcnJheSgwLHRoaXMuYmxvY2tTaXplKSx0aGlzLmlucHV0QnVmZmVyc1RvU2VuZFt0XVtzXT1uZXcgRmxvYXQzMkFycmF5KHRoaXMuYmxvY2tTaXplKX1hbGxvY2F0ZU91dHB1dENoYW5uZWxzKHQsZSl7dGhpcy5vdXRwdXRCdWZmZXJzW3RdPW5ldyBBcnJheShlKTtmb3IobGV0IHM9MDtzPGU7cysrKXRoaXMub3V0cHV0QnVmZmVyc1t0XVtzXT1uZXcgRmxvYXQzMkFycmF5KHRoaXMuYmxvY2tTaXplKSx0aGlzLm91dHB1dEJ1ZmZlcnNbdF1bc10uZmlsbCgwKTt0aGlzLm91dHB1dEJ1ZmZlcnNUb1JldHJpZXZlW3RdPW5ldyBBcnJheShlKTtmb3IobGV0IHM9MDtzPGU7cysrKXRoaXMub3V0cHV0QnVmZmVyc1RvUmV0cmlldmVbdF1bc109bmV3IEZsb2F0MzJBcnJheSh0aGlzLmJsb2NrU2l6ZSksdGhpcy5vdXRwdXRCdWZmZXJzVG9SZXRyaWV2ZVt0XVtzXS5maWxsKDApfXJlYWRJbnB1dHModCl7aWYodFswXS5sZW5ndGgmJnRbMF1bMF0ubGVuZ3RoPT0wKXtmb3IobGV0IGU9MDtlPHRoaXMubmJJbnB1dHM7ZSsrKWZvcihsZXQgcz0wO3M8dGhpcy5pbnB1dEJ1ZmZlcnNbZV0ubGVuZ3RoO3MrKyl0aGlzLmlucHV0QnVmZmVyc1tlXVtzXS5maWxsKDAsdGhpcy5ibG9ja1NpemUpO3JldHVybn1mb3IobGV0IGU9MDtlPHRoaXMubmJJbnB1dHM7ZSsrKWZvcihsZXQgcz0wO3M8dGhpcy5pbnB1dEJ1ZmZlcnNbZV0ubGVuZ3RoO3MrKyl7bGV0IG49dFtlXVtzXTt0aGlzLmlucHV0QnVmZmVyc1tlXVtzXS5zZXQobix0aGlzLmJsb2NrU2l6ZSl9fXdyaXRlT3V0cHV0cyh0KXtmb3IobGV0IGU9MDtlPHRoaXMubmJJbnB1dHM7ZSsrKWZvcihsZXQgcz0wO3M8dGhpcy5pbnB1dEJ1ZmZlcnNbZV0ubGVuZ3RoO3MrKyl7bGV0IG49dGhpcy5vdXRwdXRCdWZmZXJzW2VdW3NdLnN1YmFycmF5KDAsMTI4KTt0W2VdW3NdLnNldChuKX19c2hpZnRJbnB1dEJ1ZmZlcnMoKXtmb3IobGV0IHQ9MDt0PHRoaXMubmJJbnB1dHM7dCsrKWZvcihsZXQgZT0wO2U8dGhpcy5pbnB1dEJ1ZmZlcnNbdF0ubGVuZ3RoO2UrKyl0aGlzLmlucHV0QnVmZmVyc1t0XVtlXS5jb3B5V2l0aGluKDAsMTI4KX1zaGlmdE91dHB1dEJ1ZmZlcnMoKXtmb3IobGV0IHQ9MDt0PHRoaXMubmJPdXRwdXRzO3QrKylmb3IobGV0IGU9MDtlPHRoaXMub3V0cHV0QnVmZmVyc1t0XS5sZW5ndGg7ZSsrKXRoaXMub3V0cHV0QnVmZmVyc1t0XVtlXS5jb3B5V2l0aGluKDAsMTI4KSx0aGlzLm91dHB1dEJ1ZmZlcnNbdF1bZV0uc3ViYXJyYXkodGhpcy5ibG9ja1NpemUtMTI4KS5maWxsKDApfXByZXBhcmVJbnB1dEJ1ZmZlcnNUb1NlbmQoKXtmb3IobGV0IHQ9MDt0PHRoaXMubmJJbnB1dHM7dCsrKWZvcihsZXQgZT0wO2U8dGhpcy5pbnB1dEJ1ZmZlcnNbdF0ubGVuZ3RoO2UrKyl0aGlzLmlucHV0QnVmZmVyc1RvU2VuZFt0XVtlXS5zZXQodGhpcy5pbnB1dEJ1ZmZlcnNIZWFkW3RdW2VdKX1oYW5kbGVPdXRwdXRCdWZmZXJzVG9SZXRyaWV2ZSgpe2ZvcihsZXQgdD0wO3Q8dGhpcy5uYk91dHB1dHM7dCsrKWZvcihsZXQgZT0wO2U8dGhpcy5vdXRwdXRCdWZmZXJzW3RdLmxlbmd0aDtlKyspZm9yKGxldCBzPTA7czx0aGlzLmJsb2NrU2l6ZTtzKyspdGhpcy5vdXRwdXRCdWZmZXJzW3RdW2VdW3NdKz10aGlzLm91dHB1dEJ1ZmZlcnNUb1JldHJpZXZlW3RdW2VdW3NdL3RoaXMubmJPdmVybGFwc31wcm9jZXNzKHQsZSxzKXtjb25zdCBpPXRbMF1bMF0hPT12b2lkIDA7cmV0dXJuIHRoaXMuc3RhcnRlZCYmIWk/ITE6KHRoaXMuc3RhcnRlZD1pLHRoaXMucmVhbGxvY2F0ZUNoYW5uZWxzSWZOZWVkZWQodCxlKSx0aGlzLnJlYWRJbnB1dHModCksdGhpcy5zaGlmdElucHV0QnVmZmVycygpLHRoaXMucHJlcGFyZUlucHV0QnVmZmVyc1RvU2VuZCgpLHRoaXMucHJvY2Vzc09MQSh0aGlzLmlucHV0QnVmZmVyc1RvU2VuZCx0aGlzLm91dHB1dEJ1ZmZlcnNUb1JldHJpZXZlLHMpLHRoaXMuaGFuZGxlT3V0cHV0QnVmZmVyc1RvUmV0cmlldmUoKSx0aGlzLndyaXRlT3V0cHV0cyhlKSx0aGlzLnNoaWZ0T3V0cHV0QnVmZmVycygpLCEwKX1wcm9jZXNzT0xBKHQsZSxzKXtjb25zb2xlLmFzc2VydCghMSwiTm90IG92ZXJyaWRlbiIpfX1jbGFzcyBMdHtjb25zdHJ1Y3Rvcih0KXtpZih0aGlzLnNpemU9dHwwLHRoaXMuc2l6ZTw9MXx8dGhpcy5zaXplJnRoaXMuc2l6ZS0xKXRocm93IG5ldyBFcnJvcigiRkZUIHNpemUgbXVzdCBiZSBhIHBvd2VyIG9mIHR3byBhbmQgYmlnZ2VyIHRoYW4gMSIpO3RoaXMuX2NzaXplPXQ8PDE7Zm9yKHZhciBlPW5ldyBBcnJheSh0aGlzLnNpemUqMikscz0wO3M8ZS5sZW5ndGg7cys9Mil7Y29uc3QgYz1NYXRoLlBJKnMvdGhpcy5zaXplO2Vbc109TWF0aC5jb3MoYyksZVtzKzFdPS1NYXRoLnNpbihjKX10aGlzLnRhYmxlPWU7Zm9yKHZhciBuPTAsaT0xO3RoaXMuc2l6ZT5pO2k8PD0xKW4rKzt0aGlzLl93aWR0aD1uJTI9PT0wP24tMTpuLHRoaXMuX2JpdHJldj1uZXcgQXJyYXkoMTw8dGhpcy5fd2lkdGgpO2Zvcih2YXIgbz0wO288dGhpcy5fYml0cmV2Lmxlbmd0aDtvKyspe3RoaXMuX2JpdHJldltvXT0wO2Zvcih2YXIgYT0wO2E8dGhpcy5fd2lkdGg7YSs9Mil7dmFyIHU9dGhpcy5fd2lkdGgtYS0yO3RoaXMuX2JpdHJldltvXXw9KG8+Pj5hJjMpPDx1fX10aGlzLl9vdXQ9bnVsbCx0aGlzLl9kYXRhPW51bGwsdGhpcy5faW52PTB9ZnJvbUNvbXBsZXhBcnJheSh0LGUpe2Zvcih2YXIgcz1lfHxuZXcgQXJyYXkodC5sZW5ndGg+Pj4xKSxuPTA7bjx0Lmxlbmd0aDtuKz0yKXNbbj4+PjFdPXRbbl07cmV0dXJuIHN9Y3JlYXRlQ29tcGxleEFycmF5KCl7Y29uc3QgdD1uZXcgQXJyYXkodGhpcy5fY3NpemUpO2Zvcih2YXIgZT0wO2U8dC5sZW5ndGg7ZSsrKXRbZV09MDtyZXR1cm4gdH10b0NvbXBsZXhBcnJheSh0LGUpe2Zvcih2YXIgcz1lfHx0aGlzLmNyZWF0ZUNvbXBsZXhBcnJheSgpLG49MDtuPHMubGVuZ3RoO24rPTIpc1tuXT10W24+Pj4xXSxzW24rMV09MDtyZXR1cm4gc31jb21wbGV0ZVNwZWN0cnVtKHQpe2Zvcih2YXIgZT10aGlzLl9jc2l6ZSxzPWU+Pj4xLG49MjtuPHM7bis9Mil0W2Utbl09dFtuXSx0W2UtbisxXT0tdFtuKzFdfXRyYW5zZm9ybSh0LGUpe2lmKHQ9PT1lKXRocm93IG5ldyBFcnJvcigiSW5wdXQgYW5kIG91dHB1dCBidWZmZXJzIG11c3QgYmUgZGlmZmVyZW50Iik7dGhpcy5fb3V0PXQsdGhpcy5fZGF0YT1lLHRoaXMuX2ludj0wLHRoaXMuX3RyYW5zZm9ybTQoKSx0aGlzLl9vdXQ9bnVsbCx0aGlzLl9kYXRhPW51bGx9cmVhbFRyYW5zZm9ybSh0LGUpe2lmKHQ9PT1lKXRocm93IG5ldyBFcnJvcigiSW5wdXQgYW5kIG91dHB1dCBidWZmZXJzIG11c3QgYmUgZGlmZmVyZW50Iik7dGhpcy5fb3V0PXQsdGhpcy5fZGF0YT1lLHRoaXMuX2ludj0wLHRoaXMuX3JlYWxUcmFuc2Zvcm00KCksdGhpcy5fb3V0PW51bGwsdGhpcy5fZGF0YT1udWxsfWludmVyc2VUcmFuc2Zvcm0odCxlKXtpZih0PT09ZSl0aHJvdyBuZXcgRXJyb3IoIklucHV0IGFuZCBvdXRwdXQgYnVmZmVycyBtdXN0IGJlIGRpZmZlcmVudCIpO3RoaXMuX291dD10LHRoaXMuX2RhdGE9ZSx0aGlzLl9pbnY9MSx0aGlzLl90cmFuc2Zvcm00KCk7Zm9yKHZhciBzPTA7czx0Lmxlbmd0aDtzKyspdFtzXS89dGhpcy5zaXplO3RoaXMuX291dD1udWxsLHRoaXMuX2RhdGE9bnVsbH1fdHJhbnNmb3JtNCgpe3ZhciB0PXRoaXMuX291dCxlPXRoaXMuX2NzaXplLHM9dGhpcy5fd2lkdGgsbj0xPDxzLGk9ZS9uPDwxLG8sYSx1PXRoaXMuX2JpdHJldjtpZihpPT09NClmb3Iobz0wLGE9MDtvPGU7bys9aSxhKyspe2NvbnN0IG09dVthXTt0aGlzLl9zaW5nbGVUcmFuc2Zvcm0yKG8sbSxuKX1lbHNlIGZvcihvPTAsYT0wO288ZTtvKz1pLGErKyl7Y29uc3QgbT11W2FdO3RoaXMuX3NpbmdsZVRyYW5zZm9ybTQobyxtLG4pfXZhciBjPXRoaXMuX2ludj8tMToxLGw9dGhpcy50YWJsZTtmb3Iobj4+PTI7bj49MjtuPj49Mil7aT1lL248PDE7dmFyIGY9aT4+PjI7Zm9yKG89MDtvPGU7bys9aSlmb3IodmFyIGQ9bytmLGg9byxwPTA7aDxkO2grPTIscCs9bil7Y29uc3QgbT1oLEk9bStmLFQ9SStmLGI9VCtmLHc9dFttXSxNPXRbbSsxXSx2PXRbSV0sUz10W0krMV0sVj10W1RdLHg9dFtUKzFdLEE9dFtiXSxPPXRbYisxXSxOPXcsRj1NLEQ9bFtwXSx5PWMqbFtwKzFdLFc9dipELVMqeSxDPXYqeStTKkQsaj1sWzIqcF0sc3Q9YypsWzIqcCsxXSxLPVYqai14KnN0LEc9VipzdCt4KmosVT1sWzMqcF0sWj1jKmxbMypwKzFdLGs9QSpVLU8qWixodD1BKlorTypVLGx0PU4rSyxudD1GK0cscnQ9Ti1LLGZ0PUYtRyxkdD1XK2ssaXQ9QytodCxvdD1jKihXLWspLHB0PWMqKEMtaHQpLG10PWx0K2R0LEJ0PW50K2l0LHd0PWx0LWR0LFB0PW50LWl0LE10PXJ0K3B0LFN0PWZ0LW90LHl0PXJ0LXB0LHh0PWZ0K290O3RbbV09bXQsdFttKzFdPUJ0LHRbSV09TXQsdFtJKzFdPVN0LHRbVF09d3QsdFtUKzFdPVB0LHRbYl09eXQsdFtiKzFdPXh0fX19X3NpbmdsZVRyYW5zZm9ybTIodCxlLHMpe2NvbnN0IG49dGhpcy5fb3V0LGk9dGhpcy5fZGF0YSxvPWlbZV0sYT1pW2UrMV0sdT1pW2Urc10sYz1pW2UrcysxXSxsPW8rdSxmPWErYyxkPW8tdSxoPWEtYztuW3RdPWwsblt0KzFdPWYsblt0KzJdPWQsblt0KzNdPWh9X3NpbmdsZVRyYW5zZm9ybTQodCxlLHMpe2NvbnN0IG49dGhpcy5fb3V0LGk9dGhpcy5fZGF0YSxvPXRoaXMuX2ludj8tMToxLGE9cyoyLHU9cyozLGM9aVtlXSxsPWlbZSsxXSxmPWlbZStzXSxkPWlbZStzKzFdLGg9aVtlK2FdLHA9aVtlK2ErMV0sbT1pW2UrdV0sST1pW2UrdSsxXSxUPWMraCxiPWwrcCx3PWMtaCxNPWwtcCx2PWYrbSxTPWQrSSxWPW8qKGYtbSkseD1vKihkLUkpLEE9VCt2LE89YitTLE49dyt4LEY9TS1WLEQ9VC12LHk9Yi1TLFc9dy14LEM9TStWO25bdF09QSxuW3QrMV09TyxuW3QrMl09TixuW3QrM109RixuW3QrNF09RCxuW3QrNV09eSxuW3QrNl09VyxuW3QrN109Q31fcmVhbFRyYW5zZm9ybTQoKXt2YXIgdD10aGlzLl9vdXQsZT10aGlzLl9jc2l6ZSxzPXRoaXMuX3dpZHRoLG49MTw8cyxpPWUvbjw8MSxvLGEsdT10aGlzLl9iaXRyZXY7aWYoaT09PTQpZm9yKG89MCxhPTA7bzxlO28rPWksYSsrKXtjb25zdCBWdD11W2FdO3RoaXMuX3NpbmdsZVJlYWxUcmFuc2Zvcm0yKG8sVnQ+Pj4xLG4+Pj4xKX1lbHNlIGZvcihvPTAsYT0wO288ZTtvKz1pLGErKyl7Y29uc3QgVnQ9dVthXTt0aGlzLl9zaW5nbGVSZWFsVHJhbnNmb3JtNChvLFZ0Pj4+MSxuPj4+MSl9dmFyIGM9dGhpcy5faW52Py0xOjEsbD10aGlzLnRhYmxlO2ZvcihuPj49MjtuPj0yO24+Pj0yKXtpPWUvbjw8MTt2YXIgZj1pPj4+MSxkPWY+Pj4xLGg9ZD4+PjE7Zm9yKG89MDtvPGU7bys9aSlmb3IodmFyIHA9MCxtPTA7cDw9aDtwKz0yLG0rPW4pe3ZhciBJPW8rcCxUPUkrZCxiPVQrZCx3PWIrZCxNPXRbSV0sdj10W0krMV0sUz10W1RdLFY9dFtUKzFdLHg9dFtiXSxBPXRbYisxXSxPPXRbd10sTj10W3crMV0sRj1NLEQ9dix5PWxbbV0sVz1jKmxbbSsxXSxDPVMqeS1WKlcsaj1TKlcrVip5LHN0PWxbMiptXSxLPWMqbFsyKm0rMV0sRz14KnN0LUEqSyxVPXgqSytBKnN0LFo9bFszKm1dLGs9YypsWzMqbSsxXSxodD1PKlotTiprLGx0PU8qaytOKlosbnQ9RitHLHJ0PUQrVSxmdD1GLUcsZHQ9RC1VLGl0PUMraHQsb3Q9aitsdCxwdD1jKihDLWh0KSxtdD1jKihqLWx0KSxCdD1udCtpdCx3dD1ydCtvdCxQdD1mdCttdCxNdD1kdC1wdDtpZih0W0ldPUJ0LHRbSSsxXT13dCx0W1RdPVB0LHRbVCsxXT1NdCxwPT09MCl7dmFyIFN0PW50LWl0LHl0PXJ0LW90O3RbYl09U3QsdFtiKzFdPXl0O2NvbnRpbnVlfWlmKHAhPT1oKXt2YXIgeHQ9ZnQsQmU9LWR0LHdlPW50LFBlPS1ydCxNZT0tYyptdCxTZT0tYypwdCx5ZT0tYypvdCx4ZT0tYyppdCxWZT14dCtNZSxBZT1CZStTZSxPZT13ZSt4ZSxOZT1QZS15ZSxXdD1vK2QtcCxxdD1vK2YtcDt0W1d0XT1WZSx0W1d0KzFdPUFlLHRbcXRdPU9lLHRbcXQrMV09TmV9fX19X3NpbmdsZVJlYWxUcmFuc2Zvcm0yKHQsZSxzKXtjb25zdCBuPXRoaXMuX291dCxpPXRoaXMuX2RhdGEsbz1pW2VdLGE9aVtlK3NdLHU9bythLGM9by1hO25bdF09dSxuW3QrMV09MCxuW3QrMl09YyxuW3QrM109MH1fc2luZ2xlUmVhbFRyYW5zZm9ybTQodCxlLHMpe2NvbnN0IG49dGhpcy5fb3V0LGk9dGhpcy5fZGF0YSxvPXRoaXMuX2ludj8tMToxLGE9cyoyLHU9cyozLGM9aVtlXSxsPWlbZStzXSxmPWlbZSthXSxkPWlbZSt1XSxoPWMrZixwPWMtZixtPWwrZCxJPW8qKGwtZCksVD1oK20sYj1wLHc9LUksTT1oLW0sdj1wLFM9STtuW3RdPVQsblt0KzFdPTAsblt0KzJdPWIsblt0KzNdPXcsblt0KzRdPU0sblt0KzVdPTAsblt0KzZdPXYsblt0KzddPVN9fWxldCBZdD1yPT5jb25zb2xlLmxvZyhyKTtjb25zdCBqdD0oLi4ucik9Pll0KC4uLnIpLEd0PShyLHQsZSk9Pk1hdGgubWluKE1hdGgubWF4KHIsdCksZSksT3Q9cj0+ci8oMStyKSxIdD0ocix0KT0+KHIldCt0KSV0LEt0PShyLHQpPT4oMSt0KSpyLygxK3QqTWF0aC5hYnMocikpLFE9KHIsdCk9Pk1hdGgudGFuaChyKigxK3QpKSxVdD0ocix0KT0+R3QoKDErdCkqciwtMSwxKSxOdD0ocix0KT0+e2xldCBlPSgxKy41KnQpKnI7Y29uc3Qgcz1IdChlKzEsNCk7cmV0dXJuIDEtTWF0aC5hYnMocy0yKX0sWnQ9KHIsdCk9Pk1hdGguc2luKE1hdGguUEkvMipOdChyLHQpKSwkdD0ocix0KT0+e2NvbnN0IGU9T3QoTWF0aC5sb2cxcCh0KSkscz0oci1lLzMqcipyKnIpLygxLWUvMyk7cmV0dXJuIFEocyx0KX0sRnQ9KHIsdCxlPSExKT0+e2NvbnN0IHM9MSsyKnQsaT0uMDcqT3QoTWF0aC5sb2cxcCh0KSksbz1RKHIraSwyKnQpLGE9UShlP2k6LXIraSwyKnQpLHU9by1hLGM9MS9NYXRoLmNvc2gocyppKSxsPWMqYyxmPU1hdGgubWF4KDFlLTgsKGU/MToyKSpzKmwpO3JldHVybiBRKHUvZix0KX0sQ3Q9e3NjdXJ2ZTpLdCxzb2Z0OlEsaGFyZDpVdCxjdWJpYzokdCxkaW9kZTpGdCxhc3ltOihyLHQpPT5GdChyLHQsITApLGZvbGQ6TnQsc2luZWZvbGQ6WnQsY2hlYnlzaGV2OihyLHQpPT57Y29uc3QgZT0xMCpNYXRoLmxvZzFwKHQpO2xldCBzPTEsbj1yLGksbz0wO2ZvcihsZXQgYT0xO2E8NjQ7YSsrKXtpZihhPDIpe28rPWE9PTA/czpuO2NvbnRpbnVlfWk9MipyKnMtbixuPXMscz1pLGElMj09PTAmJihvKz1NYXRoLm1pbigxLjMqZS9hLDIpKmkpfXJldHVybiBRKG8sZS8yMCl9fSxhdD1PYmplY3QuZnJlZXplKE9iamVjdC5rZXlzKEN0KSksUXQ9cj0+e2xldCB0PXI7dHlwZW9mIHI9PSJzdHJpbmciJiYodD1hdC5pbmRleE9mKHIpLHQ9PT0tMSYmKGp0KGBbc3VwZXJkb3VnaF0gQ291bGQgbm90IGZpbmQgd2F2ZXNoYXBpbmcgYWxnb3JpdGhtICR7cn0uCiAgICAgICAgQXZhaWxhYmxlIG9wdGlvbnMgYXJlICR7YXQuam9pbigiLCAiKX0uCiAgICAgICAgRGVmYXVsdGluZyB0byAke2F0WzBdfS5gKSx0PTApKTtjb25zdCBlPWF0W3QlYXQubGVuZ3RoXTtyZXR1cm4gQ3RbZV19LEg9MTI4LFI9TWF0aC5QSSx6PTIqUixMPTEvc2FtcGxlUmF0ZSx2dD1yPT4xLU1hdGguZXhwKC1ML3IpLGt0PXI9Pk1hdGgucG93KDEwLHIvMjApLEI9KHIsdCxlKT0+TWF0aC5taW4oTWF0aC5tYXgocix0KSxlKSxjdD0ocix0LGUpPT5lKih0LXIpK3IsZz0ocix0KT0+clt0XT8/clswXSxKPXI9PnItTWF0aC5mbG9vcihyKSxYPXI9PnJ8MCx0dD1yPT5YKHIrLjUpLEp0PXI9PlgocisxKSxFdD1yPT5yLVgociksWT1yPT57Y29uc3QgdD1yKioyO3JldHVybiByKigyNyt0KS8oMjcrOSp0KX0sUnQ9KHIsdCk9PntpZihyPDIpcmV0dXJuIG49PjA7Y29uc3QgZT10LyhyLTEpLHM9dCouNTtyZXR1cm4gbj0+biplLXN9LGV0PShyLHQpPT5yKk1hdGgucG93KDIsdC8xMik7ZnVuY3Rpb24gWHQocix0KXt0PU1hdGgubWluKHQsMS10KTtjb25zdCBlPTEvdDtyZXR1cm4gcjx0PyhyKj1lLDIqci1yKioyLTEpOnI+MS10PyhyPShyLTEpKmUscioqMisyKnIrMSk6MH1jb25zdCBndD17dHJpKHIsdD0uNSl7Y29uc3QgZT0xLXQ7cmV0dXJuIHI+PXQ/MS9lLXIvZTpyL3R9LHNpbmUocil7cmV0dXJuIE1hdGguc2luKHoqcikqLjUrLjV9LHJhbXAocil7cmV0dXJuIHJ9LHNhdyhyKXtyZXR1cm4gMS1yfSxzcXVhcmUocix0PS41KXtyZXR1cm4gcj49dD8wOjF9LGN1c3RvbShyLHQ9WzAsMV0pe2NvbnN0IGU9dC5sZW5ndGgtMSxzPU1hdGguZmxvb3IociplKSxuPTEvZSxpPUIodFtzXSwwLDEpLGE9Qih0W3MrMV0sMCwxKSx1PWksYz0wLGw9bjtyZXR1cm4oYS11KS8obC1jKSooci1uKnMpK2l9LHNhd2JsZXAocix0KXtyZXR1cm4gMipyLTEtWHQocix0KX19LHRlPU9iamVjdC5rZXlzKGd0KTtjbGFzcyBlZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3NvcntzdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW3tuYW1lOiJiZWdpbiIsZGVmYXVsdFZhbHVlOjB9LHtuYW1lOiJ0aW1lIixkZWZhdWx0VmFsdWU6MH0se25hbWU6ImVuZCIsZGVmYXVsdFZhbHVlOjB9LHtuYW1lOiJmcmVxdWVuY3kiLGRlZmF1bHRWYWx1ZTouNX0se25hbWU6InNrZXciLGRlZmF1bHRWYWx1ZTouNX0se25hbWU6ImRlcHRoIixkZWZhdWx0VmFsdWU6MX0se25hbWU6InBoYXNlb2Zmc2V0IixkZWZhdWx0VmFsdWU6MH0se25hbWU6InNoYXBlIixkZWZhdWx0VmFsdWU6MH0se25hbWU6ImN1cnZlIixkZWZhdWx0VmFsdWU6MX0se25hbWU6ImRjb2Zmc2V0IixkZWZhdWx0VmFsdWU6MH0se25hbWU6Im1pbiIsZGVmYXVsdFZhbHVlOi0xZTl9LHtuYW1lOiJtYXgiLGRlZmF1bHRWYWx1ZToxZTl9XX1jb25zdHJ1Y3Rvcigpe3N1cGVyKCksdGhpcy5waGFzZX1pbmNyZW1lbnRQaGFzZSh0KXt0aGlzLnBoYXNlKz10LHRoaXMucGhhc2U+MSYmKHRoaXMucGhhc2U9dGhpcy5waGFzZS0xKX1wcm9jZXNzKHQsZSxzKXtjb25zdCBuPXMuYmVnaW5bMF0saT1zLmVuZFswXTtpZihjdXJyZW50VGltZT49aSlyZXR1cm4hMTtpZihjdXJyZW50VGltZTw9bilyZXR1cm4hMDtjb25zdCBvPWVbMF0sYT1zLmZyZXF1ZW5jeVswXSx1PXMudGltZVswXSxjPXMuZGVwdGhbMF0sbD1zLnNrZXdbMF0sZj1zLnBoYXNlb2Zmc2V0WzBdLGQ9cy5jdXJ2ZVswXSxoPXMuZGNvZmZzZXRbMF0scD1zLm1pblswXSxtPXMubWF4WzBdLEk9dGVbcy5zaGFwZVswXV0sVD1vWzBdLmxlbmd0aD8/MDt0aGlzLnBoYXNlPT1udWxsJiYodGhpcy5waGFzZT1FdCh1KmErZikpO2NvbnN0IGI9YSpMO2ZvcihsZXQgdz0wO3c8VDt3Kyspe2ZvcihsZXQgTT0wO008by5sZW5ndGg7TSsrKXtsZXQgdj0oZ3RbSV0odGhpcy5waGFzZSxsKStoKSpjO3Y9TWF0aC5wb3codixkKSxvW01dW3ddPUIodixwLG0pfXRoaXMuaW5jcmVtZW50UGhhc2UoYil9cmV0dXJuITB9fXJlZ2lzdGVyUHJvY2Vzc29yKCJsZm8tcHJvY2Vzc29yIixlZSk7Y2xhc3Mgc2UgZXh0ZW5kcyBBdWRpb1dvcmtsZXRQcm9jZXNzb3J7c3RhdGljIGdldCBwYXJhbWV0ZXJEZXNjcmlwdG9ycygpe3JldHVyblt7bmFtZToiY29hcnNlIixkZWZhdWx0VmFsdWU6MX1dfWNvbnN0cnVjdG9yKCl7c3VwZXIoKSx0aGlzLnN0YXJ0ZWQ9ITF9cHJvY2Vzcyh0LGUscyl7Y29uc3Qgbj10WzBdLGk9ZVswXSxvPW5bMF0hPT12b2lkIDA7aWYodGhpcy5zdGFydGVkJiYhbylyZXR1cm4hMTt0aGlzLnN0YXJ0ZWQ9bztsZXQgYT1zLmNvYXJzZVswXT8/MDthPU1hdGgubWF4KDEsYSk7Zm9yKGxldCB1PTA7dTxIO3UrKylmb3IobGV0IGM9MDtjPG4ubGVuZ3RoO2MrKylpW2NdW3VdPXUlYTwxP25bY11bdV06aVtjXVt1LTFdO3JldHVybiEwfX1yZWdpc3RlclByb2Nlc3NvcigiY29hcnNlLXByb2Nlc3NvciIsc2UpO2NsYXNzIG5lIGV4dGVuZHMgQXVkaW9Xb3JrbGV0UHJvY2Vzc29ye3N0YXRpYyBnZXQgcGFyYW1ldGVyRGVzY3JpcHRvcnMoKXtyZXR1cm5be25hbWU6ImNydXNoIixkZWZhdWx0VmFsdWU6MH1dfWNvbnN0cnVjdG9yKCl7c3VwZXIoKSx0aGlzLnN0YXJ0ZWQ9ITF9cHJvY2Vzcyh0LGUscyl7Y29uc3Qgbj10WzBdLGk9ZVswXSxvPW5bMF0hPT12b2lkIDA7aWYodGhpcy5zdGFydGVkJiYhbylyZXR1cm4hMTt0aGlzLnN0YXJ0ZWQ9bztsZXQgYT1zLmNydXNoWzBdPz84O2E9TWF0aC5tYXgoMSxhKTtmb3IobGV0IHU9MDt1PEg7dSsrKWZvcihsZXQgYz0wO2M8bi5sZW5ndGg7YysrKXtjb25zdCBsPU1hdGgucG93KDIsYS0xKTtpW2NdW3VdPU1hdGgucm91bmQobltjXVt1XSpsKS9sfXJldHVybiEwfX1yZWdpc3RlclByb2Nlc3NvcigiY3J1c2gtcHJvY2Vzc29yIixuZSk7Y2xhc3MgcmUgZXh0ZW5kcyBBdWRpb1dvcmtsZXRQcm9jZXNzb3J7c3RhdGljIGdldCBwYXJhbWV0ZXJEZXNjcmlwdG9ycygpe3JldHVyblt7bmFtZToic2hhcGUiLGRlZmF1bHRWYWx1ZTowfSx7bmFtZToicG9zdGdhaW4iLGRlZmF1bHRWYWx1ZToxfV19Y29uc3RydWN0b3IoKXtzdXBlcigpLHRoaXMuc3RhcnRlZD0hMX1wcm9jZXNzKHQsZSxzKXtjb25zdCBuPXRbMF0saT1lWzBdLG89blswXSE9PXZvaWQgMDtpZih0aGlzLnN0YXJ0ZWQmJiFvKXJldHVybiExO3RoaXMuc3RhcnRlZD1vO2xldCBhPXMuc2hhcGVbMF07YT1hPDE/YTouOTk5OTk5OTk5NixhPTIqYS8oMS1hKTtjb25zdCB1PU1hdGgubWF4KC4wMDEsTWF0aC5taW4oMSxzLnBvc3RnYWluWzBdKSk7Zm9yKGxldCBjPTA7YzxIO2MrKylmb3IobGV0IGw9MDtsPG4ubGVuZ3RoO2wrKylpW2xdW2NdPSgxK2EpKm5bbF1bY10vKDErYSpNYXRoLmFicyhuW2xdW2NdKSkqdTtyZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoInNoYXBlLXByb2Nlc3NvciIscmUpO2NsYXNzIHp0e2NvbnN0cnVjdG9yKCl7QXQodGhpcywiczAiLDApO0F0KHRoaXMsInMxIiwwKX11cGRhdGUodCxlLHM9MCl7cz1CKHMsMCwxKSxlPUIoZSwwLHNhbXBsZVJhdGUvMi0xKTtjb25zdCBuPUIoMipNYXRoLnNpbihlKlIqTCksMCwxLjE0KSxvPTEtTWF0aC5wb3coLjUsOCpzKzEpKm47cmV0dXJuIHRoaXMuczA9byp0aGlzLnMwLW4qdGhpcy5zMStuKnQsdGhpcy5zMT1vKnRoaXMuczErbip0aGlzLnMwLHRoaXMuczF9fWNsYXNzIGllIGV4dGVuZHMgQXVkaW9Xb3JrbGV0UHJvY2Vzc29ye3N0YXRpYyBnZXQgcGFyYW1ldGVyRGVzY3JpcHRvcnMoKXtyZXR1cm5be25hbWU6InZhbHVlIixkZWZhdWx0VmFsdWU6LjV9XX1jb25zdHJ1Y3Rvcigpe3N1cGVyKCksdGhpcy5maWx0ZXJzPVtuZXcgenQsbmV3IHp0XX1wcm9jZXNzKHQsZSxzKXtjb25zdCBuPXRbMF0saT1lWzBdLG89blswXSE9PXZvaWQgMDt0aGlzLnN0YXJ0ZWQ9bztjb25zdCBhPUIocy52YWx1ZVswXSwwLDEpO2xldCB1PSJub25lIixjLGw9MTthPi41MT8odT0iaGlwYXNzIixsPShhLS41KSoyKTphPC40OSYmKHU9ImxvcGFzcyIsbD1hKjIpLGM9TWF0aC5wb3cobCoxMSw0KTtmb3IobGV0IGY9MDtmPG4ubGVuZ3RoO2YrKylmb3IobGV0IGQ9MDtkPEg7ZCsrKXU9PSJub25lIj9pW2ZdW2RdPW5bZl1bZF06KHRoaXMuZmlsdGVyc1tmXS51cGRhdGUobltmXVtkXSxjLC4xKSx1PT09ImxvcGFzcyI/aVtmXVtkXT10aGlzLmZpbHRlcnNbZl0uczE6dT09PSJoaXBhc3MiP2lbZl1bZF09bltmXVtkXS10aGlzLmZpbHRlcnNbZl0uczE6aVtmXVtkXT1uW2ZdW2RdKTtyZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoImRqZi1wcm9jZXNzb3IiLGllKTtjbGFzcyBvZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3NvcntzdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW3tuYW1lOiJmcmVxdWVuY3kiLGRlZmF1bHRWYWx1ZTo1MDB9LHtuYW1lOiJxIixkZWZhdWx0VmFsdWU6MX0se25hbWU6ImRyaXZlIixkZWZhdWx0VmFsdWU6LjY5fV19Y29uc3RydWN0b3IoKXtzdXBlcigpLHRoaXMuc3RhcnRlZD0hMSx0aGlzLnAwPVswLDBdLHRoaXMucDE9WzAsMF0sdGhpcy5wMj1bMCwwXSx0aGlzLnAzPVswLDBdLHRoaXMucDMyPVswLDBdLHRoaXMucDMzPVswLDBdLHRoaXMucDM0PVswLDBdfXByb2Nlc3ModCxlLHMpe2NvbnN0IG49dFswXSxpPWVbMF0sbz1uWzBdIT09dm9pZCAwO2lmKHRoaXMuc3RhcnRlZCYmIW8pcmV0dXJuITE7dGhpcy5zdGFydGVkPW87Y29uc3QgYT1zLnFbMF0sdT1CKE1hdGguZXhwKHMuZHJpdmVbMF0pLC4xLDJlMyk7bGV0IGM9cy5mcmVxdWVuY3lbMF07Yz1jKnoqTCxjPWM+MT8xOmM7Y29uc3QgbD1NYXRoLm1pbig4LGEqLjEzKTtsZXQgZj0xL3UqTWF0aC5taW4oMS43NSwxK2wpO2ZvcihsZXQgZD0wO2Q8SDtkKyspZm9yKGxldCBoPTA7aDxuLmxlbmd0aDtoKyspe2NvbnN0IHA9dGhpcy5wM1toXSouMzYwODkxK3RoaXMucDMyW2hdKi40MTcyOSt0aGlzLnAzM1toXSouMTc3ODk2K3RoaXMucDM0W2hdKi4wNDM5NzI1O3RoaXMucDM0W2hdPXRoaXMucDMzW2hdLHRoaXMucDMzW2hdPXRoaXMucDMyW2hdLHRoaXMucDMyW2hdPXRoaXMucDNbaF0sdGhpcy5wMFtoXSs9KFkobltoXVtkXSp1LWwqcCktWSh0aGlzLnAwW2hdKSkqYyx0aGlzLnAxW2hdKz0oWSh0aGlzLnAwW2hdKS1ZKHRoaXMucDFbaF0pKSpjLHRoaXMucDJbaF0rPShZKHRoaXMucDFbaF0pLVkodGhpcy5wMltoXSkpKmMsdGhpcy5wM1toXSs9KFkodGhpcy5wMltoXSktWSh0aGlzLnAzW2hdKSkqYyxpW2hdW2RdPXAqZn1yZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoImxhZGRlci1wcm9jZXNzb3IiLG9lKTtjbGFzcyBhZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3NvcntzdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW3tuYW1lOiJkaXN0b3J0IixkZWZhdWx0VmFsdWU6MH0se25hbWU6InBvc3RnYWluIixkZWZhdWx0VmFsdWU6MX1dfWNvbnN0cnVjdG9yKHtwcm9jZXNzb3JPcHRpb25zOnR9KXtzdXBlcigpLHRoaXMuc3RhcnRlZD0hMSx0aGlzLmFsZ29yaXRobT1RdCh0LmFsZ29yaXRobSl9cHJvY2Vzcyh0LGUscyl7Y29uc3Qgbj10WzBdLGk9ZVswXSxvPW5bMF0hPT12b2lkIDA7aWYodGhpcy5zdGFydGVkJiYhbylyZXR1cm4hMTt0aGlzLnN0YXJ0ZWQ9bztmb3IobGV0IGE9MDthPEg7YSsrKXtjb25zdCB1PUIoZyhzLnBvc3RnYWluLGEpLC4wMDEsMSksYz1NYXRoLmV4cG0xKGcocy5kaXN0b3J0LGEpKTtmb3IobGV0IGw9MDtsPG4ubGVuZ3RoO2wrKyl7Y29uc3QgZj1uW2xdW2FdO2lbbF1bYV09dSp0aGlzLmFsZ29yaXRobShmLGMpfX1yZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoImRpc3RvcnQtcHJvY2Vzc29yIixhZSk7Y2xhc3MgY2UgZXh0ZW5kcyBBdWRpb1dvcmtsZXRQcm9jZXNzb3J7Y29uc3RydWN0b3IoKXtzdXBlcigpLHRoaXMucG9ydC5vbm1lc3NhZ2U9dD0+e2NvbnN0e3R5cGU6ZSxwYXlsb2FkOnN9PXQuZGF0YXx8e307ZT09PSJpbml0aWFsaXplIiYmdGhpcy5pbml0aWFsaXplKHMpfSx0aGlzLmluaXRpYWxpemUoKX1pbml0aWFsaXplKHQpe3RoaXMucGhhc2U9W119c3RhdGljIGdldCBwYXJhbWV0ZXJEZXNjcmlwdG9ycygpe3JldHVyblt7bmFtZToiYmVnaW4iLGRlZmF1bHRWYWx1ZTotMSxtYXg6TnVtYmVyLlBPU0lUSVZFX0lORklOSVRZLG1pbjotMX0se25hbWU6ImVuZCIsZGVmYXVsdFZhbHVlOi0xLG1heDpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFksbWluOi0xfSx7bmFtZToiZnJlcXVlbmN5IixkZWZhdWx0VmFsdWU6NDQwLG1pbjpOdW1iZXIuRVBTSUxPTn0se25hbWU6InBhbnNwcmVhZCIsZGVmYXVsdFZhbHVlOi40LG1pbjowLG1heDoxfSx7bmFtZToiZnJlcXNwcmVhZCIsZGVmYXVsdFZhbHVlOi4yLG1pbjowfSx7bmFtZToiZGV0dW5lIixkZWZhdWx0VmFsdWU6MCxtaW46MH0se25hbWU6InZvaWNlcyIsZGVmYXVsdFZhbHVlOjUsbWluOjEsYXV0b21hdGlvblJhdGU6ImstcmF0ZSJ9XX1wcm9jZXNzKHQsZSxzKXtjb25zdCBuPXMuYmVnaW5bMF0saT1zLmVuZFswXSxvPW4+PTAsYT1pPj0wLHU9YSYmY3VycmVudFRpbWU+PWkrLjUsYz1hJiZjdXJyZW50VGltZT49aSxsPWN1cnJlbnRUaW1lPD1uO2lmKHUpcmV0dXJuITE7aWYoY3x8bHx8IW8pcmV0dXJuITA7Y29uc3QgZj1lWzBdLGQ9cy52b2ljZXNbMF07Zm9yKGxldCBoPTA7aDxmWzBdLmxlbmd0aDtoKyspe2NvbnN0IHA9ZyhzLmRldHVuZSxoKSxtPWcocy5mcmVxc3ByZWFkLGgpLEk9ZyhzLnBhbnNwcmVhZCxoKSouNSsuNTtsZXQgVD1NYXRoLnNxcnQoMS1JKSxiPU1hdGguc3FydChJKSx3PWcocy5mcmVxdWVuY3ksaCk7dz1ldCh3LHAvMTAwKTtjb25zdCBNPVJ0KGQsbSk7Zm9yKGxldCB2PTA7djxkO3YrKyl7Y29uc3QgUz1ldCh3LE0odikpLFY9SihTKkwpO3RoaXMucGhhc2Vbdl09dGhpcy5waGFzZVt2XT8/TWF0aC5yYW5kb20oKTtjb25zdCB4PWd0LnNhd2JsZXAodGhpcy5waGFzZVt2XSxWKTtmWzBdW2hdKz14KlQsZlsxXVtoXSs9eCpiO2xldCBBPXRoaXMucGhhc2Vbdl0rVjtBPj0xJiYoQS09MSksdGhpcy5waGFzZVt2XT1BO2NvbnN0IE89VDtUPWIsYj1PfX1yZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoInN1cGVyc2F3LW9zY2lsbGF0b3IiLGNlKTtjb25zdCB1ZT0yMDQ4LGJ0PW5ldyBNYXA7ZnVuY3Rpb24gaGUocil7aWYoIWJ0LmhhcyhyKSl7Y29uc3QgdD1uZXcgRmxvYXQzMkFycmF5KHIpO2ZvcihsZXQgZT0wO2U8cjtlKyspdFtlXT0uNSooMS1NYXRoLmNvcyh6KmUvcikpO2J0LnNldChyLHQpfXJldHVybiBidC5nZXQocil9Y2xhc3MgbGUgZXh0ZW5kcyAke3N0YXRpYyBnZXQgcGFyYW1ldGVyRGVzY3JpcHRvcnMoKXtyZXR1cm5be25hbWU6InBpdGNoRmFjdG9yIixkZWZhdWx0VmFsdWU6MX1dfWNvbnN0cnVjdG9yKHQpe3QucHJvY2Vzc29yT3B0aW9ucz17YmxvY2tTaXplOnVlfSxzdXBlcih0KSx0aGlzLnRpbWVDdXJzb3I9MCx0aGlzLmZmdFNpemU9dGhpcy5ibG9ja1NpemUsdGhpcy5pbnZmZnRTaXplPTEvdGhpcy5mZnRTaXplLHRoaXMuaGFubldpbmRvdz1oZSh0aGlzLmZmdFNpemUpLHRoaXMuZmZ0PW5ldyBMdCh0aGlzLmZmdFNpemUpLHRoaXMuZnJlcUNvbXBsZXhCdWZmZXI9dGhpcy5mZnQuY3JlYXRlQ29tcGxleEFycmF5KCksdGhpcy5mcmVxQ29tcGxleEJ1ZmZlclNoaWZ0ZWQ9dGhpcy5mZnQuY3JlYXRlQ29tcGxleEFycmF5KCksdGhpcy50aW1lQ29tcGxleEJ1ZmZlcj10aGlzLmZmdC5jcmVhdGVDb21wbGV4QXJyYXkoKSx0aGlzLm1hZ25pdHVkZXM9bmV3IEZsb2F0MzJBcnJheSh0aGlzLmZmdFNpemUvMisxKSx0aGlzLnBlYWtJbmRleGVzPW5ldyBJbnQzMkFycmF5KHRoaXMubWFnbml0dWRlcy5sZW5ndGgpLHRoaXMubmJQZWFrcz0wfXByb2Nlc3NPTEEodCxlLHMpe2xldCBuPXMucGl0Y2hGYWN0b3Jbcy5waXRjaEZhY3Rvci5sZW5ndGgtMV07bjwwJiYobj1uKi4yNSksbj1NYXRoLm1heCgwLG4rMSk7Zm9yKGxldCBpPTA7aTx0aGlzLm5iSW5wdXRzO2krKylmb3IobGV0IG89MDtvPHRbaV0ubGVuZ3RoO28rKyl7Y29uc3QgYT10W2ldW29dLHU9ZVtpXVtvXTt0aGlzLmFwcGx5SGFubldpbmRvdyhhKSx0aGlzLmZmdC5yZWFsVHJhbnNmb3JtKHRoaXMuZnJlcUNvbXBsZXhCdWZmZXIsYSksdGhpcy5jb21wdXRlTWFnbml0dWRlcygpLHRoaXMuZmluZFBlYWtzKCksdGhpcy5zaGlmdFBlYWtzKG4pLHRoaXMuZmZ0LmNvbXBsZXRlU3BlY3RydW0odGhpcy5mcmVxQ29tcGxleEJ1ZmZlclNoaWZ0ZWQpLHRoaXMuZmZ0LmludmVyc2VUcmFuc2Zvcm0odGhpcy50aW1lQ29tcGxleEJ1ZmZlcix0aGlzLmZyZXFDb21wbGV4QnVmZmVyU2hpZnRlZCksdGhpcy5mZnQuZnJvbUNvbXBsZXhBcnJheSh0aGlzLnRpbWVDb21wbGV4QnVmZmVyLHUpLHRoaXMuYXBwbHlIYW5uV2luZG93KHUpfXRoaXMudGltZUN1cnNvcis9dGhpcy5ob3BTaXplfWFwcGx5SGFubldpbmRvdyh0KXtmb3IobGV0IGU9MDtlPHRoaXMuYmxvY2tTaXplO2UrKyl0W2VdKj10aGlzLmhhbm5XaW5kb3dbZV0qMS42Mn1jb21wdXRlTWFnbml0dWRlcygpe2xldCB0PTAsZT0wO2Zvcig7dDx0aGlzLm1hZ25pdHVkZXMubGVuZ3RoOyl7Y29uc3Qgcz10aGlzLmZyZXFDb21wbGV4QnVmZmVyW2VdLG49dGhpcy5mcmVxQ29tcGxleEJ1ZmZlcltlKzFdO3RoaXMubWFnbml0dWRlc1t0XT1zKioyK24qKjIsdCs9MSxlKz0yfX1maW5kUGVha3MoKXt0aGlzLm5iUGVha3M9MDtsZXQgdD0yO2NvbnN0IGU9dGhpcy5tYWduaXR1ZGVzLmxlbmd0aC0yO2Zvcig7dDxlOyl7Y29uc3Qgcz10aGlzLm1hZ25pdHVkZXNbdF07aWYodGhpcy5tYWduaXR1ZGVzW3QtMV0+PXN8fHRoaXMubWFnbml0dWRlc1t0LTJdPj1zKXt0Kys7Y29udGludWV9aWYodGhpcy5tYWduaXR1ZGVzW3QrMV0+PXN8fHRoaXMubWFnbml0dWRlc1t0KzJdPj1zKXt0Kys7Y29udGludWV9dGhpcy5wZWFrSW5kZXhlc1t0aGlzLm5iUGVha3NdPXQsdGhpcy5uYlBlYWtzKyssdCs9Mn19c2hpZnRQZWFrcyh0KXt0aGlzLmZyZXFDb21wbGV4QnVmZmVyU2hpZnRlZC5maWxsKDApO2ZvcihsZXQgZT0wO2U8dGhpcy5uYlBlYWtzO2UrKyl7Y29uc3Qgcz10aGlzLnBlYWtJbmRleGVzW2VdLG49dHQocyp0KTtpZihuPnRoaXMubWFnbml0dWRlcy5sZW5ndGgpYnJlYWs7bGV0IGk9MCxvPXRoaXMuZmZ0U2l6ZTtlPjAmJihpPXMtdHQoKHMtdGhpcy5wZWFrSW5kZXhlc1tlLTFdKS8yKSksZTx0aGlzLm5iUGVha3MtMSYmKG89cytKdCgodGhpcy5wZWFrSW5kZXhlc1tlKzFdLXMpLzIpKTtjb25zdCBhPWktcyx1PW8tcyxjPXoqdGhpcy5pbnZmZnRTaXplKihuLXMpLGw9TWF0aC5jb3MoYyp0aGlzLnRpbWVDdXJzb3IpLGY9TWF0aC5zaW4oYyp0aGlzLnRpbWVDdXJzb3IpO2ZvcihsZXQgZD1hO2Q8dTtkKyspe2NvbnN0IGg9cytkLHA9bitkO2lmKHA+PXRoaXMubWFnbml0dWRlcy5sZW5ndGgpYnJlYWs7Y29uc3QgbT0yKmgsST1tKzEsVD10aGlzLmZyZXFDb21wbGV4QnVmZmVyW21dLGI9dGhpcy5mcmVxQ29tcGxleEJ1ZmZlcltJXSx3PVQqbC1iKmYsTT1UKmYrYipsLHY9MipwLFM9disxO3RoaXMuZnJlcUNvbXBsZXhCdWZmZXJTaGlmdGVkW3ZdKz13LHRoaXMuZnJlcUNvbXBsZXhCdWZmZXJTaGlmdGVkW1NdKz1NfX19fXJlZ2lzdGVyUHJvY2Vzc29yKCJwaGFzZS12b2NvZGVyLXByb2Nlc3NvciIsbGUpO2NsYXNzIGZlIGV4dGVuZHMgQXVkaW9Xb3JrbGV0UHJvY2Vzc29ye2NvbnN0cnVjdG9yKCl7c3VwZXIoKSx0aGlzLnBoaT0tUix0aGlzLlkwPTAsdGhpcy5ZMT0wLHRoaXMuUFc9Uix0aGlzLkI9Mi4zLHRoaXMuZHBoaWY9MCx0aGlzLmVudmY9MH1zdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW3tuYW1lOiJiZWdpbiIsZGVmYXVsdFZhbHVlOjAsbWF4Ok51bWJlci5QT1NJVElWRV9JTkZJTklUWSxtaW46MH0se25hbWU6ImVuZCIsZGVmYXVsdFZhbHVlOjAsbWF4Ok51bWJlci5QT1NJVElWRV9JTkZJTklUWSxtaW46MH0se25hbWU6ImZyZXF1ZW5jeSIsZGVmYXVsdFZhbHVlOjQ0MCxtaW46TnVtYmVyLkVQU0lMT059LHtuYW1lOiJkZXR1bmUiLGRlZmF1bHRWYWx1ZTowLG1pbjpOdW1iZXIuTkVHQVRJVkVfSU5GSU5JVFksbWF4Ok51bWJlci5QT1NJVElWRV9JTkZJTklUWX0se25hbWU6InB1bHNld2lkdGgiLGRlZmF1bHRWYWx1ZToxLG1pbjowLG1heDpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFl9XX1wcm9jZXNzKHQsZSxzKXtpZih0aGlzLmRpc2Nvbm5lY3RlZClyZXR1cm4hMTtpZihjdXJyZW50VGltZTw9cy5iZWdpblswXSlyZXR1cm4hMDtpZihjdXJyZW50VGltZT49cy5lbmRbMF0pcmV0dXJuITE7Y29uc3Qgbj1lWzBdO2xldCBpPTEsbztmb3IobGV0IGE9MDthPChuWzBdLmxlbmd0aD8/MCk7YSsrKXtjb25zdCB1PSgxLUIoZyhzLnB1bHNld2lkdGgsYSksLS45OSwuOTkpKSpSLGM9ZyhzLmRldHVuZSxhKSxsPWV0KGcocy5mcmVxdWVuY3ksYSksYy8xMDApO289bCp6KkwsdGhpcy5kcGhpZis9LjEqKG8tdGhpcy5kcGhpZiksaSo9Ljk5OTgsdGhpcy5lbnZmKz0uMSooaS10aGlzLmVudmYpLHRoaXMuQj0yLjMqKDEtMWUtNCpsKSx0aGlzLkI8MCYmKHRoaXMuQj0wKSx0aGlzLnBoaSs9dGhpcy5kcGhpZix0aGlzLnBoaT49UiYmKHRoaXMucGhpLT16KTtsZXQgZj1NYXRoLmNvcyh0aGlzLnBoaSt0aGlzLkIqdGhpcy5ZMCk7dGhpcy5ZMD0uNSooZit0aGlzLlkwKTtsZXQgZD1NYXRoLmNvcyh0aGlzLnBoaSt0aGlzLkIqdGhpcy5ZMSt1KTt0aGlzLlkxPS41KihkK3RoaXMuWTEpO2ZvcihsZXQgaD0wO2g8bi5sZW5ndGg7aCsrKW5baF1bYV09LjE1KihmLWQpKnRoaXMuZW52Zn1yZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoInB1bHNlLW9zY2lsbGF0b3IiLGZlKTtjb25zdCBJdD17Yml0QzpmdW5jdGlvbihyLHQsZSl7cmV0dXJuIHImdD9lOjB9LGJyOmZ1bmN0aW9uKHIsdD04KXtpZih0PjMyKXRocm93IG5ldyBFcnJvcigiYnIoKSBTaXplIGNhbm5vdCBiZSBncmVhdGVyIHRoYW4gMzIiKTtsZXQgZT0wO2ZvcihsZXQgcz0wO3M8dDtzKyspZXw9SXQuYml0QyhyLDE8PHMsMTw8dC0ocysxKSk7cmV0dXJuIGV9LHNpbmY6ZnVuY3Rpb24ocil7cmV0dXJuIE1hdGguc2luKHIqUi8xMjgpfSxjb3NmOmZ1bmN0aW9uKHIpe3JldHVybiBNYXRoLmNvcyhyKlIvMTI4KX0sdGFuZjpmdW5jdGlvbihyKXtyZXR1cm4gTWF0aC50YW4ocipSLzEyOCl9LHJlZ0c6ZnVuY3Rpb24ocix0KXtyZXR1cm4gdC50ZXN0KHIudG9TdHJpbmcoMikpfX07bGV0IHV0LF90O2Z1bmN0aW9uIGRlKHIpe2lmKHV0PT1udWxsKXt1dD1PYmplY3QuZ2V0T3duUHJvcGVydHlOYW1lcyhNYXRoKSxfdD11dC5tYXAocz0+TWF0aFtzXSk7Y29uc3QgdD1PYmplY3QuZ2V0T3duUHJvcGVydHlOYW1lcyhJdCksZT10Lm1hcChzPT5JdFtzXSk7dXQucHVzaCgiaW50Iiwid2luZG93IiwuLi50KSxfdC5wdXNoKE1hdGguZmxvb3IsZ2xvYmFsVGhpcywuLi5lKX1yZXR1cm4gbmV3IEZ1bmN0aW9uKC4uLnV0LCJ0IixgcmV0dXJuIDAsCiR7cnx8MH07YCkuYmluZChnbG9iYWxUaGlzLC4uLl90KX1jbGFzcyBwZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3Nvcntjb25zdHJ1Y3Rvcigpe3N1cGVyKCksdGhpcy5wb3J0Lm9ubWVzc2FnZT10PT57bGV0e2NvZGVUZXh0OmV9PXQuZGF0YTtjb25zdHtieXRlQmVhdFN0YXJ0VGltZTpzfT10LmRhdGE7cyE9bnVsbCYmKHRoaXMudD0wLHRoaXMuaW5pdGlhbE9mZnNldD1NYXRoLmZsb29yKHMpKSxlPWUudHJpbSgpLnJlcGxhY2UoL15ldmFsXCh1bmVzY2FwZVwoZXNjYXBlKD86YHxcKCd8XCgifFwoYCkoLio/KSg/OmB8J1wpfCJcKXxgXCkpLnJlcGxhY2VcKFwvdVwoXC5cLlwpXC9nLFsiJ2BdXCQxJVsiJ2BdXClcKVwpJC8sKG4saSk9PnVuZXNjYXBlKGVzY2FwZShpKS5yZXBsYWNlKC91KC4uKS9nLCIkMSUiKSkpLHRoaXMuZnVuYz1kZShlKX0sdGhpcy5pbml0aWFsT2Zmc2V0PTAsdGhpcy50PW51bGwsdGhpcy5mdW5jPW51bGx9c3RhdGljIGdldCBwYXJhbWV0ZXJEZXNjcmlwdG9ycygpe3JldHVyblt7bmFtZToiYmVnaW4iLGRlZmF1bHRWYWx1ZTowLG1heDpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFksbWluOjB9LHtuYW1lOiJmcmVxdWVuY3kiLGRlZmF1bHRWYWx1ZTo0NDAsbWluOk51bWJlci5FUFNJTE9OfSx7bmFtZToiZGV0dW5lIixkZWZhdWx0VmFsdWU6MCxtaW46TnVtYmVyLk5FR0FUSVZFX0lORklOSVRZLG1heDpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFl9LHtuYW1lOiJlbmQiLGRlZmF1bHRWYWx1ZTowLG1heDpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFksbWluOjB9XX1wcm9jZXNzKHQsZSxzKXtpZih0aGlzLmRpc2Nvbm5lY3RlZClyZXR1cm4hMTtpZihjdXJyZW50VGltZTw9cy5iZWdpblswXSlyZXR1cm4hMDtpZihjdXJyZW50VGltZT49cy5lbmRbMF0pcmV0dXJuITE7dGhpcy50PT1udWxsJiYodGhpcy50PXMuYmVnaW5bMF0qc2FtcGxlUmF0ZSk7Y29uc3Qgbj1lWzBdLGk9MjU2Kkw7Zm9yKGxldCBvPTA7bzxuWzBdLmxlbmd0aDtvKyspe2NvbnN0IGE9ZyhzLmRldHVuZSxvKSx1PWV0KGcocy5mcmVxdWVuY3ksbyksYS8xMDApLGM9aSp1KnRoaXMudCt0aGlzLmluaXRpYWxPZmZzZXQsZj0odGhpcy5mdW5jKGMpJjI1NSkvMTI3LjUtMSxkPUIoZiouMiwtLjQsLjQpO2ZvcihsZXQgaD0wO2g8bi5sZW5ndGg7aCsrKW5baF1bb109ZDt0aGlzLnQrK31yZXR1cm4hMH19cmVnaXN0ZXJQcm9jZXNzb3IoImJ5dGUtYmVhdC1wcm9jZXNzb3IiLHBlKTtjbGFzcyBtZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3NvcntzdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW3tuYW1lOiJiZWdpbiIsZGVmYXVsdFZhbHVlOjB9LHtuYW1lOiJlbmQiLGRlZmF1bHRWYWx1ZTowfSx7bmFtZToiYXR0YWNrIixkZWZhdWx0VmFsdWU6LjAwNSxtaW5WYWx1ZTowfSx7bmFtZToiZGVjYXkiLGRlZmF1bHRWYWx1ZTouMTQsbWluVmFsdWU6MH0se25hbWU6InN1c3RhaW4iLGRlZmF1bHRWYWx1ZTowLG1pblZhbHVlOjAsbWF4VmFsdWU6MX0se25hbWU6InJlbGVhc2UiLGRlZmF1bHRWYWx1ZTouMSxtaW5WYWx1ZTowfSx7bmFtZToiYXR0YWNrQ3VydmUiLGRlZmF1bHRWYWx1ZTowLG1pblZhbHVlOi0xLG1heFZhbHVlOjF9LHtuYW1lOiJkZWNheUN1cnZlIixkZWZhdWx0VmFsdWU6MCxtaW5WYWx1ZTotMSxtYXhWYWx1ZToxfSx7bmFtZToicmVsZWFzZUN1cnZlIixkZWZhdWx0VmFsdWU6MCxtaW5WYWx1ZTotMSxtYXhWYWx1ZToxfSx7bmFtZToiZGVwdGgiLGRlZmF1bHRWYWx1ZToxfSx7bmFtZToibWluIixkZWZhdWx0VmFsdWU6LTFlOX0se25hbWU6Im1heCIsZGVmYXVsdFZhbHVlOjFlOX0se25hbWU6InJldHJpZ2dlciIsZGVmYXVsdFZhbHVlOjEsbWluVmFsdWU6MCxtYXhWYWx1ZToxfV19Y29uc3RydWN0b3IoKXtzdXBlcigpLHRoaXMudmFsPTAsdGhpcy5zZWdJZHg9MCx0aGlzLnN0YXRlPTAsdGhpcy5iZWdpblRpbWU9MCx0aGlzLmVuZFRpbWU9MCx0aGlzLmF0dGFja1N0YXJ0PTB9X3dhcnAodCxlLHM9OCl7aWYodD09PTB8fHQ9PT0xKXJldHVybiB0O2lmKGU+MCl7Y29uc3Qgbj0xK3MqZTtyZXR1cm4gMS1NYXRoLnBvdygxLXQsbil9ZWxzZXtjb25zdCBuPTEtcyplO3JldHVybiBNYXRoLnBvdyh0LG4pfX1fYWR2YW5jZSh0LGUscyxuKXtpZihzPT09MHx8dD09PWUpdGhpcy52YWw9ZTtlbHNle2NvbnN0IGk9TWF0aC5taW4oMSwoY3VycmVudFRpbWUtdGhpcy5iZWdpblRpbWUpL3MpLG89dGhpcy5fd2FycChpLG4pO3RoaXMudmFsPXQrKGUtdCkqb319cHJvY2Vzcyh0LGUscyl7Y29uc3Qgbj1zLmJlZ2luWzBdLGk9cy5lbmRbMF07aWYoY3VycmVudFRpbWU+PWkpcmV0dXJuITE7aWYoY3VycmVudFRpbWU8PW4pcmV0dXJuITA7Y29uc3Qgbz1lWzBdWzBdLGE9ZyhzLnJldHJpZ2dlciwwKT49LjU7biE9PXRoaXMuYmVnaW5UaW1lJiYodGhpcy5zdGF0ZT09PTB8fGEpJiYodGhpcy5iZWdpblRpbWU9bix0aGlzLnN0YXRlPTEsdGhpcy5lbmRUaW1lPWcocy5lbmQsMCksdGhpcy5hdHRhY2tTdGFydD10aGlzLnZhbCk7Y29uc3QgdT10aGlzLmVuZFRpbWUtdGhpcy5iZWdpblRpbWU7Zm9yKGxldCBjPTA7YzxvLmxlbmd0aDtjKyspe2NvbnN0IGw9ZyhzLmF0dGFjayxjKSxmPWcocy5kZWNheSxjKSxkPWcocy5zdXN0YWluLGMpLGg9ZyhzLnJlbGVhc2UsYykscD1nKHMuYXR0YWNrQ3VydmUsYyksbT1nKHMuZGVjYXlDdXJ2ZSxjKSxJPWcocy5yZWxlYXNlQ3VydmUsYyksVD1nKHMuZGVwdGgsYyksYj1nKHMubWluLGMpLHc9ZyhzLm1heCxjKSxNPVt7dGltZTpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFksc3RhcnQ6MCx0YXJnZXQ6MH0se3RpbWU6bCxzdGFydDp0aGlzLmF0dGFja1N0YXJ0LHRhcmdldDoxLGN1cnZlOnB9LHt0aW1lOmwrZixzdGFydDoxLHRhcmdldDpkLGN1cnZlOm19LHt0aW1lOnUsc3RhcnQ6ZCx0YXJnZXQ6ZH0se3RpbWU6dStoLHN0YXJ0OmQsdGFyZ2V0OjAsY3VydmU6SX1dO2xldHt0aW1lOnYsc3RhcnQ6Uyx0YXJnZXQ6VixjdXJ2ZTp4fT1NW3RoaXMuc3RhdGVdO2Zvcih0aGlzLl9hZHZhbmNlKFMsVix2LHgpO2N1cnJlbnRUaW1lLXRoaXMuYmVnaW5UaW1lPj12Oyl0aGlzLnN0YXRlPSh0aGlzLnN0YXRlKzEpJU0ubGVuZ3RoLHY9TVt0aGlzLnN0YXRlXS50aW1lO29bY109Qih0aGlzLnZhbCpULGIsdyl9cmV0dXJuITB9fXJlZ2lzdGVyUHJvY2Vzc29yKCJlbnZlbG9wZS1wcm9jZXNzb3IiLG1lKTtjb25zdCBQPU9iamVjdC5mcmVlemUoe05PTkU6MCxBU1lNOjEsTUlSUk9SOjIsQkVORFA6MyxCRU5ETTo0LEJFTkRNUDo1LFNZTkM6NixRVUFOVDo3LEZPTEQ6OCxQV006OSxPUkJJVDoxMCxTUElOOjExLENIQU9TOjEyLFBSSU1FUzoxMyxCSU5BUlk6MTQsQlJPV05JQU46MTUsUkVDSVBST0NBTDoxNixXT1JNSE9MRToxNyxMT0dJU1RJQzoxOCxTSUdNT0lEOjE5LEZSQUNUQUw6MjAsRkxJUDoyMX0pO2Z1bmN0aW9uIHZlKHIpe3JldHVybiByPXIrMjEyNzkxMjIxNCsocjw8MTIpLHI9cl4zMzQ1MDcyNzAwXnI+Pj4xOSxyPXIrMzc0NzYxMzkzKyhyPDw1KSxyPXIrMzU1MDYzNTExNl5yPDw5LHI9cis0MjUxOTkzNzk3KyhyPDwzKSxyPXJeMzA0MjU5NDU2OV5yPj4+MTYscj4+PjB9Y29uc3QgRHQ9cj0+KHZlKHIpPj4+OCkvMTY3NzcyMTY7ZnVuY3Rpb24gZ2Uocix0KXtsZXQgZT0wO2ZvcihsZXQgcz0wO3M8dDtzKyspZT1lPDwxfHImMSxyPj4+PTE7cmV0dXJuIGV9ZnVuY3Rpb24gYmUocil7Y29uc3QgdD1NYXRoLmZsb29yKHIpLGU9ci10LHM9RHQodCksbj1EdCh0KzEpO3JldHVybiBzKyhuLXMpKmV9ZnVuY3Rpb24gSWUocix0PTQpe2xldCBlPS41LHM9MCxuPTAsaT0xO2ZvcihsZXQgbz0wO288dDtvKyspcys9ZSpiZShyKmkpLG4rPWUsZSo9LjUsaSo9MjtyZXR1cm4gcy9uKjItMX1jb25zdCBUdD17fTtjbGFzcyBfZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3NvcntzdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW3tuYW1lOiJiZWdpbiIsZGVmYXVsdFZhbHVlOi0xLG1pbjotMSxtYXg6TnVtYmVyLlBPU0lUSVZFX0lORklOSVRZfSx7bmFtZToiZW5kIixkZWZhdWx0VmFsdWU6LTEsbWluOi0xLG1heDpOdW1iZXIuUE9TSVRJVkVfSU5GSU5JVFl9LHtuYW1lOiJmcmVxdWVuY3kiLGRlZmF1bHRWYWx1ZTo0NDAsbWluOk51bWJlci5FUFNJTE9OfSx7bmFtZToiZGV0dW5lIixkZWZhdWx0VmFsdWU6MH0se25hbWU6ImZyZXFzcHJlYWQiLGRlZmF1bHRWYWx1ZTouMTgsbWluOjB9LHtuYW1lOiJwb3NpdGlvbiIsZGVmYXVsdFZhbHVlOjAsbWluOjAsbWF4OjF9LHtuYW1lOiJ3YXJwIixkZWZhdWx0VmFsdWU6MCxtaW46MCxtYXg6MX0se25hbWU6IndhcnBNb2RlIixkZWZhdWx0VmFsdWU6MH0se25hbWU6InZvaWNlcyIsZGVmYXVsdFZhbHVlOjEsbWluOjEsYXV0b21hdGlvblJhdGU6ImstcmF0ZSJ9LHtuYW1lOiJwYW5zcHJlYWQiLGRlZmF1bHRWYWx1ZTouNyxtaW46MCxtYXg6MX0se25hbWU6InBoYXNlcmFuZCIsZGVmYXVsdFZhbHVlOjAsbWluOjAsbWF4OjF9XX1jb25zdHJ1Y3Rvcih0KXtzdXBlcih0KSx0aGlzLnBvcnQub25tZXNzYWdlPWU9Pntjb25zdHt0eXBlOnMscGF5bG9hZDpufT1lLmRhdGF8fHt9O3M9PT0iaW5pdGlhbGl6ZSImJnRoaXMuaW5pdGlhbGl6ZShuKX0sdGhpcy5pbml0aWFsaXplKCl9aW5pdGlhbGl6ZSh0KXtpZih0aGlzLnRhYmxlPW51bGwsdGhpcy5mcmFtZUxlbj1udWxsLHRoaXMubnVtRnJhbWVzPW51bGwsdGhpcy5waGFzZT1bXSx0IT1udWxsJiZ0LmtleSl7Y29uc3QgZT10LmtleTt0aGlzLmZyYW1lTGVuPXQuZnJhbWVMZW4sVHRbZV18fChUdFtlXT10LmZyYW1lcyksdGhpcy50YWJsZT1UdFtlXSx0aGlzLm51bUZyYW1lcz10aGlzLnRhYmxlLmxlbmd0aH19X21pcnJvcih0KXtyZXR1cm4gMS1NYXRoLmFicygyKnQtMSl9X3RvQml0cyh0LGU9MixzPTEyKXtjb25zdCBuPXMrKGUtcykqdDtyZXR1cm57YjpuLG46dHQoTWF0aC5wb3coMixuKSl9fV93YXJwUGhhc2UodCxlLHMpe3N3aXRjaChzKXtjYXNlIFAuTk9ORTpyZXR1cm4gdDtjYXNlIFAuQVNZTTp7Y29uc3Qgbj0uMDErLjk5KmU7cmV0dXJuIHQ8bj8uNSp0L246LjUrLjUqKHQtbikvKDEtbil9Y2FzZSBQLk1JUlJPUjpyZXR1cm4gdGhpcy5fbWlycm9yKHRoaXMuX3dhcnBQaGFzZSh0LGUsUC5BU1lNKSk7Y2FzZSBQLkJFTkRQOnJldHVybiBNYXRoLnBvdyh0LDErMyplKTtjYXNlIFAuQkVORE06cmV0dXJuIE1hdGgucG93KHQsMS8oMSszKmUpKTtjYXNlIFAuQkVORE1QOnJldHVybiBlPC41P3RoaXMuX3dhcnBQaGFzZSh0LDEtMiplLDMpOnRoaXMuX3dhcnBQaGFzZSh0LDIqZS0xLDIpO2Nhc2UgUC5TWU5DOntjb25zdCBuPU1hdGgucG93KDE2LGUqKjIpO3JldHVybiB0Km4lMX1jYXNlIFAuUVVBTlQ6e2NvbnN0e259PXRoaXMuX3RvQml0cyhlKTtyZXR1cm4gWCh0Km4pL259Y2FzZSBQLkZPTEQ6e2NvbnN0IGk9MStNYXRoLm1heCgxLHR0KDcqZSkpO3JldHVybiBNYXRoLmFicyhFdChpKnQpLS41KSoyfWNhc2UgUC5QV006e2NvbnN0IG49QiguNSsuNDkqKDIqZS0xKSwwLDEpO3JldHVybiB0PG4/dC9uKi41Oi41Kyh0LW4pLygxLW4pKi41fWNhc2UgUC5PUkJJVDp7Y29uc3Qgbj0uNSplO3JldHVybiBKKHQrbipNYXRoLnNpbih6KjMqdCkpfWNhc2UgUC5TUElOOntjb25zdCBuPS41KmUse246aX09dGhpcy5fdG9CaXRzKGUsMSw2KTtyZXR1cm4gSih0K24qTWF0aC5zaW4oeippKnQpKX1jYXNlIFAuQ0hBT1M6e2NvbnN0IGk9KDMuNysuMyplKSp0KigxLXQpO3JldHVybiBCKCgxLWUpKnQrZSppLDAsMSl9Y2FzZSBQLlBSSU1FUzp7Y29uc3Qgbj1vPT57aWYobzwyKXJldHVybiExO2lmKG8lMj09PTApcmV0dXJuIG89PT0yO2ZvcihsZXQgYT0zO2EqKjI8PW87YSs9MilpZihvJWE9PT0wKXJldHVybiExO3JldHVybiEwfTtsZXR7bjppfT10aGlzLl90b0JpdHMoZSwzKTtmb3IoOyFuKGkpOylpKys7cmV0dXJuIFgodCppKS9pfWNhc2UgUC5CSU5BUlk6e2xldHtiOm59PXRoaXMuX3RvQml0cyhlLDMpO249dHQobik7Y29uc3QgaT0xPDxuLG89WCh0KmkpO3JldHVybiBnZShvLG4pL2l9Y2FzZSBQLkJST1dOSUFOOntjb25zdCBuPS4yNSplKkllKDY0KnQsNCk7cmV0dXJuIEoodCtuKX1jYXNlIFAuUkVDSVBST0NBTDp7Y29uc3Qgbj0yKzQqZSxpPXQqbixvPXQrKDEtdCkqbixhPW8+MWUtMTI/aS9vOjA7cmV0dXJuIEIoYSwwLDEpfWNhc2UgUC5XT1JNSE9MRTp7Y29uc3Qgbj1CKC44KmUsMCwxKSxpPS41KigxLW4pLG89LjUqKDErbik7cmV0dXJuIHQ8aT90L2kqLjU6dD5vPy41KigxKyh0LW8pLygxLW8pKTouNX1jYXNlIFAuTE9HSVNUSUM6e2xldCBuPXQ7Y29uc3QgaT0zLjYrLjQqZSxvPTErdHQoMiplKTtmb3IobGV0IGE9MDthPG87YSsrKW49aSpuKigxLW4pO3JldHVybiBCKG4sMCwxKX1jYXNlIFAuU0lHTU9JRDp7Y29uc3Qgbj0xKzEwKmUsaT10LS41LG89MS8oMStNYXRoLmV4cCgtbippKSksYT0xLygxK01hdGguZXhwKC41Km4pKSx1PTEvKDErTWF0aC5leHAoLS41Km4pKTtyZXR1cm4oby1hKS8odS1hKX1jYXNlIFAuRlJBQ1RBTDp7Y29uc3Qgbj0uNSpNYXRoLnNpbih6KnQpKmU7cmV0dXJuIEoodCtuKX1jYXNlIFAuRkxJUDpyZXR1cm4gdDtkZWZhdWx0OnJldHVybiB0fX1fc2FtcGxlRnJhbWUodCxlKXtjb25zdCBzPXQubGVuZ3RoLG49ZSpzO2xldCBpPW58MDtpPj1zJiYoaT0wKTtjb25zdCBvPW4taSxhPXRbaV07bGV0IHU9aSsxO3U+PXMmJih1PTApO2NvbnN0IGM9dFt1XTtyZXR1cm4gYSsoYy1hKSpvfXByb2Nlc3ModCxlLHMpe2NvbnN0IG49cy5iZWdpblswXSxpPXMuZW5kWzBdLG89bj49MCxhPWk+PTAsdT1hJiZjdXJyZW50VGltZT49aSsuNSxjPWEmJmN1cnJlbnRUaW1lPj1pLGw9Y3VycmVudFRpbWU8PW47aWYodSlyZXR1cm4hMTtpZihjfHxsfHwhbylyZXR1cm4hMDtjb25zdCBmPWVbMF1bMF0sZD1lWzBdWzFdfHxlWzBdWzBdO2lmKCF0aGlzLnRhYmxlKXJldHVybiBmLmZpbGwoMCksZCE9PWYmJmQuc2V0KGYpLCEwO2NvbnN0IGg9cy52b2ljZXNbMF07Zm9yKGxldCBwPTA7cDxmLmxlbmd0aDtwKyspe2NvbnN0IG09ZyhzLmRldHVuZSxwKSxJPWcocy5mcmVxc3ByZWFkLHApLGI9QihnKHMucG9zaXRpb24scCksMCwxKSoodGhpcy5udW1GcmFtZXMtMSksdz1ifDAsTT1iLXcsdj1CKGcocy53YXJwLHApLDAsMSksUz1nKHMud2FycE1vZGUscCksVj1CKGcocy5waGFzZXJhbmQscCksMCwxKSx4PWg+MT9CKGcocy5wYW5zcHJlYWQscCksMCwxKTowLEE9TWF0aC5zcXJ0KC41LS41KngpLE89TWF0aC5zcXJ0KC41Ky41KngpO2xldCBOPWcocy5mcmVxdWVuY3kscCk7Tj1ldChOLG0vMTAwKTtjb25zdCBGPTEvTWF0aC5zcXJ0KGgpLEQ9UnQoaCxJKTtmb3IobGV0IHk9MDt5PGg7eSsrKXtjb25zdCBXPSh5JjEpPT0xO2xldCBDPUEsaj1PO1cmJihDPU8saj1BKTtjb25zdCBLPWV0KE4sRCh5KSkqTDt0aGlzLnBoYXNlW3ldPXRoaXMucGhhc2VbeV0/P01hdGgucmFuZG9tKCkqVjtjb25zdCBHPXRoaXMuX3dhcnBQaGFzZSh0aGlzLnBoYXNlW3ldLHYsUyksVT10aGlzLl9zYW1wbGVGcmFtZSh0aGlzLnRhYmxlW3ddLEcpLFo9dGhpcy5fc2FtcGxlRnJhbWUodGhpcy50YWJsZVtNYXRoLm1pbih0aGlzLm51bUZyYW1lcy0xLHcrMSldLEcpO2xldCBrPWN0KFUsWixNKTtTPT09UC5GTElQJiZ0aGlzLnBoYXNlW3ldPHYmJihrPS1rKSxmW3BdKz1rKkMqRixkW3BdKz1rKmoqRix0aGlzLnBoYXNlW3ldPUoodGhpcy5waGFzZVt5XStLKX19cmV0dXJuITB9fXJlZ2lzdGVyUHJvY2Vzc29yKCJ3YXZldGFibGUtb3NjaWxsYXRvci1wcm9jZXNzb3IiLF9lKTtjbGFzcyBUZSBleHRlbmRzIEF1ZGlvV29ya2xldFByb2Nlc3NvcntzdGF0aWMgZ2V0IHBhcmFtZXRlckRlc2NyaXB0b3JzKCl7cmV0dXJuW119Y29uc3RydWN0b3IodCl7c3VwZXIoKSx0aGlzLmdhaW5Db2VmZj12dCguMiksdGhpcy5hdmdHYWluPTE7bGV0e2F0dGFja1RpbWU6ZT0uMDAzLHN1c3RhaW5UaW1lOnM9LjA4LGF0dGFjazpuPTAsc3VzdGFpbjppPTAsc2Vuc2l0aXZpdHk6bz0uMSxtaXg6YT0xLGJlZ2luOnU9MCxlbmQ6Yz0wfT10LnByb2Nlc3Nvck9wdGlvbnM7ZT1CKGUsNWUtNCwuMDUpLHM9QihzLC4wMSwuNSksdGhpcy5hdHRhY2tDb2VmZj12dChlKSx0aGlzLnN1c3RhaW5Db2VmZj12dChzKSx0aGlzLmF0dGFja0FtdD1CKG4sLTEsMSksdGhpcy5zdXN0YWluQW10PUIoaSwtMSwxKSx0aGlzLnNjYWxpbmc9LjUrNSpCKG8sMCwxKSx0aGlzLm1peD1CKGEsMCwxKSx0aGlzLmJlZ2luPXUsdGhpcy5lbmQ9Yyx0aGlzLmF0dGFja0Vudj1uZXcgRmxvYXQzMkFycmF5KDIpLHRoaXMuc3VzdGFpbkVudj1uZXcgRmxvYXQzMkFycmF5KDIpfXByb2Nlc3ModCxlLHMpe2NvbnN0IG49dFswXSxpPWVbMF07aWYoY3VycmVudFRpbWU+PXRoaXMuZW5kKXJldHVybiExO2lmKGN1cnJlbnRUaW1lPD10aGlzLmJlZ2luKXJldHVybiEwO2NvbnN0IG89bi5sZW5ndGg7bz50aGlzLmF0dGFja0Vudi5sZW5ndGgmJih0aGlzLmF0dGFja0Vudj1uZXcgRmxvYXQzMkFycmF5KG8pLHRoaXMuc3VzdGFpbkVudj1uZXcgRmxvYXQzMkFycmF5KG8pKTtsZXQgYT10aGlzLmF2Z0dhaW47Zm9yKGxldCB1PTA7dTxvO3UrKyl7bGV0IGM9dGhpcy5hdHRhY2tFbnZbdV0sbD10aGlzLnN1c3RhaW5FbnZbdV07Zm9yKGxldCBmPTA7ZjxIO2YrKyl7Y29uc3QgZD1uW3VdW2ZdLGg9TWF0aC5hYnMoZCk7Yz1jdChjLGgsdGhpcy5hdHRhY2tDb2VmZiksbD1jdChsLGgsdGhpcy5zdXN0YWluQ29lZmYpO2NvbnN0IHA9Qih0aGlzLnNjYWxpbmcqKGMtbCkvKGwrMWUtNiksLTEuNSwxLjUpLG09cD4wP3A6MCxJPXA8MD8tcDowLFQ9a3QodGhpcy5hdHRhY2tBbXQqbSoxOCksYj1rdCh0aGlzLnN1c3RhaW5BbXQqSSozNiksdz1CKFQqYiwwLDgpO2E9Y3QoYSx3LHRoaXMuZ2FpbkNvZWZmKTtjb25zdCBNPWE+LjAwMT8xL2E6MSx2PWQqdypNO2xldCBTPWN0KGQsdix0aGlzLm1peCk7Uy89MStNYXRoLmFicyhTKSxpW3VdW2ZdPVN9dGhpcy5hdHRhY2tFbnZbdV09Yyx0aGlzLnN1c3RhaW5FbnZbdV09bH1yZXR1cm4gdGhpcy5hdmdHYWluPWEsITB9fXJldHVybiByZWdpc3RlclByb2Nlc3NvcigidHJhbnNpZW50LXByb2Nlc3NvciIsVGUpLEUuV2FycE1vZGU9UCxPYmplY3QuZGVmaW5lUHJvcGVydHkoRSxTeW1ib2wudG9TdHJpbmdUYWcse3ZhbHVlOiJNb2R1bGUifSksRX0oe30pOwo=";

let clean = Symbol('clean');

let listenerQueue = [];
let lqIndex = 0;
const QUEUE_ITEMS_PER_LISTENER = 4;

let atom = (initialValue) => {
  let listeners = [];
  let $atom = {
    get() {
      if (!$atom.lc) {
        $atom.listen(() => {})();
      }
      return $atom.value
    },
    lc: 0,
    listen(listener) {
      $atom.lc = listeners.push(listener);

      return () => {
        for (let i = lqIndex + QUEUE_ITEMS_PER_LISTENER; i < listenerQueue.length;) {
          if (listenerQueue[i] === listener) {
            listenerQueue.splice(i, QUEUE_ITEMS_PER_LISTENER);
          } else {
            i += QUEUE_ITEMS_PER_LISTENER;
          }
        }

        let index = listeners.indexOf(listener);
        if (~index) {
          listeners.splice(index, 1);
          if (!--$atom.lc) $atom.off();
        }
      }
    },
    notify(oldValue, changedKey) {
      let runListenerQueue = !listenerQueue.length;
      for (let listener of listeners) {
        listenerQueue.push(
          listener,
          $atom.value,
          oldValue,
          changedKey
        );
      }

      if (runListenerQueue) {
        for (lqIndex = 0; lqIndex < listenerQueue.length; lqIndex += QUEUE_ITEMS_PER_LISTENER) {
            listenerQueue[lqIndex](
              listenerQueue[lqIndex + 1],
              listenerQueue[lqIndex + 2],
              listenerQueue[lqIndex + 3]
            );
        }
        listenerQueue.length = 0;
      }
    },
    /* It will be called on last listener unsubscribing.
       We will redefine it in onMount and onStop. */
    off() {},
    set(newValue) {
      let oldValue = $atom.value;
      if (oldValue !== newValue) {
        $atom.value = newValue;
        $atom.notify(oldValue);
      }
    },
    subscribe(listener) {
      let unbind = $atom.listen(listener);
      listener($atom.value);
      return unbind
    },
    value: initialValue
  };

  if (process.env.NODE_ENV !== 'production') {
    $atom[clean] = () => {
      listeners = [];
      $atom.lc = 0;
      $atom.off();
    };
  }

  return $atom
};

let map = (initial = {}) => {
  let $map = atom(initial);

  $map.setKey = function (key, value) {
    let oldMap = $map.value;
    if (typeof value === 'undefined' && key in $map.value) {
      $map.value = { ...$map.value };
      delete $map.value[key];
      $map.notify(oldMap, key);
    } else if ($map.value[key] !== value) {
      $map.value = {
        ...$map.value,
        [key]: value
      };
      $map.notify(oldMap, key);
    }
  };

  return $map
};

/*
superdoughdata.mjs - Data needed for running superdough (defaults, mappings, etc.)
Copyright (C) 2025 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdoughdata.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

// Mapping from control name to webaudio node and parameter
const CONTROL_TARGETS = {
  stretch: { node: 'stretch', param: 'pitchFactor' },
  gain: { node: 'gain', param: 'gain' },
  postgain: { node: 'post', param: 'gain' },
  pan: { node: 'pan', param: 'pan' },
  tremolo: { node: 'tremolo', param: 'frequency' },
  tremolosync: { node: 'tremolo', param: 'frequency' },
  tremolodepth: { node: 'tremolo_gain', param: 'gain' },
  tremoloskew: { node: 'tremolo', param: 'skew' },
  tremolophase: { node: 'tremolo', param: 'phase' },
  tremoloshape: { node: 'tremolo', param: 'shape' },

  // MODULATORS
  lfo: { node: 'lfo', param: 'frequency' },
  lfo_rate: { node: 'lfo', param: 'frequency' },
  lfo_sync: { node: 'lfo', param: 'frequency' },
  lfo_depth: { node: 'lfo', param: 'depth' },
  lfo_depthabs: { node: 'lfo', param: 'depth' },
  lfo_skew: { node: 'lfo', param: 'skew' },
  lfo_curve: { node: 'lfo', param: 'curve' },
  lfo_dcoffset: { node: 'lfo', param: 'dcoffset' },
  env: { node: 'env', param: 'depth' },
  env_attack: { node: 'env', param: 'attack' },
  env_decay: { node: 'env', param: 'decay' },
  env_sustain: { node: 'env', param: 'sustain' },
  env_release: { node: 'env', param: 'release' },
  bmod: { node: 'bmod', param: 'depth' },
  bmod_depth: { node: 'bmod', param: 'depth' },
  bmod_depthabs: { node: 'bmod', param: 'depth' },

  // LPF
  cutoff: { node: 'lpf', param: 'frequency' },
  resonance: { node: 'lpf', param: 'Q' },
  lprate: { node: 'lpf_lfo', param: 'rate' },
  lpsync: { node: 'lpf_lfo', param: 'sync' },
  lpdepth: { node: 'lpf_lfo', param: 'depth' },
  lpdepthfrequency: { node: 'lpf_lfo', param: 'depth' },
  lpshape: { node: 'lpf_lfo', param: 'shape' },
  lpdc: { node: 'lpf_lfo', param: 'dcoffset' },
  lpskew: { node: 'lpf_lfo', param: 'skew' },

  // HPF
  hcutoff: { node: 'hpf', param: 'frequency' },
  hresonance: { node: 'hpf', param: 'Q' },
  hprate: { node: 'hpf_lfo', param: 'rate' },
  hpsync: { node: 'hpf_lfo', param: 'sync' },
  hpdepth: { node: 'hpf_lfo', param: 'depth' },
  hpdepthfrequency: { node: 'hpf_lfo', param: 'depth' },
  hpshape: { node: 'hpf_lfo', param: 'shape' },
  hpdc: { node: 'hpf_lfo', param: 'dcoffset' },
  hpskew: { node: 'hpf_lfo', param: 'skew' },

  // BPF
  bandf: { node: 'bpf', param: 'frequency' },
  bandq: { node: 'bpf', param: 'Q' },
  bprate: { node: 'bpf_lfo', param: 'rate' },
  bpsync: { node: 'bpf_lfo', param: 'sync' },
  bpdepth: { node: 'bpf_lfo', param: 'depth' },
  bpdepthfrequency: { node: 'bpf_lfo', param: 'depth' },
  bpshape: { node: 'bpf_lfo', param: 'shape' },
  bpdc: { node: 'bpf_lfo', param: 'dcoffset' },
  bpskew: { node: 'bpf_lfo', param: 'skew' },

  vowel: { node: 'vowel', param: 'frequency' },

  // DISTORTION
  coarse: { node: 'coarse', param: 'coarse' },
  crush: { node: 'crush', param: 'crush' },
  shape: { node: 'shape', param: 'shape' },
  shapevol: { node: 'shape', param: 'postgain' },
  distort: { node: 'distort', param: 'distort' },
  distortvol: { node: 'distort', param: 'postgain' },
  distorttype: { node: 'distort', param: 'distort' },

  // COMPRESSOR
  compressor: { node: 'compressor', param: 'threshold' },
  compressorRatio: { node: 'compressor', param: 'ratio' },
  compressorKnee: { node: 'compressor', param: 'knee' },
  compressorAttack: { node: 'compressor', param: 'attack' },
  compressorRelease: { node: 'compressor', param: 'release' },

  // PHASER
  phaserrate: { node: 'phaser_lfo', param: 'frequency' },
  phasersweep: { node: 'phaser_lfo', param: 'depth' },
  phasercenter: { node: 'phaser', param: 'frequency' },
  phaserdepth: { node: 'phaser', param: 'Q' },

  // ORBIT EFFECTS
  delay: { node: 'delay_mix', param: 'gain' },
  delaytime: { node: 'delay', param: 'delayTime' },
  delayfeedback: { node: 'delay', param: 'feedback' },
  delaysync: { node: 'delay', param: 'delayTime' },
  dry: { node: 'dry', param: 'gain' },
  room: { node: 'room_mix', param: 'gain' },
  djf: { node: 'djf', param: 'value' },
  busgain: { node: 'bus', param: 'gain' },

  // SYNTHS
  s: { node: 'source', param: 'frequency' },
  detune: { node: 'source', param: 'freqspread' },
  wt: { node: 'source', param: 'position' },
  warp: { node: 'source', param: 'warp' },
  freq: { node: 'source', param: 'frequency' },
  note: { node: 'source', param: 'frequency' },
  wtdc: { node: 'wt_lfo', param: 'dc' },
  wtskew: { node: 'wt_lfo', param: 'skew' },
  wtrate: { node: 'wt_lfo', param: 'frequency' },
  wtsync: { node: 'wt_lfo', param: 'frequency' },
  wtdepth: { node: 'wt_lfo', param: 'depth' },
  warpdc: { node: 'warp_lfo', param: 'dc' },
  warpskew: { node: 'warp_lfo', param: 'skew' },
  warprate: { node: 'warp_lfo', param: 'frequency' },
  warpsync: { node: 'warp_lfo', param: 'frequency' },
  warpdepth: { node: 'warp_lfo', param: 'depth' },
  fmi: { node: 'fm_1_gain', param: 'gain' },
  fmi2: { node: 'fm_2_gain', param: 'gain' },
  fmi3: { node: 'fm_3_gain', param: 'gain' },
  fmi4: { node: 'fm_4_gain', param: 'gain' },
  fmi5: { node: 'fm_5_gain', param: 'gain' },
  fmi6: { node: 'fm_6_gain', param: 'gain' },
  fmi7: { node: 'fm_7_gain', param: 'gain' },
  fmi8: { node: 'fm_8_gain', param: 'gain' },
  fmh: { node: 'fm_1', param: 'frequency' },
  fmh2: { node: 'fm_2', param: 'frequency' },
  fmh3: { node: 'fm_3', param: 'frequency' },
  fmh4: { node: 'fm_4', param: 'frequency' },
  fmh5: { node: 'fm_5', param: 'frequency' },
  fmh6: { node: 'fm_6', param: 'frequency' },
  fmh7: { node: 'fm_7', param: 'frequency' },
  fmh8: { node: 'fm_8', param: 'frequency' },
  pw: { node: 'source', param: 'pulsewidth' },
  pwrate: { node: 'pw_lfo', param: 'frequency' },
  pwsweep: { node: 'pw_lfo', param: 'depth' },
  vib: { node: 'vib', param: 'frequency' },
  vibmod: { node: 'vib_gain', param: 'gain' },
  byteBeatStartTime: { node: 'source', param: 'byteBeatStartTime' },
  spread: { node: 'source', param: 'panspread' },
  transient: { node: 'transient', param: 'attack' },
};

function getSuperdoughControlTargets() {
  return CONTROL_TARGETS;
}

/*
modulators.mjs - Helpers for constructing modulators (envelopes, LFOs, etc.)
Copyright (C) 2025 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/modulators.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const getNodeParam = (node, name) => {
  // Worklet case
  if (node?.parameters) {
    const p = node.parameters.get(name);
    if (p instanceof AudioParam) {
      return p;
    }
  }
  // Built-in node case
  let p = node?.[name];
  if (p === undefined && name === 'frequency') {
    // Fallbacks for source nodes without 'frequency' params (e.g. soundfonts)
    p = node?.['detune'] ?? node?.['playbackRate'];
  }
  if (p instanceof AudioParam) {
    return p;
  }
  return undefined;
};

const controlTargets = getSuperdoughControlTargets();

const getControlData = (control, subControl) => {
  const controlNoIdx = control.split('_')[0];
  return controlTargets[`${controlNoIdx}_${subControl}`] ?? controlTargets[controlNoIdx];
};

const getRangeForParam = (paramName, currentValue) => {
  // We clamp the frequency to a reasonable range unless the currentValue
  // is low, which indicates this may be an LFO
  if (paramName === 'frequency' && currentValue >= 30) {
    return { min: 20 - currentValue, max: 24000 - currentValue };
  }
  return { min: undefined, max: undefined };
};

const clampWithWaveShaper = (modulator, min, max) => {
  const ac = getAudioContext();
  const curve = new Float32Array(256);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = clamp(x * max, min, max);
  }
  const shaper = new WaveShaperNode(ac, { curve });
  const scaleGain = gainNode(1 / max);
  modulator.connect(scaleGain).connect(shaper);
  return { modulator, toCleanup: [shaper, scaleGain] };
};

const getTargetParamsForControl = (control, nodes, subControl) => {
  const targetInfo = getControlData(control, subControl);
  if (!targetInfo) {
    errorLogger(
      new Error(`Could not find control data for target '${control}'. It may not be modulatable.`),
      'superdough',
    );
    return { targetParams: [], paramName: control };
  }
  const paramName = targetInfo.param;
  const nodeKey = nodes[targetInfo.node] ? targetInfo.node : control;
  const targetNodes = nodes[nodeKey];
  if (!targetNodes) {
    const keys = Object.keys(nodes);
    errorLogger(
      new Error(`Could not connect to target '${nodeKey}' — it does not exist. Available targets: ${keys.join(', ')}`),
      'superdough',
    );
    return { targetParams: [], paramName };
  }
  const audioParams = [];
  targetNodes.forEach((targetNode) => {
    const targetParam = getNodeParam(targetNode, paramName);
    audioParams.push(targetParam);
  });
  return { targetParams: audioParams, paramName };
};

const connectLFO = (id, params, nodeTracker) => {
  const {
    rate = 1,
    sync,
    cps,
    cycle,
    control = 'lfo',
    subControl,
    fxi = 'main',
    depth = 1,
    depthabs,
    retrig = 0,
    ...filteredParams
  } = params;
  const { targetParams, paramName } = getTargetParamsForControl(control, nodeTracker[fxi], subControl);
  if (!targetParams.length) return;
  let currentValue = targetParams[0].value;
  currentValue = currentValue === 0 ? 1 : currentValue;
  const { min, max } = getRangeForParam(paramName, currentValue);
  const depthValue = depthabs != null ? depthabs : depth * currentValue;
  const modParams = {
    ...filteredParams,
    frequency: sync !== undefined ? sync * cps : rate,
    time: retrig > 0.5 ? 0 : cycle / cps,
    depth: depthValue,
    min,
    max,
  };
  const lfoNode = getLfo(getAudioContext(), modParams);
  nodeTracker.main[`lfo_${id}`] = [lfoNode];
  targetParams.forEach((t) => lfoNode.connect(t));
  return lfoNode;
};

const connectEnvelope = (id, params, nodeTracker) => {
  const { control, subControl, acurve, dcurve, rcurve, depth = 1, depthabs, fxi = 'main', ...filteredParams } = params;
  const { targetParams, paramName } = getTargetParamsForControl(control, nodeTracker[fxi], subControl);
  if (!targetParams.length) return;
  let currentValue = targetParams[0].value;
  currentValue = currentValue === 0 ? 1 : currentValue;
  const { min, max } = getRangeForParam(paramName, currentValue);
  const depthValue = depthabs != null ? depthabs : depth * currentValue;
  const envNode = getEnvelope(getAudioContext(), {
    ...filteredParams,
    depth: depthValue,
    min,
    max,
    attackCurve: acurve,
    decayCurve: dcurve,
    releaseCurve: rcurve,
  });
  nodeTracker.main[`env_${id}`] = [envNode];
  targetParams.forEach((t) => envNode.connect(t));
  return envNode;
};

const connectBusModulator = (params, nodeTracker, controller) => {
  const ac = getAudioContext();
  const { control, subControl, depth = 1, depthabs, fxi = 'main' } = params;
  const { targetParams, paramName } = getTargetParamsForControl(control, nodeTracker[fxi], subControl);
  if (!targetParams.length) return { toCleanup: [] };
  const signal = controller.getBus(params.bus);
  const dc = new ConstantSourceNode(ac, { offset: params.dc ?? 0 });
  dc.start(params.begin);
  const shifted = dc.connect(gainNode(1));
  signal.connect(shifted);
  let currentValue = targetParams[0].value;
  currentValue = currentValue === 0 ? 1 : currentValue;
  const { min, max } = getRangeForParam(paramName, currentValue);
  const depthValue = depthabs != null ? depthabs : depth * currentValue;
  const depthGain = gainNode((Math.sign(depthValue) * Math.abs(depthValue)) / 0.3);
  const unClamped = shifted.connect(depthGain);
  const toCleanup = [];
  let modulator = unClamped;
  if (min !== undefined && max !== undefined) {
    const wsData = clampWithWaveShaper(unClamped, min, max);
    modulator = wsData.modulator;
    toCleanup.push(...wsData.toCleanup);
  }
  webAudioTimeout(
    ac,
    () => {
      targetParams.forEach((t) => modulator.connect(t));
    },
    0,
    params.begin,
  );
  toCleanup.push(dc, shifted, depthGain);
  return { modulator, toCleanup };
};

const bufferCache = {}; // string: Promise<ArrayBuffer>
const loadCache$1 = {}; // string: Promise<ArrayBuffer>

const getCachedBuffer = (url) => bufferCache[url];

function humanFileSize$1(bytes, si) {
  var thresh = 1024;
  if (bytes < thresh) return bytes + ' B';
  var units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];
  var u = -1;
  do {
    bytes /= thresh;
    ++u;
  } while (bytes >= thresh);
  return bytes.toFixed(1) + ' ' + units[u];
}

/**
 * Returns the duration, in seconds, of the given sample.
 * Has optional param `n` (for instance, the `2` in `s("casio:2")`)
 *
 * Note: `must` be called with await, otherwise you'll get a pending Promise object.
 *
 * @name getDuration
 * @synonyms getDur
 * @tags samples
 * @param {string} s sampleName
 * @param {number} [n]
 * @returns {Promise<object>}
 * @example
 * // Set a patterns cycle length to exactly the length of the sample
 * samples('github:tidalcycles/dirt-samples')
 * let k = await getDuration('sax')
 * s("sax").cps(1/k)
 */
const getDuration = (s, n = 0) => {
  return getSampleBufferSource({ s, n }, soundMap.get(s)[s].data.samples).then((x) => x.bufferDuration);
};

const getDur = getDuration;

function getSampleInfo(hapValue, bank) {
  const { speed = 1.0 } = hapValue;
  const { transpose, url, index, midi, label } = getCommonSampleInfo(hapValue, bank);
  let playbackRate = Math.abs(speed) * Math.pow(2, transpose / 12);
  return { transpose, url, index, midi, label, playbackRate };
}

// takes hapValue and returns buffer + playbackRate.
const getSampleBuffer = async (hapValue, bank, resolveUrl) => {
  let { url: sampleUrl, label, playbackRate } = getSampleInfo(hapValue, bank);
  if (resolveUrl) {
    sampleUrl = await resolveUrl(sampleUrl);
  }
  const ac = getAudioContext();
  const buffer = await loadBuffer$1(sampleUrl, ac, label);

  if (hapValue.unit === 'c') {
    playbackRate = playbackRate * buffer.duration;
  }
  return { buffer, playbackRate };
};

// creates playback ready AudioBufferSourceNode from hapValue
const getSampleBufferSource = async (hapValue, bank, resolveUrl) => {
  let { buffer, playbackRate } = await getSampleBuffer(hapValue, bank, resolveUrl);
  if (hapValue.speed < 0) {
    // should this be cached?
    buffer = reverseBuffer(buffer);
  }
  const ac = getAudioContext();
  const bufferSource = ac.createBufferSource();
  bufferSource.buffer = buffer;
  bufferSource.playbackRate.value = playbackRate;

  const { loopBegin = 0, loopEnd = 1, begin = 0, end = 1 } = hapValue;
  const bufferDuration = bufferSource.buffer.duration;

  // The computation of the offset into the sound is performed using the sound buffer's natural duration,
  // rather than the playback duration, so that even if the sound is playing at twice its normal speed,
  // the midway point through a 10-second audio buffer is still 5.
  const offset = begin * bufferDuration;

  const loop = hapValue.loop;
  if (loop) {
    bufferSource.loop = true;
    bufferSource.loopStart = loopBegin * bufferDuration;
    bufferSource.loopEnd = loopEnd * bufferDuration;
  }
  const playbackDuration = bufferDuration / bufferSource.playbackRate.value;
  const sliceDuration = (end - begin) * playbackDuration;
  return { bufferSource, offset, bufferDuration, playbackDuration, sliceDuration };
};

const loadBuffer$1 = (url, ac, s, n = 0) => {
  const label = s ? `sound "${s}:${n}"` : 'sample';
  url = url.replace('#', '%23');
  if (!loadCache$1[url]) {
    logger(`[sampler] load ${label}..`, 'load-sample', { url });
    const timestamp = Date.now();
    loadCache$1[url] = fetch(url)
      .then((res) => res.arrayBuffer())
      .then(async (res) => {
        const took = Date.now() - timestamp;
        const size = humanFileSize$1(res.byteLength);
        // const downSpeed = humanFileSize(res.byteLength / took);
        logger(`[sampler] load ${label}... done! loaded ${size} in ${took}ms`, 'loaded-sample', { url });
        const decoded = await ac.decodeAudioData(res);
        bufferCache[url] = decoded;
        return decoded;
      });
  }
  return loadCache$1[url];
};

function reverseBuffer(buffer) {
  const ac = getAudioContext();
  const reversed = ac.createBuffer(buffer.numberOfChannels, buffer.length, ac.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    reversed.copyToChannel(buffer.getChannelData(channel).slice().reverse(), channel, channel);
  }
  return reversed;
}

const getLoadedBuffer = (url) => {
  return bufferCache[url];
};

function resolveSpecialPaths(base) {
  if (base.startsWith('bubo:')) {
    const [_, repo] = base.split(':');
    base = `github:Bubobubobubobubo/dough-${repo}`;
  }
  return base;
}

function githubPath$1(base, subpath = '') {
  if (!base.startsWith('github:')) {
    throw new Error('expected "github:" at the start of pseudoUrl');
  }
  let path = base.slice('github:'.length);
  path = path.endsWith('/') ? path.slice(0, -1) : path;

  let components = path.split('/');
  let user = components[0];
  let repo = components.length >= 2 ? components[1] : 'samples';
  let branch = components.length >= 3 ? components[2] : 'main';
  let other = components.slice(3);
  other.push(subpath ? subpath : '');
  other = other.join('/');

  return `https://raw.githubusercontent.com/${user}/${repo}/${branch}/${other}`;
}

const processSampleMap = (sampleMap, fn, baseUrl = sampleMap._base || '') => {
  return Object.entries(sampleMap).forEach(([key, value]) => {
    if (typeof value === 'string') {
      value = [value];
    }
    if (typeof value !== 'object') {
      throw new Error('wrong sample map format for ' + key);
    }
    baseUrl = value._base || baseUrl;
    baseUrl = resolveSpecialPaths(baseUrl);
    if (baseUrl.startsWith('github:')) {
      baseUrl = githubPath$1(baseUrl, '');
    }
    const fullUrl = (v) => baseUrl + v;
    if (Array.isArray(value)) {
      //return [key, value.map(replaceUrl)];
      value = value.map(fullUrl);
    } else {
      // must be object
      value = Object.fromEntries(
        Object.entries(value).map(([note, samples]) => {
          return [note, (typeof samples === 'string' ? [samples] : samples).map(fullUrl)];
        }),
      );
    }
    fn(key, value);
  });
};

// allows adding a custom url prefix handler
// for example, it is used by the desktop app to load samples starting with '~/music'
let resourcePrefixHandlers = {};
function registerSamplesPrefix(prefix, resolve) {
  resourcePrefixHandlers[prefix] = resolve;
}
// finds a prefix handler for the given url (if any)
function getSamplesPrefixHandler(url) {
  const handler = Object.entries(resourcePrefixHandlers).find(([key]) => url.startsWith(key));
  if (handler) {
    return handler[1];
  }
  return;
}

async function fetchSampleMap(url) {
  // check if custom prefix handler
  const handler = getSamplesPrefixHandler(url);
  if (handler) {
    return handler(url);
  }
  url = resolveSpecialPaths(url);
  if (url.startsWith('github:')) {
    url = githubPath$1(url, 'strudel.json');
  }
  if (url.startsWith('local:')) {
    url = `http://localhost:5432`;
  }
  if (url.startsWith('shabda:')) {
    let [_, path] = url.split('shabda:');
    url = `https://shabda.ndre.gr/${path}.json?strudel=1`;
  }
  if (url.startsWith('shabda/speech')) {
    let [_, path] = url.split('shabda/speech');
    path = path.startsWith('/') ? path.substring(1) : path;
    let [params, words] = path.split(':');
    let gender = 'f';
    let language = 'en-GB';
    if (params) {
      [language, gender] = params.split('/');
    }
    url = `https://shabda.ndre.gr/speech/${words}.json?gender=${gender}&language=${language}&strudel=1'`;
  }
  if (typeof fetch !== 'function') {
    // not a browser
    return;
  }
  const base = getBaseURL(url);
  if (typeof fetch === 'undefined') {
    // skip fetch when in node / testing
    return;
  }
  const json = await fetch(url)
    .then((res) => res.json())
    .catch((error) => {
      console.error(error);
      throw new Error(`error loading "${url}"`);
    });
  return [json, json._base || base];
}

/**
 * Loads a collection of samples to use with `s`
 * @tags samples
 * @example
 * samples('github:tidalcycles/dirt-samples');
 * s("[bd ~]*2, [~ hh]*2, ~ sd")
 * @example
 * samples({
 *  bd: '808bd/BD0000.WAV',
 *  sd: '808sd/SD0010.WAV'
 *  }, 'https://raw.githubusercontent.com/tidalcycles/Dirt-Samples/master/');
 * s("[bd ~]*2, [~ hh]*2, ~ sd")
 */

const samples = async (sampleMap, baseUrl = sampleMap._base || '', options = {}) => {
  if (typeof sampleMap === 'string') {
    const [json, base] = await fetchSampleMap(sampleMap);
    return samples(json, baseUrl || base, options);
  }
  const { prebake, tag } = options;

  processSampleMap(
    sampleMap,
    (key, bank) => {
      registerSampleSource(key, bank, { baseUrl, prebake, tag });
    },
    baseUrl,
  );
};

const cutGroups = [];
const scutGroups = [];

async function onTriggerSample(t, value, onended, bank, resolveUrl) {
  let {
    s,
    nudge = 0, // TODO: is this in seconds?
    cut,
    scut,
    loop,
    clip = undefined, // if set, samples will be cut off when the hap ends
    n = 0,
    speed = 1, // sample playback speed
    duration,
  } = value;

  // load sample
  if (speed === 0) {
    // no playback
    return;
  }
  const ac = getAudioContext();

  // destructure adsr here, because the default should be different for synths and samples
  let [attack, decay, sustain, release] = getADSRValues([value.attack, value.decay, value.sustain, value.release]);

  const { bufferSource, sliceDuration, offset } = await getSampleBufferSource(value, bank, resolveUrl);

  if (!bufferSource) {
    logger(`[sampler] could not load "${s}:${n}"`, 'error');
    return;
  }

  // async stuff above took too long?
  if (ac.currentTime > t) {
    logger(`[sampler] loading sound "${s}:${n}" took too long`, 'highlight');
    // AudioBufferSourceNode will never be used. discard it
    releaseAudioNode(bufferSource);
    return;
  }

  // vibrato
  const vibratoHandle = getVibratoOscillator(bufferSource.detune, value, t);

  const time = t + nudge;
  bufferSource.start(time, offset);

  const envGain = ac.createGain();
  const node = bufferSource.connect(envGain);

  // if none of these controls is set, the duration of the sound will be set to the duration of the sample slice
  if (clip == null && loop == null && value.release == null) {
    duration = sliceDuration;
  }
  let holdEnd = t + duration;

  getParamADSR(node.gain, attack, decay, sustain, release, 0, 1, t, holdEnd, 'linear');

  // pitch envelope
  getPitchEnvelope(bufferSource.detune, value, t, holdEnd);

  const out = ac.createGain(); // we need a separate gain for the cutgroups because firefox...
  node.connect(out);
  onceEnded(bufferSource, function () {
    releaseAudioNode(bufferSource);
    vibratoHandle?.stop();
    releaseAudioNode(node);
    releaseAudioNode(out);
    onended();
  });
  let envEnd = holdEnd + release + 0.01;
  bufferSource.stop(envEnd);
  const stop = (endTime) => {
    bufferSource.stop(endTime);
  };
  const handle = { node: out, nodes: { source: [bufferSource], ...vibratoHandle?.nodes }, stop };

  // cut groups
  if (cut !== undefined) {
    const prev = cutGroups[cut];
    if (prev) {
      prev.node.gain.setValueAtTime(1, time);
      prev.node.gain.linearRampToValueAtTime(0, time + 0.01);
    }
    cutGroups[cut] = handle;
  }

  // scut groups
  if (scut !== undefined) {
    if (scutGroups[scut] === undefined) {
      scutGroups[scut] = { t, handles: [] };
    }
    const prevGroup = scutGroups[scut];
    if (prevGroup.t !== t) {
      for (const prev of prevGroup.handles) {
        prev.node.gain.setValueAtTime(1, time);
        prev.node.gain.linearRampToValueAtTime(0, time + 0.01);
      }

      scutGroups[scut] = { t, handles: [] };
    }
    scutGroups[scut].handles.push(handle);
  }

  return handle;
}

function registerSample(key, bank, params) {
  registerSound(key, (t, hapValue, onended) => onTriggerSample(t, hapValue, onended, bank), {
    type: 'sample',
    samples: bank,
    ...params,
  });
}

function registerSampleSource(key, bank, params) {
  const isWavetable = key.startsWith('wt_');
  if (isWavetable) {
    registerWaveTable(key, bank, params);
  } else {
    registerSample(key, bank, params);
  }
}

/*
superdoughoutput.mjs - Output controller for superdough

Handles setting up and mixing to the outputs as well as all global (orbit) effects

Copyright (C) 2025 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdoughoutput.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const hasChanged = (now, before) => now !== undefined && now !== before;
// Node with fixed stereo channel count to prevent clicking when the input signal
// switches from mono to stereo
const getStereoNode = (ac) => new GainNode(ac, { gain: 1, channelCount: 2, channelCountMode: 'explicit' });

class Orbit {
  reverbNode;
  delayNode;
  output;
  summingNode;
  djfNode;
  audioContext;

  constructor(audioContext) {
    this.audioContext = audioContext;
    this.output = getStereoNode(audioContext);
    this.summingNode = getStereoNode(audioContext);
    this.summingNode.connect(this.output);
  }

  disconnect() {
    this.output.disconnect();
    this.summingNode.disconnect();
    this.delayNode?.disconnect();
    this.reverbNode?.disconnect();
  }

  getDjf(value, t = 0) {
    if (this.djfNode == null) {
      this.djfNode = getWorklet(this.audioContext, 'djf-processor', { value });
      this.summingNode.disconnect();
      this.summingNode.connect(this.djfNode);
      this.djfNode.connect(this.output);
    }
    const val = this.djfNode.parameters.get('value');
    val.setValueAtTime(value, t);
    return this.djfNode;
  }

  getDelay(delaytime = 0, feedback = 0.5, t) {
    feedback = clamp(feedback, 0, 0.98);
    if (this.delayNode == null) {
      this.delayNode = this.audioContext.createFeedbackDelay(1, delaytime, feedback);
      this.delayNode.connect(this.summingNode);
      this.delayNode.start?.(t); // for some reason, this throws when audion extension is installed..
    }
    this.delayNode.delayTime.value !== delaytime && this.delayNode.delayTime.setValueAtTime(delaytime, t);
    this.delayNode.feedback.value !== feedback && this.delayNode.feedback.setValueAtTime(feedback, t);
    return this.delayNode;
  }

  getReverb(duration, fade, lp, dim, ir, irspeed, irbegin) {
    // If no reverb has been created for a given orbit, create one
    if (this.reverbNode == null) {
      this.reverbNode = this.audioContext.createReverb(duration, fade, lp, dim, ir, irspeed, irbegin);
      this.reverbNode.connect(this.summingNode);
    }

    if (
      hasChanged(duration, this.reverbNode.duration) ||
      hasChanged(fade, this.reverbNode.fade) ||
      hasChanged(lp, this.reverbNode.lp) ||
      hasChanged(dim, this.reverbNode.dim) ||
      hasChanged(irspeed, this.reverbNode.irspeed) ||
      hasChanged(irbegin, this.reverbNode.irbegin) ||
      this.reverbNode.ir !== ir
    ) {
      // only regenerate when something has changed
      // avoids endless regeneration on things like
      // stack(s("a"), s("b").rsize(8)).room(.5)
      // this only works when args may stay undefined until here
      // setting default values breaks this
      this.reverbNode.generate(duration, fade, lp, dim, ir, irspeed, irbegin);
    }
    return this.reverbNode;
  }
  sendReverb(node, amount) {
    return effectSend(node, this.reverbNode, amount);
  }

  sendDelay(node, amount) {
    return effectSend(node, this.delayNode, amount);
  }

  duck(t, onsettime = 0, attacktime = 0.1, depth = 1) {
    const onset = onsettime;
    const attack = Math.max(attacktime, 0.002);
    const gainParam = this.output.gain;
    webAudioTimeout(
      this.audioContext,
      () => {
        const now = this.audioContext.currentTime;

        // cancelScheduledValues and setValueAtTime together emulate cancelAndHoldAtTime
        // on browsers which lack that method
        const currVal = gainParam.value;
        gainParam.cancelScheduledValues(now);
        gainParam.setValueAtTime(currVal, now);

        const t0 = Math.max(t, now); // guard against now > t
        const duckedVal = clamp(1 - Math.sqrt(depth), 0.01, currVal);
        gainParam.exponentialRampToValueAtTime(duckedVal, t0 + onset);
        gainParam.exponentialRampToValueAtTime(1, t0 + onset + attack);
      },
      0,
      t - 0.01,
    );
  }

  connectToOutput(node) {
    node.connect(this.summingNode);
  }
}

class SuperdoughOutput {
  channelMerger;
  destinationGain;

  constructor(audioContext) {
    this.audioContext = audioContext;
    this.initializeAudio();
  }

  initializeAudio() {
    const audioContext = this.audioContext;
    const maxChannelCount = audioContext.destination.maxChannelCount;
    this.audioContext.destination.channelCount = maxChannelCount;
    this.channelMerger = new ChannelMergerNode(audioContext, { numberOfInputs: audioContext.destination.channelCount });
    this.destinationGain = new GainNode(audioContext);
    this.channelMerger.connect(this.destinationGain);
    this.destinationGain.connect(audioContext.destination);
  }

  reset() {
    this.disconnect();
    this.initializeAudio();
  }
  disconnect() {
    this.channelMerger.disconnect();
    this.destinationGain.disconnect();
    this.destinationGain = null;
    this.channelMerger = null;
  }
  connectToDestination = (input, channels = [0, 1]) => {
    //This upmix can be removed if correct channel counts are set throughout the app,
    // and then strudel could theoretically support surround sound audio files
    const stereoMix = new StereoPannerNode(this.audioContext);
    input.connect(stereoMix);

    const splitter = new ChannelSplitterNode(this.audioContext, {
      numberOfOutputs: stereoMix.channelCount,
    });
    stereoMix.connect(splitter);
    channels.forEach((ch, i) => {
      splitter.connect(this.channelMerger, i % stereoMix.channelCount, ch % this.audioContext.destination.channelCount);
    });
  };
}

class SuperdoughAudioController {
  audioContext;
  output;
  nodes = {};
  buses = {};

  constructor(audioContext) {
    this.audioContext = audioContext;
    this.output = new SuperdoughOutput(audioContext);
  }

  reset() {
    Object.values(this.nodes).forEach((node) => {
      node.disconnect();
    });
    Object.values(this.buses).forEach((bus) => {
      bus.disconnect();
    });
    this.nodes = {};
    this.buses = {};
    this.output.reset();
  }

  duck(targetOrbits, t, onsettime = 0, attacktime = 0.1, depth = 1) {
    const targetArr = [targetOrbits].flat();
    const onsetArr = [onsettime].flat();
    const attackArr = [attacktime].flat();
    const depthArr = [depth].flat();

    targetArr.forEach((target, idx) => {
      const orbit = this.nodes[target];

      if (orbit == null) {
        errorLogger(new Error(`duck target orbit ${target} does not exist`), 'superdough');
        return;
      }
      const onset = onsetArr[idx] ?? onsetArr[0];
      const attack = Math.max(attackArr[idx] ?? attackArr[0], 0.002);
      const depth = depthArr[idx] ?? depthArr[0];

      orbit.duck(t, onset, attack, depth);
    });
  }

  getOrbit(orbitNum, channels) {
    if (this.nodes[orbitNum] == null) {
      this.nodes[orbitNum] = new Orbit(this.audioContext);
      this.output.connectToDestination(this.nodes[orbitNum].output, channels);
    }
    return this.nodes[orbitNum];
  }

  getBus(busNum) {
    if (this.buses[busNum] == null) {
      this.buses[busNum] = getStereoNode(this.audioContext);
    }
    return this.buses[busNum];
  }
}

const Warpmode = Object.freeze({
  NONE: 0,
  ASYM: 1,
  MIRROR: 2,
  BENDP: 3,
  BENDM: 4,
  BENDMP: 5,
  SYNC: 6,
  QUANT: 7,
  FOLD: 8,
  PWM: 9,
  ORBIT: 10,
  SPIN: 11,
  CHAOS: 12,
  PRIMES: 13,
  BINARY: 14,
  BROWNIAN: 15,
  RECIPROCAL: 16,
  WORMHOLE: 17,
  LOGISTIC: 18,
  SIGMOID: 19,
  FRACTAL: 20,
  FLIP: 21,
});

const seenKeys = new Set();

function resetSeenKeys() {
  seenKeys.clear();
}

async function getPayload(url, label, frameLen = 2048) {
  const key = `${url},${frameLen}`;
  if (!seenKeys.has(key)) {
    const buf = await loadBuffer(url, label);
    const ch0 = buf.getChannelData(0);
    const total = ch0.length;
    const numFrames = Math.max(1, Math.floor(total / frameLen));
    const frames = new Array(numFrames);
    for (let i = 0; i < numFrames; i++) {
      const start = i * frameLen;
      frames[i] = ch0.subarray(start, start + frameLen);
    }
    seenKeys.add(key);
    return { frames, frameLen, numFrames, key };
  }
  return { frameLen, key }; // worklet will use the cached version
}

function humanFileSize(bytes, si) {
  var thresh = 1024;
  if (bytes < thresh) return bytes + ' B';
  var units = ['KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];
  var u = -1;
  do {
    bytes /= thresh;
    ++u;
  } while (bytes >= thresh);
  return bytes.toFixed(1) + ' ' + units[u];
}

// Extract the sample rate of a .wav file
function parseWavSampleRate(arrBuf) {
  const dv = new DataView(arrBuf);
  // Header is "RIFF<chunk size (4 bytes)>WAVE", so 12 bytes
  let p = 12;
  // Look through chunks for the format header
  // (they will always have an 8 byte header (id and size) followed by a payload)
  while (p + 8 <= dv.byteLength) {
    // Parse id
    const id = String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3));
    // Parse chunk size
    const size = dv.getUint32(p + 4, true);
    if (id === 'fmt ') {
      // The format chunk contains the sample rate after
      // 8 bytes of header, 2 bytes of format tag, 2 bytes of num channels
      // (for a total of 12)
      return dv.getUint32(p + 12, true);
    }
    // Advance to next chunk
    p += 8 + size + (size & 1);
  }
  return null;
}

async function decodeAtNativeRate(arr) {
  const sr = parseWavSampleRate(arr) || 44100;
  const tempAC = new OfflineAudioContext(1, 1, sr);
  return await tempAC.decodeAudioData(arr);
}

const loadCache = {};
const loadBuffer = (url, label) => {
  url = url.replace('#', '%23');
  if (!loadCache[url]) {
    logger(`[wavetable] load table ${label}..`, 'load-table', { url });
    const timestamp = Date.now();
    loadCache[url] = fetch(url)
      .then((res) => res.arrayBuffer())
      .then(async (res) => {
        const took = Date.now() - timestamp;
        const size = humanFileSize(res.byteLength);
        logger(`[wavetable] load table ${label}... done! loaded ${size} in ${took}ms`, 'loaded-table', { url });
        const decoded = await decodeAtNativeRate(res);
        return decoded;
      });
  }
  return loadCache[url];
};

function githubPath(base, subpath = '') {
  if (!base.startsWith('github:')) {
    throw new Error('expected "github:" at the start of pseudoUrl');
  }
  let [_, path] = base.split('github:');
  path = path.endsWith('/') ? path.slice(0, -1) : path;
  if (path.split('/').length === 2) {
    // assume main as default branch if none set
    path += '/main';
  }
  return `https://raw.githubusercontent.com/${path}/${subpath}`;
}

const _processTables = (json, baseUrl, frameLen, options = {}) => {
  baseUrl = json._base || baseUrl;
  return Object.entries(json).forEach(([key, tables]) => {
    if (key === '_base') return false;
    if (typeof tables === 'string') {
      tables = [tables];
    }
    if (typeof tables !== 'object') {
      throw new Error('wrong json format for ' + key);
    }
    let resolvedUrl = baseUrl;
    if (resolvedUrl.startsWith('github:')) {
      resolvedUrl = githubPath(resolvedUrl, '');
    }
    tables = tables
      .map((t) => resolvedUrl + t)
      .filter((t) => {
        if (!t.toLowerCase().endsWith('.wav')) {
          logger(`[wavetable] skipping ${t} -- wavetables must be ".wav" format`);
          return false;
        }
        return true;
      });
    if (tables.length) {
      registerWaveTable(key, tables, { baseUrl, frameLen });
    }
  });
};

function registerWaveTable(key, tables, params) {
  registerSound(
    key,
    (t, hapValue, onended, cps) => {
      return onTriggerSynth(t, hapValue, onended, tables, cps, params?.frameLen ?? 2048);
    },
    {
      type: 'wavetable',
      tables,
      ...params,
    },
  );
}

/**
 * Loads a collection of wavetables to use with `s`
 *
 * @param {string} url
 * @param {*} frameLen
 * @param {string} json
 * @param {object} options
 * @name tables
 * @tags wavetable
 * @returns {void}
 */
const tables = async (url, frameLen, json, options = {}) => {
  if (json !== undefined) return _processTables(json, url, frameLen);
  if (url.startsWith('github:')) {
    url = githubPath(url, 'strudel.json');
  }
  if (url.startsWith('local:')) {
    url = `http://localhost:5432`;
  }
  const base = getBaseURL(url);
  if (typeof fetch !== 'function') {
    // not a browser
    return;
  }
  if (typeof fetch === 'undefined') {
    // skip fetch when in node / testing
    return;
  }
  return fetch(url)
    .then((res) => res.json())
    .then((json) => _processTables(json, base, frameLen, options))
    .catch((error) => {
      console.error(error);
      throw new Error(`error loading "${url}"`);
    });
};

async function onTriggerSynth(t, value, onended, tables, cps, frameLen) {
  const { s, n = 0, duration, clip } = value;
  const ac = getAudioContext();
  const [attack, decay, sustain, release] = getADSRValues([value.attack, value.decay, value.sustain, value.release]);
  let { warpmode } = value;
  if (typeof warpmode === 'string') {
    warpmode = Warpmode[warpmode.toUpperCase()] ?? Warpmode.NONE;
  }
  const frequency = getFrequencyFromValue(value);
  const { url, label } = getCommonSampleInfo(value, tables);
  const payload = await getPayload(url, label, frameLen);
  let holdEnd = t + duration;
  if (clip !== undefined) {
    holdEnd = Math.min(t + clip * duration, holdEnd);
  }
  const endWithRelease = holdEnd + release;
  const envEnd = endWithRelease + 0.01;
  const params = {
    begin: t,
    end: envEnd,
    frequency,
    freqspread: value.detune,
    position: value.wt,
    warp: value.warp,
    warpMode: warpmode,
    voices: Math.max(value.unison ?? 1, 1),
    panspread: value.spread,
    phaserand: (value.wtphaserand ?? value.unison > 1) ? 1 : 0,
  };
  const factory = () => new AudioWorkletNode(ac, 'wavetable-oscillator-processor', { outputChannelCount: [2] });
  const source = getNodeFromPool('wavetable', factory);
  Object.entries(params).forEach(([key, value]) => {
    const param = source.parameters.get(key);
    const target = value !== undefined ? value : param.defaultValue;
    param.value = target;
  });
  source.port.postMessage({ type: 'initialize', payload });
  if (ac.currentTime > t) {
    logger(`[wavetable] still loading sound "${s}:${n}"`, 'highlight');
    return;
  }
  const posADSRParams = [value.wtattack, value.wtdecay, value.wtsustain, value.wtrelease];
  const warpADSRParams = [value.warpattack, value.warpdecay, value.warpsustain, value.warprelease];
  const wtParams = source.parameters;
  const positionParam = wtParams.get('position');
  const warpParam = wtParams.get('warp');

  let wtrate = value.wtrate;
  if (value.wtsync != null) {
    wtrate = cps * value.wtsync;
  }

  const wtPosModulators = applyParameterModulators(
    ac,
    positionParam,
    t,
    endWithRelease,
    {
      offset: value.wt,
      amount: value.wtenv,
      defaultAmount: 0.5,
      shape: 'linear',
      values: posADSRParams,
      holdEnd,
      defaultValues: [0, 0.5, 0, 0.1],
    },
    {
      frequency: wtrate,
      depth: value.wtdepth,
      defaultDepth: 0.5,
      shape: value.wtshape,
      skew: value.wtskew,
      dcoffset: value.wtdc ?? 0,
    },
  );

  let warprate = value.warprate;
  if (value.warpsync != null) {
    warprate = warprate = cps * value.warpsync;
  }
  const wtWarpModulators = applyParameterModulators(
    ac,
    warpParam,
    t,
    endWithRelease,
    {
      offset: value.warp,
      amount: value.warpenv,
      defaultAmount: 0.5,
      shape: 'linear',
      values: warpADSRParams,
      holdEnd,
      defaultValues: [0, 0.5, 0, 0.1],
    },
    {
      frequency: warprate,
      depth: value.warpdepth,
      defaultDepth: 0.5,
      shape: value.warpshape,
      skew: value.warpskew,
      dcoffset: value.warpdc ?? 0,
    },
  );
  const vibratoHandle = getVibratoOscillator(source.parameters.get('detune'), value, t);
  const fmHandle = applyFM(source.parameters.get('frequency'), value, t);
  const envGain = ac.createGain();
  const node = source.connect(envGain);
  getParamADSR(node.gain, attack, decay, sustain, release, 0, 0.3, t, holdEnd, 'linear');
  getPitchEnvelope(source.parameters.get('detune'), value, t, holdEnd);
  const handle = {
    node,
    nodes: {
      source: [source],
      wt_lfo: [wtPosModulators],
      warp_lfo: [wtWarpModulators],
      ...fmHandle?.nodes,
      ...vibratoHandle?.nodes,
    },
  };
  const timeoutNode = webAudioTimeout(
    ac,
    () => {
      releaseNodeToPool(source);
      vibratoHandle?.stop();
      fmHandle?.stop();
      releaseAudioNode(wtPosModulators);
      releaseAudioNode(wtWarpModulators);
      onended();
    },
    t,
    envEnd,
  );
  handle.stop = (time) => {
    timeoutNode.stop(time);
  };
  return handle;
}

/*
superdough.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const DEFAULT_MAX_POLYPHONY = 128;
const DEFAULT_AUDIO_DEVICE_NAME = 'System Standard';

let maxPolyphony = DEFAULT_MAX_POLYPHONY;

/**
 * Set the max polyphony. If notes are ringing out via `release` then they will
 * start to die out in first-in-first-out order once the max polyphony has been hit
 *
 * @name setMaxPolyphony
 * @tags superdough
 * @param {number} polyphony Max polyphony. Defaults to 128
 * @example
 * setMaxPolyphony(4)
 * n(irand(24).seg(8)).scale("C#3:minor").room(1).release(4).gain(0.5)
 *
 */
function setMaxPolyphony(polyphony) {
  maxPolyphony = parseInt(polyphony) ?? DEFAULT_MAX_POLYPHONY;
}

let multiChannelOrbits = false;
function setMultiChannelOrbits(bool) {
  multiChannelOrbits = bool == true;
}

const soundMap = map();

function registerSound(key, onTrigger, data = {}) {
  key = key.toLowerCase().replace(/\s+/g, '_');
  soundMap.setKey(key, { onTrigger, data });
}

const chainEffects = {};
function registerChainEffect(name, effect) {
  chainEffects[name] = effect;
}

let gainCurveFunc = (val) => val;

function applyGainCurve(val) {
  return gainCurveFunc(val);
}

/**
 * Apply a function to all gains provided in patterns. Can be used to rescale gain to be
 * quadratic, exponential, etc. rather than linear
 *
 * @name setGainCurve
 * @tags amplitude, superdough
 * @param {Function} newGainCurveFunc function to apply to all gain values
 * @example
 * setGainCurve((x) => x * x) // quadratic gain
 * s("bd*4").gain(0.5) // equivalent to 0.25 gain normally
 *
 */
function setGainCurve(newGainCurveFunc) {
  gainCurveFunc = newGainCurveFunc;
}

function aliasBankMap(aliasMap) {
  // Make all bank keys lower case for case insensitivity
  for (const key in aliasMap) {
    aliasMap[key.toLowerCase()] = aliasMap[key];
  }

  // Look through every sound...
  const soundDictionary = soundMap.get();
  for (const key in soundDictionary) {
    // Check if the sound is part of a bank...
    const [bank, suffix] = key.split('_');
    if (!suffix) continue;

    // Check if the bank is aliased...
    const aliasValue = aliasMap[bank];
    if (aliasValue) {
      if (typeof aliasValue === 'string') {
        // Alias a single alias
        soundDictionary[`${aliasValue}_${suffix}`.toLowerCase()] = soundDictionary[key];
      } else if (Array.isArray(aliasValue)) {
        // Alias multiple aliases
        for (const alias of aliasValue) {
          soundDictionary[`${alias}_${suffix}`.toLowerCase()] = soundDictionary[key];
        }
      }
    }
  }

  // Update the sound map!
  // We need to destructure here to trigger the update
  soundMap.set({ ...soundDictionary });
}

async function aliasBankPath(path) {
  const response = await fetch(path);
  const aliasMap = await response.json();
  aliasBankMap(aliasMap);
}

/**
 * Register an alias for a bank of sounds.
 * Optionally accepts a single argument map of bank aliases.
 * Optionally accepts a single argument string of a path to a JSON file containing bank aliases.
 * @param {...any} args either one or two arguments. first argument is bank to alias. Second argument is alias to use for the bank.
 * @returns {void}
 * @tags samples
 */
async function aliasBank(...args) {
  switch (args.length) {
    case 1:
      if (typeof args[0] === 'string') {
        return aliasBankPath(args[0]);
      } else {
        return aliasBankMap(args[0]);
      }
    case 2:
      return aliasBankMap({ [args[0]]: args[1] });
    default:
      throw new Error('aliasMap expects 1 or 2 arguments, received ' + args.length);
  }
}

/**
 * Register an alias for a sound.
 * @tags samples
 * @param {string} original - The original sound name
 * @param {string} alias - The alias to use for the sound
 */
function soundAlias(original, alias) {
  if (getSound(original) == null) {
    logger('soundAlias: original sound not found');
    return;
  }
  soundMap.setKey(alias, getSound(original));
}

function getSound(s) {
  if (typeof s !== 'string') {
    console.warn(`getSound: expected string got "${s}". fall back to triangle`);
    return soundMap.get().triangle; // is this good?
  }
  return soundMap.get()[s.toLowerCase()];
}

const getAudioDevices = async () => {
  await navigator.mediaDevices.getUserMedia({ audio: true });
  let mediaDevices = await navigator.mediaDevices.enumerateDevices();
  mediaDevices = mediaDevices.filter((device) => device.kind === 'audiooutput' && device.deviceId !== 'default');
  const devicesMap = new Map();
  devicesMap.set(DEFAULT_AUDIO_DEVICE_NAME, '');
  mediaDevices.forEach((device) => {
    devicesMap.set(device.label, device.deviceId);
  });
  return devicesMap;
};

let defaultDefaultValues = {
  s: 'triangle',
  gain: 0.8,
  postgain: 1,
  density: '.03',
  channels: [1, 2],
  phaserdepth: 0.75,
  shapevol: 1,
  distortvol: 1,
  distorttype: 0,
  delay: 0,
  busgain: 1,
  byteBeatExpression: '0',
  delayfeedback: 0.5,
  delaysync: 3 / 16,
  orbit: 1,
  i: 1,
  velocity: 1,
  fft: 8,
  tremolodepth: 1,
  tremolophase: 0,
  release: 0.01,
};

const defaultDefaultDefaultValues = Object.freeze({ ...defaultDefaultValues });

function setDefault(control, value) {
  // const main = getControlName(control); // we cant do this because superdough is independent of strudel/core
  defaultDefaultValues[control] = value;
}

function resetDefaults() {
  defaultDefaultValues = { ...defaultDefaultDefaultValues };
}

let defaultControls = new Map(Object.entries(defaultDefaultValues));

function setDefaultValue(key, value) {
  defaultControls.set(key, value);
}
function getDefaultValue(key) {
  return defaultControls.get(key);
}
function setDefaultValues(defaultsobj) {
  Object.keys(defaultsobj).forEach((key) => {
    setDefaultValue(key, defaultsobj[key]);
  });
}
function resetDefaultValues() {
  defaultControls = new Map(Object.entries(defaultDefaultValues));
}
function setVersionDefaults(version) {
  resetDefaultValues();
  if (version === '1.0') {
    setDefaultValue('fanchor', 0.5);
  }
}

const resetLoadedSounds = () => soundMap.set({});

let externalWorklets = [];
function registerWorklet(url) {
  externalWorklets.push(url);
}

let workletsLoading;
function loadWorklets() {
  if (!workletsLoading) {
    const audioCtx = getAudioContext();
    const allWorkletURLs = externalWorklets.concat([workletsUrl]);
    workletsLoading = Promise.all(allWorkletURLs.map((workletURL) => audioCtx.audioWorklet.addModule(workletURL))).then(
      () => (workletsLoading = undefined),
    );
  }

  return workletsLoading;
}

// this function should be called on first user interaction (to avoid console warning)
async function initAudio(options = {}) {
  const {
    disableWorklets = false,
    maxPolyphony,
    audioDeviceName = DEFAULT_AUDIO_DEVICE_NAME,
    multiChannelOrbits = false,
  } = options;

  setMaxPolyphony(maxPolyphony);
  setMultiChannelOrbits(multiChannelOrbits);
  resetSeenKeys();
  if (typeof window === 'undefined') {
    return;
  }

  const audioCtx = getAudioContext();

  if (audioDeviceName != null && audioDeviceName != DEFAULT_AUDIO_DEVICE_NAME) {
    try {
      const devices = await getAudioDevices();
      const id = devices.get(audioDeviceName);
      const isValidID = (id ?? '').length > 0;
      if (audioCtx.sinkId !== id && isValidID) {
        await audioCtx.setSinkId(id);
      }
      logger(
        `[superdough] Audio Device set to ${audioDeviceName}, it might take a few seconds before audio plays on all output channels`,
      );
    } catch {
      logger('[superdough] failed to set audio interface', 'warning');
    }
  }
  if ((!audioCtx) instanceof OfflineAudioContext) {
    await audioCtx.resume();
  }
  if (disableWorklets) {
    logger('[superdough]: AudioWorklets disabled with disableWorklets');
    return;
  }
  try {
    await loadWorklets();
    logger('[superdough] AudioWorklets loaded');
  } catch (err) {
    console.warn('could not load AudioWorklet effects', err);
  }
  logger('[superdough] ready');
}
let audioReady;
async function initAudioOnFirstClick(options) {
  if (!audioReady) {
    audioReady = new Promise((resolve) => {
      document.addEventListener('mousedown', async function listener() {
        document.removeEventListener('mousedown', listener);
        await initAudio(options);
        resolve();
      });
    });
  }
  return audioReady;
}

let controller;
function getSuperdoughAudioController() {
  if (controller == null) {
    controller = new SuperdoughAudioController(getAudioContext());
  }
  return controller;
}

function setSuperdoughAudioController(newController) {
  controller = newController;
  return controller;
}

function connectToDestination(input, channels) {
  const controller = getSuperdoughAudioController();
  controller.output.connectToDestination(input, channels);
}

function getPhaser(begin, end, frequency = 1, depth = 0.5, centerFrequency = 1000, sweep = 2000) {
  const ac = getAudioContext();
  const lfo = getLfo(ac, { frequency, depth: sweep * 2, begin, end });

  //filters
  const numStages = 1; //num of filters in series
  let fOffset = 282; //for backward compat in #1800
  const filterChain = [];
  for (let i = 0; i < numStages; i++) {
    const filter = getNodeFromPool('filter', () => ac.createBiquadFilter());
    filter.type = 'notch';
    filter.gain.value = 1;
    filter.frequency.value = centerFrequency + fOffset;
    filter.Q.value = 2 - Math.min(Math.max(depth * 2, 0), 1.9);

    lfo.connect(filter.detune);
    fOffset += 282;
    filterChain.push(filter);
  }
  return { filterChain, lfo };
}

function getFilterType(ftype) {
  ftype = ftype ?? 0;
  const filterTypes = ['12db', 'ladder', '24db'];
  return typeof ftype === 'number' ? filterTypes[Math.floor(_mod$1(ftype, filterTypes.length))] : ftype;
}

let analysers = {},
  analysersData = {};

function getAnalyserById(id, fftSize = 1024, smoothingTimeConstant = 0.5) {
  if (!analysers[id] || analysers[id].context != getAudioContext()) {
    // make sure this doesn't happen too often as it piles up garbage
    const analyserNode = getAudioContext().createAnalyser();
    analyserNode.fftSize = fftSize;
    analyserNode.smoothingTimeConstant = smoothingTimeConstant;
    // getDestination().connect(analyserNode);
    analysers[id] = analyserNode;
    analysersData[id] = new Float32Array(analysers[id].frequencyBinCount);
  }
  if (analysers[id].fftSize !== fftSize) {
    analysers[id].fftSize = fftSize;
    analysersData[id] = new Float32Array(analysers[id].frequencyBinCount);
  }
  return analysers[id];
}

function getAnalyzerData(type = 'time', id = 1) {
  const getter = {
    time: () => analysers[id]?.getFloatTimeDomainData(analysersData[id]),
    frequency: () => analysers[id]?.getFloatFrequencyData(analysersData[id]),
  }[type];
  if (!getter) {
    throw new Error(`getAnalyzerData: ${type} not supported. use one of ${Object.keys(getter).join(', ')}`);
  }
  getter();
  return analysersData[id];
}

function resetGlobalEffects() {
  controller?.reset();
  analysers = {};
  analysersData = {};
}

let activeSoundSources = new Map();
//music programs/audio gear usually increments inputs/outputs from 1, we need to subtract 1 from the input because the webaudio API channels start at 0

function mapChannelNumbers(channels) {
  return (Array.isArray(channels) ? channels : [channels]).map((ch) => ch - 1);
}

class Chain {
  constructor() {
    this.audioNodes = [];
    this.tails = [];
  }
  connect(...nodes) {
    nodes.forEach((node) => {
      this.tails.forEach((tail) => {
        tail.connect(node);
      });
    });
    this.tails = nodes;
    this.audioNodes.push(...nodes);
    return this;
  }
  connectOne(idx, node) {
    this.tails[idx].connect(node);
    this.tails[idx] = node;
    this.audioNodes.push(node);
    return this;
  }
  releaseNodes() {
    this.audioNodes.forEach((n) => (isPoolable(n) ? releaseNodeToPool(n) : releaseAudioNode(n)));
    this.audioNodes = [];
    this.tails = [];
  }
}

const superdough = async (value, t, hapDuration, cps = 0.5, cycle = 0.5) => {
  // mapping from main FX and numbered FX chains to nodes
  const nodes = { main: {} };
  // new: t is always expected to be the absolute target onset time
  const ac = getAudioContext();
  const audioController = getSuperdoughAudioController();

  let { stretch } = value;
  if (stretch != null) {
    //account for phase vocoder latency
    const latency = 0.04;
    t = t - latency;
  }
  if (typeof value !== 'object') {
    throw new Error(
      `expected hap.value to be an object, but got "${value}". Hint: append .note() or .s() to the end`,
      'error',
    );
  }

  // duration is passed as value too..
  value.duration = hapDuration;
  // calculate absolute time
  if (t < ac.currentTime) {
    console.warn(
      `[superdough]: cannot schedule sounds in the past (target: ${t.toFixed(2)}, now: ${ac.currentTime.toFixed(2)})`,
    );
    return;
  }
  // destructure
  let {
    s = getDefaultValue('s'),
    bank,
    source,
    postgain = getDefaultValue('postgain'),
    duckorbit,
    duckonset,
    duckattack,
    duckdepth,
    djf,
    release = getDefaultValue('release'),
    dry,
    delay = getDefaultValue('delay'),
    delayfeedback = getDefaultValue('delayfeedback'),
    delaysync = getDefaultValue('delaysync'),
    delaytime,
    orbit = getDefaultValue('orbit'),
    bus,
    busgain = getDefaultValue('busgain'),
    room,
    roomfade,
    roomlp,
    roomdim,
    roomsize,
    ir,
    irspeed,
    irbegin,
    i = getDefaultValue('i'),
    analyze, // analyser wet
    fft = getDefaultValue('fft'), // fftSize 0 - 10
    FX = [],
    FXrelease,
  } = value;

  delaytime = delaytime ?? cycleToSeconds(delaysync, cps);

  const orbitChannels = mapChannelNumbers(
    multiChannelOrbits && orbit > 0 ? [orbit * 2 - 1, orbit * 2] : getDefaultValue('channels'),
  );

  const channels = value.channels != null ? mapChannelNumbers(value.channels) : orbitChannels;
  const orbitBus = audioController.getOrbit(orbit, channels);
  if (duckorbit != null) {
    audioController.duck(duckorbit, t, duckonset, duckattack, duckdepth);
  }

  postgain = applyGainCurve(postgain);
  delay = applyGainCurve(delay);
  busgain = applyGainCurve(busgain);

  const end = t + hapDuration;
  const fullRelease = Math.max(release, FXrelease ?? 0);
  const endWithRelease = end + fullRelease;
  const chainID = Math.round(Math.random() * 1000000);

  // oldest audio nodes will be destroyed if maximum polyphony is exceeded
  for (let i = 0; i <= activeSoundSources.size - maxPolyphony; i++) {
    const ch = activeSoundSources.entries().next();
    const source = ch.value[1].deref();
    const chainID = ch.value[0];
    const endTime = t + 0.25;
    source?.node?.gain?.linearRampToValueAtTime(0, endTime);
    source?.stop?.(endTime);
    activeSoundSources.delete(chainID);
  }

  if (['-', '~', '_'].includes(s)) {
    return;
  }
  if (bank && s) {
    s = `${bank}_${s}`;
    value.s = s;
  }

  const chain = new Chain(); // connection manager which tracks audio nodes for releasing

  // get source AudioNode
  let sourceNode;
  if (source) {
    sourceNode = source(t, value, hapDuration, cps);
    nodes.main['source'] = [sourceNode];
  } else if (getSound(s)) {
    const { onTrigger } = getSound(s);

    const onEnded = () =>
      webAudioTimeout(
        ac,
        () => {
          chain.releaseNodes();
          activeSoundSources.delete(chainID);
        },
        0,
        endWithRelease,
      );

    const soundHandle = await onTrigger(t, value, onEnded, cps);

    if (soundHandle) {
      sourceNode = soundHandle.node;
      activeSoundSources.set(chainID, new WeakRef(soundHandle)); // allow GC
      nodes.main = { ...nodes.main, ...soundHandle.nodes };
    }
  } else {
    throw new Error(`sound ${s} not found! Is it loaded?`);
  }
  if (!sourceNode) {
    // if onTrigger does not return anything, we will just silently skip
    // this can be used for things like speed(0) in the sampler
    return;
  }

  if (ac.currentTime > t) {
    logger('[webaudio] skip hap: still loading', ac.currentTime - t);
    return;
  }

  chain.connect(sourceNode);

  FX = [...FX, value]; // run through the FX chain and then run through all FX outside of it as well
  for (let [idx, fx] of Object.entries(FX)) {
    const key = idx == FX.length - 1 ? 'main' : idx;
    nodes[key] ??= {};
    const fxNodes = nodes[key];
    let {
      gain = getDefaultValue('gain'),
      velocity = getDefaultValue('velocity'),
      shapevol = getDefaultValue('shapevol'),
      distorttype = getDefaultValue('distorttype'),
      distortvol = getDefaultValue('distortvol'),
      tremolodepth = getDefaultValue('tremolodepth'),
      phaserdepth = getDefaultValue('phaserdepth'),
      delay = getDefaultValue('delay'),
      delayfeedback = getDefaultValue('delayfeedback'),
      delaysync = getDefaultValue('delaysync'),
      delaytime,
      i = getDefaultValue('i'),
    } = fx;
    gain = applyGainCurve(nanFallback(gain, 1));
    shapevol = applyGainCurve(shapevol);
    distortvol = applyGainCurve(distortvol);
    velocity = applyGainCurve(velocity);
    tremolodepth = applyGainCurve(tremolodepth);
    gain *= velocity; // velocity currently only multiplies with gain. it might do other things in the future
    delaytime = delaytime ?? cycleToSeconds(delaysync, cps);

    // custom chain effect sink (used for kabelsalat)
    for (let key in chainEffects) {
      const effect = chainEffects[key];
      if (fx[key] !== undefined) {
        const node = effect({
          audioContext: ac,
          fx,
          chainID,
          value,
          start: t,
          gateEnd: end,
          releaseEnd: endWithRelease,
        });
        node && chain.connect(node);
      }
    }

    if (fx.stretch !== undefined) {
      const phaseVocoder = getWorklet(ac, 'phase-vocoder-processor', { pitchFactor: fx.stretch });
      chain.connect(phaseVocoder);
      fxNodes['stretch'] = [phaseVocoder];
    }

    if (fx.transient !== undefined) {
      const transProcessor = getWorklet(
        ac,
        'transient-processor',
        {},
        {
          processorOptions: {
            attack: fx.transient,
            sustain: fx.transsustain,
            begin: t,
            end: endWithRelease,
          },
        },
      );
      chain.connect(transProcessor);
      fxNodes['transient'] = transProcessor;
    }

    // gain stage
    const initialGain = gainNode(gain);
    fxNodes['gain'] = [initialGain];
    chain.connect(initialGain);

    // filter
    const ftype = getFilterType(fx.ftype ?? value.ftype);

    const filt = (params) => createFilter(ac, t, end, params, cps, cycle);
    if (fx.cutoff !== undefined) {
      const lpMap = {
        frequency: 'cutoff',
        q: 'resonance',
        attack: 'lpattack',
        decay: 'lpdecay',
        sustain: 'lpsustain',
        release: 'lprelease',
        env: 'lpenv',
        anchor: 'fanchor',
        model: 'ftype',
        drive: 'drive',
        rate: 'lprate',
        sync: 'lpsync',
        depth: 'lpdepth',
        depthfrequency: 'lpdepthfrequency',
        shape: 'lpshape',
        dcoffset: 'lpdc',
        skew: 'lpskew',
      };
      const lpParams = pickAndRename(fx, lpMap);
      lpParams.type = 'lowpass';
      lpParams.model = ftype;
      const { filter: lpf1, lfo: lfo1 } = filt(lpParams);
      fxNodes['lpf'] = [lpf1];
      fxNodes['lpf_lfo'] = [lfo1];
      chain.connect(lpf1);
      lfo1 && chain.audioNodes.push(lfo1);
      if (ftype === '24db') {
        const { filter: lpf2, lfo: lfo2 } = filt(lpParams);
        fxNodes['lpf'].push(lpf2);
        fxNodes['lpf_lfo'].push(lfo2);
        chain.connect(lpf2);
        lfo2 && chain.audioNodes.push(lfo2);
      }
    }

    if (fx.hcutoff !== undefined) {
      const hpMap = {
        frequency: 'hcutoff',
        q: 'hresonance',
        attack: 'hpattack',
        decay: 'hpdecay',
        sustain: 'hpsustain',
        release: 'hprelease',
        env: 'hpenv',
        anchor: 'fanchor',
        model: 'ftype',
        drive: 'drive',
        rate: 'hprate',
        sync: 'hpsync',
        depth: 'hpdepth',
        depthfrequency: 'hpdepthfrequency',
        shape: 'hpshape',
        dcoffset: 'hpdc',
        skew: 'hpskew',
      };
      const hpParams = pickAndRename(fx, hpMap);
      hpParams.type = 'highpass';
      const { filter: hpf1, lfo: lfo1 } = filt(hpParams);
      fxNodes['hpf'] = [hpf1];
      fxNodes['hpf_lfo'] = [lfo1];
      lfo1 && chain.audioNodes.push(lfo1);
      chain.connect(hpf1);
      if (ftype === '24db') {
        const { filter: hpf2, lfo: lfo2 } = filt(hpParams);
        fxNodes['hpf'].push(hpf2);
        fxNodes['hpf_lfo'].push(lfo2);
        chain.connect(hpf2);
        lfo2 && chain.audioNodes.push(lfo2);
      }
    }

    if (fx.bandf !== undefined) {
      const bpMap = {
        frequency: 'bandf',
        q: 'bandq',
        attack: 'bpattack',
        decay: 'bpdecay',
        sustain: 'bpsustain',
        release: 'bprelease',
        env: 'bpenv',
        anchor: 'fanchor',
        model: 'ftype',
        drive: 'drive',
        rate: 'bprate',
        sync: 'bpsync',
        depth: 'bpdepth',
        depthfrequency: 'bpdepthfrequency',
        shape: 'bpshape',
        dcoffset: 'bpdc',
        skew: 'bpskew',
      };
      const bpParams = pickAndRename(fx, bpMap);
      bpParams.type = 'bandpass';
      const { filter: bpf1, lfo: lfo1 } = filt(bpParams);
      fxNodes['bpf'] = [bpf1];
      fxNodes['bpf_lfo'] = [lfo1];
      chain.connect(bpf1);
      lfo1 && chain.audioNodes.push(lfo1);
      if (ftype === '24db') {
        const { filter: bpf2, lfo: lfo2 } = filt(bpParams);
        fxNodes['bpf'].push(bpf2);
        fxNodes['bpf_lfo'].push(lfo2);
        chain.connect(bpf2);
        lfo2 && chain.audioNodes.push(lfo2);
      }
    }

    if (fx.vowel !== undefined) {
      const vowelNode = ac.createVowelFilter(fx.vowel);
      fxNodes['vowel'] = vowelNode.filters;
      chain.connect(vowelNode);
    }

    // effects
    if (fx.coarse !== undefined) {
      const coarseNode = getWorklet(ac, 'coarse-processor', { coarse: fx.coarse });
      fxNodes['coarse'] = [coarseNode];
      chain.connect(coarseNode);
    }
    if (fx.crush !== undefined) {
      const crushNode = getWorklet(ac, 'crush-processor', { crush: fx.crush });
      fxNodes['crush'] = [crushNode];
      chain.connect(crushNode);
    }
    if (fx.shape !== undefined) {
      const shapeNode = getWorklet(ac, 'shape-processor', { shape: fx.shape, postgain: shapevol });
      fxNodes['shape'] = [shapeNode];
      chain.connect(shapeNode);
    }
    if (fx.distort !== undefined) {
      const distortNode = getDistortion(fx.distort, distortvol, distorttype);
      fxNodes['distort'] = [distortNode];
      chain.connect(distortNode);
    }

    let tremolo = fx.tremolo;
    if (fx.tremolosync != null) {
      tremolo = cps * fx.tremolosync;
    }

    if (tremolo !== undefined) {
      // Allow clipping of modulator for more dynamic possiblities, and to prevent speaker overload
      // EX:  a triangle waveform will clip like this /-\ when the depth is above 1
      const gain = Math.max(1 - tremolodepth, 0);
      const amGain = new GainNode(ac, { gain });

      const time = cycle / cps;
      const lfo = getLfo(ac, {
        skew: fx.tremoloskew ?? (fx.tremoloshape != null ? 0.5 : 1),
        frequency: tremolo,
        depth: tremolodepth,
        time,
        dcoffset: 0,
        shape: fx.tremoloshape,
        phaseoffset: fx.tremolophase,
        min: 0,
        max: 1,
        curve: 1.5,
        begin: t,
        end: endWithRelease,
      });
      fxNodes['tremolo'] = [lfo];
      fxNodes['tremolo_gain'] = [amGain];
      lfo.connect(amGain.gain);
      chain.audioNodes.push(lfo);
      chain.connect(amGain);
    }

    if (fx.compressor !== undefined) {
      const compressorNode = getCompressor(
        ac,
        fx.compressor,
        fx.compressorRatio,
        fx.compressorKnee,
        fx.compressorAttack,
        fx.compressorRelease,
      );
      fxNodes['compressor'] = [compressorNode];
      chain.connect(compressorNode);
    }

    // panning
    if (fx.pan !== undefined) {
      const panner = ac.createStereoPanner();
      fxNodes['pan'] = [panner];
      panner.pan.value = 2 * fx.pan - 1;
      chain.connect(panner);
    }
    // phaser
    if (fx.phaserrate !== undefined && phaserdepth > 0) {
      const { filterChain, lfo } = getPhaser(
        t,
        endWithRelease,
        fx.phaserrate,
        phaserdepth,
        fx.phasercenter,
        fx.phasersweep,
      );
      fxNodes['phaser'] = [...filterChain];
      fxNodes['phaser_lfo'] = [lfo];
      filterChain.forEach((f) => chain.connect(f));
      chain.audioNodes.push(lfo);
    }
    // delay
    if (key !== 'main' && delay > 0 && delaytime > 0 && delayfeedback > 0) {
      const dry = gainNode(1);
      delayfeedback = clamp(delayfeedback, 0, 0.98);
      const delayNode = ac.createFeedbackDelay(1, delaytime, delayfeedback);
      const wetDelay = gainNode(delay);
      const dryDelay = gainNode(fx.dry ?? 1);
      const sum = new GainNode(ac, { gain: 1, channelCount: 2, channelCountMode: 'explicit' });
      chain
        .connect(dry)
        .connect(dryDelay, delayNode)
        .connectOne(1, wetDelay) // connect delayNode -> wetDelay
        .connect(sum);
      chain.audioNodes.push(delayNode.feedbackGain, delayNode.delayGain);
      fxNodes['delay'] = [delayNode];
      fxNodes['delay_mix'] = [wetDelay];
    }
    // reverb
    if (key !== 'main' && fx.room > 0) {
      let roomIR;
      if (fx.ir !== undefined) {
        let url;
        let sample = getSound(fx.ir);
        if (Array.isArray(sample)) {
          url = sample.data.samples[fx.i % sample.data.samples.length];
        } else if (typeof sample === 'object') {
          url = Object.values(sample.data.samples).flat()[i % Object.values(sample.data.samples).length];
        }
        roomIR = await loadBuffer$1(url, ac, fx.ir, 0);
      }
      const dry = gainNode(1);
      const reverbNode = ac.createReverb(
        fx.roomsize,
        fx.roomfade,
        fx.roomlp,
        fx.roomdim,
        roomIR,
        fx.irspeed,
        fx.irbegin,
      );
      const wetReverb = gainNode(fx.room);
      const dryReverb = gainNode(fx.dry ?? 1);
      const sum = new GainNode(ac, { gain: 1, channelCount: 2, channelCountMode: 'explicit' });
      chain
        .connect(dry)
        .connect(dryReverb, reverbNode)
        .connectOne(1, wetReverb) // connect reverbNode -> wetReverb
        .connect(sum);
      fxNodes['room'] = [reverbNode];
      fxNodes['room_mix'] = [wetReverb];
    }
  }

  if (FXrelease !== undefined && FXrelease > release) {
    const releaseNode = gainNode(1);
    releaseNode.gain.setValueAtTime(1, end + release);
    releaseNode.gain.linearRampToValueAtTime(0, endWithRelease);
    chain.connect(releaseNode);
  }

  // last gain
  const post = new GainNode(ac, { gain: postgain });
  nodes.main['post'] = [post];
  chain.connect(post);

  // delay
  if (delay > 0 && delaytime > 0 && delayfeedback > 0) {
    const delayNode = orbitBus.getDelay(delaytime, delayfeedback, t);
    nodes.main['delay'] = [delayNode];
    const delaySend = orbitBus.sendDelay(post, delay);
    nodes.main['delay_mix'] = [delaySend];
    chain.audioNodes.push(delaySend);
  }
  // reverb
  if (room > 0) {
    let roomIR;
    if (ir !== undefined) {
      let url;
      let sample = getSound(ir);
      if (Array.isArray(sample)) {
        url = sample.data.samples[i % sample.data.samples.length];
      } else if (typeof sample === 'object') {
        url = Object.values(sample.data.samples).flat()[i % Object.values(sample.data.samples).length];
      }
      roomIR = await loadBuffer$1(url, ac, ir, 0);
    }
    const roomNode = orbitBus.getReverb(roomsize, roomfade, roomlp, roomdim, roomIR, irspeed, irbegin);
    nodes.main['room'] = [roomNode];
    const reverbSend = orbitBus.sendReverb(post, room);
    nodes.main['room_mix'] = [reverbSend];
    chain.audioNodes.push(reverbSend);
  }
  if (bus != null) {
    const busNode = audioController.getBus(bus);
    const busSend = effectSend(post, busNode, busgain);
    chain.audioNodes.push(busSend);
  }

  if (djf != null) {
    const djfNode = orbitBus.getDjf(djf, t);
    nodes.main['djf'] = [djfNode];
  }

  // analyser
  if (analyze && !(ac instanceof OfflineAudioContext)) {
    const analyserNode = getAnalyserById(analyze, 2 ** (fft + 5));
    const analyserSend = effectSend(post, analyserNode, 1);
    chain.audioNodes.push(analyserSend);
  }
  if (dry != null) {
    dry = applyGainCurve(dry);
    const dryGain = new GainNode(ac, { gain: dry });
    chain.connect(dryGain);
    orbitBus.connectToOutput(dryGain);
  } else {
    orbitBus.connectToOutput(post);
  }

  // finally, now that `nodes` is populated, set up modulators
  FX.forEach((fx, idx) => {
    const key = idx === FX.length - 1 ? 'main' : idx;
    if (fx.lfo) {
      for (const id of fx.lfo.__ids) {
        const params = fx.lfo[id];
        params.fxi ??= key;
        const lfo = connectLFO(
          id,
          {
            ...params,
            cps,
            cycle,
            begin: t,
            end: endWithRelease,
          },
          nodes,
        );
        lfo && chain.audioNodes.push(lfo);
      }
    }
    if (fx.env) {
      for (const id of fx.env.__ids) {
        const params = fx.env[id];
        params.fxi ??= key;
        const env = connectEnvelope(
          id,
          {
            ...params,
            begin: t,
            end: endWithRelease,
          },
          nodes,
        );
        env && chain.audioNodes.push(env);
      }
    }
    if (fx.bmod) {
      for (const id of fx.bmod.__ids) {
        const params = fx.bmod[id];
        params.fxi ??= key;
        const { toCleanup } = connectBusModulator({ ...params, begin: t, end: endWithRelease }, nodes, controller);
        chain.audioNodes.push(...toCleanup);
      }
    }
  });
};

let worklet;
async function dspWorklet(ac, code) {
  const name = `dsp-worklet-${Date.now()}`;
  const workletCode = `${code}
let __q = []; // trigger queue
class MyProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.t = 0;
    this.stopped = false;
    this.port.onmessage = (e) => {
      if(e.data==='stop') {
        this.stopped = true;
      } else if(e.data?.dough) {
        __q.push(e.data)
      } else {
        msg?.(e.data)
      }
    };
  }
  process(inputs, outputs, parameters) {
    const output = outputs[0];
    if(__q.length) {
      for(let i=0;i<__q.length;++i) {
        const deadline = __q[i].time-currentTime;
        if(deadline<=0) {
          trigger(__q[i].dough)
          __q.splice(i,1)
        }
      }
    }
    for (let i = 0; i < output[0].length; i++) {
      const out = dsp(this.t / sampleRate);
      output.forEach((channel) => {
        channel[i] = out;
      });
      this.t++;
    }
  return !this.stopped;
  }
}
registerProcessor('${name}', MyProcessor);
`;
  const base64String = btoa(workletCode);
  const dataURL = `data:text/javascript;base64,${base64String}`;
  await ac.audioWorklet.addModule(dataURL);
  const node = new AudioWorkletNode(ac, name);
  const stop = () => node.port.postMessage('stop');
  return { node, stop };
}
const stop = () => {
  if (worklet) {
    worklet?.stop();
    worklet?.node?.disconnect();
  }
};

if (typeof window !== 'undefined') {
  window.addEventListener('message', (e) => {
    if (e.data === 'strudel-stop') {
      stop();
    } else if (e.data?.dough) {
      worklet?.node.port.postMessage(e.data);
    }
  });
}

const rawdsp = async (code) => {
  const ac = getAudioContext();
  stop();
  worklet = await dspWorklet(ac, code);
  worklet.node.connect(ac.destination);
};

function rawdspOutput(hap, time, cps) {
  const currentTime = getAudioContext().currentTime;
  window.postMessage({ time, dough: hap.value, currentTime, duration: hap.duration, cps });
}

export { effectSend as $, setSuperdoughAudioController as A, connectToDestination as B, analysers as C, DEFAULT_MAX_POLYPHONY as D, analysersData as E, getAnalyserById as F, getAnalyzerData as G, resetGlobalEffects as H, superdough as I, getCachedBuffer as J, getDuration as K, getDur as L, getSampleInfo as M, getSampleBuffer as N, getSampleBufferSource as O, loadBuffer$1 as P, reverseBuffer as Q, getLoadedBuffer as R, processSampleMap as S, registerSamplesPrefix as T, fetchSampleMap as U, samples as V, onTriggerSample as W, registerSampleSource as X, noises as Y, gainNode as Z, ensureMinimalOutput as _, multiChannelOrbits as a, getWorklet as a0, getParamADSR as a1, getEnvelope as a2, getLfo as a3, getCompressor as a4, getADSRValues as a5, getParamLfo as a6, applyParameterModulators as a7, createFilter as a8, drywet as a9, Warpmode as aA, resetSeenKeys as aB, registerWaveTable as aC, tables as aD, onTriggerSynth as aE, expDecay as aF, ClockBridge as aG, SuperdoughAudioController as aH, getNoiseOscillator as aI, getNodeFromPool as aJ, releaseNodeToPool as aK, getNoiseMix as aL, clamp as aM, noteToMidi as aN, midiToFreq as aO, getPitchEnvelope as aa, getVibratoOscillator as ab, scheduleAtTime as ac, webAudioTimeout as ad, applyFM as ae, distortionAlgorithms as af, getDistortionAlgorithm as ag, getDistortion as ah, getFrequencyFromValue as ai, onceEnded as aj, releaseAudioNode as ak, cleanupOnEnd as al, errorLogger as am, logger as an, setLogger as ao, connectLFO as ap, connectEnvelope as aq, connectBusModulator as ar, dspWorklet as as, rawdsp as at, rawdspOutput as au, setDefaultAudioContext as av, setAudioContext as aw, getAudioContext as ax, getClockBridge as ay, getAudioContextCurrentTime as az, setMultiChannelOrbits as b, soundMap as c, registerChainEffect as d, applyGainCurve as e, setGainCurve as f, aliasBank as g, soundAlias as h, getSound as i, getAudioDevices as j, setDefault as k, resetDefaults as l, maxPolyphony as m, setDefaultValue as n, getDefaultValue as o, setDefaultValues as p, resetDefaultValues as q, registerSound as r, setMaxPolyphony as s, setVersionDefaults as t, resetLoadedSounds as u, registerWorklet as v, loadWorklets as w, initAudio as x, initAudioOnFirstClick as y, getSuperdoughAudioController as z };
