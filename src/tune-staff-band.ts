import { evaluateStaffBandCode } from './staff-band/strudel';
import { drawStaffBand } from './staff-band/view';

interface TuneMelodyCode {
  melody: string;
  sound: string;
}

export function createTuneStaffBand(container: HTMLElement, options: Parameters<typeof drawStaffBand>[2]) {
  let band: ReturnType<typeof drawStaffBand> | undefined;
  let previous: TuneMelodyCode | undefined;

  function update({ melody, sound }: TuneMelodyCode, fromCycle?: number) {
    if (previous?.melody === melody) return;
    const [{ pattern }] = evaluateStaffBandCode(melody).bands;
    if (!band) {
      band = drawStaffBand(container, pattern, options);
    } else if (previous?.sound !== sound) {
      // Keep any score edit queued at its original audible cycle when the instrument changes.
      band.refreshPatterns(pattern, earlier => earlier.s(sound));
    } else {
      band.replacePattern(pattern, fromCycle);
    }
    previous = { melody, sound };
  }

  function follow(cycle?: number) {
    band?.follow(cycle);
  }

  function disconnect() {
    band?.disconnect();
    band = undefined;
    previous = undefined;
  }

  return { update, follow, disconnect };
}
