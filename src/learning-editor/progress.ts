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
