import { drumLoopCode } from '../drum-loop';
import { listKeptDrumLoops } from '../drum-storage';
import { tuneCode } from '../tune-code';
import { listKeptTunes } from '../tune-storage';
import { appendCode } from './append-code';
import { startCode } from './progress';

/** Code lines from the learner's latest kept Tune and Drum Loop, when there are any. */
export type OwnStart = { tune?: string; drums?: string };

/**
 * Reads what a Mission could start from. Storage that cannot be read counts as no own material,
 * so the example start stays the only choice.
 */
export async function loadOwnStart(): Promise<OwnStart> {
  const [tunes, loops] = await Promise.all([
    listKeptTunes().catch(() => []),
    listKeptDrumLoops().catch(() => []),
  ]);
  const tune = tunes.reduce<(typeof tunes)[number] | undefined>((latest, entry) => !latest || entry.id > latest.id ? entry : latest, undefined);
  const loop = loops.reduce<(typeof loops)[number] | undefined>((latest, entry) => !latest || entry.id > latest.id ? entry : latest, undefined);
  return {
    tune: tune && tuneCode(tune.tune, { name: 'marimba' }).melody,
    drums: loop && drumLoopCode(loop.lines),
  };
}

/**
 * The code after starting from own lines. Learner code is only added to: the one exception is the
 * untouched example, which has nothing of the learner in it and makes room for the own material.
 */
export function startFromOwn(current: string, lines: string) {
  return current.trim() === startCode.trim() ? appendCode(startCode.split('\n\n')[0], lines) : appendCode(current, lines);
}
