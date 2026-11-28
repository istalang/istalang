/**
 * Edges of the packages loader that the spec implies (proposal 18; §13.1 internal modules and test
 * privacy): an import written as a nested identity, internal modules under every route a path can
 * take, the stale lock in each shape it comes in, and copies that meet inside generic types.
 */

import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagnose } from '../../compiler/compile.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { packageNameOf, versionOf } from '../../packages/manifest.ts';
import { lockText } from '../../packages/schema/codec/lock.ts';
import { tempProject } from '../project.test-kit.ts';
import { loadProject } from '../project.ts';
import {
  app,
  d,
  dependencies,
  diagnosticsOf,
  e,
  forms,
  gitLink,
  manifest,
  messagesOf,
  project,
} from './packages.test-kit.ts';

const internalImport = 4027;
const nestedIdentity = /\/lib\/d:\/lib\/e\/deep/u;
const throughOwnMount = /\/lib\/e\/deep/u;
const neverImported = /version|upward/u;

/** The codes reported for `module` when the project's `files` are the roots. */
function codesIn(root: string, files: readonly string[], module: string): readonly number[] {
  const { program } = loadProject(
    root,
    files.map((file) => join(root, file)),
  );
  return (
    diagnose(program)
      .get(module as ModuleId)
      ?.diagnostics.map(({ code }) => code) ?? []
  );
}

describe('an import of a nested identity', () => {
  it('names no module, whether written with the colon or through the root’s own mount', () => {
    const root = project(app("import deep from '/lib/d:/lib/e/deep'\n"), dependencies);
    expect(messagesOf(root)).toEqual([expect.stringMatching(nestedIdentity)]);
    const through = project(app("import deep from '/lib/e/deep'\n"), dependencies);
    expect(messagesOf(through)).toEqual([expect.stringMatching(throughOwnMount)]);
  });
});

describe('an internal module', () => {
  const files = {
    'main.ista': '',
    'again.ista': "export inner from '/lib/d/_impl'\n",
    'own/_hidden.ista': 'fn hidden() -> Int: 1\n',
    'own/use.ista': "import hidden from './_hidden'\nfn f() -> Int: hidden()\n",
    'own/use.test.ista': "import hidden from '/pkg/own/_hidden'\nfn f() -> Int: hidden()\n",
  };

  it("is refused to the root's re-export of its path too", () => {
    const root = project({ ...app(''), files }, dependencies);
    expect(codesIn(root, ['again.ista'], '/pkg/again')).toEqual([internalImport]);
  });

  it("is the root's own to name, from its modules and its tests", () => {
    const root = project({ ...app(''), files }, dependencies);
    expect(codesIn(root, ['own/use.ista', 'own/use.test.ista'], '/pkg/own/use')).toEqual([]);
    expect(codesIn(root, ['own/use.ista', 'own/use.test.ista'], '/pkg/own/use.test')).toEqual([]);
  });

  it('is refused when only a folder on its path starts with `_`', () => {
    const deep = {
      ...d,
      files: { ...d.files, '_private/x.ista': 'fn x() -> Int: 1\n' },
    };
    const root = project(
      {
        ...app(''),
        files: { 'main.ista': '', 'a.ista': "import x from '/lib/d/_private/x'\n" },
      },
      [deep, ...dependencies.slice(1)],
    );
    expect(codesIn(root, ['a.ista'], '/pkg/a')).toEqual([internalImport]);
  });

  it("is a nested dependency's own, refused to the dependency above it", () => {
    const inner = { ...e, files: { ...e.files, '_core.ista': 'fn core() -> Int: 1\n' } };
    const above = {
      ...d,
      files: { ...d.files, 'peek.ista': "import core from '/lib/e/_core'\n" },
    };
    const root = project(app("import both from '/lib/d/peek'\n"), [
      above,
      inner,
      ...dependencies.slice(2),
    ]);
    expect(codesIn(root, ['main.ista'], '/lib/d/peek')).toEqual([internalImport]);
  });
});

