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

function euclidCheck(score: MissionScore) {
  const lines = new Map<string, number[]>();
  for (const { line, onset, drumName } of score.events) {
    if (!drumName || onset < 0 || onset >= 1 - tolerance) continue;
    const key = `${line}:${drumName}`;
    lines.set(key, [...(lines.get(key) ?? []), onset]);
  }
  return [...lines.values()].some(onsets => isEuclidean([...new Set(onsets.map(onset => Math.round(onset * 1e6) / 1e6))]));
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
    check: score => euclidCheck(score),
    solution: doc => appendLine(doc, '$: s("bd(3,8)")'),
  },
  rests: {
    // The start melody has no silence; more silence in a pitched line than at the start counts.
    check: (score, opening) => restedTime(score) > restedTime(opening) + tolerance,
    solution: doc => appendLine(doc, '$: note("g3 ~ c4 ~ e4 ~ c4 ~").s("marimba")'),
  },
};
