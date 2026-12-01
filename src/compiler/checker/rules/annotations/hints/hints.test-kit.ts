/**
 * Diagnostics as a hint words them: each one's code, span text, message and related locations, for
 * a module `main.ista` beside the std modules and any others.
 */

import { textOf } from '../../../../../foundation/text/span.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { checkedAfterStd, diagnosedAt } from '../../../../compile.test-kit.ts';
import type { Files } from '../../../../program/program.test-kit.ts';

/** Each diagnostic `text` reports as `main.ista` beside `others`: code, span text, message, and each related location. */
export function worded(text: string, others: Files = {}) {
  const program = stdProgramOf({ 'main.ista': text, ...others });
  checkedAfterStd(program);
  const { source, diagnostics } = diagnosedAt(program, 'main.ista');
  return diagnostics.map(({ code, message, span, related }) => ({
    code,
    at: textOf(source, span),
    message,
    related: related.map((each) => `${textOf(source, each.span)}: ${each.message}`),
  }));
}
