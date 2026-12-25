/**
 * `runtime.once` (spec §19.2): a workflow's named work starts the first time and is rejoined after,
 * by a program started again over the same store as by a second `once`; `runtime.run`, beside it,
 * starts its work anew each time.
 */

import { describe, expect, it } from 'vitest';
import { compiledEncoded } from '../../compiler/compile.test-kit.ts';
import { lines } from '../../compiler/parser/parse.test-kit.ts';
import type { EncodedDefinition } from '../../definition/definition.ts';
import type { HostExterns } from '../../runtime/host/boundary/host-natives.ts';
import { recordingStore, startToEnd, testRuntime } from '../../runtime/runtime.test-kit.ts';
import { memoryStore } from '../../runtime/store.ts';
import { chargeKey, countingHost, header } from './delegate.test-kit.ts';

/** A program whose `main` has `body`: a purchase charging its id through a job, or failing on it. */
function purchasing(...body: string[]): EncodedDefinition {
  return compiledEncoded(
    lines(
      ...header,
      'ista async fn purchase(id: String) -> String: (await runtime.delegate charge(id)) + "!"',
      'ista async fn refused(id: String) -> String:',
      '  const receipt = await runtime.delegate charge(id)',
      '  panic("refused after " + receipt)',
      'live async fn main() -> String:',
      ...body.map((line) => `  ${line}`),
    ),
  );
}

const once = purchasing('await runtime.once("o1") purchase("o1")');
const paid = { kind: 'finished', outcome: '"receipt for o1!"' };

describe('once', () => {
  it('gives what its work gives', async () => {
    const { host, calls } = countingHost();
    expect(await startToEnd(testRuntime({ externs: host }), once)).toEqual(paid);
    expect(calls).toEqual(new Map([['o1', 1]]));
  });

  it('gives a program started again what the work gave, starting none', async () => {
    const store = memoryStore();
    const { host, calls } = countingHost();
    for (const _ of [1, 2]) {
      const test = testRuntime({ externs: host, store: recordingStore(store) });
      // biome-ignore lint/performance/noAwaitInLoops: the second start follows the first's end.
      expect(await startToEnd(test, once)).toEqual(paid);
    }
    expect(calls).toEqual(new Map([['o1', 1]]));
  });

  it('starts its work anew at each start under run', async () => {
    const store = memoryStore();
    const { host, calls } = countingHost();
    const run = purchasing('await runtime.run("o1") purchase("o1")');
    for (const _ of [1, 2]) {
      const test = testRuntime({ externs: host, store: recordingStore(store) });
      // biome-ignore lint/performance/noAwaitInLoops: the second start follows the first's end.
      expect(await startToEnd(test, run)).toEqual(paid);
    }
    expect(calls).toEqual(new Map([['o1', 2]]));
  });

  it('rejoins work its first start left unfinished, which goes on', async () => {
    const store = memoryStore();
    const { host, charge, calls } = countingHost();
    const stopping: HostExterns = {
      [chargeKey]: async (id: string) => {
        await charge(id);
        throw new Error('the process stops');
      },
    };
    const stopped = await startToEnd(
      testRuntime({ externs: stopping, store: recordingStore(store) }),
      once,
    );
    expect(stopped).toMatchObject({ kind: 'panicked' });
    const resumed = await startToEnd(
      testRuntime({ externs: host, store: recordingStore(store) }),
      once,
    );
    expect(resumed).toEqual(paid);
    // The one job the work began ran again; a second purchase would have charged a third time.
    expect(calls).toEqual(new Map([['o1', 2]]));
  });

  it('gives a second once of the same key what the first began, whatever its work', async () => {
    const { host, calls } = countingHost();
    const twice = purchasing(
      '(await runtime.once("o1") purchase("o1")) + (await runtime.once("o1") purchase("other"))',
    );
    expect(await startToEnd(testRuntime({ externs: host }), twice)).toEqual({
      kind: 'finished',
      outcome: '"receipt for o1!receipt for o1!"',
    });
    expect(calls).toEqual(new Map([['o1', 1]]));
  });

  it('gives a once begun beside the first, before it ended, what the first gives', async () => {
    const { host, calls } = countingHost();
    const beside = purchasing(
      'const first = runtime.once("o1") purchase("o1")',
      'const second = runtime.once("o1") purchase("other")',
      '(await first) + (await second)',
    );
    expect(await startToEnd(testRuntime({ externs: host }), beside)).toEqual({
      kind: 'finished',
      outcome: '"receipt for o1!receipt for o1!"',
    });
    expect(calls).toEqual(new Map([['o1', 1]]));
  });

  it('panics again for a program started again after its work panicked, starting none', async () => {
    const store = memoryStore();
    const { host, calls } = countingHost();
    const failing = purchasing('await runtime.once("o1") refused("o1")');
    for (const _ of [1, 2]) {
      const test = testRuntime({ externs: host, store: recordingStore(store) });
      // biome-ignore lint/performance/noAwaitInLoops: the second start follows the first's end.
      expect(await startToEnd(test, failing)).toMatchObject({
        kind: 'panicked',
        message: 'refused after receipt for o1',
      });
    }
    // It rejoined the work that panicked: beginning it again would have charged twice.
    expect(calls).toEqual(new Map([['o1', 1]]));
  });
});
