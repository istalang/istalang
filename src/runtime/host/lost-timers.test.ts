/**
 * A timer a `select` branch lost (§15.2, §16): released, it no longer keeps its instance waiting, so
 * the time a host is told to wake the instance at is the earliest timer still waited on, and a wake
 * past the lost one's time doesn't leave the instance asking to be woken at it again.
 */

import { describe, expect, it } from 'vitest';
import { programRunning } from '../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { testRuntime } from '../runtime.test-kit.ts';

const day = 86_400_000n;

/** `test/1` waits in a select its 1ms delay wins over a 2-day timer, then for 5 days more. */
const encoded = compiledEncoded(
  programRunning(
    'Int',
    ['_ = spawn waiting()', '1'].join('\n'),
    "import * as time from '/std/time'",
    'ista async fn waiting() -> Int:',
    '  const won: Int? = await select:',
    '    case time.delay(1ms): 1',
    '    case time.at(time.now() + 2d): none',
    '  await time.delay(5d)',
    '  won ?? 0',
  ),
);

describe("a select's lost timer", () => {
  it('no longer names when its instance waits until, before or past its time', async () => {
    const test = testRuntime();
    await test.runtime.deploy(encoded).start('test');
    expect(test.runtime.inspect('test/1').state).toMatchObject({ kind: 'waiting', until: 1n });

    test.clock.set(1n);
    expect((await test.wake('test/1')).state).toMatchObject({ until: 1n + 5n * day });

    test.clock.set(3n * day);
    expect((await test.wake('test/1')).state).toMatchObject({ until: 1n + 5n * day });

    test.clock.set(1n + 5n * day);
    expect((await test.wake('test/1')).state).toMatchObject({ kind: 'finished', outcome: 1n });
  });
});
