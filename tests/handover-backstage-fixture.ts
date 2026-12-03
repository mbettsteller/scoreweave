import { getAudioContext } from '@strudel/webaudio';
import { setupBackstage } from '../src/backstage';
import { drumMeasureDuration } from '../src/drum-loop';
import { introBeatDuration } from '../src/intro/handover-beat';
import { en } from '../src/locales/en';
import { createOutputClock } from '../src/output-clock';

const backstage = setupBackstage(en, 'en');
const activity = document.querySelector<HTMLButtonElement>('#backstage-open-code')!;
activity.textContent = 'Code';
activity.addEventListener('click', backstage.close);

const cutoffs: number[] = [];
const sourceStarts: number[] = [];
let immediateStops = 0;
let startTime = 0;
let resumeGate: Promise<void> | undefined;
let releaseResume: (() => void) | undefined;

const resumeContext = AudioContext.prototype.resume;
AudioContext.prototype.resume = function () {
  const gate = resumeGate;
  resumeGate = undefined;
  const resumed = resumeContext.call(this);
  return gate ? resumed.then(() => gate) : resumed;
};

const startBuffer = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, duration?: number) {
  sourceStarts.push(when);
  Reflect.apply(startBuffer, this, duration === undefined ? [when, offset] : [when, offset, duration]);
};

async function open(measuresElapsed: number) {
  const context = getAudioContext();
  await context.resume();
  startTime = context.currentTime - measuresElapsed * drumMeasureDuration;
  const tone = context.createOscillator();
  const level = context.createGain();
  tone.frequency.value = 880;
  level.gain.value = 0.3;
  tone.connect(level).connect(context.destination);
  tone.start();
  const endTime = startTime + introBeatDuration;
  function stopAt(time: number) {
    cutoffs.push(time);
    level.gain.setValueAtTime(0, time);
    tone.stop(time);
  }
  stopAt(endTime);
  backstage.open(true, {
    startTime,
    endTime,
    outputTime: createOutputClock(context),
    stopAt,
    stop() {
      immediateStops++;
      tone.stop();
      level.disconnect();
    },
  });
}

declare global {
  interface Window {
    handoverFixture: {
      timing: () => { startTime: number; cutoffs: number[]; sourceStarts: number[]; immediateStops: number; renderTime: number };
      holdNextResume: () => void;
      finishResume: () => void;
    };
  }
}
window.handoverFixture = {
  timing: () => ({ startTime, cutoffs, sourceStarts, immediateStops, renderTime: getAudioContext().currentTime }),
  holdNextResume: () => { resumeGate = new Promise(resolve => { releaseResume = resolve; }); },
  finishResume: () => { releaseResume!(); },
};
document.querySelector('#start-fixture')!.addEventListener('click', () => {
  void open(Number(new URL(location.href).searchParams.get('measures') ?? 0));
});
