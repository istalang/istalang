/**
 * A project's dependencies as the loader serves them (proposal 18, Identity, Resolution, Internal
 * modules, Lockfile), over hand-made `vendor/` folders and lockfiles: each dependency's modules
 * are named by the copy the root sees them at, its own imports resolve through its own manifest,
 * two copies of one package are two packages until a symlink makes them one, a `_` module stays its
 * package's, and a lock or `vendor/` unlike the manifests is reported, not guessed past.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagnose } from '../../compiler/compile.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { textOf } from '../../foundation/text/span.ts';
import { packageFolderOf } from '../../packages/hash.ts';
import { packageDiagnostics } from '../../packages/schema/diagnostics.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { moduleIdOfFile } from '../file-loader.ts';
import { rootManifest } from '../package-root.ts';
import { tempProject } from '../project.test-kit.ts';
import { loadProject } from '../project.ts';
import { packageLayoutOf } from './layout-reading.ts';
import {
  app,
  d,
  dependencies,
  e,
  forms,
  gitLink,
  lockedOf,
  messagesOf,
  project,
  projectCodesOf,
} from './packages.test-kit.ts';

describe('a dependency', () => {
  it('is named by the copy the root sees it at, and resolves its own imports through its manifest', () => {
    const root = project(
      app("from '/lib/d/api' import both\nfn f() -> Int: both()\n"),
      dependencies,
    );
    const { program } = loadProject(root, [join(root, 'main.ista')], {
      sideRunner: testSideRunner,
    });
    expect([...program.modules.keys()]).toEqual(
      expect.arrayContaining([
        '/lib/d/api',
        '/lib/d/util',
        '/lib/d:/lib/e/deep',
        '/lib/d:/lib/forms/form',
      ]),
    );
    expect(projectCodesOf(root)).toEqual([]);
  });

  it("can't be reached through another package's mounts: only the root's own are importable", () => {
    const root = project(app("from '/lib/d:/lib/e/deep' import deep\n"), dependencies);
    expect(projectCodesOf(root).length).toBeGreaterThan(0);
    const reached = project(app("from '/lib/e/deep' import deep\n"), dependencies);
    expect(projectCodesOf(reached).length).toBeGreaterThan(0);
  });
});

describe('two copies of one package', () => {
  const takes =
    "from '/lib/d/api' import made\nfrom '/lib/forms/form' import Form\nfn submit(f: Form) -> String: f.title\nfn g() -> String: submit(made())\n";

  it('are two packages, and a mismatch names both paths with name and version', () => {
    const root = project(app(takes), dependencies);
    const messages = messagesOf(root);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('/lib/forms/form.Form (github.com/o/forms 1.7.0)');
    expect(messages[0]).toContain('/lib/d:/lib/forms/form.Form (github.com/o/forms 1.4.2)');
  });

  it('are one copy once a symlink shares them', () => {
    const shared = app(takes, '"/lib/d:/lib/forms": Source.Symlink(path: "/lib/forms")');
    const locked = dependencies.filter(({ copy }) => copy !== '/lib/d:/lib/forms');
    const root = project(shared, locked);
    expect(projectCodesOf(root)).toEqual([]);
  });

  it('share a vendored folder by content, and a file there is the copy the lock lists first', () => {
    const twins = [
      {
        ...d,
        links: [
          gitLink('/lib/e', 'github.com/o/e'),
          gitLink('/lib/forms', 'github.com/o/forms', 'v1.7.0'),
        ],
      },
      e,
      forms('/lib/d:/lib/forms', '1.7.0', 'b'),
      forms('/lib/forms', '1.7.0', 'b'),
    ];
    const root = project(app(takes), twins);
    const folder = join(root, packageFolderOf(lockedOf(forms('/lib/forms', '1.7.0', 'b'))));
    const place = { root, cwd: root, packages: packageLayoutOf(root) };
    expect(moduleIdOfFile(join(folder, 'form.ista'), place)).toBe('/lib/d:/lib/forms/form');
  });
});

describe('an internal module', () => {
  it("is its package's: refused to the root and the root's tests, while a re-export publishes", () => {
    const root = project(
      {
        ...app("from '/lib/d/api' import inner\nfn f() -> Int: inner()\n"),
        files: {
          'main.ista': "from '/lib/d/api' import inner\nfn f() -> Int: inner()\n",
          'direct.ista': "from '/lib/d/_impl' import inner\n",
          'direct.test.ista': "from '/lib/d/_impl' import inner\n",
        },
      },
      dependencies,
    );
    const { program } = loadProject(
      root,
      ['main.ista', 'direct.ista', 'direct.test.ista'].map((file) => join(root, file)),
      { sideRunner: testSideRunner },
    );
    const internal = (id: string) =>
      diagnose(program)
        .get(id as ModuleId)
        ?.diagnostics.filter(({ code }) => code === 4027).length;
    expect(internal('/pkg/main')).toBe(0);
    expect(internal('/pkg/direct')).toBe(1);
    expect(internal('/pkg/direct.test')).toBe(1);
  });

  it("keeps a library's private names from a dependent's tests", () => {
    const root = project(
      {
        ...app(''),
        files: {
          'main.ista': '',
          'api.test.ista': "from '/lib/d/api' import * as api\nfn f() -> Int: api._secret()\n",
        },
      },
      dependencies,
    );
    const { program } = loadProject(root, [join(root, 'api.test.ista')], {
      sideRunner: testSideRunner,
    });
    expect(diagnose(program).get('/pkg/api.test' as ModuleId)?.diagnostics.length).toBeGreaterThan(
      0,
    );
  });

  it("of the std is refused to a user's import, and the std's own accepted", () => {
    const root = tempProject({ 'main.ista': "from '/std/_endings' import resultOfEnding\n" });
    const { program } = loadProject(root, [join(root, 'main.ista')], {
      sideRunner: testSideRunner,
    });
    const reported = [...diagnose(program)].flatMap(([id, { diagnostics }]) =>
      diagnostics.map(({ code }) => [id, code]),
    );
    expect(reported).toEqual([['/pkg/main', 4027]]);
  });
});

/** A span on the root's link to `/lib/forms`, which starts at its key. */
const formsLinkKey = /^"\/lib\/forms"/u;

