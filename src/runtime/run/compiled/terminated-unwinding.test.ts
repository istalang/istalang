/**
 * What a termination's unwinding lets go of (§12, §16), on programs the real compiler builds: a
 * `dispose` the termination runs holds a lease in a local of its own, then panics, its panic passed
 * over. Its catch lists only the registers that may own where an instruction may panic
 * (codegen/registers/unwinding.ts), so each case panics at a different kind of instruction, and
 * the lease must be released all the same, never twice. The local reaches a tuple, which no limit
 * stops, so the panicking instruction is the only one that may panic while the local holds it.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { startToEnd, testRuntime } from '../../runtime.test-kit.ts';

/** The leases released once a waiting `_main` holding a `Pack` is terminated, `dispose` its body. */
async function releasedAfter(...dispose: string[]): Promise<readonly unknown[]> {
  const released: unknown[] = [];
  const test = testRuntime({
    holderTestMode: { audits: true },
    externs: {
      '/pkg/main.open(String)': (name: string) => ({ id: name }),
      '/pkg/main.release(/pkg/main.Lease)': (lease: unknown) => {
        released.push(lease);
        return null;
      },
    },
  });
  const program = compiledEncoded(
    lines(
      "import * as runtime from '/std/runtime'",
      "import * as time from '/std/time'",
      'extern shared struct Lease',
      'extern fn open(name: String) -> Lease',
      'extern fn release(lease: Lease)',
      'fn dispose(self: Lease): release(self)',
      'shared struct Pack { rows: Array<Array<Int>> }',
      'fn boom(): panic("boom")',
      ...dispose,
      'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Int:',
      '  const pack = new Pack{rows: [[1]]}',
      '  await time.delay(1s)',
      '  pack->rows.length()',
    ),
  );
  await startToEnd(test, program);
  const { state } = await test.runtime.terminate('test');
  if (state.kind !== 'terminated') {
    throw new Error(`The termination left the instance ${state.kind}.`);
  }
  return released;
}

describe('a termination unwinding through a `dispose` that panics', () => {
  it('releases what a local holds at a call that panics', async () => {
    expect(
      await releasedAfter(
        'fn dispose(self: Pack):',
        '  const kept = (open("kept"), 0)',
        '  boom()',
        '  const pair = (kept, 0)',
      ),
    ).toEqual([{ id: 'kept' }]);
  });

  it('releases what a local holds at a remainder by zero', async () => {
    expect(
      await releasedAfter(
        'fn dispose(self: Pack):',
        '  const zero = self->rows.length() - 1',
        '  const kept = (open("kept"), 0)',
        '  const remainder = 1 % zero',
        '  const pair = (kept, remainder)',
      ),
    ).toEqual([{ id: 'kept' }]);
  });

  it('releases what a local holds at an index past an array, a native panicking', async () => {
    expect(
      await releasedAfter(
        'fn dispose(self: Pack):',
        '  const kept = (open("kept"), 0)',
        '  const past = self->rows[5]',
        '  const pair = (kept, past)',
      ),
    ).toEqual([{ id: 'kept' }]);
  });

  it('releases what a local holds at a write through a lend past an array', async () => {
    expect(
      await releasedAfter(
        'fn dispose(self: Pack):',
        '  const kept = (open("kept"), 0)',
        '  self->rows[0][99] = 1',
        '  const pair = (kept, 0)',
      ),
    ).toEqual([{ id: 'kept' }]);
  });

  it('releases a local moved on before the panic once, by its new holder', async () => {
    expect(
      await releasedAfter(
        'fn dispose(self: Pack):',
        '  const kept = (open("kept"), 0)',
        '  const moved = (kept, 1)',
        '  boom()',
        '  const pair = (moved, 0)',
      ),
    ).toEqual([{ id: 'kept' }]);
  });
});
