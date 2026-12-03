const tabKey = 'scoreweave.learning-editor.tab';
const markPrefix = 'scoreweave.learning-editor.evaluating.';
let markKey: string | undefined;
let evaluating = false;

function tabMarkKey() {
  if (markKey) return markKey;
  // A new window with an opener can inherit a copy of the opener's session storage.
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  let tab = window.opener && navigation?.type === 'navigate' ? null : sessionStorage.getItem(tabKey);
  if (!tab) {
    tab = crypto.getRandomValues(new Uint32Array(2)).join('-');
    sessionStorage.setItem(tabKey, tab);
  }
  return markKey = markPrefix + tab;
}

export function interruptedEvaluation() {
  try {
    return !evaluating && localStorage.getItem(tabMarkKey()) !== null;
  } catch {
    return false;
  }
}

export function clearInterruptedEvaluation() {
  try {
    localStorage.removeItem(tabMarkKey());
  } catch {
    // Evaluation still works without device storage.
  }
}

function startEvaluation() {
  evaluating = true;
  try {
    localStorage.setItem(tabMarkKey(), 'evaluating');
  } catch {
    // Evaluation still works without device storage.
  }
}

function finishEvaluation() {
  evaluating = false;
  clearInterruptedEvaluation();
}

export function guardEvaluation<Result>(evaluate: () => Result): Result {
  if (evaluating) return evaluate();
  startEvaluation();
  try {
    return evaluate();
  } finally {
    finishEvaluation();
  }
}

export function guardLearnerContinuation() {
  if (evaluating) return;
  startEvaluation();
  // JavaScript runs synchronously until this continuation next suspends or returns.
  queueMicrotask(finishEvaluation);
}
