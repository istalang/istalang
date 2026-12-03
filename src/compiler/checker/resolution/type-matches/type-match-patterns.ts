/**
 * Whether a type `match` case's pattern matches a type (§4.6), and what its `infer` variables
 * bind.
 *
 * - Matching is exact: the pattern's form and the type's are one, part by part, after aliases
 *   resolve, with no conversion into a union and no one-element tuple. The one exception: a
 *   literal type matched whole, as the subject or the member a union distributes, matches a
 *   pattern naming its base type when it doesn't match exactly. Inside another type it is a part
 *   of a different type: `Box<"a">` is no `Box<String>`.
 * - A variable binds the part standing where it is written; standing again, it must be that part.
 * - A union pattern's members holding no variable are each among the type's members. Each member
 *   holding variables, but no variable standing whole, takes the first of the others it matches
 *   (`List<infer T>?`, or the members `Tree<infer T>` unfolds to); one variable standing whole
 *   (`infer T | None`) binds what is left, which must be something. Two standing whole can't split
 *   what is left: undecided while the type isn't known, a failed case once it is.
 * - A known type never leaves a case undecided: it matches or fails, so a type `match` given one
 *   always reduces. A variable an undecided pattern bound nothing to is undecided too.
 * - A type not known yet (a type parameter, or a type computed from one) decides nothing: whatever
 *   it becomes might match, so a pattern meeting one is undecided, unless the pattern is that very
 *   type or a variable taking it whole. A part known to differ fails the case whatever the rest
 *   becomes, which is what lets a generic body skip a case (§8.1).
 * - A variable's constraints, and a struct constraint, are judged as conformance judges them,
 *   reporting nothing: not meeting one fails the case, which is no error.
 * - A recursive type is matched as what it unfolds to (§4.6), on either side; a pair of types met
 *   again while it is matched holds, as two unfoldings equal so far stay equal, so matching ends.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { searchSite } from '../../contexts/use-site.ts';
import { unionOf } from '../../types/algebra/index.ts';
import { substituteCondition } from '../../types/conditions/condition/index.ts';
import { guaranteedBy } from '../../types/conditions/reading/guarantees.ts';
import { pairedParts } from '../../types/fitting/fit/paired-parts.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { awaitsInstantiation, isKnown } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { constraintOn } from '../../types/parts/substitution.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { partitionMembers, remainingMembers } from '../../types/parts/union-partition.ts';
import { shapeOfStructModel } from '../../types/traits/conditions/known.ts';
import { type Meets, structShortfall } from '../../types/traits/conditions/shortfalls.ts';
import { isStructType } from '../../types/traits/fields/struct-keys.ts';
import {
  type Answer,
  everyAnswer,
  everyAsked,
  firstHolding,
  mustHold,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../../types/type/answers.ts';
import { unfolded } from '../../types/type/computed-types.ts';
import type { StructConstraintModel } from '../../types/type/fields/struct-constraint-model.ts';
import type { OpenKey, Type } from '../../types/type/index.ts';
import { membersOf } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import type { CasePatternForm } from '../../types/written/matches/type-match.ts';
import { silentMeets } from '../conformance/conformance.ts';

/** A case's variables, and what they have bound so far. */
interface Matching {
  readonly checker: CheckerContext;
  readonly variables: ReadonlySet<TypeBinder>;
  readonly bound: Map<TypeBinder, Type>;
  readonly meets: Meets;
  /** The pairs of types holding recursion being matched, which hold when met again. */
  readonly unfolding: UnfoldingPairs;
}

/**
 * Whether `pattern`, a case's, matches `type`, and what each of the case's `variables` binds, in
 * `bound`: every one, when it matches.
 */
export function matchCase(
  checker: CheckerContext,
  pattern: CasePatternForm,
  variables: readonly TypeBinder[],
  type: Type,
): { readonly outcome: Answer; readonly bound: ReadonlyMap<TypeBinder, Type> } {
  const matching: Matching = {
    checker,
    variables: new Set(variables),
    bound: new Map(),
    meets: silentMeets(searchSite(checker)),
    unfolding: new UnfoldingPairs(),
  };
  const outcome = everyAsked([
    () => matchPattern(matching, pattern, type),
    ...variables.map(
      (variable) => () => variableMeets(matching, variable, matching.bound.get(variable)),
    ),
  ]);
  return { outcome, bound: matching.bound };
}

