import { createPicturedStore } from './pictured-store';
import type { VoicePicture } from './voice-pictures';
import { editVoiceSound, type VoiceSound, type VoiceSoundEdit } from './voice-sound';

export type KeptVoiceSound = {
  id: number;
  picture: VoicePicture;
  sound: VoiceSound;
};

const inVoiceStore = createPicturedStore('scoreweave-voice-sounds', 'voices');

export function listKeptVoices() {
  return inVoiceStore<KeptVoiceSound[]>('readonly', store => store.getAll());
}

export async function keepVoice(picture: VoicePicture, sound: VoiceSound): Promise<KeptVoiceSound> {
  const id = await inVoiceStore('readwrite', store => store.add({ picture, sound }));
  return { id: Number(id), picture, sound };
}

export async function deleteKeptVoice(id: number) {
  await inVoiceStore('readwrite', store => store.delete(id));
}

export async function updateKeptVoice(id: number, edit: VoiceSoundEdit) {
  const existing = await inVoiceStore<KeptVoiceSound | undefined>('readwrite', store => {
    const request = store.get(id);
    request.onsuccess = () => {
      const entry: KeptVoiceSound | undefined = request.result;
      if (entry) store.put({ ...entry, sound: editVoiceSound(entry.sound, edit) });
    };
    return request;
  });
  if (!existing) throw new Error('Kept Voice Sound no longer exists');
}
