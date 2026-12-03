import '../core/index.mjs';
import { _mod, noteToMidi, register, isNote, logger, errorLogger, removeUndefineds, getAccidentalsOffset, stack, silence } from '../pattern/index.mjs';
import { g as getAugmentedNamespace, a as getDefaultExportFromCjs } from '../chunks/_commonjsHelpers-Dr0z5XX9.mjs';

// index.ts
function isNamedPitch$1(src) {
  return src !== null && typeof src === "object" && "name" in src && typeof src.name === "string" ? true : false;
}
function isPitch$1(pitch2) {
  return pitch2 !== null && typeof pitch2 === "object" && "step" in pitch2 && typeof pitch2.step === "number" && "alt" in pitch2 && typeof pitch2.alt === "number" && !isNaN(pitch2.step) && !isNaN(pitch2.alt) ? true : false;
}
var FIFTHS$1 = [0, 2, 4, -1, 1, 3, 5];
var STEPS_TO_OCTS$1 = FIFTHS$1.map(
  (fifths) => Math.floor(fifths * 7 / 12)
);
function coordinates$1(pitch2) {
  const { step, alt, oct, dir = 1 } = pitch2;
  const f = FIFTHS$1[step] + 7 * alt;
  if (oct === undefined) {
    return [dir * f];
  }
  const o = oct - STEPS_TO_OCTS$1[step] - 4 * alt;
  return [dir * f, dir * o];
}
var FIFTHS_TO_STEPS$1 = [3, 0, 4, 1, 5, 2, 6];
function pitch$1(coord) {
  const [f, o, dir] = coord;
  const step = FIFTHS_TO_STEPS$1[unaltered$1(f)];
  const alt = Math.floor((f + 1) / 7);
  if (o === undefined) {
    return { step, alt, dir };
  }
  const oct = o + 4 * alt + STEPS_TO_OCTS$1[step];
  return { step, alt, oct, dir };
}
function unaltered$1(f) {
  const i = (f + 1) % 7;
  return i < 0 ? 7 + i : i;
}

// index.ts
var fillStr$5 = (s, n) => Array(Math.abs(n) + 1).join(s);
var NoInterval$1 = Object.freeze({
  empty: true,
  name: "",
  num: NaN,
  q: "",
  type: "",
  step: NaN,
  alt: NaN,
  dir: NaN,
  simple: NaN,
  semitones: NaN,
  chroma: NaN,
  coord: [],
  oct: NaN
});
var INTERVAL_TONAL_REGEX$1 = "([-+]?\\d+)(d{1,4}|m|M|P|A{1,4})";
var INTERVAL_SHORTHAND_REGEX$1 = "(AA|A|P|M|m|d|dd)([-+]?\\d+)";
var REGEX$8 = new RegExp(
  "^" + INTERVAL_TONAL_REGEX$1 + "|" + INTERVAL_SHORTHAND_REGEX$1 + "$"
);
function tokenizeInterval$1(str) {
  const m = REGEX$8.exec(`${str}`);
  if (m === null) {
    return ["", ""];
  }
  return m[1] ? [m[1], m[2]] : [m[4], m[3]];
}
var cache$5 = {};
function interval$1(src) {
  return typeof src === "string" ? cache$5[src] || (cache$5[src] = parse$5(src)) : isPitch$1(src) ? interval$1(pitchName$3(src)) : isNamedPitch$1(src) ? interval$1(src.name) : NoInterval$1;
}
var SIZES$2 = [0, 2, 4, 5, 7, 9, 11];
var TYPES$1 = "PMMPPMM";
function parse$5(str) {
  const tokens = tokenizeInterval$1(str);
  if (tokens[0] === "") {
    return NoInterval$1;
  }
  const num = +tokens[0];
  const q = tokens[1];
  const step = (Math.abs(num) - 1) % 7;
  const t = TYPES$1[step];
  if (t === "M" && q === "P") {
    return NoInterval$1;
  }
  const type = t === "M" ? "majorable" : "perfectable";
  const name = "" + num + q;
  const dir = num < 0 ? -1 : 1;
  const simple = num === 8 || num === -8 ? num : dir * (step + 1);
  const alt = qToAlt$1(type, q);
  const oct = Math.floor((Math.abs(num) - 1) / 7);
  const semitones = dir * (SIZES$2[step] + alt + 12 * oct);
  const chroma = (dir * (SIZES$2[step] + alt) % 12 + 12) % 12;
  const coord = coordinates$1({ step, alt, oct, dir });
  return {
    empty: false,
    name,
    num,
    q,
    step,
    alt,
    dir,
    type,
    simple,
    semitones,
    chroma,
    coord,
    oct
  };
}
function coordToInterval$1(coord, forceDescending) {
  const [f, o = 0] = coord;
  const isDescending = f * 7 + o * 12 < 0;
  const ivl = forceDescending || isDescending ? [-f, -o, -1] : [f, o, 1];
  return interval$1(pitch$1(ivl));
}
function qToAlt$1(type, q) {
  return q === "M" && type === "majorable" || q === "P" && type === "perfectable" ? 0 : q === "m" && type === "majorable" ? -1 : /^A+$/.test(q) ? q.length : /^d+$/.test(q) ? -1 * (type === "perfectable" ? q.length : q.length + 1) : 0;
}
function pitchName$3(props) {
  const { step, alt, oct = 0, dir } = props;
  if (!dir) {
    return "";
  }
  const calcNum = step + 1 + 7 * oct;
  const num = calcNum === 0 ? step + 1 : calcNum;
  const d = dir < 0 ? "-" : "";
  const type = TYPES$1[step] === "M" ? "majorable" : "perfectable";
  const name = d + num + altToQ$1(type, alt);
  return name;
}
function altToQ$1(type, alt) {
  if (alt === 0) {
    return type === "majorable" ? "M" : "P";
  } else if (alt === -1 && type === "majorable") {
    return "m";
  } else if (alt > 0) {
    return fillStr$5("A", alt);
  } else {
    return fillStr$5("d", type === "perfectable" ? alt : alt + 1);
  }
}

// index.ts
var fillStr$4 = (s, n) => Array(Math.abs(n) + 1).join(s);
var NoNote$1 = Object.freeze({
  empty: true,
  name: "",
  letter: "",
  acc: "",
  pc: "",
  step: NaN,
  alt: NaN,
  chroma: NaN,
  height: NaN,
  coord: [],
  midi: null,
  freq: null
});
var cache$4 = /* @__PURE__ */ new Map();
var stepToLetter$1 = (step) => "CDEFGAB".charAt(step);
var altToAcc$1 = (alt) => alt < 0 ? fillStr$4("b", -alt) : fillStr$4("#", alt);
var accToAlt$1 = (acc) => acc[0] === "b" ? -acc.length : acc.length;
function note$1(src) {
  const stringSrc = JSON.stringify(src);
  const cached = cache$4.get(stringSrc);
  if (cached) {
    return cached;
  }
  const value = typeof src === "string" ? parse$4(src) : isPitch$1(src) ? note$1(pitchName$2(src)) : isNamedPitch$1(src) ? note$1(src.name) : NoNote$1;
  cache$4.set(stringSrc, value);
  return value;
}
var REGEX$7 = /^([a-gA-G]?)(#{1,}|b{1,}|x{1,}|)(-?\d*)\s*(.*)$/;
function tokenizeNote$1(str) {
  const m = REGEX$7.exec(str);
  return m ? [m[1].toUpperCase(), m[2].replace(/x/g, "##"), m[3], m[4]] : ["", "", "", ""];
}
function coordToNote$1(noteCoord) {
  return note$1(pitch$1(noteCoord));
}
var mod$1 = (n, m) => (n % m + m) % m;
var SEMI$1 = [0, 2, 4, 5, 7, 9, 11];
function parse$4(noteName) {
  const tokens = tokenizeNote$1(noteName);
  if (tokens[0] === "" || tokens[3] !== "") {
    return NoNote$1;
  }
  const letter = tokens[0];
  const acc = tokens[1];
  const octStr = tokens[2];
  const step = (letter.charCodeAt(0) + 3) % 7;
  const alt = accToAlt$1(acc);
  const oct = octStr.length ? +octStr : undefined;
  const coord = coordinates$1({ step, alt, oct });
  const name = letter + acc + octStr;
  const pc = letter + acc;
  const chroma = (SEMI$1[step] + alt + 120) % 12;
  const height = oct === undefined ? mod$1(SEMI$1[step] + alt, 12) - 12 * 99 : SEMI$1[step] + alt + 12 * (oct + 1);
  const midi = height >= 0 && height <= 127 ? height : null;
  const freq = oct === undefined ? null : Math.pow(2, (height - 69) / 12) * 440;
  return {
    empty: false,
    acc,
    alt,
    chroma,
    coord,
    freq,
    height,
    letter,
    midi,
    name,
    oct,
    pc,
    step
  };
}
function pitchName$2(props) {
  const { step, alt, oct } = props;
  const letter = stepToLetter$1(step);
  if (!letter) {
    return "";
  }
  const pc = letter + altToAcc$1(alt);
  return oct || oct === 0 ? pc + oct : pc;
}

// index.ts
function transpose$5(noteName, intervalName) {
  const note = note$1(noteName);
  const intervalCoord = Array.isArray(intervalName) ? intervalName : interval$1(intervalName).coord;
  if (note.empty || !intervalCoord || intervalCoord.length < 2) {
    return "";
  }
  const noteCoord = note.coord;
  const tr = noteCoord.length === 1 ? [noteCoord[0] + intervalCoord[0]] : [noteCoord[0] + intervalCoord[0], noteCoord[1] + intervalCoord[1]];
  return coordToNote$1(tr).name;
}
function tonicIntervalsTransposer$1(intervals, tonic) {
  const len = intervals.length;
  return (normalized) => {
    if (!tonic) return "";
    const index = normalized < 0 ? (len - -normalized % len) % len : normalized % len;
    const octaves = Math.floor(normalized / len);
    const root = transpose$5(tonic, [0, octaves]);
    return transpose$5(root, intervals[index]);
  };
}
function distance$5(fromNote, toNote) {
  const from = note$1(fromNote);
  const to = note$1(toNote);
  if (from.empty || to.empty) {
    return "";
  }
  const fcoord = from.coord;
  const tcoord = to.coord;
  const fifths = tcoord[0] - fcoord[0];
  const octs = fcoord.length === 2 && tcoord.length === 2 ? tcoord[1] - fcoord[1] : -Math.floor(fifths * 7 / 12);
  const forceDescending = to.height === from.height && to.midi !== null && from.oct === to.oct && from.step > to.step;
  return coordToInterval$1([fifths, octs], forceDescending).name;
}

// index.ts
var fillStr$3 = (character, times) => Array(times + 1).join(character);
var REGEX$6 = /^(_{1,}|=|\^{1,}|)([abcdefgABCDEFG])([,']*)$/;
function tokenize$4(str) {
  const m = REGEX$6.exec(str);
  if (!m) {
    return ["", "", ""];
  }
  return [m[1], m[2], m[3]];
}
function abcToScientificNotation(str) {
  const [acc, letter, oct] = tokenize$4(str);
  if (letter === "") {
    return "";
  }
  let o = 4;
  for (let i = 0; i < oct.length; i++) {
    o += oct.charAt(i) === "," ? -1 : 1;
  }
  const a = acc[0] === "_" ? acc.replace(/_/g, "b") : acc[0] === "^" ? acc.replace(/\^/g, "#") : "";
  return letter.charCodeAt(0) > 96 ? letter.toUpperCase() + a + (o + 1) : letter + a + o;
}
function scientificToAbcNotation(str) {
  const n = note$1(str);
  if (n.empty || !n.oct && n.oct !== 0) {
    return "";
  }
  const { letter, acc, oct } = n;
  const a = acc[0] === "b" ? acc.replace(/b/g, "_") : acc.replace(/#/g, "^");
  const l = oct > 4 ? letter.toLowerCase() : letter;
  const o = oct === 5 ? "" : oct > 4 ? fillStr$3("'", oct - 5) : fillStr$3(",", 4 - oct);
  return a + l + o;
}
function transpose$4(note2, interval) {
  return scientificToAbcNotation(transpose$5(abcToScientificNotation(note2), interval));
}
function distance$4(from, to) {
  return distance$5(abcToScientificNotation(from), abcToScientificNotation(to));
}
var abc_notation_default = {
  abcToScientificNotation,
  scientificToAbcNotation,
  tokenize: tokenize$4,
  transpose: transpose$4,
  distance: distance$4
};

// index.ts
function ascR$1(b, n) {
  const a = [];
  for (; n--; a[n] = n + b) ;
  return a;
}
function descR$1(b, n) {
  const a = [];
  for (; n--; a[n] = b - n) ;
  return a;
}
function range$1(from, to) {
  return from < to ? ascR$1(from, to - from + 1) : descR$1(from, from - to + 1);
}
function rotate$1(times, arr) {
  const len = arr.length;
  const n = (times % len + len) % len;
  return arr.slice(n, len).concat(arr.slice(0, n));
}
function compact$1(arr) {
  return arr.filter((n) => n === 0 || n);
}
function sortedNoteNames(notes) {
  const valid = notes.map((n) => note$1(n)).filter((n) => !n.empty);
  return valid.sort((a, b) => a.height - b.height).map((n) => n.name);
}
function sortedUniqNoteNames(arr) {
  return sortedNoteNames(arr).filter((n, i, a) => i === 0 || n !== a[i - 1]);
}
function shuffle$1(arr, rnd = Math.random) {
  let i;
  let t;
  let m = arr.length;
  while (m) {
    i = Math.floor(rnd() * m--);
    t = arr[m];
    arr[m] = arr[i];
    arr[i] = t;
  }
  return arr;
}
function permutations$1(arr) {
  if (arr.length === 0) {
    return [[]];
  }
  return permutations$1(arr.slice(1)).reduce((acc, perm) => {
    return acc.concat(
      arr.map((e, pos) => {
        const newPerm = perm.slice();
        newPerm.splice(pos, 0, arr[0]);
        return newPerm;
      })
    );
  }, []);
}

const index$4 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  compact: compact$1,
  permutations: permutations$1,
  range: range$1,
  rotate: rotate$1,
  shuffle: shuffle$1,
  sortedNoteNames,
  sortedUniqNoteNames
}, Symbol.toStringTag, { value: 'Module' }));

// index.ts
function ascR(b, n) {
  const a = [];
  for (; n--; a[n] = n + b) ;
  return a;
}
function descR(b, n) {
  const a = [];
  for (; n--; a[n] = b - n) ;
  return a;
}
function range(from, to) {
  return from < to ? ascR(from, to - from + 1) : descR(from, from - to + 1);
}
function rotate(times, arr) {
  const len = arr.length;
  const n = (times % len + len) % len;
  return arr.slice(n, len).concat(arr.slice(0, n));
}
function compact(arr) {
  return arr.filter((n) => n === 0 || n);
}
function shuffle(arr, rnd = Math.random) {
  let i;
  let t;
  let m = arr.length;
  while (m) {
    i = Math.floor(rnd() * m--);
    t = arr[m];
    arr[m] = arr[i];
    arr[i] = t;
  }
  return arr;
}
function permutations(arr) {
  if (arr.length === 0) {
    return [[]];
  }
  return permutations(arr.slice(1)).reduce((acc, perm) => {
    return acc.concat(
      arr.map((e, pos) => {
        const newPerm = perm.slice();
        newPerm.splice(pos, 0, arr[0]);
        return newPerm;
      })
    );
  }, []);
}
var collection_default = {
  compact,
  permutations,
  range,
  rotate,
  shuffle
};

// index.ts
var EmptyPcset = {
  empty: true,
  name: "",
  setNum: 0,
  chroma: "000000000000",
  normalized: "000000000000",
  intervals: []
};
var setNumToChroma = (num2) => Number(num2).toString(2).padStart(12, "0");
var chromaToNumber = (chroma2) => parseInt(chroma2, 2);
var REGEX$5 = /^[01]{12}$/;
function isChroma(set) {
  return REGEX$5.test(set);
}
var isPcsetNum = (set) => typeof set === "number" && set >= 0 && set <= 4095;
var isPcset = (set) => set && isChroma(set.chroma);
var cache$3 = { [EmptyPcset.chroma]: EmptyPcset };
function get$b(src) {
  const chroma2 = isChroma(src) ? src : isPcsetNum(src) ? setNumToChroma(src) : Array.isArray(src) ? listToChroma(src) : isPcset(src) ? src.chroma : EmptyPcset.chroma;
  return cache$3[chroma2] = cache$3[chroma2] || chromaToPcset(chroma2);
}
var pcset$1 = get$b;
var chroma$3 = (set) => get$b(set).chroma;
var intervals = (set) => get$b(set).intervals;
var num$1 = (set) => get$b(set).setNum;
var IVLS = [
  "1P",
  "2m",
  "2M",
  "3m",
  "3M",
  "4P",
  "5d",
  "5P",
  "6m",
  "6M",
  "7m",
  "7M"
];
function chromaToIntervals(chroma2) {
  const intervals2 = [];
  for (let i = 0; i < 12; i++) {
    if (chroma2.charAt(i) === "1") intervals2.push(IVLS[i]);
  }
  return intervals2;
}
function notes$1(set) {
  return get$b(set).intervals.map((ivl) => transpose$5("C", ivl));
}
function chromas() {
  return range(2048, 4095).map(setNumToChroma);
}
function modes$1(set, normalize = true) {
  const pcs = get$b(set);
  const binary = pcs.chroma.split("");
  return compact(
    binary.map((_, i) => {
      const r = rotate(i, binary);
      return normalize && r[0] === "0" ? null : r.join("");
    })
  );
}
function isEqual(s1, s2) {
  return get$b(s1).setNum === get$b(s2).setNum;
}
function isSubsetOf(set) {
  const s = get$b(set).setNum;
  return (notes2) => {
    const o = get$b(notes2).setNum;
    return s && s !== o && (o & s) === o;
  };
}
function isSupersetOf(set) {
  const s = get$b(set).setNum;
  return (notes2) => {
    const o = get$b(notes2).setNum;
    return s && s !== o && (o | s) === o;
  };
}
function isNoteIncludedIn(set) {
  const s = get$b(set);
  return (noteName) => {
    const n = note$1(noteName);
    return s && !n.empty && s.chroma.charAt(n.chroma) === "1";
  };
}
function filter(set) {
  const isIncluded = isNoteIncludedIn(set);
  return (notes2) => {
    return notes2.filter(isIncluded);
  };
}
var pcset_default = {
  get: get$b,
  chroma: chroma$3,
  num: num$1,
  intervals,
  chromas,
  isSupersetOf,
  isSubsetOf,
  isNoteIncludedIn,
  isEqual,
  filter,
  modes: modes$1,
  notes: notes$1,
  // deprecated
  pcset: pcset$1
};
function chromaRotations(chroma2) {
  const binary = chroma2.split("");
  return binary.map((_, i) => rotate(i, binary).join(""));
}
function chromaToPcset(chroma2) {
  const setNum = chromaToNumber(chroma2);
  const normalizedNum = chromaRotations(chroma2).map(chromaToNumber).filter((n) => n >= 2048).sort()[0];
  const normalized = setNumToChroma(normalizedNum);
  const intervals2 = chromaToIntervals(chroma2);
  return {
    empty: false,
    name: "",
    setNum,
    chroma: chroma2,
    normalized,
    intervals: intervals2
  };
}
function listToChroma(set) {
  if (set.length === 0) {
    return EmptyPcset.chroma;
  }
  let pitch;
  const binary = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < set.length; i++) {
    pitch = note$1(set[i]);
    if (pitch.empty) pitch = interval$1(set[i]);
    if (!pitch.empty) binary[pitch.chroma] = 1;
  }
  return binary.join("");
}

// index.ts

