import type { Hap } from '@strudel/core';
import { getSuperdoughAudioController, webaudioOutput } from '@strudel/webaudio';
import { createEditorVoiceScope, editorImpulseResponse, editorSoundOutputName } from './sounds';

export const editorOrbitCount = 16;
export const defaultEditorOrbit = 1;
let nextOrbit = 64;

export function editorLogicalOrbit(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < editorOrbitCount ? value : defaultEditorOrbit;
}

// Each group owns its voices and dry/wet orbits. This lets it close
// immediately without clearing effects used by the rest of ScoreWeave.
export function createEditorAudioGroup(context: AudioContext, output: GainNode, kind: 'music' | 'example') {
  const gain = context.createGain();
  gain.connect(output);
  const controller = getSuperdoughAudioController();
  const orbits = new Map<number, number>();
  const voices = createEditorVoiceScope(context);

  function route(logical: unknown) {
    const id = editorLogicalOrbit(logical);
    const existing = orbits.get(id);
    if (existing !== undefined) return existing;
    const physical = nextOrbit++;
    const orbit = controller.getOrbit(physical, [0, 1]);
    orbit.output.disconnect();
    orbit.output.connect(gain);
    orbits.set(id, physical);
    return physical;
  }

  function trigger(hap: Hap, when: number, duration: number, cps: number) {
    if (typeof hap.value !== 'object' || hap.value === null) return;
    const value = hap.value as Record<string, unknown>;
    const sound = typeof value.s === 'string' ? value.s : 'triangle';
    const name = typeof value.bank === 'string' ? `${value.bank}_${sound}` : sound;
    const s = editorSoundOutputName(name);
    if (!s) return;
    const orbit = route(value.orbit);
    const duckorbit = value.duckorbit === undefined ? undefined : [value.duckorbit].flat().map(route);
    const cut = typeof value.cut === 'number' || typeof value.cut === 'string'
      ? `scoreweave-editor-${kind}:${value.cut}` : undefined;
    const event = hap.withValue(value => voices.track({
      ...value, s, bank: undefined, orbit, duckorbit, cut, ir: editorImpulseResponse(value.ir),
      source: undefined, bus: undefined, workletSrc: undefined, FX: [],
    }));
    void webaudioOutput(event, when - context.currentTime, duration, cps, when).catch(() => {
      // A single event with incompatible audio controls leaves the other lines playing.
    });
  }

  function stop() {
    gain.disconnect();
    voices.stop();
    // The pinned SuperDough controller lacks a per-orbit reset method.
    // Releasing only our entries keeps finished previews out of its registry.
    for (const index of orbits.values()) {
      controller.nodes[index]?.disconnect();
      delete controller.nodes[index];
    }
    orbits.clear();
  }

  return { gain: gain.gain, trigger, stop };
}
