import type { PairMission } from '../mission-path';
import { alternationMissions } from './alternation';
import type { MissionDefinition } from './definition';
import { formMissions } from './form';
import { rhythmMissions } from './rhythm';

// Extension point: each Mission pair owns one file; this list only combines them.
export const pairMissions: Record<PairMission, MissionDefinition> = {
  ...rhythmMissions,
  ...alternationMissions,
  ...formMissions,
};
