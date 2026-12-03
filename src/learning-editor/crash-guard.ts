const evaluatingKey = 'scoreweave.learning-editor.evaluating';
let checkedOpener = false;
let evaluating = false;

function tabMarks() {
  // Session storage is keyed by the browser tab and survives reloading it.
  if (!checkedOpener) {
    checkedOpener = true;
    // A fresh tab with an opener can inherit a copy of its session storage.
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (window.opener && navigation?.type === 'navigate') sessionStorage.removeItem(evaluatingKey);
  }
  return sessionStorage;
}

export function interruptedEvaluation() {
  try {
    return !evaluating && tabMarks().getItem(evaluatingKey) !== null;
  } catch {
    return false;
  }
}

export function clearInterruptedEvaluation() {
  try {
    tabMarks().removeItem(evaluatingKey);
  } catch {
    // Evaluation still works without device storage.
  }
}

function startEvaluation() {
  evaluating = true;
  try {
    tabMarks().setItem(evaluatingKey, 'evaluating');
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
