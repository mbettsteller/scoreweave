import { cMajorPitches } from './phrase';
import type { RhythmPitch } from './rhythm';

export function setupStaffPitchControls({
  scope,
  up,
  down,
  selectedPitch,
  movePitch,
}: {
  scope: HTMLElement;
  up: HTMLButtonElement;
  down: HTMLButtonElement;
  selectedPitch: () => RhythmPitch | undefined;
  movePitch: (pitch: RhythmPitch) => void;
}) {
  function adjacentPitch(direction: -1 | 1) {
    const token = selectedPitch()?.token;
    const position = cMajorPitches.findIndex(pitch => pitch.token === token);
    if (position >= 0) return cMajorPitches[position + direction];
  }

  function move(direction: -1 | 1) {
    const pitch = adjacentPitch(direction);
    if (pitch) movePitch(pitch);
  }

  up.addEventListener('click', () => move(1));
  down.addEventListener('click', () => move(-1));
  scope.addEventListener('keydown', event => {
    if (!selectedPitch() || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    move(event.key === 'ArrowUp' ? 1 : -1);
  });

  return () => {
    up.disabled = !adjacentPitch(1);
    down.disabled = !adjacentPitch(-1);
  };
}
