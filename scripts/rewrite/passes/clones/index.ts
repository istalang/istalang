/**
 * The pass writing the `clone`s rule 2 asks for (proposal 25B): around each expression where a
 * second holder of a value appears that a write later copies, or a value is kept twice in one
 * holder (checker-fixes.ts).
 *
 * - **Only these:** a `clone` counting for nothing is a warning a person decides.
 * - **Rounds:** a `clone` written makes its value a holder of its own, which can leave the next
 *   holder's demand standing alone; two rounds settle what one write chain asks.
 * - **Left alone:** the std, written by hand to what the rule asks; the example projects; and the
 *   tests of the rule and its fixes, which write demands on purpose.
 */

import { checkerDiagnostics } from '../../../../src/compiler/checker/diagnostics/index.ts';
import { checkerFixesPass } from '../checker-fixes.ts';

export const clones = checkerFixesPass({
  rule: 'clones',
  codes: new Set([checkerDiagnostics.extraHolder.code, checkerDiagnostics.keptTwice.code]),
  leftAlone: [
    'src/stdlib/',
    'examples/',
    'src/compiler/checker/rules/copies/',
    'src/editor/language-service/quick-fixes/',
  ],
  rounds: 4,
});
