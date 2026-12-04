import { missions, type MissionProgress } from './mission-path';

const codeKey = 'scoreweave.learning-editor.code';

export const startCode = 'setcpm(112/4)\n\n$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';

export function loadEditorCode() {
  try {
    return localStorage.getItem(codeKey) ?? startCode;
  } catch {
    return startCode;
  }
}

export function saveEditorCode(source: string) {
  try {
    localStorage.setItem(codeKey, source);
  } catch {
    // The editor remains usable when device storage is unavailable.
  }
}

const missionKey = 'scoreweave.learning-editor.missions';

export function loadMissionProgress(): MissionProgress {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(missionKey) ?? 'null');
    if (typeof saved === 'object' && saved !== null && 'done' in saved && Array.isArray(saved.done)) {
      const completed: unknown[] = saved.done;
      const hatGoal = 'hatGoal' in saved ? saved.hatGoal : undefined;
      return {
        done: missions.filter(mission => completed.includes(mission)),
        hatGoal: typeof hatGoal === 'number' && Number.isSafeInteger(hatGoal) && hatGoal > 0 ? hatGoal : undefined,
      };
    }
  } catch {
    // Unavailable storage or an invalid saved value starts a fresh path.
  }
  return { done: [] };
}

export function saveMissionProgress(progress: MissionProgress) {
  try {
    localStorage.setItem(missionKey, JSON.stringify(progress));
  } catch {
    // The path remains usable when device storage is unavailable.
  }
}

const startKey = 'scoreweave.learning-editor.mission-start';

/** The code the Missions were started from. Checks compare against it, so it outlives a reload. */
export function loadMissionStart() {
  try {
    return localStorage.getItem(startKey) ?? undefined;
  } catch {
    return undefined;
  }
}

export function saveMissionStart(source: string | undefined) {
  try {
    if (source === undefined) localStorage.removeItem(startKey);
    else localStorage.setItem(startKey, source);
  } catch {
    // The path remains usable when device storage is unavailable.
  }
}

export function clearEditorProgress() {
  try {
    localStorage.removeItem(startKey);
    localStorage.removeItem(codeKey);
    localStorage.removeItem(missionKey);
  } catch {
    // A fresh editor can still open without device storage.
  }
}
