/**
 * The host externs a Definition holds: what any of its starts may call of the host, which the
 * program's interface lists once (spec §17.3), so a host diffs an app's reach per release.
 */

import type { Definition } from '../tables/index.ts';

/** The keys of the host's externs `definition` holds. */
export function heldHostExterns(definition: Definition): ReadonlySet<string> {
  return new Set(
    definition.functions.flatMap((entry) =>
      entry.kind === 'extern' && entry.host !== undefined ? [entry.key] : [],
    ),
  );
}
