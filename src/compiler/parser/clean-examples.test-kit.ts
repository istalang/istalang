/**
 * Which texts tests may take as valid source: those that parse with no diagnostic. A spec example
 * may elide code with `…` or hold `...` as a placeholder, which only parsing tells from a spread, so
 * parsing is the one test of it, and every selection of clean inputs derives from it.
 */

import { specExamples } from '../../../test/corpus/spec-examples.ts';
import { parseText } from './parse.test-kit.ts';

/** Whether `text` parses as a module with no diagnostic. */
export function parsesClean(text: string): boolean {
  return parseText(text).diagnostics.length === 0;
}

/** The spec's module examples that parse clean as written. */
export const cleanModuleExamples = specExamples.filter(
  (example) => example.form === 'module' && parsesClean(example.code),
);
