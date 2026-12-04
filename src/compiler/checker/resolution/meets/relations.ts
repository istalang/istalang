/**
 * The `exactly` and `within` relations with variables (§4.6): whether a subject is the type a
 * pattern writes, or one within it, each variable binding the part standing where it is written.
 *
 * - Identity is by form: the pattern's and the subject's are one, part by part, after aliases
 *   resolve, with no conversion into a union and no one-element tuple: `Box<"a">` is no
 *   `Box<String>`.
 * - A union pattern's members holding no variable are each among the subject's members. Each member
 *   holding variables, but no variable standing whole, takes the first of the others it matches
 *   (`List<infer T>?`, or the members `Tree<infer T>` unfolds to); one variable standing whole
 *   (`infer T | None`) binds what is left, which must be something. Two standing whole can't split
 *   what is left: undecided while the subject isn't known, failing once it is.
 * - A known subject never leaves the relation undecided. One not known yet (a type parameter, or a
 *   type computed from one) decides nothing: whatever it becomes might match, unless the pattern is
 *   that very type or a variable taking it whole. A part known to differ fails it whatever the rest
 *   becomes, which is what lets a generic body skip a case (§8.1).
 * - A recursive type is related as what it unfolds to (§4.6), on either side; a pair of types met
 *   again while it is related holds, as two unfoldings equal so far stay equal, so relating ends.
 */

import { unionOf } from '../../types/algebra/index.ts';
import { isWithin } from '../../types/conditions/implication.ts';
import { pairedParts } from '../../types/fitting/fit/paired-parts.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { awaitsInstantiation, isKnown } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { partitionMembers, remainingMembers } from '../../types/parts/union-partition.ts';
import {
  type Answer,
  everyAnswer,
  firstHolding,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../../types/type/answers.ts';
import type { Type } from '../../types/type/index.ts';
import { membersOf } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { bindVariable, type Matching, mentionsVariable, tried, variableOf } from './matching.ts';

/**
 * Whether `subject` is within `pattern` (Rule 3). A pattern holding variables binds them by its form,
 * as `exactly` relates it, the subject taken whole or as the type it refines (a literal's base, a
 * difference's left side): a case's `Box<infer T>` binds what stands in the subject's `Box`. One
 * holding none is inclusion. A variable never binds through inclusion: that is inference's, which
 * nested positions join (`contract.md` §7, phase 6).
 */
export function relatesWithin(
  matching: Matching,
  pattern: Type,
  subject: Type,
  rules: TypeRules,
): Answer {
  if (!mentionsVariable(matching, pattern)) {
    return isWithin(subject, pattern, rules) ? yesAnswer : noAnswer;
  }
  const related = tried(
    matching,
    () => relatesExactly(matching, pattern, subject),
    (outcome) => outcome.kind !== 'no',
  );
  const refined = refinedOf(unaliased(subject));
  return related.kind !== 'no' || refined === undefined
    ? related
    : relatesExactly(matching, pattern, refined);
}

/** The type `type` refines, as a whole: a literal's base, a difference's left side; else none. */
function refinedOf(type: Type): Type | undefined {
  switch (type.kind) {
    case 'literal':
      return baseOf(type);
    case 'difference':
      return type.of;
    default:
      return undefined;
  }
}

/** Whether `subject` is exactly `pattern`, each variable binding its part (the banner). */
export function relatesExactly(matching: Matching, pattern: Type, subject: Type): Answer {
  return exactly(matching, unaliased(pattern), unaliased(subject));
}

/** Whether `type` is exactly `pattern`, both written through no alias (the banner). */
function exactly(matching: Matching, pattern: Type, type: Type): Answer {
  if (type.kind === 'error' || pattern.kind === 'error') {
    return yesAnswer;
  }
  const variable = variableOf(matching, pattern);
  if (variable !== undefined) {
    return bindVariable(matching, variable, type);
  }
  if (awaitsInstantiation(type) || awaitsInstantiation(pattern)) {
    return sameNormalForm(pattern, type) ? yesAnswer : pendingAnswer;
  }
  if (type.kind === 'recursive' || pattern.kind === 'recursive') {
    return matching.unfolding.relate(pattern, type, yesAnswer, (unfoldedPattern, unfoldedType) =>
      exactly(matching, unfoldedPattern, unfoldedType),
    );
  }
  if (pattern.kind === 'union') {
    return exactlyUnion(matching, pattern.members, type);
  }
  if (pattern.kind !== type.kind) {
    return noAnswer;
  }
  return exactlyByParts(matching, pattern, type);
}

function exactlyByParts(matching: Matching, pattern: Type, type: Type): Answer {
  const pairs = pairedParts(pattern, type);
  if (pairs !== undefined) {
    return everyAnswer(pairs, ({ first, second }) => exactly(matching, first, second));
  }
  switch (pattern.kind) {
    case 'nominal':
    case 'anonymous':
    case 'tuple':
    case 'function':
      return noAnswer;
    default:
      return sameOrFails(pattern, type);
  }
}

/** Yes where two types are one; else no, the types being known. */
function sameOrFails(pattern: Type, type: Type): Answer {
  return sameNormalForm(pattern, type) ? yesAnswer : noAnswer;
}

/** A union pattern (the banner): its members each among `type`'s, the variables' taking the rest. */
function exactlyUnion(matching: Matching, members: readonly Type[], type: Type): Answer {
  const { typeRules } = matching.asking.checker;
  const { open: binding, fixed } = partitionMembers(members, (key) => matching.variables.has(key));
  if (binding.length === 0) {
    return sameOrFails(unionOf(members, typeRules), type);
  }
  const given = membersOf(type);
  if (remainingMembers(fixed, given).length > 0) {
    return noAnswer;
  }
  let rest = remainingMembers(given, fixed);
  const whole = binding.filter((member) => variableOf(matching, member) !== undefined);
  for (const member of binding.filter((each) => !whole.includes(each))) {
    const taken = firstExactly(matching, member, rest);
    if (taken.index === undefined) {
      return taken.outcome;
    }
    rest = rest.filter((_, index) => index !== taken.index);
  }
  const [variable, ...others] = whole;
  if (variable === undefined) {
    return rest.length === 0 ? yesAnswer : noAnswer;
  }
  if (others.length > 0) {
    return isKnown(type) ? noAnswer : pendingAnswer;
  }
  return rest.length === 0 ? noAnswer : exactly(matching, variable, unionOf(rest, typeRules));
}

/**
 * The first of `candidates` that is exactly `pattern`, what it bound kept; else whether one might
 * once its types are known.
 */
function firstExactly(
  matching: Matching,
  pattern: Type,
  candidates: readonly Type[],
): { readonly outcome: Answer; readonly index?: number } {
  const { answer, holding } = firstHolding(candidates.entries(), ([, candidate]) =>
    tried(matching, () => exactly(matching, pattern, candidate)),
  );
  return holding === undefined ? { outcome: answer } : { outcome: answer, index: holding[0] };
}
