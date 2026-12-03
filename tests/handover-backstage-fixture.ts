import { getAudioContext } from '@strudel/webaudio';
import { setupBackstage } from '../src/backstage';
import { drumMeasureDuration } from '../src/drum-loop';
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
  backstage.open(true, {
    startTime,
    outputTime: createOutputClock(context),
    stopAt(time: number) {
      cutoffs.push(time);
      level.gain.setValueAtTime(0, time);
      tone.stop(time);
    },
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
      timing: () => { startTime: number; cutoffs: number[]; sourceStarts: number[]; immediateStops: number };
    };
  }
}
window.handoverFixture = {
  timing: () => ({ startTime, cutoffs, sourceStarts, immediateStops }),
};
document.querySelector('#start-fixture')!.addEventListener('click', () => {
  void open(Number(new URL(location.href).searchParams.get('measures') ?? 0));
});
