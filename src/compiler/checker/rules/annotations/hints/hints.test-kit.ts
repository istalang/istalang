/**
 * Diagnostics as a hint words them: each one's code, span text, message and related locations, for
 * a module `main.ista` beside the std modules and any others.
 */

import { textOf } from '../../../../../foundation/text/span.ts';
import type { Files } from '../../../../program/program.test-kit.ts';
import { diagnosedMain } from '../../../check.test-kit.ts';

/** Each diagnostic `text` reports as `main.ista` beside `others`: code, span text, message, and each related location. */
export function worded(text: string, others: Files = {}) {
  const { source, diagnostics } = diagnosedMain(text, others);
  return diagnostics.map(({ code, message, span, related }) => ({
    code,
    at: textOf(source, span),
    message,
    related: related.map((each) => `${textOf(source, each.span)}: ${each.message}`),
  }));
}
