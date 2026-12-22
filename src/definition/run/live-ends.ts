/**
 * How a live start ends (§17.3), as the runtime gives it and its callers read it: a host
 * (`istalang/live`), the build's side programs (side-programs.ts), the goldens. A finished start
 * keeps the value its function returned beside the JSON its start encoded, so a caller in process
 * reads the value itself; a failure is typed (foundation/language/run-failure.ts).
 */

import type { RunFailure } from '../../foundation/language/run-failure.ts';
import type { Value } from '../values/values.ts';

export type LiveEnd =
  | {
      readonly kind: 'finished';
      readonly value: Value;
      /**
       * The outcome as the JSON a host works with, and as text; none for a start with no encoder,
       * a build's side call no codec writes, read in process by its value (tables/index.ts `start`).
       */
      readonly encoded: { readonly outcome: unknown; readonly text: string } | undefined;
    }
  | { readonly kind: 'failed'; readonly failure: RunFailure }
  /** Waiting on nothing left to come. */
  | { readonly kind: 'unsettled' };
