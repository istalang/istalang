/**
 * What lowering asks of callers' keys (§6.1), which the checker owns (rules/callers/caller-keys.ts):
 * the key a call passes a callee's `__caller`.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';

export interface CallerKeyQueries {
  /**
   * The key, spelled, of the caller a call at `site` of `module` passes, the function holding it;
   * none where nothing keys that caller.
   */
  readonly keyAt: (module: ModuleId, site: NodeOf<string>) => string | undefined;
}
