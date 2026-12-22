/**
 * What a host sees of an instance after its program was replaced (docs/work/stable-persistence/
 * plan.md § P4), beyond the translation's own cases (translation.test.ts): defaults that read what
 * another default fills, map keys whose type changed shape, generics gaining instances around a
 * paused one, and the host calls naming no program.
 */

import { describe, expect, it } from 'vitest';
import { recordingStore, testRuntime } from '../../../runtime.test-kit.ts';

import { answered, built, call, upgraded, waiting } from './translation.test-kit.ts';

describe('a default reading what another default fills', () => {
  /** `outer` holds `inner` through a shared struct's cell; both gain a field, outer's reading inner's. */
  const nested = (inner: string, outer: string, read: string) =>
    built(
      `shared struct Inner { x: Int${inner} }`,
      `shared struct Outer { inner: Inner${outer} }`,
      'ista const one = new Outer{inner: new Inner{x: 1}}',
      'ista fn touch(): _ = one',
      `ista fn read() -> String: \`${read}\``,
    );

  it('sees it filled', async () => {
    const { program } = await upgraded(
      nested('', '', '${one->inner->x}'),
      nested(', y: Int = x + 1', ', z: Int = inner->y * 10', '${one->inner->y} ${one->z}'),
      (older) => answered(older, 'touch()'),
    );
    expect(await answered(program, 'read()')).toBe('2 20');
  });
});

describe('structs holding each other, each gaining a field', () => {
  const linked = (field: string, read: string) =>
    built(
      `shared struct Link { n: Int, next: Array<Link>${field} }`,
      'ista fn ring() -> Link:',
      '  const first = new Link{n: 1, next: []}',
      '  first->next.push(new Link{n: 2, next: [first]})',
      '  first',
      'ista const one = ring()',
      'ista fn touch(): _ = one->n',
      `ista fn read() -> Int: ${read}`,
    );

  it('are completed, whichever reads the other', async () => {
    const { program } = await upgraded(
      linked('', 'one->n'),
      linked(', twice: Int = n * 2', 'one->twice + one->next[0]->twice'),
      (older) => answered(older, 'touch()'),
    );
    expect(await answered(program, 'read()')).toBe(6n);
  });

  it('refuse the load where one default reads another that reads it', async () => {
    const { program } = await upgraded(
      linked('', 'one->n'),
      linked(', sum: Int = next[0]->sum + 1', 'one->sum'),
      (older) => answered(older, 'touch()'),
    );
    await expect(program.activate('case')).rejects.toMatchObject({
      reason: 'untranslatable',
      message: expect.stringContaining('is read while a default of it is computed'),
    });
  });
});

describe('a map whose key type lost a field', () => {
  const keyed = (field: string, first: string, second: string) =>
    built(
      `struct Key { a: Int${field} }`,
      'shared struct State { m: Map<Key, String> }',
      'ista const state = new State{m: [:]}',
      'ista fn put():',
      `  state->m[${first}] = "one"`,
      `  state->m[${second}] = "two"`,
      'ista fn size() -> Int: state->m.size()',
    );

  it('refuses the load where two of its keys are equal now', async () => {
    const { program } = await upgraded(
      keyed(', b: Int', 'Key{a: 1, b: 1}', 'Key{a: 1, b: 2}'),
      keyed('', 'Key{a: 1}', 'Key{a: 1}'),
      (older) => answered(older, 'put()'),
    );
    await expect(program.activate('case')).rejects.toMatchObject({
      reason: 'untranslatable',
      message: expect.stringContaining('would hold two equal keys'),
    });
  });

  it('finds each entry by its key where they stay apart', async () => {
    const { program } = await upgraded(
      keyed(', b: Int', 'Key{a: 1, b: 1}', 'Key{a: 2, b: 1}'),
      keyed('', 'Key{a: 1}', 'Key{a: 2}'),
      (older) => answered(older, 'put()'),
    );
    expect(await answered(program, 'size()')).toBe(2n);
    // Put again, each key finds the entry it had.
    await answered(program, 'put()');
    expect(await answered(program, 'size()')).toBe(2n);
  });
});

/** An instance waiting in a generic function, beside whatever `extra` declares. */
const holding = (...extra: readonly string[]) =>
  built(
    ...waiting,
    'ista async fn hold<T>(x: T) -> T:',
    '  _ = await answers.receive()',
    '  x',
    'ista async fn ask() -> String: await hold("kept")',
    ...extra,
  );

