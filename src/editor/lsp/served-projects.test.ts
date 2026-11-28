/**
 * The language server's projects (§13.2): a document belongs to the nearest package root above its
 * file, so a nested package's files are its own package's modules, checked in its own program, and
 * the workspace folder's package keeps the rest; a vendored or linked copy's folder, which holds a
 * manifest of its own, belongs to the package that links it.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { packageFolderOf } from '../../packages/hash.ts';
import { packageNameOf, versionOf } from '../../packages/manifest.ts';
import { lockText } from '../../packages/schema/codec/lock.ts';
import {
  app,
  dependencies,
  forms,
  lockedOf,
  manifest as packageManifest,
  project,
} from '../../project/packages/packages.test-kit.ts';
import { tempProject } from '../../project/project.test-kit.ts';
import { servedProjects } from './served-projects.ts';

const manifest = (name: string) =>
  [
    "import Package from '/std/package'",
    'const package = Package:',
    `  name: "github.com/acme/${name}"`,
    '  version: "1.0.0"',
    '  ista: "*"',
    '  license: "MIT"',
    '',
  ].join('\n');

const broken = 'fn broken() -> Int: "text"\n';

describe('the served projects', () => {
  const root = tempProject({
    'package.ista': manifest('outer'),
    'outer.ista': broken,
    'sub/package.ista': manifest('inner'),
    'sub/deep/inner.ista': broken,
  });
  const projects = servedProjects(root);
  const uriOf = (path: string) => pathToFileURL(join(root, path)).href;

  it("give a nested package's file its own project, named as a module of that package", () => {
    const inner = projects.of(uriOf('sub/deep/inner.ista'));
    const outer = projects.of(uriOf('outer.ista'));
    expect(inner).not.toBe(outer);
    expect(projects.of(uriOf('sub/package.ista'))).toBe(inner);
    expect(inner.documents.moduleOf(uriOf('sub/deep/inner.ista'))).toBe('/pkg/deep/inner');
    expect(outer.documents.moduleOf(uriOf('outer.ista'))).toBe('/pkg/outer');
  });

  it("check a nested package's open file in its own program, with its own diagnostics", () => {
    const uri = uriOf('sub/deep/inner.ista');
    const { workspace, documents } = projects.of(uri);
    const module = documents.moduleOf(uri);
    workspace.write(module, broken);
    expect(workspace.diagnosticsOf(module)?.diagnostics.map(({ code }) => code)).toEqual([5001]);
  });

  it("give a document that is no file the workspace folder's project", () => {
    expect(projects.of('untitled:Untitled-1')).toBe(projects.of(uriOf('outer.ista')));
  });
});

describe("a copy's folder", () => {
  it('of a vendored package belongs to the root that vendors it, as the copy the lock lists first', () => {
    const root = project(app(''), dependencies);
    const projects = servedProjects(root);
    const folder = packageFolderOf(lockedOf(forms('/lib/forms', '1.7.0', 'b')));
    const uri = pathToFileURL(join(root, folder, 'form.ista')).href;
    const served = projects.of(uri);
    expect(served).toBe(projects.of(pathToFileURL(join(root, 'main.ista')).href));
    expect(served.documents.moduleOf(uri)).toBe('/lib/forms/form');
    const module = served.documents.moduleOf(uri);
    served.workspace.write(
      module,
      'struct Form { title: String }\nfn blank() -> Form: Form{title: ""}\n',
    );
    expect(served.workspace.diagnosticsOf(module)?.diagnostics).toEqual([]);
  });

  it("of a Path package the root links in its own tree belongs to the root, as that link's copy", () => {
    const lock = lockText(
      new Map([
        [
          '/mono/shared',
          {
            name: packageNameOf('github.com/acme/shared'),
            version: versionOf('0.1.0'),
            source: { kind: 'path', dir: 'shared' },
          },
        ],
      ]) as never,
    );
    const root = tempProject({
      'package.ista': packageManifest(
        'github.com/acme/app',
        '1.0.0',
        '"/mono/shared": Source.Path(dir: "shared")',
      ),
      'package-lock.ista': lock,
      'shared/package.ista': packageManifest('github.com/acme/shared', '0.1.0'),
      'shared/util.ista': 'fn u() -> Int: 1\n',
    });
    const projects = servedProjects(root);
    const uri = pathToFileURL(join(root, 'shared/util.ista')).href;
    const served = projects.of(uri);
    expect(served).toBe(projects.of(pathToFileURL(join(root, 'package.ista')).href));
    expect(served.documents.moduleOf(uri)).toBe('/mono/shared/util');
  });
});
