/**
 * A manifest as every app diagnoses it (proposal 18, Manifest): each value its types can't check
 * is reported at the code that wrote it, the manifest imports only from `/std`, and a valid one
 * reads back as the manifest it states. Manifests are real files of a project on disk, loaded as
 * `ista check` loads them.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { constantReadingOf, diagnoseModule } from '../../compiler/compile.ts';
import {
  type Reported,
  reportedIn,
  reportedOnce,
} from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { rootCopy } from '../../foundation/language/names/package-paths.ts';
import { textOf } from '../../foundation/text/span.ts';
import { rootManifest } from '../../project/package-root.ts';
import { readManifest } from '../../project/packages/manifests.ts';
import { tempProject } from '../../project/project.test-kit.ts';
import { loadProject } from '../../project/project.ts';
import { testSideRunner } from '../../runtime/host/side-program.test-kit.ts';
import { linkProblemOf } from '../graph/link-errors.ts';
import { key } from '../graph/packages.test-kit.ts';
import { manifestConstant } from './codec/manifest.ts';
import { packageDiagnostics } from './diagnostics.ts';

/** A manifest's text: the schema imported, then `body` as the lines of `const package`. */
function manifestText(...body: string[]): string {
  return [
    "from '/std/package' import Package, Program, Source",
    '',
    'const package = Package:',
    ...body.map((line) => `  ${line}`),
  ].join('\n');
}

const required = [
  'name: "github.com/acme/billing"',
  'version: "0.3.0"',
  'ista: "*"',
  'license: "MIT"',
];

/** A project whose manifest is `text`, beside the modules `/pkg/main` and `/pkg/tools/reindex`. */
function manifestProject(text: string): string {
  return tempProject({
    'package.ista': text,
    'main.ista': 'fn f() -> Int: 1\n',
    'tools/reindex.ista': 'fn g() -> Int: 1\n',
  });
}

/** The program of a project whose manifest is `text`, rooted at the manifest. */
function manifestProgram(text: string) {
  const root = manifestProject(text);
  return loadProject(root, [join(root, 'package.ista')], { sideRunner: testSideRunner }).program;
}

/** What diagnosing the manifest `text` reports. */
function reported(text: string): Reported {
  const { source, diagnostics } = diagnoseModule(manifestProgram(text), rootManifest);
  return reportedIn(source, diagnostics);
}

