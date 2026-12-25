/**
 * An instance going on in another program than it committed in, its own gone (docs/arch/runtime.md,
 * "Snapshots"): across an edit that leaves what it holds alone, across a type it holds gaining and
 * losing fields, and refused whole where the running program has no counterpart of something.
 *
 * Each case commits in the older program, deployed as a built module, whose store so keeps no code
 * of it, then goes on in a fresh runtime over that store with the newer one deployed.
 */

import { describe, expect, it, vi } from 'vitest';
import { embeddedOf } from '../../../../codegen/build/built-module.ts';
import { compiledEncoded } from '../../../../compiler/compile.test-kit.ts';
import { legendFormat } from '../../../../definition/run/legend.ts';
import { Refusal } from '../../../refusal.ts';
import { recordingStore, testRuntime } from '../../../runtime.test-kit.ts';
import { snapshotFormat } from '../../instances/snapshot/format.ts';

import {
  answered,
  type Built,
  built,
  call,
  encoded,
  upgraded,
  waiting,
} from './translation.test-kit.ts';

const asking = [
  ...waiting,
  'ista async fn ask(first: String) -> String:',
  '  const second = await answers.receive()',
  '  `${first} and ${second}`',
];

describe('an instance going on in another program', () => {
  it('ends as it would have across an added function, type, comment and layout', async () => {
    const newer = built(
      'struct Added { a: Int, b: String }',
      'ista async fn earlier(n: Int) -> Added: Added{a: n, b: "b"}',
      '# A comment above.',
      ...waiting,
      'ista async fn ask(',
      '  first: String',
      ') -> String:',
      '  # A comment within.',
      '  const second = await answers.receive()',
      '',
      '  `${first} and ${second}`',
      'ista async fn another() -> Int: (await answers.receive()).length()',
    );
    const { program } = await upgraded(built(...asking), newer, (older) =>
      older.activate('case', { call: call('ask', 'ask(String)', ['one']) }),
    );
    const { answers } = await program.activate('case', {
      call: call('deliver', 'deliver(String)', ['two']),
    });
    expect(answers).toContainEqual({ call: 'ask', kind: 'returned', value: 'one and two' });
  });

  it('commits in the newer program at once, so the older snapshot is read once', async () => {
    const older = built(
      'shared struct State { n: Int }',
      'ista const state = new State{n: 1}',
      'ista fn bump() -> Int:',
      '  state->n += 1',
      '  state->n',
    );
    const newer = built(
      'shared struct State { n: Int, by: Int = 10 }',
      'ista const state = new State{n: 1}',
      'ista fn bump() -> Int:',
      '  state->n += state->by',
      '  state->n',
    );
    const { program, store } = await upgraded(older, newer, (each) => answered(each, 'bump()'));
    await program.activate('case');
    const text = store.readSnapshot('case') ?? '';
    expect(snapshotFormat.read(text).definition).toBe(newer.hash);
    expect(await answered(program, 'bump()')).toBe(12n);
  });

  it('finds a function value by its own instance, whatever became of the others it folded with', async () => {
    // Its code reads nothing of `T`, so its instances run one entry, alike but for their keys.
    const holding = [
      'fn holding<T>(items: Array<T>) -> fn() -> Int:',
      '  fn held() -> Int:',
      '    const kept = items',
      '    3',
      '  held',
      'ista const numbers = holding([1, 2, 3])',
      'ista fn count() -> Int: numbers()',
    ];
    const words = ['ista const words = holding(["a"])', 'ista fn say() -> Int: words()'];
    const { program } = await upgraded(built(...holding, ...words), built(...holding), (older) =>
      answered(older, 'count()'),
    );
    expect(await answered(program, 'count()')).toBe(3n);
  });

  it('keeps one object shared as one', async () => {
    const holders = (extra: string) => [
      'shared struct Cell { n: Int }',
      `struct Keeper { cell: Cell${extra} }`,
      'ista const one = new Cell{n: 0}',
      'ista const first = Keeper{cell: one}',
      'ista const second = Keeper{cell: one}',
      'ista fn bump() -> Int:',
      '  first.cell->n += 1',
      '  second.cell->n',
    ];
    const { program } = await upgraded(
      built(...holders('')),
      built(...holders(', label: String = "none"')),
      (older) => answered(older, 'bump()'),
    );
    expect(await answered(program, 'bump()')).toBe(2n);
  });
});

/** A context's state, a shared struct of `fields`, read by `read`, set by `set`. */
const stateful = (fields: string, made: string, read: string) =>
  built(
    `shared struct State { ${fields} }`,
    `ista const state = new State{${made}}`,
    'ista fn set(n: Int): state->n = n',
    `ista fn read() -> String: \`${read}\``,
  );

