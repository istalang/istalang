/**
 * Folding end to end (docs/arch/definition.md, "Generics"): which instances share an entry, and
 * that a value an instance builds in a shared entry is the one it builds concretely, as `==`,
 * printing, encoding and a snapshot read back see it, with transients kept per instance.
 */

import { describe, expect, it } from 'vitest';
import type { Definition } from '../../../../definition/tables/index.ts';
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
  return definition.functions.flatMap(({ name }) => (name.startsWith(prefix) ? [name] : []));
}

describe('folding instances', () => {
  it('shares one entry among instances whose code differs only in what a slot holds', () => {
    const definition = definitionOf('(Box<Foo>, Box<Bar>)', '(wrap(Foo{a: 1}), wrap(Bar{b: 2}))');
    expect(entriesNamed(definition, '/pkg/main.wrap')).toEqual(['/pkg/main.wrap<_>']);
    expect(sharedEntries(definition).get('/pkg/main.wrap<_>')).toBe(2);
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
      code('/pkg/main.describe<_>').some((i) => i.kind === 'switch' && i.order !== undefined),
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
});
