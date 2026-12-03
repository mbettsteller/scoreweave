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
  // Mondo attaches the highlighting control supplied by upstream's editor.
  ...core.registerControl('markcss'),
  getDuration: getEditorSampleDuration, getDur: getEditorSampleDuration,
};

let tidalReady: Promise<unknown> | undefined;

export function prepareLearningTidal() {
  return tidalReady ??= tidal.initTidal();
}

export function learningScope(): Record<string, unknown> {
  const names = { ...core.strudelScope, ...modules };
  // Only legal strict-mode parameter names can enter the function.
  return Object.fromEntries(Object.entries(names).filter(([name]) =>
    /^[$A-Z_a-z][$\w]*$/.test(name) && !['default', 'eval', 'arguments'].includes(name)));
}

export function bindLearningLanguages(scope: Record<string, unknown>) {
  scope.tidal = (code: string, offset?: number) => tidal.tidal(code, offset, scope);
  for (const name of ['mondo', 'mondi', 'mondolang'] as const) {
    scope[name] = (code: string | string[], offset?: number) => {
      // The pinned Mondo parser reads functions from Strudel's scope while parsing.
      // Give it the same bindings as JavaScript for this synchronous call only.
      const shared: Record<string, unknown> = core.strudelScope;
      const previous = new Map(Object.keys(scope).map(key => [key, Object.getOwnPropertyDescriptor(shared, key)]));
      try {
        Object.assign(shared, scope);
        return mondo[name](code, offset);
      } finally {
        for (const [key, descriptor] of previous) {
          if (descriptor) Object.defineProperty(shared, key, descriptor);
          else delete shared[key];
        }
      }
    };
  }
}