describe('a type a context holds', () => {
  const older = stateful('n: Int', 'n: 0', '${state->n}');

  it('gives an added field what its declaration computes, seeing the fields before it', async () => {
    const newer = stateful('n: Int, twice: Int = n * 2', 'n: 0', '${state->n} ${state->twice}');
    const { program } = await upgraded(older, newer, (each) => answered(each, 'set(Int)', [4]));
    expect(await answered(program, 'read()')).toBe('4 8');
  });

  it('gives an added optional field none', async () => {
    const newer = stateful(
      'n: Int, note: String?',
      'n: 0, note: none',
      '${state->n} ${state->note == none}',
    );
    const { program } = await upgraded(older, newer, (each) => answered(each, 'set(Int)', [4]));
    expect(await answered(program, 'read()')).toBe('4 true');
  });

  it('reads a field by name, whatever joined or left before it', async () => {
    const before = stateful('a: Int, n: Int, z: String', 'a: 1, n: 0, z: "z"', '${state->n}');
    const after = stateful(
      'b: Int = 7, n: Int, z: String',
      'n: 0, z: "z"',
      '${state->b} ${state->n} ${state->z}',
    );
    const { program } = await upgraded(before, after, (each) => answered(each, 'set(Int)', [4]));
    expect(await answered(program, 'read()')).toBe('7 4 z');
  });

  it("completes a struct's and a variant's row alike, at any depth", async () => {
    const orders = (item: string, paid: string, read: string) =>
      built(
        `struct Item { name: String${item} }`,
        `enum Status { Open, Paid(at: Int${paid}) }`,
        'struct Order { items: Array<Item>, status: Status }',
        'shared struct State { orders: Array<Order> }',
        'ista const state = new State{orders: []}',
        'ista fn add(name: String):',
        '  state->orders.push(Order{items: [Item{name}], status: Status.Paid(3)})',
        'ista fn read() -> String:',
        '  match state->orders[0].status:',
        `    case Paid(${paid === '' ? 'at' : 'at, by'}): \`${read}\``,
        '    case Open: "open"',
      );
    const before = orders('', '', '${state->orders[0].items[0].name} ${at}');
    const after = orders(
      ', count: Int = 2',
      ', by: String = "card"',
      '${state->orders[0].items[0].name} ${state->orders[0].items[0].count} ${at} ${by}',
    );
    const { program } = await upgraded(before, after, (each) =>
      answered(each, 'add(String)', ['pen']),
    );
    expect(await answered(program, 'read()')).toBe('pen 2 3 card');
  });
});

/** What a refused load of a context committed by `older` says, and whether it changed the store. */
async function refused(
  older: Built,
  newer: Built,
  { start, given = [] }: { readonly start: string; readonly given?: readonly unknown[] },
): Promise<{ readonly why: string; readonly kept: boolean }> {
  const { program, store } = await upgraded(older, newer, (each) => answered(each, start, given));
  const before = store.readSnapshot('case');
  const why = await program.activate('case').then(
    () => 'nothing',
    (error: unknown) =>
      error instanceof Refusal && error.reason === 'untranslatable'
        ? error.message
        : `another error: ${String(error)}`,
  );
  return { why, kept: store.readSnapshot('case') === before };
}

/** A load refused for `what`, the store left as it was. */
const refusedFor = (what: string) => ({ why: expect.stringContaining(what), kept: true });

const asked = { start: 'ask(String)', given: ['one'] };

describe('a snapshot the running program can not stand for', () => {
  it('is refused for a function changed where the instance waits', async () => {
    const newer = built(...asking.with(-1, '  `${first} or ${second}`'));
    expect(await refused(built(...asking), newer, asked)).toEqual(
      refusedFor('function /pkg/main.ask as it was'),
    );
  });

  it('is refused for a function gone', async () => {
    expect(await refused(built(...asking), built(...waiting), asked)).toEqual(
      refusedFor('function /pkg/main.ask'),
    );
  });

  const state = (declared: string, made: string) =>
    built(declared, `ista const state = ${made}`, 'ista fn touch(): _ = state');

  it.each([
    [
      'a field with no default',
      state('struct S { a: Int }', 'S{a: 1}'),
      state('struct S { a: Int, b: Int }', 'S{a: 1, b: 2}'),
      "field 'b' of /pkg/main.S, which has no default",
    ],
    [
      'a field of another type',
      state('struct S { a: Int }', 'S{a: 1}'),
      state('struct S { a: String }', 'S{a: "1"}'),
      "field 'a' of /pkg/main.S, whose type changed",
    ],
    [
      'a variant gone',
      state('enum E { A, B(n: Int) }', 'E.B(1)'),
      state('enum E { A, C(n: Int) }', 'E.C(1)'),
      'variant B of type /pkg/main.E',
    ],
    [
      'a default that panics',
      state('struct S { a: Int }', 'S{a: 0}'),
      state('struct S { a: Int, b: Int = 1 % a }', 'S{a: 1}'),
      'a default of /pkg/main.S panicked',
    ],
    [
      'a context constant of another type',
      state('struct S { a: Int }', '1'),
      state('struct S { a: Int }', '"one"'),
      'context constant /pkg/main.state, of another type now',
    ],
  ])('is refused for %s', async (_, older, newer, why) => {
    expect(await refused(older, newer, { start: 'touch()' })).toEqual(refusedFor(why));
  });

  it('is refused naming everything it lacks at once', async () => {
    const both = (a: string, b: string) =>
      built(
        `struct A { ${a} }`,
        `struct B { ${b} }`,
        `ista const one = A{${a === 'n: Int' ? 'n: 1' : 'm: 1'}}`,
        `ista const two = B{${b === 'n: Int' ? 'n: 1' : 'm: 1'}}`,
        'ista fn touch():',
        '  _ = one',
        '  _ = two',
      );
    const load = await refused(both('n: Int', 'n: Int'), both('m: Int', 'm: Int'), {
      start: 'touch()',
    });
    expect(load).toEqual(refusedFor("field 'm' of /pkg/main.A"));
    expect(load).toEqual(refusedFor("field 'm' of /pkg/main.B"));
  });
});

