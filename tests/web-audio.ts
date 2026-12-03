import { expect, test, type Page } from '@playwright/test';

type DrumStepOutput = { rms: number; attack: number };
type StepSearch = { fromMs: number; toMs: number };

declare global {
  interface Window {
    outputLevel?: () => number;
    outputPitch?: (minimumLevel?: number) => number;
    outputLevelNear?: (frequency: number) => number;
    drumOutputSteps?: (from: number, count: number, windowMs?: number, search?: StepSearch) => DrumStepOutput[] | undefined;
    drumOutputStepTone?: (step: number, frequency: number, search?: StepSearch) => number | undefined;
    outputPcm?: (fromSeconds: number, durationSeconds: number) => Float32Array | undefined;
    outputPcmDuration?: () => number;
  }
}

export async function observeOutput(page: Page, captureDrumOutput: boolean | 'audible' = false) {
  test.skip(Boolean(process.env.SCOREWEAVE_BASE_URL), 'Local-only test requires the headless audio analyser.');
  // Observe the live graph at its output without replacing or muting it.
  await page.addInitScript(captureDrumOutput => {
    const connect = AudioNode.prototype.connect;
    const outputs: {
      analyser: AnalyserNode;
      spectrum: Float32Array<ArrayBuffer>;
      waveform: Float32Array<ArrayBuffer>;
    }[] = [];
    const drumProbes: {
      hasOutput: () => boolean;
      steps: NonNullable<Window['drumOutputSteps']>;
      tone: NonNullable<Window['drumOutputStepTone']>;
      pcm: NonNullable<Window['outputPcm']>;
      duration: NonNullable<Window['outputPcmDuration']>;
    }[] = [];
    if (captureDrumOutput) {
      // The audio engine can also connect an unused default output. Read
      // the most recently connected probe that actually received a signal.
      const activeProbe = () => captureDrumOutput === 'audible'
        ? drumProbes.find(probe => probe.hasOutput())
        : drumProbes[0];
      window.drumOutputSteps = (...args) => activeProbe()?.steps(...args);
      window.drumOutputStepTone = (...args) => activeProbe()?.tone(...args);
      window.outputPcm = (...args) => activeProbe()?.pcm(...args);
      window.outputPcmDuration = () => activeProbe()?.duration() ?? 0;
    }
    window.outputLevel = () => {
      let level = 0;
      for (const { analyser, waveform } of outputs) {
        analyser.getFloatTimeDomainData(waveform);
        // Read the latest samples so the frequency analyser's long window
        // does not merge separate audible attacks.
        const recent = waveform.subarray(-512);
        const energy = recent.reduce((sum, sample) => sum + sample * sample, 0);
        level = Math.max(level, Math.sqrt(energy / recent.length));
      }
      return level;
    };
    window.outputLevelNear = frequency => {
      let level = -Infinity;
      for (const { analyser, spectrum } of outputs) {
        analyser.getFloatFrequencyData(spectrum);
        const bin = Math.round(frequency * analyser.fftSize / analyser.context.sampleRate);
        level = Math.max(level, spectrum[bin - 1], spectrum[bin], spectrum[bin + 1]);
      }
      return level;
    };
    window.outputPitch = (minimumLevel = -60) => {
      let strongest = minimumLevel;
      let pitch = 0;
      for (const { analyser, spectrum } of outputs) {
        analyser.getFloatFrequencyData(spectrum);
        const peak = spectrum.reduce((best, value, bin) => value > spectrum[best] ? bin : best, 0);
        if (spectrum[peak] > strongest) {
          strongest = spectrum[peak];
          pitch = peak * analyser.context.sampleRate / analyser.fftSize;
        }
      }
      return pitch;
    };
    function captureDrums(source: AudioNode, destination: AudioDestinationNode, output: number) {
      const context = source.context;
      const size = 1024;
      const probe = context.createScriptProcessor(size, 1, 1);
      const blocks: Float32Array[] = [];
      let firstAttack: number | undefined;
      // A silent side branch receives the actual PCM, independent of polling and UI timing.
      probe.onaudioprocess = ({ inputBuffer }) => {
        const samples = inputBuffer.getChannelData(0);
        if (firstAttack === undefined) {
          const index = samples.findIndex(sample => Math.abs(sample) > 0.01);
          if (index !== -1) firstAttack = blocks.length * size + index;
        }
        blocks.push(samples.slice());
      };
      Reflect.apply(connect, source, [probe, output]);
      Reflect.apply(connect, probe, [destination]);

      const sampleRate = context.sampleRate;
      const stepFrames = sampleRate * 60 / 112 / 4;
      // Take the first 32 ms of each sixteenth, including up to 4 ms before the onset.
      const lead = Math.ceil(sampleRate * 0.004);
      const length = Math.ceil(sampleRate * 0.036);
      const stepStart = (step: number) => firstAttack! + Math.round(step * stepFrames) - lead;

      function windowStarts(step: number, search?: StepSearch) {
        const start = stepStart(step);
        if (!search) return [start];
        const starts = [];
        for (let ms = search.fromMs; ms <= search.toMs; ms += 8) {
          starts.push(start + Math.round(sampleRate * ms / 1000));
        }
        return starts;
      }

      function sampleAt(frame: number) {
        return frame >= 0 ? blocks[Math.floor(frame / size)][frame % size] : 0;
      }

      function stepOutputAt(start: number, frames: number): DrumStepOutput {
        let energy = 0;
        let attackEnergy = 0;
        let previous = sampleAt(start - 1);
        for (let offset = 0; offset < frames; offset++) {
          const sample = sampleAt(start + offset);
          energy += sample * sample;
          attackEnergy += (sample - previous) ** 2;
          previous = sample;
        }
        return { rms: Math.sqrt(energy / frames), attack: Math.sqrt(attackEnergy / frames) };
      }

      function stepToneAt(start: number, frequency: number) {
        let real = 0;
        let imaginary = 0;
        for (let offset = 0; offset < length; offset++) {
          const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * offset / length);
          const sample = window * sampleAt(start + offset);
          const phase = 2 * Math.PI * frequency * offset / sampleRate;
          real += sample * Math.cos(phase);
          imaginary += sample * Math.sin(phase);
        }
        return 4 * Math.hypot(real, imaginary) / length;
      }

      const steps: NonNullable<Window['drumOutputSteps']> = (from, count, windowMs = 36, search) => {
        const frames = Math.ceil(sampleRate * windowMs / 1000);
        if (firstAttack === undefined || windowStarts(from + count - 1, search).at(-1)! + frames > blocks.length * size) return;
        return Array.from({ length: count }, (_, step) => windowStarts(from + step, search)
          .map(start => stepOutputAt(start, frames))
          .reduce((best, output) => output.attack > best.attack ? output : best));
      };

      const tone: NonNullable<Window['drumOutputStepTone']> = (step, frequency, search) => {
        if (firstAttack === undefined) return;
        const starts = windowStarts(step, search);
        if (starts.at(-1)! + length > blocks.length * size) return;
        return Math.max(...starts.map(start => stepToneAt(start, frequency)));
      };
      const duration = () => firstAttack === undefined ? 0 : (blocks.length * size - firstAttack) / sampleRate;
      const pcm: NonNullable<Window['outputPcm']> = (fromSeconds, durationSeconds) => {
        if (firstAttack === undefined) return;
        const from = firstAttack + Math.round(fromSeconds * sampleRate);
        const count = Math.round(durationSeconds * sampleRate);
        if (from + count > blocks.length * size) return;
        return Float32Array.from({ length: count }, (_, frame) => sampleAt(from + frame));
      };
      drumProbes.unshift({ hasOutput: () => firstAttack !== undefined, steps, tone, pcm, duration });
    }

    AudioNode.prototype.connect = function (
      this: AudioNode,
      destination: AudioNode | AudioParam,
      output = 0,
      input = 0,
    ) {
      if (destination instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        if (captureDrumOutput) captureDrums(this, destination, output);
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 8192;
        analyser.smoothingTimeConstant = 0;
        Reflect.apply(connect, this, [analyser, output]);
        outputs.push({
          analyser,
          spectrum: new Float32Array(analyser.frequencyBinCount),
          waveform: new Float32Array(analyser.fftSize),
        });
      }
      return Reflect.apply(connect, this, [
        destination, output, ...(destination instanceof AudioNode ? [input] : []),
      ]);
    } as typeof connect;
  }, captureDrumOutput);
}