describe('the lock', () => {
  it("that doesn't match the manifests is reported at the root's links, to run `ista vendor`", () => {
    const root = project(
      app(''),
      dependencies,
      dependencies.filter(({ copy }) => copy !== '/lib/d:/lib/e'),
    );
    const messages = messagesOf(root);
    expect(messages).toEqual([expect.stringContaining('run `ista vendor`')]);
    expect(messages[0]).toContain('/lib/d:/lib/e');
  });

  it('that pins a copy vendor/ lacks is stale too', () => {
    const root = project(
      app(''),
      dependencies.filter(({ copy }) => copy !== '/lib/d:/lib/e'),
      dependencies,
    );
    expect(messagesOf(root)).toEqual([expect.stringContaining('run `ista vendor`')]);
  });

  it('that is stale is reported at the root link leading to the stale copy', () => {
    const root = project(
      app(''),
      dependencies,
      dependencies.filter(({ copy }) => copy !== '/lib/forms'),
    );
    const { program } = loadProject(root, [join(root, 'main.ista')], {
      sideRunner: testSideRunner,
    });
    const manifest = diagnose(program).get(rootManifest);
    const stale = manifest?.diagnostics.find(
      ({ code }) => code === packageDiagnostics.staleLock.code,
    );
    expect(manifest && stale && textOf(manifest.source, stale.span)).toMatch(formsLinkKey);
  });

  it("reports a dependency whose manifest doesn't read at the root link to it, not as stale", () => {
    const root = project(app(''), dependencies);
    const folder = join(root, packageFolderOf(lockedOf(d)));
    writeFileSync(
      join(folder, 'package.ista'),
      readFileSync(join(folder, 'package.ista'), 'utf8').replace('ista: "*"', 'ista: "^99"'),
    );
    const messages = messagesOf(root);
    expect(messages).toEqual([expect.stringContaining('The manifest of /lib/d:')]);
    expect(messages[0]).not.toContain('ista vendor');
  });

  it("reports a dependency's broken link at the root's link to it", () => {
    const broken = {
      ...d,
      links: [...(d.links ?? []), '"/lib/e:/lib/x": Source.Symlink(path: "/lib/e")'],
    };
    const root = project(app(''), [broken, ...dependencies.slice(1)]);
    const messages = messagesOf(root);
    expect(messages).toEqual([expect.stringContaining('The manifest of /lib/d:')]);
  });
});