// data.ts
var CHORDS$1 = [
  // ==Major==
  ["1P 3M 5P", "major", "M ^  maj"],
  ["1P 3M 5P 7M", "major seventh", "maj7 \u0394 ma7 M7 Maj7 ^7"],
  ["1P 3M 5P 7M 9M", "major ninth", "maj9 \u03949 ^9"],
  ["1P 3M 5P 7M 9M 13M", "major thirteenth", "maj13 Maj13 ^13"],
  ["1P 3M 5P 6M", "sixth", "6 add6 add13 M6"],
  ["1P 3M 5P 6M 9M", "sixth added ninth", "6add9 6/9 69 M69"],
  ["1P 3M 6m 7M", "major seventh flat sixth", "M7b6 ^7b6"],
  [
    "1P 3M 5P 7M 11A",
    "major seventh sharp eleventh",
    "maj#4 \u0394#4 \u0394#11 M7#11 ^7#11 maj7#11"
  ],
  // ==Minor==
  // '''Normal'''
  ["1P 3m 5P", "minor", "m min -"],
  ["1P 3m 5P 7m", "minor seventh", "m7 min7 mi7 -7"],
  [
    "1P 3m 5P 7M",
    "minor/major seventh",
    "m/ma7 m/maj7 mM7 mMaj7 m/M7 -\u03947 m\u0394 -^7 -maj7"
  ],
  ["1P 3m 5P 6M", "minor sixth", "m6 -6"],
  ["1P 3m 5P 7m 9M", "minor ninth", "m9 -9"],
  ["1P 3m 5P 7M 9M", "minor/major ninth", "mM9 mMaj9 -^9"],
  ["1P 3m 5P 7m 9M 11P", "minor eleventh", "m11 -11"],
  ["1P 3m 5P 7m 9M 13M", "minor thirteenth", "m13 -13"],
  // '''Diminished'''
  ["1P 3m 5d", "diminished", "dim \xB0 o"],
  ["1P 3m 5d 7d", "diminished seventh", "dim7 \xB07 o7"],
  ["1P 3m 5d 7m", "half-diminished", "m7b5 \xF8 -7b5 h7 h"],
  // ==Dominant/Seventh==
  // '''Normal'''
  ["1P 3M 5P 7m", "dominant seventh", "7 dom"],
  ["1P 3M 5P 7m 9M", "dominant ninth", "9"],
  ["1P 3M 5P 7m 9M 13M", "dominant thirteenth", "13"],
  ["1P 3M 5P 7m 11A", "lydian dominant seventh", "7#11 7#4"],
  // '''Altered'''
  ["1P 3M 5P 7m 9m", "dominant flat ninth", "7b9"],
  ["1P 3M 5P 7m 9A", "dominant sharp ninth", "7#9"],
  ["1P 3M 7m 9m", "altered", "alt7"],
  // '''Suspended'''
  ["1P 4P 5P", "suspended fourth", "sus4 sus"],
  ["1P 2M 5P", "suspended second", "sus2"],
  ["1P 4P 5P 7m", "suspended fourth seventh", "7sus4 7sus"],
  ["1P 5P 7m 9M 11P", "eleventh", "11"],
  [
    "1P 4P 5P 7m 9m",
    "suspended fourth flat ninth",
    "b9sus phryg 7b9sus 7b9sus4"
  ],
  // ==Other==
  ["1P 5P", "fifth", "5"],
  ["1P 3M 5A", "augmented", "aug + +5 ^#5"],
  ["1P 3m 5A", "minor augmented", "m#5 -#5 m+"],
  ["1P 3M 5A 7M", "augmented seventh", "maj7#5 maj7+5 +maj7 ^7#5"],
  [
    "1P 3M 5P 7M 9M 11A",
    "major sharp eleventh (lydian)",
    "maj9#11 \u03949#11 ^9#11"
  ],
  // ==Legacy==
  ["1P 2M 4P 5P", "", "sus24 sus4add9"],
  ["1P 3M 5A 7M 9M", "", "maj9#5 Maj9#5"],
  ["1P 3M 5A 7m", "", "7#5 +7 7+ 7aug aug7"],
  ["1P 3M 5A 7m 9A", "", "7#5#9 7#9#5 7alt"],
  ["1P 3M 5A 7m 9M", "", "9#5 9+"],
  ["1P 3M 5A 7m 9M 11A", "", "9#5#11"],
  ["1P 3M 5A 7m 9m", "", "7#5b9 7b9#5"],
  ["1P 3M 5A 7m 9m 11A", "", "7#5b9#11"],
  ["1P 3M 5A 9A", "", "+add#9"],
  ["1P 3M 5A 9M", "", "M#5add9 +add9"],
  ["1P 3M 5P 6M 11A", "", "M6#11 M6b5 6#11 6b5"],
  ["1P 3M 5P 6M 7M 9M", "", "M7add13"],
  ["1P 3M 5P 6M 9M 11A", "", "69#11"],
  ["1P 3m 5P 6M 9M", "", "m69 -69"],
  ["1P 3M 5P 6m 7m", "", "7b6"],
  ["1P 3M 5P 7M 9A 11A", "", "maj7#9#11"],
  ["1P 3M 5P 7M 9M 11A 13M", "", "M13#11 maj13#11 M13+4 M13#4"],
  ["1P 3M 5P 7M 9m", "", "M7b9"],
  ["1P 3M 5P 7m 11A 13m", "", "7#11b13 7b5b13"],
  ["1P 3M 5P 7m 13M", "", "7add6 67 7add13"],
  ["1P 3M 5P 7m 9A 11A", "", "7#9#11 7b5#9 7#9b5"],
  ["1P 3M 5P 7m 9A 11A 13M", "", "13#9#11"],
  ["1P 3M 5P 7m 9A 11A 13m", "", "7#9#11b13"],
  ["1P 3M 5P 7m 9A 13M", "", "13#9"],
  ["1P 3M 5P 7m 9A 13m", "", "7#9b13"],
  ["1P 3M 5P 7m 9M 11A", "", "9#11 9+4 9#4"],
  ["1P 3M 5P 7m 9M 11A 13M", "", "13#11 13+4 13#4"],
  ["1P 3M 5P 7m 9M 11A 13m", "", "9#11b13 9b5b13"],
  ["1P 3M 5P 7m 9m 11A", "", "7b9#11 7b5b9 7b9b5"],
  ["1P 3M 5P 7m 9m 11A 13M", "", "13b9#11"],
  ["1P 3M 5P 7m 9m 11A 13m", "", "7b9b13#11 7b9#11b13 7b5b9b13"],
  ["1P 3M 5P 7m 9m 13M", "", "13b9"],
  ["1P 3M 5P 7m 9m 13m", "", "7b9b13"],
  ["1P 3M 5P 7m 9m 9A", "", "7b9#9"],
  ["1P 3M 5P 9M", "", "Madd9 2 add9 add2"],
  ["1P 3M 5P 9m", "", "Maddb9"],
  ["1P 3M 5d", "", "Mb5"],
  ["1P 3M 5d 6M 7m 9M", "", "13b5"],
  ["1P 3M 5d 7M", "", "M7b5"],
  ["1P 3M 5d 7M 9M", "", "M9b5"],
  ["1P 3M 5d 7m", "", "7b5"],
  ["1P 3M 5d 7m 9M", "", "9b5"],
  ["1P 3M 7m", "", "7no5"],
  ["1P 3M 7m 13m", "", "7b13"],
  ["1P 3M 7m 9M", "", "9no5"],
  ["1P 3M 7m 9M 13M", "", "13no5"],
  ["1P 3M 7m 9M 13m", "", "9b13"],
  ["1P 3m 4P 5P", "", "madd4"],
  ["1P 3m 5P 6m 7M", "", "mMaj7b6"],
  ["1P 3m 5P 6m 7M 9M", "", "mMaj9b6"],
  ["1P 3m 5P 7m 11P", "", "m7add11 m7add4"],
  ["1P 3m 5P 9M", "", "madd9"],
  ["1P 3m 5d 6M 7M", "", "o7M7"],
  ["1P 3m 5d 7M", "", "oM7"],
  ["1P 3m 6m 7M", "", "mb6M7"],
  ["1P 3m 6m 7m", "", "m7#5"],
  ["1P 3m 6m 7m 9M", "", "m9#5"],
  ["1P 3m 5A 7m 9M 11P", "", "m11A"],
  ["1P 3m 6m 9m", "", "mb6b9"],
  ["1P 2M 3m 5d 7m", "", "m9b5"],
  ["1P 4P 5A 7M", "", "M7#5sus4"],
  ["1P 4P 5A 7M 9M", "", "M9#5sus4"],
  ["1P 4P 5A 7m", "", "7#5sus4"],
  ["1P 4P 5P 7M", "", "M7sus4"],
  ["1P 4P 5P 7M 9M", "", "M9sus4"],
  ["1P 4P 5P 7m 9M", "", "9sus4 9sus"],
  ["1P 4P 5P 7m 9M 13M", "", "13sus4 13sus"],
  ["1P 4P 5P 7m 9m 13m", "", "7sus4b9b13 7b9b13sus4"],
  ["1P 4P 7m 10m", "", "4 quartal"],
  ["1P 5P 7m 9m 11P", "", "11b9"]
];
var data_default$3 = CHORDS$1;

// index.ts
({
  ...EmptyPcset,
  name: "",
  quality: "Unknown",
  intervals: [],
  aliases: []
});
var dictionary$2 = [];
var index$3 = {};
function all$3() {
  return dictionary$2.slice();
}
function add$4(intervals, aliases, fullName) {
  const quality = getQuality$1(intervals);
  const chord = {
    ...get$b(intervals),
    name: fullName || "",
    quality,
    intervals,
    aliases
  };
  dictionary$2.push(chord);
  if (chord.name) {
    index$3[chord.name] = chord;
  }
  index$3[chord.setNum] = chord;
  index$3[chord.chroma] = chord;
  chord.aliases.forEach((alias) => addAlias$2(chord, alias));
}
function addAlias$2(chord, alias) {
  index$3[alias] = chord;
}
function getQuality$1(intervals) {
  const has = (interval) => intervals.indexOf(interval) !== -1;
  return has("5A") ? "Augmented" : has("3M") ? "Major" : has("5d") ? "Diminished" : has("3m") ? "Minor" : "Unknown";
}
data_default$3.forEach(
  ([ivls, fullName, names2]) => add$4(ivls.split(" "), names2.split(" "), fullName)
);
dictionary$2.sort((a, b) => a.setNum - b.setNum);

// index.ts
var namedSet = (notes) => {
  const pcToName = notes.reduce((record, n) => {
    const chroma = note$1(n).chroma;
    if (chroma !== undefined) {
      record[chroma] = record[chroma] || note$1(n).name;
    }
    return record;
  }, {});
  return (chroma) => pcToName[chroma];
};
function detect$1(source, options = {}) {
  const notes = source.map((n) => note$1(n).pc).filter((x) => x);
  if (note$1.length === 0) {
    return [];
  }
  const found = findMatches(notes, 1, options);
  return found.filter((chord) => chord.weight).sort((a, b) => b.weight - a.weight).map((chord) => chord.name);
}
var BITMASK = {
  // 3m 000100000000
  // 3M 000010000000
  anyThirds: 384,
  // 5P 000000010000
  perfectFifth: 16,
  // 5d 000000100000
  // 5A 000000001000
  nonPerfectFifths: 40,
  anySeventh: 3
};
var testChromaNumber = (bitmask) => (chromaNumber) => Boolean(chromaNumber & bitmask);
var hasAnyThird = testChromaNumber(BITMASK.anyThirds);
var hasPerfectFifth = testChromaNumber(BITMASK.perfectFifth);
var hasAnySeventh = testChromaNumber(BITMASK.anySeventh);
var hasNonPerfectFifth = testChromaNumber(BITMASK.nonPerfectFifths);
function hasAnyThirdAndPerfectFifthAndAnySeventh(chordType) {
  const chromaNumber = parseInt(chordType.chroma, 2);
  return hasAnyThird(chromaNumber) && hasPerfectFifth(chromaNumber) && hasAnySeventh(chromaNumber);
}
function withPerfectFifth(chroma) {
  const chromaNumber = parseInt(chroma, 2);
  return hasNonPerfectFifth(chromaNumber) ? chroma : (chromaNumber | 16).toString(2);
}
function findMatches(notes, weight, options) {
  const tonic = notes[0];
  const tonicChroma = note$1(tonic).chroma;
  const noteName = namedSet(notes);
  const allModes = modes$1(notes, false);
  const found = [];
  allModes.forEach((mode, index) => {
    const modeWithPerfectFifth = options.assumePerfectFifth && withPerfectFifth(mode);
    const chordTypes = all$3().filter((chordType) => {
      if (options.assumePerfectFifth && hasAnyThirdAndPerfectFifthAndAnySeventh(chordType)) {
        return chordType.chroma === modeWithPerfectFifth;
      }
      return chordType.chroma === mode;
    });
    chordTypes.forEach((chordType) => {
      const chordName = chordType.aliases[0];
      const baseNote = noteName(index);
      const isInversion = index !== tonicChroma;
      if (isInversion) {
        found.push({
          weight: 0.5 * weight,
          name: `${baseNote}${chordName}/${tonic}`
        });
      } else {
        found.push({ weight: 1 * weight, name: `${baseNote}${chordName}` });
      }
    });
  });
  return found;
}

// index.ts
function isNamedPitch(src) {
  return src !== null && typeof src === "object" && "name" in src && typeof src.name === "string" ? true : false;
}
var SIZES$1 = [0, 2, 4, 5, 7, 9, 11];
var chroma$2 = ({ step, alt }) => (SIZES$1[step] + alt + 120) % 12;
var height = ({ step, alt, oct, dir = 1 }) => dir * (SIZES$1[step] + alt + 12 * (oct === undefined ? -100 : oct));
var midi$1 = (pitch2) => {
  const h = height(pitch2);
  return pitch2.oct !== undefined && h >= -12 && h <= 115 ? h + 12 : null;
};
function isPitch(pitch2) {
  return pitch2 !== null && typeof pitch2 === "object" && "step" in pitch2 && typeof pitch2.step === "number" && "alt" in pitch2 && typeof pitch2.alt === "number" ? true : false;
}
var FIFTHS = [0, 2, 4, -1, 1, 3, 5];
var STEPS_TO_OCTS = FIFTHS.map(
  (fifths) => Math.floor(fifths * 7 / 12)
);
function coordinates(pitch2) {
  const { step, alt, oct, dir = 1 } = pitch2;
  const f = FIFTHS[step] + 7 * alt;
  if (oct === undefined) {
    return [dir * f];
  }
  const o = oct - STEPS_TO_OCTS[step] - 4 * alt;
  return [dir * f, dir * o];
}
var FIFTHS_TO_STEPS = [3, 0, 4, 1, 5, 2, 6];
function pitch(coord) {
  const [f, o, dir] = coord;
  const step = FIFTHS_TO_STEPS[unaltered(f)];
  const alt = Math.floor((f + 1) / 7);
  if (o === undefined) {
    return { step, alt, dir };
  }
  const oct = o + 4 * alt + STEPS_TO_OCTS[step];
  return { step, alt, oct, dir };
}
function unaltered(f) {
  const i = (f + 1) % 7;
  return i < 0 ? 7 + i : i;
}

// index.ts
var fillStr$2 = (s, n) => Array(Math.abs(n) + 1).join(s);
var NoInterval = { empty: true, name: "", acc: "" };
var INTERVAL_TONAL_REGEX = "([-+]?\\d+)(d{1,4}|m|M|P|A{1,4})";
var INTERVAL_SHORTHAND_REGEX = "(AA|A|P|M|m|d|dd)([-+]?\\d+)";
var REGEX$4 = new RegExp(
  "^" + INTERVAL_TONAL_REGEX + "|" + INTERVAL_SHORTHAND_REGEX + "$"
);
function tokenizeInterval(str) {
  const m = REGEX$4.exec(`${str}`);
  if (m === null) {
    return ["", ""];
  }
  return m[1] ? [m[1], m[2]] : [m[4], m[3]];
}
var cache$2 = {};
function interval(src) {
  return typeof src === "string" ? cache$2[src] || (cache$2[src] = parse$3(src)) : isPitch(src) ? interval(pitchName$1(src)) : isNamedPitch(src) ? interval(src.name) : NoInterval;
}
var SIZES = [0, 2, 4, 5, 7, 9, 11];
var TYPES = "PMMPPMM";
function parse$3(str) {
  const tokens = tokenizeInterval(str);
  if (tokens[0] === "") {
    return NoInterval;
  }
  const num = +tokens[0];
  const q = tokens[1];
  const step = (Math.abs(num) - 1) % 7;
  const t = TYPES[step];
  if (t === "M" && q === "P") {
    return NoInterval;
  }
  const type = t === "M" ? "majorable" : "perfectable";
  const name = "" + num + q;
  const dir = num < 0 ? -1 : 1;
  const simple = num === 8 || num === -8 ? num : dir * (step + 1);
  const alt = qToAlt(type, q);
  const oct = Math.floor((Math.abs(num) - 1) / 7);
  const semitones = dir * (SIZES[step] + alt + 12 * oct);
  const chroma = (dir * (SIZES[step] + alt) % 12 + 12) % 12;
  const coord = coordinates({ step, alt, oct, dir });
  return {
    empty: false,
    name,
    num,
    q,
    step,
    alt,
    dir,
    type,
    simple,
    semitones,
    chroma,
    coord,
    oct
  };
}
function coordToInterval(coord, forceDescending) {
  const [f, o = 0] = coord;
  const isDescending = f * 7 + o * 12 < 0;
  const ivl = forceDescending || isDescending ? [-f, -o, -1] : [f, o, 1];
  return interval(pitch(ivl));
}
function qToAlt(type, q) {
  return q === "M" && type === "majorable" || q === "P" && type === "perfectable" ? 0 : q === "m" && type === "majorable" ? -1 : /^A+$/.test(q) ? q.length : /^d+$/.test(q) ? -1 * (type === "perfectable" ? q.length : q.length + 1) : 0;
}
function pitchName$1(props) {
  const { step, alt, oct = 0, dir } = props;
  if (!dir) {
    return "";
  }
  const calcNum = step + 1 + 7 * oct;
  const num = calcNum === 0 ? step + 1 : calcNum;
  const d = dir < 0 ? "-" : "";
  const type = TYPES[step] === "M" ? "majorable" : "perfectable";
  const name = d + num + altToQ(type, alt);
  return name;
}
function altToQ(type, alt) {
  if (alt === 0) {
    return type === "majorable" ? "M" : "P";
  } else if (alt === -1 && type === "majorable") {
    return "m";
  } else if (alt > 0) {
    return fillStr$2("A", alt);
  } else {
    return fillStr$2("d", type === "perfectable" ? alt : alt + 1);
  }
}

// index.ts
var fillStr$1 = (s, n) => Array(Math.abs(n) + 1).join(s);
var NoNote = { empty: true, name: "", pc: "", acc: "" };
var cache$1 = /* @__PURE__ */ new Map();
var stepToLetter = (step) => "CDEFGAB".charAt(step);
var altToAcc = (alt) => alt < 0 ? fillStr$1("b", -alt) : fillStr$1("#", alt);
var accToAlt = (acc) => acc[0] === "b" ? -acc.length : acc.length;
function note(src) {
  const stringSrc = JSON.stringify(src);
  const cached = cache$1.get(stringSrc);
  if (cached) {
    return cached;
  }
  const value = typeof src === "string" ? parse$2(src) : isPitch(src) ? note(pitchName(src)) : isNamedPitch(src) ? note(src.name) : NoNote;
  cache$1.set(stringSrc, value);
  return value;
}
var REGEX$3 = /^([a-gA-G]?)(#{1,}|b{1,}|x{1,}|)(-?\d*)\s*(.*)$/;
function tokenizeNote(str) {
  const m = REGEX$3.exec(str);
  return m ? [m[1].toUpperCase(), m[2].replace(/x/g, "##"), m[3], m[4]] : ["", "", "", ""];
}
function coordToNote(noteCoord) {
  return note(pitch(noteCoord));
}
var mod = (n, m) => (n % m + m) % m;
var SEMI = [0, 2, 4, 5, 7, 9, 11];
function parse$2(noteName) {
  const tokens = tokenizeNote(noteName);
  if (tokens[0] === "" || tokens[3] !== "") {
    return NoNote;
  }
  const letter = tokens[0];
  const acc = tokens[1];
  const octStr = tokens[2];
  const step = (letter.charCodeAt(0) + 3) % 7;
  const alt = accToAlt(acc);
  const oct = octStr.length ? +octStr : undefined;
  const coord = coordinates({ step, alt, oct });
  const name = letter + acc + octStr;
  const pc = letter + acc;
  const chroma = (SEMI[step] + alt + 120) % 12;
  const height = oct === undefined ? mod(SEMI[step] + alt, 12) - 12 * 99 : SEMI[step] + alt + 12 * (oct + 1);
  const midi = height >= 0 && height <= 127 ? height : null;
  const freq = oct === undefined ? null : Math.pow(2, (height - 69) / 12) * 440;
  return {
    empty: false,
    acc,
    alt,
    chroma,
    coord,
    freq,
    height,
    letter,
    midi,
    name,
    oct,
    pc,
    step
  };
}
function pitchName(props) {
  const { step, alt, oct } = props;
  const letter = stepToLetter(step);
  if (!letter) {
    return "";
  }
  const pc = letter + altToAcc(alt);
  return oct || oct === 0 ? pc + oct : pc;
}

// index.ts
function transpose$3(noteName, intervalName) {
  const note$1 = note(noteName);
  const intervalCoord = Array.isArray(intervalName) ? intervalName : interval(intervalName).coord;
  if (note$1.empty || !intervalCoord || intervalCoord.length < 2) {
    return "";
  }
  const noteCoord = note$1.coord;
  const tr = noteCoord.length === 1 ? [noteCoord[0] + intervalCoord[0]] : [noteCoord[0] + intervalCoord[0], noteCoord[1] + intervalCoord[1]];
  return coordToNote(tr).name;
}
function tonicIntervalsTransposer(intervals, tonic) {
  const len = intervals.length;
  return (normalized) => {
    if (!tonic)
      return "";
    const index = normalized < 0 ? (len - -normalized % len) % len : normalized % len;
    const octaves = Math.floor(normalized / len);
    const root = transpose$3(tonic, [0, octaves]);
    return transpose$3(root, intervals[index]);
  };
}
function distance$3(fromNote, toNote) {
  const from = note(fromNote);
  const to = note(toNote);
  if (from.empty || to.empty) {
    return "";
  }
  const fcoord = from.coord;
  const tcoord = to.coord;
  const fifths = tcoord[0] - fcoord[0];
  const octs = fcoord.length === 2 && tcoord.length === 2 ? tcoord[1] - fcoord[1] : -Math.floor(fifths * 7 / 12);
  const forceDescending = to.height === from.height && to.midi !== null && from.midi !== null && from.step > to.step;
  return coordToInterval([fifths, octs], forceDescending).name;
}

// index.ts
var fillStr = (s, n) => Array(Math.abs(n) + 1).join(s);
function deprecate(original, alternative, fn) {
  return function(...args) {
    console.warn(`${original} is deprecated. Use ${alternative}.`);
    return fn.apply(this, args);
  };
}
var isNamed = deprecate("isNamed", "isNamedPitch", isNamedPitch);

const Core = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  accToAlt,
  altToAcc,
  chroma: chroma$2,
  coordToInterval,
  coordToNote,
  coordinates,
  deprecate,
  distance: distance$3,
  fillStr,
  height,
  interval,
  isNamed,
  isNamedPitch,
  isPitch,
  midi: midi$1,
  note,
  pitch,
  stepToLetter,
  tokenizeInterval,
  tokenizeNote,
  tonicIntervalsTransposer,
  transpose: transpose$3
}, Symbol.toStringTag, { value: 'Module' }));

