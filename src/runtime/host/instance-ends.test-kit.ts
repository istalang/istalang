/**
 * What the tests of an instance's end share: a lease that logs its disposal, and the messages a
 * step or the host heard logged.
 */

import { runtimeImport } from '../../../test/main-runs.test-kit.ts';
import type { LogRecord } from '../instance-state.ts';
import { testRuntime } from '../runtime.test-kit.ts';

/** The messages of what a step showed. */
export const messages = ({ logs }: { readonly logs: readonly LogRecord[] }) =>
  logs.map(({ message }) => message);

/** A test runtime, and the messages its instances logged by instance, as the host hears them. */
export function heard() {
  const logged = new Map<string, string[]>();
  const test = testRuntime({
    reports: {
      logs: (records) => {
        for (const { instance, message } of records) {
          logged.set(instance, [...(logged.get(instance) ?? []), message]);
        }
      },
      panicked: () => undefined,
    },
  });
  return { test, logged };
}

export const leases = [
  "import * as log from '/std/log'",
  runtimeImport,
  'shared struct Lease { name: String }',
  'fn dispose(self: Lease): log.info("disposed " + self->name)',
];