export function outputPitch(page: Page, minimumLevel?: number) {
  return page.evaluate(minimumLevel => window.outputPitch!(minimumLevel), minimumLevel);
}

export async function expectPianoPitch(page: Page, frequency: number) {
  // The strongest partial can sit above the fundamental, and some notes have a weaker second partial.
  await expect.poll(() => page.evaluate(frequency => {
    const fundamental = window.outputLevelNear!(frequency);
    const harmonic = Math.max(window.outputLevelNear!(2 * frequency), window.outputLevelNear!(3 * frequency));
    return fundamental > -52 && harmonic > -60;
  }, frequency), { intervals: [16, 32], timeout: 1000 }).toBe(true);
}

export async function expectSilentOutput(page: Page, duration = 1350, action?: () => Promise<void>) {
  // Let the analyser's history clear before checking across several onsets.
  const minimumLevel = -88;
  await expect.poll(() => outputPitch(page, minimumLevel)).toBe(0);
  const listen = page.evaluate(async ({ threshold, duration }) => {
    const end = performance.now() + duration;
    while (performance.now() < end) {
      if (window.outputPitch!(threshold) > 0) return true;
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    return false;
  }, { threshold: minimumLevel, duration });
  const [heardSound] = await Promise.all([listen, action?.()]);
  expect(heardSound).toBe(false);
}

export async function drumOutputSteps(page: Page, from: number, count: number, windowMs?: number, search?: StepSearch) {
  const read = () => page.evaluate(
    ({ from, count, windowMs, search }) => window.drumOutputSteps?.(from, count, windowMs, search),
    { from, count, windowMs, search },
  );
  let steps: DrumStepOutput[] | undefined;
  await expect.poll(async () => {
    steps = await read();
    return steps?.length;
  }, { intervals: [20, 40] }).toBe(count);
  return steps!;
}

export async function drumOutputStepTone(page: Page, step: number, frequency: number, timeout?: number, search?: StepSearch) {
  let tone: number | undefined;
  await expect.poll(async () => {
    tone = await page.evaluate(
      ({ step, frequency, search }) => window.drumOutputStepTone?.(step, frequency, search),
      { step, frequency, search },
    );
    return tone;
  }, { intervals: [20, 40], timeout }).toBeDefined();
  return tone!;
}
