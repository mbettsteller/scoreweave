const evaluatingKey = 'scoreweave.learning-editor.evaluating';

export function interruptedEvaluation() {
  try {
    return localStorage.getItem(evaluatingKey) !== null;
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

export function guardEvaluation<Result>(evaluate: () => Result): Result {
  const token = crypto.getRandomValues(new Uint32Array(2)).join('-');
  try {
    localStorage.setItem(evaluatingKey, token);
  } catch {
    return evaluate();
  }

  const clear = () => {
    try {
      if (localStorage.getItem(evaluatingKey) === token) clearInterruptedEvaluation();
    } catch {
      // Storage can become unavailable between starting and finishing an evaluation.
    }
  };

  let asynchronous = false;
  try {
    const result = evaluate();
    if (result instanceof Promise) {
      asynchronous = true;
      return result.finally(clear) as Result;
    }
    return result;
  } finally {
    if (!asynchronous) clear();
  }
}
