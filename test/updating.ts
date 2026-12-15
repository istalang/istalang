/**
 * Whether this run records what tests see instead of checking it: vitest's `-u`, written after the
 * files (`npx vitest run <files> -u`, since `-u <path>` reads the path as the flag's value), which
 * test/updating-setup.ts hands to every worker. The one trigger for every recorded expectation:
 * conformance markers and outcomes, goldens, snapshots.
 */

import { inject } from 'vitest';

declare module 'vitest' {
  export interface ProvidedContext {
    updating: boolean;
  }
}

/** Whether this run updates recorded expectations (the banner). */
export function updating(): boolean {
  return inject('updating');
}
