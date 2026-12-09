/**
 * Folding end to end (docs/arch/definition.md, "Generics"): which instances share an entry, and
 * that a value an instance builds in a shared entry is the one it builds concretely, as `==`,
 * printing, encoding and a snapshot read back see it, with transients kept per instance.
 */

import { describe, expect, it } from 'vitest';
import type { Definition } from '../../../../definition/tables/index.ts';
import { heard, leases } from '../../../../runtime/host/instance-ends.test-kit.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';

/** Two structs held alike, in place, a generic box of either, and their text. */
const boxes = lines(
  "import * as json from '/std/json'",
  'struct Foo { a: Int }',
  'struct Bar { b: Int }',
  'struct Box<T> { value: T }',
  'fn wrap<T>(value: T) -> Box<T>: Box{value: value}',
  'trait Shown { fn toString(self: Self) -> String }',
  'fn toString(self: Foo) -> String: `Foo(${self.a})`',
  'fn toString(self: Bar) -> String: `Bar(${self.b})`',
  'fn toString<T: Shown>(self: Box<T>) -> String: `Box(${self.value})`',
);

/** The Definition of a program whose `main` gives `result` by `body`, beside `declarations`. */
function definitionOf(result: string, body: string, declarations = boxes): Definition {
  return compiledEncoded(
    lines(
      declarations,
      "import * as runtime from '/std/runtime'",
      `live async fn main() -> ${result}: await runtime.run(runtime.id()) _main()`,
      `ista async fn _main() -> ${result}:`,
      ...body.split('\n').map((line) => `  ${line}`),
    ),
  ).definition;
}

