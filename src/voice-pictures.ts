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
