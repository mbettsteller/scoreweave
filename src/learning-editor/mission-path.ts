import type { LearningEvaluation } from '../staff-band/strudel';
import { playedEvents, type PlayedEvent } from './played-events';

export const missions = ['pitch', 'sound', 'drums', 'hats', 'reverb', 'bass'] as const;
export type Mission = typeof missions[number];
export type MissionProgress = { done: readonly Mission[]; hatGoal?: number };

export function nextMission(done: readonly Mission[]) {
  return missions.find(mission => !done.includes(mission));
}

export function missionScore(result: LearningEvaluation) {
  const events = playedEvents(result);
  const pitched = events.filter((event): event is PlayedEvent & { pitch: number } => event.pitch !== undefined);
  const lines = [...new Set(pitched.map(({ line }) => line))].sort((a, b) => a - b);
  const lead = result.bands[0]?.line
    ?? lines.find(line => pitched.some(event => event.line === line && event.pitch >= 48)) ?? lines[0];
  return { events, pitched, lead, melody: pitched.filter(event => event.line === lead) };
}

export type MissionScore = ReturnType<typeof missionScore>;

function pitchChanged(melody: MissionScore['melody'], opening: MissionScore['melody']) {
  // The same notes in the same order can cover a different number of
  // cycles after a tempo edit. A rest at an attack is a deletion.
  const samePitch = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  if (!opening.length || melody.every(({ pitch }, index) => samePitch(pitch, opening[index % opening.length].pitch))) return false;
  return melody.some(event => opening.some(original => original.onset === event.onset && !samePitch(original.pitch, event.pitch)));
}

export function hatAttacks(score: MissionScore) {
  return new Set(score.events.filter(event => event.sound === 'hh').map(event => event.onset)).size;
}

function hatGoal(score: MissionScore) {
  const attacks = hatAttacks(score);
  // With no baseline, use the example's eight attacks per cycle. A learner
  // who opens the task with sixteenths (or faster) has already done it.
  return attacks >= 32 ? attacks : (attacks || 16) * 2;
}

export function meetsMission(mission: Mission, score: MissionScore, opening: MissionScore, goal?: number) {
  if (mission === 'pitch') return pitchChanged(score.melody, opening.melody);
  if (mission === 'sound') return score.melody.some(event => event.sound !== 'marimba');
  if (mission === 'drums') return score.melody.length > 0 && score.events.some(event => event.drum && event.line !== score.lead);
  if (mission === 'hats') return hatAttacks(score) === goal;
  if (mission === 'reverb') return score.melody.some(({ value: { room } }) =>
    typeof room === 'number' && Number.isFinite(room) && room > 0);
  const high = new Set(score.pitched.filter(event => event.pitch >= 48).map(event => event.line));
  return score.melody.length > 0 && score.pitched.some(event => event.line !== score.lead && !high.has(event.line));
}

export function checkMissionPath(
  active: Mission,
  progress: MissionProgress,
  score: MissionScore,
  opening: MissionScore,
) {
  let current: Mission | undefined = active;
  let updated = progress;
  while (current && !updated.done.includes(current)) {
    if (current === 'hats' && updated.hatGoal === undefined) updated = { ...updated, hatGoal: hatGoal(score) };
    if (!meetsMission(current, score, opening, updated.hatGoal)) break;
    const done = [...updated.done, current];
    updated = { ...updated, done };
    current = nextMission(done);
  }
  return { active: current, progress: updated };
}
