/**
 * What a host sees of activating contexts (§17.3), over the public host API: ista
 * starts called into contexts, answers that outlive an activation, effect keys that repeat when a
 * segment runs again, externs bound per entry, and one program identity for a Definition and its
 * built module (real codegen output, debug and release, loaded as `istalang/live`).
 */

import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { builtModule, releaseModule } from '../../../codegen/build/built-module.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { builtProgram } from '../../../live/built-program.test-kit.ts';
import { recordingStore, testRuntime } from '../../runtime.test-kit.ts';
import type { HostCall, HostExterns } from '../boundary/host-natives.ts';

const source = lines(
  "import * as random from '/std/random'",
  "import * as runtime from '/std/runtime'",
  "import * as time from '/std/time'",
  "import Inbox from '/std/inbox'",
  'extern fn note(text: String) -> Int',
  'extern live async fn charge(id: String) -> String',
  'ista const answers = Inbox.create<String>()',
  'ista async fn ask() -> String: await answers.receive()',
  'ista fn deliver(answer: String): answers.send(answer)',
  'ista fn boom() -> Int: panic("no")',
  // Panics unless the host's note says otherwise: a segment a retry with other externs passes.
  'ista fn checked() -> Int:',
  '  const n = note("check")',
  '  if n == 0:',
  '    panic("no")',
  '  n',
  // Extern calls and random draws on both sides of an await: segments of one instance.
  'ista async fn spread() -> String:',
  '  const a = note("a")',
  '  await time.delay(1s)',
  '  const u = random.uuid()',
  '  const b = note("b")',
  '  await time.delay(1s)',
  '  const c = note("c")',
  '  `${a}${b}${c} ${u}`',
  'ista async fn paying() -> String:',
  '  note("before")',
  '  await runtime.delegate charge("o1")',
  'live async fn main(): return',
);
const compiled = compiledEncoded(source);

interface Seen {
  text: string;
  effect: string | undefined;
  instance: string;
}

/** Externs recording each call, and the calls they saw. */
function recording(): { externs: HostExterns; seen: Seen[] } {
  const seen: Seen[] = [];
  const externs: HostExterns = {
    '/pkg/main.note(String)': (text: string, made: HostCall) => {
      seen.push({ text, effect: made.effect, instance: made.instance });
      return 1n;
    },
    '/pkg/main.charge(String)': (id: string) => Promise.resolve(`receipt ${id}`),
  };
  return { externs, seen };
}

const call = (id: string, start: string, given: readonly unknown[] = [], create = true) => ({
  id,
  start: `/pkg/main.${start}`,
  arguments: given,
  create,
});

describe('a host calling ista starts into contexts', () => {
  it('answers a panicking start with the panic, and refuses a start it does not list', async () => {
    const program = testRuntime({ ...recording() }).runtime.deploy(compiled);
    const boom = await program.activate('b', { call: call('x', 'boom()') });
    expect(boom.answers).toEqual([expect.objectContaining({ call: 'x', kind: 'panicked' })]);
    await expect(program.activate('c', { call: call('y', 'nothing()') })).rejects.toBeDefined();
    await expect(
      program.activate('c', { call: call('y', 'deliver(String)', []) }),
    ).rejects.toBeDefined();
  });

  it('keeps one call per id answering after the host asks again', async () => {
    const program = testRuntime({ ...recording() }).runtime.deploy(compiled);
    await program.activate('q', { call: call('one', 'ask()') });
    await program.activate('q', { call: call('two', 'ask()', [], false) });
    const delivered = await program.activate('q', {
      call: call('d', 'deliver(String)', ['go'], false),
    });
    expect(delivered.answers).toEqual(
      expect.arrayContaining([
        { call: 'one', kind: 'returned', value: 'go' },
        { call: 'd', kind: 'returned', value: null },
      ]),
    );
  });
});

describe('a host call still running as its context recovers', () => {
  const failing = { ...recording().externs, '/pkg/main.note(String)': () => 0n };
  /** A context `k` running the host's call `a`, panicked by the call `x`. */
  const panicked = async () => {
    const test = testRuntime({ externs: failing });
    const program = test.runtime.deploy(compiled);
    await program.activate('k', { call: call('a', 'ask()') });
    const failed = await program.activate('k', { call: call('x', 'checked()', [], false) });
    return { test, program, failed };
  };

  it('heard the panic, and is answered no second time after a retry', async () => {
    const { test, program, failed } = await panicked();
    // Its panic answers every host's call running in it (§17.1).
    expect(failed.answers.map(({ call: id, kind }) => [id, kind])).toEqual([
      ['a', 'panicked'],
      ['x', 'panicked'],
    ]);
    const retried = await test.runtime.retry('k', recording());
    expect(retried.state.kind).toBe('waiting');
    const delivered = await program.activate('k', {
      call: call('d', 'deliver(String)', ['yes'], false),
    });
    expect(delivered.answers).toEqual([{ call: 'd', kind: 'returned', value: null }]);
  });

  it('heard the panic, and is answered no second time as its context is terminated', async () => {
    const { test, program } = await panicked();
    expect((await test.runtime.terminate('k')).state.kind).toBe('terminated');
    expect((await program.activate('k')).answers).toEqual([]);
  });
});

