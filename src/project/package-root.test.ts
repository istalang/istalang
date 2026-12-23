/**
 * Where a package is on disk (proposal 18, Manifest): its root is the nearest directory holding a
 * manifest, a folder holding a manifest of its own is another package, and the root's lockfile is
 * no module. Diagnostics name files from where the toolchain runs, even below the root.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagnose } from '../compiler/compile.ts';
import { programDiagnostics } from '../compiler/program/diagnostics.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { packageRootOf } from './package-root.ts';
import { tempProject } from './project.test-kit.ts';
import { loadProject } from './project.ts';
import { findProjectSources } from './sources.ts';

const manifest = "from '/std/package' import Package\n";

describe('packageRootOf', () => {
  it('is the nearest directory at or above the start that holds a manifest', () => {
    const root = tempProject({
      'package.ista': manifest,
      'a/b/c.ista': '',
      'n/package.ista': manifest,
    });
    expect(packageRootOf(join(root, 'a', 'b'))).toBe(root);
    expect(packageRootOf(root)).toBe(root);
    expect(packageRootOf(join(root, 'n'))).toBe(join(root, 'n'));
  });

  it('is the start itself when no directory above holds a manifest', () => {
    const root = tempProject({ 'a/b.ista': '' });
    expect(packageRootOf(join(root, 'a'))).toBe(join(root, 'a'));
  });
});

describe("a package's sources", () => {
  it('are found from its root, leaving out its lockfile and every nested package', () => {
    const root = tempProject({
      'package.ista': manifest,
      'package-lock.ista': '',
      'src/a.ista': '',
      'shared/package.ista': manifest,
      'shared/b.ista': '',
      'shared/deep/c.ista': '',
    });
    const relative = (path: string) => path.slice(root.length + 1);
    expect(findProjectSources(join(root, 'src')).map(relative)).toEqual([
      'package.ista',
      'src/a.ista',
    ]);
  });

  it('import the manifest as /pkg/package, but no path names the lockfile', () => {
    const root = tempProject({
      'package.ista': manifest,
      'package-lock.ista': '',
      'main.ista': "from '/pkg/package' import * as p\nfrom '/pkg/package-lock' import * as l\n",
    });
    const { program } = loadProject(root, ['main.ista'], { sideRunner: testSideRunner });
    const [main] = [...diagnose(program).values()];
    expect(main?.diagnostics.map(({ code }) => code)).toEqual([
      programDiagnostics.unresolvedImport.code,
    ]);
  });

  it("never take a nested package's files: no path of the outer package names them", () => {
    const root = tempProject({
      'package.ista': manifest,
      'main.ista': "from '/pkg/shared/b' import * as b\nfrom './shared/deep/c' import * as c\n",
      'shared/package.ista': manifest,
      'shared/b.ista': '',
      'shared/deep/c.ista': '',
    });
    const { program, unloadable } = loadProject(root, ['main.ista', 'shared/b.ista'], {
      sideRunner: testSideRunner,
    });
    expect(unloadable).toEqual([{ path: 'shared/b.ista', reason: 'nested' }]);
    const [main] = [...diagnose(program).values()];
    expect(main?.diagnostics.map(({ code }) => code)).toEqual([
      programDiagnostics.unresolvedImport.code,
      programDiagnostics.unresolvedImport.code,
    ]);
  });

  it('are named in diagnostics from where the toolchain runs, below the root', () => {
    const root = tempProject({ 'package.ista': manifest, 'src/a.ista': 'fn f() -> Int: "x"\n' });
    const { program } = loadProject(join(root, 'src'), ['a.ista'], { sideRunner: testSideRunner });
    const labels = [...program.modules.values()].map(({ tree }) => tree.source.path);
    expect(labels).toContain('a.ista');
  });
});
