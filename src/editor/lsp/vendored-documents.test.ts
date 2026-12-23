/**
 * A project's vendored dependencies as an editor meets them (proposal 18, Vendoring "One folder,
 * several copies"): each vendored file is the document of the module the lock lists first among the
 * copies sharing its folder, every module of every copy reads back as the file it came from, and a
 * stale lock shows in the manifest's diagnostics, not as a module that quietly goes missing.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { diagnose } from '../../compiler/compile.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { packageFolderOf } from '../../packages/hash.ts';
import {
  app,
  d,
  dependencies,
  e,
  forms,
  gitLink,
  lockedOf,
  project,
} from '../../project/packages/packages.test-kit.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { projectDocuments } from './locations.ts';
import { projectProgramLoader } from './project-loader.ts';

const mixes =
  "from '/lib/d/api' import made\nfrom '/lib/forms/form' import Form\nfn submit(f: Form) -> String: f.title\nfn g() -> String: submit(made())\n";

/** `d` and the root both at `forms` 1.7.0: two copies, one vendored folder. */
const twins = [
  {
    ...d,
    links: [
      gitLink('/lib/e', 'github.com/o/e'),
      '"/lib/forms": Source.Git(url: "github.com/o/forms", ref: "v1.7.0")',
    ],
  },
  e,
  forms('/lib/d:/lib/forms', '1.7.0', 'b'),
  forms('/lib/forms', '1.7.0', 'b'),
];

describe('a vendored file in the editor', () => {
  /** The project, its documents, and the one file the two `forms` copies share. */
  function twinned() {
    const root = project(app(mixes), twins);
    const sharedFile = join(
      root,
      packageFolderOf(lockedOf(forms('/lib/forms', '1.7.0', 'b'))),
      'form.ista',
    );
    return { root, documents: projectDocuments(root, () => new Map()), sharedFile };
  }

  it('is the module of the copy the lock lists first, where several share its folder', () => {
    const { documents, sharedFile } = twinned();
    expect(documents.moduleOf(pathToFileURL(sharedFile).href)).toBe('/lib/d:/lib/forms/form');
  });

  it("follows the lock's order as written, not the copies' names", () => {
    const { root, documents, sharedFile } = twinned();
    const lockfile = join(root, 'package-lock.ista');
    const [head, ...entries] = readFileSync(lockfile, 'utf8').split('\n    "/lib/');
    // The tools write entries sorted, so only a hand-edited lock can list `/lib/forms` first.
    const [dependency, own, copy, last] = entries;
    writeFileSync(lockfile, [head, dependency, own, last, copy].join('\n    "/lib/'));
    expect(documents.moduleOf(pathToFileURL(sharedFile).href)).toBe('/lib/forms/form');
  });

  it('is the one file every copy of that folder opens, and each module of it reads back as it', () => {
    const { documents, sharedFile } = twinned();
    const uri = pathToFileURL(sharedFile).href;
    expect(documents.uriOf('/lib/d:/lib/forms/form' as ModuleId)).toBe(uri);
    expect(documents.uriOf('/lib/forms/form' as ModuleId)).toBe(uri);
  });

  it("is a dependency's own file, the document of the module at its canonical path", () => {
    const { root, documents } = twinned();
    const api = join(root, packageFolderOf(lockedOf(d)), 'api.ista');
    expect(documents.moduleOf(pathToFileURL(api).href)).toBe('/lib/d/api');
    expect(documents.uriOf('/lib/d/api' as ModuleId)).toBe(pathToFileURL(api).href);
  });

  it('is in the program the editor builds, with no diagnostic for a project that is whole', () => {
    const root = project(app("from '/lib/d/api' import both\nfn f() -> Int: both()\n"), twins);
    const program = projectProgramLoader(root, testSideRunner)(new Map(), undefined);
    expect([...program.modules.keys()]).toEqual(
      expect.arrayContaining(['/lib/d/api', '/lib/d:/lib/forms/form']),
    );
    const codes = [...diagnose(program)].flatMap(([, { diagnostics }]) =>
      diagnostics.map((x) => x.code),
    );
    expect(codes).toEqual([]);
  });
});

describe('a stale lock in the editor', () => {
  it('is a diagnostic of the manifest, and the project has no packages beyond its own', () => {
    const root = project(app(mixes), dependencies, dependencies.slice(0, 2));
    const program = projectProgramLoader(root, testSideRunner)(new Map(), undefined);
    const reported = [...diagnose(program)].flatMap(([id, { diagnostics }]) =>
      diagnostics.map(({ message }) => [id, message] as const),
    );
    // One for each root link leading to a copy the lock lacks: `/lib/d` and `/lib/forms`.
    expect(reported.filter(([id]) => id === '/pkg/package')).toEqual([
      ['/pkg/package', expect.stringContaining('(/lib/d:/lib/forms): run `ista vendor`')],
      ['/pkg/package', expect.stringContaining('(/lib/forms): run `ista vendor`')],
    ]);
  });
});
