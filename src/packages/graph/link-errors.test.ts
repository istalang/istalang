/**
 * A link problem is reported at the manifest that writes it (§13.2): the root's own at its key, a
 * dependency's at the root's link leading to that dependency, as a dependency's link problem.
 */

import { describe, expect, it } from 'vitest';
import { copyAt, rootCopy } from '../../foundation/language/names/package-paths.ts';
import { packageDiagnostics } from '../schema/diagnostics.ts';
import { type GraphError, rootManifestProblemOf } from './link-errors.ts';
import { key } from './packages.test-kit.ts';

const span = { start: 0, end: 0 };

describe('a graph error as a problem of the root manifest', () => {
  it('is the link problem itself where the root writes the link', () => {
    const error: GraphError = {
      kind: 'danglingSymlink',
      site: { writtenIn: rootCopy, key: key('/lib/a') },
    };
    expect(rootManifestProblemOf(error).diagnostic(span).code).toBe(
      packageDiagnostics.danglingSymlink.code,
    );
  });

  it("is a dependency's link problem, at the root's link to the dependency, where a dependency writes it", () => {
    const error: GraphError = {
      kind: 'danglingSymlink',
      site: { writtenIn: copyAt(key('/lib/a')), key: key('/lib/b') },
    };
    const problem = rootManifestProblemOf(error);
    expect(problem.diagnostic(span).code).toBe(packageDiagnostics.dependencyLinkProblem.code);
    expect(problem.path).toEqual([
      { kind: 'field', name: 'links' },
      { kind: 'key', key: key('/lib/a') },
    ]);
  });
});