function matchPattern(matching: Matching, pattern: CasePatternForm, type: Type): Answer {
  switch (pattern.kind) {
    case 'any':
      return yesAnswer;
    case 'type':
      return matchWhole(matching, unaliased(pattern.type), unaliased(type));
    case 'struct':
      return matchStruct(matching, pattern.constraint, unfolded(unaliased(type)));
    default: {
      const unhandled: never = pattern;
      return unhandled;
    }
  }
}

/**
 * Whether `pattern` matches `type`, the type matched whole: a type refining another by its values,
 * a literal its base and a difference its left side (proposal 21, Rule 9), by that one too, once it
 * fails exactly, what the failed try bound undone (the banner).
 */
function matchWhole(matching: Matching, pattern: Type, type: Type): Answer {
  const outcome = tried(matching, () => matchType(matching, pattern, type));
  const refined = refinedOf(type);
  // Kept open: a yes or a not yet is returned as it is, only a no is asked of the refined type.
  if (outcome.kind !== 'no' || refined === undefined) {
    return outcome;
  }
  return matchType(matching, pattern, refined);
}

/**
 * The type `type` refines, matched whole: a literal's base, a difference's left side; none for any
 * other type, a meet's value being a value of every part, not of one it refines.
 */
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

/** What `attempt` gives, what it bound undone unless it matched: a failed try binds nothing. */
function tried(matching: Matching, attempt: () => Answer): Answer {
  const before = new Map(matching.bound);
  const outcome = attempt();
  if (!mustHold(outcome, 'fails')) {
    matching.bound.clear();
    for (const [variable, bound] of before) {
      matching.bound.set(variable, bound);
    }
  }
  return outcome;
}

/** Whether the type `pattern` matches `type`, both written through no alias (the banner). */
function matchType(matching: Matching, pattern: Type, type: Type): Answer {
  if (type.kind === 'error' || pattern.kind === 'error') {
    return yesAnswer;
  }
  if (pattern.kind === 'parameter' && matching.variables.has(pattern.declaration as TypeBinder)) {
    return bindVariable(matching, pattern.declaration as TypeBinder, type);
  }
  if (awaitsInstantiation(type) || awaitsInstantiation(pattern)) {
    return sameNormalForm(pattern, type) ? yesAnswer : pendingAnswer;
  }
  if (type.kind === 'recursive' || pattern.kind === 'recursive') {
    return matchUnfolded(matching, pattern, type);
  }
  if (pattern.kind === 'union') {
    return matchUnion(matching, pattern.members, type);
  }
  if (pattern.kind !== type.kind) {
    return noAnswer;
  }
  return matchParts(matching, pattern, type);
}

/** Whether `pattern` matches `type`, one of them recursive, as they unfold (the banner). */
function matchUnfolded(matching: Matching, pattern: Type, type: Type): Answer {
  return matching.unfolding.relate(pattern, type, yesAnswer, (unfoldedPattern, unfoldedType) =>
    matchType(matching, unfoldedPattern, unfoldedType),
  );
}