describe('the lock', () => {
  const staleMessages = (root: string) => messagesOf(root);

  it('with an entry no link calls for is stale, though the manifest links nothing', () => {
    const root = project(
      { manifest: manifest('github.com/acme/app', '1.0.0'), files: { 'main.ista': '' } },
      [],
      [forms('/lib/forms', '1.7.0', 'b')],
    );
    expect(staleMessages(root)).toEqual([expect.stringContaining('run `ista vendor`')]);
  });

  it('with no lockfile at all is stale at each link the manifest writes', () => {
    const root = project(app(''), dependencies, []);
    expect(staleMessages(root)).toEqual([
      expect.stringContaining('(/lib/d): run `ista vendor`'),
      expect.stringContaining('(/lib/forms): run `ista vendor`'),
    ]);
  });

  it("whose ref is not the link's ref is stale", () => {
    const moved = dependencies.map((each) =>
      each.copy === '/lib/forms' ? { ...each, ref: 'v9.9.9' } : each,
    );
    const root = project(app(''), dependencies, moved);
    expect(staleMessages(root)).toEqual([expect.stringContaining('run `ista vendor`')]);
  });

  it("whose version is not the vendored manifest's is stale", () => {
    const wrong = dependencies.map((each) =>
      each.copy === '/lib/d:/lib/e' ? { ...each, version: '1.0.1' } : each,
    );
    const root = project(app(''), dependencies, wrong);
    expect(staleMessages(root)).toEqual([expect.stringContaining('run `ista vendor`')]);
  });

  it('is reported once per stale link, where the project is checked from any module it names', () => {
    const root = project(
      app("import both from '/lib/d/api'\nfn f() -> Int: both()\n"),
      dependencies,
      dependencies.slice(0, 2),
    );
    const all = [...diagnosticsOf(root).values()].flat();
    expect(all.filter(({ message }) => message.includes('run `ista vendor`'))).toHaveLength(2);
  });
});

describe('copies meeting in a generic type', () => {
  it('are told apart by name and version inside an Array too', () => {
    const root = project(
      app(
        [
          "import made from '/lib/d/api'",
          "import Form from '/lib/forms/form'",
          'fn submit(f: Array<Form>) -> Int: 1',
          'fn g() -> Int: submit([made()])',
          '',
        ].join('\n'),
      ),
      dependencies,
    );
    const messages = messagesOf(root);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('(github.com/o/forms 1.7.0)');
    expect(messages[0]).toContain('(github.com/o/forms 1.4.2)');
  });

  it('read by path alone when the two types are of different packages', () => {
    const other = {
      ...e,
      files: {
        'form.ista': 'struct Form { title: String }\nfn blank() -> Form: Form{title: ""}\n',
      },
    };
    const root = project(
      {
        manifest: manifest(
          'github.com/acme/app',
          '1.0.0',
          gitLink('/lib/e', 'github.com/o/e'),
          gitLink('/lib/forms', 'github.com/o/forms', 'v1.7.0'),
        ),
        files: {
          'main.ista': [
            "import blank from '/lib/e/form'",
            "import Form from '/lib/forms/form'",
            'fn submit(f: Form) -> String: f.title',
            'fn g() -> String: submit(blank())',
            '',
          ].join('\n'),
        },
      },
      [{ ...other, copy: '/lib/e' }, forms('/lib/forms', '1.7.0', 'b')],
    );
    const messages = messagesOf(root);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('/lib/e/form.Form');
    expect(messages[0]).toContain('/lib/forms/form.Form');
  });
});

describe('the std is a package of its own', () => {
  it("refuses a user's re-export or test of `/std/_endings`, and a dependency's import of it", () => {
    const needsEndings = {
      ...d,
      files: { ...d.files, 'endings.ista': "import x from '/std/_endings'\n" },
    };
    const root = project(
      {
        ...app(''),
        files: {
          'main.ista': "import e from '/lib/d/endings'\n",
          'again.ista': "export * from '/std/_endings'\n",
          'a.test.ista': "import x from '/std/_endings'\n",
        },
      },
      [needsEndings, ...dependencies.slice(1)],
    );
    const files = ['main.ista', 'again.ista', 'a.test.ista'];
    expect(codesIn(root, files, '/pkg/again')).toContain(internalImport);
    expect(codesIn(root, files, '/pkg/a.test')).toContain(internalImport);
    expect(codesIn(root, files, '/lib/d/endings')).toContain(internalImport);
  });

  it("keeps its private names from a user's test, while the test sees its own package's", () => {
    const root = project(
      {
        ...app(''),
        files: {
          'main.ista': '',
          'own.ista': 'fn _secret() -> Int: 1\n',
          'own.test.ista': "import * as own from '/pkg/own'\nfn f() -> Int: own._secret()\n",
          'std.test.ista':
            "import * as decimal from '/std/decimal'\nfn f() -> Int: decimal._significantDigits\n",
        },
      },
      dependencies,
    );
    const files = ['main.ista', 'own.test.ista', 'std.test.ista'];
    expect(codesIn(root, files, '/pkg/own.test')).toEqual([]);
    expect(codesIn(root, files, '/pkg/std.test')).not.toEqual([]);
  });
});

