import { parseExpressionAt, type AnyNode } from 'acorn';
import type { GraphData, GraphNode } from './runner';

// The K() graph language: a small signal-graph DSL. Signals are built on the main thread
// from the K() source text, compiled to plain data (GraphData) and run by GraphRunner.

type Operand = Sig | number | ((signal: Sig) => Sig);

let nodes: GraphNode[] = [];
let outputs: number[] = [];

function node(op: string, args: number[], value?: number) {
  nodes.push(value === undefined ? { op, args } : { op, args, value });
  return new Sig(nodes.length - 1);
}

function signal(operand: unknown, name = 'argument'): Sig {
  if (operand instanceof Sig) return operand;
  if (typeof operand === 'number' && Number.isFinite(operand)) return node('const', [], operand);
  if (operand === null || operand === undefined) return node('const', [], 0);
  const numeric = Number(operand);
  if (typeof operand !== 'object' && typeof operand !== 'function' && Number.isFinite(numeric)) return node('const', [], numeric);
  throw new Error(`K(): ${name} must be a number or a signal`);
}

function operand(value: unknown, source: Sig, name: string): Sig {
  return typeof value === 'function' ? signal((value as (signal: Sig) => unknown)(source), name) : signal(value, name);
}

export class Sig {
  constructor(readonly id: number) {}

  add(other: Operand) { return node('add', [this.id, operand(other, this, 'add').id]); }
  sub(other: Operand) { return node('sub', [this.id, operand(other, this, 'sub').id]); }
  mul(other: Operand) { return node('mul', [this.id, operand(other, this, 'mul').id]); }
  div(other: Operand) { return node('div', [this.id, operand(other, this, 'div').id]); }
  mod(other: Operand) { return node('mod', [this.id, operand(other, this, 'mod').id]); }
  min(other: Operand) { return node('min', [this.id, operand(other, this, 'min').id]); }
  max(other: Operand) { return node('max', [this.id, operand(other, this, 'max').id]); }
  pow(other: Operand) { return node('pow', [this.id, operand(other, this, 'pow').id]); }
  abs() { return node('abs', [this.id]); }
  neg() { return node('neg', [this.id]); }
  tanh() { return node('tanh', [this.id]); }
  clip(low: Operand = -1, high: Operand = 1) {
    return node('clip', [this.id, operand(low, this, 'clip').id, operand(high, this, 'clip').id]);
  }
  /** Maps a bipolar signal (-1 to 1) to the given range. */
  range(low: Operand = 0, high: Operand = 1) {
    return node('range', [this.id, operand(low, this, 'range').id, operand(high, this, 'range').id]);
  }
  lag(seconds: Operand = 0.01) { return node('lag', [this.id, operand(seconds, this, 'lag').id]); }
  delay(seconds: Operand = 0.25) { return node('delay', [this.id, operand(seconds, this, 'delay').id]); }
  adsr(attack: Operand = 0.01, decay: Operand = 0.1, sustain: Operand = 0.5, release: Operand = 0.1) {
    return node('adsr', [this.id, ...[attack, decay, sustain, release].map(value => operand(value, this, 'adsr').id)]);
  }
  ad(attack: Operand = 0.01, decay: Operand = 0.1) {
    return node('ad', [this.id, operand(attack, this, 'ad').id, operand(decay, this, 'ad').id]);
  }
  lpf(cutoff: Operand = 1, q: Operand = Math.SQRT1_2) {
    return node('lowpass', [this.id, operand(cutoff, this, 'lpf').id, operand(q, this, 'lpf').id]);
  }
  hpf(cutoff: Operand = 0.1, q: Operand = Math.SQRT1_2) {
    return node('highpass', [this.id, operand(cutoff, this, 'hpf').id, operand(q, this, 'hpf').id]);
  }
  bpf(cutoff: Operand = 0.5, q: Operand = 1) {
    return node('bandpass', [this.id, operand(cutoff, this, 'bpf').id, operand(q, this, 'bpf').id]);
  }
  /** Sends the signal to the output. */
  out() {
    outputs.push(this.id);
    return this;
  }
}

function oscillator(op: string) {
  return (frequency: Operand = 440, width?: Operand) => {
    const f = signal(typeof frequency === 'function' ? 0 : frequency, 'frequency');
    return node(op, width === undefined ? [f.id] : [f.id, signal(width, 'width').id]);
  };
}

