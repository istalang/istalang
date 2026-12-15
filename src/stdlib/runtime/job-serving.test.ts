/**
 * The loop serving delegated jobs (spec §14, proposal 8 Rule 8) serves an instance again once a
 * retry runs it after a panic, which ended the loop serving it, and serves what that retry spawns:
 * each in the activation of its own that a host makes next (runtime/host/entries/activation.ts).
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import { testRuntime } from '../../runtime/runtime.test-kit.ts';
import { countingHost, header } from './delegate.test-kit.ts';

describe('the loop serving jobs', () => {
  it('serves a context retried after it panicked, and what its retry spawns', async () => {
    const { host, calls } = countingHost();
    let ready = false;
    const test = testRuntime({ externs: { ...host, '/pkg/main.ready()': () => ready } });
    const program = test.runtime.deploy(
      compiledEncoded(
        lines(
          ...header,
          'extern fn ready() -> Bool',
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
          'live async fn main(): return',
        ),
      ),
    );
    const work = { id: 'w', start: '/pkg/main.work()', create: true };
    const failed = await program.activate('o1', { call: work });
    expect(failed.answers).toEqual([
      expect.objectContaining({ call: 'w', kind: 'panicked', message: 'not ready' }),
    ]);
    ready = true;
    const retried = await test.runtime.retry('o1');
    expect(retried.spawned).toEqual(['o1/1']);
    await program.activate('o1');
    expect((await program.activate('o1/1')).ended).toEqual(['o1/1']);
    const read = { id: 'r', start: '/pkg/main.worked()' };
    expect((await program.activate('o1', { call: read })).answers).toEqual([
      { call: 'r', kind: 'returned', value: 'receipt for o1, receipt for child' },
    ]);
    expect(calls).toEqual(
      new Map([
        ['o1', 1],
        ['child', 1],
      ]),
    );
  });
});
