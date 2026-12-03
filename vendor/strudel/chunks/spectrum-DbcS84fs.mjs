import '../core/index.mjs';
import { au as rawdspOutput, ao as setLogger, I as superdough, ax as getAudioContext, aw as setAudioContext, A as setSuperdoughAudioController, aH as SuperdoughAudioController, x as initAudio, H as resetGlobalEffects, am as errorLogger, C as analysers, G as getAnalyzerData } from './dspworklet-CtS_rPTl.mjs';
import { Pattern, logger, clamp } from '../pattern/index.mjs';
import { e as getTheme, g as getDrawContext } from './print-CocvspvW.mjs';

/**
 * @typedef {object} ExportCheckpoint
 * @property {number} cycle The point in time that the cps changes happens
 * @property {number} cps The new target cps (cycles per second)
 */

/**
 * Queries the pattern from `begin` to `end` and returns a list of checkpoints
 * that signify the places in the pattern where the `cps` changes.
 * If `maxCheckpointDuration` is specified, additional checkpoints will be
 * inserted if the time difference between two checkpoints is longer than the
 * specified value.
 *
 * The returned list of checkpoints will always have at least 2 checkpoints,
 * signifying the start and end of the query.
 *
 * @param {Pattern} pattern The pattern to query
 * @param {number} cps The starting cps
 * @param {number} begin The start of the query
 * @param {number} end The end of the query
 * @param {number} maxCheckpointDuration The maximum time difference between checkpoints
 * @returns {ExportCheckpoint[]} A list of at least 2 checkpoints
 */
function getExportCheckpoints(pattern, cps, begin, end, maxCheckpointDuration = Number.MAX_VALUE) {
  const cpsHaps = pattern
    .queryArc(0, end, { _cps: cps })
    .filter((hap) => hap.value.cps !== undefined)
    .sort((a, b) => {
      const aBegin = a.whole.begin.valueOf();
      const bBegin = b.whole.begin.valueOf();
      if (aBegin === bBegin) {
        // With multiple simultaneous haps that set the cps,
        // there must be an order for determinism.
        return a.value.cps - b.value.cps;
      }
      return aBegin - bBegin;
    })
    .map((hap) => {
      return {
        cycle: hap.whole.begin.valueOf(),
        cps: hap.value.cps,
      };
    });

  // Insert starting checkpoint with the default cps
  cpsHaps.splice(0, 0, { cycle: 0, cps: cps });
  // Insert an ending checkpoint after the target end-time with the default cps
  cpsHaps.push({ cycle: end + 1, cps: cps });

  const checkpoints = [];

  for (var i = 0; i < cpsHaps.length - 1; i++) {
    const checkpointA = cpsHaps[i];
    const checkpointB = cpsHaps[i + 1];
    if (checkpointA.cycle === checkpointB.cycle) {
      // With multiple checkpoints at the same cycle, we only use the last one.
      continue;
    }
    if (checkpointB.cycle < begin) {
      // Not at the start yet
      continue;
    }
    var newCheckpoint;
    if (checkpointA.cycle <= begin && begin < checkpointB.cycle) {
      // Found the first checkpoint
      newCheckpoint = { cycle: begin, cps: checkpointA.cps };
      checkpoints.push(newCheckpoint);
    } else if (begin <= checkpointA.cycle) {
      newCheckpoint = { cycle: checkpointA.cycle, cps: checkpointA.cps };
      checkpoints.push(newCheckpoint);
    }
    if (newCheckpoint !== undefined) {
      while (maxCheckpointDuration < Math.min(checkpointB.cycle, end) - newCheckpoint.cycle) {
        newCheckpoint = { cycle: newCheckpoint.cycle + maxCheckpointDuration, cps: newCheckpoint.cps };
        checkpoints.push(newCheckpoint);
      }
    }
    if (end <= checkpointB.cycle) {
      checkpoints.push({ cycle: end, cps: checkpointB.cps });
    }
  }

  return checkpoints;
}

