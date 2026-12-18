/**
 * Activating one context (§17.3, activation.ts): a host's call into it answered in the activation it
 * ends in, its jobs served there, what a host's abort cuts off run again next time, refusals before
 * anything runs, effect keys a rerun repeats, externs per program, and one identity for a program
 * built or deployed from its Definition.
 */

import { describe, expect, it } from 'vitest';
import { runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { embeddedOf, runTablesOf } from '../../../definition/tables/run-tables.ts';
import { program as builtProgram } from '../../../live/program.ts';
import { compiledInProcess } from '../../run/compiled/in-process.ts';
import { recordingStore, testRuntime } from '../../runtime.test-kit.ts';
import { type InstanceStore, memoryStore } from '../../store.ts';
import type { HostCall, HostExterns } from '../boundary/host-natives.ts';

/** A case asking for an answer, delivered by a later call, and paying through a job. */
const cases = compiledEncoded(
  lines(
    runtimeImport,
    "import * as random from '/std/random'",
    "import Inbox from '/std/inbox'",
    "import * as log from '/std/log'",
    'extern live async fn charge(id: String) -> String',
    'extern fn note(text: String)',
    'ista const answers = Inbox.create<String>()',
    'ista async fn ask() -> String: await answers.receive()',
    'ista fn deliver(answer: String): answers.send(answer)',
    'ista async fn pay() -> String: await runtime.delegate charge("o1")',
    'live async fn logged() -> String:',
    '  log.info("job ran")',
    '  "ok"',
    'ista async fn payLogged() -> String: await runtime.delegate logged()',
    'ista async fn noted() -> String:',
    '  note("a")',
    '  note("b")',
    '  random.uuid()',
    'ista async fn spawning() -> Int:',
    '  const child = spawn done()',
    '  match await child.result():',
    '    case Ok(n): n',
    '    case Err(_): -1',
    'ista async fn done() -> Int: 7',
    'ista const stops = Inbox.create<Bool>()',
    'ista async fn stoppable(mayPay: Bool):',
    '  if mayPay: _ = await runtime.delegate charge("c")',
    '  while await stops.receive(): ()',
    'ista fn spawnStoppable(): _ = spawn stoppable(false)',
    'ista fn stop() -> Bool:',
    '  stops.send(false)',
    '  true',
    'live async fn main(): return',
  ),
);

/** A location in the program's own module. */
const ownModule = /^\/pkg\/main:/u;

/** The externs of `cases`, answered. */
const stubs: HostExterns = {
  '/pkg/main.charge(String)': (id: string) => Promise.resolve(`receipt ${id}`),
  '/pkg/main.note(String)': () => null,
};

/** A host of `cases`, answering each extern unless `externs` say otherwise. */
const hosted = (externs: HostExterns = {}) => testRuntime({ externs: { ...stubs, ...externs } });

const call = (id: string, start: string, given: readonly unknown[] = []) => ({
  id,
  start: `/pkg/main.${start}`,
  arguments: given,
  create: true,
});

describe('an activation', () => {
  it('answers a host call in the activation it ends in, a later one', async () => {
    const program = hosted().runtime.deploy(cases);
    const asked = await program.activate('case', { call: call('a', 'ask()') });
    expect(asked.answers).toEqual([]);
    expect(asked.state.kind).toBe('waiting');
    const delivered = await program.activate('case', {
      call: { ...call('d', 'deliver(String)', ['yes']), create: false },
    });
    expect(delivered.answers).toEqual(
      expect.arrayContaining([
        { call: 'd', kind: 'returned', value: null },
        { call: 'a', kind: 'returned', value: 'yes' },
      ]),
    );
  });

  it('takes a send into an inbox the context restored, as often as one comes', async () => {
    const program = hosted().runtime.deploy(cases);
    const delivered = (id: string, answer: string) =>
      program.activate('mailbox', { call: call(id, 'deliver(String)', [answer]) });
    // Each in an activation of its own, so each restores the context the last one committed.
    const first = await delivered('d1', 'one');
    const second = await delivered('d2', 'two');
    const third = await delivered('d3', 'three');
    expect([...first.answers, ...second.answers, ...third.answers]).toEqual(
      ['d1', 'd2', 'd3'].map((id) => ({ call: id, kind: 'returned', value: null })),
    );
    const asked = await program.activate('mailbox', { call: call('a', 'ask()') });
    expect(asked.answers).toEqual([{ call: 'a', kind: 'returned', value: 'one' }]);
  });

  it('answers a call into a context crashing at every await, in a later activation', async () => {
    const program = hosted().runtime.deploy(cases);
    await program.activate('case', { call: { ...call('a', 'ask()'), crashEveryAwait: true } });
    const delivered = await program.activate('case', {
      call: { ...call('d', 'deliver(String)', ['yes']), create: false },
    });
    expect(delivered.answers).toContainEqual({ call: 'a', kind: 'returned', value: 'yes' });
  });

  it('refuses a call into a context the store lacks, unless the call may make it', async () => {
    const program = hosted().runtime.deploy(cases);
    await expect(
      program.activate('none', { call: { ...call('a', 'ask()'), create: false } }),
    ).rejects.toMatchObject({ reason: 'unknownInstance' });
    await expect(program.activate('none')).rejects.toMatchObject({ reason: 'unknownInstance' });
  });

  it('refuses a start that runs as a run of its own, and a context another program made', async () => {
    const test = hosted();
    const program = test.runtime.deploy(cases);
    await expect(program.activate('case', { call: call('m', 'main()') })).rejects.toMatchObject({
      reason: 'notStartable',
    });
    await program.activate('case', { call: call('a', 'ask()') });
    const other = test.runtime.deploy(
      compiledEncoded(lines('ista fn hi() -> Int: 1', 'live async fn main(): return')),
    );
    await expect(other.activate('case', { call: call('h', 'hi()') })).rejects.toMatchObject({
      reason: 'otherProgram',
    });
  });

  it("serves the context's jobs within it", async () => {
    const program = hosted().runtime.deploy(cases);
    const paid = await program.activate('o', { call: call('p', 'pay()') });
    expect(paid.answers).toEqual([{ call: 'p', kind: 'returned', value: 'receipt o1' }]);
    expect(paid.waitingAt).toEqual([]);
  });

  it('keeps the log records of the jobs it serves', async () => {
    const program = hosted().runtime.deploy(cases);
    const paid = await program.activate('o', { call: call('p', 'payLogged()') });
    expect(paid.answers).toEqual([{ call: 'p', kind: 'returned', value: 'ok' }]);
    expect(paid.logs.map(({ message }) => message)).toContain('job ran');
  });

  it("runs a job the host's abort cut off again in the next activation", async () => {
    let charges = 0;
    const controller = new AbortController();
    const program = hosted({
      '/pkg/main.charge(String)': (id: string) => {
        charges += 1;
        if (charges === 1) {
          controller.abort();
          return new Promise(() => undefined);
        }
        return Promise.resolve(`receipt ${id}`);
      },
    }).runtime.deploy(cases);
    const cut = await program.activate('o', {
      call: call('p', 'pay()'),
      signal: controller.signal,
    });
    expect(cut.answers).toEqual([]);
    expect(cut.waitingAt).toEqual([
      expect.objectContaining({ location: expect.stringMatching(ownModule) }),
      expect.objectContaining({ waypoint: 'job' }),
    ]);
    const again = await program.activate('o');
    expect(again.answers).toEqual([{ call: 'p', kind: 'returned', value: 'receipt o1' }]);
    expect(charges).toBe(2);
  });

  it('keys each extern call alike in a segment run again, its random values repeating', async () => {
    const noted = async (crashEveryAwait: boolean) => {
      const keys: string[] = [];
      const program = hosted({
        '/pkg/main.note(String)': (_text: string, made: HostCall) => {
          keys.push(made.effect ?? 'none');
          return null;
        },
      }).runtime.deploy(cases);
      const { answers } = await program.activate('n', {
        call: { ...call('n', 'noted()'), crashEveryAwait },
      });
      return { keys: [...new Set(keys)], answers };
    };
    const plain = await noted(false);
    const crashed = await noted(true);
    expect(plain.keys).toEqual(['n#0', 'n#1']);
    expect(crashed).toEqual(plain);
  });

  it('names the instances that ended in it', async () => {
    const program = hosted().runtime.deploy(cases);
    const spawned = await program.activate('s', { call: call('s', 'spawning()') });
    expect(spawned.spawned).toEqual(['s/1']);
    expect(spawned.ended).toEqual(['s/1']);
    expect(spawned.answers).toEqual([{ call: 's', kind: 'returned', value: 7n }]);
  });

  it('answers a call that ends a spawned instance whose code may run a job', async () => {
    const program = hosted().runtime.deploy(cases);
    await program.activate('p', { call: call('c1', 'spawnStoppable()') });
    const stopped = await program.activate('p/1', {
      call: { ...call('c2', 'stop()'), create: false },
    });
    expect(stopped.answers).toEqual([{ call: 'c2', kind: 'returned', value: true }]);
    expect(stopped.ended).toEqual(['p/1']);
  });

  it('refuses to wake what watches an instance the store lost', async () => {
    const lost = new Set<string>();
    const inner = memoryStore();
    const losing: InstanceStore = {
      ...inner,
      readSnapshot: (name) => (lost.has(name) ? undefined : inner.readSnapshot(name)),
    };
    const program = testRuntime({ store: recordingStore(losing) }).runtime.deploy(
      compiledEncoded(
        lines(
          "import * as time from '/std/time'",
          'ista async fn parent() -> Int:',
          '  const child = spawn later()',
          '  match await child.result():',
          '    case Ok(n): n',
          '    case Err(_): -1',
          'ista async fn later() -> Int:',
          '  await time.delay(1s)',
          '  1',
          'live async fn main(): return',
        ),
      ),
    );
    await program.activate('p', { call: call('p', 'parent()') });
    lost.add('p/1');
    await expect(program.activate('p')).rejects.toMatchObject({ reason: 'unknownInstance' });
  });

  it('binds each program its own externs, one key declared with two types in one store', async () => {
    const test = testRuntime();
    const typed = (type: string) =>
      test.runtime.deploy(
        compiledEncoded(
          lines(
            `extern limit: ${type}`,
            `ista fn read() -> ${type}: limit`,
            'live async fn main(): return',
          ),
        ),
      );
    const ints = typed('Int');
    const texts = typed('String');
    const read = { ...call('r', 'read()') };
    const fromInts = await ints.activate('i', {
      call: read,
      externs: { '/pkg/main.limit': () => 1n },
    });
    const fromTexts = await texts.activate('t', {
      call: read,
      externs: { '/pkg/main.limit': () => 'one' },
    });
    expect(fromInts.answers).toEqual([{ call: 'r', kind: 'returned', value: 1n }]);
    expect(fromTexts.answers).toEqual([{ call: 'r', kind: 'returned', value: 'one' }]);
  });

  it("runs a built program's contexts, which its Definition reads back under the same identity", async () => {
    const store = recordingStore();
    const built = builtCases();
    const first = testRuntime({ store, externs: stubs }).runtime.deploy(built.compiled);
    await first.activate('case', { call: call('a', 'ask()') });
    const second = testRuntime({ store, externs: stubs }).runtime.deploy(cases);
    expect(second.hash).toBe(built.compiled.hash);
    const delivered = await second.activate('case', {
      call: { ...call('d', 'deliver(String)', ['yes']), create: false },
    });
    expect(delivered.answers).toContainEqual({ call: 'a', kind: 'returned', value: 'yes' });
  });

  it('stores a Definition deployed after its built module, for a runtime without the module', async () => {
    const store = recordingStore();
    const { runtime } = testRuntime({ store, externs: stubs });
    await runtime.deploy(builtCases().compiled).activate('case', { call: call('a', 'ask()') });
    runtime.deploy(cases);
    const later = testRuntime({ store, externs: stubs }).runtime;
    expect(later.inspect('case').state.kind).toBe('waiting');
  });
});

/** `cases` as a built module would give it: its tables and its code. */
function builtCases() {
  return builtProgram(
    embeddedOf(runTablesOf(cases.definition)),
    compiledInProcess(cases.definition),
  );
}
