/**
 * A manifest is read as data, without running code (§13.2): a call in `package.ista` is an error
 * on the file itself, whichever app reads it, never a value the manifest holds.
 */

import { describe, expect, it } from 'vitest';
import { diagnoseModule } from '../../compiler/compile.ts';
import { codesIn } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { rootManifest } from '../package-root.ts';
import { tempProject } from '../project.test-kit.ts';
import { declaredManifest, readManifest } from './manifests.ts';

/** A manifest whose name is `name`, with the rest in order. */
const manifestNamed = (name: string, before = '') =>
  [
    "from '/std/package' import Package",
    before,
    'const package = Package:',
    `  name: ${name}`,
    '  version: "1.0.0"',
    '  ista: "*"',
    '  license: "MIT"',
    '',
  ].join('\n');

describe("a manifest's constant", () => {
  it.each([
    ['its own value', readManifest],
    ['what resolving packages reads', declaredManifest],
  ])('holds no call, read as %s: its file reports it (5975)', (_, reading) => {
    const root = tempProject({
      'package.ista': manifestNamed('named()', 'fn named() -> String: "github.com/acme/app"'),
    });
    const read = reading(root);
    expect(read.kind).toBe('invalid');
    if (read.kind === 'none') {
      throw new Error('the manifest is on disk');
    }
    const codes = codesIn(diagnoseModule(read.program, rootManifest).diagnostics);
    expect(codes).toContain(5975);
  });

  it('reads once its name is a literal', () => {
    const root = tempProject({ 'package.ista': manifestNamed('"github.com/acme/app"') });
    expect(readManifest(root).kind).toBe('read');
  });
});