// index.ts

// data.ts
var CHORDS = [
  ["1P 3M 5P", "major", "M ^  maj"],
  ["1P 3M 5P 7M", "major seventh", "maj7 \u0394 ma7 M7 Maj7 ^7"],
  ["1P 3M 5P 7M 9M", "major ninth", "maj9 \u03949 ^9"],
  ["1P 3M 5P 7M 9M 13M", "major thirteenth", "maj13 Maj13 ^13"],
  ["1P 3M 5P 6M", "sixth", "6 add6 add13 M6"],
  ["1P 3M 5P 6M 9M", "sixth added ninth", "6add9 6/9 69 M69"],
  ["1P 3M 6m 7M", "major seventh flat sixth", "M7b6 ^7b6"],
  [
    "1P 3M 5P 7M 11A",
    "major seventh sharp eleventh",
    "maj#4 \u0394#4 \u0394#11 M7#11 ^7#11 maj7#11"
  ],
  ["1P 3m 5P", "minor", "m min -"],
  ["1P 3m 5P 7m", "minor seventh", "m7 min7 mi7 -7"],
  [
    "1P 3m 5P 7M",
    "minor/major seventh",
    "m/ma7 m/maj7 mM7 mMaj7 m/M7 -\u03947 m\u0394 -^7"
  ],
  ["1P 3m 5P 6M", "minor sixth", "m6 -6"],
  ["1P 3m 5P 7m 9M", "minor ninth", "m9 -9"],
  ["1P 3m 5P 7M 9M", "minor/major ninth", "mM9 mMaj9 -^9"],
  ["1P 3m 5P 7m 9M 11P", "minor eleventh", "m11 -11"],
  ["1P 3m 5P 7m 9M 13M", "minor thirteenth", "m13 -13"],
  ["1P 3m 5d", "diminished", "dim \xB0 o"],
  ["1P 3m 5d 7d", "diminished seventh", "dim7 \xB07 o7"],
  ["1P 3m 5d 7m", "half-diminished", "m7b5 \xF8 -7b5 h7 h"],
  ["1P 3M 5P 7m", "dominant seventh", "7 dom"],
  ["1P 3M 5P 7m 9M", "dominant ninth", "9"],
  ["1P 3M 5P 7m 9M 13M", "dominant thirteenth", "13"],
  ["1P 3M 5P 7m 11A", "lydian dominant seventh", "7#11 7#4"],
  ["1P 3M 5P 7m 9m", "dominant flat ninth", "7b9"],
  ["1P 3M 5P 7m 9A", "dominant sharp ninth", "7#9"],
  ["1P 3M 7m 9m", "altered", "alt7"],
  ["1P 4P 5P", "suspended fourth", "sus4 sus"],
  ["1P 2M 5P", "suspended second", "sus2"],
  ["1P 4P 5P 7m", "suspended fourth seventh", "7sus4 7sus"],
  ["1P 5P 7m 9M 11P", "eleventh", "11"],
  [
    "1P 4P 5P 7m 9m",
    "suspended fourth flat ninth",
    "b9sus phryg 7b9sus 7b9sus4"
  ],
  ["1P 5P", "fifth", "5"],
  ["1P 3M 5A", "augmented", "aug + +5 ^#5"],
  ["1P 3m 5A", "minor augmented", "m#5 -#5 m+"],
  ["1P 3M 5A 7M", "augmented seventh", "maj7#5 maj7+5 +maj7 ^7#5"],
  [
    "1P 3M 5P 7M 9M 11A",
    "major sharp eleventh (lydian)",
    "maj9#11 \u03949#11 ^9#11"
  ],
  ["1P 2M 4P 5P", "", "sus24 sus4add9"],
  ["1P 3M 5A 7M 9M", "", "maj9#5 Maj9#5"],
  ["1P 3M 5A 7m", "", "7#5 +7 7+ 7aug aug7"],
  ["1P 3M 5A 7m 9A", "", "7#5#9 7#9#5 7alt"],
  ["1P 3M 5A 7m 9M", "", "9#5 9+"],
  ["1P 3M 5A 7m 9M 11A", "", "9#5#11"],
  ["1P 3M 5A 7m 9m", "", "7#5b9 7b9#5"],
  ["1P 3M 5A 7m 9m 11A", "", "7#5b9#11"],
  ["1P 3M 5A 9A", "", "+add#9"],
  ["1P 3M 5A 9M", "", "M#5add9 +add9"],
  ["1P 3M 5P 6M 11A", "", "M6#11 M6b5 6#11 6b5"],
  ["1P 3M 5P 6M 7M 9M", "", "M7add13"],
  ["1P 3M 5P 6M 9M 11A", "", "69#11"],
  ["1P 3m 5P 6M 9M", "", "m69 -69"],
  ["1P 3M 5P 6m 7m", "", "7b6"],
  ["1P 3M 5P 7M 9A 11A", "", "maj7#9#11"],
  ["1P 3M 5P 7M 9M 11A 13M", "", "M13#11 maj13#11 M13+4 M13#4"],
  ["1P 3M 5P 7M 9m", "", "M7b9"],
  ["1P 3M 5P 7m 11A 13m", "", "7#11b13 7b5b13"],
  ["1P 3M 5P 7m 13M", "", "7add6 67 7add13"],
  ["1P 3M 5P 7m 9A 11A", "", "7#9#11 7b5#9 7#9b5"],
  ["1P 3M 5P 7m 9A 11A 13M", "", "13#9#11"],
  ["1P 3M 5P 7m 9A 11A 13m", "", "7#9#11b13"],
  ["1P 3M 5P 7m 9A 13M", "", "13#9"],
  ["1P 3M 5P 7m 9A 13m", "", "7#9b13"],
  ["1P 3M 5P 7m 9M 11A", "", "9#11 9+4 9#4"],
  ["1P 3M 5P 7m 9M 11A 13M", "", "13#11 13+4 13#4"],
  ["1P 3M 5P 7m 9M 11A 13m", "", "9#11b13 9b5b13"],
  ["1P 3M 5P 7m 9m 11A", "", "7b9#11 7b5b9 7b9b5"],
  ["1P 3M 5P 7m 9m 11A 13M", "", "13b9#11"],
  ["1P 3M 5P 7m 9m 11A 13m", "", "7b9b13#11 7b9#11b13 7b5b9b13"],
  ["1P 3M 5P 7m 9m 13M", "", "13b9"],
  ["1P 3M 5P 7m 9m 13m", "", "7b9b13"],
  ["1P 3M 5P 7m 9m 9A", "", "7b9#9"],
  ["1P 3M 5P 9M", "", "Madd9 2 add9 add2"],
  ["1P 3M 5P 9m", "", "Maddb9"],
  ["1P 3M 5d", "", "Mb5"],
  ["1P 3M 5d 6M 7m 9M", "", "13b5"],
  ["1P 3M 5d 7M", "", "M7b5"],
  ["1P 3M 5d 7M 9M", "", "M9b5"],
  ["1P 3M 5d 7m", "", "7b5"],
  ["1P 3M 5d 7m 9M", "", "9b5"],
  ["1P 3M 7m", "", "7no5"],
  ["1P 3M 7m 13m", "", "7b13"],
  ["1P 3M 7m 9M", "", "9no5"],
  ["1P 3M 7m 9M 13M", "", "13no5"],
  ["1P 3M 7m 9M 13m", "", "9b13"],
  ["1P 3m 4P 5P", "", "madd4"],
  ["1P 3m 5P 6m 7M", "", "mMaj7b6"],
  ["1P 3m 5P 6m 7M 9M", "", "mMaj9b6"],
  ["1P 3m 5P 7m 11P", "", "m7add11 m7add4"],
  ["1P 3m 5P 9M", "", "madd9"],
  ["1P 3m 5d 6M 7M", "", "o7M7"],
  ["1P 3m 5d 7M", "", "oM7"],
  ["1P 3m 6m 7M", "", "mb6M7"],
  ["1P 3m 6m 7m", "", "m7#5"],
  ["1P 3m 6m 7m 9M", "", "m9#5"],
  ["1P 3m 5A 7m 9M 11P", "", "m11A"],
  ["1P 3m 6m 9m", "", "mb6b9"],
  ["1P 2M 3m 5d 7m", "", "m9b5"],
  ["1P 4P 5A 7M", "", "M7#5sus4"],
  ["1P 4P 5A 7M 9M", "", "M9#5sus4"],
  ["1P 4P 5A 7m", "", "7#5sus4"],
  ["1P 4P 5P 7M", "", "M7sus4"],
  ["1P 4P 5P 7M 9M", "", "M9sus4"],
  ["1P 4P 5P 7m 9M", "", "9sus4 9sus"],
  ["1P 4P 5P 7m 9M 13M", "", "13sus4 13sus"],
  ["1P 4P 5P 7m 9m 13m", "", "7sus4b9b13 7b9b13sus4"],
  ["1P 4P 7m 10m", "", "4 quartal"],
  ["1P 5P 7m 9m 11P", "", "11b9"]
];
var data_default$2 = CHORDS;

// index.ts
var NoChordType = {
  ...EmptyPcset,
  name: "",
  quality: "Unknown",
  intervals: [],
  aliases: []
};
var dictionary$1 = [];
var index$2 = {};
function get$a(type) {
  return index$2[type] || NoChordType;
}
var chordType = deprecate("ChordType.chordType", "ChordType.get", get$a);
function names$8() {
  return dictionary$1.map((chord) => chord.name).filter((x) => x);
}
function symbols() {
  return dictionary$1.map((chord) => chord.aliases[0]).filter((x) => x);
}
function keys$1() {
  return Object.keys(index$2);
}
function all$2() {
  return dictionary$1.slice();
}
var entries$2 = deprecate("ChordType.entries", "ChordType.all", all$2);
function removeAll$1() {
  dictionary$1 = [];
  index$2 = {};
}
function add$3(intervals, aliases, fullName) {
  const quality = getQuality(intervals);
  const chord = {
    ...get$b(intervals),
    name: fullName || "",
    quality,
    intervals,
    aliases
  };
  dictionary$1.push(chord);
  if (chord.name) {
    index$2[chord.name] = chord;
  }
  index$2[chord.setNum] = chord;
  index$2[chord.chroma] = chord;
  chord.aliases.forEach((alias) => addAlias$1(chord, alias));
}
function addAlias$1(chord, alias) {
  index$2[alias] = chord;
}
function getQuality(intervals) {
  const has = (interval) => intervals.indexOf(interval) !== -1;
  return has("5A") ? "Augmented" : has("3M") ? "Major" : has("5d") ? "Diminished" : has("3m") ? "Minor" : "Unknown";
}
data_default$2.forEach(
  ([ivls, fullName, names2]) => add$3(ivls.split(" "), names2.split(" "), fullName)
);
dictionary$1.sort((a, b) => a.setNum - b.setNum);
var chord_type_default = {
  names: names$8,
  symbols,
  get: get$a,
  all: all$2,
  add: add$3,
  removeAll: removeAll$1,
  keys: keys$1,
  entries: entries$2,
  chordType
};

// index.ts

// data.ts
var SCALES = [
  // Basic scales
  ["1P 2M 3M 5P 6M", "major pentatonic", "pentatonic"],
  ["1P 2M 3M 4P 5P 6M 7M", "major", "ionian"],
  ["1P 2M 3m 4P 5P 6m 7m", "minor", "aeolian"],
  // Jazz common scales
  ["1P 2M 3m 3M 5P 6M", "major blues"],
  ["1P 3m 4P 5d 5P 7m", "minor blues", "blues"],
  ["1P 2M 3m 4P 5P 6M 7M", "melodic minor"],
  ["1P 2M 3m 4P 5P 6m 7M", "harmonic minor"],
  ["1P 2M 3M 4P 5P 6M 7m 7M", "bebop"],
  ["1P 2M 3m 4P 5d 6m 6M 7M", "diminished", "whole-half diminished"],
  // Modes
  ["1P 2M 3m 4P 5P 6M 7m", "dorian"],
  ["1P 2M 3M 4A 5P 6M 7M", "lydian"],
  ["1P 2M 3M 4P 5P 6M 7m", "mixolydian", "dominant"],
  ["1P 2m 3m 4P 5P 6m 7m", "phrygian"],
  ["1P 2m 3m 4P 5d 6m 7m", "locrian"],
  // 5-note scales
  ["1P 3M 4P 5P 7M", "ionian pentatonic"],
  ["1P 3M 4P 5P 7m", "mixolydian pentatonic", "indian"],
  ["1P 2M 4P 5P 6M", "ritusen"],
  ["1P 2M 4P 5P 7m", "egyptian"],
  ["1P 3M 4P 5d 7m", "neopolitan major pentatonic"],
  ["1P 3m 4P 5P 6m", "vietnamese 1"],
  ["1P 2m 3m 5P 6m", "pelog"],
  ["1P 2m 4P 5P 6m", "kumoijoshi"],
  ["1P 2M 3m 5P 6m", "hirajoshi"],
  ["1P 2m 4P 5d 7m", "iwato"],
  ["1P 2m 4P 5P 7m", "in-sen"],
  ["1P 3M 4A 5P 7M", "lydian pentatonic", "chinese"],
  ["1P 3m 4P 6m 7m", "malkos raga"],
  ["1P 3m 4P 5d 7m", "locrian pentatonic", "minor seven flat five pentatonic"],
  ["1P 3m 4P 5P 7m", "minor pentatonic", "vietnamese 2"],
  ["1P 3m 4P 5P 6M", "minor six pentatonic"],
  ["1P 2M 3m 5P 6M", "flat three pentatonic", "kumoi"],
  ["1P 2M 3M 5P 6m", "flat six pentatonic"],
  ["1P 2m 3M 5P 6M", "scriabin"],
  ["1P 3M 5d 6m 7m", "whole tone pentatonic"],
  ["1P 3M 4A 5A 7M", "lydian #5P pentatonic"],
  ["1P 3M 4A 5P 7m", "lydian dominant pentatonic"],
  ["1P 3m 4P 5P 7M", "minor #7M pentatonic"],
  ["1P 3m 4d 5d 7m", "super locrian pentatonic"],
  // 6-note scales
  ["1P 2M 3m 4P 5P 7M", "minor hexatonic"],
  ["1P 2A 3M 5P 5A 7M", "augmented"],
  ["1P 2M 4P 5P 6M 7m", "piongio"],
  ["1P 2m 3M 4A 6M 7m", "prometheus neopolitan"],
  ["1P 2M 3M 4A 6M 7m", "prometheus"],
  ["1P 2m 3M 5d 6m 7m", "mystery #1"],
  ["1P 2m 3M 4P 5A 6M", "six tone symmetric"],
  ["1P 2M 3M 4A 5A 6A", "whole tone", "messiaen's mode #1"],
  ["1P 2m 4P 4A 5P 7M", "messiaen's mode #5"],
  // 7-note scales
  ["1P 2M 3M 4P 5d 6m 7m", "locrian major", "arabian"],
  ["1P 2m 3M 4A 5P 6m 7M", "double harmonic lydian"],
  [
    "1P 2m 2A 3M 4A 6m 7m",
    "altered",
    "super locrian",
    "diminished whole tone",
    "pomeroy"
  ],
  ["1P 2M 3m 4P 5d 6m 7m", "locrian #2", "half-diminished", "aeolian b5"],
  [
    "1P 2M 3M 4P 5P 6m 7m",
    "mixolydian b6",
    "melodic minor fifth mode",
    "hindu"
  ],
  ["1P 2M 3M 4A 5P 6M 7m", "lydian dominant", "lydian b7", "overtone"],
  ["1P 2M 3M 4A 5A 6M 7M", "lydian augmented"],
  [
    "1P 2m 3m 4P 5P 6M 7m",
    "dorian b2",
    "phrygian #6",
    "melodic minor second mode"
  ],
  [
    "1P 2m 3m 4d 5d 6m 7d",
    "ultralocrian",
    "superlocrian bb7",
    "superlocrian diminished"
  ],
  ["1P 2m 3m 4P 5d 6M 7m", "locrian 6", "locrian natural 6", "locrian sharp 6"],
  ["1P 2A 3M 4P 5P 5A 7M", "augmented heptatonic"],
  // Source https://en.wikipedia.org/wiki/Ukrainian_Dorian_scale
  [
    "1P 2M 3m 4A 5P 6M 7m",
    "dorian #4",
    "ukrainian dorian",
    "romanian minor",
    "altered dorian"
  ],
  ["1P 2M 3m 4A 5P 6M 7M", "lydian diminished"],
  ["1P 2M 3M 4A 5A 7m 7M", "leading whole tone"],
  ["1P 2M 3M 4A 5P 6m 7m", "lydian minor"],
  ["1P 2m 3M 4P 5P 6m 7m", "phrygian dominant", "spanish", "phrygian major"],
  ["1P 2m 3m 4P 5P 6m 7M", "balinese"],
  ["1P 2m 3m 4P 5P 6M 7M", "neopolitan major"],
  ["1P 2M 3M 4P 5P 6m 7M", "harmonic major"],
  ["1P 2m 3M 4P 5P 6m 7M", "double harmonic major", "gypsy"],
  ["1P 2M 3m 4A 5P 6m 7M", "hungarian minor"],
  ["1P 2A 3M 4A 5P 6M 7m", "hungarian major"],
  ["1P 2m 3M 4P 5d 6M 7m", "oriental"],
  ["1P 2m 3m 3M 4A 5P 7m", "flamenco"],
  ["1P 2m 3m 4A 5P 6m 7M", "todi raga"],
  ["1P 2m 3M 4P 5d 6m 7M", "persian"],
  ["1P 2m 3M 5d 6m 7m 7M", "enigmatic"],
  [
    "1P 2M 3M 4P 5A 6M 7M",
    "major augmented",
    "major #5",
    "ionian augmented",
    "ionian #5"
  ],
  ["1P 2A 3M 4A 5P 6M 7M", "lydian #9"],
  // 8-note scales
  ["1P 2m 2M 4P 4A 5P 6m 7M", "messiaen's mode #4"],
  ["1P 2m 3M 4P 4A 5P 6m 7M", "purvi raga"],
  ["1P 2m 3m 3M 4P 5P 6m 7m", "spanish heptatonic"],
  ["1P 2M 3m 3M 4P 5P 6M 7m", "bebop minor"],
  ["1P 2M 3M 4P 5P 5A 6M 7M", "bebop major"],
  ["1P 2m 3m 4P 5d 5P 6m 7m", "bebop locrian"],
  ["1P 2M 3m 4P 5P 6m 7m 7M", "minor bebop"],
  ["1P 2M 3M 4P 5d 5P 6M 7M", "ichikosucho"],
  ["1P 2M 3m 4P 5P 6m 6M 7M", "minor six diminished"],
  [
    "1P 2m 3m 3M 4A 5P 6M 7m",
    "half-whole diminished",
    "dominant diminished",
    "messiaen's mode #2"
  ],
  ["1P 3m 3M 4P 5P 6M 7m 7M", "kafi raga"],
  ["1P 2M 3M 4P 4A 5A 6A 7M", "messiaen's mode #6"],
  // 9-note scales
  ["1P 2M 3m 3M 4P 5d 5P 6M 7m", "composite blues"],
  ["1P 2M 3m 3M 4A 5P 6m 7m 7M", "messiaen's mode #3"],
  // 10-note scales
  ["1P 2m 2M 3m 4P 4A 5P 6m 6M 7M", "messiaen's mode #7"],
  // 12-note scales
  ["1P 2m 2M 3m 3M 4P 5d 5P 6m 6M 7m 7M", "chromatic"]
];
var data_default$1 = SCALES;

