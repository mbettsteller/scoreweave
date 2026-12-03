import {
  introLength as melodyLength,
  introSections as melodySections,
  introState as melodyState,
  introTempo,
  nextBoundary as melodyBoundary,
  sectionStart as melodyStart,
  type IntroLabel as MelodyLabel,
  type IntroSectionId as MelodySection,
} from './script';

export { introTempo };

type LaterSection = 'drum' | 'bass' | 'join-in' | 'growth' | 'fade';
export type IntroSectionId = MelodySection | LaterSection | 'hand-over';
export type IntroLabel = MelodyLabel | 'drum' | 'bass' | 'effect';
type Revision = MelodySection | 'drum' | 'bass' | 'room' | 'hi-hats';

type Edit = {
  revision: Revision;
  label: IntroLabel;
  offset: number;
  measures: number;
  text: string;
  write: (code: string, typed: string) => string;
};

type Section = {
  id: LaterSection;
  measures: number;
  onStart?: 'join-in' | 'fade';
  edits?: readonly Edit[];
};

function appendLine(code: string, typed: string) {
  return code + typed;
}

const sections: readonly Section[] = [
  {
    id: 'drum', measures: 7,
    edits: [{
      revision: 'drum', label: 'drum', offset: 0, measures: 3,
      text: '\n\n$: s("bd ~ sd ~, hh*8")', write: appendLine,
    }],
  },
  {
    id: 'bass', measures: 7,
    edits: [{
      revision: 'bass', label: 'bass', offset: 0, measures: 3,
      text: '\n\n$: note("c2 ~ g2 ~").s("bass")', write: appendLine,
    }],
  },
  { id: 'join-in', measures: 7, onStart: 'join-in' },
  {
    id: 'growth', measures: 9,
    edits: [
      {
        revision: 'room', label: 'effect', offset: 0, measures: 2, text: '.room(0.5)',
        write: (code, typed) => code.replace('._staff()', () => `${typed}._staff()`),
      },
      {
        revision: 'hi-hats', label: 'drum', offset: 4, measures: 1, text: '16',
        write: (code, typed) => code.replace('hh*8', () => `hh*${typed}`),
      },
    ],
  },
  { id: 'fade', measures: 2, onStart: 'fade' },
];

type TimedSection = Section & { start: number; end: number };

const timeline = sections.reduce<TimedSection[]>((placed, section) => {
  const start = placed.at(-1)?.end ?? melodyLength;
  placed.push({ ...section, start, end: start + section.measures });
  return placed;
}, []);
const fade = timeline.at(-1)!;
export const introLength = fade.end;

export function sectionStart(id: string) {
  if (id === 'hand-over') return introLength;
  return melodyStart(id) ?? timeline.find(section => section.id === id)?.start;
}

export type IntroState = {
  measure: number;
  section: IntroSectionId;
  code: string;
  // Only fully typed revisions can be evaluated. Reduced motion changes display timing.
  playable: string;
  complete: readonly Revision[];
  current?: { section: IntroSectionId; label: IntroLabel; typed: number; total: number };
  // Level of the melody and bass. The drum line keeps its normal level.
  fadeLevel: number;
  finished: boolean;
};

type IntroOptions = {
  instant?: boolean;
  // A complete melody line after the learner changes a note during join-in.
  melodyLine?: string;
};

// Positions are zero-based measures since Go. Fractional positions show typing
// and fade progress between boundaries.
export function introState(position: number, { instant = false, melodyLine }: IntroOptions = {}): IntroState {
  const base = melodyState(position);
  if (position < melodyLength) {
    const display = instant ? melodyState(position, { instant }) : base;
    return { ...base, code: display.code, current: display.current, section: 'melody', fadeLevel: 1 };
  }

  let playable = melodyLine === undefined ? base.playable : base.playable.replace(melodySections[0].line, () => melodyLine);
  let code = playable;
  const complete: Revision[] = [...base.complete];
  let section: IntroSectionId = 'hand-over';
  let current: IntroState['current'];

  for (const phase of timeline) {
    if (position < phase.start) break;
    const active = position < phase.end;
    if (active) section = phase.id;

    for (const edit of phase.edits ?? []) {
      const elapsed = position - phase.start - edit.offset;
      if (elapsed < 0) break;
      const total = edit.text.length;
      const progress = Math.min(1, elapsed / edit.measures);
      const typed = instant ? total : Math.floor(progress * total);
      if (typed > 0) code = edit.write(code, edit.text.slice(0, typed));
      if (progress === 1) {
        playable = edit.write(playable, edit.text);
        complete.push(edit.revision);
      }
      if (active) current = { section: phase.id, label: edit.label, typed, total };
    }
  }

  return {
    measure: base.measure, section, code, playable, complete, current,
    fadeLevel: Math.max(0, Math.min(1, (introLength - position) / fade.measures)),
    finished: position >= introLength,
  };
}

export type BoundaryAction =
  | { action: 'join'; measure: number; section: IntroSectionId; revision: Revision }
  | { action: 'join-in' | 'fade' | 'hand-over'; measure: number };

const laterActions: BoundaryAction[] = timeline.flatMap<BoundaryAction>(phase => [
  ...(phase.onStart ? [{ action: phase.onStart, measure: phase.start }] : []),
  ...(phase.edits ?? []).map(edit => ({
    action: 'join' as const, measure: phase.start + edit.offset + edit.measures + 1,
    section: phase.id, revision: edit.revision,
  })),
]);
laterActions.push({ action: 'hand-over', measure: introLength });

// Return the first scheduled action strictly after this position.
export function nextBoundary(position: number): BoundaryAction | undefined {
  const first = melodyBoundary(position);
  if (first?.action === 'join') return { ...first, revision: 'melody' };
  return laterActions.find(({ measure }) => measure > position);
}