const binary: Record<string, string> = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'mod' };

function arithmetic(symbol: string, left: unknown, right: unknown) {
  if (left instanceof Sig || right instanceof Sig) {
    return signal(left)[binary[symbol] as 'add' | 'sub' | 'mul' | 'div' | 'mod'](signal(right));
  }
  switch (symbol) {
    case '+': return (left as number) + (right as number);
    case '-': return (left as number) - (right as number);
    case '*': return (left as number) * (right as number);
    case '/': return (left as number) / (right as number);
    default: return (left as number) % (right as number);
  }
}

function negate(value: unknown) {
  return value instanceof Sig ? value.neg() : -(value as number);
}

/** Rewrites arithmetic into calls so that signals can be combined with + - * / % and unary minus. */
export function rewriteArithmetic(source: string) {
  const root = parseExpressionAt(source, 0, { ecmaVersion: 'latest' }) as AnyNode;
  // kind 0 = text that closes a node, 1 = replaces a span, 2 = text that opens a node
  const edits: { at: number; end: number; kind: number; text: string }[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object' || typeof (value as AnyNode).type !== 'string') return;
    const current = value as AnyNode;
    if (current.type === 'BinaryExpression' && binary[current.operator]) {
      edits.push({ at: current.start, end: current.start, kind: 2, text: `__op(${JSON.stringify(current.operator)},(` });
      edits.push({ at: current.left.end, end: current.right.start, kind: 1, text: '),(' });
      edits.push({ at: current.end, end: current.end, kind: 0, text: '))' });
    } else if (current.type === 'UnaryExpression' && current.operator === '-' && current.argument.type !== 'Literal') {
      edits.push({ at: current.start, end: current.argument.start, kind: 2, text: '__neg((' });
      edits.push({ at: current.end, end: current.end, kind: 0, text: '))' });
    }
    for (const key of Object.keys(current)) if (key !== 'type') visit((current as unknown as Record<string, unknown>)[key]);
  };
  visit(root);
  edits.sort((x, y) => x.at - y.at || x.kind - y.kind);
  let result = '';
  let cursor = 0;
  for (const edit of edits) {
    result += source.slice(cursor, edit.at) + edit.text;
    cursor = edit.end;
  }
  return result + source.slice(cursor);
}

const compiled = new Map<string, GraphData>();

/** Builds the graph for the source text that the K() transpiler step produced. */
export function compileGraph(source: string): GraphData {
  const cached = compiled.get(source);
  if (cached) return cached;
  nodes = [];
  outputs = [];
  try {
    const patterns = new Proxy([] as Sig[], {
      get: (_, key) => (typeof key === 'string' && /^\d+$/.test(key) ? node('input', [], Number(key)) : undefined),
    });
    const scope = {
      sine: oscillator('sine'), saw: oscillator('saw'), tri: oscillator('triangle'), triangle: oscillator('triangle'),
      square: oscillator('square'), pulse: oscillator('square'),
      noise: () => node('noise', []), audioin: () => node('audioin', []),
      n: (value: unknown) => signal(value), sFreq: node('freq', []), sGate: node('gate', []),
      pat: patterns, __op: arithmetic, __neg: negate,
    };
    const names = Object.keys(scope);
    new Function(...names, `return (${rewriteArithmetic(source)})`)(...names.map(name => scope[name as keyof typeof scope]));
    if (!outputs.length) throw new Error('K(): end the graph with .out()');
    // keep only the nodes that feed an output, in creation order
    const keep = new Set<number>();
    const mark = (id: number) => {
      if (keep.has(id)) return;
      keep.add(id);
      nodes[id].args.forEach(mark);
    };
    outputs.forEach(mark);
    const order = [...keep].sort((x, y) => x - y);
    const index = new Map(order.map((id, position) => [id, position]));
    const graph: GraphData = {
      nodes: order.map(id => ({ ...nodes[id], args: nodes[id].args.map(arg => index.get(arg)!) })),
      outputs: [...new Set(outputs)].map(id => index.get(id)!),
    };
    compiled.set(source, graph);
    return graph;
  } finally {
    nodes = [];
    outputs = [];
  }
}
