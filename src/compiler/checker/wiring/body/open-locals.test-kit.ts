/**
 * Programs for the tests of a body's open locals (proposal 21, Rule 3): a local's uses written as a
 * function's body lines.
 */

/** `body`'s lines as the body of `fn f() -> Int`, after `prelude`. */
export const inF = (body: readonly string[], prelude = '') =>
  `${prelude}fn f() -> Int:\n${body.map((line) => `  ${line}`).join('\n')}`;
