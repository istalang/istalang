/**
 * The import-paths pass on hand-picked sources: a bare std name to its `/std/` path, the renamed
 * `endings` to its internal one, any other bare path to `/pkg/`, and relative and absolute paths
 * left as written.
 */

import { describe, expect, it } from 'vitest';
import { applyEdits } from '../../../../src/foundation/text/edits.ts';
import { readIsta } from '../../pass.ts';
import { importPaths } from './index.ts';

function rewritten(text: string): string {
  const rewrites = importPaths(readIsta('main.ista', text));
  return applyEdits(
    text,
    rewrites.flatMap(({ edits }) => edits),
  );
}

describe('import paths', () => {
  it.each([
    ["import * as json from 'json'", "import * as json from '/std/json'"],
    ['import resultOfEnding from "endings"', 'import resultOfEnding from "/std/_endings"'],
    ["import approve from 'purchase/approve'", "import approve from '/pkg/purchase/approve'"],
    ["export * from 'lib'", "export * from '/pkg/lib'"],
    ["import a from './a'\nimport b from '../b'", "import a from './a'\nimport b from '../b'"],
    ["import t from '/std/time'", "import t from '/std/time'"],
    ["import lib from 'pkg:library@2'", "import lib from 'pkg:library@2'"],
  ])('rewrites %j as %j', (text, expected) => {
    expect(rewritten(text)).toBe(expected);
  });
});
