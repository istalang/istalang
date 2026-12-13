/**
 * Where a variable's life ends (liveness.ts): past its last use on each path, the uses of the reads
 * borrowing from it included, and on the edges into blocks it is dead entering.
 */

import { describe, expect, it } from 'vitest';
import { subjectFlow } from '../../rules/flow/build/flow.test-kit.ts';
import type { FlowFunction, Operation } from './flow-ir.ts';
import { type LifeEnd, lifeEndsOf } from './liveness.ts';

const declarations = [
  'fn take<T>(value: T) -> Int: 1',
  'fn side() -> Int: 2',
  'fn both(first: Int, second: Int) -> Int: first',
  'fn bump(value: &Int): value += 1',
];

/** Lowering's facts: no variable other code reaches. */
const ownFlow = { reachable: () => false, mayChange: () => true };

/** Where the variable `name` of the flow of `body` dies, each end described. */
function endsOf(body: string, name: string): readonly string[] {
  const flow = subjectFlow(body, declarations);
  const variable = flow.values.findIndex(
    (value) => value.kind === 'variable' && value.entity.name.text === name,
  );
  return (lifeEndsOf(flow, ownFlow).get(variable) ?? []).map((end) => described(flow, end));
}

/** Where each temporary of the flow of `body` that `lifeEndsOf` ends dies: its held reads. */
function heldReadEndsOf(body: string): readonly (readonly string[])[] {
  const flow = subjectFlow(body, declarations);
  return [...lifeEndsOf(flow, ownFlow)]
    .filter(([value]) => flow.values[value]?.kind === 'temporary')
    .map(([, ends]) => ends.map((end) => described(flow, end)));
}

function described(flow: FlowFunction, end: LifeEnd): string {
  if (end.kind === 'edge') {
    return 'edge';
  }
  const block = flow.blocks[end.at.block];
  const operation = block?.operations[end.at.index];
  return operation === undefined ? `exit ${block?.exit.kind}` : operationText(flow, operation);
}

function operationText(flow: FlowFunction, operation: Operation): string {
  if (operation.op === 'call') {
    return `call ${operation.call.function.name.text}`;
  }
  const into = 'into' in operation ? flow.values[operation.into] : undefined;
  return into?.kind === 'variable' ? `${operation.op} into ${into.entity.name.text}` : operation.op;
}

describe('lifeEndsOf', () => {
  it('ends where the variable is last read', () => {
    expect(endsOf('let a = [1]\nlet b = a\ntake(b)', 'a')).toEqual(['copy into b']);
  });

  it('ends after a declaration nothing reads', () => {
    expect(endsOf('let a = [1]', 'a')).toEqual(['copy into a']);
  });

  it('ends at the exit returning it', () => {
    expect(endsOf('let a = [1]\nreturn a', 'a')).toEqual(['exit return']);
  });

  it('ends on the path that never uses it as it enters', () => {
    expect(endsOf('let a = [1]\nif c:\n  take(a)\ntake(1)', 'a')).toEqual(['edge', 'call take']);
  });

  it('lives through a loop reading it, ending as the loop is left', () => {
    expect(endsOf('let a = [1]\nfor x in [1, 2]:\n  take(a)\ntake(2)', 'a')).toEqual(['edge']);
  });

  it('dies before an assignment that ends what it held', () => {
    expect(endsOf('let a = [1]\ntake(a)\na = [2]\ntake(a)', 'a')).toEqual([
      'call take',
      'call take',
    ]);
  });

  it('lives through the call its element is lent to, its key too', () => {
    expect(endsOf('let xs = [1]\nlet i = 0\nbump(&xs[i])\nside()', 'xs')).toEqual(['call bump']);
    expect(endsOf('let xs = [1]\nlet i = 0\nbump(&xs[i])\nside()', 'i')).toEqual(['call bump']);
  });

  it('lives while a read borrowing from it is used', () => {
    expect(endsOf('let p = Point{x: 1, y: 2}\nboth(p.x, side())\nside()', 'p')).toEqual([
      'call both',
    ]);
  });

  it('ends a read holding its value after its last use, a part read out of it too', () => {
    // `p` and `p.x` each hold, as the block replaces `p` before `both` reads `p.x`.
    expect(
      heldReadEndsOf('let p = Point{x: 1, y: 2}\nboth(p.x, { p = Point{x: 3, y: 4}; 5 })\nside()'),
    ).toEqual([['call both'], ['call both']]);
    expect(heldReadEndsOf('let p = Point{x: 1, y: 2}\nboth(p.x, side())\nside()')).toEqual([]);
  });
});
