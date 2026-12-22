/**
 * The documents people and agents learn Istalang from, whose every `ista` example is checked: the
 * README, the skill's and the site's pages. The spec has a list of its own (spec-examples.ts), since
 * it may show code nothing checks and its examples have goldens.
 *
 * A document's setup, the declarations its examples use without showing, is the `.setup.ista` file
 * beside it (`setupPathOf`), in the skill, the site and the README alike.
 */

import { existsSync, globSync } from 'node:fs';
import { join } from 'node:path';
import { setupPathOf } from '../src/documentation/index.ts';

const documentPatterns = [
  'README.md',
  'skills/**/*.md',
  // The docs' pages, and the text whose program the landing shows being refused.
  'website/src/**/*.md',
];

/** The documents of the repository at `root`, relative to it. */
export function documentsIn(root: string): readonly string[] {
  return globSync(documentPatterns, { cwd: root }).sort();
}

/** The setups standing beside those documents. */
export function setupsIn(root: string): readonly string[] {
  return documentsIn(root)
    .map(setupPathOf)
    .filter((path) => existsSync(join(root, path)));
}
