/**
 * Fixtures for projects with dependencies (proposal 18): hand-made `vendor/` folders and the
 * lockfile pinning them, written to a temporary project, and the diagnostics loading it reports.
 * One fixture, `d`, links its own `e` and a `forms` at another version than the root's, so tests of
 * identity, visibility and the lock share one set of packages.
 */

import { join } from 'node:path';
import { diagnose } from '../../compiler/compile.ts';
import type { ModuleId } from '../../compiler/program/module-ids.ts';
import { codesIn } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import type { Diagnostic } from '../../foundation/diagnostics/diagnostic.ts';
import type { CopyPath } from '../../foundation/language/names/package-paths.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import type { Span } from '../../foundation/text/span.ts';
import { packageFolderOf } from '../../packages/hash.ts';
import type { Lock, Locked } from '../../packages/lock.ts';
import { packageNameOf, versionOf } from '../../packages/manifest.ts';
import { lockText } from '../../packages/schema/codec/lock.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { tempProject } from '../project.test-kit.ts';
import { loadProject } from '../project.ts';

/** A package's manifest: its `name` and `version`, and its links as written lines. */
export function manifest(name: string, version: string, ...links: string[]): string {
  return [
    "from '/std/package' import Package, Source",
    'const package = Package:',
    `  name: "${name}"`,
    `  version: "${version}"`,
    '  ista: "*"',
    '  license: "MIT"',
    ...(links.length === 0 ? [] : ['  links:', ...links.map((link) => `    ${link}`)]),
    '',
  ].join('\n');
}

export const gitLink = (mount: string, url: string, ref = 'v1') =>
  `"${mount}": Source.Git(url: "${url}", ref: "${ref}")`;

/** A dependency the fixture vendors: its lock entry, and its files beside its manifest. */
export interface Vendored {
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

export function lockedOf({
  name,
  version,
  hash,
  ref = 'v1',
}: Vendored): Locked & { readonly source: { readonly kind: 'git' } } {
  return {
    name: packageNameOf(name) ?? unreachable(`${name} is no package name`),
    version: versionOf(version) ?? unreachable(`${version} is no version`),
    source: {
      kind: 'git',
      url: name,
      ref,
      dir: '',
      commit: hash.repeat(40),
      hash: hash.repeat(64),
    },
  } as Locked & { readonly source: { readonly kind: 'git' } };
}

/** The lock entry of a root's own `Path` package `name` at `version`, in its folder `dir`. */
export function pathLockedOf(name: string, version: string, dir: string): Locked {
  return {
    name: packageNameOf(name) ?? unreachable(`${name} is no package name`),
    version: versionOf(version) ?? unreachable(`${version} is no version`),
    source: { kind: 'path', dir },
  };
}

/** The lockfile's text pinning `entries`, each by the copy path written as its key. */
export function lockTextOf(entries: readonly (readonly [string, Locked])[]): string {
  const lock: Lock = new Map(entries.map(([copy, locked]) => [copy as CopyPath, locked]));
  return lockText(lock);
}

/**
 * A project: the root's manifest and files, `vendored` in `vendor/`, and the lock pinning them.
 */
export function project(
  root: { readonly manifest: string; readonly files: Readonly<Record<string, string>> },
  vendored: readonly Vendored[],
  locked: readonly Vendored[] = vendored,
): string {
  const files: Record<string, string> = { 'package.ista': root.manifest, ...root.files };
  for (const dependency of vendored) {
    const folder = packageFolderOf(lockedOf(dependency));
    files[`${folder}/package.ista`] = manifest(
      dependency.name,
      dependency.version,
      ...(dependency.links ?? []),
    );
    for (const [path, text] of Object.entries(dependency.files ?? {})) {
      files[`${folder}/${path}`] = text;
    }
  }
  files['package-lock.ista'] = lockTextOf(locked.map((each) => [each.copy, lockedOf(each)]));
  return tempProject(files);
}

/** The diagnostics of the project at `root`, checked from its `main` module, by module. */
export function diagnosticsOf(
  root: string,
): ReadonlyMap<ModuleId, readonly Diagnostic<Span, ModuleId>[]> {
  const { program } = loadProject(root, [join(root, 'main.ista')], { sideRunner: testSideRunner });
  return new Map([...diagnose(program)].map(([id, { diagnostics }]) => [id, diagnostics]));
}

export function projectCodesOf(root: string): readonly number[] {
  return codesIn([...diagnosticsOf(root).values()].flat());
}

export function messagesOf(root: string): readonly string[] {
  return [...diagnosticsOf(root).values()].flat().map(({ message }) => message);
}

export const forms = (copy: string, version: string, hash: string): Vendored => ({
  copy,
  name: 'github.com/o/forms',
  version,
  hash,
  ref: `v${version}`,
  files: { 'form.ista': 'struct Form { title: String }\nfn blank() -> Form: Form{title: ""}\n' },
});

/** `d`, which links its own `e` and `forms`, and exports a form made by its `forms`. */
export const d: Vendored = {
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
      "from '/lib/forms/form' import blank, Form",
      "from '/pkg/util' import helper",
      "from '/lib/e/deep' import deep",
      "from './_impl' export inner",
      'fn made() -> Form: blank()',
      'fn both() -> Int: helper() + deep()',
      'fn _secret() -> Int: 1',
      '',
    ].join('\n'),
    'util.ista': 'fn helper() -> Int: 1\n',
    '_impl.ista': 'fn inner() -> Int: 2\n',
  },
};

export const e: Vendored = {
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

export function app(main: string, ...extraLinks: string[]) {
  return {
    manifest: manifest('github.com/acme/app', '1.0.0', ...rootLinks, ...extraLinks),
    files: { 'main.ista': main },
  };
}

export const dependencies = [
  d,
  e,
  forms('/lib/d:/lib/forms', '1.4.2', 'a'),
  forms('/lib/forms', '1.7.0', 'b'),
];
