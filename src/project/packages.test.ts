/**
 * A project's dependencies as the loader serves them (proposal 18, Identity, Resolution, Internal
 * modules, Lockfile), over hand-made `vendor/` folders and lockfiles: each dependency's modules are
 * named by the copy the root sees them at, its own imports resolve through its own manifest, two
 * copies of one package are two packages until a symlink makes them one, a `_` module stays its
 * package's, and a lock or `vendor/` unlike the manifests is reported, not guessed past.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagnose } from '../compiler/compile.ts';
import type { ModuleId } from '../compiler/program/module-ids.ts';
import type { Diagnostic } from '../foundation/diagnostics/diagnostic.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import type { Span } from '../foundation/text/span.ts';
import { vendorFolderOf } from '../packages/hash.ts';
import type { Lock, Locked } from '../packages/lock.ts';
import { packageNameOf, versionOf } from '../packages/manifest.ts';
import type { CopyPath } from '../packages/paths.ts';
import { lockText } from '../packages/schema/lock-text.ts';
import { moduleIdOfFile } from './file-loader.ts';
import { packageLayoutOf } from './layout-reading.ts';
import { tempProject } from './project.test-kit.ts';
import { loadProject } from './project.ts';

/** A package's manifest: its `name` and `version`, and its links as written lines. */
function manifest(name: string, version: string, ...links: string[]): string {
  return [
    "import Package, Source from '/std/package'",
    'const package = Package:',
    `  name: "${name}"`,
    `  version: "${version}"`,
    '  ista: "*"',
    '  license: "MIT"',
    ...(links.length === 0 ? [] : ['  links:', ...links.map((link) => `    ${link}`)]),
    '',
  ].join('\n');
}

const gitLink = (mount: string, url: string, ref = 'v1') =>
  `"${mount}": Source.Git(url: "${url}", ref: "${ref}")`;

/** A dependency the fixture vendors: its lock entry, and its files beside its manifest. */
interface Vendored {
  readonly copy: string;
  readonly name: string;
  readonly version: string;
  /** Tells copies at one version apart: a fork, or another commit. */
  readonly hash: string;
  /** The ref its link names, `v1` unless given. */
  readonly ref?: string;
  readonly links?: readonly string[];
  readonly files?: Readonly<Record<string, string>>;
}

function lockedOf({
  name,
  version,
  hash,
  ref = 'v1',
}: Vendored): Locked & { readonly source: { readonly kind: 'git' } } {
  return {
    name: packageNameOf(name) ?? unreachable(`${name} is no package name`),
    version: versionOf(version) ?? unreachable(`${version} is no version`),
    source: { kind: 'git', url: name, ref, dir: '', commit: hash.repeat(5), hash: hash.repeat(8) },
  } as Locked & { readonly source: { readonly kind: 'git' } };
}

/** A project: the root's manifest and files, `vendored` in `vendor/`, and the lock pinning them. */
function project(
  root: { readonly manifest: string; readonly files: Readonly<Record<string, string>> },
  vendored: readonly Vendored[],
  locked: readonly Vendored[] = vendored,
): string {
  const files: Record<string, string> = { 'package.ista': root.manifest, ...root.files };
  for (const dependency of vendored) {
    const folder = vendorFolderOf(lockedOf(dependency));
    files[`${folder}/package.ista`] = manifest(
      dependency.name,
      dependency.version,
      ...(dependency.links ?? []),
    );
    for (const [path, text] of Object.entries(dependency.files ?? {})) {
      files[`${folder}/${path}`] = text;
    }
  }
  const lock: Lock = new Map(locked.map((each) => [each.copy as CopyPath, lockedOf(each)]));
  files['package-lock.ista'] = lockText(lock);
  return tempProject(files);
}

/** The diagnostics of the project at `root`, checked from its `main` module, by module. */
function diagnosticsOf(root: string): ReadonlyMap<ModuleId, readonly Diagnostic<Span, ModuleId>[]> {
  const { program } = loadProject(root, [join(root, 'main.ista')]);
  return new Map([...diagnose(program)].map(([id, { diagnostics }]) => [id, diagnostics]));
}

function codesOf(root: string): readonly number[] {
  return [...diagnosticsOf(root).values()].flat().map(({ code }) => code);
}

function messagesOf(root: string): readonly string[] {
  return [...diagnosticsOf(root).values()].flat().map(({ message }) => message);
}

const forms = (copy: string, version: string, hash: string): Vendored => ({
  copy,
  name: 'github.com/o/forms',
  version,
  hash,
  ref: `v${version}`,
  files: { 'form.ista': 'struct Form { title: String }\nfn blank() -> Form: Form{title: ""}\n' },
});

