/**
 * The one-way run-path rule (docs/reuse/testing.md), held mechanically: a TS test spells the live
 * `main` that runs ista code through `test/main-runs.test-kit.ts` alone, so the runtime's import
 * and the context run appear in no other TS file. `.ista` files are programs, which write both.
 * Likewise a snippet checked as `main.ista` beside the std is diagnosed by the checker's kit alone
 * (`diagnosedMain`, `codesOf`), never by a `diagnosedAt(stdProgramOf(…))` of a test's own.
 *
 * Which tests may call `startToEnd` stays a review rule: a test reading what only a host shows
 * (its store's commits, a wake, an instance's logs, a Definition run as given) needs it, and no
 * import or folder tells such a test from one that only wants a run's value.
 */

import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const root = new URL('../', import.meta.url);

/** The kit spelling them, the one file allowed to. */
const kit = 'test/main-runs.test-kit.ts';

/** The kit diagnosing a `main` snippet beside the std, the one file allowed to. */
const checkKit = 'src/compiler/checker/check.test-kit.ts';

/** A snippet's program made and diagnosed in place, as `main` beside the std. */
const snippetDiagnosis = /diagnosedAt\(\s*stdProgramOf\(\{\s*(?:'main(?:\.ista)?'|main)\b/u;

/**
 * What only the kit spells, however written: the runtime's import under any name or quotes, and the
 * call running ista code in a context of its own (the kit's `contextRun`).
 */
const spellings = [
  /import\s*\*\s*as\s+\w+\s+from\s*\\?['"]\/std\/runtime\\?['"]/u,
  /\w+\.run\(\s*\w+\.id\(\s*\)\s*\)/u,
];

// `scripts/` holds tools rewriting `.ista` programs, whose text they write as programs do.
const sources = globSync('{src,test}/**/*.ts', { cwd: root });
const files = sources.filter((path) => path !== kit);

it('reads the TS sources it checks', () => {
  expect(files.length).toBeGreaterThan(1000);
});

it('spells the live main running ista code in the main-runs kit alone', () => {
  const spelling = files.flatMap((path) => {
    const text = readFileSync(new URL(path, root), 'utf8');
    return spellings.flatMap((each) => {
      const found = each.exec(text);
      return found === null ? [] : [`${path}: ${found[0]}`];
    });
  });
  expect(spelling).toEqual([]);
});

it('diagnoses a main snippet beside the std in the checker kit alone', () => {
  const diagnosing = sources
    .filter((path) => path !== checkKit)
    .filter((path) => snippetDiagnosis.test(readFileSync(new URL(path, root), 'utf8')));
  expect(diagnosing).toEqual([]);
});
