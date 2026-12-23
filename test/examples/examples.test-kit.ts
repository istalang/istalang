/**
 * What holds of every example project (examples/): it checks with no error and every test module of
 * its passes under `ista test`, each run in its package as its author runs it (a project of several
 * packages, such as hosted-app, checks and tests each package where it stands), one module a test so
 * that no test compiles a whole project's suites, each project holding one at least: they show the
 * language as it stands, so a change to it that breaks one fails here rather than leaving the
 * example to rot. A test module declaring no suite only helps those importing it (§18), so it is run
 * through them. The examples' TypeScript is the root `typecheck`'s (examples/tsconfig.json).
 *
 * Each package is loaded and checked once, and its test modules compile from those checks.
 */

import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exampleFolders } from '../../examples/examples.ts';
import { istaWith } from '../../src/cli/cli.test-kit.ts';
import { loadedSideRunner } from '../../src/cli/compile-entry.ts';
import { checkerOf, diagnose, suitesOf } from '../../src/compiler/compile.ts';
import { projectModuleId } from '../../src/compiler/program/module-ids.ts';
import { isError } from '../../src/foundation/diagnostics/diagnostic.ts';
import { renderDiagnostics } from '../../src/foundation/diagnostics/render.ts';
import { sourceExtension } from '../../src/foundation/language/names/source-files.ts';
import { testModuleSuffix } from '../../src/foundation/language/well-known/testing.ts';
import { memo } from '../../src/foundation/structures/memo/index.ts';
import { holdsManifestIn } from '../../src/project/package-root.ts';
import { loadProjectAfter, type Project } from '../../src/project/project.ts';
import { diskFiles } from '../../src/project/project-files.ts';
import { findProjectSources, findSources } from '../../src/project/sources.ts';
import { longTestTimeout } from '../timeouts.ts';

const examples = fileURLToPath(new URL('../../examples/', import.meta.url));

/** The example projects, as their hosting serves them. */
export const exampleProjects = exampleFolders(examples);

/** A test module of an example, and the package folder `ista test` runs it in. */
interface ExampleSuite {
  readonly folder: string;
  readonly module: string;
}

/**
 * The folders of example project `name`'s packages, as `ista check` and `ista test` run in them: the
 * example itself when it has a manifest, else each folder of it, or of one of its folders, that has
 * one (hosted-app's `ista/<package>`).
 */
function packagesOf(name: string): readonly string[] {
  const root = `${examples}${name}`;
  const holdsManifest = holdsManifestIn(diskFiles);
  const foldersIn = (folder: string) =>
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(folder, entry.name));
  return holdsManifest(root)
    ? [root]
    : foldersIn(root).flatMap((folder) =>
        holdsManifest(folder) ? [folder] : foldersIn(folder).filter(holdsManifest),
      );
}

const sideRunner = await loadedSideRunner();
const loaded = new Map<string, Project>();

/**
 * The example package in `folder` as `ista check` run in it loads it, its checks starting from the
 * package's loaded before it: the std and the packages they share are checked once.
 */
function examplePackage(folder: string): Project {
  return memo(loaded, folder, () =>
    loadProjectAfter([...loaded.values()].at(-1)?.program, folder, findProjectSources(folder), {
      sideRunner,
    }),
  );
}

/** The test modules of example project `name` declaring a suite, each in its package. */
function suiteModulesOf(name: string): readonly ExampleSuite[] {
  return packagesOf(name).flatMap((folder) => {
    const { program } = examplePackage(folder);
    const checker = checkerOf(program);
    const declaring = new Set(
      suitesOf(program, checker).map(({ declaration }) => checker.moduleOf(declaration)),
    );
    return findSources(folder, testModuleSuffix)
      .map((file) => relative(folder, file))
      .filter((module) => declaring.has(projectModuleId(module.slice(0, -sourceExtension.length))))
      .map((module) => ({ folder, module }));
  });
}

/** What the example package in `folder` couldn't load, and the errors it reports. */
function checked(folder: string) {
  const { program, unloadable } = examplePackage(folder);
  return { unloadable, errors: renderDiagnostics(diagnose(program), isError) };
}

const clean = { unloadable: [], errors: [] };

/** Registers what holds of the example project `name` (the banner). */
export function checksExample(name: string): void {
  describe(`the example ${name}`, () => {
    it.each(packagesOf(name).map((folder) => relative(examples, folder)))(
      '%s checks with no error',
      { timeout: longTestTimeout },
      (folder) => {
        expect(checked(join(examples, folder))).toEqual(clean);
      },
    );

    it('holds suites', () => {
      expect(suiteModulesOf(name)).not.toEqual([]);
    });

    it.each(suiteModulesOf(name))(
      'passes $module',
      {
        timeout: longTestTimeout,
      },
      async ({ folder, module }) => {
        const { code, err } = await istaWith(
          { localRepositories: true, snapshot: examplePackage(folder).program },
          folder,
          'test',
          module,
        );
        expect({ code, err }).toEqual({ code: 0, err: '' });
      },
    );
  });
}
