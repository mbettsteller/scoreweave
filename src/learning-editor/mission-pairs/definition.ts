import type { Text } from '@codemirror/state';
import type { LearningEvaluation } from '../../staff-band/strudel';
import type { TextChange } from '../line-vocabulary';
import type { MissionScore } from '../mission-path';

/**
 * One Mission after the first six. It is checked by what plays, never by the
 * source text, and its solution is what Skip inserts. Its learner-facing
 * texts (task, free task) live in the locale resources under
 * `learningEditor.missions`.
 */
export type MissionDefinition = {
  check(score: MissionScore, opening: MissionScore): boolean;
  solution(doc: Text, result: LearningEvaluation, score: MissionScore): TextChange | TextChange[];
};
