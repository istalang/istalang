/**
 * What an instance disposes as it ends (§7.1, §16, §17.1): the call its outcome awaits when it is
 * terminated, a root's own defers before the outcome it returns, and its context constants, with
 * what they hold, whether the host's or the program's. And how a wait on an instance's end goes on
 * as it ends: on a fresh runtime too, and committed once resolved, before anything awaits it. And
 * that a panic ends its instance where it happens, however deep in calls started within a call.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import type { EncodedDefinition } from '../../definition/definition.ts';
import { ManualClock } from '../clock.ts';
import type { LogRecord } from '../instance-state.ts';
import { recordingStore, startToEnd, testRuntime } from '../runtime.test-kit.ts';

/** The messages of what a step showed. */
const messages = ({ logs }: { readonly logs: readonly LogRecord[] }) =>
  logs.map(({ message }) => message);

/** A test runtime, and the messages its instances logged by instance, as the host hears them. */
function heard() {
  const logged = new Map<string, string[]>();
  const test = testRuntime({
    reports: {
      logs: (records) => {
        for (const { instance, message } of records) {
          logged.set(instance, [...(logged.get(instance) ?? []), message]);
        }
      },
      panicked: () => undefined,
    },
  });
  return { test, logged };
}

const leases = [
  "import * as log from '/std/log'",
  "import * as runtime from '/std/runtime'",
  'shared struct Lease { name: String }',
  'fn dispose(self: Lease): log.info("disposed " + self->name)',
];

describe('a spawned instance', () => {
  it('disposes the call its outcome awaits as it is terminated, and a disposable outcome as it finishes', async () => {
    const text = compiledEncoded(
      lines(
        "import * as time from '/std/time'",
        ...leases,
        'ista async fn boomAfterDelay() -> Unit:',
        '  await time.delay(5ms)',
        '  panic("boom")',
        'ista async fn worker() -> Int:',
        '  const boom = boomAfterDelay()',
        '  await try {',
        '    await time.delay(100s)',
        '    0',
        '  } catch fn e: { log.info("worker graceful cleanup"); 1 }',
        'ista async fn makesLease() -> Lease:',
        '  await time.delay(5ms)',
        '  new Lease{name: "awaited"}',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> Int:',
        '  _ = spawn worker()',
        '  _ = spawn makesLease()',
        '  0',
      ),
    );
    const test = testRuntime();
    await startToEnd(test, text, { instance: 'p' });
    test.clock.set(test.clock.now() + 5n);
    await test.runtime.wake('p/1');
    expect(messages(await test.runtime.terminate('p/1'))).toEqual(['worker graceful cleanup']);
    expect(messages(await test.runtime.wake('p/2'))).toEqual(['disposed awaited']);
  });

  it("disposes its root's own defers before the outcome the root returns, spawned as a call or as a function value", async () => {
    const text = compiledEncoded(
      lines(
        ...leases,
        'ista async fn make() -> Lease:',
        '  const cleanup = onExit(fn(): log.info("defer"))',
        '  new Lease{name: "out"}',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> Int:',
        '  _ = spawn make()',
        '  _ = spawn(make)',
        '  0',
      ),
    );
    const { test, logged } = heard();
    await startToEnd(test, text, { instance: 'p' });
    expect(logged.get('p/1')).toEqual(['defer', 'disposed out']);
    expect(logged.get('p/2')).toEqual(['defer', 'disposed out']);
  });
  it('is terminated at once when isolated and it panics, keeping its panic (§17.1 runtime.isolate)', async () => {
    const text = compiledEncoded(
      lines(
        "import * as runtime from '/std/runtime'",
        "import * as time from '/std/time'",
        'ista async fn child(n: Int) -> Int:',
        '  await time.delay(10ms)',
        '  n * 2',
        'fn broken() -> Int: panic("broken")',
        'live async fn main() -> String: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> String:',
        '  const doubled = await (spawn child(21)).result()',
        '  const isolated = await runtime.isolate(fn(): broken())',
        '  match (doubled, isolated):',
        '    case (Ok(value), Err(error)): "" + value + " " + error.code + " " + error.message',
        '    case _: "unexpected"',
      ),
    );
    const test = testRuntime();
    expect(await startToEnd(test, text, { instance: 'p' })).toEqual({
      kind: 'finished',
      outcome: '"42 panic broken"',
    });
    expect(test.runtime.inspect('p/2').state).toMatchObject({
      kind: 'terminated',
      message: 'broken',
    });
  });
});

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
          '/pkg/main.record(String)': ([recordText]) => {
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
    const text = compiledEncoded(
      lines(
        "import * as time from '/std/time'",
        ...leases,
        'ista async fn fa() -> Int:',
        '  const c = onExit(fn(): log.info("a exit"))',
        '  await time.delay(1ms)',
        '  const other = b',
        '  await time.delay(1h)',
        '  0',
        'ista async fn fb() -> Int:',
        '  const c = onExit(fn(): log.info("b exit"))',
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
    expect(messages(await test.runtime.wake('p/1'))).toEqual([]);
    test.clock.set(test.clock.now() + 10n);
    expect(messages(await test.runtime.wake('p/1'))).toEqual(['b exit', 'a exit']);
    expect(test.runtime.inspect('p/1')).toMatchObject({
      state: { kind: 'finished' },
      waitingAt: [],
    });
  });
});