describe('a dependency’s own paths', () => {
  const inside = {
    ...d,
    files: {
      ...d.files,
      'version.ista': "import package from '/pkg/package'\nfn v() -> String: package.version\n",
      'upward.ista': "import deep from '/pkg/../lib/e/deep'\nfn u() -> Int: deep()\n",
      'climb.ista': "import x from '../x'\n",
      'sub/package.ista': 'not a manifest',
      'sub/n.ista': 'fn n() -> Int: 1\n',
      'package-lock.ista': 'fn n() -> Int: 1\n',
    },
  };
  const files = {
    'main.ista': [
      "import v from '/lib/d/version'",
      "import u from '/lib/d/upward'",
      "import x from '/lib/d/climb'",
      "import n from '/lib/d/sub/n'",
      "import l from '/lib/d/package-lock'",
      '',
    ].join('\n'),
  };

  it('read its own manifest as `/pkg/package`, and `/pkg/..` reaches its own mounts', () => {
    const root = project({ ...app(''), files }, [inside, ...dependencies.slice(1)]);
    const messages = messagesOf(root);
    expect(messages).toHaveLength(4);
    expect(messages).toEqual(
      expect.arrayContaining([
        "No module is named '../x'.",
        "No module is named '/lib/d/sub/n'.",
        "No module is named '/lib/d/package-lock'.",
      ]),
    );
    expect(messages.join('\n')).not.toMatch(neverImported);
  });
});

describe('a root package of the project’s own repository', () => {
  const lockOf = (dir: string) =>
    lockText(
      new Map([
        [
          '/mono/shared',
          {
            name: packageNameOf('github.com/acme/shared'),
            version: versionOf('0.1.0'),
            source: { kind: 'path', dir },
          },
        ],
      ]) as never,
    );
  const sharedFiles = {
    'shared/package.ista': manifest('github.com/acme/shared', '0.1.0'),
    'shared/util.ista': 'fn u() -> Int: 1\n',
  };
  const main = "import u from '/mono/shared/util'\nfn f() -> Int: u()\n";

  it('is a module of the mount its link names, in the root or beside it', () => {
    const inRepository = tempProject({
      'package.ista': manifest(
        'github.com/acme/app',
        '1.0.0',
        '"/mono/shared": Source.Path(dir: "shared")',
      ),
      'package-lock.ista': lockOf('shared'),
      ...sharedFiles,
      'main.ista': main,
    });
    expect(messagesOf(inRepository)).toEqual([]);
    const beside = tempProject({
      'app/package.ista': manifest(
        'github.com/acme/app',
        '1.0.0',
        '"/mono/shared": Source.Path(dir: "../shared")',
      ),
      'app/package-lock.ista': lockOf('../shared'),
      'app/main.ista': main,
      ...sharedFiles,
    });
    expect(messagesOf(join(beside, 'app'))).toEqual([]);
  });
  it("loads with links in its folder that it doesn't vendor, as a monorepo's node_modules holds", () => {
    const root = tempProject({
      'package.ista': manifest(
        'github.com/acme/app',
        '1.0.0',
        '"/mono/shared": Source.Path(dir: "shared")',
      ),
      'package-lock.ista': lockOf('shared'),
      ...sharedFiles,
      'shared/node_modules/tool/bin.js': '',
      'main.ista': main,
    });
    symlinkSync(
      join(root, 'shared/node_modules/tool/bin.js'),
      join(root, 'shared/node_modules/tool/linked.js'),
    );
    expect(messagesOf(root)).toEqual([]);
  });
});

describe('a dependency’s symlink', () => {
  it('shares two of its own mounts, so a type passes between them', () => {
    const sharing = {
      ...d,
      links: [...(d.links ?? []), '"/lib/alias": Source.Symlink(path: "/lib/forms")'],
      files: {
        'api.ista': [
          "import blank from '/lib/forms/form'",
          "import Form from '/lib/alias/form'",
          'fn g() -> String: take(blank())',
          'fn take(f: Form) -> String: f.title',
          '',
        ].join('\n'),
      },
    };
    const root = project(app("import g from '/lib/d/api'\nfn f() -> String: g()\n"), [
      sharing,
      ...dependencies.slice(1),
    ]);
    expect(messagesOf(root)).toEqual([]);
  });
});