function matchParts(matching: Matching, pattern: Type, type: Type): Answer {
  const pairs = pairedParts(pattern, type);
  if (pairs !== undefined) {
    return everyAnswer(pairs, ({ first, second }) => matchType(matching, first, second));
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

/** A match where two types are one; else no match, the types being known. */
function sameOrFails(pattern: Type, type: Type): Answer {
  return sameNormalForm(pattern, type) ? yesAnswer : noAnswer;
}

/**
 * A union pattern (the banner): its members each among `type`'s, the variables' taking the rest.
 */
function matchUnion(matching: Matching, members: readonly Type[], type: Type): Answer {
  const { typeRules } = matching.checker;
  const { open: binding, fixed } = partitionMembers(members, (key) =>
    isCaseVariable(matching, key),
  );
  if (binding.length === 0) {
    return sameOrFails(unionOf(members, typeRules), type);
  }
  const given = membersOf(type);
  if (remainingMembers(fixed, given).length > 0) {
    return noAnswer;
  }
  let rest = remainingMembers(given, fixed);
  const whole = binding.filter((member) => isVariable(matching, member));
  for (const member of binding.filter((each) => !whole.includes(each))) {
    const taken = firstMatched(matching, member, rest);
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
  return rest.length === 0 ? noAnswer : matchType(matching, variable, unionOf(rest, typeRules));
}

/**
 * The first of `candidates` `pattern` matches, what it bound kept; else whether one might once
 * its types are known.
 */
function firstMatched(
  matching: Matching,
  pattern: Type,
  candidates: readonly Type[],
): { readonly outcome: Answer; readonly index?: number } {
  const { answer, holding } = firstHolding(candidates.entries(), ([, candidate]) =>
    tried(matching, () => matchType(matching, pattern, candidate)),
  );
  return holding === undefined ? { outcome: answer } : { outcome: answer, index: holding[0] };
}

/** Whether `type` is a variable of the case, standing whole. */
function isVariable(matching: Matching, type: Type): boolean {
  return type.kind === 'parameter' && matching.variables.has(type.declaration as TypeBinder);
}

/** A variable taking `type` whole, or, standing again, finding the part it bound there. */
function bindVariable(matching: Matching, variable: TypeBinder, type: Type): Answer {
  const bound = matching.bound.get(variable);
  if (bound === undefined) {
    matching.bound.set(variable, type);
    return yesAnswer;
  }
  if (sameNormalForm(bound, type)) {
    return yesAnswer;
  }
  return isKnown(bound) && isKnown(type) ? noAnswer : pendingAnswer;
}

/**
 * `case struct …:` (§4.6): a struct type meeting the constraint, its entries' variables binding
 * the fields' types; a type not known yet matches when its own constraints imply it.
 */
function matchStruct(matching: Matching, constraint: StructConstraintModel, type: Type): Answer {
  const { checker } = matching;
  const binding = constraint.named.filter(({ rule }) => ruleMentionsVariable(matching, rule));
  const plain: StructConstraintModel = {
    named: constraint.named.filter((entry) => !binding.includes(entry)),
    others:
      constraint.others !== undefined && ruleMentionsVariable(matching, constraint.others)
        ? undefined
        : constraint.others,
  };
  if (awaitsInstantiation(type)) {
    const free = binding.length === 0 && plain.others === constraint.others;
    return free &&
      structShortfall(checker, type, shapeOfStructModel(checker, plain), matching.meets) ===
        undefined
      ? yesAnswer
      : pendingAnswer;
  }
  if (
    !isStructType(type) ||
    structShortfall(checker, type, shapeOfStructModel(checker, plain), matching.meets) !== undefined
  ) {
    return noAnswer;
  }
  const fields = checker.fieldsOf(type) ?? [];
  const named = new Set(constraint.named.map(({ name }) => name));
  const fieldType = (name: string) => fields.find((field) => field.name === name)?.type;
  const { others } = constraint;
  const bindsOthers = others !== undefined && plain.others === undefined;
  return everyAsked([
    ...binding.map((entry) => () => {
      const found = fieldType(entry.name);
      return found === undefined || entry.rule.kind !== 'type'
        ? noAnswer
        : matchType(matching, unaliased(entry.rule.type), unaliased(found));
    }),
    ...(bindsOthers && others.kind === 'type'
      ? fields
          .filter((field) => !named.has(field.name))
          .map((field) => () => matchType(matching, unaliased(others.type), unaliased(field.type)))
      : []),
  ]);
}

/** Whether a variable, bound to `type`, meets its constraints (§4.6), as a case requires. */
function variableMeets(matching: Matching, variable: TypeBinder, type: Type | undefined): Answer {
  if (type === undefined) {
    // Bound nothing: its pattern is undecided, which decides the case.
    return pendingAnswer;
  }
  const { checker } = matching;
  const rules = checker.typeRules;
  const { traits, shape } = guaranteedBy(
    substituteCondition(checker.conditionOf(variable), new Map([[variable, type]]), rules),
  );
  const traitsMet = traits.every((trait) => matching.meets(type, constraintOn(trait, type, rules)));
  const shapeMet =
    shape === undefined || structShortfall(checker, type, shape, matching.meets) === undefined;
  if (traitsMet && shapeMet) {
    return yesAnswer;
  }
  return awaitsInstantiation(type) ? pendingAnswer : noAnswer;
}

function isCaseVariable(matching: Matching, key: OpenKey): boolean {
  return matching.variables.has(key as TypeBinder);
}

function mentionsVariable(matching: Matching, type: Type): boolean {
  return openKeysIn(type).some((each) => isCaseVariable(matching, each));
}

function ruleMentionsVariable(
  matching: Matching,
  rule: StructConstraintModel['named'][number]['rule'],
): boolean {
  return rule.kind === 'type' && mentionsVariable(matching, rule.type);
}