// index.ts
var NoScaleType = {
  ...EmptyPcset,
  intervals: [],
  aliases: []
};
var dictionary = [];
var index$1 = {};
function names$7() {
  return dictionary.map((scale) => scale.name);
}
function get$9(type) {
  return index$1[type] || NoScaleType;
}
var scaleType = get$9;
function all$1() {
  return dictionary.slice();
}
var entries$1 = all$1;
function keys() {
  return Object.keys(index$1);
}
function removeAll() {
  dictionary = [];
  index$1 = {};
}
function add$2(intervals, name, aliases = []) {
  const scale = { ...get$b(intervals), name, intervals, aliases };
  dictionary.push(scale);
  index$1[scale.name] = scale;
  index$1[scale.setNum] = scale;
  index$1[scale.chroma] = scale;
  scale.aliases.forEach((alias) => addAlias(scale, alias));
  return scale;
}
function addAlias(scale, alias) {
  index$1[alias] = scale;
}
data_default$1.forEach(
  ([ivls, name, ...aliases]) => add$2(ivls.split(" "), name, aliases)
);
var scale_type_default = {
  names: names$7,
  get: get$9,
  all: all$1,
  add: add$2,
  removeAll,
  keys,
  // deprecated
  entries: entries$1,
  scaleType
};

// index.ts
var NoChord = {
  empty: true,
  name: "",
  symbol: "",
  root: "",
  rootDegree: 0,
  type: "",
  tonic: null,
  setNum: NaN,
  quality: "Unknown",
  chroma: "",
  normalized: "",
  aliases: [],
  notes: [],
  intervals: []
};
function tokenize$3(name) {
  const [letter, acc, oct, type] = tokenizeNote(name);
  if (letter === "") {
    return ["", name];
  }
  if (letter === "A" && type === "ug") {
    return ["", "aug"];
  }
  return [letter + acc, oct + type];
}
function get$8(src) {
  if (src === "") {
    return NoChord;
  }
  if (Array.isArray(src) && src.length === 2) {
    return getChord(src[1], src[0]);
  } else {
    const [tonic, type] = tokenize$3(src);
    const chord2 = getChord(type, tonic);
    return chord2.empty ? getChord(src) : chord2;
  }
}
function getChord(typeName, optionalTonic, optionalRoot) {
  const type = get$a(typeName);
  const tonic = note(optionalTonic || "");
  const root = note(optionalRoot || "");
  if (type.empty || optionalTonic && tonic.empty || optionalRoot && root.empty) {
    return NoChord;
  }
  const rootInterval = distance$3(tonic.pc, root.pc);
  const rootDegree = type.intervals.indexOf(rootInterval) + 1;
  if (!root.empty && !rootDegree) {
    return NoChord;
  }
  const intervals = Array.from(type.intervals);
  for (let i = 1; i < rootDegree; i++) {
    const num = intervals[0][0];
    const quality = intervals[0][1];
    const newNum = parseInt(num, 10) + 7;
    intervals.push(`${newNum}${quality}`);
    intervals.shift();
  }
  const notes = tonic.empty ? [] : intervals.map((i) => transpose$3(tonic, i));
  typeName = type.aliases.indexOf(typeName) !== -1 ? typeName : type.aliases[0];
  const symbol = `${tonic.empty ? "" : tonic.pc}${typeName}${root.empty || rootDegree <= 1 ? "" : "/" + root.pc}`;
  const name = `${optionalTonic ? tonic.pc + " " : ""}${type.name}${rootDegree > 1 && optionalRoot ? " over " + root.pc : ""}`;
  return {
    ...type,
    name,
    symbol,
    type: type.name,
    root: root.name,
    intervals,
    rootDegree,
    tonic: tonic.name,
    notes
  };
}
var chord = deprecate("Chord.chord", "Chord.get", get$8);
function transpose$2(chordName, interval) {
  const [tonic, type] = tokenize$3(chordName);
  if (!tonic) {
    return chordName;
  }
  return transpose$3(tonic, interval) + type;
}
function chordScales(name) {
  const s = get$8(name);
  const isChordIncluded = isSupersetOf(s.chroma);
  return all$1().filter((scale) => isChordIncluded(scale.chroma)).map((scale) => scale.name);
}
function extended$1(chordName) {
  const s = get$8(chordName);
  const isSuperset = isSupersetOf(s.chroma);
  return all$2().filter((chord2) => isSuperset(chord2.chroma)).map((chord2) => s.tonic + chord2.aliases[0]);
}
function reduced$1(chordName) {
  const s = get$8(chordName);
  const isSubset = isSubsetOf(s.chroma);
  return all$2().filter((chord2) => isSubset(chord2.chroma)).map((chord2) => s.tonic + chord2.aliases[0]);
}
function degrees$1(chordName) {
  const { intervals, tonic } = get$8(chordName);
  const transpose2 = tonicIntervalsTransposer(intervals, tonic);
  return (degree) => degree ? transpose2(degree > 0 ? degree - 1 : degree) : "";
}
function steps$1(chordName) {
  const { intervals, tonic } = get$8(chordName);
  return tonicIntervalsTransposer(intervals, tonic);
}
var chord_default = {
  getChord,
  get: get$8,
  detect: detect$1,
  chordScales,
  extended: extended$1,
  reduced: reduced$1,
  tokenize: tokenize$3,
  transpose: transpose$2,
  degrees: degrees$1,
  steps: steps$1,
  chord
};

// data.ts
var DATA = [
  [
    0.125,
    "dl",
    ["large", "duplex longa", "maxima", "octuple", "octuple whole"]
  ],
  [0.25, "l", ["long", "longa"]],
  [0.5, "d", ["double whole", "double", "breve"]],
  [1, "w", ["whole", "semibreve"]],
  [2, "h", ["half", "minim"]],
  [4, "q", ["quarter", "crotchet"]],
  [8, "e", ["eighth", "quaver"]],
  [16, "s", ["sixteenth", "semiquaver"]],
  [32, "t", ["thirty-second", "demisemiquaver"]],
  [64, "sf", ["sixty-fourth", "hemidemisemiquaver"]],
  [128, "h", ["hundred twenty-eighth"]],
  [256, "th", ["two hundred fifty-sixth"]]
];
var data_default = DATA;

// index.ts
var VALUES = [];
data_default.forEach(
  ([denominator, shorthand, names2]) => add$1(denominator, shorthand, names2)
);
var NoDuration = {
  empty: true,
  name: "",
  value: 0,
  fraction: [0, 0],
  shorthand: "",
  dots: "",
  names: []
};
function names$6() {
  return VALUES.reduce((names2, duration) => {
    duration.names.forEach((name) => names2.push(name));
    return names2;
  }, []);
}
function shorthands() {
  return VALUES.map((dur) => dur.shorthand);
}
var REGEX$2 = /^([^.]+)(\.*)$/;
function get$7(name) {
  const [_, simple, dots] = REGEX$2.exec(name) || [];
  const base = VALUES.find(
    (dur) => dur.shorthand === simple || dur.names.includes(simple)
  );
  if (!base) {
    return NoDuration;
  }
  const fraction2 = calcDots(base.fraction, dots.length);
  const value2 = fraction2[0] / fraction2[1];
  return { ...base, name, dots, value: value2, fraction: fraction2 };
}
var value = (name) => get$7(name).value;
var fraction = (name) => get$7(name).fraction;
var duration_value_default = { names: names$6, shorthands, get: get$7, value, fraction };
function add$1(denominator, shorthand, names2) {
  VALUES.push({
    empty: false,
    dots: "",
    name: "",
    value: 1 / denominator,
    fraction: denominator < 1 ? [1 / denominator, 1] : [1, denominator],
    shorthand,
    names: names2
  });
}
function calcDots(fraction2, dots) {
  const pow = Math.pow(2, dots);
  let numerator = fraction2[0] * pow;
  let denominator = fraction2[1] * pow;
  const base = numerator;
  for (let i = 0; i < dots; i++) {
    numerator += base / Math.pow(2, i + 1);
  }
  while (numerator % 2 === 0 && denominator % 2 === 0) {
    numerator /= 2;
    denominator /= 2;
  }
  return [numerator, denominator];
}

// index.ts
function names$5() {
  return "1P 2M 3M 4P 5P 6m 7m".split(" ");
}
var get$6 = interval;
var name$1 = (name2) => interval(name2).name;
var semitones = (name2) => interval(name2).semitones;
var quality = (name2) => interval(name2).q;
var num = (name2) => interval(name2).num;
function simplify$2(name2) {
  const i = interval(name2);
  return i.empty ? "" : i.simple + i.q;
}
function invert(name2) {
  const i = interval(name2);
  if (i.empty) {
    return "";
  }
  const step = (7 - i.step) % 7;
  const alt = i.type === "perfectable" ? -i.alt : -(i.alt + 1);
  return interval({ step, alt, oct: i.oct, dir: i.dir }).name;
}
var IN = [1, 2, 2, 3, 3, 4, 5, 5, 6, 6, 7, 7];
var IQ = "P m M m M P d P m M m M".split(" ");
function fromSemitones(semitones2) {
  const d = semitones2 < 0 ? -1 : 1;
  const n = Math.abs(semitones2);
  const c = n % 12;
  const o = Math.floor(n / 12);
  return d * (IN[c] + 7 * o) + IQ[c];
}
var distance$2 = distance$5;
var add = combinator((a, b) => [a[0] + b[0], a[1] + b[1]]);
var addTo = (interval) => (other) => add(interval, other);
var substract = combinator((a, b) => [a[0] - b[0], a[1] - b[1]]);
function transposeFifths$2(interval, fifths) {
  const ivl = get$6(interval);
  if (ivl.empty)
    return "";
  const [nFifths, nOcts, dir] = ivl.coord;
  return coordToInterval([nFifths + fifths, nOcts, dir]).name;
}
var interval_default = {
  names: names$5,
  get: get$6,
  name: name$1,
  num,
  semitones,
  quality,
  fromSemitones,
  distance: distance$2,
  invert,
  simplify: simplify$2,
  add,
  addTo,
  substract,
  transposeFifths: transposeFifths$2
};
function combinator(fn) {
  return (a, b) => {
    const coordA = interval(a).coord;
    const coordB = interval(b).coord;
    if (coordA && coordB) {
      const coord = fn(coordA, coordB);
      return coordToInterval(coord).name;
    }
  };
}

// index.ts
function isMidi(arg) {
  return +arg >= 0 && +arg <= 127;
}
function toMidi(note) {
  if (isMidi(note)) {
    return +note;
  }
  const n = note$1(note);
  return n.empty ? null : n.midi;
}
function midiToFreq(midi, tuning = 440) {
  return Math.pow(2, (midi - 69) / 12) * tuning;
}
var L2 = Math.log(2);
var L440 = Math.log(440);
function freqToMidi(freq) {
  const v = 12 * (Math.log(freq) - L440) / L2 + 69;
  return Math.round(v * 100) / 100;
}
var SHARPS = "C C# D D# E F F# G G# A A# B".split(" ");
var FLATS = "C Db D Eb E F Gb G Ab A Bb B".split(" ");
function midiToNoteName(midi, options = {}) {
  if (isNaN(midi) || midi === -Infinity || midi === Infinity) return "";
  midi = Math.round(midi);
  const pcs = options.sharps === true ? SHARPS : FLATS;
  const pc = pcs[midi % 12];
  if (options.pitchClass) {
    return pc;
  }
  const o = Math.floor(midi / 12) - 1;
  return pc + o;
}
function chroma$1(midi) {
  return midi % 12;
}
function pcsetFromChroma(chroma2) {
  return chroma2.split("").reduce((pcset2, val, index) => {
    if (index < 12 && val === "1") pcset2.push(index);
    return pcset2;
  }, []);
}
function pcsetFromMidi(midi) {
  return midi.map(chroma$1).sort((a, b) => a - b).filter((n, i, a) => i === 0 || n !== a[i - 1]);
}
function pcset(notes) {
  return Array.isArray(notes) ? pcsetFromMidi(notes) : pcsetFromChroma(notes);
}
function pcsetNearest(notes) {
  const set = pcset(notes);
  return (midi) => {
    const ch = chroma$1(midi);
    for (let i = 0; i < 12; i++) {
      if (set.includes(ch + i)) return midi + i;
      if (set.includes(ch - i)) return midi - i;
    }
    return undefined;
  };
}
function pcsetSteps(notes, tonic) {
  const set = pcset(notes);
  const len = set.length;
  return (step) => {
    const index = step < 0 ? (len - -step % len) % len : step % len;
    const octaves = Math.floor(step / len);
    return set[index] + octaves * 12 + tonic;
  };
}
function pcsetDegrees(notes, tonic) {
  const steps = pcsetSteps(notes, tonic);
  return (degree) => {
    if (degree === 0) return undefined;
    return steps(degree > 0 ? degree - 1 : degree);
  };
}
var midi_default = {
  chroma: chroma$1,
  freqToMidi,
  isMidi,
  midiToFreq,
  midiToNoteName,
  pcsetNearest,
  pcset,
  pcsetDegrees,
  pcsetSteps,
  toMidi
};

// index.ts
var NAMES$2 = ["C", "D", "E", "F", "G", "A", "B"];
var toName = (n) => n.name;
var onlyNotes = (array) => array.map(note$1).filter((n) => !n.empty);
function names$4(array) {
  if (array === undefined) {
    return NAMES$2.slice();
  } else if (!Array.isArray(array)) {
    return [];
  } else {
    return onlyNotes(array).map(toName);
  }
}
var get$5 = note$1;
var name = (note) => get$5(note).name;
var pitchClass = (note) => get$5(note).pc;
var accidentals = (note) => get$5(note).acc;
var octave = (note) => get$5(note).oct;
var midi = (note) => get$5(note).midi;
var freq = (note) => get$5(note).freq;
var chroma = (note) => get$5(note).chroma;
function fromMidi(midi2) {
  return midiToNoteName(midi2);
}
function fromFreq(freq2) {
  return midiToNoteName(freqToMidi(freq2));
}
function fromFreqSharps(freq2) {
  return midiToNoteName(freqToMidi(freq2), { sharps: true });
}
function fromMidiSharps(midi2) {
  return midiToNoteName(midi2, { sharps: true });
}
var distance$1 = distance$5;
var transpose$1 = transpose$5;
var tr = transpose$5;
var transposeBy = (interval) => (note) => transpose$1(note, interval);
var trBy = transposeBy;
var transposeFrom = (note) => (interval) => transpose$1(note, interval);
var trFrom = transposeFrom;
function transposeFifths$1(noteName, fifths) {
  return transpose$1(noteName, [fifths, 0]);
}
var trFifths = transposeFifths$1;
function transposeOctaves(noteName, octaves) {
  return transpose$1(noteName, [0, octaves]);
}
var ascending = (a, b) => a.height - b.height;
var descending = (a, b) => b.height - a.height;
function sortedNames(notes, comparator) {
  comparator = comparator || ascending;
  return onlyNotes(notes).sort(comparator).map(toName);
}
function sortedUniqNames(notes) {
  return sortedNames(notes, ascending).filter(
    (n, i, a) => i === 0 || n !== a[i - 1]
  );
}
var simplify$1 = (noteName) => {
  const note = get$5(noteName);
  if (note.empty) {
    return "";
  }
  return midiToNoteName(note.midi || note.chroma, {
    sharps: note.alt > 0,
    pitchClass: note.midi === null
  });
};
function enharmonic(noteName, destName) {
  const src = get$5(noteName);
  if (src.empty) {
    return "";
  }
  const dest = get$5(
    destName || midiToNoteName(src.midi || src.chroma, {
      sharps: src.alt < 0,
      pitchClass: true
    })
  );
  if (dest.empty || dest.chroma !== src.chroma) {
    return "";
  }
  if (src.oct === undefined) {
    return dest.pc;
  }
  const srcChroma = src.chroma - src.alt;
  const destChroma = dest.chroma - dest.alt;
  const destOctOffset = srcChroma > 11 || destChroma < 0 ? -1 : srcChroma < 0 || destChroma > 11 ? 1 : 0;
  const destOct = src.oct + destOctOffset;
  return dest.pc + destOct;
}
var note_default = {
  names: names$4,
  get: get$5,
  name,
  pitchClass,
  accidentals,
  octave,
  midi,
  ascending,
  descending,
  distance: distance$1,
  sortedNames,
  sortedUniqNames,
  fromMidi,
  fromMidiSharps,
  freq,
  fromFreq,
  fromFreqSharps,
  chroma,
  transpose: transpose$1,
  tr,
  transposeBy,
  trBy,
  transposeFrom,
  trFrom,
  transposeFifths: transposeFifths$1,
  transposeOctaves,
  trFifths,
  simplify: simplify$1,
  enharmonic
};

