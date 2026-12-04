/**
 * What earlier cases of a `match` leave of its subject (§11.3, proposal 21 Rule 14.4), which a
 * case's binder (`case v:`, `as`) has: the subject less what each case without a guard surely
 * matched, and less each member of a union no value of which reaches a later case. Several cases
 * may take a member between them (`case Ok(v)` and then `case Err(e)` of a `Result` member), which
 * is the usefulness question exhaustiveness answers. A difference takes only what a test can tell
 * apart (Rule 6), so a type no test tells apart, as a shape, is taken only with all the subject.
 * The subject keeps its own type: later cases are still judged against it.
 *
 * Whether a member is taken is decided now (`'fails'`, proposal 21 Rule 2), as all of coverage
 * reads: one past its budget stays among what is left, even asked again with the budget holding,
 * so the retry never changes what a match leaves. What is left only narrows a binder and decides
 * an `is` true, so the wider answer is sound and reports nothing.
 *
 * Of an enum's value, what earlier cases leave is also which variants it may still hold
 * (`variantsLeft`, proposal 19 Rule 3): those a value of which still reaches a later case, asked as
 * a member is (`isTakenWhole`).
 */

import type { Variants } from '../../../contexts/narrowing-facts.ts';
import { differenceOf, isTestable, takenOutOf, unionOf } from '../../../types/algebra/index.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { mustHold } from '../../../types/type/answers.ts';
import { membersOf, type Type } from '../../../types/type/index.ts';
import { neverType } from '../../../types/type/primitives.ts';
import type { CaseShape } from './exhaustiveness.ts';
import { analyzedCases } from './outside-values.ts';
import { anyShape, type Shape } from './shape-forms.ts';
import { memberShape, type ShapeChecker } from './shapes.ts';
import { variantProbesOf } from './variant-evidence.ts';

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
        !mustHold(isBelow(member, taken, rules), 'fails') &&
        (taking.length === 0 ||
          !isTakenWhole(
            checker,
            { subject, taking },
            {
              shape: subject.kind === 'union' ? memberShape(member, anyShape) : anyShape,
            },
          )),
    ),
    rules,
  );
  if (mustHold(isBelow(left, taken, rules), 'fails')) {
    return neverType;
  }
  const out = membersOf(takenOutOf(left, taken, rules)).filter(isTestable);
  return differenceOf(left, unionOf(out, rules), rules);
}

/**
 * Whether no value of `subject` of the shape `probe`, a member's or a variant's every value, reaches
 * a case after `taking`, which cover after the variants outside `possible` where given.
 */
function isTakenWhole(
  checker: ShapeChecker,
  { subject, taking }: { readonly subject: Type; readonly taking: readonly CaseShape[] },
  probe: { readonly shape: Shape; readonly possible?: Variants | undefined },
): boolean {
  const cases = [...taking, { shape: probe.shape, guarded: false }];
  const { unreachable } = analyzedCases(checker, subject, cases, probe.possible);
  return unreachable.includes(taking.length);
}

/**
 * The variants of the enum `subject` is of, of `possible` (any where undefined), a value of which
 * still reaches a case after `cases`, those of them without a guard counting; undefined for a
 * subject of no enum.
 */
export function variantsLeft(
  checker: ShapeChecker,
  subject: Type,
  possible: Variants | undefined,
  cases: readonly CaseShape[],
): Variants | undefined {
  const probes = variantProbesOf(checker.typeRules, subject);
  if (probes === undefined) {
    return undefined;
  }
  const taking = cases.filter(({ guarded }) => !guarded);
  const left = probes.filter(
    ({ name, whole }) =>
      (possible === undefined || possible.has(name)) &&
      !isTakenWhole(checker, { subject, taking }, { shape: whole, possible }),
  );
  return new Set(left.map(({ name }) => name));
}
