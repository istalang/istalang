/**
 * A range's values: what it counts and what it reaches agree with stepping from its start, as
 * Python's `range` does, and a step longer than 1 needs a start; and the range a host is given
 * holds its written bounds.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { Panic } from '../runtime/natives/panic.ts';
import { startToEnd, testRuntime } from '../runtime/runtime.test-kit.ts';
import { bounded, countOf, reaches } from './ranges.ts';

const ints = fc.bigInt({ min: -40n, max: 40n });
const steps = fc.bigInt({ min: -5n, max: 5n }).filter((step) => step !== 0n);

/** The ints Python's `range(start, end, step)` gives. */
function stepped(start: bigint, end: bigint, step: bigint, inclusive: boolean): bigint[] {
  const values: bigint[] = [];
  for (
    let value = start;
    (inclusive && value === end) || (step > 0n ? value < end : value > end);
    value += step
  ) {
    values.push(value);
  }
  return values;
}

describe('a range', () => {
  it('counts and reaches precisely the integers visited in its direction', () => {
    const finite = fc.record({
      start: ints,
      end: fc.record({
        kind: fc.constantFrom('Inclusive' as const, 'Exclusive' as const),
        value: ints,
      }),
      step: steps,
    });
    fc.assert(
      fc.property(finite, ints, (range, value) => {
        const visited = stepped(
          range.start,
          range.end.value,
          range.step,
          range.end.kind === 'Inclusive',
        );
        expect(countOf(bounded(range, 'Counting'))).toBe(BigInt(visited.length));
        expect(reaches(range, value)).toBe(visited.includes(value));
      }),
    );
  });

  it('with an open end, reaches every step from its start onward', () => {
    fc.assert(
      fc.property(ints, steps, ints, (start, step, value) => {
        const onward = step > 0n ? value >= start : value <= start;
        const expected = onward && (value - start) % step === 0n;
        expect(reaches({ start, end: { kind: 'Open' }, step }, value)).toBe(expected);
      }),
    );
  });

  it('with an open start, reaches what lies before its end, stepping only by 1', () => {
    expect(
      reaches({ start: undefined, end: { kind: 'Exclusive', value: 5n }, step: 1n }, -100n),
    ).toBe(true);
    expect(reaches({ start: undefined, end: { kind: 'Exclusive', value: 5n }, step: 1n }, 5n)).toBe(
      false,
    );
    expect(
      reaches({ start: undefined, end: { kind: 'Exclusive', value: 5n }, step: -1n }, 6n),
    ).toBe(true);
    expect(() =>
      reaches({ start: undefined, end: { kind: 'Exclusive', value: 5n }, step: 2n }, 1n),
    ).toThrow(Panic);
  });
});

it('crosses to the host as its written bounds, and comes back the same range', async () => {
  const program = compiledEncoded(
    [
      "import * as runtime from '/std/runtime'",
      'extern fn echo(value: Range) -> Range',
      'const throughLast = 0..=-1',
      'live async fn main() -> Bool: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Bool: echo(throughLast) == throughLast',
    ].join('\n'),
  );
  const seen: unknown[] = [];
  const externs = {
    '/pkg/main.echo(/std/prelude.Range)': (range: unknown) => {
      seen.push(range);
      return range;
    },
  };
  const ended = await startToEnd(testRuntime({ externs }), program, { instance: 'p' });
  expect(ended).toMatchObject({ kind: 'finished', outcome: 'true' });
  expect(seen).toEqual([{ start: 0n, end: { _type: 'Inclusive', value: -1n }, step: 1n }]);
});
