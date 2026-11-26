/**
 * What proposal 19's end-to-end tests add to `narrowing.test-kit.ts`: a one-function module's
 * source, and the codes a program is reported with but for 5009 (a `let` never reassigned), which
 * programs written to test a `let`'s narrowing don't mean to avoid.
 */

import { reported } from './checker/check.test-kit.ts';

const neverReassigned = 5009;

/** The codes the module `source` is reported with, but 5009. */
export const codes = (source: string): readonly number[] =>
  reported(source).codes.filter((code) => code !== neverReassigned);

/** The lines of `fn f(<params>) -> <result>` with `body` indented under it. */
export const fn = (params: string, result: string, ...body: readonly string[]): string =>
  `fn f(${params}) -> ${result}:\n${body.map((line) => `  ${line}`).join('\n')}\n`;
