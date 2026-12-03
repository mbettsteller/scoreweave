import { evaluateLearningCode, learningCodeNeedsAsync, type LearningClock } from '../staff-band/strudel';
import { guardEvaluation } from './crash-guard';

const silentBindings = { samples: () => undefined, aliasBank: () => undefined };

export function evaluateLearningDraft(source: string, clock?: LearningClock) {
  // Draft checks run synchronously. The editor will evaluate async code through its routed playback path.
  if (learningCodeNeedsAsync(source)) return;
  return guardEvaluation(() => evaluateLearningCode(source, silentBindings, clock));
}
