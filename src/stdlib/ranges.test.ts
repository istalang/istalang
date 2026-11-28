/**
 * A range's values: what it counts and what it reaches agree with stepping from its start, as
 * Python's `range` does, and a step longer than 1 needs a start.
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

it('restores range cursors and a host-returned inclusive range in a fresh runtime', async () => {
  const program = compiledEncoded(
    [
      "import * as runtime from '/std/runtime'",
      "import * as time from '/std/time'",
      'extern fn echo(value: Range) -> Range',
      'const throughLast = 0..=-1',
      'ista async fn child() -> Bool:',
      '  const saved = echo(throughLast)',
      '  let items: Array<Int> = []',
      '  for n in 4..=0 by -2:',
      '    if n == 2: await time.delay(10ms)',
      '    items.push(n)',
      '  for n in 3.. by -2:',
      '    if n == 1: await time.delay(10ms)',
      '    items.push(n)',
      '    if n == -1: break',
      '  saved == throughLast and items[saved] == [4, 2, 0, 3, 1, -1]',
      'live async fn main() -> Unit: await runtime.run(runtime.id()) launch()',
      'ista fn launch(): _ = spawn child()',
    ].join('\n'),
  );
  const seen: unknown[] = [];
  const externs = {
    '/pkg/main.echo(/std/prelude.Range)': ([range]: readonly unknown[]) => {
      seen.push(range);
      return range;
    },
  };
  const first = testRuntime({ externs });
  expect((await startToEnd(first, program, { instance: 'p' })).kind).toBe('finished');
  const { store, clock } = first;
  clock.set(10n);
  const second = testRuntime({ store, clock, externs });
  expect((await second.runtime.wake('p/1')).state.kind).toBe('waiting');
  clock.set(20n);
  const third = testRuntime({ store, clock, externs });
  const { state } = await third.runtime.wake('p/1');
  expect(state.kind === 'finished' && third.programOf('p/1').outcomeText(state)).toBe('true');
  expect(seen).toEqual([{ start: 0n, end: { _type: 'Inclusive', value: -1n }, step: 1n }]);
});