/** `body`, spawned as `o/1` by the context `o`, which a live `main` calls and returns from. */
function spawnedFrom(...body: readonly string[]): EncodedDefinition {
  return compiledEncoded(
    lines(
      "import * as time from '/std/time'",
      "import * as runtime from '/std/runtime'",
      ...body,
      'ista async fn spawner() -> Int:',
      '  spawn parent()',
      '  0',
      'live async fn main() -> Int: await runtime.run("o") spawner()',
    ),
  );
}

describe("a wait on another instance's end", () => {
  it('wakes the waiting parent on a fresh runtime once its child has ended there', async () => {
    const text = spawnedFrom(
      'ista async fn child(n: Int) -> Int:',
      '  await time.delay(10ms)',
      '  n * 2',
      'ista async fn parent() -> Int:',
      '  match await (spawn child(21)).result():',
      '    case Ok(value): value',
      '    case Err(_): -1',
    );
    const store = recordingStore();
    const clock = new ManualClock();
    const first = testRuntime({ store, clock });
    expect(await startToEnd(first, text)).toEqual({ kind: 'finished', outcome: '0' });
    expect(first.runtime.inspect('o/1').state).toMatchObject({ watching: ['o/1/1'] });

    const restarted = testRuntime({ store, clock });
    clock.set(10n);
    expect((await restarted.runtime.wake('o/1/1')).state).toMatchObject({
      kind: 'finished',
      outcome: 42n,
    });
    expect((await restarted.runtime.wake('o/1')).state).toMatchObject({
      kind: 'finished',
      outcome: 42n,
    });
  });

  it('commits once resolved though nothing awaits it yet, so its instance stops being woken for it', async () => {
    const text = spawnedFrom(
      'fn quick() -> Int: 7',
      'ista async fn parent() -> Int:',
      '  const ending = (spawn quick()).result()',
      '  await time.delay(5ms)',
      '  match await ending:',
      '    case Ok(value): value',
      '    case Err(_): 0',
    );
    const test = testRuntime();
    expect(await startToEnd(test, text)).toEqual({ kind: 'finished', outcome: '0' });
    expect(test.runtime.inspect('o/1/1').state).toMatchObject({ kind: 'finished', outcome: 7n });
    expect(test.runtime.inspect('o/1').state).toEqual({
      kind: 'waiting',
      until: 5n,
      watching: [],
    });
    test.clock.set(5n);
    expect((await test.runtime.wake('o/1')).state).toMatchObject({
      kind: 'finished',
      outcome: 7n,
    });
  });
});

describe('a panic', () => {
  it.each([
    ['a plain', 'ista fn caller() -> Int:'],
    ['an async', 'ista async fn caller() -> Int:'],
  ])(
    'in an async call before its first await ends its instance there: %s caller runs no further (§12)',
    async (_, caller) => {
      const records: string[] = [];
      const test = testRuntime({
        externs: {
          '/pkg/main.record(String)': ([recordText]) => {
            records.push(String(recordText));
            return null;
          },
        },
      });
      const text = compiledEncoded(
        lines(
          "import * as runtime from '/std/runtime'",
          'extern fn record(text: String)',
          'ista async fn boom() -> Int: panic("boom")',
          caller,
          '  const pending = boom()',
          '  drop pending',
          '  record("after the panic")',
          '  1',
          'live async fn main() -> Int: await runtime.run("c") caller()',
        ),
      );
      expect(await startToEnd(test, text)).toMatchObject({ kind: 'panicked', message: 'boom' });
      expect(records).toEqual([]);
    },
  );
});

describe('a terminated instance', () => {
  it("stops every call it holds though a call's cleanup panics, letting go of what each held (§12, §16)", async () => {
    const records: string[] = [];
    const test = testRuntime({
      externs: {
        '/pkg/main.makeLease(String)': ([name]) => name,
        '/pkg/main.dispose(/pkg/main.Lease)': ([name]) => {
          records.push(`disposed ${String(name)}`);
          return null;
        },
        '/pkg/main.record(String)': ([recordText]) => {
          records.push(String(recordText));
          return null;
        },
      },
    });
    const text = compiledEncoded(
      lines(
        "import * as runtime from '/std/runtime'",
        "import * as time from '/std/time'",
        'extern shared struct Lease',
        'extern fn makeLease(name: String) -> Lease',
        'extern fn dispose(self: Lease)',
        'extern fn record(text: String)',
        'fn cleanedUp(name: String, panics: Bool) -> Int:',
        '  if panics: panic("cleanup " + name)',
        '  record("cleanup " + name)',
        '  1',
        'ista async fn worker(name: String, panics: Bool) -> Int:',
        '  const lease = makeLease(name)',
        '  await try {',
        '    await time.delay(100s)',
        '    0',
        '  } catch fn e: cleanedUp(name, panics)',
        'ista async fn root() -> Int:',
        '  const firstWorker = worker("a", false)',
        '  const secondWorker = worker("b", true)',
        '  await time.delay(5ms)',
        '  panic("root")',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> Int:',
        '  _ = spawn root()',
        '  0',
      ),
    );
    await startToEnd(test, text, { instance: 'p' });
    test.clock.set(test.clock.now() + 5n);
    await test.runtime.wake('p/1');
    await test.runtime.terminate('p/1');
    expect(records).toEqual(['disposed b', 'cleanup a', 'disposed a']);
  });
});
