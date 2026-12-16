/**
 * The scan one-way rules over the TS sources are held by (run-path.test.ts, editor-sweeps.test.ts):
 * a rule's spellings, found in files that mustn't write them. A rule reads text, not imports,
 * since what it forbids can be spelled under any name.
 */

import { globSync, readFileSync } from 'node:fs';

/** The repository's root, which the paths below are relative to. */
const root = new URL('../', import.meta.url);

/** The files `pattern` matches under the repository's root, by their paths from it. */
export function sourcesMatching(pattern: string): readonly string[] {
  return globSync(pattern, { cwd: root });
}

/** The text of the file at `path` from the repository's root. */
export function sourceText(path: string): string {
  return readFileSync(new URL(path, root), 'utf8');
}

/** Each of `spellings` found in each of `paths`, as `<path>: <what it found>`. */
export function spellingsIn(
  paths: readonly string[],
  spellings: readonly RegExp[],
): readonly string[] {
  return paths.flatMap((path) => {
    const text = sourceText(path);
    return spellings.flatMap((each) => {
      const found = each.exec(text);
      return found === null ? [] : [`${path}: ${found[0]}`];
    });
  });
}
