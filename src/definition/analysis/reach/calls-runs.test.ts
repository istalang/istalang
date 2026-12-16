/**
 * What a start may call holds of its runs (calls.ts), start by start: generated programs whose
 * starts store, call, name and let go of function values through one context's state, a stored
 * lambda capturing a value whose disposer calls the host, run in one context in a generated order;
 * every host extern an activation calls is among those its own start may call. The corpus sweep
 * runs one start a program; these carry values between starts, which only a run of several shows.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { runtimeImport } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { heldHostExterns } from '../../../compiler/lowering/synthesized/boundary/program-interface/assemble.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import type { HostExterns } from '../../../runtime/host/boundary/host-natives.ts';
import { testRuntime } from '../../../runtime/runtime.test-kit.ts';
import { calledHostExterns } from './calls.ts';

/** What a generated start does, by its kind and the function it names. */
type Action =
  | { readonly kind: 'store' | 'direct' | 'named'; readonly function: number }
  | { readonly kind: 'capture' | 'call' | 'nothing' };

const functions = [0, 1, 2];

/** Every action, each as likely, so a run lets go of a captured value about as often as it calls. */
const actions: readonly Action[] = [
  ...(['store', 'direct', 'named'] as const).flatMap((kind) =>
    functions.map((at) => ({ kind, function: at })),
  ),
  ...(['capture', 'call', 'nothing'] as const).map((kind) => ({ kind })),
];

/** One start storing what calls the host and another calling it; one capturing, one letting go. */
const examples: [boolean[], Action[], number[]][] = [
  [
    [false, true, false],
    [{ kind: 'store', function: 1 }, { kind: 'call' }],
    [0, 1],
  ],
  [
    [false, false, false],
    [{ kind: 'capture' }, { kind: 'store', function: 2 }],
    [0, 1],
  ],
];

/** A start's declaration, named `s<index>`, doing `done`. */
function startOf(done: Action, index: number): string {
  const name = `ista fn s${String(index)}()`;
  switch (done.kind) {
    case 'store':
      return `${name}: handler->value = f${String(done.function)}`;
    case 'direct':
      return `${name} -> Int: f${String(done.function)}(1)`;
    case 'named':
      return `${name} -> String?: runtime.keyOf(f${String(done.function)})`;
    case 'capture':
      return `${name}:\n  const held = new Res{n: 1}\n  handler->value = fn(x: Int) -> Int: x + held->n`;
    case 'call':
      return `${name} -> Int: handler->value(1)`;
    case 'nothing':
      return `${name} -> Int: 0`;
    default: {
      const unhandled: never = done;
      return unhandled;
    }
  }
}

/** A program with three functions, each calling the host or not, and `starts`. */
function programOf(calling: readonly boolean[], starts: readonly Action[]): string {
  return lines(
    runtimeImport,
    'extern fn record(x: Int) -> Int',
    'extern fn released(x: Int) -> Int',
    'shared struct Res { n: Int }',
    'fn dispose(self: Res): _ = released(self->n)',
    ...calling.map((calls, at) => `fn f${String(at)}(x: Int) -> Int: ${calls ? 'record(x)' : 'x'}`),
    'ista const handler = new Shared<fn(Int) -> Int>{value: f0}',
    ...starts.map(startOf),
    'live async fn main(): return',
  );
}

it('lists every host extern an activation calls under the start it calls', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(fc.boolean(), { minLength: functions.length, maxLength: functions.length }),
      fc.array(fc.constantFrom(...actions), { minLength: 2, maxLength: 4 }),
      fc.array(fc.nat(3), { minLength: 1, maxLength: 6 }),
      async (calling, starts, order) => {
        const encoded = compiledEncoded(programOf(calling, starts));
        const { definition } = encoded;
        const held = heldHostExterns(definition);
        let current: string[] = [];
        const noting = (key: string) => (x: bigint) => {
          current.push(key);
          return x;
        };
        const externs: HostExterns = {
          '/pkg/main.record(Int)': noting('/pkg/main.record(Int)'),
          '/pkg/main.released(Int)': noting('/pkg/main.released(Int)'),
        };
        const program = testRuntime({ externs }).runtime.deploy(encoded);
        for (const [at, index] of order.filter((each) => each < starts.length).entries()) {
          const key = `/pkg/main.s${String(index)}()`;
          current = [];
          // biome-ignore lint/performance/noAwaitInLoops: each activation's calls are its start's alone.
          await program.activate('context', {
            call: { id: String(at), start: key, arguments: [], create: true },
          });
          const listed = calledHostExterns(definition, key, held);
          expect(current.filter((called) => !listed.includes(called))).toEqual([]);
        }
      },
    ),
    { numRuns: 12, examples },
  );
});
