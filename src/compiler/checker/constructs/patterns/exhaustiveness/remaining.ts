/**
 * What earlier cases of a `match` leave of its subject (§11.3, proposal 21 Rule 14.4), which a
 * case's binder (`case v:`, `as`) has: the subject less what each case without a guard surely
 * matched, and less each member of a union no value of which reaches a later case. Several cases
 * may take a member between them (`case Ok(v)` and then `case Err(e)` of a `Result` member), which
 * is the usefulness question exhaustiveness answers. A difference takes only what a test can tell
 * apart (Rule 6), so a type no test tells apart, as a shape, is taken only with all the subject.
 * The subject keeps its own type: later cases are still judged against it.
 *
 * Whether a member is taken is decided now (`mustHold` with the rules' budget reading, proposal 21
 * Rule 2): one past its budget stays among what is left. What is left only narrows a binder and
 * decides an `is` true, so the wider answer is sound and reports nothing; asked again with the
 * budget holding, it would take a member no case takes and report a program that checks.
 */

import { differenceOf, isTestable, unionOf } from '../../../types/algebra/index.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { budgetReadingOf, mustHold } from '../../../types/type/answers.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import { neverType } from '../../../types/type/primitives.ts';
import { anyShape, type CaseShape } from './exhaustiveness.ts';
import { analyzedCases } from './outside-values.ts';
import { memberShape, type ShapeChecker } from './shapes.ts';

/**
 * A case as a later case's remaining type reads it: beside its shape, what it surely matches,
 * nothing where a guard may refuse it; a case whose shape acts as a guard still surely matches
 * what its pattern does (`case Int` on an `any` value).
 */
export interface TakingCase extends CaseShape {
  readonly surely: Type;
}

/** What remains of `subject` for the case after `cases`, those of them without a guard counting. */
export function remainingOf(
  checker: ShapeChecker,
  subject: Type,
  cases: readonly TakingCase[],
): Type {
  const taking = cases.filter(({ guarded }) => !guarded);
  const rules = checker.typeRules;
  const taken = unionOf(
    cases.map(({ surely }) => surely),
    rules,
  );
  const members = subject.kind === 'union' ? subject.members : [subject];
  const left = unionOf(
    members.filter(
      (member) =>
        !mustHold(isBelow(member, taken, rules), budgetReadingOf(rules)) &&
        (taking.length === 0 || !isTakenWhole(checker, subject, taking, member)),
    ),
    rules,
  );
  if (mustHold(isBelow(left, taken, rules), budgetReadingOf(rules))) {
    return neverType;
  }
  return differenceOf(left, unionOf(membersOf(taken).filter(isTestable), rules), rules);
}

/**
 * Whether no value of `member`, of `subject` or the subject itself, reaches a case after `taking`.
 */
function isTakenWhole(
  checker: ShapeChecker,
  subject: Type,
  taking: readonly CaseShape[],
  member: Type,
): boolean {
  const probe = {
    shape: subject.kind === 'union' ? memberShape(member, anyShape) : anyShape,
    guarded: false,
  };
  const { unreachable } = analyzedCases(checker, subject, [...taking, probe]);
  return unreachable.includes(taking.length);
}
