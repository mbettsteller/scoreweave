const evaluatingKey = 'scoreweave.learning-editor.evaluating';
const mark = crypto.getRandomValues(new Uint32Array(2)).join('-');
let activeEvaluations = 0;

export function interruptedEvaluation() {
  try {
    const saved = localStorage.getItem(evaluatingKey);
    return saved !== null && (saved !== mark || activeEvaluations === 0);
  } catch {
    return false;
  }
}

export function clearInterruptedEvaluation() {
  try {
    localStorage.removeItem(evaluatingKey);
  } catch {
    // Evaluation still works without device storage.
  }
}

export function guardEvaluation<Result>(evaluate: () => Result): Result;
export function guardEvaluation(evaluate: () => unknown) {
  activeEvaluations++;
  try {
    localStorage.setItem(evaluatingKey, mark);
  } catch {
    // Evaluation still works without device storage.
  }

  const clear = () => {
    // An older async revision can still run learner code after a newer edit finishes.
    if (--activeEvaluations !== 0) return;
    try {
      if (localStorage.getItem(evaluatingKey) === mark) clearInterruptedEvaluation();
    } catch {
      // Storage can become unavailable between starting and finishing an evaluation.
    }
  };

  let asynchronous = false;
  try {
    const result = evaluate();
    if (result instanceof Promise) {
      const settling = result.finally(clear);
      asynchronous = true;
      return settling;
    }
    return result;
  } finally {
    if (!asynchronous) clear();
  }
}
