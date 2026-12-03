import type { setupBackstage } from '../backstage';
import { createOutputClock } from '../output-clock';
import type { RunningIntroBeat } from './handover-beat';

type IntroDrumPlayback = Pick<RunningIntroBeat, 'startTime' | 'stopAt' | 'stop'> & {
  context: Parameters<typeof createOutputClock>[0];
};

export type BackstageOpening = Pick<ReturnType<typeof setupBackstage>, 'open' | 'focusFirstControl'>;

/**
 * Call on the audible handover measure while the Intro player is still running its drum line.
 * closeIntroView releases the view alone. Backstage takes ownership of stopping the player.
 */
export function handOverToBackstage(
  playback: IntroDrumPlayback,
  closeIntroView: () => void,
  backstage: BackstageOpening,
) {
  const beat: RunningIntroBeat = {
    startTime: playback.startTime,
    outputTime: createOutputClock(playback.context),
    stopAt: time => playback.stopAt(time),
    stop: () => playback.stop(),
  };
  closeIntroView();
  backstage.open(false, beat);
  backstage.focusFirstControl();
}
