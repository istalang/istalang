/**
 * An instance whose types came to be counted otherwise (definition/tables/type-facts.ts
 * `lifetimeOf`): what it held is counted as the running program counts it, so a write changes no
 * other holder's value, and what came to need disposing is disposed.
 */

import { describe, expect, it } from 'vitest';
import { answered, built, upgraded } from './translation.test-kit.ts';

describe('an enum in a captured variable, a variant of it gaining its first payload', () => {
  const holding = (paid: string, rest: readonly string[]) =>
    built(
      `enum Status { Open, Closed${paid} }`,
      'shared struct Hold { read: ista fn() -> Status, write: ista fn(esc Status) }',
      'shared struct State { items: Array<Int> }',
      'ista fn made() -> Hold:',
      '  let status = Status.Open',
      '  ista fn read() -> Status: status',
      '  ista fn write(esc s: Status):',
      '    status = s',
      '  new Hold{read: read, write: write}',
      'ista const hold = made()',
      'ista const state = new State{items: []}',
      'ista fn touch() -> Int:',
      '  hold->write(Status.Closed)',
      '  state->items.length()',
      ...rest,
    );

  it("keeps the payload apart from another holder's writes", async () => {
    const newer = holding(', Paid(at: Array<Int>)', [
      'ista fn pay():',
      '  const xs = [1]',
      '  state->items = clone(xs)',
      '  hold->write(Status.Paid(at: xs))',
      'ista fn grown() -> Int:',
      '  state->items.push(9)',
      '  match hold->read():',
      '    case Paid(at): at.length()',
      '    case _: 0',
    ]);
    const { program } = await upgraded(holding('', []), newer, (older) =>
      answered(older, 'touch()'),
    );
    await answered(program, 'pay()');
    expect(await answered(program, 'grown()')).toBe(1n);
  });
});

/** A context holding an `Item` of `fields` in an array, `made` so, which `cleared` empties. */
const leasing = (fields: string, made: string) =>
  built(
    'extern fn closed(name: String)',
    'shared struct Lease { name: String }',
    'fn dispose(self: Lease): closed(self->name)',
    `shared struct Item { n: Int${fields} }`,
    'shared struct Box { items: Array<Item>, moved: Array<Item> }',
    `ista const box = new Box{items: [new Item{n: 7${made}}], moved: []}`,
    'ista const lease = new Lease{name: "kept"}',
    'ista fn touch() -> Int:',
    '  _ = lease->name',
    '  box->items.length()',
    'ista fn move() -> Int:',
    '  for item in clone(box->items): box->moved.push(item)',
    '  box->items = []',
    '  box->moved[0]->n',
    'ista fn cleared() -> Int:',
    '  box->items = []',
    '  box->moved = []',
    '  0',
  );

const plain = ['', ''] as const;
const disposed = [
  ', lease: Lease = new Lease{name: "added"}',
  ', lease: new Lease{name: "made"}',
] as const;

/** Whether `closed` was called, with what, over `before` run in the older of the two programs. */
async function crossed(older: readonly [string, string], newer: readonly [string, string]) {
  const closed: unknown[] = [];
  const externs = {
    '/pkg/main.closed(String)': (name: unknown) => {
      closed.push(name);
      return null;
    },
  };
  const { program } = await upgraded(
    leasing(...older),
    leasing(...newer),
    (each) => answered(each, 'touch()'),
    externs,
  );
  return { program, closed };
}

describe('a shared struct held in an array', () => {
  it('disposes what it came to hold as its last holder lets go of it', async () => {
    const { program, closed } = await crossed(plain, disposed);
    expect(await answered(program, 'move()')).toBe(7n);
    expect(closed).toEqual([]);
    await answered(program, 'cleared()');
    expect(closed).toEqual(['added']);
  });

  it('goes on being held once it holds nothing to dispose', async () => {
    const { program, closed } = await crossed(disposed, plain);
    expect(await answered(program, 'move()')).toBe(7n);
    await answered(program, 'cleared()');
    expect(closed).toEqual(['made']);
  });
});

describe('a shared struct whose field is dropped as it comes to declare a dispose', () => {
  const holding = (declared: readonly string[], field: string, made: string) =>
    built(
      'extern fn closed(name: String)',
      'shared struct Lease { name: String }',
      ...declared,
      `shared struct State { n: Int${field} }`,
      `ista const state = new State{n: 1${made}}`,
      'ista const kept = new Lease{name: "kept"}',
      'ista fn touch() -> Int:',
      '  _ = kept->name',
      '  state->n',
    );

  it('is disposed as one still held would be', async () => {
    const closed: unknown[] = [];
    const externs = {
      '/pkg/main.closed(String)': (name: unknown) => {
        closed.push(name);
        return null;
      },
    };
    const { program } = await upgraded(
      holding([], ', lease: Lease', ', lease: new Lease{name: "dropped"}'),
      holding(['fn dispose(self: Lease): closed(self->name)'], '', ''),
      (older) => answered(older, 'touch()'),
      externs,
    );
    expect(await answered(program, 'touch()')).toBe(1n);
    expect(closed).toEqual(['dropped']);
  });
});
