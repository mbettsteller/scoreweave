import { createDeviceStore } from './device-store';
import { cMajorPitches } from './phrase';
import type { Tune, TuneBeat } from './tune';

type StoredBeat = { pitch: string; rest: boolean };
type StoredTune = { id: number; beats: StoredBeat[] };
export type KeptTune = { id: number; tune: Tune };
type KeepResult = { entries: KeptTune[]; id?: number };

const inTuneStore = createDeviceStore('scoreweave-tunes', 'tunes');

function readTune({ id, beats }: StoredTune): KeptTune {
  return {
    id,
    tune: beats.map(beat => ({
      pitch: cMajorPitches.find(pitch => pitch.name === beat.pitch)!,
      rest: beat.rest,
    })),
  };
}

function writeBeats(tune: Tune): StoredBeat[] {
  return tune.map(({ pitch, rest }) => ({ pitch: pitch.name, rest }));
}

export function listKeptTunes() {
  return inTuneStore('readonly', store => {
    const request: IDBRequest<StoredTune[]> = store.getAll();
    return () => request.result.map(readTune);
  });
}

export function keepTune(tune: Tune) {
  const beats = writeBeats(tune);
  return inTuneStore<KeepResult>('readwrite', store => {
    const request: IDBRequest<StoredTune[]> = store.getAll();
    let id: number | undefined;
    request.onsuccess = () => {
      const entries = request.result;
      const existing = entries.find(entry => entry.beats.every((beat, index) =>
        beat.pitch === beats[index].pitch && beat.rest === beats[index].rest,
      ));
      if (existing) {
        id = existing.id;
      } else if (entries.length < 12) {
        const add = store.add({ beats });
        add.onsuccess = () => {
          id = Number(add.result);
          entries.push({ id, beats });
        };
      }
    };
    return () => ({ entries: request.result.map(readTune), id });
  });
}

export function updateKeptTune(id: number, index: number, beat: TuneBeat) {
  return inTuneStore('readwrite', store => {
    const request: IDBRequest<StoredTune | undefined> = store.get(id);
    request.onsuccess = () => {
      const entry = request.result;
      if (!entry) return;
      entry.beats[index] = { pitch: beat.pitch.name, rest: beat.rest };
      store.put(entry);
    };
    return () => {
      const entry = request.result;
      if (!entry) throw new Error('Kept Tune no longer exists');
      return readTune(entry);
    };
  });
}

export function deleteKeptTune(id: number) {
  return inTuneStore('readwrite', store => {
    const request = store.delete(id);
    return () => request.result;
  });
}
