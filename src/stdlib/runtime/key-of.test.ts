/**
 * `runtime.keyOf` (§19.2) reads a function value's start key off the value: a top-level function's
 * and a top-level constant's lambda's, kept through a field of a wider function type, and none for a
 * function no key names: one capturing a value, a local lambda, a function no host may start.
 */

import { expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import { startToEnd, testRuntime } from '../../runtime/runtime.test-kit.ts';

it('gives the start key of a function value, and none where no start is it', async () => {
  const program = compiledEncoded(
    lines(
      "import * as runtime from '/std/runtime'",
      'struct Wire { run: fn(Int) -> Int?, also: fn(Int) -> Int }',
      'fn inc(n: Int) -> Int: n + 1',
      'fn same(n: Int) -> Int: n + 1',
      'fn generic<T>(t: T) -> T: t',
      'const top = fn(n: Int) -> Int: n * 2',
      'const typed: live async fn(Int) -> Int = fn(n): n',
      'const wired = Wire{run: inc, also: top}',
      'live async fn main() -> Array<String?>:',
      '  const k = 3',
      '  const capturing = fn(n: Int) -> Int: n + k',
      '  const local = fn(n: Int) -> Int: n',
      '  [',
      '    runtime.keyOf(inc), runtime.keyOf(same), runtime.keyOf(top), runtime.keyOf(wired.run)',
      '    runtime.keyOf(wired.also), runtime.keyOf(capturing), runtime.keyOf(local)',
      '    runtime.keyOf(generic<Int>), runtime.keyOf(typed)',
      '  ]',
    ),
  );
  const ended = await startToEnd(testRuntime(), program);
  expect(ended).toEqual({ kind: 'finished', outcome: expect.any(String) });
  const keys = ended.kind === 'finished' ? JSON.parse(ended.outcome) : undefined;
  expect(keys).toEqual([
    '/pkg/main.inc(Int)',
    '/pkg/main.same(Int)',
    '/pkg/main.top(Int)',
    '/pkg/main.inc(Int)',
    '/pkg/main.top(Int)',
    null,
    null,
    null,
    '/pkg/main.typed(Int)',
  ]);
});

it("gives ista code a live function's key, and none for a value that is no function", async () => {
  const program = compiledEncoded(
    lines(
      "import * as runtime from '/std/runtime'",
      'live async fn form(n: Int) -> Int: n',
      'struct Wire { run: live async fn(Int) -> Int }',
      'ista fn keys(wire: Wire) -> Array<String?>: [runtime.keyOf(wire.run), runtime.keyOf(3)]',
      'live async fn main() -> Array<String?>:',
      '  const rt = await runtime.Runtime.open(runtime.hostStore())',
      '  match await rt.call("c") keys(Wire{run: form}):',
      '    case Ok(keys): keys',
      '    case Err(_): []',
    ),
  );
  const ended = await startToEnd(testRuntime(), program);
  expect(ended).toEqual({ kind: 'finished', outcome: expect.any(String) });
  const keys = ended.kind === 'finished' ? JSON.parse(ended.outcome) : undefined;
  expect(keys).toEqual(['/pkg/main.form(Int)', null]);
});
