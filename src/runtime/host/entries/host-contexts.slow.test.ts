/**
 * One program identity for a Definition and its built module (real codegen output, debug and
 * release, loaded as `istalang/live`): a host deploys either over one store and each goes on where
 * the other left off.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { builtModule, releaseModule } from '../../../codegen/build/built-module.ts';
import { builtProgram } from '../../../live/built-program.test-kit.ts';
import { recordingStore, testRuntime } from '../../runtime.test-kit.ts';
import { call, compiled, recording } from './host-contexts.test-kit.ts';

describe('a built module', () => {
  const builds = [
    ['debug', () => builtModule(compiled.definition)],
    ['release', () => releaseModule(compiled.definition)],
  ] as const;

  it.each(builds)(
    'deployed from a %s build runs the program a Definition did',
    {
      timeout: longTestTimeout,
    },
    async (_name, build) => {
      const store = recordingStore();
      const { externs } = recording();
      const built = (await builtProgram(build())).compiled;
      const first = testRuntime({ store, externs }).runtime.deploy(built);
      expect(first.hash).toBe(
        testRuntime({ store: recordingStore() }).runtime.deploy(compiled).hash,
      );
      await first.activate('c', { call: call('a', 'ask()') });
      // A Definition deployed over the same store goes on where the built module left off.
      const second = testRuntime({ store, externs }).runtime.deploy(compiled);
      const delivered = await second.activate('c', {
        call: call('d', 'deliver(String)', ['yes'], false),
      });
      expect(delivered.answers).toContainEqual({ call: 'a', kind: 'returned', value: 'yes' });
      // And the built module goes on where a Definition's runtime left off.
      await second.activate('c2', { call: call('b', 'ask()') });
      const back = testRuntime({ store, externs }).runtime.deploy(built);
      const again = await back.activate('c2', {
        call: call('e', 'deliver(String)', ['ok'], false),
      });
      expect(again.answers).toContainEqual({ call: 'b', kind: 'returned', value: 'ok' });
    },
  );
});