describe('what a dropped field held', () => {
  const leasing = (field: string, made: string) =>
    built(
      'extern fn closed(name: String)',
      'shared struct Lease { name: String }',
      'fn dispose(self: Lease): closed(self->name)',
      `shared struct State { n: Int${field} }`,
      `ista const state = new State{n: 1${made}}`,
      'ista const kept = new Lease{name: "kept"}',
      'ista fn touch() -> Int:',
      '  _ = kept->name',
      '  state->n',
    );

  it('is disposed as the instance is read back, once, what is still held left alone', async () => {
    const closed: unknown[] = [];
    const externs = {
      '/pkg/main.closed(String)': (name: unknown) => {
        closed.push(name);
        return null;
      },
    };
    const { program } = await upgraded(
      leasing(', lease: Lease', ', lease: new Lease{name: "dropped"}'),
      leasing('', ''),
      (each) => answered(each, 'touch()'),
      externs,
    );
    expect(await answered(program, 'touch()')).toBe(1n);
    expect(await answered(program, 'touch()')).toBe(1n);
    expect(closed).toEqual(['dropped']);
  });
});

describe("a program's legend", () => {
  it('is kept at each deploy of a program making instances, once per runtime', () => {
    const store = recordingStore();
    const { runtime } = testRuntime({ store });
    const program = built(...asking);
    runtime.deploy(program);
    runtime.deploy(program);
    const text = store.readLegend(program.hash) ?? '';
    const legend = legendFormat.read(text);
    expect(legend.functions.map(({ name }) => name)).toContain('/pkg/main.ask');
    expect(legendFormat.write(legend)).toBe(text);
  });

  /** A program of its own for each `added`: a process shares what it read for one. */
  const edited = (added: string) => [...asking, `ista fn ${added}() -> Int: 1`];

  it.each([
    { deployed: 'a built module', newer: built(...edited('inModule')) },
    { deployed: 'a Definition', newer: encoded(...edited('inDefinition')) },
  ])(
    'is read once by $deployed going on for another, in however many runtimes',
    async ({ newer }) => {
      const store = recordingStore();
      const older = testRuntime({ store }).runtime.deploy(built(...asking));
      const instances = ['one', 'two', 'three'];
      await Promise.all(
        instances.map((instance) =>
          older.activate(instance, { call: call('ask', 'ask(String)', [instance]) }),
        ),
      );
      const read = vi.spyOn(legendFormat, 'read');
      const ends = await Promise.all(
        instances.map((instance) =>
          testRuntime({ store })
            .runtime.deploy(newer)
            .activate(instance, { call: call('deliver', 'deliver(String)', ['more']) }),
        ),
      );
      expect(ends.map(({ answers }) => answers.find((each) => each.call === 'ask'))).toEqual(
        instances.map((instance) => expect.objectContaining({ value: `${instance} and more` })),
      );
      expect(read).toHaveBeenCalledTimes(1);
      read.mockRestore();
    },
  );

  it('is refused where the store holds another text of it than was read before', async () => {
    const store = recordingStore();
    const older = built(...asking);
    const running = testRuntime({ store }).runtime.deploy(older);
    await running.activate('one', { call: call('ask', 'ask(String)', ['one']) });
    await running.activate('two', { call: call('ask', 'ask(String)', ['two']) });
    const newer = built(...edited('overBroken'));
    const deliver = { call: call('deliver', 'deliver(String)', ['more']) };
    await testRuntime({ store }).runtime.deploy(newer).activate('one', deliver);
    store.writeLegend(older.hash, 'broken');
    await expect(
      testRuntime({ store }).runtime.deploy(newer).activate('two', deliver),
    ).rejects.toThrow("it isn't JSON");
  });

  it('is in no module of a program making none', () => {
    const { definition } = compiledEncoded('live async fn main() -> Int: 1');
    expect(embeddedOf(definition).keys).toBeUndefined();
  });
});
