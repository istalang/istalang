/**
 * A wait on the clock that lost its race is called off (world-driving.ts): once the host's answer
 * wakes the world, the timer raced against it waits for nothing, and left standing it would keep a
 * process alive until it fires, five days for a five-day deadline.
 */

import { describe, expect, it } from 'vitest';
import { programRunning } from '../../../test/main-runs.test-kit.ts';
import { embeddedOf } from '../../codegen/build/built-module.ts';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { program } from '../../live/program.ts';
import type { Clock } from '../clock.ts';
import { compiledInProcess } from '../run/compiled/in-process.ts';

const { definition } = compiledEncoded(
  programRunning(
    'String',
    [
      'await select:',
      '  case runtime.delegate answer() as text: text',
      '  case time.delay(1h): "late"',
    ].join('\n'),
    "from '/std/time' import * as time",
    'extern live async fn answer() -> String',
  ),
);

/** A clock on which no time passes, keeping each wait asked of it and whether it was called off. */
function standingClock() {
  const waits: { readonly at: bigint; readonly cancelled: AbortSignal | undefined }[] = [];
  const clock: Clock = {
    now: () => 0n,
    until: (at, cancelled) => {
      waits.push({ at, cancelled });
      return new Promise((resolve) => {
        cancelled?.addEventListener('abort', () => resolve(), { once: true });
      });
    },
  };
  return { clock, waits };
}

describe("a wait on the clock raced against the host's answer", () => {
  it('is called off once the answer wins', async () => {
    const { clock, waits } = standingClock();
    const ended = await program(embeddedOf(definition), compiledInProcess(definition)).start({
      clock,
      externs: {
        '/pkg/main.answer()': () => new Promise((resolve) => setTimeout(() => resolve('now'), 1)),
      },
    });
    expect(ended).toMatchObject({ kind: 'finished', encoded: { text: '"now"' } });
    expect(waits.length).toBeGreaterThan(0);
    expect(waits.filter(({ cancelled }) => cancelled?.aborted !== true)).toEqual([]);
  });
});
