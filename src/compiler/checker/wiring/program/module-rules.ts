/**
 * The program-wide rules a module's check runs (module-checks.ts), built once over the
 * checker: the expansion of functions, which the checker asks too (`expandingRunBy`), the noted
 * checks, and the rules reading the lifetimes analysis (lends, parameter words, mocks, copies),
 * which all share its one `Lifetimes`.
 */

import type { Expansion } from '../../constructs/declarations/expansion/functions.ts';
import type { ModuleRules } from '../../constructs/declarations/module-checks.ts';
import type { NotedChecks } from '../../constructs/declarations/noted-checks/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { Copies } from '../../rules/copies/copies.ts';
import { Lends } from '../../rules/lends/lends.ts';
import type { Lifetimes } from '../../rules/lifetimes/lifetimes.ts';
import { MockFits } from '../../rules/testing/mock-fits.ts';
import { Words } from '../../rules/words/words.ts';

/** The rules of `checker`'s module checks, over its `expansion`, `notedChecks` and `lifetimes`. */
export function moduleRulesOf(
  checker: CheckerContext,
  {
    expansion,
    notedChecks,
    lifetimes,
  }: {
    readonly expansion: Expansion;
    readonly notedChecks: NotedChecks;
    readonly lifetimes: Lifetimes;
  },
): ModuleRules {
  return {
    expansion,
    notedChecks,
    lifetimes,
    lends: new Lends(checker, lifetimes),
    words: new Words(checker, lifetimes),
    mockFits: new MockFits(checker, lifetimes),
    copies: new Copies(checker, lifetimes),
  };
}