describe('a manifest', () => {
  it('that states its values well reports only its links unvendored, and reads back as written', () => {
    const text = manifestText(
      ...required,
      'homepage: "https://acme.example"',
      'programs:',
      '  "main": Program{main: "/pkg/main/"}',
      '  "reindex": Program{main: "/pkg/tools/../tools/reindex"}',
      'links:',
      '  "/lib/router/": Source.Git(url: "github.com/o/router", ref: "v1.4.2")',
      '  "/mono/shared": Source.Path(dir: "../shared")',
      '  "/lib/router:/lib/forms": Source.Symlink(path: "/lib/forms")',
    );
    const root = manifestProject(text);
    const { program } = loadProject(root, [join(root, 'package.ista')], {
      sideRunner: testSideRunner,
    });
    const { source, diagnostics } = diagnoseModule(program, rootManifest);
    // No lock pins the links and no vendor/ folder holds them: a stale lock at each of the two.
    expect(reportedIn(source, diagnostics).codes).toEqual([
      packageDiagnostics.staleLock.code,
      packageDiagnostics.staleLock.code,
    ]);
    const read = readManifest(root);
    const manifest = read.kind === 'read' ? read.value : undefined;
    expect(manifest?.homepage).toBe('https://acme.example');
    expect(manifest?.programs).toEqual(
      new Map([
        ['main', { main: '/pkg/main', hosts: [] }],
        ['reindex', { main: '/pkg/tools/reindex', hosts: [] }],
      ]),
    );
    expect(manifest?.links).toEqual(
      new Map([
        [key('/lib/router'), { kind: 'git', url: 'github.com/o/router', ref: 'v1.4.2', dir: '' }],
        [key('/mono/shared'), { kind: 'path', dir: '../shared' }],
        [key('/lib/router:/lib/forms'), { kind: 'symlink', path: key('/lib/forms') }],
      ]),
    );
  });

  it('reads `none` for a homepage left out, and no programs or links', () => {
    const read = readManifest(manifestProject(manifestText(...required)));
    const manifest = read.kind === 'read' ? read.value : undefined;
    expect(manifest).toMatchObject({ homepage: undefined, programs: new Map(), links: new Map() });
  });

  it.each([
    ['a name that is no Git address', 'name: "billing"', 6002, '"billing"'],
    ['a version that is no semver', 'version: "v1"', 6003, '"v1"'],
    ['a toolchain range that is none', 'ista: "not a range"', 6004, '"not a range"'],
    ['a range excluding the running toolchain', 'ista: ">=999.0.0"', 6005, '">=999.0.0"'],
  ])('reports %s at its value', (_, line, code, spanText) => {
    const [field] = line.split(':');
    const others = required.filter((written) => !written.startsWith(`${field}:`));
    expect(reported(manifestText(...others, line))).toEqual(reportedOnce(code, spanText));
  });

  it("reports a program's bad name at its key and a bad entry at its value", () => {
    const text = manifestText(
      ...required,
      'programs:',
      '  "tools/reindex": Program{main: "/pkg/tools/reindex"}',
      '  "main.ista": Program{main: "/pkg/main"}',
      '  "seed": Program{main: "tools/seed"}',
      '  "std": Program{main: "/std/json"}',
    );
    expect(reported(text)).toEqual({
      codes: [6006, 6006, 6007, 6007],
      spanTexts: ['"tools/reindex"', '"main.ista"', '"tools/seed"', '"/std/json"'],
    });
  });

  it('reports, once its values are right, an entry naming no module of the package', () => {
    const text = manifestText(
      ...required,
      'programs:',
      '  "gone": Program{main: "/pkg/tools/gone"}',
    );
    expect(reported(text)).toEqual(reportedOnce(6020, '"/pkg/tools/gone"'));
  });

  it('reports a link written twice under keys alike once normalized, and an empty program name', () => {
    const text = manifestText(
      ...required,
      'programs:',
      '  "": Program{main: "/pkg/main"}',
      'links:',
      '  "/lib/a": Source.Git(url: "u", ref: "r")',
      '  "/lib/a/": Source.Git(url: "u", ref: "r")',
    );
    expect(reported(text)).toEqual({ codes: [6006, 6019], spanTexts: ['""', '"/lib/a/"'] });
  });

  it("reports a link's key that is no mount, or one under a reserved root, at the key", () => {
    const text = manifestText(
      ...required,
      'links:',
      '  "/lib": Source.Git(url: "u", ref: "r")',
      '  "/ista/x": Source.Git(url: "u", ref: "r")',
      '  "/lib/a/b": Source.Git(url: "u", ref: "r")',
      '  "/lib/b": Source.Symlink("lib")',
    );
    expect(reported(text)).toEqual({
      codes: [6008, 6009, 6008, 6008],
      spanTexts: ['"/lib"', '"/ista/x"', '"/lib/a/b"', '"lib"'],
    });
  });

  it('reports an import from anywhere but /std at its path', () => {
    const text = ["from '/pkg/main' import f", '', manifestText(...required)].join('\n');
    expect(reported(text)).toEqual(reportedOnce(6010, "'/pkg/main'"));
  });

  it('reports a module declaring no `const package` at its start', () => {
    expect(reported('const pkg = 1\n')).toEqual(reportedOnce(6000, ''));
  });

  it('reports a `const package` that is no Package at its value', () => {
    expect(reported('const package = 5\n')).toEqual(reportedOnce(6001, '5'));
  });

  it("places a resolved graph's error on its link's key", () => {
    const text = manifestText(...required, 'links:', '  "/lib/a": Source.Symlink(path: "/lib/b")');
    const program = manifestProgram(text);
    const { value } = constantReadingOf(program, rootManifest, manifestConstant);
    const problem = linkProblemOf({
      kind: 'danglingSymlink',
      site: { writtenIn: rootCopy, key: key('/lib/a') },
    });
    expect(value.kind).toBe('computed');
    const span = value.kind === 'computed' ? value.spanOf(problem.path) : { start: 0, end: 0 };
    const diagnostic = problem.diagnostic(span);
    expect(diagnostic.code).toBe(packageDiagnostics.danglingSymlink.code);
    expect(textOf(diagnoseModule(program, rootManifest).source, diagnostic.span)).toBe('"/lib/a"');
  });
});
