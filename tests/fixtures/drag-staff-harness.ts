import '../../src/loom.css';
import { de } from '../../src/locales/de';
import { en } from '../../src/locales/en';
import { evaluateLearningCode } from '../../src/staff-band/strudel';
import { drawStaffBand } from '../../src/staff-band/view';

declare global {
  interface Window {
    dragStaffHarness: { follow: (cycle?: number) => void; enable: () => void };
  }
}

function evaluate(source: string) {
  const result = evaluateLearningCode(source);
  if (!result.ok) throw new Error(result.error.raw);
  return { source, pattern: result.bands[0].pattern, locations: result.locations };
}

const container = document.querySelector<HTMLElement>('#band')!;
const displayedSource = document.querySelector<HTMLElement>('#source')!;
const language = document.documentElement.lang;
const copy = language.startsWith('de') ? de : en;
let current = evaluate(displayedSource.textContent!);
let position = 0;
const band = drawStaffBand(container, current.pattern, {
  measureCount: 1,
  language,
  labels: copy.staffBand,
});

function enable() {
  band.setNoteDrag({
    getSource: () => current,
    noteLabel: copy.tune.beat,
    onChange(source) {
      current = evaluate(source);
      displayedSource.textContent = current.source;
      band.replacePattern(current.pattern, Math.floor(position) + 1);
    },
  });
}

window.dragStaffHarness = {
  enable,
  follow(cycle) {
    position = cycle ?? 0;
    band.follow(cycle);
  },
};

if (!new URLSearchParams(location.search).has('scrolling')) enable();
