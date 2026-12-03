export const drumStepCount = 16;
export const drumMeasureDuration = 4 * 60 / 112;

const drumLineLimit = 4;
const slotSounds = ['bd', 'sd', 'hh', 'cp', '~'] as const;
const slotCounts = [2, 4, 8] as const;

type SlotSound = typeof slotSounds[number];
type SlotCount = typeof slotCounts[number];
export type DrumSound = Exclude<SlotSound, '~'>;

type DrumSlot<Count extends SlotCount = SlotCount> = {
  readonly sound: SlotSound;
  readonly count?: Count;
};

export type DrumLine = {
  readonly on: boolean;
  // Each line divides the measure into 1, 2 or 4 equally long slots.
  readonly slots: readonly [DrumSlot] | readonly [DrumSlot, DrumSlot]
    | readonly [DrumSlot<2 | 4>, DrumSlot<2 | 4>, DrumSlot<2 | 4>, DrumSlot<2 | 4>];
};

export type DrumLoop = readonly DrumLine[];

export const guidedDrumLoop: DrumLoop = [
  { on: true, slots: [{ sound: 'bd', count: 4 }] },
  { on: true, slots: [{ sound: '~' }, { sound: 'sd' }] },
  { on: true, slots: [{ sound: 'hh', count: 8 }] },
  { on: true, slots: [{ sound: '~' }, { sound: '~' }, { sound: '~' }, { sound: 'cp' }] },
];

export function drumCodeLine({ on, slots }: DrumLine) {
  return {
    prefix: on ? '$: s("' : '_$: s("',
    tokens: slots.map(({ sound, count }) => count === undefined ? sound : `${sound}*${count}`),
    suffix: '")',
  };
}

export function drumLoopCode(loop: DrumLoop) {
  return loop.map(line => {
    const { prefix, tokens, suffix } = drumCodeLine(line);
    return prefix + tokens.join(' ') + suffix;
  }).join('\n');
}

function validDrumLine(on: boolean, slots: readonly DrumSlot[]): DrumLine | undefined {
  if (slots.length === 1) return { on, slots: [slots[0]] };
  if (slots.length === 2) return { on, slots: [slots[0], slots[1]] };
  const fitsQuarterSlot = (slot: DrumSlot): slot is DrumSlot<2 | 4> => slot.count !== 8;
  if (slots.length === 4 && slots.every(fitsQuarterSlot)) {
    return { on, slots: [slots[0], slots[1], slots[2], slots[3]] };
  }
}

export function parseDrumCodeLine(source: string): DrumLine | undefined {
  const line = /^[ \t]*(_?)\$:[ \t]*s[ \t]*\([ \t]*"([^"\r\n]*)"[ \t]*\)[ \t]*$/.exec(source);
  if (!line) return;
  const slots: DrumSlot[] = [];
  for (const token of line[2].replace(/^[ \t]+|[ \t]+$/g, '').split(/[ \t]+/, 5)) {
    const parts = /^(\w+|~)(?:\*(\d+))?$/.exec(token);
    if (!parts) return;
    const sound = slotSounds.find(candidate => candidate === parts[1]);
    const count = slotCounts.find(candidate => String(candidate) === parts[2]);
    if (sound === undefined || (parts[2] !== undefined && count === undefined)) return;
    slots.push(count === undefined ? { sound } : { sound, count });
  }
  return validDrumLine(line[1] === '', slots);
}

function replaceSlot(line: DrumLine, index: number, slot: DrumSlot): DrumLine {
  const slots = line.slots.map((current, position) => position === index ? slot : current);
  return validDrumLine(line.on, slots) ?? line;
}

export function cycleDrumSound(line: DrumLine, index: number): DrumLine {
  const slot = line.slots[index];
  const sound = slotSounds[(slotSounds.indexOf(slot.sound) + 1) % slotSounds.length];
  return replaceSlot(line, index, { ...slot, sound });
}

export function cycleDrumCount(line: DrumLine, index: number): DrumLine {
  const { sound, count } = line.slots[index];
  const next = count === undefined ? slotCounts[0] : slotCounts.at(slotCounts.indexOf(count) + 1);
  const limit = drumStepCount / line.slots.length;
  return replaceSlot(line, index, next && next <= limit ? { sound, count: next } : { sound });
}

const rest: DrumSlot<2 | 4> = { sound: '~' };

function quarterSlot({ sound, count }: DrumSlot): DrumSlot<2 | 4> {
  return count ? { sound, count: count === 8 ? 4 : count } : { sound };
}

export function resizeDrumLine(line: DrumLine, change: -1 | 1): DrumLine {
  const { on, slots } = line;
  if (change === 1) {
    if (slots.length === 1) return { on, slots: [slots[0], rest] };
    if (slots.length === 2) return { on, slots: [quarterSlot(slots[0]), quarterSlot(slots[1]), rest, rest] };
  } else {
    if (slots.length === 4) return { on, slots: [slots[0], slots[1]] };
    if (slots.length === 2) return { on, slots: [slots[0]] };
  }
  return line;
}

type DrumHit = {
  sound: DrumSound;
  line: number;
  slot: number;
};

export function drumSteps(loop: DrumLoop) {
  const steps = Array.from({ length: drumStepCount }, (): DrumHit[] => []);
  loop.forEach(({ on, slots }, line) => {
    if (!on) return;
    const slotLength = drumStepCount / slots.length;
    slots.forEach(({ sound, count = 1 }, slot) => {
      if (sound === '~') return;
      for (let repeat = 0; repeat < count; repeat++) {
        const step = slot * slotLength + repeat * slotLength / count;
        steps[step].push({ sound, line, slot });
      }
    });
  });
  return steps;
}

export function fillDrumLoop(lines: DrumLoop): DrumLoop {
  const emptyLine: DrumLine = { on: false, slots: [{ sound: '~' }] };
  return [
    ...lines,
    ...Array.from({ length: drumLineLimit - lines.length }, () => emptyLine),
  ];
}

export function parseDrumLoop(source: string): DrumLoop | undefined {
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u.test(source)) return;
  const lines: DrumLine[] = [];
  for (const text of source.split(/\r\n|\r|\n/)) {
    if (/^[ \t]*(?:\/\/|$)/u.test(text)) continue;
    const line = parseDrumCodeLine(text);
    if (!line || lines.length === drumLineLimit) return;
    lines.push(line);
  }
  return fillDrumLoop(lines);
}

export type DrumLineMisfit = { line: number; text: string };

// A drum line is a `$:` or `_$:` line that starts with s(...). Other code is not looked at.
const drumCandidate = /^[ \t]*_?\$:[ \t]*s[ \t]*\(/;

// Reads the drum lines out of any code. Lines that start like a drum line but do not fit are reported.
export function readDrumLines(source: string): { loop?: DrumLoop; misfits: DrumLineMisfit[] } {
  const lines: DrumLine[] = [];
  const misfits: DrumLineMisfit[] = [];
  source.split(/\r\n|\r|\n/).forEach((text, index) => {
    if (!drumCandidate.test(text)) return;
    const line = lines.length < drumLineLimit ? parseDrumCodeLine(text) : undefined;
    if (line) lines.push(line);
    else misfits.push({ line: index + 1, text: text.trim() });
  });
  return { loop: lines.length ? fillDrumLoop(lines) : undefined, misfits };
}
