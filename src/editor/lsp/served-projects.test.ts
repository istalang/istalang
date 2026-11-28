/**
 * The language server's projects (§13.2): a document belongs to the nearest manifest above its
 * file, so a nested package's files are its own package's modules, checked in its own program, and
 * the workspace folder's package keeps the rest.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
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