describe('effect keys', () => {
  const run = async (crashEveryAwait: boolean) => {
    const { externs, seen } = recording();
    const test = testRuntime({ externs });
    const program = test.runtime.deploy(compiled);
    const first = await program.activate('s', {
      call: { ...call('s', 'spread()'), crashEveryAwait },
    });
    test.clock.set(test.clock.now() + 1_000_000_000n);
    const second = await program.activate('s');
    test.clock.set(test.clock.now() + 1_000_000_000n);
    const third = await program.activate('s');
    const answers = [...first.answers, ...second.answers, ...third.answers];
    return { seen, answers };
  };

  it('number every extern call of an instance across its segments', async () => {
    const { seen } = await run(false);
    const keys = seen.map(({ effect }) => effect);
    expect(keys.every((key) => key?.startsWith('s#'))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('are the same under crashEveryAwait, whose segments run twice, answers alike', async () => {
    const plain = await run(false);
    const crashed = await run(true);
    // A re-run makes the same calls at the same keys; a host sees the repeats under one key.
    const byKey = (seen: readonly Seen[]) =>
      new Map(seen.map(({ effect, text }) => [effect, text] as const));
    expect(byKey(crashed.seen)).toEqual(byKey(plain.seen));
    expect(crashed.answers).toEqual(plain.answers);
    const spread = plain.answers.find(({ call: id }) => id === 's');
    expect(spread).toMatchObject({ kind: 'returned' });
  });

  it('are none for a job a live run serves', async () => {
    const { externs, seen } = recording();
    const seenLive: (string | undefined)[] = [];
    const program = testRuntime({
      externs: {
        ...externs,
        '/pkg/main.charge(String)': (id: string, made: HostCall) => {
          seenLive.push(made.effect);
          return Promise.resolve(`receipt ${id}`);
        },
      },
    }).runtime.deploy(compiled);
    const paid = await program.activate('p', { call: call('p', 'paying()') });
    expect(paid.answers).toEqual([{ call: 'p', kind: 'returned', value: 'receipt o1' }]);
    expect(seenLive).toEqual([undefined]);
    expect(seen[0]?.effect).toBe('p#0');
  });
});

describe('externs per entry', () => {
  it('bind an activation to the externs it is given, and the next one to its own', async () => {
    const store = recordingStore();
    const test = testRuntime({ store });
    const program = test.runtime.deploy(compiled);
    const mark = (tag: string): HostExterns => ({
      ...recording().externs,
      '/pkg/main.note(String)': () => {
        tags.push(tag);
        return 1n;
      },
    });
    const tags: string[] = [];
    await program.activate('m', { call: call('m', 'spread()'), externs: mark('first') });
    test.clock.set(test.clock.now() + 1_000_000_000n);
    await program.activate('m', { externs: mark('second') });
    expect(tags).toEqual(['first', 'second']);
  });
});

describe('a built module', () => {
  const builds = [
    ['debug', () => builtModule(compiled.definition)],
    ['release', () => releaseModule(compiled.definition)],
  ] as const;

  it.each(builds)(
    'deployed from a %s build runs the program a Definition did',
    {
      timeout: slowTestTimeout,
    },
    async (_name, build) => {
      const store = recordingStore();
      const { externs } = recording();
      const built = (await builtProgram(build())).compiled;
      const first = testRuntime({ store, externs }).runtime.deploy(built);
      expect(first.hash).toBe(
        testRuntime({ store: recordingStore() }).runtime.deploy(compiled).hash,
      );
      await first.activate('c', { call: call('a', 'ask()') });
      // A Definition deployed over the same store goes on where the built module left off.
      const second = testRuntime({ store, externs }).runtime.deploy(compiled);
      const delivered = await second.activate('c', {
        call: call('d', 'deliver(String)', ['yes'], false),
      });
      expect(delivered.answers).toContainEqual({ call: 'a', kind: 'returned', value: 'yes' });
      // And the built module goes on where a Definition's runtime left off.
      await second.activate('c2', { call: call('b', 'ask()') });
      const back = testRuntime({ store, externs }).runtime.deploy(built);
      const again = await back.activate('c2', {
        call: call('e', 'deliver(String)', ['ok'], false),
      });
      expect(again.answers).toContainEqual({ call: 'b', kind: 'returned', value: 'ok' });
    },
  );
});
