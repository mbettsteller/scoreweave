import { createPicturedStore } from './pictured-store';
import type { DrumLoop } from './drum-loop';
import type { VoicePicture } from './voice-pictures';

export type KeptDrumLoop = {
  id: number;
  picture: VoicePicture;
  lines: DrumLoop;
};

const inDrumStore = createPicturedStore('scoreweave-drum-loops', 'loops');

export function listKeptDrumLoops() {
  return inDrumStore<KeptDrumLoop[]>('readonly', store => store.getAll());
}

export async function keepDrumLoop(picture: VoicePicture, lines: DrumLoop): Promise<KeptDrumLoop> {
  const id = await inDrumStore('readwrite', store => store.add({ picture, lines }));
  return { id: Number(id), picture, lines };
}

export async function deleteKeptDrumLoop(id: number) {
  await inDrumStore('readwrite', store => store.delete(id));
}
