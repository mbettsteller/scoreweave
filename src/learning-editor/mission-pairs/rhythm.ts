import type { Text } from '@codemirror/state';
import type { MissionScore, PairMission } from '../mission-path';
import type { MissionDefinition } from './definition';

const tolerance = 1e-6;

// Not line-vocabulary's appendLineChange: importing it would close an import cycle through mission-path.
function appendLine(doc: Text, line: string) {
  return { from: doc.length, to: doc.length, insert: `${doc.line(doc.lines).length ? '\n' : ''}${line}` };
}

/** The step grid (up to 16 steps) on which every onset of a cycle sits, or undefined. */
function stepGrid(onsets: number[]) {
  for (let steps = 2; steps <= 16; steps++) {
    if (onsets.every(onset => Math.abs(onset * steps - Math.round(onset * steps)) < tolerance)) return steps;
  }
}

/** Whether the onsets of one cycle are an uneven Euclidean rhythm, in any rotation. */
export function isEuclidean(onsets: number[]) {
  const hits = onsets.length;
  const steps = stepGrid(onsets);
  if (hits < 3 || !steps || hits >= steps || steps % hits === 0) return false;
  const played = new Set(onsets.map(onset => Math.round(onset * steps) % steps));
  if (played.size !== hits) return false;
  const base = Array.from({ length: hits }, (_, index) => Math.floor(index * steps / hits));
  for (let turn = 0; turn < steps; turn++) {
    for (const mirror of [false, true]) {
      const shape = base.map(step => ((mirror ? -step : step) + turn + steps * 2) % steps);
      if (shape.every(step => played.has(step))) return true;
    }
  }
  return false;
}

/** Per drum line, its drum and the onsets of its first cycle. */
function drumLines(score: MissionScore) {
  const lines = new Map<string, { drum: string; onsets: number[] }>();
  for (const { line, onset, drumName } of score.events) {
    if (!drumName || onset < 0 || onset >= 1 - tolerance) continue;
    const key = `${line}:${drumName}`;
    const entry = lines.get(key) ?? { drum: drumName, onsets: [] };
    entry.onsets.push(Math.round(onset * 1e6) / 1e6);
    lines.set(key, entry);
  }
  return [...lines.values()].map(({ drum, onsets }) => {
    const unique = [...new Set(onsets)].sort((a, b) => a - b);
    return { onsets: unique, id: `${drum}:${unique.join()}` };
  });
}

function euclideanIds(score: MissionScore) {
  return new Set(drumLines(score).filter(({ onsets }) => isEuclidean(onsets)).map(({ id }) => id));
}

// A Euclidean drum line that the opening already played (a kept loop) does not count.
function euclidCheck(score: MissionScore, opening: MissionScore) {
  const before = euclideanIds(opening);
  return [...euclideanIds(score)].some(id => !before.has(id));
}

// Skip adds a Euclidean line of a drum that has none yet, so it also passes on a kept loop.
const euclidSolutions = [['bd', 'bd(3,8)'], ['hh', 'hh(5,8)'], ['cp', 'cp(3,8)'], ['sd', 'sd(5,8)']];
function euclidSolution(doc: Text, _result: unknown, score: MissionScore) {
  const used = [...euclideanIds(score)].map(id => id.split(':')[0]);
  const [, pattern] = euclidSolutions.find(([drum]) => !used.includes(drum)) ?? euclidSolutions[0];
  return appendLine(doc, `$: s("${pattern}")`);
}

/** Time of the first cycle in which the notes of the pitched lines are silent. */
export function restedTime(score: MissionScore) {
  const lines = new Map<number, [number, number][]>();
  for (const { line, onset, duration, pitch } of score.events) {
    if (pitch === undefined || onset >= 1 - tolerance) continue;
    lines.set(line, [...(lines.get(line) ?? []), [onset, Math.min(1, onset + duration)]]);
  }
  let rest = 0;
  for (const spans of lines.values()) {
    let covered = 0;
    let end = 0;
    for (const [from, to] of spans.sort((a, b) => a[0] - b[0])) {
      covered += Math.max(0, to - Math.max(from, end));
      end = Math.max(end, to);
    }
    rest += 1 - covered;
  }
  return rest;
}

export const rhythmMissions: Record<Extract<PairMission, 'euclid' | 'rests'>, MissionDefinition> = {
  euclid: {
    check: euclidCheck,
    solution: euclidSolution,
  },
  rests: {
    // The start melody has no silence; more silence in a pitched line than at the start counts.
    check: (score, opening) => restedTime(score) > restedTime(opening) + tolerance,
    solution: doc => appendLine(doc, '$: note("g3 ~ c4 ~ e4 ~ c4 ~").s("marimba")'),
  },
};
