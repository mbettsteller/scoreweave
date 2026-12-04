export const voicePictures = {
  cat: '🐱',
  dog: '🐶',
  frog: '🐸',
  owl: '🦉',
  fox: '🦊',
  penguin: '🐧',
  butterfly: '🦋',
  fish: '🐟',
  flower: '🌻',
  star: '⭐',
  moon: '🌙',
  rainbow: '🌈',
} as const;

export type VoicePicture = keyof typeof voicePictures;

/** The name a kept Voice Sound plays by in code, for example `voice_cat`. */
export const voiceCodeName = (picture: VoicePicture) => `voice_${picture}`;
export const voiceCodeNames = (Object.keys(voicePictures) as VoicePicture[]).map(voiceCodeName);
