/**
 * A capture-free constant closure belongs to the body that checked it. Annotation code has
 * one entry per declaration, and a generic field default runs in its constructor's instance. What
 * annotation code may hold is a conformance test (test/conformance/05-declarations/05-annotations/).
 */
import { expect, it } from 'vitest';
import { readDefinition } from '../../../../definition/definition.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';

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
