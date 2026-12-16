/**
 * Committing a segment (§14, instances/commits.ts): a panicked segment never happened, so what it
 * spawned never starts and its log records never reach the host, while the call waiting on it hears
 * its panic. An instance's end leaves it once, at the commit that ends it.
 */

import { describe, expect, it } from 'vitest';
import { programRunning } from '../../../../test/main-runs.test-kit.ts';
import { compiledEncoded } from '../../../compiler/compile.test-kit.ts';
import type { LogRecord } from '../../instance-state.ts';
import { startToEnd, testRuntime } from '../../runtime.test-kit.ts';

describe('a panicked segment', () => {
  it('lets out its end alone: no spawn, no log record', async () => {
    const logs: LogRecord[] = [];
    const test = testRuntime({
      reports: { logs: (records) => logs.push(...records), panicked: () => undefined },
    });
    const text = compiledEncoded(
      programRunning(
        'Int',
        ['log.info("lost")', 'spawn child()', 'panic("stop")'].join('\n'),
        "import * as log from '/std/log'",
        'ista async fn child() -> Int: 1',
      ),
    );
    const ended = await startToEnd(test, text, { instance: 'x' });
    expect(ended).toMatchObject({ kind: 'panicked', message: expect.stringContaining('stop') });
    expect(() => test.runtime.inspect('x/1')).toThrow("The store holds no instance 'x/1'.");
    expect(logs).toEqual([]);
  });
});

describe('a commit too deep to persist', () => {
  it.each([false, true])(
    'panics, heard by the call awaiting it, and never reported to the host as unheard (crashEveryAwait: %s)',
    async (crashEveryAwait) => {
      const unheard: string[] = [];
      const test = testRuntime({
        reports: { logs: () => undefined, panicked: (instance) => unheard.push(instance) },
      });
      const text = compiledEncoded(
        programRunning(
          'Bool',
          [
            'const ended = await (spawn holds(128)).result()',
            'await runtime.commit()',
            'ended is Err(_)',
          ].join('\n'),
          'struct Tree { children: Array<Tree> }',
          'fn treeOf(wraps: Int) -> Tree:',
          '  let tree = Tree{children: []}',
          '  for _ in 0..wraps: tree = Tree{children: [tree]}',
          '  tree',
          'ista async fn holds(wraps: Int) -> Int:',
          '  const tree = treeOf(wraps)',
          '  await runtime.commit()',
          '  tree.children.length()',
        ),
      );
      expect(await startToEnd(test, text, { instance: 'x', crashEveryAwait })).toEqual({
        kind: 'finished',
        outcome: 'true',
      });
      expect(unheard).toEqual([]);
    },
  );
});
