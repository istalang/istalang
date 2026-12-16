/**
 * `runtime.keyOf` (§19.2) reads a function value's start key off the value: a top-level function's
 * and a top-level constant's lambda's, kept through a field of a wider function type, a generic
 * instance's it names (a start of the build so, §17.3), and none for a function no key names: one
 * capturing a value, a local lambda, a function no host may start.
 */

import { expect, it } from 'vitest';
import { programGives, runtimeImport } from '../../../test/main-runs.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';

it('gives the start key of a function value, and none where no start is it', async () => {
  const program = lines(
    runtimeImport,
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
  );
  expect(await programGives(program)).toEqual([
    '/pkg/main.inc(Int)',
    '/pkg/main.same(Int)',
    '/pkg/main.top(Int)',
    '/pkg/main.inc(Int)',
    '/pkg/main.top(Int)',
    null,
    null,
    '/pkg/main.generic<Int>(Int)',
    '/pkg/main.typed(Int)',
  ]);
});

it("gives ista code a live function's key, and none for a value that is no function", async () => {
  const program = lines(
    runtimeImport,
    'live async fn form(n: Int) -> Int: n',
    'struct Wire { run: live async fn(Int) -> Int }',
    'ista fn keys(wire: Wire) -> Array<String?>: [runtime.keyOf(wire.run), runtime.keyOf(3)]',
    'live async fn main() -> Array<String?>:',
    '  const rt = await runtime.Runtime.open(runtime.hostStore())',
    '  match await rt.call("c") keys(Wire{run: form}):',
    '    case Ok(keys): keys',
    '    case Err(_): []',
  );
  expect(await programGives(program)).toEqual(['/pkg/main.form(Int)', null]);
});