// index.ts
var NoRomanNumeral = { empty: true, name: "", chordType: "" };
var cache = {};
function get$4(src) {
  return typeof src === "string" ? cache[src] || (cache[src] = parse$1(src)) : typeof src === "number" ? get$4(NAMES$1[src] || "") : isPitch$1(src) ? fromPitch(src) : isNamedPitch$1(src) ? get$4(src.name) : NoRomanNumeral;
}
var romanNumeral = get$4;
function names$3(major = true) {
  return (major ? NAMES$1 : NAMES_MINOR).slice();
}
function fromPitch(pitch) {
  return get$4(altToAcc$1(pitch.alt) + NAMES$1[pitch.step]);
}
var REGEX$1 = /^(#{1,}|b{1,}|x{1,}|)(IV|I{1,3}|VI{0,2}|iv|i{1,3}|vi{0,2})([^IViv]*)$/;
function tokenize$2(str) {
  return REGEX$1.exec(str) || ["", "", "", ""];
}
var ROMANS = "I II III IV V VI VII";
var NAMES$1 = ROMANS.split(" ");
var NAMES_MINOR = ROMANS.toLowerCase().split(" ");
function parse$1(src) {
  const [name, acc, roman, chordType] = tokenize$2(src);
  if (!roman) {
    return NoRomanNumeral;
  }
  const upperRoman = roman.toUpperCase();
  const step = NAMES$1.indexOf(upperRoman);
  const alt = accToAlt$1(acc);
  const dir = 1;
  return {
    empty: false,
    name,
    roman,
    interval: interval$1({ step, alt, dir }).name,
    acc,
    chordType,
    alt,
    step,
    major: roman === upperRoman,
    oct: 0,
    dir
  };
}
var roman_numeral_default = {
  names: names$3,
  get: get$4,
  // deprecated
  romanNumeral
};

// index.ts
var Empty = Object.freeze([]);
var NoKey = {
  type: "major",
  tonic: "",
  alteration: 0,
  keySignature: ""
};
var NoKeyScale = {
  tonic: "",
  grades: Empty,
  intervals: Empty,
  scale: Empty,
  triads: Empty,
  chords: Empty,
  chordsHarmonicFunction: Empty,
  chordScales: Empty,
  secondaryDominants: Empty,
  secondaryDominantSupertonics: Empty,
  substituteDominantsMinorRelative: Empty,
  substituteDominants: Empty,
  substituteDominantSupertonics: Empty,
  secondaryDominantsMinorRelative: Empty
};
var NoMajorKey = {
  ...NoKey,
  ...NoKeyScale,
  type: "major",
  minorRelative: "",
  scale: Empty,
  substituteDominants: Empty,
  secondaryDominantSupertonics: Empty,
  substituteDominantsMinorRelative: Empty
};
var NoMinorKey = {
  ...NoKey,
  type: "minor",
  relativeMajor: "",
  natural: NoKeyScale,
  harmonic: NoKeyScale,
  melodic: NoKeyScale
};
var mapScaleToType = (scale, list, sep = "") => list.map((type, i) => `${scale[i]}${sep}${type}`);
function keyScale(grades, triads, chordTypes, harmonicFunctions, chordScales) {
  return (tonic) => {
    const intervals = grades.map((gr) => get$4(gr).interval || "");
    const scale = intervals.map((interval) => transpose$1(tonic, interval));
    const chords = mapScaleToType(scale, chordTypes);
    const secondaryDominants = scale.map((note2) => transpose$1(note2, "5P")).map(
      (note2) => (
        // A secondary dominant is a V chord which:
        // 1. is not diatonic to the key,
        // 2. it must have a diatonic root.
        scale.includes(note2) && !chords.includes(note2 + "7") ? note2 + "7" : ""
      )
    );
    const secondaryDominantSupertonics = supertonics(
      secondaryDominants,
      triads
    );
    const substituteDominants = secondaryDominants.map((chord) => {
      if (!chord) return "";
      const domRoot = chord.slice(0, -1);
      const subRoot = transpose$1(domRoot, "5d");
      return subRoot + "7";
    });
    const substituteDominantSupertonics = supertonics(
      substituteDominants,
      triads
    );
    return {
      tonic,
      grades,
      intervals,
      scale,
      triads: mapScaleToType(scale, triads),
      chords,
      chordsHarmonicFunction: harmonicFunctions.slice(),
      chordScales: mapScaleToType(scale, chordScales, " "),
      secondaryDominants,
      secondaryDominantSupertonics,
      substituteDominants,
      substituteDominantSupertonics,
      // @deprecated use secondaryDominantsSupertonic
      secondaryDominantsMinorRelative: secondaryDominantSupertonics,
      // @deprecated use secondaryDominantsSupertonic
      substituteDominantsMinorRelative: substituteDominantSupertonics
    };
  };
}
var supertonics = (dominants, targetTriads) => {
  return dominants.map((chord, index) => {
    if (!chord) return "";
    const domRoot = chord.slice(0, -1);
    const minorRoot = transpose$1(domRoot, "5P");
    const target = targetTriads[index];
    const isMinor = target.endsWith("m");
    return isMinor ? minorRoot + "m7" : minorRoot + "m7b5";
  });
};
var distInFifths = (from, to) => {
  const f = note$1(from);
  const t = note$1(to);
  return f.empty || t.empty ? 0 : t.coord[0] - f.coord[0];
};
var MajorScale = keyScale(
  "I II III IV V VI VII".split(" "),
  " m m   m dim".split(" "),
  "maj7 m7 m7 maj7 7 m7 m7b5".split(" "),
  "T SD T SD D T D".split(" "),
  "major,dorian,phrygian,lydian,mixolydian,minor,locrian".split(",")
);
var NaturalScale = keyScale(
  "I II bIII IV V bVI bVII".split(" "),
  "m dim  m m  ".split(" "),
  "m7 m7b5 maj7 m7 m7 maj7 7".split(" "),
  "T SD T SD D SD SD".split(" "),
  "minor,locrian,major,dorian,phrygian,lydian,mixolydian".split(",")
);
var HarmonicScale = keyScale(
  "I II bIII IV V bVI VII".split(" "),
  "m dim aug m   dim".split(" "),
  "mMaj7 m7b5 +maj7 m7 7 maj7 o7".split(" "),
  "T SD T SD D SD D".split(" "),
  "harmonic minor,locrian 6,major augmented,lydian diminished,phrygian dominant,lydian #9,ultralocrian".split(
    ","
  )
);
var MelodicScale = keyScale(
  "I II bIII IV V VI VII".split(" "),
  "m m aug   dim dim".split(" "),
  "m6 m7 +maj7 7 7 m7b5 m7b5".split(" "),
  "T SD T SD D  ".split(" "),
  "melodic minor,dorian b2,lydian augmented,lydian dominant,mixolydian b6,locrian #2,altered".split(
    ","
  )
);
function majorKey(tonic) {
  const pc = note$1(tonic).pc;
  if (!pc) return NoMajorKey;
  const keyScale2 = MajorScale(pc);
  const alteration = distInFifths("C", pc);
  return {
    ...keyScale2,
    type: "major",
    minorRelative: transpose$1(pc, "-3m"),
    alteration,
    keySignature: altToAcc$1(alteration)
  };
}
function minorKey(tnc) {
  const pc = note$1(tnc).pc;
  if (!pc) return NoMinorKey;
  const alteration = distInFifths("C", pc) - 3;
  return {
    type: "minor",
    tonic: pc,
    relativeMajor: transpose$1(pc, "3m"),
    alteration,
    keySignature: altToAcc$1(alteration),
    natural: NaturalScale(pc),
    harmonic: HarmonicScale(pc),
    melodic: MelodicScale(pc)
  };
}
function majorTonicFromKeySignature(sig) {
  if (typeof sig === "number") {
    return transposeFifths$1("C", sig);
  } else if (typeof sig === "string" && /^b+|#+$/.test(sig)) {
    return transposeFifths$1("C", accToAlt$1(sig));
  }
  return null;
}
var key_default = { majorKey, majorTonicFromKeySignature, minorKey };

// index.ts
var get$3 = interval$1;
function simplify(name2) {
  const i = interval$1(name2);
  return i.empty ? "" : i.simple + i.q;
}
function transposeFifths(interval, fifths) {
  const ivl = get$3(interval);
  if (ivl.empty) return "";
  const [nFifths, nOcts, dir] = ivl.coord;
  return coordToInterval$1([nFifths + fifths, nOcts, dir]).name;
}

// index.ts
var MODES = [
  [0, 2773, 0, "ionian", "", "Maj7", "major"],
  [1, 2902, 2, "dorian", "m", "m7"],
  [2, 3418, 4, "phrygian", "m", "m7"],
  [3, 2741, -1, "lydian", "", "Maj7"],
  [4, 2774, 1, "mixolydian", "", "7"],
  [5, 2906, 3, "aeolian", "m", "m7", "minor"],
  [6, 3434, 5, "locrian", "dim", "m7b5"]
];
var NoMode = {
  ...EmptyPcset,
  name: "",
  alt: 0,
  modeNum: NaN,
  triad: "",
  seventh: "",
  aliases: []
};
var modes = MODES.map(toMode);
var index = {};
modes.forEach((mode2) => {
  index[mode2.name] = mode2;
  mode2.aliases.forEach((alias) => {
    index[alias] = mode2;
  });
});
function get$2(name) {
  return typeof name === "string" ? index[name.toLowerCase()] || NoMode : name && name.name ? get$2(name.name) : NoMode;
}
var mode = get$2;
function all() {
  return modes.slice();
}
var entries = all;
function names$2() {
  return modes.map((mode2) => mode2.name);
}
function toMode(mode2) {
  const [modeNum, setNum, alt, name, triad, seventh, alias] = mode2;
  const aliases = alias ? [alias] : [];
  const chroma = Number(setNum).toString(2);
  const intervals = get$9(name).intervals;
  return {
    empty: false,
    intervals,
    modeNum,
    chroma,
    normalized: chroma,
    name,
    setNum,
    alt,
    triad,
    seventh,
    aliases
  };
}
function notes(modeName, tonic) {
  return get$2(modeName).intervals.map((ivl) => transpose$5(tonic, ivl));
}
function chords(chords2) {
  return (modeName, tonic) => {
    const mode2 = get$2(modeName);
    if (mode2.empty) return [];
    const triads2 = rotate(mode2.modeNum, chords2);
    const tonics = mode2.intervals.map((i) => transpose$5(tonic, i));
    return triads2.map((triad, i) => tonics[i] + triad);
  };
}
var triads$1 = chords(MODES.map((x) => x[4]));
var seventhChords = chords(MODES.map((x) => x[5]));
function distance(destination, source) {
  const from = get$2(source);
  const to = get$2(destination);
  if (from.empty || to.empty) return "";
  return simplify(transposeFifths("1P", to.alt - from.alt));
}
function relativeTonic(destination, source, tonic) {
  return transpose$5(tonic, distance(destination, source));
}
var mode_default = {
  get: get$2,
  names: names$2,
  all,
  distance,
  relativeTonic,
  notes,
  triads: triads$1,
  seventhChords,
  // deprecated
  entries,
  mode
};

// index.ts
function tokenize$1(name) {
  const [letter, acc, oct, type] = tokenizeNote$1(name);
  if (letter === "") {
    return tokenizeBass("", name);
  } else if (letter === "A" && type === "ug") {
    return tokenizeBass("", "aug");
  } else {
    return tokenizeBass(letter + acc, oct + type);
  }
}
function tokenizeBass(note2, chord2) {
  const split = chord2.split("/");
  if (split.length === 1) {
    return [note2, split[0], ""];
  }
  const [letter, acc, oct, type] = tokenizeNote$1(split[1]);
  if (letter !== "" && oct === "" && type === "") {
    return [note2, split[0], letter + acc];
  } else {
    return [note2, chord2, ""];
  }
}

// index.ts
function fromRomanNumerals(tonic, chords) {
  const romanNumerals = chords.map(get$4);
  return romanNumerals.map(
    (rn) => transpose$5(tonic, interval$1(rn)) + rn.chordType
  );
}
function toRomanNumerals(tonic, chords) {
  return chords.map((chord) => {
    const [note, chordType] = tokenize$1(chord);
    const intervalName = distance$5(tonic, note);
    const roman = get$4(interval$1(intervalName));
    return roman.name + chordType;
  });
}
var progression_default = { fromRomanNumerals, toRomanNumerals };

// index.ts
function numeric(notes) {
  const midi = compact(
    notes.map((note) => typeof note === "number" ? note : toMidi(note))
  );
  if (!notes.length || midi.length !== notes.length) {
    return [];
  }
  return midi.reduce(
    (result, note) => {
      const last = result[result.length - 1];
      return result.concat(range(last, note).slice(1));
    },
    [midi[0]]
  );
}
function chromatic(notes, options) {
  return numeric(notes).map((midi) => midiToNoteName(midi, options));
}
var range_default = { numeric, chromatic };

// index.ts
var NoScale = {
  empty: true,
  name: "",
  type: "",
  tonic: null,
  setNum: NaN,
  chroma: "",
  normalized: "",
  aliases: [],
  notes: [],
  intervals: []
};
function tokenize(name) {
  if (typeof name !== "string") {
    return ["", ""];
  }
  const i = name.indexOf(" ");
  const tonic = note$1(name.substring(0, i));
  if (tonic.empty) {
    const n = note$1(name);
    return n.empty ? ["", name] : [n.name, ""];
  }
  const type = name.substring(tonic.name.length + 1).toLowerCase();
  return [tonic.name, type.length ? type : ""];
}
var names$1 = names$7;
function get$1(src) {
  const tokens = Array.isArray(src) ? src : tokenize(src);
  const tonic = note$1(tokens[0]).name;
  const st = get$9(tokens[1]);
  if (st.empty) {
    return NoScale;
  }
  const type = st.name;
  const notes = tonic ? st.intervals.map((i) => transpose$5(tonic, i)) : [];
  const name = tonic ? tonic + " " + type : type;
  return { ...st, name, type, tonic, notes };
}
var scale$1 = get$1;
function detect(notes, options = {}) {
  const notesChroma = chroma$3(notes);
  const tonic = note$1(options.tonic ?? notes[0] ?? "");
  const tonicChroma = tonic.chroma;
  if (tonicChroma === undefined) {
    return [];
  }
  const pitchClasses = notesChroma.split("");
  pitchClasses[tonicChroma] = "1";
  const scaleChroma = rotate(tonicChroma, pitchClasses).join("");
  const match = all$1().find((scaleType) => scaleType.chroma === scaleChroma);
  const results = [];
  if (match) {
    results.push(tonic.name + " " + match.name);
  }
  if (options.match === "exact") {
    return results;
  }
  extended(scaleChroma).forEach((scaleName) => {
    results.push(tonic.name + " " + scaleName);
  });
  return results;
}
function scaleChords(name) {
  const s = get$1(name);
  const inScale = isSubsetOf(s.chroma);
  return all$3().filter((chord) => inScale(chord.chroma)).map((chord) => chord.aliases[0]);
}
function extended(name) {
  const chroma2 = isChroma(name) ? name : get$1(name).chroma;
  const isSuperset = isSupersetOf(chroma2);
  return all$1().filter((scale2) => isSuperset(scale2.chroma)).map((scale2) => scale2.name);
}
function reduced(name) {
  const isSubset = isSubsetOf(get$1(name).chroma);
  return all$1().filter((scale2) => isSubset(scale2.chroma)).map((scale2) => scale2.name);
}
function scaleNotes(notes) {
  const pcset = notes.map((n) => note$1(n).pc).filter((x) => x);
  const tonic = pcset[0];
  const scale2 = sortedUniqNames(pcset);
  return rotate(scale2.indexOf(tonic), scale2);
}
function modeNames(name) {
  const s = get$1(name);
  if (s.empty) {
    return [];
  }
  const tonics = s.tonic ? s.notes : s.intervals;
  return modes$1(s.chroma).map((chroma2, i) => {
    const modeName = get$1(chroma2).name;
    return modeName ? [tonics[i], modeName] : ["", ""];
  }).filter((x) => x[0]);
}
function getNoteNameOf(scale2) {
  const names2 = Array.isArray(scale2) ? scaleNotes(scale2) : get$1(scale2).notes;
  const chromas = names2.map((name) => note$1(name).chroma);
  return (noteOrMidi) => {
    const currNote = typeof noteOrMidi === "number" ? note$1(fromMidi(noteOrMidi)) : note$1(noteOrMidi);
    const height = currNote.height;
    if (height === undefined) return undefined;
    const chroma2 = height % 12;
    const position = chromas.indexOf(chroma2);
    if (position === -1) return undefined;
    return enharmonic(currNote.name, names2[position]);
  };
}
function rangeOf(scale2) {
  const getName = getNoteNameOf(scale2);
  return (fromNote, toNote) => {
    const from = note$1(fromNote).height;
    const to = note$1(toNote).height;
    if (from === undefined || to === undefined) return [];
    return range(from, to).map(getName).filter((x) => x);
  };
}
function degrees(scaleName) {
  const { intervals, tonic } = get$1(scaleName);
  const transpose2 = tonicIntervalsTransposer$1(intervals, tonic);
  return (degree) => degree ? transpose2(degree > 0 ? degree - 1 : degree) : "";
}
function steps(scaleName) {
  const { intervals, tonic } = get$1(scaleName);
  return tonicIntervalsTransposer$1(intervals, tonic);
}
var scale_default = {
  degrees,
  detect,
  extended,
  get: get$1,
  modeNames,
  names: names$1,
  rangeOf,
  reduced,
  scaleChords,
  scaleNotes,
  steps,
  tokenize,
  // deprecated
  scale: scale$1
};

// index.ts
var NONE = {
  empty: true,
  name: "",
  upper: undefined,
  lower: undefined,
  type: undefined,
  additive: []
};
var NAMES = ["4/4", "3/4", "2/4", "2/2", "12/8", "9/8", "6/8", "3/8"];
function names() {
  return NAMES.slice();
}
var REGEX = /^(\d*\d(?:\+\d)*)\/(\d+)$/;
var CACHE = /* @__PURE__ */ new Map();
function get(literal) {
  const stringifiedLiteral = JSON.stringify(literal);
  const cached = CACHE.get(stringifiedLiteral);
  if (cached) {
    return cached;
  }
  const ts = build(parse(literal));
  CACHE.set(stringifiedLiteral, ts);
  return ts;
}
function parse(literal) {
  if (typeof literal === "string") {
    const [_, up2, low] = REGEX.exec(literal) || [];
    return parse([up2, low]);
  }
  const [up, down] = literal;
  const denominator = +down;
  if (typeof up === "number") {
    return [up, denominator];
  }
  const list = up.split("+").map((n) => +n);
  return list.length === 1 ? [list[0], denominator] : [list, denominator];
}
var time_signature_default = { names, parse, get };
var isPowerOfTwo = (x) => Math.log(x) / Math.log(2) % 1 === 0;
function build([up, down]) {
  const upper = Array.isArray(up) ? up.reduce((a, b) => a + b, 0) : up;
  const lower = down;
  if (upper === 0 || lower === 0) {
    return NONE;
  }
  const name = Array.isArray(up) ? `${up.join("+")}/${down}` : `${up}/${down}`;
  const additive = Array.isArray(up) ? up : [];
  const type = lower === 4 || lower === 2 ? "simple" : lower === 8 && upper % 3 === 0 ? "compound" : isPowerOfTwo(lower) ? "irregular" : "irrational";
  return {
    empty: false,
    name,
    type,
    upper,
    lower,
    additive
  };
}

// index.ts
var Tonal = Core;
var PcSet = pcset_default;
var ChordDictionary = chord_type_default;
var ScaleDictionary = scale_type_default;

const dist$1 = /*#__PURE__*/Object.freeze(/*#__PURE__*/Object.defineProperty({
  __proto__: null,
  AbcNotation: abc_notation_default,
  Array: index$4,
  Chord: chord_default,
  ChordDictionary,
  ChordType: chord_type_default,
  Collection: collection_default,
  Core,
  DurationValue: duration_value_default,
  Interval: interval_default,
  Key: key_default,
  Midi: midi_default,
  Mode: mode_default,
  Note: note_default,
  PcSet,
  Pcset: pcset_default,
  Progression: progression_default,
  Range: range_default,
  RomanNumeral: roman_numeral_default,
  Scale: scale_default,
  ScaleDictionary,
  ScaleType: scale_type_default,
  TimeSignature: time_signature_default,
  Tonal,
  accToAlt,
  altToAcc,
  chroma: chroma$2,
  coordToInterval,
  coordToNote,
  coordinates,
  deprecate,
  distance: distance$3,
  fillStr,
  height,
  interval,
  isNamed,
  isNamedPitch,
  isPitch,
  midi: midi$1,
  note,
  pitch,
  stepToLetter,
  tokenizeInterval,
  tokenizeNote,
  tonicIntervalsTransposer,
  transpose: transpose$3
}, Symbol.toStringTag, { value: 'Module' }));

// https://codesandbox.io/s/stateless-voicings-g2tmz0?file=/src/lib.js:0-2515

const flats = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const pcs = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];
const sharps = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const accs = { b: -1, '#': 1 };

const pc2chroma = (pc) => {
  const [letter, ...rest] = pc.split('');
  return pcs.indexOf(letter.toLowerCase()) + rest.reduce((sum, sign) => sum + accs[sign], 0);
};

