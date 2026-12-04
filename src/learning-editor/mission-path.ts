import type { LearningEvaluation } from '../staff-band/strudel';
import { lowestMelodyPitch, playedEvents, type PlayedEvent } from './played-events';

import { pairMissions } from './mission-pairs';

export const firstMissions = ['pitch', 'sound', 'drums', 'hats', 'reverb', 'bass'] as const;
// Missions 7-12. Each has a definition in ./mission-pairs and a free task after it.
export const pairMissionIds = ['euclid', 'rests', 'alternate', 'speed', 'stack', 'every'] as const;
export const missions = [...firstMissions, ...pairMissionIds] as const;
export type FirstMission = typeof firstMissions[number];
export type PairMission = typeof pairMissionIds[number];
export type Mission = typeof missions[number];

export function hasFreeTask(mission: Mission): mission is PairMission {
  return (pairMissionIds as readonly Mission[]).includes(mission);
}
export type MissionProgress = { done: readonly Mission[]; hatGoal?: number };

export function nextMission(done: readonly Mission[]) {
  return missions.find(mission => !done.includes(mission));
}

export function missionScore(result: LearningEvaluation) {
  const events = playedEvents(result);
  const pitched = events.filter((event): event is PlayedEvent & { pitch: number } => event.pitch !== undefined);
  const lines = [...new Set(pitched.map(({ line }) => line))].sort((a, b) => a - b);
  const lead = result.bands[0]?.line
    ?? lines.find(line => pitched.some(event => event.line === line && event.pitch >= lowestMelodyPitch)) ?? lines[0];
  // `result` lets a Mission look further than the two cycles in `events`.
  return { events, pitched, lead, melody: pitched.filter(event => event.line === lead), result };
}

export type MissionScore = ReturnType<typeof missionScore>;

function pitchChanged(melody: MissionScore['melody'], opening: MissionScore['melody']) {
  const [first] = melody;
  if (!first || !opening.length) return false;

  // The same melody can run faster or start at another phase of its phrase.
  const tolerance = 1e-6;
  function matchesOpening(positions: number[]) {
    return opening.some((_, phase) => positions.every((position, index) => {
      const step = Math.round(position);
      if (Math.abs(position - step) >= tolerance || !Number.isFinite(step)) return false;
      const original = opening[(phase + step) % opening.length];
      return Math.abs(melody[index].pitch - original.pitch) < tolerance;
    }));
  }
  if (matchesOpening(melody.map((_, index) => index))) return false;

  // Normalize attack gaps to the new beat length so removing pitches with
  // rests also preserves the original notes that are still sounding.
  return !matchesOpening(melody.map(({ onset }) => (onset - first.onset) / first.duration));
}

export function hatAttacks(score: MissionScore) {
  return new Set(score.events.filter(event => event.drumName === 'hh').map(event => event.onset)).size;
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
  if (hasFreeTask(mission)) return pairMissions[mission].check(score, opening);
  if (mission === 'reverb') return score.melody.some(({ value: { room } }) =>
    typeof room === 'number' && Number.isFinite(room) && room > 0);
  const high = new Set(score.pitched.filter(event => event.pitch >= lowestMelodyPitch).map(event => event.line));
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
