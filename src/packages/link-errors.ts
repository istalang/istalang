/**
 * What can be wrong with a manifest's links once the graph is resolved (proposal 18, Resolution),
 * each at the site it is written, so the codec can place it as a diagnostic on its key's span.
 * Only cycles carry a chain: the copies the reader must follow to see the loop.
 */

import type { CopyPath, LinkKey } from './paths.ts';

/** Where a link is written: the copy whose manifest holds it, and its key there. */
export interface LinkSite {
  readonly writtenIn: CopyPath;
  readonly key: LinkKey;
}

/** What is wrong with a manifest's link, at its site. */
export type GraphError =
  | {
      readonly kind:
        | 'chainedKeyInDependency'
        | 'staleOverride'
        | 'danglingSymlink'
        | 'incompatibleSymlink';
      readonly site: LinkSite;
    }
  | {
      readonly kind: 'symlinkCycle' | 'sourceCycle';
      readonly site: LinkSite;
      readonly chain: readonly CopyPath[];
    };
