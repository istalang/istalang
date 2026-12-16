/**
 * The judge's one policy for a variable nothing binds once its alternative's relations hold
 * (./index.ts `Unbound`): it stands for an error only where one stands in the question, and leaves
 * the question undecided elsewhere. The condition is built by hand, its variable moved out of every
 * relation, as no written condition leaves one so: the policy is what keeps such a question from
 * being met by an error nothing reported.
 */

import { describe, expect, it } from 'vitest';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { parameterTypesOf } from '../../check.test-kit.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { knownOf } from '../../types/traits/conditions/known.ts';
import type { Condition, Conjunction } from '../../types/type/conditions/conditions.ts';
import type { Type } from '../../types/type/index.ts';
import { errorType, intType } from '../../types/type/primitives.ts';
import { ProgramChecker } from '../../wiring/program/program-checker.ts';
import { silentAsking } from '../conformance/conformance.ts';
import { meets } from './index.ts';

const program = stdProgramOf({
  'main.ista': ['struct Box<T> { v: T }', 'fn f<T: Box<_>>(t: T): ()'].join('\n'),
});
const checker = new ProgramChecker(program);
const asking = silentAsking(searchSite(checker));

/** `T: Box<_>`'s alternative with its `_` bound by no relation: within `Int` alone. */
function unboundCondition(): Condition {
  const [parameter] = parameterTypesOf(checker, program, 'f') as [Type];
  const known = knownOf(checker, parameter);
  const [alternative] = known.alternatives as [Conjunction];
  if (alternative.variables.length !== 1) {
    unreachable('`Box<_>` finds one variable.');
  }
  return { ...known, alternatives: [{ ...alternative, within: intType }], key: 'unbound _' };
}

describe('a variable no relation binds', () => {
  it('leaves a question with no error in it undecided', () => {
    expect(meets(intType, unboundCondition(), asking).kind).toBe('notYet');
  });

  it('stands for the error standing in the subject, which meets anything', () => {
    const met = meets(errorType, unboundCondition(), asking);
    expect(met.kind).toBe('yes');
    expect(met.kind === 'yes' && [...met.bound.values()]).toEqual([errorType]);
  });
});
