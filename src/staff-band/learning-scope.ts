import * as core from '@strudel/core';
import * as draw from '@strudel/draw';
import * as edo from '@strudel/edo';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import * as xen from '@strudel/xen';
import * as webaudio from '@strudel/webaudio';
import * as soundfonts from '@strudel/soundfonts';
import * as tidal from '@strudel/tidal';
import * as mondo from '@strudel/mondo';
import * as dough from '@strudel/dough';
import '@strudel/kabelsalat';
import { getEditorSampleDuration } from '../learning-editor/website-sounds';

// The vendor entry points omit the REPL, its clocks and hardware integrations.
const modules = {
  ...core, ...draw, ...edo, ...tonal, ...mini, ...xen, ...webaudio, ...soundfonts, ...tidal, ...mondo, ...dough,
  getDuration: getEditorSampleDuration, getDur: getEditorSampleDuration,
};

// Tree-sitter initializes its WASM before the editor needs to run a Tidal expression.
export const learningScopeReady = typeof window === 'undefined'
  ? Promise.resolve()
  : tidal.initTidal().then(() => undefined, () => undefined);

export function learningScope(): Record<string, unknown> {
  const names = { ...core.strudelScope, ...modules };
  // Only legal strict-mode parameter names can enter the function.
  return Object.fromEntries(Object.entries(names).filter(([name]) =>
    /^[$A-Z_a-z][$\w]*$/.test(name) && !['default', 'eval', 'arguments'].includes(name)));
}

export function bindLearningTidal(scope: Record<string, unknown>) {
  scope.tidal = (code: string, offset?: number) => tidal.tidal(code, offset, scope);
}
