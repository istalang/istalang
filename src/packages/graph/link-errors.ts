/**
 * What can be wrong with a manifest's links once the graph is resolved (proposal 18, Resolution),
 * each at the site it is written, and the problem it is in that site's manifest: a diagnostic on
 * its link's key (`linkProblemOf`), which the manifest's reading places. Only cycles carry a chain:
 * the copies the reader must follow to see the loop.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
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
  const path = [
    { kind: 'field', name: 'links' },
    { kind: 'key', key: error.site.key },
  ] as const;
  return { path, diagnostic: (span) => linkDiagnosticOf(error, span) };
}

/**
 * `error`'s diagnostic at `where`: a span in its manifest, or the link site itself where no
 * manifest's text is at hand, as the package manager reports what it resolved.
 */
export function linkDiagnosticOf<Where>(error: GraphError, where: Where): Diagnostic<Where> {
  const { key } = error.site;
  switch (error.kind) {
    case 'symlinkCycle':
    case 'sourceCycle':
      return packageDiagnostics[error.kind](where, key, error.chain);
    default:
      return packageDiagnostics[error.kind](where, key);
  }
}
