import type { Text } from '@codemirror/state';
import { mini2ast } from '@strudel/mini';
import { parse, tokenizer, type Expression, type Token } from 'acorn';
import { readPitch } from '../staff-band/reading';
import { lowestMelodyPitch } from './played-events';
import { startCode } from './progress';

export type TextRange = { from: number; to: number };
export type TextChange = TextRange & { insert: string };
export type TextField = TextRange & { value: string };

export const blockTemplates = {
  melody: startCode.split('\n').at(-1)!,
  drum: '$: s("bd ~ sd ~, hh*8")',
};

const numericControls = ['gain', 'room', 'fast', 'orbit', 'duckorbit', 'duckattack', 'duckdepth', 'transpose'] as const;
type NumericControl = typeof numericControls[number];
const isNumericControl = (name: string): name is NumericControl => numericControls.some(control => name === control);

export type NumberField = TextRange & {
  role: NumericControl | 'mult' | 'other';
  value: number;
  signedTrivia?: { beforeDigits: string; afterDigits: string };
};
export type LineKind = 'melody' | 'drum' | 'bass' | 'raw';

type RawReason = 'comment' | 'label' | 'syntax' | 'statement' | 'head' | 'control' | 'duplicate' | 'arguments';
type RawLine = { kind: 'raw'; reason: RawReason; numbers: NumberField[] };
export type LineBlock = {
  kind: Exclude<LineKind, 'raw'>;
  head: 'note' | 's';
  pattern: TextField;
  sound?: TextField;
  bank?: TextRange;
  numbers: NumberField[];
  staff?: TextRange;
  end: number;
};

function textField(argument: Expression | undefined, source: string): TextField | undefined {
  if (argument?.type === 'Literal' && typeof argument.value === 'string' && source[argument.start] === '"') {
    return { from: argument.start + 1, to: argument.end - 1, value: argument.value };
  }
}

function numberValue(node: Expression | undefined): number | undefined {
  if (node?.type === 'Literal' && typeof node.value === 'number' && Number.isFinite(node.value)) return node.value;
  if (node?.type === 'UnaryExpression' && (node.operator === '-' || node.operator === '+')
    && node.argument.type === 'Literal') {
    const value = numberValue(node.argument);
    if (value !== undefined) return node.operator === '-' ? -value : value;
  }
}

function multiplierFields(source: string, from: number, to: number): NumberField[] {
  const fields: NumberField[] = [];
  for (const match of source.slice(from, to).matchAll(/\*(\d+(?:\.\d+)?)(?![\w.])/g)) {
    const start = from + match.index + 1;
    const value = Number(match[1]);
    if (Number.isFinite(value)) fields.push({ from: start, to: start + match[1].length, value, role: 'mult' });
  }
  return fields;
}

function rawNumbers(source: string): NumberField[] {
  const tokens: Token[] = [];
  const lexer = tokenizer(source, { ecmaVersion: 2022 });
  const numbers: NumberField[] = [];
  try {
    for (let token = lexer.getToken(); token.type.label !== 'eof'; token = lexer.getToken()) {
      if (token.type.label === 'string' && source[token.start] === '"') {
        numbers.push(...multiplierFields(source, token.start + 1, token.end - 1));
      }
      if (token.type.label === 'num') {
        const value = Number(source.slice(token.start, token.end).replaceAll('_', ''));
        const previous = tokens.at(-1);
        const beforeSign = tokens.at(-2)?.type;
        const unary = !beforeSign || ('beforeExpr' in beforeSign && beforeSign.beforeExpr === true);
        const sign = previous?.type.label === '+/-' && unary ? previous : undefined;
        const open = tokens.at(sign ? -2 : -1);
        const identifier = tokens.at(sign ? -3 : -2);
        const name = identifier ? source.slice(identifier.start, identifier.end) : '';
        const role = open?.type.label === '(' && isNumericControl(name) ? name : 'other';
        if (Number.isFinite(value)) numbers.push({
          from: sign?.start ?? token.start,
          to: token.end,
          value: sign && source[sign.start] === '-' ? -value : value,
          signedTrivia: sign ? { beforeDigits: source.slice(sign.end, token.start), afterDigits: '' } : undefined,
          role,
        });
      }
      tokens.push(token);
    }
  } catch (error) {
    // An unfinished mini-notation string can still contain a complete multiplier.
    if (error instanceof SyntaxError && 'pos' in error && typeof error.pos === 'number' && source[error.pos] === '"') {
      numbers.push(...multiplierFields(source, error.pos + 1, source.length));
    }
  }
  return numbers;
}

type MiniPitchNode = {
  source_: string | MiniPitchNode | MiniPitchNode[];
  options_?: { ops: { type_: string; arguments_: { element?: MiniPitchNode } }[] };
};