/** `d`, which links its own `e` and `forms`, and exports a form made by its `forms`. */
const d: Vendored = {
  copy: '/lib/d',
  name: 'github.com/o/d',
  version: '1.0.0',
  hash: 'd',
  links: [
    gitLink('/lib/e', 'github.com/o/e'),
    gitLink('/lib/forms', 'github.com/o/forms', 'v1.4.2'),
  ],
  files: {
    'api.ista': [
      "import blank, Form from '/lib/forms/form'",
      "import helper from '/pkg/util'",
      "import deep from '/lib/e/deep'",
      "export inner from './_impl'",
      'fn made() -> Form: blank()',
      'fn both() -> Int: helper() + deep()',
      'fn _secret() -> Int: 1',
      '',
    ].join('\n'),
    'util.ista': 'fn helper() -> Int: 1\n',
    '_impl.ista': 'fn inner() -> Int: 2\n',
  },
};

const e: Vendored = {
  copy: '/lib/d:/lib/e',
  name: 'github.com/o/e',
  version: '1.0.0',
  hash: 'e',
  files: { 'deep.ista': 'fn deep() -> Int: 3\n' },
};

const rootLinks = [
  gitLink('/lib/d', 'github.com/o/d'),
  gitLink('/lib/forms', 'github.com/o/forms', 'v1.7.0'),
];

function app(main: string, ...extraLinks: string[]) {
  return {
    manifest: manifest('github.com/acme/app', '1.0.0', ...rootLinks, ...extraLinks),
    files: { 'main.ista': main },
  };
}

const dependencies = [
  d,
  e,
  forms('/lib/d:/lib/forms', '1.4.2', 'a'),
  forms('/lib/forms', '1.7.0', 'b'),
];

describe('a dependency', () => {
  it('is named by the copy the root sees it at, and resolves its own imports through its manifest', () => {
    const root = project(
      app("import both from '/lib/d/api'\nfn f() -> Int: both()\n"),
      dependencies,
    );
    const { program } = loadProject(root, [join(root, 'main.ista')]);
    expect([...program.modules.keys()]).toEqual(
      expect.arrayContaining([
        '/lib/d/api',
        '/lib/d/util',
        '/lib/d:/lib/e/deep',
        '/lib/d:/lib/forms/form',
      ]),
    );
    expect(codesOf(root)).toEqual([]);
  });

  it("can't be reached through another package's mounts: only the root's own are importable", () => {
    const root = project(app("import deep from '/lib/d:/lib/e/deep'\n"), dependencies);
    expect(codesOf(root).length).toBeGreaterThan(0);
    const reached = project(app("import deep from '/lib/e/deep'\n"), dependencies);
    expect(codesOf(reached).length).toBeGreaterThan(0);
  });
});

describe('two copies of one package', () => {
  const takes =
    "import made from '/lib/d/api'\nimport Form from '/lib/forms/form'\nfn submit(f: Form) -> String: f.title\nfn g() -> String: submit(made())\n";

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
    expect(codesOf(root)).toEqual([]);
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
    const folder = join(root, vendorFolderOf(lockedOf(forms('/lib/forms', '1.7.0', 'b'))));
    const place = { root, cwd: root, packages: packageLayoutOf(root) };
    expect(moduleIdOfFile(join(folder, 'form.ista'), place)).toBe('/lib/d:/lib/forms/form');
  });
});

describe('an internal module', () => {
  it("is its package's: refused to the root and the root's tests, while a re-export publishes", () => {
    const root = project(
      {
        ...app("import inner from '/lib/d/api'\nfn f() -> Int: inner()\n"),
        files: {
          'main.ista': "import inner from '/lib/d/api'\nfn f() -> Int: inner()\n",
          'direct.ista': "import inner from '/lib/d/_impl'\n",
          'direct.test.ista': "import inner from '/lib/d/_impl'\n",
        },
      },
      dependencies,
    );
    const { program } = loadProject(
      root,
      ['main.ista', 'direct.ista', 'direct.test.ista'].map((file) => join(root, file)),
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
          'api.test.ista': "import * as api from '/lib/d/api'\nfn f() -> Int: api._secret()\n",
        },
      },
      dependencies,
    );
    const { program } = loadProject(root, [join(root, 'api.test.ista')]);
    expect(diagnose(program).get('/pkg/api.test' as ModuleId)?.diagnostics.length).toBeGreaterThan(
      0,
    );
  });

  it("of the std is refused to a user's import, and the std's own accepted", () => {
    const root = tempProject({ 'main.ista': "import resultOfEnding from '/std/_endings'\n" });
    const { program } = loadProject(root, [join(root, 'main.ista')]);
    const reported = [...diagnose(program)].flatMap(([id, { diagnostics }]) =>
      diagnostics.map(({ code }) => [id, code]),
    );
    expect(reported).toEqual([['/pkg/main', 4027]]);
  });
});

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
