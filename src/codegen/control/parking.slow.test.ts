/**
 * A function awaiting hundreds of calls in one expression runs (B400): its every park saving each
 * of its thousands of registers made V8's arm64 baseline compiler abort the process.
 */

import { expect, it } from 'vitest';
import { programRunning } from '../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../test/timeouts.ts';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { startToEnd, testRuntime } from '../../runtime/runtime.test-kit.ts';

const calls = 600;

it(
  `runs a function awaiting ${String(calls)} calls in one expression`,
  async () => {
    const numbers = Array.from({ length: calls }, (_, at) => at);
    const program = programRunning(
      'Int',
      `{ const all = [${numbers.map((at) => `await value${String(at)}()`).join(', ')}]; all.length() }`,
      ...numbers.map((at) => `ista async fn value${String(at)}() -> Int: ${String(at)}`),
    );
    expect(await startToEnd(testRuntime(), compiledEncoded(program))).toEqual({
      kind: 'finished',
      outcome: String(calls),
    });
  },
  longTestTimeout,
);