function namedPitches(node: MiniPitchNode): string[] {
  const source = node.source_;
  const pitches = typeof source === 'string' ? [source] : Array.isArray(source)
    ? source.flatMap(namedPitches) : namedPitches(source);
  for (const { type_, arguments_: { element } } of node.options_?.ops ?? []) {
    if (element && (type_ === 'tail' || type_ === 'range')) pitches.push(...namedPitches(element));
  }
  return pitches.filter(pitch => pitch !== '~');
}

function isBass(pattern: string, transpose: number) {
  try {
    const pitches = namedPitches(mini2ast(JSON.stringify(pattern)) as MiniPitchNode);
    return pitches.length > 0 && pitches.every(value => {
      const note = /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value;
      const pitch = readPitch({ note });
      return pitch !== undefined && pitch.midi + transpose < lowestMelodyPitch;
    });
  } catch {
    return false;
  }
}

// Offsets address the original source, including its whitespace and comments.
export function parseLine(source: string): LineBlock | RawLine | undefined {
  const trimmed = source.trimStart();
  if (!trimmed) return;
  const raw = (reason: RawReason): RawLine => ({ kind: 'raw', reason, numbers: rawNumbers(source) });
  if (trimmed.startsWith('//') || trimmed.startsWith('/*')) return raw('comment');
  if (!/^\$\s*:/.test(trimmed)) return raw('label');

  const tokens: Token[] = [];
  let body: ReturnType<typeof parse>['body'];
  try {
    ({ body } = parse(source, { ecmaVersion: 2022, onToken: tokens }));
  } catch {
    return raw('syntax');
  }
  const statement = body[0];
  if (body.length !== 1 || statement.type !== 'LabeledStatement' || statement.body.type !== 'ExpressionStatement') {
    return raw('statement');
  }

  let expression: Expression = statement.body.expression;
  const end = tokens.filter(token => ![';', 'eof'].includes(token.type.label)).at(-1)!.end;
  const numbers: NumberField[] = [];
  const seen = new Set<string>();
  let staff: TextRange | undefined;
  let sound: TextField | undefined;
  let bank: TextRange | undefined;
  while (expression.type === 'CallExpression' && expression.callee.type === 'MemberExpression') {
    const { property, object, computed, optional } = expression.callee;
    if (computed || optional || expression.optional || property.type !== 'Identifier' || object.type === 'Super') return raw('control');
    const name = property.name;
    if (seen.has(name)) return raw('duplicate');
    seen.add(name);
    const [arg] = expression.arguments;
    if (name === '_staff') {
      if (expression.arguments.length) return raw('arguments');
      const nameToken = tokens.findIndex(token => token.start === property.start);
      staff = { from: tokens[nameToken - 1].start, to: expression.end };
    } else {
      if (expression.arguments.length !== 1 || arg.type === 'SpreadElement') return raw('arguments');
      if (name === 's') {
        sound = textField(arg, source);
        if (!sound) return raw('arguments');
      } else if (name === 'bank') {
        if (arg.type !== 'Literal' || typeof arg.value !== 'string') return raw('arguments');
        const nameToken = tokens.findIndex(token => token.start === property.start);
        bank = { from: tokens[nameToken - 1].start, to: expression.end };
      } else if (isNumericControl(name)) {
        const value = numberValue(arg);
        if (value === undefined) return raw('arguments');
        const signedTrivia = arg.type === 'UnaryExpression' ? {
          beforeDigits: source.slice(arg.start + 1, arg.argument.start),
          afterDigits: source.slice(arg.argument.end, arg.end),
        } : undefined;
        numbers.push({ role: name, value, from: arg.start, to: arg.end, signedTrivia });
      } else {
        return raw('control');
      }
    }
    expression = object;
  }

  if (expression.type !== 'CallExpression' || expression.optional || expression.callee.type !== 'Identifier') return raw('head');
  const head = expression.callee.name;
  if (head !== 'note' && head !== 's') return raw('head');
  if (bank && head !== 's') return raw('control');
  const [arg] = expression.arguments;
  if (expression.arguments.length !== 1 || arg.type === 'SpreadElement' || (sound && head === 's')) return raw('arguments');
  const pattern = textField(arg, source);
  if (!pattern) return raw('arguments');
  numbers.push(...multiplierFields(source, pattern.from, pattern.to));
  if (sound) numbers.push(...multiplierFields(source, sound.from, sound.to));
  numbers.sort((a, b) => a.from - b.from);
  const transpose = numbers.find(number => number.role === 'transpose')?.value ?? 0;
  const kind = head === 's' ? 'drum' : isBass(pattern.value, transpose) ? 'bass' : 'melody';
  return { kind, head, pattern, sound, bank, numbers, staff, end };
}

export function roomChange(block: LineBlock): TextChange | undefined {
  if (block.numbers.some(number => number.role === 'room')) return;
  const at = block.staff?.from ?? block.end;
  return { from: at, to: at, insert: '.room(0.5)' };
}

export function appendLineChange(doc: Text, newLine: string): TextChange {
  const insert = `${doc.line(doc.lines).length ? '\n' : ''}${newLine}`;
  return { from: doc.length, to: doc.length, insert };
}
