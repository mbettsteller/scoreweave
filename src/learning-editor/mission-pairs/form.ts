import type { MissionScore, PairMission } from '../mission-path';
import type { Text } from '@codemirror/state';
import { playedLineEvents, type PlayedEvent } from '../played-events';
import type { MissionDefinition } from './definition';

// Not appendLineChange from ../line-vocabulary: that module imports progress,
// which imports mission-path, which imports this file.
function appendLine(doc: Text, line: string) {
  return { from: doc.length, to: doc.length, insert: `${doc.line(doc.lines).length ? '\n' : ''}${line}` };
}

// Mission 11 (stack) and Mission 12 (.every). Both are checked by what plays.

// A part sounds in layers when one line plays a drum and a tone, or two
// tones of different sound or pitch, at the same time. Drums alone do not
// count: the example drums of Mission 3 already put a kick and hi-hats in one
// line. A line that the opening already played in layers does not count again.
function voice(event: PlayedEvent) {
  return event.drum ? 'drum' : `${event.sound}:${event.pitch ?? ''}`;
}

function layered(events: readonly PlayedEvent[]) {
  return events.some(a => events.some(b => voice(a) !== voice(b)
    && a.onset < b.onset + b.duration && b.onset < a.onset + a.duration));
}

function layeredSignatures({ events }: MissionScore) {
  return [...new Set(events.map(event => event.line))].map(line => events.filter(event => event.line === line))
    .filter(layered)
    .map(part => JSON.stringify(part.map(event => [Math.round(event.onset * 1e6), voice(event)]).sort()));
}

const stackSolution = '$: stack(note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("piano"), s("bd ~ sd ~"))';

// One cycle's attacks, relative to the cycle start.
function cycleSignature(events: readonly PlayedEvent[], cycle: number) {
  return JSON.stringify(events.filter(event => Math.floor(event.onset + 1e-9) === cycle).map(event =>
    [Math.round((event.onset - cycle) * 1e6), Math.round(event.duration * 1e6), event.sound, event.pitch]));
}

const everyCycles = 12;

// "Now and then": over several cycles the line has a usual cycle and a special
// one, and the usual cycle comes at least twice as often (every 3 cycles or
// less often). A line that swaps every other cycle (`<a b>`, `.every(2, ...)`)
// is an alternation, not a surprise; the Mission text names this rule.
function surprises(events: readonly PlayedEvent[]) {
  const counts = new Map<string, number>();
  for (let cycle = 0; cycle < everyCycles; cycle++) {
    const signature = cycleSignature(events, cycle);
    counts.set(signature, (counts.get(signature) ?? 0) + 1);
  }
  const sizes = [...counts.values()];
  return sizes.length > 1 && Math.max(...sizes) >= 2 * Math.min(...sizes);
}

const everySolution = '$: note("c4 e4 g4 a4").s("piano").every(4, x => x.rev())';

export const formMissions: Record<Extract<PairMission, 'stack' | 'every'>, MissionDefinition> = {
  stack: {
    check: (score, opening) => {
      const before = new Set(layeredSignatures(opening));
      return layeredSignatures(score).some(signature => !before.has(signature));
    },
    solution: doc => appendLine(doc, stackSolution),
  },
  every: {
    check: ({ result }) => result.patterns.some(line =>
      surprises(playedLineEvents(line, result.cps, everyCycles))),
    solution: doc => appendLine(doc, everySolution),
  },
};
