/**
 * The loop serving delegated jobs (spec §14, proposal 8 Rule 8) serves an instance again once a
 * retry runs it after a panic, which ended the loop serving it, and serves what that retry spawns.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import { startToEnd, testRuntime } from '../../runtime/runtime.test-kit.ts';
import { countingHost, header } from './delegate.test-kit.ts';

describe('the loop serving jobs', () => {
  it('serves a context retried after it panicked, and what its retry spawns', async () => {
    const { host, calls } = countingHost();
    let ready = false;
    const test = testRuntime({
      externs: {
        ...host,
        '/pkg/main.ready()': () => ready,
        '/pkg/main.retried()': async () => {
          ready = true;
          await test.runtime.retry('o1');
          return null;
        },
      },
    });
    const program = compiledEncoded(
      lines(
        ...header,
        "import * as time from '/std/time'",
        'extern fn ready() -> Bool',
        'extern live async fn retried()',
        'ista const done = Slot.create<String>()',
        'ista async fn charging() -> String: await runtime.delegate charge("child")',
        'ista async fn work() -> String:',
        '  if not ready():',
        '    panic("not ready")',
        '  const child = spawn charging()',
        '  const own = await runtime.delegate charge("o1")',
        '  const message = match await child.result():',
        '    case Ok(theirs): own + ", " + theirs',
        '    case Err(error): error.message',
        '  const offer = done.put(message)',
        '  drop offer',
        '  "worked"',
        'ista async fn worked() -> String: await done.read()',
        'live async fn main() -> String:',
        '  const rt = await runtime.Runtime.open(runtime.hostStore())',
        '  _ = await rt.call("o1") work()',
        '  await time.delay(10ms)',
        '  await retried()',
        '  match await rt.call("o1") worked():',
        '    case Ok(v): v',
        '    case Err(e): e.message',
      ),
    );
    expect(await startToEnd(test, program)).toEqual({
      kind: 'finished',
      outcome: '"receipt for o1, receipt for child"',
    });
    expect(calls).toEqual(
      new Map([
        ['o1', 1],
        ['child', 1],
      ]),
    );
  });
});
