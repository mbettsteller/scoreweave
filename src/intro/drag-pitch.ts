import { writtenPitchToken, type WrittenPitch } from '../naming';
import { cMajorPitches } from '../phrase';
import type { RhythmPitch } from '../rhythm';

export { pitchName as dragPitchName } from '../naming';

/** The vertical offset is current Y minus starting Y. A step is one line-to-space interval. */
export function snapDraggedPitch(start: WrittenPitch, verticalOffset: number, stepHeight: number): RhythmPitch | undefined {
  if (!Number.isFinite(verticalOffset) || !Number.isFinite(stepHeight) || stepHeight <= 0) return;

  const startToken = writtenPitchToken(start);
  const position = cMajorPitches.findIndex(pitch => pitch.token === startToken);
  if (position < 0) return;

  const steps = Math.round(Math.abs(verticalOffset) / stepHeight);
  const destination = position - Math.sign(verticalOffset) * steps;
  return cMajorPitches[Math.max(0, Math.min(destination, cMajorPitches.length - 1))];
}
