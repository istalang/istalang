/**
 * Observing what a phase reported, for tests of every phase.
 *
 * A test compares codes and the source text under each span, never messages or offsets, so it
 * reads as the source it checks and survives rewording.
 */

import type { SourceText } from '../text/source-text.ts';
import { type Span, textOf } from '../text/span.ts';
import { type Diagnostic, isError } from './diagnostic.ts';

export interface Reported {
  readonly codes: readonly number[];
  readonly spanTexts: readonly string[];
}

/**
 * Which of a phase's codes a test reads: every one in order, the errors alone (what stops a program
 * from compiling), or each code once, ascending.
 */
export type CodeSelection = 'all' | 'errors' | 'distinct';

type Diagnostics = readonly Diagnostic<unknown, string>[];

const selections = {
  all: (diagnostics: Diagnostics) => diagnostics.map(({ code }) => code),
  errors: (diagnostics: Diagnostics) => diagnostics.filter(isError).map(({ code }) => code),
  distinct: (diagnostics: Diagnostics) =>
    [...new Set(diagnostics.map(({ code }) => code))].sort((left, right) => left - right),
} satisfies Record<CodeSelection, (diagnostics: Diagnostics) => readonly number[]>;

/** The codes of `diagnostics` that `selection` keeps: the one reader of codes every test goes through. */
export function codesIn(
  diagnostics: Diagnostics,
  selection: CodeSelection = 'all',
): readonly number[] {
  return selections[selection](diagnostics);
}

/** The codes of `diagnostics`, and the text of `source` under each span. */
export function reportedIn(
  source: SourceText,
  diagnostics: readonly Diagnostic<Span, string>[],
): Reported {
  return {
    codes: codesIn(diagnostics),
    spanTexts: diagnostics.map((diagnostic) => textOf(source, diagnostic.span)),
  };
}

/** What a phase reported when it reported nothing. */
export const reportedNothing: Reported = { codes: [], spanTexts: [] };

/** What a phase reported when it reported `code` once, over `spanText`. */
export function reportedOnce(code: number, spanText: string): Reported {
  return { codes: [code], spanTexts: [spanText] };
}
