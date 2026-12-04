import { downloadBlob } from './file-download';
import type { VoicePicture } from './voice-pictures';
import { renderVoiceSound, type VoiceSound } from './voice-sound';
import { pcmWav } from './wav';

export function downloadVoiceSound(sound: VoiceSound, picture: VoicePicture) {
  const { sampleRate } = sound;
  const frames = renderVoiceSound(sound, sampleRate);
  downloadBlob(pcmWav(frames, sampleRate), `scoreweave-voice-${picture}.wav`);
}