/**
 * Calculate the context length in number of samples based on a list of
 * checkpoints and the samplerate per second.
 *
 * @param {ExportCheckpoint[]} checkpoints
 * @param {number} sampleRate
 * @returns {number}
 */
function calculateContextLength(checkpoints, sampleRate) {
  console.assert(checkpoints.length >= 2, 'checkpoints must contain at least two entries');

  var total = 0;

  for (let i = 0; i < checkpoints.length - 1; i++) {
    const changeA = checkpoints[i];
    const changeB = checkpoints[i + 1];
    const duration = changeB.cycle - changeA.cycle;
    total += duration / changeA.cps;
  }

  return total * sampleRate;
}

/*
webaudio.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/



/**
 * @import { ExportCheckpoint } from '@strudel/core'
 */

setLogger(logger);

const hap2value = (hap) => {
  hap.ensureObjectValue();
  return hap.value;
};

// uses more precise, absolute t if available, see https://github.com/tidalcycles/strudel/pull/1004
const webaudioOutput = (hap, t, cps, scheduledCps, scheduledTime) => {
  if (scheduledTime !== undefined) {
    return superdough(hap2value(hap), scheduledTime, cps, scheduledCps, hap.whole?.begin.valueOf());
  }
  const hapDuration = hap.duration / cps;
  return superdough(hap2value(hap), t, hapDuration, cps, hap.whole?.begin.valueOf());
};

