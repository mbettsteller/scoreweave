// The Intro as data: sections counted in measures. No DOM and no audio.
// A position is the number of measures played since Go (fractional).

export const introTempo = 'setcpm(112/4)';
const separator = '\n\n';

export type IntroLabel = 'melody';
export type IntroSectionId = 'melody';

type IntroSection = {
  id: IntroSectionId;
  label: IntroLabel;
  // The line the Intro types. Identical in every language.
  line: string;
  // Measures the line takes to type. It is evaluated when whole.
  typingMeasures: number;
  // Measures the music then plays on before the next section (or the end).
  holdMeasures: number;
};

export const introSections: readonly IntroSection[] = [
  {
    id: 'melody',
    label: 'melody',
    line: '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()',
    typingMeasures: 3,
    holdMeasures: 4,
  },
];

type Timed = IntroSection & { start: number; typed: number; joins: number; end: number };

const timeline: readonly Timed[] = introSections.reduce<Timed[]>((placed, section) => {
  const start = placed.at(-1)?.end ?? 0;
  const typed = start + section.typingMeasures;
  // A complete line joins the music on the next measure boundary.
  return [...placed, { ...section, start, typed, joins: Math.floor(typed) + 1, end: typed + section.holdMeasures }];
}, []);

export const introLength = timeline.at(-1)?.end ?? 0;

export function sectionStart(id: string) {
  return timeline.find(section => section.id === id)?.start;
}

export type IntroState = {
  measure: number;
  // The code shown at this position.
  code: string;
  // Sections whose line is whole, in order. The view evaluates when this grows.
  complete: readonly IntroSectionId[];
  // The code of the whole lines only. Never a half-typed line, so it always evaluates.
  playable: string;
  // The section playing now and how many letters of its line are typed.
  current?: { section: IntroSectionId; label: IntroLabel; typed: number; total: number };
  finished: boolean;
};

export function introState(position: number, options: { instant?: boolean } = {}): IntroState {
  let code = introTempo;
  let playable = introTempo;
  const complete: IntroSectionId[] = [];
  let current: IntroState['current'];
  for (const section of timeline) {
    if (position < section.start) break;
    const text = separator + section.line;
    // With reduced motion a line appears whole when its section begins.
    const progress = options.instant || position >= section.typed ? 1
      : Math.max(0, (position - section.start) / section.typingMeasures);
    const typed = Math.min(text.length, Math.floor(progress * text.length));
    code += text.slice(0, typed);
    if (typed === text.length) {
      complete.push(section.id);
      playable += text;
    }
    if (position < section.end) current = { section: section.id, label: section.label, typed, total: text.length };
  }
  return { measure: Math.floor(position), code, playable, complete, current, finished: position >= introLength };
}

export type BoundaryAction =
  | { action: 'join'; measure: number; section: IntroSectionId }
  | { action: 'end'; measure: number };

// What happens on the next measure boundary after this position.
export function nextBoundary(position: number): BoundaryAction | undefined {
  const actions: BoundaryAction[] = [
    ...timeline.map(section => ({ action: 'join' as const, measure: section.joins, section: section.id })),
    { action: 'end', measure: Math.ceil(introLength) },
  ];
  return actions.find(({ measure }) => measure > position);
}