describe('a paused generic function', () => {
  it.each([
    ['a number', 'ista async fn other() -> Int: await hold(1)'],
    ['an array', 'ista async fn other() -> Int: (await hold([1])).length()'],
  ])('goes on once the program also instantiates it with %s', async (_, extra) => {
    const { program } = await upgraded(holding(), holding(extra), (older) =>
      older.activate('case', { call: call('ask', 'ask()') }),
    );
    const { answers } = await program.activate('case', {
      call: call('deliver', 'deliver(String)', ['go']),
    });
    expect(answers).toContainEqual({ call: 'ask', kind: 'returned', value: 'kept' });
  });
});

describe('what completing an instance logs', () => {
  const noting = (field: string, made: string) =>
    built(
      "from '/std/log' import * as log",
      'shared struct Lease { name: String }',
      'fn dispose(self: Lease): log.info("disposed " + self->name)',
      'fn noted() -> Int:',
      '  log.info("defaulted")',
      '  1',
      `shared struct State { n: Int, ${field} }`,
      `ista const state = new State{n: 1, ${made}}`,
      'ista const kept = new Lease{name: "kept"}',
      'ista fn touch() -> Int:',
      '  _ = kept->name',
      '  state->n',
    );

  it('reaches the host call taking it over, once', async () => {
    const { program } = await upgraded(
      noting('lease: Lease', 'lease: new Lease{name: "dropped"}'),
      noting('m: Int = noted()', 'm: 1'),
      (older) => answered(older, 'touch()'),
    );
    const { logs } = await program.activate('case');
    expect(logs.map(({ message }) => message)).toEqual(['defaulted', 'disposed dropped']);
    expect((await program.activate('case')).logs).toEqual([]);
  });
});

describe('a host call naming no program', () => {
  const failing = (...extra: readonly string[]) =>
    built(
      ...waiting,
      'ista async fn ask():',
      '  const said = await answers.receive()',
      '  if said == "boom": panic("boom")',
      ...extra,
    );

  it('inspects, retries and terminates a panicked instance in the one deployed last', async () => {
    const store = recordingStore();
    const older = testRuntime({ store }).runtime.deploy(failing());
    await older.activate('case', { call: call('ask', 'ask()') });
    await older.activate('case', { call: call('deliver', 'deliver(String)', ['boom']) });
    const newer = failing('ista fn added() -> Int: 1');
    const { runtime } = testRuntime({ store });
    runtime.deploy(newer);
    const panicked = { kind: 'panicked', message: 'boom' };
    expect(runtime.inspect('case').state).toMatchObject(panicked);
    expect(runtime.programOf('case').hash).toBe(newer.hash);
    expect((await runtime.retry('case')).state).toMatchObject(panicked);
    expect((await runtime.terminate('case')).state.kind).toBe('terminated');
  });

  it('terminates one it can not stand for, disposing nothing, and retries it no more', async () => {
    const closed: unknown[] = [];
    const externs = {
      '/pkg/main.closed(String)': (name: unknown) => {
        closed.push(name);
        return null;
      },
    };
    const leasing = [
      'extern fn closed(name: String)',
      'shared struct Lease { name: String }',
      'fn dispose(self: Lease): closed(self->name)',
      'ista const lease = new Lease{name: "held"}',
      'ista fn touch(): _ = lease->name',
    ];
    const store = recordingStore();
    const older = testRuntime({ store, externs }).runtime.deploy(failing(...leasing));
    await older.activate('case', { call: call('touch', 'touch()') });
    await older.activate('case', { call: call('ask', 'ask()') });
    await older.activate('case', { call: call('deliver', 'deliver(String)', ['boom']) });
    const { runtime } = testRuntime({ store, externs });
    const newer = runtime.deploy(built('ista fn other() -> Int: 1'));
    expect(runtime.programOf('case').hash).toBe(newer.hash);
    await expect(runtime.retry('case')).rejects.toMatchObject({ reason: 'untranslatable' });
    const terminated = { kind: 'terminated', message: 'boom' };
    expect((await runtime.terminate('case')).state).toMatchObject(terminated);
    expect(runtime.inspect('case').state).toMatchObject(terminated);
    expect(closed).toEqual([]);
  });

  it('terminates only a panicked instance, whether or not it can stand for it', async () => {
    const store = recordingStore();
    const older = testRuntime({ store }).runtime.deploy(failing());
    await older.activate('case', { call: call('ask', 'ask()') });
    const { runtime } = testRuntime({ store });
    runtime.deploy(built('ista fn other() -> Int: 1'));
    const before = store.readSnapshot('case');
    await expect(runtime.terminate('case')).rejects.toMatchObject({ reason: 'notPanicked' });
    expect(store.readSnapshot('case')).toBe(before);
  });
});
