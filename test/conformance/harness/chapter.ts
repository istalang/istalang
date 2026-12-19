/**
 * A conformance chapter's tests (docs/work/language-coverage/design.md §2): registered by a slice
 * file named for its chapter, `<chapter>-<n>.test.ts` beside the chapter's folder (../../slices.ts),
 * one test per module for its markers, per whole program for its ending and per test of a suite.
 *
 * - Each kind is one batch (batch.ts): the chapter's checked modules diagnosed as one program,
 *   its whole programs compiled into one Definition and started each, its suites run as one test
 *   run. Every file of the tree serves imports, so a case may import a helper of another section.
 * - Everything runs as the file is collected, so a suite's tests are registered by their titles;
 *   the tests then compare what ran with what the file states.
 * - A known bug (§5) is held like any file: its markers, outcome or `failing` mark state what the
 *   toolchain does today, so a fix fails it until it states the spec's.
 * - A run updating recorded expectations (`-u`, ../../updating.ts) rewrites a file's markers or
 *   ending directive to what ran instead of failing it: for moving and re-spelling, never for
 *   writing an expectation the spec doesn't back.
 */

import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { Ending } from '../../golden/observation.ts';
import { sliceOf } from '../../slices.ts';
import { updating } from '../../updating.ts';
import { type Batch, batchOf, type CaseReport, endedIn } from './batch.ts';
import {
  endingAsStated,
  type Fit,
  fitOf,
  type Marked,
  markedIn,
  markersOf,
  withEnding,
  withMarkers,
} from './stated.ts';
import {
  type ConformanceFile,
  conformanceDirectory,
  conformanceFiles,
  conformanceModules,
  moduleKeyOf,
  runProgramOf,
} from './tree.ts';

/** What a chapter slice's file name adds to its chapter's (../../slices.ts). */
const sliceSuffix = /-\d+\.test\.ts$/u;

/** Registers the tests of the chapter slice `file` (its `import.meta.url`). */
export async function registerChapter(file: string): Promise<void> {
  const chapter = basename(fileURLToPath(file)).replace(sliceSuffix, '');
  const files = sliceOf(file).of(conformanceFiles.filter((each) => each.chapter === chapter));
  const ofKind = (kind: ConformanceFile['kind']) => files.filter((each) => each.kind === kind);
  const suiteFiles = ofKind('suite');
  const suiteBatch = batchOfFiles(suiteFiles);
  const wholeFiles = ofKind('whole');
  const wholeBatch = batchOfFiles(wholeFiles);
  // A suite and a whole program check clean as a checked module does: their warnings are marked
  // (design §2).
  const checked = [
    ...fitsOf(ofKind('checked')),
    ...fitsOf(suiteFiles, conformanceModules, suiteBatch),
    ...fitsOf(wholeFiles, conformanceModules, wholeBatch),
  ];
  const wholes = await endingsOf(wholeFiles, wholeBatch);
  const suites = await reportsOf(suiteFiles, suiteBatch);
  describe(chapter, () => {
    it.each(checked)('$name reports exactly what it marks', ({ fit }) => {
      expect(fit).toEqual({ unmarked: [], unmatched: [] });
    });
    it.each(wholes)('$name ends as it states', ({ shown, stated }) => {
      expect(shown).toEqual(stated);
    });
    it.each(suites)('$name: $title', ({ outcome }) => {
      expect(outcome.kind === 'failed' ? outcome.message : 'as marked').toBe('as marked');
    });
  });
}

/**
 * How each of `files`' diagnostics fit its markers, checked as one batch whose imports `modules`
 * serve, the tree's by default, or as `batch`, one already holding them; its markers rewritten to
 * fit when updating.
 */
