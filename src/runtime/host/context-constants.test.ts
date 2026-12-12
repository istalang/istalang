/**
 * An instance's context constants as it ends (§7.1, §16, §17.1): disposed with what they hold,
 * whether the host's or the program's, the last made first, read by what the instance disposes; a
 * call one holds stopped as it is let go of, after the calls nothing else holds and before the calls
 * left holding each other, so a finished instance keeps no call, but for one a cleanup's panic ends
 * where it stands, which its termination stops.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import { startToEnd, testRuntime } from '../runtime.test-kit.ts';
import { heard, leases, messages } from './instance-ends.test-kit.ts';

describe("an instance's context constants", () => {
  it('are disposed with what they hold once the instance ends, a host extern lease included', async () => {
    const text = compiledEncoded(
      lines(
        "import * as runtime from '/std/runtime'",
        'extern shared struct Lease',
        'extern fn makeLease() -> Lease',
        'extern fn dispose(self: Lease)',
        'ista const lease = makeLease()',
        'live async fn main() -> Int:',
        '  _ = await runtime.run("a") _spawnReading()',
        '  await runtime.run("a") _readLater()',
        'ista fn _spawnReading() -> Instance<Int>: spawn _reads()',
        'ista async fn _reads() -> Int:',
        '  const held = lease',
        '  0',
        'ista async fn _readLater() -> Int:',
        '  await runtime.commit()',
        '  0',
      ),
    );
    let disposed = 0;
    const test = testRuntime({
      externs: {
        '/pkg/main.makeLease()': () => 'lease',
        '/pkg/main.dispose(/pkg/main.Lease)': () => {
          disposed += 1;
          return null;
        },
      },
    });
    expect(await startToEnd(test, text)).toMatchObject({ kind: 'finished' });
    expect(disposed).toBe(1);
  });

  it.each([
    ['made', 'client', ['finish 5', 'client 5'], 0],
    ['client', 'made', ['finish 5'], -1],
  ])(
    'are read by what their instance disposes as it ends, the last made let go of first (%s read first)',
    async (first, second, recorded, outcome) => {
      const records: string[] = [];
      const test = testRuntime({
        externs: {
          '/pkg/main.record(String)': (recordText: unknown) => {
            records.push(String(recordText));
            return null;
          },
        },
      });
      const text = compiledEncoded(
        lines(
          "import * as runtime from '/std/runtime'",
          'shared struct Count:',
          '  value: Int',
          'ista const made = new Count{value: 0}',
          'extern fn record(text: String)',
          'shared struct Client:',
          '  name: String',
          'ista fn dispose(self: Client): record(`${self->name} ${made->value}`)',
          'ista const client = new Client{name: "client"}',
          'ista fn _finish():',
          '  record(`finish ${made->value}`)',
          'ista async fn _reads() -> Int:',
          '  const cleanup = onExit _finish()',
          `  const first = ${first}`,
          `  const second = ${second}`,
          '  made->value = 5',
          '  0',
          'live async fn main() -> Int:',
          '  const child = await runtime.run("a") _spawned()',
          '  await runtime.run("a") _awaited(child)',
          'ista fn _spawned() -> Instance<Int>: spawn _reads()',
          'ista async fn _awaited(child: Instance<Int>) -> Int:',
          '  match await child.result():',
          '    case Ok(value): value',
          '    case Err(_): -1',
        ),
      );
      expect(await startToEnd(test, text)).toEqual({ kind: 'finished', outcome: `${outcome}` });
      expect(records).toEqual(recorded);
    },
  );

  it('stop a call one holds as it is let go of, its cleanup running after the constants made later', async () => {
    const text = compiledEncoded(
      lines(
        "import * as time from '/std/time'",
        ...leases,
        'ista async fn worker() -> Int:',
        '  const cleanup = onExit(fn(): log.info("worker exit"))',
        '  await try {',
        '    await time.delay(1h)',
        '    0',
        '  } catch fn e: { log.info("worker cleanup"); 1 }',
        'ista const pending = worker()',
        'ista const later = new Lease{name: "later"}',
        'ista async fn _reads() -> Int:',
        '  const call = pending',
        '  const lease = later',
        '  0',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> Int:',
        '  _ = spawn _reads()',
        '  0',
      ),
    );
    const { test, logged } = heard();
    await startToEnd(test, text, { instance: 'p' });
    expect(logged.get('p/1')).toEqual(['disposed later', 'worker cleanup', 'worker exit']);
  });

  it('outlive a call into their instance still running as it is terminated, its caller gone', async () => {
    const text = compiledEncoded(
      lines(
        "import * as time from '/std/time'",
        ...leases,
        'ista const later = new Lease{name: "later"}',
        'ista fn _touch():',
        '  const lease = later',
        'ista async fn _main() -> Int:',
        '  const cleanup = onExit(fn(): log.info("main exit"))',
        '  _touch()',
        '  await time.delay(1s)',
        '  panic("boom")',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      ),
    );
    const test = testRuntime();
    expect(await startToEnd(test, text)).toMatchObject({ kind: 'panicked' });
    expect(messages(await test.runtime.terminate('test'))).toEqual(['main exit', 'disposed later']);
  });

  it('stop the calls they hold that hold each other, leaving no call waiting', async () => {
    const { test, woken } = await finishedHoldingEachOther('log.info("b exit")');
    expect(messages(woken)).toEqual(['b exit', 'a exit']);
    expect(test.runtime.inspect('p/1')).toMatchObject({
      state: { kind: 'finished' },
      waitingAt: [],
    });
  });

  it("stop a call one's cleanup starts, as that cleanup lets go of it", async () => {
    const { test, woken } = await finishedHoldingEachOther(
      '{ log.info("b exit"); const pending = late() }',
      'ista async fn late() -> Int:',
      '  const c = onExit(fn(): log.info("late exit"))',
      '  await time.delay(1h)',
      '  0',
    );
    expect(messages(woken)).toEqual(['b exit', 'late exit', 'a exit']);
    expect(test.runtime.inspect('p/1')).toMatchObject({ waitingAt: [] });
  });

  it('end their instance where a cleanup of a call they hold panics, its termination stopping the rest', async () => {
    const { test, woken } = await finishedHoldingEachOther('panic("b exit")');
    expect(woken.state).toMatchObject({ kind: 'panicked', message: 'b exit' });
    expect(messages(await test.runtime.terminate('p/1'))).toEqual(['a exit']);
  });
});

/**
 * Instance `p/1` finished holding constants `a` and `b`, calls holding each other, `b`'s cleanup
 * running `bCleanup`, with `declarations` beside them; the step it finished in.
 */
async function finishedHoldingEachOther(bCleanup: string, ...declarations: readonly string[]) {
  const text = compiledEncoded(
    lines(
      "import * as time from '/std/time'",
      ...leases,
      ...declarations,
      'ista async fn fa() -> Int:',
      '  const c = onExit(fn(): log.info("a exit"))',
      '  await time.delay(1ms)',
      '  const other = b',
      '  await time.delay(1h)',
      '  0',
      'ista async fn fb() -> Int:',
      `  const c = onExit(fn(): ${bCleanup})`,
      '  const other = a',
      '  await time.delay(1h)',
      '  0',
      'ista const a = fa()',
      'ista const b = fb()',
      'ista async fn _reads() -> Int:',
      '  const x = a',
      '  const y = b',
      '  await time.delay(10ms)',
      '  0',
      'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Int:',
      '  _ = spawn _reads()',
      '  0',
    ),
  );
  const test = testRuntime();
  await startToEnd(test, text, { instance: 'p' });
  test.clock.set(test.clock.now() + 1n);
  await test.runtime.wake('p/1');
  test.clock.set(test.clock.now() + 10n);
  return { test, woken: await test.runtime.wake('p/1') };
}
