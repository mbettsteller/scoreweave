import { beginnerHelpCopy } from '../locales/learning-editor-help';

export type BeginnerFunction = {
  example: string;
  alternatives: readonly string[];
};

export const beginnerFunctions = {
  s: { example: "s(\"bd sd hh cp\")", alternatives: ["note", "stack", "gain"] },
  setcpm: { example: "setcpm(112/4); s(\"bd hh sd hh\")", alternatives: ["fast", "slow"] },
  stack: { example: "stack(note(\"c4 e4 g4 a4\").s(\"piano\"), s(\"bd ~ sd ~\"))", alternatives: ["seq", "cat"] },
  every: { example: "note(\"c4 e4 g4 a4\").every(4, x => x.rev())", alternatives: ["fast", "rev", "stack"] },
  seq: { example: "seq(s(\"bd sd\"), s(\"hh hh\"))", alternatives: ["cat", "stack"] },
  cat: { example: "cat(s(\"bd sd\"), s(\"hh cp\"))", alternatives: ["seq", "stack"] },
  fast: { example: "s(\"bd hh sd hh\").fast(2)", alternatives: ["slow", "ply"] },
  slow: { example: "s(\"bd hh sd hh\").slow(2)", alternatives: ["fast", "setcpm"] },
  ply: { example: "s(\"bd sd\").ply(\"<1 2 3>\")", alternatives: ["fast", "struct"] },
  rev: { example: "s(\"bd hh sd cp\").rev()", alternatives: ["palindrome", "cat"] },
  palindrome: { example: "s(\"bd hh sd cp\").palindrome()", alternatives: ["rev", "cat"] },
  struct: { example: "s(\"hh\").struct(\"x ~ x x ~ x ~ x\")", alternatives: ["mask", "beat", "euclid"] },
  mask: { example: "s(\"hh*8\").mask(\"1 0 1 1 0 1 0 1\")", alternatives: ["struct", "beat"] },
  euclid: { example: "note(\"c3\").euclid(3,8)", alternatives: ["beat", "struct"] },
  beat: { example: "s(\"bd\").beat(\"0,7,10\", 16)", alternatives: ["euclid", "struct"] },
  swing: { example: "s(\"hh*8\").swing(4)", alternatives: ["beat", "euclid"] },
  note: { example: "note(\"c4 a4 f4 e4\")", alternatives: ["s", "scale", "transpose"] },
  n: { example: "n(\"0 2 4 2\").scale(\"C4:major\")", alternatives: ["note", "scale", "s"] },
  scale: { example: "n(\"0 1 2 3 4 5 6 7\").scale(\"C4:major\")", alternatives: ["n", "note", "transpose"] },
  transpose: { example: "note(\"c4 e4 g4\").transpose(\"<0 7 -5>\")", alternatives: ["note", "scale"] },
  chord: { example: "chord(\"<C Am F G>\").voicing()", alternatives: ["voicing", "rootNotes"] },
  voicing: { example: "chord(\"<C Am F G>\").voicing()", alternatives: ["chord", "rootNotes"] },
  rootNotes: { example: "\"<C Am F G>\".rootNotes(2).note()", alternatives: ["chord", "voicing", "note"] },
  _staff: { example: "note(\"c4 e4 g4 e4\")._staff()", alternatives: ["_pianoroll", "note"] },
  _pianoroll: { example: "note(\"c4 [e4 g4] c5\")._pianoroll()", alternatives: ["_staff", "note"] },
  gain: { example: "s(\"hh*4\").gain(\"<0.25 1>\")", alternatives: ["pan", "room"] },
  pan: { example: "s(\"hh*4\").pan(\"<0 0.5 1>\")", alternatives: ["gain", "delay"] },
  lpf: { example: "note(\"c3*4\").s(\"sawtooth\").lpf(\"<400 2000>\")", alternatives: ["hpf", "gain"] },
  hpf: { example: "note(\"c3*4\").s(\"sawtooth\").hpf(\"<100 1800>\")", alternatives: ["lpf", "gain"] },
  attack: { example: "note(\"c4 e4 g4 e4\").s(\"triangle\").attack(\"<0.01 0.2>\")", alternatives: ["release", "clip"] },
  release: { example: "note(\"c4 ~ g4 ~\").release(\"<0.05 0.5>\")", alternatives: ["attack", "clip"] },
  clip: { example: "note(\"c4 e4 g4 e4\").clip(\"<0.25 1>\")", alternatives: ["release", "ply"] },
  room: { example: "s(\"cp ~ ~ ~\").room(\"<0 0.6>\")", alternatives: ["roomsize", "delay"] },
  roomsize: { example: "s(\"cp ~ ~ ~\").room(0.65).roomsize(\"<1 6>\")", alternatives: ["room", "delaytime"] },
  delay: { example: "s(\"cp ~ ~ ~\").delay(\"<0 0.65>\")", alternatives: ["delaytime", "delayfeedback", "room"] },
  delaytime: { example: "s(\"cp ~ ~ ~\").delay(0.65).delaytime(\"<0.125 0.25>\")", alternatives: ["delay", "delayfeedback"] },
  delayfeedback: { example: "s(\"cp ~ ~ ~\").delay(0.65).delayfeedback(\"<0.2 0.65>\")", alternatives: ["delay", "delaytime"] },
  orbit: { example: "stack(s(\"cp ~\").room(0.7).orbit(2), s(\"~ hh\").orbit(3))", alternatives: ["room", "duckorbit"] },
  duckorbit: { example: "stack(note(\"c3*8\").orbit(2), s(\"bd*4\").duckorbit(2).duckdepth(0.8).duckattack(0.2))", alternatives: ["orbit", "duckdepth", "duckattack"] },
  duckdepth: { example: "stack(note(\"c3*8\").orbit(2), s(\"bd*4\").duckorbit(2).duckdepth(\"<0 0.8>\").duckattack(0.2))", alternatives: ["duckorbit", "duckattack"] },
  duckattack: { example: "stack(note(\"c3*8\").orbit(2), s(\"bd*4\").duckorbit(2).duckdepth(0.8).duckattack(\"<0.05 0.3>\"))", alternatives: ["duckorbit", "duckdepth", "release"] },
} satisfies Record<keyof typeof beginnerHelpCopy.en, BeginnerFunction>;

export function beginnerHelp(name: string, language: string) {
  const key = name === 'sound' ? 's' : name;
  if (!Object.hasOwn(beginnerFunctions, key)) return undefined;
  const entry = key as keyof typeof beginnerFunctions;
  const copy = language === 'de' ? beginnerHelpCopy.de : beginnerHelpCopy.en;
  return { ...beginnerFunctions[entry], description: copy[entry] };
}