async function renderPatternAudio(
  pattern,
  cps,
  begin,
  end,
  sampleRate,
  maxPolyphony,
  multiChannelOrbits,
  downloadName = undefined,
) {
  let audioContext = getAudioContext();
  await audioContext.close();

  const chunkSize = 1;

  const checkpoints = getExportCheckpoints(pattern, cps, begin, end, chunkSize);
  const contextLength = calculateContextLength(checkpoints, sampleRate);

  audioContext = new OfflineAudioContext(2, contextLength, sampleRate);
  setAudioContext(audioContext);
  setSuperdoughAudioController(new SuperdoughAudioController(audioContext));
  await initAudio({
    maxPolyphony,
    multiChannelOrbits,
  });

  // Firefox currently doesn't support suspending an OfflineAudioContext,
  // so no chunked rendering. Bad performance, but at least it works.
  return (
    audioContext.suspend === undefined
      ? renderPatternAudioWhole(audioContext, pattern, checkpoints)
      : renderPatternAudioInChunks(audioContext, pattern, checkpoints)
  )
    .then((renderedBuffer) => {
      const wavBuffer = audioBufferToWav(renderedBuffer);
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      downloadName = downloadName ? `${downloadName}.wav` : `${new Date().toISOString()}.wav`;
      a.download = `${downloadName}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    })
    .finally(async () => {
      setAudioContext(null);
      setSuperdoughAudioController(null);
      resetGlobalEffects();
    });
}

/**
 * Renders a whole pattern to an OfflineAudioContext in one go.
 *
 * @param {OfflineAudioContext} audioContext The OfflineAudioContext to render to
 * @param {Pattern} pattern The pattern to render
 * @param {ExportCheckpoint[]} checkpoints A list of checkpoints indicating the cps changes throughout the song
 * @returns {Promise<AudioBuffer>}
 */
async function renderPatternAudioWhole(audioContext, pattern, checkpoints) {
  logger(`[webaudio] preloading`);

  var seconds = 0;

  for (var i = 0; i < checkpoints.length - 1; i++) {
    const checkpointA = checkpoints[i];
    const checkpointB = checkpoints[i + 1];

    seconds += await scheduleHapsChunk(pattern, seconds, checkpointA, checkpointB);
  }

  logger('[webaudio] start rendering');

  return audioContext.startRendering();
}

/**
 * Renders a whole pattern to an OfflineAudioContext in small chunks.
 * Rendering in chunks provides better rendering performance by keeping the
 * overall audio graph smaller.
 *
 * Not suppoerted on Firefox
 *
 * @param {OfflineAudioContext} audioContext
 * @param {Pattern} pattern
 * @param {ExportCheckpoint[]} checkpoints
 * @returns {Promise<AudioBuffer>}
 */
async function renderPatternAudioInChunks(audioContext, pattern, checkpoints) {
  let renderPromise;

  // The grace period is used to suspend rendering before the next haps are scheduled.
  const gracePeriod = 1;

  logger('[webaudio] start rendering');

  var lastSuspend = 0;
  var seconds = 0;

  for (var i = 0; i < checkpoints.length - 1; i++) {
    const checkpointA = checkpoints[i];
    const checkpointB = checkpoints[i + 1];

    logger(`[webaudio] preloading cycles ${checkpointA.cycle} - ${checkpointB.cycle}`);

    seconds += await scheduleHapsChunk(pattern, seconds, checkpointA, checkpointB);

    const lastCycle = i === checkpoints.length - 2;

    if (lastSuspend < seconds - gracePeriod || lastCycle) {
      if (lastCycle) {
        logger(`[webaudio] rendering seconds ${lastSuspend} - ${seconds}`);
      } else {
        logger(`[webaudio] rendering seconds ${lastSuspend} - ${seconds - gracePeriod}`);
      }

      // According to the MDN docs, suspends should be scheduled while
      // the audioContext is not currently running for better precision.
      // So we schedule the suspend first, and await after resuming.
      var suspendPromise;
      if (!lastCycle) {
        suspendPromise = audioContext.suspend(seconds - gracePeriod);
        lastSuspend = seconds - gracePeriod;
      }

      if (renderPromise === undefined) {
        renderPromise = audioContext.startRendering();
      } else {
        await audioContext.resume();
      }

      if (suspendPromise !== undefined) {
        await suspendPromise;
      }
    }
  }

  logger('[webaudio] finish rendering');

  return renderPromise;
}

/**
 * Schedule all haps between 2 checkpoints
 *
 * @param {Pattern} pattern The pattern to render
 * @param {number} chunkStartTime The time in seconds where the chunk starts
 * @param {ExportCheckpoint} checkpointA The starting checkpoint of the chunk
 * @param {ExportCheckpoint} checkpointB The ending checkpoint of the chunk
 * @returns {number} The length of the scheduled chunk in seconds.
 */
async function scheduleHapsChunk(pattern, chunkStartTime, checkpointA, checkpointB) {
  // Calling superdough(...) in ascending onset time order is important
  // for controls that depend on the audio graph state like `cut`
  const haps = pattern
    .queryArc(checkpointA.cycle, checkpointB.cycle, { _cps: checkpointA.cps })
    .filter((hap) => hap.hasOnset())
    .sort((a, b) => a.whole.begin.valueOf() - b.whole.begin.valueOf());

  for (const hap of haps) {
    try {
      await superdough(
        hap2value(hap),
        (hap.whole.begin.valueOf() - checkpointA.cycle) / checkpointA.cps + chunkStartTime,
        hap.duration / checkpointA.cps,
        checkpointA.cps,
        (hap.whole?.begin.valueOf() - checkpointA.cycle) / checkpointA.cps + chunkStartTime,
      );
    } catch (err) {
      errorLogger(err, 'webaudio');
    }
  }

  return (checkpointB.cycle - checkpointA.cycle) / checkpointA.cps;
}

Pattern.prototype.rawdsp = function () {
  return this.onSchedule(rawdspOutput, 1);
};

function audioBufferToWav(buffer, opt) {
  opt = opt || {};

  var numChannels = buffer.numberOfChannels;
  var sampleRate = buffer.sampleRate;
  var format = opt.float32 ? 3 : 1;
  var bitDepth = format === 3 ? 32 : 16;

  var result;
  if (numChannels === 2) {
    result = interleave(buffer.getChannelData(0), buffer.getChannelData(1));
  } else {
    result = buffer.getChannelData(0);
  }

  return encodeWAV(result, format, sampleRate, numChannels, bitDepth);
}

function encodeWAV(samples, format, sampleRate, numChannels, bitDepth) {
  var bytesPerSample = bitDepth / 8;
  var blockAlign = numChannels * bytesPerSample;

  var buffer = new ArrayBuffer(44 + samples.length * bytesPerSample);
  var view = new DataView(buffer);

  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* RIFF chunk length */
  view.setUint32(4, 36 + samples.length * bytesPerSample, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (raw) */
  view.setUint16(20, format, true);
  /* channel count */
  view.setUint16(22, numChannels, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * blockAlign, true);
  /* block align (channel count * bytes per sample) */
  view.setUint16(32, blockAlign, true);
  /* bits per sample */
  view.setUint16(34, bitDepth, true);
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, samples.length * bytesPerSample, true);
  if (format === 1) {
    // Raw PCM
    floatTo16BitPCM(view, 44, samples);
  } else {
    writeFloat32(view, 44, samples);
  }

  return buffer;
}

function interleave(inputL, inputR) {
  var length = inputL.length + inputR.length;
  var result = new Float32Array(length);

  var index = 0;
  var inputIndex = 0;

  while (index < length) {
    result[index++] = inputL[inputIndex];
    result[index++] = inputR[inputIndex];
    inputIndex++;
  }
  return result;
}

function writeFloat32(output, offset, input) {
  for (var i = 0; i < input.length; i++, offset += 4) {
    output.setFloat32(offset, input[i], true);
  }
}

function floatTo16BitPCM(output, offset, input) {
  for (var i = 0; i < input.length; i++, offset += 2) {
    var s = Math.max(-1, Math.min(1, input[i]));
    output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
}

function writeString(view, offset, string) {
  for (var i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

function drawTimeScope(
  analyser,
  {
    align = true,
    color = 'white',
    thickness = 3,
    scale = 0.25,
    pos = 0.75,
    trigger = 0,
    analysisData,
    ctx = getDrawContext(),
    id = 1,
  } = {},
) {
  ctx.lineWidth = thickness;
  ctx.strokeStyle = color;
  let canvas = ctx.canvas;
  const dataArray = analysisData ? analysisData() : analyser && getAnalyzerData('time', id);

  if (!dataArray) {
    // if analyser is undefined, draw straight line
    // it may be undefined when no sound has been played yet
    ctx.beginPath();
    let y = pos * canvas.height;
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
    return;
  }

  ctx.beginPath();

  const bufferSize = dataArray.length;
  let triggerIndex = align
    ? Array.from(dataArray).findIndex((v, i, arr) => i && arr[i - 1] > -trigger && v <= -trigger)
    : 0;
  triggerIndex = Math.max(triggerIndex, 0); // fallback to 0 when no trigger is found

  const sliceWidth = (canvas.width * 1.0) / bufferSize;
  let x = 0;
  for (let i = triggerIndex; i < bufferSize; i++) {
    const v = dataArray[i] + 1;
    const y = (pos - scale * (v - 1)) * canvas.height;

    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    x += sliceWidth;
  }
  ctx.stroke();
}

function drawFrequencyScope(
  analyser,
  { color = 'white', scale = 0.25, pos = 0.75, lean = 0.5, min = -150, max = 0, ctx = getDrawContext(), id = 1, analysisData } = {},
) {
  const dataArray = analysisData ? analysisData() : analyser && getAnalyzerData('frequency', id);
  if (!dataArray) {
    ctx.beginPath();
    let y = pos * canvas.height;
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
    return;
  }
  const canvas = ctx.canvas;

  ctx.fillStyle = color;
  const bufferSize = dataArray.length;
  const sliceWidth = (canvas.width * 1.0) / bufferSize;

  let x = 0;
  for (let i = 0; i < bufferSize; i++) {
    const normalized = clamp((dataArray[i] - min) / (max - min), 0, 1);
    const v = normalized * scale;
    const h = v * canvas.height;
    const y = (pos - v * lean) * canvas.height;

    ctx.fillRect(x, y, Math.max(sliceWidth, 1), h);
    x += sliceWidth;
  }
}

function clearScreen(smear = 0, smearRGB = `0,0,0`, ctx = getDrawContext()) {
  if (!smear) {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  } else {
    ctx.fillStyle = `rgba(${smearRGB},${1 - smear})`;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }
}

/**
 * Renders an oscilloscope for the frequency domain of the audio signal.
 * @name fscope
 * @tags visualization
 * @param {object} config object that may have the following arguments
 * @param {string} config.color line color as hex or color name. defaults to white.
 * @param {number} config.scale scales the y-axis. Defaults to 0.25
 * @param {number} config.pos y-position relative to screen height. 0 = top, 1 = bottom of screen
 * @param {number} config.lean y-axis alignment where 0 = top and 1 = bottom
 * @param {number} config.min min value
 * @param {number} config.max max value
 * @returns {Pattern}
 * @example
 * s("sawtooth").fscope()
 */
Pattern.prototype.fscope = function (config = {}) {
  let id = config.id ?? 1;
  return this.analyze(id).draw(
    () => {
      clearScreen(config.smear, '0,0,0', config.ctx);
      if (analysers[id] || config.analysisData) drawFrequencyScope(analysers[id], config);
    },
    { id },
  );
};
Pattern.prototype.tscope = function (config = {}) {
  let id = config.id ?? 1;
  return this.analyze(id).draw(
    (haps) => {
      config.color = haps[0]?.value?.color || getTheme().foreground;
      config.color;
      clearScreen(config.smear, '0,0,0', config.ctx);
      drawTimeScope(analysers[id], config);
    },
    { id },
  );
};

Pattern.prototype.scope = Pattern.prototype.tscope;

/**
 * Renders a spectrum analyzer for the incoming audio signal.
 * @name spectrum
 * @tags visualization
 * @param {object} config optional config with options:
 * @param {number} [thickness=3] line thickness in px (default 3)
 * @param {number} [speed=1] scroll speed (default 1)
 * @param {number} [min=-80] min db (default -80)
 * @param {number} [max=0] max db (default 0)
 * @example
 * n("<0 4 <2 3> 1>*3")
 * .off(1/8, add(n(5)))
 * .off(1/5, add(n(7)))
 * .scale("d3:minor:pentatonic")
 * .s('sine')
 * .dec(.3).room(.5)
 * ._spectrum()
 */
let latestColor = {};
Pattern.prototype.spectrum = function (config = {}) {
  let id = config.id ?? 1;
  return this.analyze(id).draw(
    (haps) => {
      config.color = haps[0]?.value?.color || latestColor[id] || getTheme().foreground;
      latestColor[id] = config.color;
      drawSpectrum(analysers[id], config);
    },
    { id },
  );
};

Pattern.prototype.scope = Pattern.prototype.tscope;

const lastFrames = new Map();

function drawSpectrum(
  analyser,
  { thickness = 3, speed = 1, min = -80, max = 0, ctx = getDrawContext(), id = 1, color, analysisData } = {},
) {
  ctx.lineWidth = thickness;
  ctx.strokeStyle = color;

  const dataArray = analysisData ? analysisData() : analyser && getAnalyzerData('frequency', id);
  if (!dataArray) {
    // if analyser is undefined, draw straight line
    // it may be undefined when no sound has been played yet
    return;
  }
  const scrollSize = speed;
  const canvas = ctx.canvas;
  ctx.fillStyle = color;
  const bufferSize = dataArray.length;
  let imageData = lastFrames.get(id) || ctx.getImageData(0, 0, canvas.width, canvas.height);
  lastFrames.set(id, imageData);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.putImageData(imageData, -scrollSize, 0);
  let q = canvas.width - speed;
  for (let i = 0; i < bufferSize; i++) {
    const normalized = clamp((dataArray[i] - min) / (max - min), 0, 1);
    ctx.globalAlpha = normalized;
    const next = (Math.log(i + 1) / Math.log(bufferSize)) * canvas.height;
    const size = 2; //next - pos;
    ctx.fillRect(q, canvas.height - next, scrollSize, size);
  }
  lastFrames.set(id, ctx.getImageData(0, 0, canvas.width, canvas.height));
}

export { drawFrequencyScope as a, drawTimeScope as d, renderPatternAudio as r, webaudioOutput as w };
