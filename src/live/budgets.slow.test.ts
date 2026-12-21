/**
 * Budgets through `istalang/live`'s start options (§14, *Budgets*), on a built module, debug and
 * release: the same program under the same fuel ends the same way in both, a step is a stretch
 * between two waits (so a budget refills at every wait), and `repeat` of a large count spends
 * fuel for the string it makes, not only for its few appends.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../test/timeouts.ts';
import { builtModule, releaseModule } from '../codegen/build/built-module.ts';
import { compiledEncoded } from '../compiler/compile.test-kit.ts';
import { builtProgram } from './built-program.test-kit.ts';
import type { LiveStart } from './program.ts';

const { definition } = compiledEncoded(
  [
    "from '/std/strings' import * as strings",
    'extern live async fn pause(n: Int) -> Int',
    'live async fn waiting(rounds: Int, loops: Int) -> Int:',
    '  let total = 0',
    '  for _ in 0..rounds:',
    '    let n = 0',
    '    while n < loops:',
    '      n += 1',
    '    total += await pause(n)',
    '  total',
    'live async fn repeated(count: Int) -> Int:',
    '  strings.repeat("x", count).utf16Length()',
    'live async fn main(): return',
    '',
  ].join('\n'),
);

const externs = { '/pkg/main.pause(Int)': (n: bigint) => Promise.resolve(n) };

const builds = [
  ['debug', () => builtModule(definition)],
  ['release', () => releaseModule(definition)],
] as const;

describe.each(builds)('a %s build started with a budget', (_name, build) => {
  /** How `function` ends with `args` under `budget`: its outcome text, or the panic's message. */
  async function ended(
    function_: string,
    args: readonly unknown[],
    budget?: LiveStart['budget'],
  ): Promise<string> {
    const program = await builtProgram(build());
    const end = await program.start({
      function: function_,
      arguments: args,
      externs,
      ...(budget === undefined ? {} : { budget }),
    });
    if (end.kind === 'finished') {
      return end.encoded?.text ?? 'unencoded';
    }
    if (end.kind === 'unsettled') {
      return end.kind;
    }
    return end.failure.kind === 'panicked' ? end.failure.message : end.failure.kind;
  }

  it('refills its fuel at every wait: a stretch is the step, not the run', {
    timeout: longTestTimeout,
  }, async () => {
    const waiting = '/pkg/main.waiting(Int, Int)';
    expect(await ended(waiting, [5, 400], { fuel: 1000 })).toBe('2000');
    expect(await ended(waiting, [5, 400], { fuel: 300 })).toBe('outOfFuel');
    expect(await ended(waiting, [5, 400])).toBe('2000');
  });

  it('exhausts fuel in a repeat of a large count, though it appends only a few times', {
    timeout: longTestTimeout,
  }, async () => {
    const repeated = '/pkg/main.repeated(Int)';
    expect(await ended(repeated, [1000], { fuel: 100_000 })).toBe('1000');
    expect(await ended(repeated, [5_000_000], { fuel: 100_000 })).toBe('outOfFuel');
  });
});
