/**
 * A host's call made inside its extern (§17.3, host-turns.ts), halfway through the segment calling
 * it, starts on a turn of its own, never inside the world's work. Which of a host's calls on one
 * instance runs when is the host's to serialize (activation.ts).
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import { lines } from '../../../compiler/parser/parse.test-kit.ts';
import { type TestRuntime, testRuntime } from '../../runtime.test-kit.ts';
import { snapshotFormat } from '../instances/snapshot/format.ts';

/** A program whose live run `x` spawns `x/1`, which pings its host once its timer is due. */
const pinging = compiledEncoded(
  lines(
    "import * as time from '/std/time'",
    "import * as runtime from '/std/runtime'",
    'extern fn ping() -> Int',
    'ista async fn child() -> Int:',
    '  await time.delay(1ms)',
    '  ping()',
    'live async fn main() -> Int: await runtime.run(runtime.id()) _main()',
    'ista async fn _main() -> Int:',
    '  spawn child()',
    '  0',
  ),
);

/** How many commits `tested`'s store took of `instance`. */
function commitsOf(tested: TestRuntime, instance: string): number {
  return tested.store.commits.filter((text) => snapshotFormat.read(text).instance === instance)
    .length;
}

describe("a host's call made inside its extern", () => {
  it('starts on a turn of its own, once the extern returned', async () => {
    const events: string[] = [];
    let inner: Promise<unknown> | undefined;
    const test: TestRuntime = testRuntime({
      externs: {
        '/pkg/main.ping()': () => {
          events.push('ping');
          inner ??= test.runtime.retry('x/1').catch((error: { reason?: string }) => {
            events.push(`inner ${error.reason ?? 'failed'}`);
          });
          events.push('extern returns');
          return 1n;
        },
      },
    });
    await test.runtime.deploy(pinging).start('x');
    test.clock.set(1n);
    const outer = await test.wake('x/1');
    await inner;
    expect(outer.state.kind).toBe('finished');
    expect(events).toEqual(['ping', 'extern returns', 'inner notPanicked']);
    expect(commitsOf(test, 'x/1')).toBe(2);
  });
});
