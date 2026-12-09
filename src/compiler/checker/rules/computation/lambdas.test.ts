/**
 * A capture-free constant closure belongs to the body that checked it. Annotation code has
 * one entry per declaration, and a generic field default runs in its constructor's instance.
 */
import { expect, it } from 'vitest';
import { readDefinition } from '../../../../definition/definition.ts';
import { reportedOnce } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

it('invokes closures from distinct generic defaults and persists annotation closures', async () => {
  const main = `enum Action<T: Addable> { Run(cb: fn(T) -> T = fn(x): x + x) }
struct Box<T: Addable> { action: Action<T> = Run() }
struct Tag { action: Action<Int> }
const number: Action<Int> = Run()
const fraction: Box<Float> = Box{}
const alias: Action<Int> = Run(fn(x): x * 2)
fn apply<T: Addable>(action: Action<T>, input: T) -> T:
  match action:
    case Run(f): f(input)
@Tag{action: Run(fn(x): x + 1)}
fn inside() -> Int: 1
live async fn main() -> Bool:
  @Tag{action: alias}
  fn outside() -> Int: 2
  apply(number, 3) == 6 and apply(fraction.action, 1.25) == 2.5 and inside() + outside() == 3`;
  const encoded = readDefinition(compiledEncoded(main).bytes);
  const tags = encoded.definition.functions
    .filter(
      (entry) =>
        entry.name?.endsWith('.inside') === true || entry.name?.endsWith('.outside') === true,
    )
    .flatMap((entry) => entry.annotations);
  const closure = expect.objectContaining({ kind: 'closure', captures: [] });
  expect(tags).toEqual(
    Array.from({ length: 2 }, () =>
      expect.objectContaining({
        kind: 'struct',
        fields: [expect.objectContaining({ kind: 'variant', fields: [closure] })],
      }),
    ),
  );
  expect(await startToEnd(testRuntime(), encoded)).toEqual({ kind: 'finished', outcome: 'true' });
});

it.each([
  '@Tag{cb: fn(): value<T>()}\nfn f<T>(): ()',
  'struct S<T> { field: Int @Tag{cb: fn(): value<T>()} }',
])('refuses a hidden type dependency in %s', (declaration) => {
  const main = `struct Tag { cb: fn() -> Int }
fn value<V>() -> Int: { const v: V? = none; 3 }
${declaration}`;
  expect(reported(main)).toEqual(
    reportedOnce(checkerDiagnostics.annotationOfInstances.code, '@Tag{cb: fn(): value<T>()}'),
  );
});

it('rejects a type test of the function parameter inside persisted annotation code', () => {
  const main = `struct Flag { test: fn() -> Bool }
@Flag{test: fn(): 1 is T}
fn f<T>(): ()`;
  expect(reported(main)).toEqual(
    reportedOnce(checkerDiagnostics.annotationOfInstances.code, '@Flag{test: fn(): 1 is T}'),
  );
});

it('refuses a local annotation closure capturing a function parameter', () => {
  const main = `struct Tag { cb: fn() -> Int }
fn outer(n: Int) -> Int:
  @Tag{cb: fn(): n}
  fn local() -> Int: 9
  local()`;
  expect(reported(main)).toEqual(
    reportedOnce(checkerDiagnostics.annotationNotConstant.code, 'fn(): n'),
  );
});

it('refuses a default lambda closing over an earlier field', () => {
  const text = `struct Count { n: Int, read: fn() -> Int = fn(): n }
const counter = Count{n: 7}`;
  expect(reported(text)).toEqual(reportedOnce(checkerDiagnostics.notConstant.code, 'Count{n: 7}'));
});
