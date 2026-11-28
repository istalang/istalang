/**
 * What can be wrong with a manifest's links once the graph is resolved (proposal 18, Resolution),
 * each at the site it is written, and the problem it is in that site's manifest: a diagnostic on
 * its link's key (`linkProblemOf`), which the manifest's reading places. Only cycles carry a chain:
 * the copies the reader must follow to see the loop.
 */

import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import {
  type CopyPath,
  copyIn,
  keyAt,
  type LinkKey,
  mountsOf,
  rootCopy,
} from '../../foundation/language/names/package-paths.ts';
import type { Span } from '../../foundation/text/span.ts';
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
  return { path: linksPath(error.site.key), diagnostic: (span) => linkDiagnosticOf(error, span) };
}

/** `error`'s diagnostic at `span`, the code that writes its link. */
function linkDiagnosticOf(error: GraphError, span: Span): Diagnostic {
  const { key } = error.site;
  switch (error.kind) {
    case 'symlinkCycle':
    case 'sourceCycle':
      return packageDiagnostics[error.kind](span, key, error.chain);
    default:
      return packageDiagnostics[error.kind](span, key);
  }
}

/** The path of the root manifest's links, and of one of them. */
export function linksPath(key?: LinkKey): Problem['path'] {
  const links = { kind: 'field', name: 'links' } as const;
  return key === undefined ? [links] : [links, { kind: 'key', key }];
}

/**
 * `error` as a problem of the root's manifest: at its link where the root writes it, else at the
 * root's link leading to the dependency whose manifest does. The loader and the package manager
 * both report a graph's errors so.
 */
export function rootManifestProblemOf(error: GraphError): Problem {
  const problem = linkProblemOf(error);
  const { writtenIn } = error.site;
  const [through] = mountsOf(writtenIn);
  if (writtenIn === rootCopy || through === undefined) {
    return problem;
  }
  return {
    path: linksPath(keyAt(copyIn(rootCopy, through))),
    diagnostic: (span) =>
      packageDiagnostics.dependencyLinkProblem(span, writtenIn, problem.diagnostic(span).message),
  };
}
