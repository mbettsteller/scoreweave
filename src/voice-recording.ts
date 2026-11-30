import { getAudioContext } from '@strudel/webaudio';
import captureModuleUrl from './voice-capture.worklet.js?url&no-inline';
import { prepareVoiceSound } from './voice-sound';

let captureModule: Promise<void> | undefined;

export class MicrophoneUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('Microphone access failed', { cause });
  }
}

export async function recordVoiceSound(signal: AbortSignal, started: () => void) {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices?.getUserMedia) throw new MicrophoneUnavailableError();

  const context = getAudioContext();
  captureModule ??= context.audioWorklet.addModule(captureModuleUrl).catch(error => {
    captureModule = undefined;
    throw error;
  });
  await Promise.all([context.resume(), captureModule]);
  signal.throwIfAborted();
  const stream = await mediaDevices.getUserMedia({ audio: true }).catch(error => {
    throw new MicrophoneUnavailableError(error);
  });

  let samples: Float32Array<ArrayBuffer>;
  try {
    signal.throwIfAborted();
    const source = context.createMediaStreamSource(stream);
    const capture = new AudioWorkletNode(context, 'voice-capture', {
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
    });

    try {
      samples = await new Promise<Float32Array<ArrayBuffer>>((resolve, reject) => {
        capture.port.onmessage = ({ data }) => resolve(data);
        capture.onprocessorerror = reject;
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        source.connect(capture);
        started();
      });
    } finally {
      source.disconnect();
      capture.port.close();
    }
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
  return prepareVoiceSound(samples, context.sampleRate);
}