function tokenizeChord$1(chord) {
  const match = (chord || '').match(/^([A-G][b#]*)([^/]*)[/]?([A-G][b#]*)?$/);
  if (!match) {
    // console.warn('could not tokenize chord', chord);
    return [];
  }
  return match.slice(1);
}

// TODO: test
const midi2chroma = (midi) => midi % 12;

const step2semitones = (x) => {
  let num = Number(x);
  if (!isNaN(num)) {
    return num;
  }
  return interval_default.semitones(x);
};

const x2midi = (x, defaultOctave) => {
  if (typeof x === 'number') {
    return x;
  }
  if (typeof x === 'string') {
    return noteToMidi(x, defaultOctave);
  }
};

// duplicate: util.mjs (does not support sharp flag)
const midi2note = (midi, sharp = false) => {
  const oct = Math.floor(midi / 12) - 1;
  const pc = (sharp ? sharps : flats)[midi % 12];
  return pc + oct;
};

function scaleStep$1(notes, offset, octaves = 1) {
  notes = notes.map((note) => (typeof note === 'string' ? noteToMidi(note) : note));
  const octOffset = Math.floor(offset / notes.length) * octaves * 12;
  offset = _mod(offset, notes.length);
  return notes[offset] + octOffset;
}

function nearestNumberIndex(target, numbers, preferHigher) {
  let bestIndex = 0,
    bestDiff = Infinity;
  numbers.forEach((s, i) => {
    const diff = Math.abs(s - target);
    // preferHigher only works if numbers are sorted in ascending order!
    if ((!preferHigher && diff < bestDiff) || (preferHigher && diff <= bestDiff)) {
      bestIndex = i;
      bestDiff = diff;
    }
  });
  return bestIndex;
}

let scaleSteps = {}; // [scaleName]: semitones[]

function stepInNamedScale(step, scale, anchor, preferHigher) {
  const [root, scaleName] = scale_default.tokenize(scale);
  const rootMidi = x2midi(root);
  const rootChroma = midi2chroma(rootMidi);
  if (!scaleSteps[scaleName]) {
    const { intervals } = scale_default.get(`C ${scaleName}`);
    // cache result
    scaleSteps[scaleName] = intervals.map(step2semitones);
  }
  const steps = scaleSteps[scaleName];
  if (!steps) {
    return null;
  }
  let transpose = rootMidi;
  if (anchor) {
    anchor = x2midi(anchor, 3);
    const anchorChroma = midi2chroma(anchor);
    const anchorDiff = _mod(anchorChroma - rootChroma, 12);
    const zeroIndex = nearestNumberIndex(anchorDiff, steps, preferHigher);
    step = step + zeroIndex;
    transpose = anchor - anchorDiff;
  }
  const octOffset = Math.floor(step / steps.length) * 12;
  step = _mod(step, steps.length);
  const targetMidi = steps[step] + transpose;
  return targetMidi + octOffset;
}

// different ways to resolve the note to compare the anchor to (see renderVoicing)
let modeTarget = {
  below: (v) => v.slice(-1)[0],
  duck: (v) => v.slice(-1)[0],
  above: (v) => v[0],
  root: (v) => v[0],
  oldabove: (v) => v[0],
  oldroot: (v) => v[0],
};
let modeMult = {
  below: 1,
  duck: 1,
  above: -1,
  root: -1,
  oldabove: 1,
  oldroot: 1,
};

function renderVoicing({ chord, dictionary, offset = 0, n, mode = 'below', anchor = 'c5', octaves = 1 }) {
  const [root, symbol] = tokenizeChord$1(chord);
  const rootChroma = pc2chroma(root);
  anchor = x2midi(anchor?.note || anchor, 4);
  const anchorChroma = midi2chroma(anchor);
  const voicings = dictionary[symbol].map((voicing) =>
    (typeof voicing === 'string' ? voicing.split(' ') : voicing).map(step2semitones),
  );
  const mult = modeMult[mode];

  let minDistance, bestIndex;
  // calculate distances up from voicing top notes
  let chromaDiffs = voicings.map((v, i) => {
    const targetStep = modeTarget[mode](v);
    const diff = _mod((anchorChroma - targetStep - rootChroma) * mult, 12);
    if (minDistance === undefined || diff < minDistance) {
      minDistance = diff;
      bestIndex = i;
    }
    return diff * mult;
  });
  if (mode === 'root' || mode === 'oldroot') {
    bestIndex = 0;
  }

  const octDiff = Math.ceil(offset / voicings.length) * 12;
  const indexWithOffset = _mod(bestIndex + offset, voicings.length);
  const voicing = voicings[indexWithOffset];
  const targetStep = modeTarget[mode](voicing);
  const anchorMidi = anchor - chromaDiffs[indexWithOffset] + octDiff;

  const voicingMidi = voicing.map((v) => anchorMidi - targetStep + v);
  let notes = voicingMidi.map((n) => midi2note(n));

  if (mode === 'duck') {
    notes = notes.filter((_, i) => voicingMidi[i] !== anchor);
  }
  if (n !== undefined) {
    return [scaleStep$1(notes, n, octaves)];
  }
  return notes;
}

/*
tonal.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/tonal/tonal.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/


const octavesInterval = (octaves) => (octaves <= 0 ? -1 : 1) + octaves * 7 + 'P';

function getScale(scaleName) {
  scaleName = scaleName.replaceAll(':', ' ');
  const scale = scale_default.get(scaleName);
  const { tonic, empty } = scale;
  if ((empty && isNote(scaleName)) || (empty && !tonic)) {
    throw new Error(
      `Scale name ${scaleName} is incomplete. Make sure to use ":" instead of spaces, example: .scale("C:major")`,
    );
  } else if (empty) {
    throw new Error(`Invalid scale name "${scaleName}"`);
  }
  return scale;
}

function scaleStep(step, scale) {
  step = Math.ceil(step);
  let { intervals, tonic } = getScale(scale);
  tonic = tonic || 'C';
  const { pc, oct = 3 } = note_default.get(tonic);
  const octaveOffset = Math.floor(step / intervals.length);
  const scaleStep = _mod(step, intervals.length);
  const interval = interval_default.add(intervals[scaleStep], octavesInterval(octaveOffset));
  return note_default.transpose(pc + oct, interval);
}

// transpose note inside scale by offset steps
// function scaleOffset(scale: string, offset: number, note: string) {
function scaleOffset(scale, offset, note) {
  let { notes } = getScale(scale);
  notes = notes.map((note) => note_default.get(note).pc); // use only pc!
  offset = Number(offset);
  if (isNaN(offset)) {
    throw new Error(`scale offset "${offset}" not a number`);
  }
  const { pc: fromPc, oct = 3 } = note_default.get(note);
  const noteIndex = notes.indexOf(fromPc);
  if (noteIndex === -1) {
    throw new Error(`note "${note}" is not in scale "${scale}"`);
  }
  let i = noteIndex,
    o = oct,
    n = fromPc;
  const direction = Math.sign(offset);
  // TODO: find way to do this smarter
  while (Math.abs(i - noteIndex) < Math.abs(offset)) {
    i += direction;
    const index = _mod(i, notes.length);
    if (direction < 0 && n[0] === 'C') {
      o += direction;
    }
    n = notes[index];
    if (direction > 0 && n[0] === 'C') {
      o += direction;
    }
  }
  return n + o;
}

// Pattern.prototype._transpose = function (intervalOrSemitones: string | number) {
/**
 * Change the pitch of each value by the given amount. Expects numbers or note strings as values.
 * The amount can be given as a number of semitones or as a string in interval short notation.
 * If you don't care about enharmonic correctness, just use numbers. Otherwise, pass the interval of
 * the form: ST where S is the degree number and T the type of interval with
 *
 * - M = major
 * - m = minor
 * - P = perfect
 * - A = augmented
 * - d = diminished
 *
 * Examples intervals:
 *
 * - 1P = unison
 * - 3M = major third
 * - 3m = minor third
 * - 4P = perfect fourth
 * - 4A = augmented fourth
 * - 5P = perfect fifth
 * - 5d = diminished fifth
 *
 * @tags tonal
 * @param {string | number} amount Either number of semitones or interval string.
 * @returns {Pattern}
 * @memberof Pattern.prototype
 * @name transpose
 * @synonyms trans
 * @example
 * "c2 c3".fast(2).transpose("<0 -2 5 3>".slow(2)).note()
 * @example
 * "c2 c3".fast(2).transpose("<1P -2M 4P 3m>".slow(2)).note()
 */

const { transpose, trans } = register(['transpose', 'trans'], function transposeFn(intervalOrSemitones, pat) {
  return pat.withHap((hap) => {
    const note = hap.value.note ?? hap.value;
    if (typeof note === 'number') {
      // note is a number, so just add the number semitones of the interval
      let semitones;
      if (typeof intervalOrSemitones === 'number') {
        semitones = intervalOrSemitones;
      } else if (typeof intervalOrSemitones === 'string') {
        semitones = interval_default.semitones(intervalOrSemitones) || 0;
      }
      const targetNote = note + semitones;
      if (typeof hap.value === 'object') {
        return hap.withValue(() => ({ ...hap.value, note: targetNote }));
      }
      return hap.withValue(() => targetNote);
    }
    if (typeof note !== 'string' || !isNote(note)) {
      logger(`[tonal] transpose: not a note "${note}"`, 'warning');
      return hap;
    }
    // note is a string, so we might be able to preserve harmonics if interval is a string as well
    const interval = !isNaN(Number(intervalOrSemitones))
      ? interval_default.fromSemitones(intervalOrSemitones)
      : String(intervalOrSemitones);

    let n = note_default.get(note);
    if (n.oct == undefined) {
      n.oct = 3;
      let n1 = note_default.get(note_default.transpose(n, interval));
      n.oct = n1.oct == 3 ? undefined : 3;
    }
    const targetNote = note_default.transpose(n, interval);
    if (typeof hap.value === 'object') {
      return hap.withValue(() => ({ ...hap.value, note: targetNote }));
    }
    return hap.withValue(() => targetNote);
  });
});

// example: transpose(3).late(0.2) will be equivalent to compose(transpose(3), late(0.2))
// e.g. `stack(c3).superimpose(transpose(slowcat(7, 5)))` or
// or even `stack(c3).superimpose(transpose.slowcat(7, 5))` or

/**
 * Transposes notes inside the scale by the number of steps.
 * Expected to be called on a Pattern which already has a {@link Pattern#scale}
 *
 * @memberof Pattern.prototype
 * @name scaleTranspose
 * @tags tonal
 * @param {offset} offset number of steps inside the scale
 * @returns {Pattern}
 * @synonyms scaleTrans, strans
 * @example
 * "-8 [2,4,6]"
 * .scale('C4 bebop major')
 * .scaleTranspose("<0 -1 -2 -3 -4 -5 -6 -4>")
 * .note()
 */

const { scaleTranspose, scaleTrans, strans } = register(
  ['scaleTranspose', 'scaleTrans', 'strans'],
  function (offset /* : number | string */, pat) {
    return pat.withHap((hap) => {
      if (!hap.context.scale) {
        throw new Error('can only use scaleTranspose after .scale');
      }
      if (typeof hap.value === 'object')
        return hap.withValue(() => ({
          ...hap.value,
          note: scaleOffset(hap.context.scale, Number(offset), hap.value.note),
        }));
      if (typeof hap.value !== 'string') {
        throw new Error('can only use scaleTranspose with notes');
      }
      return hap.withValue(() => scaleOffset(hap.context.scale, Number(offset), hap.value));
    });
  },
);

// Converts a step value, which is a number optionally decorated with sharps and flats,
// to a number and an `offset` number of semitones
function _convertStepToNumberAndOffset(step) {
  let asNumber = Number(step);
  let offset = 0;
  if (isNaN(asNumber)) {
    step = String(step);
    // Check to see if the step matches the expected format:
    // - A number (possibly negative)
    // - Some number of sharps or flats
    const match = /^(-?\d+)([#bsf]*)$/.exec(step);

    if (!match) {
      throw new Error(`invalid scale step "${step}", expected number or integer with optional # b suffixes`);
    }
    asNumber = Number(match[1]);
    const accidentals = match[2] || '';
    offset = getAccidentalsOffset(accidentals);
  }
  return [asNumber, offset];
}

let scaleToMidisAndNotes = {};
// Finds the nearest scale note to `note`
function _getNearestScaleNote(scaleName, note, preferHigher = true) {
  let noteMidi = typeof note === 'string' ? noteToMidi(note) : note;
  if (scaleToMidisAndNotes[scaleName] === undefined) {
    const { intervals, tonic } = getScale(scaleName);
    const { pc } = note_default.get(tonic);
    const expandedIntervals = intervals.concat('8P'); // add the octave for wrapping
    const sNotes = expandedIntervals.map((interval) => note_default.transpose(pc + '0', interval));
    const sMidi = sNotes.map(noteToMidi);
    // Cache
    scaleToMidisAndNotes[scaleName] = [sMidi, sNotes];
  }
  const [scaleMidis, scaleNotes] = scaleToMidisAndNotes[scaleName];
  const rootMidi = scaleMidis[0];
  const octaveDiff = Math.floor((noteMidi - rootMidi) / 12);
  const alignedMidis = scaleMidis.map((m) => m + 12 * octaveDiff);
  const noteIdx = nearestNumberIndex(noteMidi, alignedMidis, preferHigher);
  const noteMatch = scaleNotes[noteIdx];
  return note_default.transpose(noteMatch, interval_default.fromSemitones(12 * octaveDiff));
}

/**
 * Turns numbers into notes in the scale (zero indexed) or quantizes notes to a scale.
 *
 * When describing notes via numbers, note that negative numbers can be used to wrap backwards
 * in the scale as well as sharps or flats to produce notes outside of the scale.
 *
 * Also sets scale for other scale operations, like {@link Pattern#scaleTranspose}.
 *
 * A scale consists of a root note (e.g. `c4`, `c`, `f#`, `bb4`) followed by semicolon (':') and then a [scale type](https://github.com/tonaljs/tonal/blob/main/packages/scale-type/data.ts).
 *
 * The scale name must be written without spaces (because it would be interpreted as a multi-step pattern otherwise).
 * If your scale name includes spaces, replace them with colons.
 *
 * The root note defaults to octave 3, if no octave number is given.
 *
 * @name scale
 * @tags tonal
 * @param {string} scale Name of scale
 * @memberof Pattern.prototype
 * @returns {Pattern}
 * @example
 * n("0 2 4 6 4 2").scale("C:major")
 * @example
 * n("[0,7] 4 [2,7] 4")
 * .scale("C:<major minor>/2")
 * .s("piano")
 * @example
 * n(rand.range(0,12).segment(8))
 * .scale("C:ritusen")
 * .s("piano")
 * @example
 * n("<[0,7b] [-4# -4] [-2,7##] 4 [0,7] [-4# -4b] [-2,7###] 4b>*4")
 * .scale("C:<major minor>/2")
 * .s("piano")
 * @example
 * note("C1*16").transpose(irand(36)).scale('Cb2 major').scaleTranspose(3)
 * @example
 * n("[0 0] [1 2] [3 4] [5 6]").scale("C:major:blues")
 */
const scale = register(
  'scale',
  function (scale, pat) {
    // Supports ':' list syntax in mininotation
    if (Array.isArray(scale)) {
      scale = scale.flat().join(' ');
    }
    return pat.withHaps((haps) => {
      haps = haps.map((hap) => {
        let hVal = hap.value;
        const isObject = typeof hVal === 'object';
        // If hVal is a pure value, place it on `n` so that we interpret it as a scale degree
        hVal = isObject ? hVal : { n: hVal };
        const { note, n, value, ...otherValues } = hVal;
        const noteOrStep = note ?? n ?? value;
        if (noteOrStep === undefined) {
          logger(
            `[tonal] Invalid value format for 'scale'. Value must contain n, note, or value but received keys [${Object.keys(hVal).join(', ')}]`,
            'error',
          );
          return hap; // pass the value through unchanged
        }
        let scaleNote;
        if (isNote(noteOrStep)) {
          // Note case (quantize to scale)
          scaleNote = _getNearestScaleNote(scale, noteOrStep);
          hap.value = { ...otherValues, note: scaleNote };
        } else {
          // Step case (convert to note in scale)
          try {
            const [number, offset] = _convertStepToNumberAndOffset(noteOrStep);
            if (otherValues.anchor) {
              scaleNote = stepInNamedScale(number, scale, otherValues.anchor);
            } else {
              scaleNote = scaleStep(number, scale);
            }
            if (offset != 0) scaleNote = note_default.transpose(scaleNote, interval_default.fromSemitones(offset));
          } catch (err) {
            errorLogger(err, 'tonal');
            return; // will be removed
          }
        }
        hap.value = isObject ? { ...otherValues, note: scaleNote } : scaleNote;
        // Tag with scale for downsteam scale-aware operations
        return hap.setContext({ ...hap.context, scale });
      });
      return removeUndefineds(haps);
    });
  },
  true,
  true, // preserve step count
);

var dist = {};

var dictionaryVoicing$1 = {};

var getBestVoicing = {};

var hasRequiredGetBestVoicing;

function requireGetBestVoicing () {
	if (hasRequiredGetBestVoicing) return getBestVoicing;
	hasRequiredGetBestVoicing = 1;
	getBestVoicing.__esModule = true;
	getBestVoicing.getBestVoicing = undefined;
	function getBestVoicing$1(voicingOptions) {
	    var chord = voicingOptions.chord, range = voicingOptions.range, finder = voicingOptions.finder, picker = voicingOptions.picker, lastVoicing = voicingOptions.lastVoicing;
	    var voicings = finder(chord, range);
	    if (!voicings.length) {
	        return [];
	    }
	    return picker(voicings, lastVoicing);
	}
	getBestVoicing.getBestVoicing = getBestVoicing$1;
	
	return getBestVoicing;
}

var voicingsInRange = {};

const require$$0 = /*@__PURE__*/getAugmentedNamespace(dist$1);

var tokenizeChord = {};

var hasRequiredTokenizeChord;

function requireTokenizeChord () {
	if (hasRequiredTokenizeChord) return tokenizeChord;
	hasRequiredTokenizeChord = 1;
	tokenizeChord.__esModule = true;
	tokenizeChord.tokenizeChord = undefined;
	function tokenizeChord$1(chord) {
	    var match = (chord || '').match(/^([A-G][b#]*)([^\/]*)[\/]?([A-G][b#]*)?$/);
	    if (!match) {
	        // console.warn('could not tokenize chord', chord);
	        return [];
	    }
	    return match.slice(1);
	}
	tokenizeChord.tokenizeChord = tokenizeChord$1;
	
	return tokenizeChord;
}

var hasRequiredVoicingsInRange;

function requireVoicingsInRange () {
	if (hasRequiredVoicingsInRange) return voicingsInRange;
	hasRequiredVoicingsInRange = 1;
	voicingsInRange.__esModule = true;
	voicingsInRange.voicingsInRange = undefined;
	var tonal_1 = require$$0;
	var dictionaryVoicing_1 = requireDictionaryVoicing();
	var tokenizeChord_1 = requireTokenizeChord();
	function voicingsInRange$1(chord, dictionary, range) {
	    if (dictionary === undefined) { dictionary = dictionaryVoicing_1.lefthand; }
	    if (range === undefined) { range = ['D3', 'A4']; }
	    var _a = (0, tokenizeChord_1.tokenizeChord)(chord), tonic = _a[0], symbol = _a[1];
	    if (!dictionary[symbol]) {
	        return [];
	    }
	    // resolve array of interval arrays for the wanted symbol
	    var voicings = dictionary[symbol].map(function (intervals) { return intervals.split(' '); });
	    var notesInRange = tonal_1.Range.chromatic(range); // gives array of notes inside range
	    return voicings.reduce(function (voiced, voicing) {
	        // transpose intervals relative to first interval (e.g. 3m 5P > 1P 3M)
	        var relativeIntervals = voicing.map(function (interval) { return tonal_1.Interval.substract(interval, voicing[0]); });
	        // get enharmonic correct pitch class the bottom note
	        var bottomPitchClass = tonal_1.Note.transpose(tonic, voicing[0]);
	        // get all possible start notes for voicing
	        var starts = notesInRange
	            // only get the start notes:
	            .filter(function (note) { return tonal_1.Note.chroma(note) === tonal_1.Note.chroma(bottomPitchClass); })
	            // filter out start notes that will overshoot the top end of the range
	            .filter(function (note) {
	            return tonal_1.Note.midi(tonal_1.Note.transpose(note, relativeIntervals[relativeIntervals.length - 1])) <= tonal_1.Note.midi(range[1]);
	        })
	            // replace Range.chromatic notes with the correct enharmonic equivalents
	            .map(function (note) { return tonal_1.Note.enharmonic(note, bottomPitchClass); });
	        // render one voicing for each start note
	        var notes = starts.map(function (start) { return relativeIntervals.map(function (interval) { return tonal_1.Note.transpose(start, interval); }); });
	        return voiced.concat(notes);
	    }, []);
	}
	voicingsInRange.voicingsInRange = voicingsInRange$1;
	
	return voicingsInRange;
}

var hasRequiredDictionaryVoicing;

function requireDictionaryVoicing () {
	if (hasRequiredDictionaryVoicing) return dictionaryVoicing$1;
	hasRequiredDictionaryVoicing = 1;
	(function (exports) {
		var __assign = (dictionaryVoicing$1.__assign) || function () {
		    __assign = Object.assign || function(t) {
		        for (var s, i = 1, n = arguments.length; i < n; i++) {
		            s = arguments[i];
		            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
		                t[p] = s[p];
		        }
		        return t;
		    };
		    return __assign.apply(this, arguments);
		};
		var __rest = (dictionaryVoicing$1.__rest) || function (s, e) {
		    var t = {};
		    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
		        t[p] = s[p];
		    if (s != null && typeof Object.getOwnPropertySymbols === "function")
		        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
		            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
		                t[p[i]] = s[p[i]];
		        }
		    return t;
		};
		exports.__esModule = true;
		exports.dictionaryVoicing = exports.dictionaryVoicingFinder = exports.triads = exports.guidetones = exports.lefthand = undefined;
		var getBestVoicing_1 = requireGetBestVoicing();
		var voicingsInRange_1 = requireVoicingsInRange();
		exports.lefthand = {
		    m7: ['3m 5P 7m 9M', '7m 9M 10m 12P'],
		    '7': ['3M 6M 7m 9M', '7m 9M 10M 13M'],
		    '^7': ['3M 5P 7M 9M', '7M 9M 10M 12P'],
		    '69': ['3M 5P 6A 9M'],
		    m7b5: ['3m 5d 7m 8P', '7m 8P 10m 12d'],
		    '7b9': ['3M 6m 7m 9m', '7m 9m 10M 13m'],
		    '7b13': ['3M 6m 7m 9m', '7m 9m 10M 13m'],
		    o7: ['1P 3m 5d 6M', '5d 6M 8P 10m'],
		    '7#11': ['7m 9M 11A 13A'],
		    '7#9': ['3M 7m 9A'],
		    mM7: ['3m 5P 7M 9M', '7M 9M 10m 12P'],
		    m6: ['3m 5P 6M 9M', '6M 9M 10m 12P']
		};
		exports.guidetones = {
		    m7: ['3m 7m', '7m 10m'],
		    m9: ['3m 7m', '7m 10m'],
		    '7': ['3M 7m', '7m 10M'],
		    '^7': ['3M 7M', '7M 10M'],
		    '^9': ['3M 7M', '7M 10M'],
		    '69': ['3M 6M'],
		    '6': ['3M 6M', '6M 10M'],
		    m7b5: ['3m 7m', '7m 10m'],
		    '7b9': ['3M 7m', '7m 10M'],
		    '7b13': ['3M 7m', '7m 10M'],
		    o7: ['3m 6M', '6M 10m'],
		    '7#11': ['3M 7m', '7m 10M'],
		    '7#9': ['3M 7m', '7m 10M'],
		    mM7: ['3m 7M', '7M 10m'],
		    m6: ['3m 6M', '6M 10m']
		};
		exports.triads = {
		    M: ['1P 3M 5P', '3M 5P 8P', '5P 8P 10M'],
		    m: ['1P 3m 5P', '3m 5P 8P', '5P 8P 10m'],
		    o: ['1P 3m 5d', '3m 5d 8P', '5d 8P 10m'],
		    aug: ['1P 3m 5A', '3m 5A 8P', '5A 8P 10m']
		};
		var dictionaryVoicingFinder = function (dictionary) { return function (chordSymbol, range) {
		    return (0, voicingsInRange_1.voicingsInRange)(chordSymbol, dictionary, range);
		}; };
		exports.dictionaryVoicingFinder = dictionaryVoicingFinder;
		var dictionaryVoicing = function (props) {
		    var dictionary = props.dictionary, range = props.range, rest = __rest(props, ["dictionary", "range"]);
		    return (0, getBestVoicing_1.getBestVoicing)(__assign(__assign({}, rest), { range: range, finder: (0, exports.dictionaryVoicingFinder)(dictionary) }));
		};
		exports.dictionaryVoicing = dictionaryVoicing;
		
	} (dictionaryVoicing$1));
	return dictionaryVoicing$1;
}

var minTopNoteDiff$1 = {};

var hasRequiredMinTopNoteDiff;

function requireMinTopNoteDiff () {
	if (hasRequiredMinTopNoteDiff) return minTopNoteDiff$1;
	hasRequiredMinTopNoteDiff = 1;
	minTopNoteDiff$1.__esModule = true;
	minTopNoteDiff$1.minTopNoteDiff = undefined;
	var tonal_1 = require$$0;
	function minTopNoteDiff(voicings, lastVoicing) {
	    if (!lastVoicing) {
	        return voicings[0];
	    }
	    var diff = function (voicing) {
	        return Math.abs(tonal_1.Note.midi(lastVoicing[lastVoicing.length - 1]) - tonal_1.Note.midi(voicing[voicing.length - 1]));
	    };
	    return voicings.reduce(function (best, current) { return (diff(current) < diff(best) ? current : best); }, voicings[0]);
	}
	minTopNoteDiff$1.minTopNoteDiff = minTopNoteDiff;
	
	return minTopNoteDiff$1;
}

var hasRequiredDist;

function requireDist () {
	if (hasRequiredDist) return dist;
	hasRequiredDist = 1;
	(function (exports) {
		exports.__esModule = true;
		var dictionaryVoicing_1 = requireDictionaryVoicing();
		var minTopNoteDiff_1 = requireMinTopNoteDiff();
		var getBestVoicing_1 = requireGetBestVoicing();
		var tokenizeChord_1 = requireTokenizeChord();
		exports["default"] = {
		    tokenizeChord: tokenizeChord_1.tokenizeChord,
		    getBestVoicing: getBestVoicing_1.getBestVoicing,
		    dictionaryVoicing: dictionaryVoicing_1.dictionaryVoicing,
		    dictionaryVoicingFinder: dictionaryVoicing_1.dictionaryVoicingFinder,
		    lefthand: dictionaryVoicing_1.lefthand,
		    guidetones: dictionaryVoicing_1.guidetones,
		    triads: dictionaryVoicing_1.triads,
		    minTopNoteDiff: minTopNoteDiff_1.minTopNoteDiff
		};
		
	} (dist));
	return dist;
}

var distExports = requireDist();
const _voicings = /*@__PURE__*/getDefaultExportFromCjs(distExports);

// explore them here: https://codesandbox.io/s/voicing-explorer-ireal-47tkx5?file=/src/ireal.js:0-16036
// scraped via: https://codesandbox.io/s/ireal-midi-scraper-2-gjz2mr?file=/src/index.js

const simple = {
  2: ['1P 5P 8P 9M', '1P 5P 8P 9M 12P', '5P 8P 9M 12P'],
  5: ['1P 5P 8P 12P', '5P 8P 12P 15P'],
  6: ['1P 5P 6M 8P 10M', '1P 5P 8P 10M 13M', '3M 5P 8P 10M 13M', '5P 8P 10M 12P 13M'],
  7: [
    '1P 5P 7m 8P 10M',
    '1P 7m 8P 10M 12P',
    '3M 7m 8P 10M 12P',
    '3M 7m 8P 10M 14m',
    '3M 7m 10M 12P 15P',
    '7m 10M 12P 14m 15P',
    '7m 10M 12P 15P 17M',
  ],
  9: [
    '1P 5P 7m 9M 10M',
    '1P 7m 9M 10M 12P',
    '3M 7m 8P 9M 12P',
    '7m 9M 10M 14m 15P',
    '3M 7m 8P 12P 16M',
    '7m 10M 12P 15P 16M',
  ],
  11: ['1P 5P 7m 9M 11P', '5P 7m 8P 9M 11P', '7m 8P 9M 11P 12P', '7m 8P 11P 12P 16M'],
  13: ['1P 6M 7m 9M 10M', '1P 7m 9M 10M 13M', '3M 7m 8P 9M 13M', '7m 8P 9M 10M 13M', '7m 9M 10M 13M 15P'],
  69: ['1P 5P 6M 9M 10M', '1P 5P 9M 10M 13M', '3M 5P 8P 9M 13M', '5P 8P 9M 10M 13M'],
  add9: ['1P 5P 8P 9M 10M', '1P 5P 9M 10M 12P', '3M 8P 9M 10M 12P', '3M 8P 9M 12P 15P', '5P 8P 9M 12P 17M'],
  '+': [
    '1P 3M 6m 8P 10M',
    '1P 6m 8P 10M 13m',
    '3M 6m 8P 10M 13m',
    '3M 8P 10M 13m 15P',
    '6m 8P 10M 13m 15P',
    '6m 10M 13m 15P 17M',
  ],
  o: ['1P 5d 8P 10m 12d', '3m 8P 10m 12d 15P', '5d 8P 10m 12d 15P'],
  h: [
    '3m 5d 7m 8P 10m',
    '1P 5d 7m 10m 12d',
    '3m 7m 8P 10m 12d',
    '3m 7m 8P 12d 14m',
    '5d 7m 8P 10m 14m',
    '5d 8P 10m 12d 14m',
    '7m 10m 12d 14m 15P',
    '5d 8P 10m 14m 17m',
  ],
  sus: ['1P 4P 5P 8P', '1P 4P 5P 8P 11P', '5P 8P 11P 12P', '5P 8P 11P 12P 15P'],
  '^': ['1P 5P 8P 10M', '1P 5P 8P 10M 12P', '3M 5P 8P 10M 12P', '3M 8P 10M 12P 15P', '5P 8P 10M 12P 15P'],
  '-': ['1P 3m 5P 8P 10m', '1P 5P 8P 10m 12P', '3m 5P 8P 10m 12P', '5P 8P 10m 12P 15P'],
  '^7': ['1P 5P 7M 10M 12P', '1P 10M 12P 14M', '3M 8P 10M 12P 14M', '5P 8P 10M 12P 14M', '5P 8P 10M 14M 17M'],
  '-7': [
    '1P 3m 5P 7m 10m',
    '1P 5P 7m 10m 12P',
    '3m 7m 8P 10m 12P',
    '3m 7m 8P 10m 14m',
    '5P 7m 8P 10m 14m',
    '7m 10m 12P 14m 15P',
    '5P 8P 10m 14m 17m',
    '7m 10m 12P 15P 17m',
  ],
  '7sus': ['1P 5P 7m 8P 11P', '5P 8P 11P 12P 14m', '7m 8P 11P 12P 14m', '7m 11P 12P 14m 18P'],
  h7: [
    '3m 5d 7m 8P 10m',
    '1P 5d 7m 10m 12d',
    '1P 7m 10m 12d',
    '3m 7m 8P 10m 12d',
    '3m 7m 8P 12d 14m',
    '5d 7m 8P 10m 14m',
    '5d 8P 10m 12d 14m',
    '7m 10m 12d 14m 15P',
    '5d 8P 10m 14m 17m',
  ],
  o7: [
    '1P 6M 8P 10m 12d',
    '1P 6M 10m 12d 13M',
    '3m 8P 10m 12d 13M',
    '3m 8P 12d 13M 15P',
    '5d 10m 12d 13M 15P',
    '5d 10m 13M 15P 17m',
    '6M 12d 13M 15P 17m',
    '6M 12d 15P 17m 19d',
  ],
  '^9': [
    '1P 5P 7M 9M 10M',
    '1P 7M 9M 10M 12P',
    '3M 7M 8P 9M 12P',
    '3M 7M 8P 12P 16M',
    '5P 8P 10M 14M 16M',
    '7M 8P 10M 12P 16M',
  ],
  '^13': ['1P 6M 7M 9M 10M', '1P 7M 9M 10M 13M', '3M 7M 8P 9M 13M', '3M 7M 8P 13M 16M', '7M 8P 10M 13M 16M'],
  '^7#11': ['1P 5P 7M 10M 12d', '3M 7M 8P 10M 12d', '1P 7M 10M 12d 14M', '3M 7M 8P 12d 14M', '5P 8P 10M 12d 14M'],
  '^9#11': ['1P 3M 5d 7M 9M', '1P 7M 9M 10M 12d', '3M 7M 8P 9M 12d', '3M 8P 9M 12d 14M'],
  '^7#5': ['1P 6m 7M 10M 13m', '3M 7M 8P 10M 13m', '6m 7M 8P 10M 13m'],
  '-6': [
    '1P 3m 5P 6M 8P',
    '1P 5P 6M 8P 10m',
    '3m 5P 6M 8P 10m',
    '1P 5P 8P 10m 13M',
    '3m 5P 8P 10m 13M',
    '5P 8P 10m 12P 13M',
    '5P 8P 10m 13M 15P',
  ],
  '-69': [
    '1P 3m 5P 6M 9M',
    '3m 5P 6M 8P 9M',
    '3m 6M 9M 10m 12P',
    '1P 5P 9M 10m 13M',
    '3m 5P 8P 9M 13M',
    '5P 8P 9M 10m 13M',
    '5P 8P 10m 13M 16M',
  ],
  '-^7': ['1P 3m 5P 7M 10m', '1P 5P 7M 10m 12P', '3m 7M 8P 10m 12P', '5P 7M 8P 10m 14M', '5P 8P 10m 14M 17m'],
  '-^9': ['1P 3m 5P 7M 9M', '1P 7M 9M 10m 12P', '3m 7M 8P 9M 12P', '5P 8P 9M 10m 14M'],
  '-9': [
    '1P 3m 5P 7m 9M',
    '3m 5P 7m 8P 9M',
    '3m 7m 8P 9M 12P',
    '5P 8P 9M 10m 14m',
    '3m 7m 9M 12P 15P',
    '7m 10m 12P 15P 16M',
  ],
  '-add9': ['1P 2M 3m 5P 8P', '1P 3m 5P 9M', '3m 5P 8P 9M 12P', '5P 8P 9M 10m 12P'],
  '-11': [
    '1P 3m 7m 9M 11P',
    '3m 7m 8P 9M 11P',
    '1P 4P 7m 10m 12P',
    '5P 8P 11P 14m',
    '3m 7m 9M 11P 15P',
    '5P 8P 11P 14m 16M',
    '7m 10m 12P 15P 18P',
  ],
  '-7b5': [
    '3m 5d 7m 8P 10m',
    '1P 7m 10m 12d',
    '1P 5d 7m 10m 12d',
    '3m 7m 8P 10m 12d',
    '3m 7m 8P 12d 14m',
    '5d 7m 8P 10m 14m',
    '5d 8P 10m 12d 14m',
    '7m 10m 12d 14m 15P',
    '5d 8P 10m 14m 17m',
  ],
  h9: ['1P 7m 9M 10m 12d', '3m 7m 8P 9M 12d', '5d 8P 9M 10m 14m', '7m 10m 12d 15P 16M'],
  '-b6': ['1P 5P 6m 8P 10m', '1P 5P 8P 10m 13m', '3m 5P 8P 10m 13m', '5P 8P 10m 13m', '5P 8P 10m 13m 15P'],
  '-#5': ['1P 6m 8P 10m 13m', '3m 6m 8P 10m 13m', '6m 8P 10m 13m 15P'],
  '7b9': ['1P 3M 7m 9m 10M', '3M 7m 8P 9m 10M', '3M 7m 8P 9m 14m', '7m 9m 10M 14m 15P'],
  '7#9': ['1P 3M 7m 10m', '3M 7m 8P 10m 14m', '7m 10m 10M 14m 15P'],
  '7#11': ['1P 3M 7m 10M 12d', '3M 7m 8P 10M 12d', '7m 10M 12d 14m 15P'],
  '7b5': ['1P 3M 7m 10M 12d', '3M 7m 8P 10M 12d', '7m 10M 12d 14m 15P'],
  '7#5': ['1P 3M 7m 10M 13m', '3M 7m 8P 10M 13m', '3M 7m 8P 13m 14m', '7m 10M 13m 14m 15P'],
  '9#11': ['1P 7m 9M 10M 12d', '3M 7m 8P 9M 12d', '7m 10M 12d 15P 16M'],
  '9b5': ['1P 7m 9M 10M 12d', '3M 7m 8P 9M 12d', '7m 10M 12d 15P 16M'],
  '9#5': ['1P 7m 9M 10M 13m', '3M 7m 9M 10M 13m', '3M 7m 9M 13m 14m', '7m 10M 13m 14m 16M', '7m 10M 13m 16M 17M'],
  '7b13': ['1P 3M 7m 10M 13m', '3M 7m 8P 10M 13m', '3M 7m 8P 13m 14m', '7m 10M 13m 14m 15P'],
  '7#9#5': ['1P 3M 7m 10m 13m', '3M 7m 10m 13m 15P', '7m 10M 13m 15P 17m'],
  '7#9b5': ['1P 3M 7m 10m 12d', '3M 7m 10m 12d 15P', '7m 10M 12d 15P 17m'],
  '7#9#11': ['1P 3M 7m 10m 12d', '3M 7m 10m 12d 15P', '7m 10M 12d 15P 17m'],
  '7b9#11': ['1P 7m 9m 10M 12d', '3M 7m 8P 9m 12d', '7m 8P 10M 12d 16m'],
  '7b9b5': ['1P 7m 9m 10M 12d', '3M 7m 8P 9m 12d', '7m 8P 10M 12d 16m'],
  '7b9#5': ['1P 7m 9m 10M 13m', '3M 7m 8P 9m 13m', '7m 9m 10M 13m 15P'],
  '7b9#9': ['1P 3M 7m 9m 10m', '3M 7m 8P 9m 10m', '7m 8P 10M 16m 17m'],
  '7b9b13': ['1P 7m 9m 10M 13m', '3M 7m 8P 9m 13m', '7m 9m 10M 13m 15P'],
  '7alt': [
    '3M 7m 8P 9m 12d',
    '1P 7m 10m 10M 13m',
    '3M 7m 8P 10m 13m',
    '3M 7m 9m 12d 15P',
    '3M 7m 10m 13m 15P',
    '7m 10M 12d 15P 17m',
    '7m 10M 13m 15P 17m',
  ],
  '13#11': ['1P 6M 7m 10M 12d', '3M 7m 9M 12d 13M', '7m 10M 12d 13M 16M'],
  '13b9': ['1P 3M 6M 7m 9m', '1P 6M 7m 9m 10M', '3M 7m 9m 10M 13M', '3M 7m 10M 13M 16m', '7m 10M 13M 16m 17M'],
  '13#9': ['1P 3M 6M 7m 10m', '3M 7m 8P 10m 13M', '7m 10M 13M 14m 17m'],
  '7b9sus': ['1P 5P 7m 9m 11P', '5P 7m 8P 9m 11P', '7m 8P 11P 14m 16m'],
  '7susadd3': ['1P 4P 5P 7m 10M', '5P 8P 10M 11P 14m', '7m 11P 12P 15P 17M'],
  '9sus': ['1P 5P 7m 9M 11P', '5P 7m 8P 9M 11P', '7m 8P 9M 11P 12P', '7m 8P 11P 12P 16M'],
  '13sus': ['1P 4P 6M 7m 9M', '1P 7m 9M 11P 13M', '5P 7m 9M 11P 13M', '7m 9M 11P 13M 15P'],
  '7b13sus': ['1P 5P 7m 11P 13m', '5P 7m 8P 11P 13m', '7m 11P 13m 14m 15P'],
};

const complex = {
  2: ['1P 5P 6M 8P 9M', '1P 5P 8P 9M 12P', '5P 8P 9M 12P 13M', '5P 8P 9M 12P 15P'],
  5: ['1P 5P 8P 12P', '1P 5P 8P 9M 12P', '5P 8P 12P 15P', '5P 8P 12P 15P 16M'],
  6: ['1P 5P 6M 9M 10M', '1P 5P 9M 10M 13M', '3M 5P 9M 10M 13M', '5P 8P 9M 10M 13M', '3M 6M 9M 12P 15P'],
  7: [
    '1P 5P 7m 8P 10M',
    '1P 7m 8P 10M 12P',
    '3M 7m 8P 10M 12P',
    '3M 7m 8P 10M 14m',
    '3M 7m 10M 12P 15P',
    '7m 10M 12P 14m 15P',
    '7m 10M 12P 15P 17M',
    '7m 10M 14m 17M 19P',
  ],
  9: [
    '1P 6M 7m 9M 10M',
    '3M 7m 9M 10M 12P',
    '1P 7m 9M 10M 13M',
    '3M 7m 9M 10M 13M',
    '3M 7m 9M 12P 15P',
    '7m 10M 12P 13M 16M',
    '7m 10M 13M 16M 17M',
    '7m 10M 13M 16M 19P',
  ],
  11: [
    '1P 4P 6M 7m 9M',
    '1P 5P 7m 9M 11P',
    '4P 6M 7m 9M 11P',
    '5P 8P 9M 11P 14m',
    '7m 9M 11P 13M 15P',
    '7m 11P 12P 14m 18P',
  ],
  13: [
    '3M 7m 9M 10M 13M',
    '3M 7m 9M 13M 15P',
    '3M 7m 10M 13M 16M',
    '7m 10M 12P 13M 16M',
    '7m 10M 13M 16M 17M',
    '7m 10M 13M 16M 19P',
  ],
  69: ['1P 5P 6M 9M 10M', '1P 5P 9M 10M 13M', '3M 5P 9M 10M 13M', '5P 8P 9M 10M 13M', '3M 6M 9M 12P 15P'],
  add9: [
    '1P 5P 8P 9M 10M',
    '1P 5P 9M 10M 12P',
    '3M 8P 9M 10M 12P',
    '3M 8P 9M 12P 15P',
    '5P 8P 9M 10M 15P',
    '5P 8P 9M 12P 17M',
  ],
  '+': [
    '1P 6m 8P 9M 10M',
    '1P 6m 8P 10M 13m',
    '3M 8P 9M 10M 13m',
    '3M 8P 10M 13m 15P',
    '6m 10M 13m 15P 16M',
    '6m 10M 13m 15P 17M',
  ],
  o: [
    '1P 6M 8P 10m 12d',
    '1P 6M 10m 12d 13M',
    '3m 8P 10m 12d 13M',
    '3m 8P 12d 13M 15P',
    '5d 10m 12d 13M 15P',
    '5d 10m 13M 15P 17m',
    '6M 12d 13M 15P 17m',
    '6M 12d 15P 17m 19d',
  ],
  h: [
    '1P 5d 7m 10m 11P',
    '3m 5d 7m 8P 11P',
    '5d 7m 8P 10m 11P',
    '1P 7m 10m 12d',
    '3m 7m 8P 12d 14m',
    '5d 8P 10m 11P 14m',
    '7m 10m 11P 12d 14m',
    '7m 10m 12d 14m 15P',
    '5d 8P 10m 14m 17m',
  ],
  sus: [
    '1P 4P 5P 8P 9M',
    '1P 4P 5P 8P 11P',
    '1P 5P 8P 9M 11P',
    '5P 8P 9M 11P 12P',
    '5P 8P 11P 12P 13M',
    '5P 8P 11P 13M 15P',
  ],
  '^': [
    '1P 3M 5P 6M 9M',
    '1P 5P 8P 10M 12P',
    '3M 5P 9M 10M 12P',
    '1P 5P 8P 10M 13M',
    '3M 8P 10M 13M 15P',
    '5P 9M 10M 12P 15P',
  ],
  '-': [
    '1P 3m 5P 8P 10m',
    '1P 3m 5P 9M 11P',
    '3m 5P 8P 9M 11P',
    '5P 8P 9M 10m 11P',
    '1P 5P 9M 10m 12P',
    '3m 5P 8P 10m 12P',
    '5P 8P 10m 12P 15P',
  ],
  '^7': [
    '1P 6M 7M 9M 10M',
    '3M 7M 9M 10M 12P',
    '1P 7M 9M 10M 13M',
    '3M 7M 9M 10M 13M',
    '3M 7M 9M 12P 13M',
    '3M 7M 9M 13M 14M',
    '3M 7M 10M 13M 16M',
    '7M 10M 13M 14M 16M',
    '7M 10M 13M 16M 17M',
    '7M 10M 13M 16M 19P',
  ],
  '-7': [
    '1P 3m 5P 7m 9M',
    '1P 3m 5P 7m 10m',
    '1P 5P 7m 10m 11P',
    '3m 7m 8P 10m 11P',
    '1P 5P 7m 10m 12P',
    '3m 7m 9M 10m 12P',
    '3m 7m 8P 10m 14m',
    '5P 7m 9M 10m 14m',
    '7m 10m 11P 14m 15P',
    '7m 10m 12P 15P 16M',
    '5P 8P 11P 14m 17m',
    '7m 10m 12P 15P 17m',
  ],
  '7sus': [
    '1P 4P 6M 7m 9M',
    '1P 5P 7m 9M 11P',
    '4P 6M 7m 9M 11P',
    '5P 8P 9M 11P 14m',
    '7m 9M 11P 13M 15P',
    '7m 11P 12P 14m 18P',
  ],
  h7: [
    '1P 5d 7m 10m 11P',
    '3m 5d 7m 8P 11P',
    '5d 7m 8P 10m 11P',
    '1P 7m 10m 12d',
    '3m 7m 8P 10m 12d',
    '3m 7m 8P 12d 14m',
    '5d 8P 10m 11P 14m',
    '7m 10m 11P 12d 14m',
    '7m 10m 12d 14m 15P',
    '5d 8P 10m 14m 17m',
  ],
  o7: [
    '1P 6M 8P 10m 12d',
    '1P 6M 10m 12d 13M',
    '3m 8P 10m 12d 13M',
    '3m 8P 12d 13M 15P',
    '5d 10m 12d 13M 15P',
    '5d 10m 13M 15P 17m',
    '6M 12d 13M 15P 17m',
    '6M 12d 15P 17m 19d',
  ],
  '^9': [
    '1P 6M 7M 9M 10M',
    '1P 7M 9M 10M 13M',
    '3M 7M 9M 10M 13M',
    '3M 7M 9M 12P 13M',
    '3M 7M 8P 9M 13M',
    '3M 7M 9M 13M 14M',
    '3M 7M 10M 13M 16M',
    '7M 10M 13M 14M 16M',
    '7M 10M 13M 16M 17M',
    '7M 10M 13M 16M 19P',
  ],
  '^13': [
    '1P 6M 7M 9M 10M',
    '1P 7M 9M 10M 13M',
    '3M 7M 9M 12P 13M',
    '3M 7M 9M 10M 13M',
    '3M 7M 8P 9M 13M',
    '3M 7M 9M 13M 14M',
    '3M 7M 10M 13M 16M',
    '7M 10M 13M 14M 16M',
    '7M 10M 13M 16M 17M',
    '7M 10M 13M 16M 19P',
  ],
  '^7#11': [
    '1P 3M 5d 7M 9M',
    '1P 7M 9M 10M 12d',
    '3M 7M 9M 10M 12d',
    '3M 7M 9M 12d 13M',
    '3M 7M 10M 12d 14M',
    '7M 10M 12d 13M 14M',
    '7M 10M 12d 13M 16M',
    '7M 10M 12d 14M 17M',
  ],
  '^9#11': [
    '1P 3M 5d 7M 9M',
    '1P 7M 9M 10M 12d',
    '3M 7M 9M 10M 12d',
    '3M 7M 9M 12d 13M',
    '3M 7M 9M 12d 14M',
    '7M 10M 12d 14M 16M',
    '7M 10M 12d 13M 16M',
  ],
  '^7#5': ['1P 6m 7M 10M 13m', '3M 7M 9M 10M 13m', '3M 7M 10M 13m 14M', '7M 10M 13m 14M 16M', '7M 10M 13m 14M 17M'],
  '-6': [
    '1P 3m 5P 6M 9M',
    '3m 5P 6M 8P 9M',
    '1P 5P 6M 10m 11P',
    '3m 5P 6M 8P 11P',
    '1P 5P 9M 10m 13M',
    '3m 5P 8P 9M 13M',
    '5P 8P 10m 11P 13M',
    '5P 8P 10m 13M 16M',
  ],
  '-69': [
    '1P 3m 5P 6M 9M',
    '3m 5P 6M 8P 9M',
    '3m 6M 9M 10m 12P',
    '1P 5P 9M 10m 13M',
    '3m 5P 8P 9M 13M',
    '5P 8P 9M 10m 13M',
    '5P 8P 10m 13M 16M',
  ],
  '-^7': [
    '1P 3m 5P 7M 9M',
    '1P 5P 7M 10m 11P',
    '3m 7M 9M 10m 11P',
    '3m 7M 9M 10m 12P',
    '3m 7M 9M 12P 14M',
    '7M 10m 11P 12P 14M',
    '7M 10m 12P 14M 16M',
  ],
  '-^9': [
    '1P 3m 5P 7M 9M',
    '1P 5P 7M 10m 11P',
    '3m 7M 9M 10m 11P',
    '3m 7M 9M 10m 12P',
    '3m 7M 9M 12P 14M',
    '7M 10m 11P 12P 14M',
    '7M 10m 12P 14M 16M',
  ],
  '-9': [
    '1P 3m 5P 7m 9M',
    '1P 3m 7m 9M 11P',
    '3m 7m 9M 10m 11P',
    '3m 7m 9M 10m 12P',
    '3m 7m 9M 10m 14m',
    '3m 7m 9M 12P 15P',
    '7m 10m 11P 14m 16M',
    '7m 10m 12P 16M 18P',
  ],
  '-add9': ['1P 2M 3m 5P 8P', '1P 3m 5P 9M', '3m 5P 8P 9M 12P', '5P 8P 9M 10m 12P'],
  '-11': [
    '3m 5P 7m 9M 11P',
    '7m 9M 10m 11P',
    '1P 4P 7m 10m 12P',
    '3m 7m 9M 11P 12P',
    '7m 9M 10m 11P 12P',
    '3m 7m 9M 11P 14m',
    '4P 10m 12P 14m',
    '5P 8P 11P 14m',
    '5P 8P 11P 14m 16M',
    '7m 10m 12P 16M 18P',
    '7m 10m 11P 16M 21m',
  ],
  '-7b5': [
    '1P 5d 7m 10m 11P',
    '3m 5d 7m 8P 11P',
    '5d 7m 8P 10m 11P',
    '1P 7m 10m 12d',
    '3m 7m 8P 10m 12d',
    '3m 7m 8P 12d 14m',
    '5d 8P 10m 11P 14m',
    '7m 10m 11P 12d 14m',
    '7m 10m 12d 14m 15P',
    '5d 8P 10m 14m 17m',
  ],
  h9: [
    '3m 5d 7m 9M 11P',
    '1P 7m 9M 10m 12d',
    '3m 7m 9M 12d 14m',
    '5d 8P 9M 10m 14m',
    '7m 10m 11P 12d 14m',
    '7m 10m 12d 14m 16M',
  ],
  '-b6': ['1P 3m 5P 6m 8P', '3m 5P 8P 11P 13m', '5P 8P 10m 11P 13m'],
  '-#5': ['1P 6m 8P 10m 13m', '3m 6m 8P 11P 13m', '6m 8P 10m 13m 15P'],
  '7b9': ['1P 3M 7m 9m 10M', '3M 7m 8P 9m 10M', '3M 7m 8P 9m 14m', '7m 9m 10M 14m 15P'],
  '7#9': ['1P 3M 7m 10m', '3M 7m 10m 10M 12P', '3M 7m 10m 12P 14m', '7m 10M 12P 14m 17m'],
  '7#11': ['1P 3M 7m 9M 12d', '3M 7m 9M 12d 13M', '7m 10M 12d 13M 16M'],
  '7b5': ['1P 3M 7m 9M 12d', '3M 7m 9M 12d 13M', '7m 10M 12d 13M 16M'],
  '7#5': ['1P 3M 7m 10M 13m', '3M 7m 8P 10M 13m', '3M 7m 8P 13m 14m', '7m 10M 13m 14m 15P', '7m 10M 13m 14m 17M'],
  '9#11': ['1P 7m 9M 10M 12d', '3M 7m 8P 9M 12d', '7m 10M 12d 15P 16M'],
  '9b5': ['1P 7m 9M 10M 12d', '3M 7m 8P 9M 12d', '7m 10M 12d 15P 16M'],
  '9#5': ['1P 7m 9M 10M 13m', '3M 7m 9M 10M 13m', '3M 7m 9M 13m 14m', '7m 10M 13m 14m 16M', '7m 10M 13m 16M 17M'],
  '7b13': ['1P 3M 7m 10M 13m', '3M 7m 8P 10M 13m', '3M 7m 8P 13m 14m', '7m 10M 13m 14m 15P', '7m 10M 13m 14m 17M'],
  '7#9#5': ['3M 7m 10m 10M 13m', '3M 7m 10m 13m 14m', '7m 10M 13m 14m 17m'],
  '7#9b5': ['3M 7m 10m 10M 12d', '3M 7m 10m 12d 14m', '7m 10M 12d 14m 17m'],
  '7#9#11': ['3M 7m 10m 10M 12d', '3M 7m 10m 12d 14m', '7m 10M 12d 14m 17m'],
  '7b9#11': ['3M 7m 9m 10M 12d', '3M 7m 9m 12d 14m', '7m 8P 10M 12d 16m', '7m 10M 12d 14m 16m'],
  '7b9b5': ['3M 7m 9m 10M 12d', '3M 7m 9m 12d 14m', '7m 8P 10M 12d 16m', '7m 10M 12d 14m 16m'],
  '7b9#5': ['1P 7m 9m 10M 13m', '3M 7m 9m 10M 13m', '3M 7m 10M 13m 16m', '7m 10M 13m 14m 16m', '7m 10M 13m 16m 17M'],
  '7b9#9': ['1P 3M 7m 9m 10m', '3M 7m 10m 13m 16m', '7m 10M 13m 16m 17m'],
  '7b9b13': ['1P 7m 9m 10M 13m', '3M 7m 9m 10M 13m', '3M 7m 10M 13m 16m', '7m 10M 13m 14m 16m', '7m 10M 13m 16m 17M'],
  '7alt': [
    '3M 7m 8P 10m 13m',
    '3M 7m 9m 12d 13m',
    '3M 7m 9m 10m 13m',
    '3M 7m 10m 13m 14m',
    '3M 7m 9m 12d 14m',
    '3M 7m 10m 13m 15P',
    '3M 7m 10m 13m 16m',
    '7m 10M 12d 14m 16m',
    '7m 10M 12d 13m 16m',
    '7m 10M 13m 15P 17m',
    '7m 10M 13m 16m 17m',
    '7m 10M 13m 16m 19d',
  ],
  '13#11': ['3M 7m 9M 12d 13M', '7m 10M 12d 13M 16M'],
  '13b9': ['3M 7m 9m 10M 13M', '3M 7m 10M 13M 16m', '7m 10M 13M 16m 17M'],
  '13#9': ['3M 7m 10m 10M 13M', '7m 10M 13M 14m 17m'],
  '7b9sus': ['1P 5P 7m 9m 11P', '5P 7m 8P 9m 11P', '7m 8P 11P 14m 16m'],
  '7susadd3': ['1P 4P 5P 7m 10M', '5P 8P 10M 11P 14m', '7m 11P 12P 15P 17M'],
  '9sus': [
    '1P 4P 6M 7m 9M',
    '1P 5P 7m 9M 11P',
    '4P 6M 7m 9M 11P',
    '5P 8P 9M 11P 14m',
    '7m 9M 11P 13M 15P',
    '7m 11P 12P 14m 18P',
  ],
  '13sus': [
    '1P 4P 6M 7m 9M',
    '1P 7m 9M 11P 13M',
    '4P 7m 9M 11P 13M',
    '7m 9M 11P 13M 15P',
    '7m 11P 13M 14m 16M',
    '7m 11P 13M 16M 18P',
  ],
  '7b13sus': ['1P 5P 7m 11P 13m', '5P 7m 8P 11P 13m', '7m 11P 13m 14m 15P'],
};

/*
voicings.mjs - <short description TODO>
Copyright (C) 2022 Strudel contributors - see <https://codeberg.org/uzu/strudel/src/branch/main/packages/tonal/voicings.mjs>
This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero General Public License for more details. You should have received a copy of the GNU Affero General Public License along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

const { dictionaryVoicing, minTopNoteDiff } = _voicings.default || _voicings; // parcel module resolution fuckup

const lefthand = {
  m7: ['3m 5P 7m 9M', '7m 9M 10m 12P'],
  7: ['3M 6M 7m 9M', '7m 9M 10M 13M'],
  '^7': ['3M 5P 7M 9M', '7M 9M 10M 12P'],
  69: ['3M 5P 6A 9M'],
  m7b5: ['3m 5d 7m 8P', '7m 8P 10m 12d'],
  '7b9': ['3M 6m 7m 9m', '7m 9m 10M 13m'],
  '7b13': ['3M 6m 7m 9m', '7m 9m 10M 13m'],
  o7: ['1P 3m 5d 6M', '5d 6M 8P 10m'],
  '7#11': ['7m 9M 11A 13A'],
  '7#9': ['3M 7m 9A'],
  mM7: ['3m 5P 7M 9M', '7M 9M 10m 12P'],
  m6: ['3m 5P 6M 9M', '6M 9M 10m 12P'],
};

const guidetones = {
  m7: ['3m 7m', '7m 10m'],
  m9: ['3m 7m', '7m 10m'],
  7: ['3M 7m', '7m 10M'],
  '^7': ['3M 7M', '7M 10M'],
  '^9': ['3M 7M', '7M 10M'],
  69: ['3M 6M'],
  6: ['3M 6M', '6M 10M'],
  m7b5: ['3m 7m', '7m 10m'],
  '7b9': ['3M 7m', '7m 10M'],
  '7b13': ['3M 7m', '7m 10M'],
  o7: ['3m 6M', '6M 10m'],
  '7#11': ['3M 7m', '7m 10M'],
  '7#9': ['3M 7m', '7m 10M'],
  mM7: ['3m 7M', '7M 10m'],
  m6: ['3m 6M', '6M 10m'],
};

const triads = {
  '': ['1P 3M 5P', '3M 5P 8P', '5P 8P 10M'],
  M: ['1P 3M 5P', '3M 5P 8P', '5P 8P 10M'],
  m: ['1P 3m 5P', '3m 5P 8P', '5P 8P 10m'],
  o: ['1P 3m 5d', '3m 5d 8P', '5d 8P 10m'],
  aug: ['1P 3m 5A', '3m 5A 8P', '5A 8P 10m'],
};

const defaultDictionary = {
  // triads
  '': ['1P 3M 5P', '3M 5P 8P', '5P 8P 10M'],
  M: ['1P 3M 5P', '3M 5P 8P', '5P 8P 10M'],
  m: ['1P 3m 5P', '3m 5P 8P', '5P 8P 10m'],
  o: ['1P 3m 5d', '3m 5d 8P', '5d 8P 10m'],
  aug: ['1P 3m 5A', '3m 5A 8P', '5A 8P 10m'],
  // sevenths chords
  m7: ['3m 5P 7m 9M', '7m 9M 10m 12P'],
  7: ['3M 6M 7m 9M', '7m 9M 10M 13M'],
  '^7': ['3M 5P 7M 9M', '7M 9M 10M 12P'],
  69: ['3M 5P 6A 9M'],
  m7b5: ['3m 5d 7m 8P', '7m 8P 10m 12d'],
  '7b9': ['3M 6m 7m 9m', '7m 9m 10M 13m'],
  '7b13': ['3M 6m 7m 9m', '7m 9m 10M 13m'],
  o7: ['1P 3m 5d 6M', '5d 6M 8P 10m'],
  '7#11': ['7m 9M 11A 13A'],
  '7#9': ['3M 7m 9A'],
  mM7: ['3m 5P 7M 9M', '7M 9M 10m 12P'],
  m6: ['3m 5P 6M 9M', '6M 9M 10m 12P'],
};

const voicingRegistry = {
  lefthand: { dictionary: lefthand, range: ['F3', 'A4'], mode: 'below', anchor: 'a4' },
  triads: { dictionary: triads, mode: 'below', anchor: 'a4' },
  guidetones: { dictionary: guidetones, mode: 'above', anchor: 'a4' },
  legacy: { dictionary: defaultDictionary, mode: 'below', anchor: 'a4' },
};

let defaultDict = 'ireal';
const setDefaultVoicings = (dict) => (defaultDict = dict);
// e.g. typeof setDefaultVoicings !== 'undefined' && setDefaultVoicings('legacy');

const setVoicingRange = (name, range) => addVoicings(name, voicingRegistry[name].dictionary, range);

/**
 * Adds a new custom voicing dictionary.
 *
 * @name addVoicings
 * @tags tonal
 * @memberof Pattern.prototype
 * @param {string} name identifier for the voicing dictionary
 * @param {object} dictionary maps chord symbol to possible voicings
 * @param {Array} range min, max note
 * @example
 * addVoicings('cookie', {
 *   7: ['3M 7m 9M 12P 15P', '7m 10M 13M 16M 19P'],
 *   '^7': ['3M 6M 9M 12P 14M', '7M 10M 13M 16M 19P'],
 *   m7: ['8P 11P 14m 17m 19P', '5P 8P 11P 14m 17m'],
 *   m7b5: ['3m 5d 8P 11P 14m', '5d 8P 11P 14m 17m'],
 *   o7: ['3m 6M 9M 11A 15P'],
 *   '7alt': ['3M 7m 10m 13m 15P'],
 *   '7#11': ['7m 10m 13m 15P 17m'],
 * }, ['C3', 'C6'])
 * "<C^7 A7 Dm7 G7>".voicings('cookie').note()
 */
const addVoicings = (name, dictionary, range = ['F3', 'A4']) => {
  Object.assign(voicingRegistry, { [name]: { dictionary, range } });
};

// new call signature
const registerVoicings = (name, dictionary, options = {}) => {
  Object.assign(voicingRegistry, { [name]: { dictionary, ...options } });
};

const getVoicing = (chord, dictionaryName, lastVoicing) => {
  const { dictionary, range } = voicingRegistry[dictionaryName];
  return dictionaryVoicing({
    chord,
    dictionary,
    range,
    picker: minTopNoteDiff,
    lastVoicing,
  });
};

/**
 * DEPRECATED: still works, but it is recommended you use .voicing instead (without s).
 * Turns chord symbols into voicings, using the smoothest voice leading possible.
 * Uses [chord-voicings package](https://github.com/felixroos/chord-voicings#chord-voicings).
 *
 * @name voicings
 * @tags tonal
 * @memberof Pattern.prototype
 * @param {string} dictionary which voicing dictionary to use.
 * @returns {Pattern}
 * @example
 * stack("<C^7 A7 Dm7 G7>".voicings('lefthand'), "<C3 A2 D3 G2>").note()
 */

let lastVoicing; // this now has to be global until another solution is found :-/
// it used to be local to the voicings function at evaluation time
// but since register will patternify by default, means that
// the function is called over and over again, resetting the lastVoicing variables
const voicings = register('voicings', function (dictionary, pat) {
  return pat
    .fmap((value) => {
      lastVoicing = getVoicing(value, dictionary, lastVoicing);
      return stack(...lastVoicing);
    })
    .outerJoin();
});

/**
 * Maps the chords of the incoming pattern to root notes in the given octave.
 *
 * @name rootNotes
 * @tags tonal
 * @memberof Pattern.prototype
 * @param {octave} octave octave to use
 * @returns {Pattern}
 * @example
 * "<C^7 A7 Dm7 G7>".rootNotes(2).note()
 */
const rootNotes = register('rootNotes', function (octave, pat) {
  return pat.fmap((value) => {
    const chord = value.chord || value;
    const root = chord.match(/^([a-gA-G][b#]?).*$/)[1];
    const note = root + octave;
    return value.chord ? { note } : note;
  });
});

/**
 * Turns chord symbols into voicings. You can use the following control params:
 *
 * - `chord`: Note, followed by chord symbol, e.g. C Am G7 Bb^7
 * - `dict`: voicing dictionary to use, falls back to default dictionary
 * - `anchor`: the note that is used to align the chord
 * - `mode`: how the voicing is aligned to the anchor
 *   - `below`: top note <= anchor
 *   - `duck`: top note <= anchor, anchor excluded
 *   - `above`: bottom note >= anchor
 *   - `root`: bottom note is the lowest root of the chord >= anchor
 *   - `oldabove` : old (buggy) behavior of above, kept for legacy reason
 *   - `oldroot` : old (buggy) behavior of root, kept for legacy reason
 * - `offset`: whole number that shifts the voicing up or down to the next voicing
 * - `n`: if set, the voicing is played like a scale. Overshooting numbers will be octaved
 *
 * All of the above controls are optional, except `chord`.
 * If you pass a pattern of strings to voicing, they will be interpreted as chords.
 *
 * @name voicing
 * @tags tonal
 * @returns {Pattern}
 * @example
 * n("0 1 2 3").chord("<C Am F G>").voicing()
 */
const voicing = register('voicing', function (pat) {
  return pat
    .fmap((value) => {
      // destructure voicing controls out
      value = typeof value === 'string' ? { chord: value } : value;
      let { dictionary = defaultDict, chord, anchor, offset, mode, n, octaves, ...rest } = value;
      dictionary =
        typeof dictionary === 'string' ? voicingRegistry[dictionary] : { dictionary, mode: 'below', anchor: 'c5' };
      try {
        let notes = renderVoicing({ ...dictionary, chord, anchor, offset, mode, n, octaves });
        return stack(...notes)
          .note()
          .set(rest); // rest does not include voicing controls anymore!
      } catch (err) {
        logger(`[voicing]: unknown chord "${chord}"`);
        return silence;
      }
    })
    .outerJoin();
});

function voicingAlias(symbol, alias, setOrSets) {
  setOrSets = !Array.isArray(setOrSets) ? [setOrSets] : setOrSets;
  setOrSets.forEach((set) => {
    set[alias] = set[symbol];
  });
}

// no symbol = major chord
voicingAlias('^', '', [simple, complex]);

Object.keys(simple).forEach((symbol) => {
  // add aliases for "-" === "m"
  if (symbol.includes('-')) {
    let alias = symbol.replace('-', 'm');
    voicingAlias(symbol, alias, [complex, simple]);
  }
  // add aliases for "^" === "M"
  if (symbol.includes('^')) {
    let alias = symbol.replace('^', 'M');
    voicingAlias(symbol, alias, [complex, simple]);
  }
  // add aliases for "+" === "aug"
  if (symbol.includes('+')) {
    let alias = symbol.replace('+', 'aug');
    voicingAlias(symbol, alias, [complex, simple]);
  }
});

registerVoicings('ireal', simple);
registerVoicings('ireal-ext', complex);

function resetVoicings() {
  lastVoicing = undefined;
  setDefaultVoicings('ireal');
}

const packageName = '@strudel/tonal';

export { addVoicings, packageName, registerVoicings, resetVoicings, rootNotes, scale, scaleTrans, scaleTranspose, setDefaultVoicings, setVoicingRange, strans, trans, transpose, voicing, voicingAlias, voicingRegistry, voicings };
