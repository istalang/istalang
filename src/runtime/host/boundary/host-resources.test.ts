/**
 * A host type a `dispose` makes disposable (§17.2, §16), on programs the real compiler builds: each
 * value arrives from the host as a resource holding the host's JSON, lives in the instance across
 * commits like any other object, leaves to the host as that JSON, and is disposed by its `dispose`
 * once nothing holds it, which tells the host. A queue the host provides hands out a revertible
 * send as one, held by the inbox module's `Revertible<T>` (§15.3).
 */

import { describe, expect, it } from 'vitest';
import { programRunning, runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import { ManualClock } from '../../clock.ts';
import { recordingStore, startToEnd, testRuntime } from '../../runtime.test-kit.ts';
import type { HostCall, HostExterns, HostResolver } from './host-natives.ts';

/** The declarations of a lease the host gives and releases. */
const leases = [
  "from '/std/time' import * as time",
  runtimeImport,
  'extern shared struct Lease',
  'extern fn open(name: String) -> Lease',
  'extern fn describe(lease: Lease) -> String',
  'extern fn release(lease: Lease)',
  'extern fn ready() -> Bool',
  'fn dispose(self: Lease):',
  '  release(self)',
];

/** `_main` spawning `test/1`, which holds a lease across a commit. */
const leasing = compiledEncoded(
  programRunning(
    'Int',
    ['spawn holding()', '0'].join('\n'),
    ...leases,
    'ista async fn holding() -> String:',
    '  const lease = open("a")',
    '  await time.delay(1s)',
    '  describe(lease)',
  ),
);

const terminated = compiledEncoded(
  programRunning(
    'String',
    [
      'const first = open("plain")',
      'const second = open("refusing")',
      'await time.delay(1s)',
      'if not ready():',
      '  panic("refused")',
      'describe(first) + describe(second)',
    ].join('\n'),
    ...leases,
  ),
);

/** A host's failure told with the panic it follows, and where that was. */
const bothFailures = /refused[\s\S]*live[\s\S]*_panicking/u;

/** A live `main` panicking while calls of its own hold leases, by itself or in the job of a context's. */
const panickingLive = (panicking: string) =>
  compiledEncoded(
    [
      ...leases,
      'extern live async fn never() -> Unit',
      'live async fn _held(name: String):',
      '  const lease = open(name)',
      '  await never()',
      '  _ = describe(lease)',
      'live async fn _panicking() -> Int:',
      '  const first = _held("first")',
      '  const last = open("last")',
      '  if not ready(): panic("live")',
      '  _ = describe(last)',
      '  await first',
      '  1',
      'ista async fn _context() -> Int: await runtime.delegate _panicking()',
      `live async fn main() -> Int: ${panicking}`,
      '',
    ].join('\n'),
  );

/**
 * A host that leases by name, recording every lease it is told to release, and what it had
 * released as each lease was described.
 */
function leasingHost() {
  const released: unknown[] = [];
  const releasedAtDescribe: unknown[][] = [];
  const host: HostExterns = {
    '/pkg/main.open(String)': (name: unknown) => ({ id: name }),
    '/pkg/main.describe(/pkg/main.Lease)': (lease: unknown) => {
      releasedAtDescribe.push([...released]);
      return (lease as { id: string }).id;
    },
    '/pkg/main.release(/pkg/main.Lease)': (lease: unknown) => {
      released.push(lease);
      return null;
    },
    '/pkg/main.ready()': () => false,
  };
  return { host, released, releasedAtDescribe };
}

describe('a disposable host type', () => {
  it('keeps what the host gave across commits, read back by a fresh runtime, and tells the host once nothing holds it', async () => {
    const { host, released, releasedAtDescribe } = leasingHost();
    const store = recordingStore();
    const clock = new ManualClock();
    expect(await startToEnd(testRuntime({ externs: host, store, clock }), leasing)).toEqual({
      kind: 'finished',
      outcome: '0',
    });
    expect(released).toEqual([]);
    const restarted = testRuntime({ externs: host, store, clock });
    clock.set(1000n);
    expect((await restarted.wake('test/1')).state).toMatchObject({
      kind: 'finished',
      outcome: 'a',
    });
    expect(releasedAtDescribe).toEqual([[]]);
    expect(released).toEqual([{ id: 'a' }]);
  });

  it('is disposed when its panicked instance is terminated, even after another disposal panics', async () => {
    const { host, released } = leasingHost();
    const refusing: HostExterns = {
      ...host,
      '/pkg/main.release(/pkg/main.Lease)': (lease: unknown) => {
        released.push(lease);
        return (lease as { id: string }).id === 'refusing' ? 'not unit' : null;
      },
    };
    const test = testRuntime({ externs: refusing });
    expect(await startToEnd(test, terminated)).toMatchObject({ kind: 'panicked' });
    expect(released).toEqual([]);
    expect((await test.runtime.terminate('test')).state).toEqual({
      kind: 'terminated',
      message: 'refused',
      trace: expect.any(String),
    });
    expect(released).toEqual([{ id: 'refusing' }, { id: 'plain' }]);
  });

  it("is disposed by its host when the host implements its 'dispose'", async () => {
    const disposed: unknown[] = [];
    const host: HostExterns = {
      '/pkg/main.open(String)': (name: unknown) => ({ id: name }),
      '/pkg/main.dispose(/pkg/main.Lease)': (lease: unknown) => {
        disposed.push(lease);
        return null;
      },
    };
    const program = compiledEncoded(
      programRunning(
        'Int',
        ['const lease = open("b")', '1'].join('\n'),
        'extern shared struct Lease',
        'extern fn open(name: String) -> Lease',
        'extern fn dispose(self: Lease)',
      ),
    );
    expect(await startToEnd(testRuntime({ externs: host }), program)).toEqual({
      kind: 'finished',
      outcome: '1',
    });
    expect(disposed).toEqual([{ id: 'b' }]);
  });

  it('is retracted by its host once the Revertible holding it is released', async () => {
    const calls: unknown[][] = [];
    const host: HostExterns = {
      '/pkg/main.announcements(String)': (user: unknown) => ({ queue: user }),
      '/pkg/main._sendRevertible(/pkg/main.Queue<T>, T)': (queue: unknown, item: unknown) => {
        calls.push(['send', queue, item]);
        return { message: 7n };
      },
      '/pkg/main.dispose(/pkg/main.Sent)': (sent: unknown) => {
        calls.push(['retract', sent]);
        return null;
      },
    };
    const program = compiledEncoded(
      programRunning(
        'Int',
        [
          'const receipt = announcements("ann").sendRevertible("hello")',
          'await time.delay(1s)',
          '1',
        ].join('\n'),
        "from '/std/inbox' import Revertible",
        "from '/std/json' import Encodable",
        "from '/std/time' import * as time",
        'extern sendable struct Queue<T: Sendable>',
        'extern shared struct Sent',
        'extern fn dispose(self: Sent)',
        'extern fn _sendRevertible<T: Encodable>(self: Queue<T>, msg: T) -> Sent',
        'extern fn announcements(user: String) -> Queue<String>',
        'ista fn sendRevertible<T: Encodable>(self: Queue<T>, msg: T) -> Revertible<T>:',
        '  Revertible.holding(_sendRevertible(self, msg))',
      ),
    );
    expect(await startToEnd(testRuntime({ externs: host }), program)).toEqual({
      kind: 'finished',
      outcome: '1',
    });
    expect(calls).toEqual([
      ['send', { queue: 'ann' }, 'hello'],
      ['retract', { message: 7n }],
    ]);
  });

  it.each([
    { where: 'by itself', panicking: 'await _panicking()' },
    { where: 'in a job', panicking: 'await runtime.run("context") _context()' },
  ])(
    'is released, the newest first, as a live run holding it panics $where',
    async ({ panicking }) => {
      const { host, released } = leasingHost();
      const externs: HostExterns = {
        ...host,
        '/pkg/main.never()': () => new Promise(() => undefined),
      };
      const ended = await startToEnd(testRuntime({ externs }), panickingLive(panicking));
      expect(ended).toMatchObject({ kind: 'panicked', message: 'live' });
      expect(released).toEqual([{ id: 'last' }, { id: 'first' }]);
    },
  );

  it.each([
    {
      fails: 'gives what no release does',
      failing: () => 'refused',
      ends: expect.objectContaining({ kind: 'panicked', message: 'live' }),
    },
    {
      fails: 'throws',
      failing: () => unreachable('refused'),
      ends: expect.stringMatching(bothFailures),
    },
  ])(
    'is released as a live run holding it panics, though releasing another $fails',
    async ({ failing, ends }) => {
      const { host, released } = leasingHost();
      const externs: HostExterns = {
        ...host,
        '/pkg/main.never()': () => new Promise(() => undefined),
        '/pkg/main.release(/pkg/main.Lease)': (lease: { readonly id: string }) => {
          if (lease.id === 'last') {
            return failing();
          }
          released.push(lease);
          return null;
        },
      };
      const test = testRuntime({ externs });
      // What a host throws is its own to hear, whatever its program came to.
      const heard = await startToEnd(test, panickingLive('await _panicking()')).catch(
        (error: Error) => error.message,
      );
      expect(heard).toEqual(ends);
      expect(released).toEqual([{ id: 'first' }]);
    },
  );

  /** A live `main` panicking once `signal` is given, while a call of its own awaits a lease. */
  const awaitingLease = compiledEncoded(
    [
      ...leases,
      'extern live async fn signal() -> Unit',
      'extern live async fn leased(name: String) -> Lease',
      'live async fn _held():',
      '  const lease = await leased("late")',
      '  _ = describe(lease)',
      'live async fn main() -> Int:',
      '  const held = _held()',
      '  await signal()',
      '  if not ready(): panic("live")',
      '  await held',
      '  1',
      '',
    ].join('\n'),
  );

  it.each([
    { late: 'after its run panicked', isLate: true, took: false },
    { late: 'in the turn its run panics in', isLate: false, took: true },
  ])('given $late is told to be unused, so its host lets it go', async ({ isLate, took }) => {
    const { host, released } = leasingHost();
    let resolver: HostResolver | undefined;
    let cancelled = 0;
    const externs: HostExterns = {
      ...host,
      '/pkg/main.leased(String)': (_name: string, call: HostCall) => {
        resolver = call.resolver();
        resolver.onCancel(() => {
          cancelled += 1;
        });
      },
      '/pkg/main.signal()': (call: HostCall) => {
        const signal = call.resolver();
        // Both arrive before the run takes either: the signal first, on which it panics.
        queueMicrotask(() => {
          signal.resolve(null);
          if (!isLate) {
            taken = resolver?.tryResolve({ id: 'late' });
          }
        });
      },
    };
    let taken: boolean | undefined;
    const ended = await startToEnd(testRuntime({ externs }), awaitingLease);
    expect(ended).toMatchObject({ kind: 'panicked', message: 'live' });
    taken ??= resolver?.tryResolve({ id: 'late' });
    expect({ taken, cancelled, released }).toEqual({ taken: took, cancelled: 1, released: [] });
  });
});
