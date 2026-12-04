import type { PairMission } from '../mission-path';
import type { MissionDefinition } from './definition';

// Placeholder: replace the check and the solution of these two Missions.
// Keep all code for this pair in this file.
const pending: MissionDefinition = {
  check: () => false,
  solution: () => ({ from: 0, to: 0, insert: '' }),
};

export const rhythmMissions: Record<Extract<PairMission, 'euclid' | 'rests'>, MissionDefinition> = {
  euclid: pending,
  rests: pending,
};
