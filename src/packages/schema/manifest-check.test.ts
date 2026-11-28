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
  reportedNothing,
  reportedOnce,
} from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { textOf } from '../../foundation/text/span.ts';
import { tempProject } from '../../project/project.test-kit.ts';
import { loadProject, rootManifest } from '../../project/project.ts';
import { toolchainVersion } from '../../project/toolchain-version.ts';
import { linkProblemOf } from '../graph/link-errors.ts';
import { key } from '../graph/packages.test-kit.ts';
import { rootCopy } from '../paths.ts';
import { packageDiagnostics } from './diagnostics.ts';
import { manifestConstant, manifestOfReading } from './manifest-check.ts';

/** A manifest's text: the schema imported, then `body` as the lines of `const package`. */
function manifestText(...body: string[]): string {
  return [
    "import Package, Source from '/std/package'",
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

/** The program of a project whose manifest is `text`, rooted at the manifest. */
function manifestProgram(text: string) {
  const root = tempProject({ 'package.ista': text, 'main.ista': 'fn f() -> Int: 1\n' });
  return loadProject(root, [join(root, 'package.ista')]).program;
}

/** What diagnosing the manifest `text` reports. */
function reported(text: string): Reported {
  const { source, diagnostics } = diagnoseModule(manifestProgram(text), rootManifest);
  return reportedIn(source, diagnostics);
}

describe('a manifest', () => {
  it('that states its values well reports nothing and reads back as it is written', () => {
    const text = manifestText(
      ...required,
      'homepage: "https://acme.example"',
      'programs:',
      '  "main": "/pkg/main/"',
      '  "reindex": "/pkg/tools/../tools/reindex"',
      'links:',
      '  "/lib/router/": Source.Git(url: "github.com/o/router", ref: "v1.4.2")',
      '  "/mono/shared": Source.Path(dir: "../shared")',
      '  "/lib/router:/lib/forms": Source.Symlink(path: "/lib/forms")',
    );
    const program = manifestProgram(text);
    const { source, diagnostics } = diagnoseModule(program, rootManifest);
    expect(reportedIn(source, diagnostics)).toEqual(reportedNothing);
    const manifest = manifestOfReading(
      constantReadingOf(program, rootManifest, manifestConstant),
      toolchainVersion(),
    );
    expect(manifest?.homepage).toBe('https://acme.example');
    expect(manifest?.programs).toEqual(
      new Map([
        ['main', '/pkg/main'],
        ['reindex', '/pkg/tools/reindex'],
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
    const program = manifestProgram(manifestText(...required));
    const manifest = manifestOfReading(
      constantReadingOf(program, rootManifest, manifestConstant),
      toolchainVersion(),
    );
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
      '  "tools/reindex": "/pkg/tools/reindex"',
      '  "main.ista": "/pkg/main"',
      '  "seed": "tools/seed"',
      '  "std": "/std/json"',
    );
    expect(reported(text)).toEqual({
      codes: [6006, 6006, 6007, 6007],
      spanTexts: ['"tools/reindex"', '"main.ista"', '"tools/seed"', '"/std/json"'],
    });
  });

  it('reports a link written twice under keys alike once normalized, and an empty program name', () => {
    const text = manifestText(
      ...required,
      'programs:',
      '  "": "/pkg/main"',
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
    const text = ["import f from '/pkg/main'", '', manifestText(...required)].join('\n');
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
