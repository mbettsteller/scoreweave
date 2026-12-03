import { getAudioContext } from '@strudel/webaudio';
import captureModuleUrl from './voice-capture.worklet.js?url&no-inline';
import { prepareVoiceSound } from './voice-sound';

let captureModule: Promise<void> | undefined;

export type MicrophoneProblem = 'unsupported' | 'denied' | 'missing' | 'busy' | 'failed' | 'timeout' | 'silent' | 'other';

export class MicrophoneUnavailableError extends Error {
  readonly problem: MicrophoneProblem;

  constructor(problem: MicrophoneProblem = 'other', cause?: unknown) {
    super('Microphone access failed', { cause });
    this.problem = problem;
  }
}

// The learner may need a while to read the permission prompt, but never forever.
const openingTimeout = 60_000;
// The worklet reports after two seconds of audio. A suspended context never reports.
const captureStallTimeout = 6_000;

function refusalProblem(error: unknown): MicrophoneProblem {
  switch (error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError': return 'denied';
    case 'NotFoundError': return 'missing';
    case 'NotReadableError':
    case 'AbortError': return 'busy';
    default: return 'other';
  }
}

function withTimeout<T>(promise: Promise<T>, signal: AbortSignal, milliseconds: number, onLate?: (late: T) => void) {
  return new Promise<T>((resolve, reject) => {
    let late = false;
    const timer = window.setTimeout(() => {
      late = true;
      reject(new MicrophoneUnavailableError('timeout'));
    }, milliseconds);
    promise.then(
      value => {
        if (late) onLate?.(value);
        else resolve(value);
      },
      error => {
        if (!late) reject(error);
      },
    ).finally(() => window.clearTimeout(timer));
    signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
  });
}

export async function recordVoiceSound(signal: AbortSignal, started: () => void) {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices?.getUserMedia) throw new MicrophoneUnavailableError('unsupported');

  const context = getAudioContext();
  if (!context.audioWorklet || typeof AudioWorkletNode === 'undefined') {
    throw new MicrophoneUnavailableError('unsupported');
  }
  const stopStream = (stream: MediaStream) => {
    for (const track of stream.getTracks()) track.stop();
  };
  captureModule ??= context.audioWorklet.addModule(captureModuleUrl).catch(error => {
    captureModule = undefined;
    throw error;
  });
  const stream = await withTimeout((async () => {
    try {
      await Promise.all([context.resume(), captureModule]);
    } catch (error) {
      throw new MicrophoneUnavailableError('failed', error);
    }
    signal.throwIfAborted();
    return mediaDevices.getUserMedia({ audio: true }).catch(error => {
      throw new MicrophoneUnavailableError(refusalProblem(error), error);
    });
  })(), signal, openingTimeout, stopStream);

  let samples: Float32Array<ArrayBuffer>;
  try {
    signal.throwIfAborted();
    const source = context.createMediaStreamSource(stream);
    let stall: number | undefined;
    const capture = new AudioWorkletNode(context, 'voice-capture', {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    });

    try {
      samples = await new Promise<Float32Array<ArrayBuffer>>((resolve, reject) => {
        capture.port.onmessage = ({ data }) => resolve(data);
        capture.onprocessorerror = event => reject(new MicrophoneUnavailableError('failed', event));
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        source.connect(capture);
        started();
        stall = window.setTimeout(() => reject(new MicrophoneUnavailableError('failed')), captureStallTimeout);
      });
    } finally {
      window.clearTimeout(stall);
      source.disconnect();
      capture.port.close();
    }
  } finally {
    stopStream(stream);
  }
  if (!samples.some(sample => sample !== 0)) throw new MicrophoneUnavailableError('silent');
  return prepareVoiceSound(samples, context.sampleRate);
}
