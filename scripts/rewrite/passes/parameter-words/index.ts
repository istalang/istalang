/**
 * The pass writing the parameter words a function's body asks for (proposal 25B, rule 4): `esc` on
 * a parameter a function keeps or calls after the call, and a `clone` where a lambda keeps a plain
 * parameter its function type says it doesn't (checker-fixes.ts).
 *
 * - **Only these:** a word the body never needs, or one its type takes none of, is a warning or an
 *   error a person decides, since a test may write it on purpose.
 * - **Rounds:** writing `esc` on one function can make a caller keep what it passes on, as deep as
 *   a chain of keeping callers goes.
 * - **Left alone:** the std, the example projects, and the tests of the words and their fixes,
 *   which write a keep without its word on purpose.
 */

import { checkerDiagnostics } from '../../../../src/compiler/checker/diagnostics/index.ts';
import { checkerFixesPass } from '../checker-fixes.ts';

export const parameterWords = checkerFixesPass({
  rule: 'parameter words',
  codes: new Set([
    checkerDiagnostics.keptPlainParameter.code,
    checkerDiagnostics.functionParameterEscapes.code,
    checkerDiagnostics.lambdaKeepsParameter.code,
  ]),
  leftAlone: [
    'src/stdlib/',
    'examples/',
    'src/compiler/checker/rules/words/',
    'src/editor/language-service/quick-fixes/',
  ],
  rounds: 8,
});
