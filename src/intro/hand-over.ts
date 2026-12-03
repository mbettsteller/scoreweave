import type { setupBackstage } from '../backstage';
import type { ContinuedPlayback } from '../learning-editor/player';

export type BackstageOpening = Pick<ReturnType<typeof setupBackstage>, 'open' | 'focusFirstControl'>;

/**
 * The caller leaves continued playback running so Backstage can take ownership of it.
 */
export function handOverToBackstage(
  playback: ContinuedPlayback | undefined,
  closeIntroView: () => void,
  backstage: BackstageOpening,
) {
  closeIntroView();
  backstage.open(false, playback);
  backstage.focusFirstControl();
}
