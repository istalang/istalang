/**
 * What several conditions, or several types, have in common (§5.2 Key types): one home for a key
 * not known yet, which names one of several fields, and for a type read from a known struct by such
 * a key, which is one of several types per instantiation (`keyedCandidates`). Every question about
 * such a type is asked of each candidate and keeps what every one answers: its condition here
 * (`candidatesCondition`), its associated types in known.ts (`associatedDeclarationsOn`).
 *
 * - Exact types alike are that type; else the traits any asks that every one implies, and where
 *   every one is a struct type, the fields they all have, each meeting what its types share.
 */

import { distinctItems } from '../../../../../foundation/structures/equality.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { conditionOf, shapeOf } from '../../conditions/condition/index.ts';
import { implies } from '../../conditions/implication.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { sameNormalForm, sameTraitBound } from '../../identity/identity.ts';
import { isOpaque } from '../../type/computed-types.ts';
import type { Condition, Shape } from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';
import { withKindBounds } from '../derived/kind-bounds.ts';
import { keyMembers, keyName } from '../fields/struct-keys.ts';
import { rootImplying } from './implying.ts';

/**
 * What every one of several fields' conditions asks, as one condition: the exact type every one of
 * them gives, when they all give the same one, so a key naming any of them reads and writes that
 * type (§5.2 Key types); else the traits any of them asks that every one of them implies, an exact
 * type by its own witnesses, so a call through the key finds a witness for each field, and where
 * each gives a struct type, the fields they all have (`commonShape`).
 */
export function commonCondition(checker: CheckerContext, each: readonly Condition[]): Condition {
  const rules = checker.typeRules;
  const exact = each.map((condition) => guaranteedBy(condition).exactly);
  const [shared] = exact;
  if (
    shared !== undefined &&
    exact.every((type) => type !== undefined && sameNormalForm(type, shared))
  ) {
    return conditionOf([{ exactly: shared }], rules);
  }
  const implying = rootImplying(checker);
  const asked = each.flatMap((condition) => guaranteedBy(condition).traits);
  const traits = distinctItems(asked, sameTraitBound).filter((trait) =>
    each.every((condition) =>
      implies(condition, conditionOf([{ traits: [trait] }], rules), implying),
    ),
  );
  const shape = commonShape(checker, exact);
  return conditionOf(
    shape === undefined ? [{ traits }] : [{ traits }, kindedShape(checker, shape)],
    rules,
  );
}

/**
 * The shape of the fields every one of `types` has, each meeting what their types have in common,
 * where every one is a struct type; else undefined.
 */
function commonShape(
  checker: CheckerContext,
  types: readonly (Type | undefined)[],
): Shape | undefined {
  const fields = types.map((type) => (type === undefined ? undefined : checker.fieldsOf(type)));
  const [first, ...others] = fields;
  if (first === undefined || !others.every((each) => each !== undefined)) {
    return undefined;
  }
  const entries = first.flatMap(({ name, type }) => {
    const alike = allDefined(
      others.map((each) => each?.find((field) => field.name === name)?.type),
    );
    return alike === undefined
      ? []
      : [{ field: name, condition: candidatesCondition(checker, [type, ...alike]) }];
  });
  return shapeOf(entries, undefined, checker.typeRules);
}

/**
 * The types `type` is one of per instantiation, where it is read from a known struct by a key not
 * known yet: a field such a key names, each field it may name; an associated type or a named field
 * of such a type, each one's (§5.2). Undefined for any other type, or where one has none. Every
 * question about such a type is asked of these: what it meets (`candidatesCondition`) and the
 * associated types it has (`associatedDeclarationsOn`).
 */
export function keyedCandidates(checker: CheckerContext, type: Type): readonly Type[] | undefined {
  switch (type.kind) {
    case 'field':
      return fieldCandidates(checker, type.of, type.key);
    case 'associated':
      return eachCandidate(checker, type.of, (candidate) =>
        checker.typeRules.associatedType(candidate, type.name),
      );
    default:
      return undefined;
  }
}

/** The field `key` names in `of` per instantiation, as `keyedCandidates` reads a field. */
export function fieldCandidates(
  checker: CheckerContext,
  of: Type,
  key: Type,
): readonly Type[] | undefined {
  if (!isOpaque(of) && isOpaque(key)) {
    return allDefined(
      keyMembers(checker, key).map((member) => {
        const name = keyName(member);
        return name === undefined ? undefined : checker.fieldNamed(of, name)?.member.type;
      }),
    );
  }
  return keyName(key) === undefined
    ? undefined
    : eachCandidate(checker, of, (candidate) => checker.typeRules.fieldType(candidate, key));
}

/** `read` of each type `of` is one of (`keyedCandidates`); undefined where one reads none. */
function eachCandidate(
  checker: CheckerContext,
  of: Type,
  read: (candidate: Type) => Type | undefined,
): readonly Type[] | undefined {
  const candidates = keyedCandidates(checker, of);
  return candidates === undefined ? undefined : allDefined(candidates.map(read));
}

function allDefined(types: readonly (Type | undefined)[]): readonly Type[] | undefined {
  return types.every((type) => type !== undefined) ? types : undefined;
}

/** What a type that is one of `candidates` per instantiation meets: what they have in common. */
export function candidatesCondition(
  checker: CheckerContext,
  candidates: readonly Type[],
): Condition {
  return commonCondition(
    checker,
    candidates.map((type) => conditionOf([{ exactly: type }], checker.typeRules)),
  );
}

/** A condition asking `shape`, its entries' kinds bound, as any shape not a binder's is. */
export function kindedShape(checker: CheckerContext, shape: Shape): Condition {
  return withKindBounds(checker, conditionOf([{ shape }], checker.typeRules), {
    subject: 'none',
    kinds: 'implied',
  });
}