/** The names of `definition`'s entries a dictionary is of, each with how many it has. */
function sharedEntries(definition: Definition): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { function: shared } of definition.dictionaries) {
    const name = definition.functions[shared]?.name ?? '';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/** The names of `definition`'s entries starting with `prefix`. */
function entriesNamed(definition: Definition, prefix: string): string[] {
  return definition.functions.flatMap(({ name }) => (name?.startsWith(prefix) ? [name] : []));
}

describe('folding instances', () => {
  it('shares one entry among instances whose code differs only in what a slot holds', () => {
    const definition = definitionOf('(Box<Foo>, Box<Bar>)', '(wrap(Foo{a: 1}), wrap(Bar{b: 2}))');
    expect(entriesNamed(definition, '/pkg/main.wrap')).toEqual(['/pkg/main.wrap<_>']);
    expect(sharedEntries(definition).get('/pkg/main.wrap<_>')).toBe(2);
  });

  it('names a shared entry `_` in each type argument its members differ in', () => {
    const declarations = lines(
      boxes,
      'fn tagged<T, U>(value: T, tag: U) -> Box<T>: Box{value: value}',
    );
    const definition = definitionOf(
      '(Box<Foo>, Box<Bar>)',
      '(tagged(Foo{a: 1}, 1), tagged(Bar{b: 2}, 2))',
      declarations,
    );
    expect(entriesNamed(definition, '/pkg/main.tagged')).toEqual(['/pkg/main.tagged<_, Int>']);
  });

  it('shares an entry making closures of instances that keep apart, each read from a slot', async () => {
    const declarations = lines(
      boxes,
      'struct Baz { c: Int }',
      'fn first<A, B>(value: A | B) -> Bool: value is A',
      'fn picker<A, B>() -> fn(A | B) -> Bool: first<A, B>',
    );
    const body = '[picker<Foo, Bar>()(Foo{a: 1}), picker<Foo, Bar | Baz>()(Baz{c: 1})]';
    expect(await mainGives('Array<Bool>', body, declarations)).toEqual([true, false]);
    const definition = definitionOf('Array<Bool>', body, declarations);
    expect(entriesNamed(definition, '/pkg/main.first').length).toBe(2);
    expect(entriesNamed(definition, '/pkg/main.picker')).toEqual([
      '/pkg/main.picker<#/pkg/main.Foo<>, _>',
    ]);
  });

  it('shares an entry whose field loop runs over fields of the same types in a different order', async () => {
    const declarations = lines(
      boxes,
      'fn same<S: { [_]: Foo | Bar }>(self: S) -> S:',
      '  struct{for f, node in ...self: [f]: wrap(node).value}',
    );
    const body = lines(
      'const one = struct{x: Foo{a: 1}, y: Foo{a: 2}, z: Bar{b: 3}}',
      'const two = struct{x: Foo{a: 1}, y: Bar{b: 2}, z: Bar{b: 3}}',
      'const three = struct{x: Bar{b: 1}, y: Foo{a: 2}, z: Foo{a: 3}}',
      '[same(one).x.a, same(two).y.b, same(three).z.a]',
    );
    expect(await mainGives('Array<Int>', body, declarations)).toEqual([1, 2, 3]);
    // The loop's variable takes one register per pass, so what its passes name differs in no
    // register number: a register's number is no reason to keep instances apart.
    expect(entriesNamed(definitionOf('Array<Int>', body, declarations), '/pkg/main.same')).toEqual([
      '/pkg/main.same<_>',
    ]);
  });

  it('keeps apart instances whose values are held differently', () => {
    const definition = definitionOf('(Box<Int>, Box<String>)', '(wrap(1), wrap("one"))');
    expect(new Set(entriesNamed(definition, '/pkg/main.wrap'))).toEqual(
      new Set(['/pkg/main.wrap<Int>', '/pkg/main.wrap<String>']),
    );
  });

  it('builds a value that is ==, prints and encodes as one built concretely', async () => {
    const body = lines(
      'const foo = wrap(Foo{a: 1})',
      'const bar = wrap(Bar{b: 2})',
      'const concrete = Box{value: Foo{a: 1}}',
      '(foo == concrete, bar == Box{value: Bar{b: 2}}, `${foo}`, json.encode(foo) == json.encode(concrete))',
    );
    expect(await mainGives('(Bool, Bool, String, Bool)', body, boxes)).toEqual([
      true,
      true,
      'Box(Foo(1))',
      true,
    ]);
  });

  it('switches on a union by each instance’s order of its members, and calls its own instance', async () => {
    const declarations = lines(
      boxes,
      'struct Abc { a: Int }',
      'struct Zed { z: Int }',
      'fn describe<A, B>(value: A | B) -> String: if value is A: "first" else: "second"',
      'fn depth<T>(value: T, n: Int) -> Int: if n == 0: 0 else: 1 + depth(value, n - 1)',
    );
    const body = lines(
      'const abc: Abc | Zed = Abc{a: 1}',
      '[describe<Abc, Zed>(abc), describe<Zed, Abc>(abc), `${depth(Abc{a: 1}, 3)}${depth(Zed{z: 1}, 2)}`]',
    );
    expect(await mainGives('Array<String>', body, declarations)).toEqual(['first', 'second', '32']);
    const { functions } = definitionOf('Array<String>', body, declarations);
    const code = (name: string) =>
      functions.flatMap((entry) =>
        entry.name === name && entry.kind === 'code' ? entry.instructions : [],
      );
    expect(
      code('/pkg/main.describe<_, _>').some((i) => i.kind === 'switch' && i.order !== undefined),
    ).toBe(true);
    expect(
      code('/pkg/main.depth<_>').some(
        (i) =>
          i.kind === 'call' && i.callee.kind === 'function' && i.callee.dictionary?.kind === 'own',
      ),
    ).toBe(true);
  });

  it('keeps a transient per instance of a shared entry', async () => {
    const declarations = lines(
      boxes,
      'fn tally<T>(value: T, inner: fn() -> Int) -> Int:',
      '  transient let count = 0',
      '  count += 1',
      '  inner() * 10 + count',
    );
    const body = 'tally(Foo{a: 1}, fn(): tally(Bar{b: 1}, fn(): tally(Foo{a: 2}, fn(): 0)))';
    // The inner tally<Foo> counts 2 on the outer one's count, which tally<Bar> doesn't share.
    expect(await mainGives('Int', body, declarations)).toBe(212);
    const definition = definitionOf('Int', body, declarations);
    expect(entriesNamed(definition, '/pkg/main.tally')).toEqual(['/pkg/main.tally<_>']);
  });

  it('reads a snapshot back with each instance of a shared async entry as it was', async () => {
    const program = lines(
      boxes,
      "import * as runtime from '/std/runtime'",
      "import * as time from '/std/time'",
      'ista async fn held<T>(value: T) -> Box<T>:',
      '  const built = Box{value: value}',
      '  await time.delay(10ms)',
      '  built',
      'ista async fn child() -> Bool:',
      '  const bar = held(Bar{b: 2})',
      '  const foo = await held(Foo{a: 1})',
      '  const concrete = Box{value: Foo{a: 1}}',
      '  foo == concrete and (await bar) == Box{value: Bar{b: 2}} and json.encode(foo) == json.encode(concrete)',
      'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Int:',
      '  _ = spawn child()',
      '  0',
    );
    const encoded = compiledEncoded(program);
    expect(entriesNamed(encoded.definition, '/pkg/main.held')).toEqual(['/pkg/main.held<_>']);
    const first = testRuntime();
    await startToEnd(first, encoded, { instance: 'p' });
    const again = testRuntime({ store: first.store, clock: first.clock });
    again.clock.set(10n);
    const { state } = await again.runtime.wake('p/1');
    expect(state).toMatchObject({ kind: 'finished', outcome: true });
  });

  it('keeps what a shared entry builds equal as a map key, through a trait object and through JSON', async () => {
    const declarations = lines(
      boxes,
      'fn asShown<T: Shown>(x: T) -> any(Shown): x',
      'fn keyed<T>(x: T, y: T) -> Map<Box<T>, Int>:',
      '  let m: Map<Box<T>, Int> = [:]',
      '  m[wrap(x)] = 1',
      '  m[wrap(y)] = 2',
      '  m',
      'fn viaJson<T: json.Encodable & json.Decodable>(x: T) -> Result<Box<T>>:',
      '  json.decode<Box<T>>(json.encode(wrap(x)))',
    );
    const body = lines(
      'const same = keyed(Foo{a: 1}, Foo{a: 1})',
      'const apart = keyed(Bar{b: 1}, Bar{b: 2})',
      '[`${same.size()}${apart.size()}${same[Box{value: Foo{a: 1}}]}${apart[Box{value: Bar{b: 2}}]}`,',
      ' `${asShown(Foo{a: 1})}${asShown(wrap(Bar{b: 2}))}`,',
      ' `${viaJson(Foo{a: 1}) == Ok(Box{value: Foo{a: 1}})}${viaJson(Bar{b: 2}) == Ok(Box{value: Bar{b: 2}})}`]',
    );
    expect(await mainGives('Array<String>', body, declarations)).toEqual([
      '1222',
      'Foo(1)Box(Bar(2))',
      'truetrue',
    ]);
  });

  it('equals two function values of one body whichever instance made them, told apart by captures', async () => {
    const declarations = lines(boxes, 'fn mk<T>(x: T, n: Int) -> fn() -> Int: fn(): n');
    const body =
      'const one = mk(Foo{a: 1}, 1)\n[one == mk(Bar{b: 1}, 1), one == mk(Bar{b: 1}, 2), one == mk(1, 1)]';
    expect(await mainGives('Array<Bool>', body, declarations)).toEqual([true, false, true]);
  });

  it('disposes a disposable a shared entry holds, as one held concretely, in reverse creation order', async () => {
    const text = compiledEncoded(
      lines(
        ...leases,
        'shared struct Other { name: String }',
        'fn dispose(self: Other): log.info("disposed other " + self->name)',
        'struct Box<T> { value: T }',
        'fn wrap<T>(value: T) -> Box<T>: Box{value: value}',
        'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
        'ista async fn _main() -> Int:',
        '  const a = wrap(new Lease{name: "a"})',
        '  const b = wrap(new Other{name: "b"})',
        '  0',
      ),
    );
    expect(entriesNamed(text.definition, '/pkg/main.wrap')).toEqual(['/pkg/main.wrap<_>']);
    const { test, logged } = heard();
    await startToEnd(test, text, { instance: 'p' });
    expect(logged.get('p')).toEqual(['disposed other b', 'disposed a']);
  });

  it('keeps an async transient per instance of a shared entry across snapshots', async () => {
    const program = lines(
      boxes,
      "import * as runtime from '/std/runtime'",
      "import * as time from '/std/time'",
      'ista async fn tally<T>(value: T, inner: ista async fn() -> Int) -> Int:',
      '  transient let count = 0',
      '  count += 1',
      '  await time.delay(10ms)',
      '  (await inner()) * 10 + count',
      'ista async fn leaf() -> Int: 0',
      'ista async fn child() -> Int:',
      '  await tally(Foo{a: 1}, ista async fn(): await tally(Bar{b: 1}, ista async fn(): await tally(Foo{a: 2}, leaf)))',
      'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
      'ista async fn _main() -> Int:',
      '  _ = spawn child()',
      '  0',
    );
    const encoded = compiledEncoded(program);
    expect(entriesNamed(encoded.definition, '/pkg/main.tally')).toEqual(['/pkg/main.tally<_>']);
    const first = testRuntime();
    await startToEnd(first, encoded, { instance: 'p' });
    // The inner tally<Foo> counts 2 on the outer one's count, which tally<Bar> doesn't share.
    const wakeAt = async (at: bigint) => {
      const resumed = testRuntime({ store: first.store, clock: first.clock });
      resumed.clock.set(at);
      return (await resumed.runtime.wake('p/1')).state;
    };
    await wakeAt(10n);
    await wakeAt(20n);
    const state = await wakeAt(30n);
    expect(state).toMatchObject({ kind: 'finished', outcome: 212n });
  });
});