export function fitsOf(
  files: readonly ConformanceFile[],
  modules: Readonly<Record<string, string>> = conformanceModules,
  batch: Batch = batchOfFiles(files, modules),
): readonly { name: string; fit: Fit | string }[] {
  return files.map(({ name, text, markers }) => {
    const reported = reportedBy(batch, name);
    if (typeof reported === 'string') {
      return { name, fit: reported };
    }
    const fit = fitOf(markers.matched, reported);
    if (updating() && (fit.unmarked.length > 0 || fit.unmatched.length > 0)) {
      writeFileSync(`${conformanceDirectory}${name}`, rewritten(name, text, reported, modules));
      return { name, fit: { unmarked: [], unmatched: [] } };
    }
    return { name, fit };
  });
}

/** `files` as one batch, whose imports `modules` serve, the tree's by default. */
function batchOfFiles(
  files: readonly ConformanceFile[],
  modules: Readonly<Record<string, string>> = conformanceModules,
): Batch {
  return batchOf(
    modules,
    files.map(({ name }) => moduleKeyOf(name)),
  );
}

/** What the file `name` reports in `batch`, by marker, or what checking it alone threw. */
function reportedBy(batch: Batch, name: string): readonly Marked[] | string {
  try {
    return markedIn(batch.diagnostics(moduleKeyOf(name)));
  } catch (error) {
    return `${name} can't be checked: ${String(error)}`;
  }
}

/**
 * `text`, the file `name`, its markers rewritten to name `reported`; throws when what it reports
 * then doesn't fit them, as where a marker line lands inside a template, for a hand to place.
 */
function rewritten(
  name: string,
  text: string,
  reported: readonly Marked[],
  modules: Readonly<Record<string, string>>,
): string {
  const marked = withMarkers(text, reported);
  const key = moduleKeyOf(name);
  const again = markedIn(batchOf({ ...modules, [key]: marked }, [key]).diagnostics(key));
  const fit = fitOf(markersOf(marked).matched, again);
  if (fit.unmarked.length > 0 || fit.unmatched.length > 0) {
    throw new Error(
      `${name}: the markers -u writes don't fit what it then reports; place them by hand`,
    );
  }
  return marked;
}

/** How a whole program ended, as its directive states an ending, or why it couldn't run. */
type Shown = Partial<Ending> | string;

/**
 * How each of `files`, whole programs run as `batch`, ended, beside how it states it ends, its
 * directive rewritten to state what it showed when updating.
 */
async function endingsOf(
  files: readonly ConformanceFile[],
  batch: Batch,
): Promise<readonly { name: string; shown: Shown; stated: Shown }[]> {
  return await Promise.all(
    files.map(async (file) => {
      const stated = runProgramOf(file)?.stated ?? 'no ending stated';
      const shown = await shownBy(batch, file);
      if (updating() && typeof shown !== 'string' && !isDeepStrictEqual(shown, stated)) {
        writeFileSync(`${conformanceDirectory}${file.name}`, withEnding(file.text, shown));
        return { name: file.name, shown, stated: shown };
      }
      return { name: file.name, shown, stated };
    }),
  );
}

/** How `file`'s run in `batch` ended, as a directive states it, or why it couldn't run. */
async function shownBy(batch: Batch, file: ConformanceFile): Promise<Shown> {
  const ended = await endedIn(batch, moduleKeyOf(file.name));
  return typeof ended === 'string' ? ended : endingAsStated(ended);
}

/** Each test of `files`' suites, run as `batch`, titled, with how it went. */
async function reportsOf(
  files: readonly ConformanceFile[],
  batch: Batch,
): Promise<readonly (CaseReport & { name: string })[]> {
  const byCase = await batch.tests();
  return files.flatMap(({ name }) => {
    const reports = byCase.get(moduleKeyOf(name)) ?? [];
    const none = {
      title: 'holds a suite',
      outcome: { kind: 'failed', message: 'It holds no suite.', trace: '', logs: [] },
    } as const;
    return (reports.length === 0 ? [none] : reports).map((report) => ({ ...report, name }));
  });
}
