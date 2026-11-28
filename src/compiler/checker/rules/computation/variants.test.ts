/**
 * Enum constructors use the same argument binding, defaults and variant identity in a constant
 * and in running code (§5.1, §5.3). A persisted annotation carries that same value.
 */

import { expect, it } from 'vitest';
import { readDefinition } from '../../../../definition/definition.ts';
import { reportedOnce } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const lib = `enum End<T>:
  Open
  Exclusive(at: T)
  Inclusive(at: T, again: T = at)
  Many(...bounds: Array<T>)

const last: End<Int> = Inclusive(-1)
struct Label { end: End<Int> }`;

it('persists imported, inferred and defaulted variants in declarations and annotations', async () => {
  const main = `import End, Label, last from '/pkg/lib'

const alias = last
const ends: Array<End<Int>> = [Open, End.Exclusive(-1), End.Inclusive(again: 4, at: 3)]
const positions: Map<End<Int>, Int> = [last: 1, End.Exclusive(-1): 2, alias: 3]
const many: End<Int> = Many(1, ...[2, 3])
const named: End<Int> = Many(bounds: [1, 2, 3])

@Label{end: Inclusive(-1)}
live async fn main() -> Bool:
  const local: Array<End<Int>> = [Open, End.Exclusive(-1), End.Inclusive(3, 4)]
  ends == local and last == End.Inclusive(-1, -1) and positions.size() == 2 and positions[alias] == 3 and many == named`;
  const encoded = readDefinition(compiledEncoded(main, { lib }).bytes);
  expect(encoded.definition.functions.flatMap((entry) => entry.annotations)).toContainEqual(
    expect.objectContaining({
      kind: 'struct',
      fields: [expect.objectContaining({ kind: 'variant', variant: 2, fields: [-1n, -1n] })],
    }),
  );
  expect(await startToEnd(testRuntime(), encoded)).toEqual({ kind: 'finished', outcome: 'true' });
});

it.each([
  ['const x = E.Item(runtimeValue())', 'runtimeValue()'],
  ['const x = E.Item()', 'E.Item()'],
])('refuses the runtime computation needed by %s', (declaration, part) => {
  expect(
    reported(
      `fn runtimeValue() -> Int: 7\nenum E { Item(value: Int = runtimeValue()) }\n${declaration}`,
    ),
  ).toEqual(reportedOnce(checkerDiagnostics.notConstant.code, part));
});

it('converts only the selected variant payload when a constant widens', async () => {
  const main = `import End from '/pkg/lib'
const item: End<Int> = Inclusive(-1)
const wide: End<Int?> = item
const empty = End.Open<Int>()
live async fn main() -> Bool:
  const local: End<Int?> = item
  wide == local and empty == End.Open`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { lib }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('matches a qualified constant in its member of a union', async () => {
  const constants = `${lib}
const single: 1 = 1`;
  const main = `import * as lib from '/pkg/lib'
fn boxed(x: any(Sendable)) -> Bool: (x is lib.last) == (x == lib.last)
fn isLast(x: lib.End<Int> | String) -> Bool:
  match x:
    case lib.last: true
    case _: false
fn isSingle(x: 1 | String) -> Bool:
  match x:
    case lib.single: true
    case _: false
live async fn main() -> Bool:
  isLast(lib.last) and not isLast(lib.End.Exclusive(-1)) and isSingle(1) and not isSingle("no") and boxed(lib.last) and boxed("other")`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { lib: constants }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('builds an endpoint inside a generic default using its earlier field', async () => {
  const declarations = `${lib}
struct Span<T> { start: T, end: End<T> = End.Inclusive(start) }`;
  const main = `import Span, End from '/pkg/lib'
const saved: Span<Int> = Span{start: -1}
live async fn main() -> Bool: saved.end == End.Inclusive(-1)`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { lib: declarations }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('reports an endless variant default at the construction that needs it', () => {
  const text = 'enum Tree { Leaf, Branch(next: Tree = Tree.Branch()) }\nconst root = Tree.Branch()';
  expect(reported(text)).toEqual(
    reportedOnce(checkerDiagnostics.endlessDefault.code, 'Tree.Branch()'),
  );
});

it('reports a runtime-only annotation argument at the supplied expression', () => {
  const text = `import End, Label from '/pkg/lib'
fn read() -> Int: 3
@Label{end: End.Exclusive(read())}
fn f(): ()`;
  expect(reported(text, { lib })).toEqual(
    reportedOnce(checkerDiagnostics.annotationNotConstant.code, 'read()'),
  );
});

it('compares a qualified constant after the same payload conversion as equality', async () => {
  const main = `import * as lib from '/pkg/lib'
fn own(x: lib.End<Int?>) -> Bool: x is lib.last
fn mixed(x: lib.End<Int?> | String) -> Bool: x is lib.last
live async fn main() -> Bool:
  own(lib.last) and mixed(lib.last) and not mixed("other") and not own(lib.End.Open)`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { lib }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('compares a wider constant with a narrow subject or a whole union', async () => {
  const constants = `${lib}
const wide: End<Int | Bool> = Inclusive(-1)
const maybe: Int? = 1`;
  const main = `import * as lib from '/pkg/lib'
fn narrow(x: lib.End<Int>) -> Bool: x is lib.wide
fn mixed(x: lib.End<Int> | lib.End<Bool>) -> Bool: x is lib.wide
fn optional(x: Int?) -> Bool: x is lib.maybe
live async fn main() -> Bool:
  narrow(lib.last) and mixed(lib.last) and not mixed(lib.End.Inclusive(true)) and optional(1) and not optional(none)`;
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { lib: constants }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('defers a qualified constant comparison until a generic union is instantiated', async () => {
  const main = `import * as limits from '/pkg/limits'
fn isOne<T>(x: T?) -> Bool: x is limits.one
live async fn main() -> Bool:
  isOne<1>(1) and isOne<Int>(1) and not isOne<1>(none) and not isOne<String>("1")`;
  const limits = 'const one: 1 = 1';
  expect(await startToEnd(testRuntime(), compiledEncoded(main, { limits }))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});
