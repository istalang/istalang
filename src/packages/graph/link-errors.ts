/**
 * What can be wrong with a manifest's links once the graph is resolved (proposal 18, Resolution),
 * each at the site it is written, and the problem it is in that site's manifest: a diagnostic on
 * its link's key (`linkProblemOf`), which the manifest's reading places. Only cycles carry a chain:
 * the copies the reader must follow to see the loop.
 */

import type { CopyPath, LinkKey } from '../../foundation/language/names/package-paths.ts';
import type { Problem } from '../schema/data-decoding.ts';
import { packageDiagnostics } from '../schema/diagnostics.ts';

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
        | 'incompatibleSymlink'
        | 'pathOutsideRepository';
      readonly site: LinkSite;
    }
  | {
      readonly kind: 'symlinkCycle' | 'sourceCycle';
      readonly site: LinkSite;
      readonly chain: readonly CopyPath[];
    };

/** `error` as a problem of the manifest of `error.site.writtenIn`, at its link's key. */
export function linkProblemOf(error: GraphError): Problem {
  const { key } = error.site;
  const path = [
    { kind: 'field', name: 'links' },
    { kind: 'key', key },
  ] as const;
  switch (error.kind) {
    case 'symlinkCycle':
    case 'sourceCycle': {
      const report = packageDiagnostics[error.kind];
      return { path, diagnostic: (span) => report(span, key, error.chain) };
    }
    default: {
      const report = packageDiagnostics[error.kind];
      return { path, diagnostic: (span) => report(span, key) };
    }
  }
}
