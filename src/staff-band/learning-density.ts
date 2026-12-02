import { mini2ast } from '@strudel/mini';

const largestFactor = 64;
const largestPattern = 1024;

type MiniNode = {
  source_: string | MiniNode | MiniNode[];
  options_?: { ops: { type_: string; arguments_: Record<string, unknown> }[] };
  arguments_?: { stepsPerCycle?: MiniNode };
};

export function checkedFactor(value: unknown, inverse = false) {
  const number = typeof value === 'string' || typeof value === 'number' ? Math.abs(Number(value)) : NaN;
  const factor = inverse ? 1 / number : number;
  if (!Number.isFinite(factor) || factor > largestFactor || (inverse && factor < 1 / largestFactor)) {
    throw new Error('The timing or repetition factor is too large for the learning editor.');
  }
  return Math.max(1, factor);
}

export function checkedDensity(events: number) {
  if (events > largestPattern) throw new Error('This pattern asks for too many events per cycle.');
  return events;
}

export function patternedFactor(values: ReadonlySet<string> | undefined, inverse: boolean) {
  if (!values) return largestFactor;
  return Math.max(1, ...Array.from(values, value => checkedFactor(value, inverse)));
}

function numericLeaves(node: MiniNode, inverse = false): number {
  const children = node.source_;
  if (typeof children === 'string') return checkedFactor(children, inverse);
  if (!Array.isArray(children)) return numericLeaves(children, inverse);
  return Math.max(1, ...children.map(child => numericLeaves(child, inverse)));
}

function density(node: MiniNode, values?: Set<string>): number {
  const children = node.source_;
  const steps = node.arguments_?.stepsPerCycle;
  if (typeof children === 'string' && children !== '~' && children !== '-') {
    values?.add(children);
  }
  let events = typeof children === 'string' ? 1 : Array.isArray(children)
    ? children.reduce((count, item) => checkedDensity(count + density(item, values)), 0)
    : density(children, values);
  if (steps) events *= numericLeaves(steps);
  for (const { type_, arguments_: args } of node.options_?.ops ?? []) {
    if (type_ === 'replicate') events *= checkedFactor(args.amount);
    if (type_ === 'stretch') events *= numericLeaves(args.amount as MiniNode, args.type === 'slow');
    if (type_ === 'bjorklund') {
      numericLeaves(args.pulse as MiniNode);
      if (args.rotation) numericLeaves(args.rotation as MiniNode);
      events *= numericLeaves(args.step as MiniNode);
    }
    if (type_ === 'tail') events *= density(args.element as MiniNode);
    if (type_ === 'range') {
      const first = typeof children !== 'string' && !Array.isArray(children) ? Number(children.source_) : NaN;
      const last = Number((args.element as MiniNode).source_);
      if (!Number.isFinite(first) || !Number.isFinite(last)) throw new Error('Use numeric endpoints for a range.');
      events *= Math.abs(last - first) + 1;
      values?.add(String(last));
    }
  }
  return checkedDensity(events);
}

export function miniEventEstimate(source: string, values?: Set<string>) {
  return density(mini2ast(source) as MiniNode, values);
}
