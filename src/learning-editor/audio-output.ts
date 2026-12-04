import type { Hap } from '@strudel/core';
import { getSound, getSuperdoughAudioController, superdough } from '@strudel/webaudio';
import { compileGraph } from '../dsp/graph';
import { requestEditorSound, type EditorSoundDefinition } from './sound-loading';
import { editorEventSound } from './sound-names';
import type { SoundNotice } from './sound-sources';
import { createEditorVoiceScope, editorImpulseResponse, editorSoundOutputName, scopeEditorSound } from './sounds';

export const editorOrbitCount = 16;
export const defaultEditorOrbit = 1;
let nextOrbit = 64;

export type EditorSoundStatus = (line: number, notice: SoundNotice | undefined, sound: string, url?: string) => void;

export function editorLogicalOrbit(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < editorOrbitCount ? value : defaultEditorOrbit;
}

// Each group owns its voices and dry/wet orbits. This lets it close
// immediately without clearing effects used by the rest of ScoreWeave.
export function createEditorAudioGroup(
  context: AudioContext, output: GainNode, kind: 'music' | 'example',
  { teaching = false, soundStatus }: { teaching?: boolean; soundStatus?: EditorSoundStatus } = {},
) {
  const gain = context.createGain();
  gain.connect(output);
  const controller = getSuperdoughAudioController();
  const orbits = new Map<number, number>();
  const voices = createEditorVoiceScope(context);
  const pending = new Map<number, Set<string>>();
  const unavailable = new Map<number, Set<string>>();
  let active = true;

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

  function trigger(
    hap: Hap, when: number, duration: number, cps: number, line: number, canStartLate: () => boolean,
    filterAnchor?: number,
  ) {
    if (typeof hap.value !== 'object' || hap.value === null || !hap.whole) return;
    const cycle = Number(hap.whole.begin);
    const value = hap.value as Record<string, unknown>;
    if (typeof value.workletSrc === 'string') {
      try {
        compileGraph(value.workletSrc);
      } catch {
        soundStatus?.(line, 'graph', 'K()');
        return;
      }
    }
    const requested = editorEventSound(value).toLowerCase();
    const name = editorSoundOutputName(requested, teaching);
    if (!name) return;

    function play(sound: string, time: number) {
      const entry = getSound(sound);
      if (!entry || !active) return;
      scopeEditorSound(entry);
      const orbit = route(value.orbit);
      const duckorbit = value.duckorbit === undefined ? undefined : [value.duckorbit].flat().map(route);
      const cut = typeof value.cut === 'number' || typeof value.cut === 'string'
        ? `scoreweave-editor-${kind}:${value.cut}` : undefined;
      // Bank selection stays with SuperDough, except for an explicit local teaching fallback.
      const nativeBank = typeof value.bank === 'string' && sound === requested;
      const event = voices.track({
        ...value, s: nativeBank ? value.s : sound, bank: nativeBank ? value.bank : undefined,
        orbit, duckorbit, cut, ir: editorImpulseResponse(value.ir, teaching), fanchor: value.fanchor ?? filterAnchor,
        source: undefined, bus: undefined, FX: [],
      });
      void superdough(event, time, duration, cps, cycle).catch(() => {
        // A single event with incompatible audio controls leaves the other lines playing.
      });
    }

    const entry = getSound(name) as EditorSoundDefinition;
    let load: ReturnType<typeof requestEditorSound>;
    try {
      load = requestEditorSound(entry, value, context);
    } catch {
      return;
    }
    if (!load) {
      play(name, when);
      return;
    }

    const lateTime = () => Math.max(when, context.currentTime + 0.012);
    const fallback = () => {
      const local = editorSoundOutputName(requested, true);
      if (local && local !== name) play(local, lateTime());
    };
    if (unavailable.get(line)?.has(load.key)) {
      fallback();
      return;
    }

    let keys = pending.get(line);
    if (!keys) pending.set(line, keys = new Set());
    if (keys.has(load.key)) return;
    keys.add(load.key);
    soundStatus?.(line, 'loading', requested, load.url);
    void load.promise.then(() => {
      keys.delete(load.key);
      if (!active || (when < context.currentTime && !canStartLate())) return;
      if (!keys.size) soundStatus?.(line, undefined, requested);
      play(name, lateTime());
    }, () => {
      keys.delete(load.key);
      if (!active || !canStartLate()) return;
      let failed = unavailable.get(line);
      if (!failed) unavailable.set(line, failed = new Set());
      failed.add(load.key);
      soundStatus?.(line, navigator.onLine ? 'failed' : 'offline', requested, load.url);
      fallback();
    });
  }

  function stop() {
    active = false;
    gain.disconnect();
    voices.stop();
    for (const index of orbits.values()) {
      controller.nodes[index]?.disconnect();
      delete controller.nodes[index];
    }
    orbits.clear();
    pending.clear();
    unavailable.clear();
  }

  return { gain: gain.gain, trigger, stop };
}
