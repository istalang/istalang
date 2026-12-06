/**
 * What several conditions, or several types, have in common (§5.2 Key types): one home for a key
 * not known yet, which names one of several fields, and for a type read from a known struct by such
 * a key, which is one of several types per instantiation (`keyedCandidates`). Every question about
 * such a type is asked of each candidate, when it is asked, and keeps what every one answers: its
 * condition here (`candidatesCondition`), its associated types in known.ts
 * (`associatedDeclarationsOn`), the calls on it through a trait every one meets
 * (resolution/conformance/union-traits.ts `keyedTraitCalls`).
 *
 * - Candidates alike are that type; else, where every one is a struct type, the names of the
 *   fields they all have, each field read as the type computed from the keyed one, whose own
 *   candidates answer for it.
 */

import { distinctItems } from '../../../../../foundation/structures/equality.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { conditionOf, shapeOf, unconstrained } from '../../conditions/condition/index.ts';
import { implies } from '../../conditions/implication.ts';
import { guaranteedBy } from '../../conditions/reading/guarantees.ts';
import { sameNormalForm, sameTraitBound } from '../../identity/identity.ts';
import { isOpaque } from '../../type/computed-types.ts';
import type { Condition, Shape } from '../../type/conditions/conditions.ts';
import type { FieldMember, Type } from '../../type/index.ts';
import { withKindBounds } from '../derived/kind-bounds.ts';
import { keyMembers, keyName } from '../fields/struct-keys.ts';
import { rootImplying } from './implying.ts';

/**
 * What every one of several fields' conditions asks, as one condition: the exact type every one of
 * them gives, when they all give the same one, so a key naming any of them reads and writes that
 * type (§5.2 Key types); else the traits any of them asks that every one of them implies, so a call
 * through the key finds a witness for each field.
 */
export function commonCondition(checker: CheckerContext, each: readonly Condition[]): Condition {
  const rules = checker.typeRules;
  const shared = sharedExactly(each.map((condition) => guaranteedBy(condition).exactly));
  if (shared !== undefined) {
    return conditionOf([{ exactly: shared }], rules);
  }
  const implying = rootImplying(checker);
  const asked = each.flatMap((condition) => guaranteedBy(condition).traits);
  const traits = distinctItems(asked, sameTraitBound).filter((trait) =>
    each.every((condition) =>
      implies(condition, conditionOf([{ traits: [trait] }], rules), implying),
    ),
  );
  return conditionOf([{ traits }], rules);
}

/** The one type every one of `types` is, where they are all one; else undefined. */
function sharedExactly(types: readonly (Type | undefined)[]): Type | undefined {
  const [shared] = types;
  return shared !== undefined &&
    types.every((type) => type !== undefined && sameNormalForm(type, shared))
    ? shared
    : undefined;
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

/**
 * What a type that is one of `candidates` per instantiation meets: the one type they all are; else,
 * where every one is a struct type, the shape naming the fields they all have. An entry asks
 * nothing, so its field reads as the type computed from the keyed type (`of["name"]`), whose own
 * candidates answer what it meets only when that is asked: a struct holding itself through its
 * fields is never walked whole. An exact type meets its traits by its witnesses, which no condition
 * lists, so no trait is read off the candidates here.
 */
export function candidatesCondition(
  checker: CheckerContext,
  candidates: readonly Type[],
): Condition {
  const rules = checker.typeRules;
  const shared = sharedExactly(candidates);
  if (shared !== undefined) {
    return conditionOf([{ exactly: shared }], rules);
  }
  const names = commonFieldNames(checker, candidates);
  return names === undefined
    ? unconstrained
    : conditionOf(
        [
          {
            shape: shapeOf(
              names.map((field) => ({ field, condition: unconstrained })),
              undefined,
              rules,
            ),
          },
        ],
        rules,
      );
}

/** The names of the fields every one of `types` has, where every one is a struct type. */
function commonFieldNames(
  checker: CheckerContext,
  types: readonly Type[],
): readonly string[] | undefined {
  const fields = allFields(types.map((type) => checker.fieldsOf(type)));
  const [first, ...others] = fields ?? [];
  return first?.flatMap(({ name }) =>
    others.every((each) => each.some((field) => field.name === name)) ? [name] : [],
  );
}

function allFields(
  fields: readonly (readonly FieldMember[] | undefined)[],
): readonly (readonly FieldMember[])[] | undefined {
  return fields.every((each) => each !== undefined) ? fields : undefined;
}

/** A condition asking `shape`, its entries' kinds bound, as any shape not a binder's is. */
export function kindedShape(checker: CheckerContext, shape: Shape): Condition {
  return withKindBounds(checker, conditionOf([{ shape }], checker.typeRules), {
    subject: 'none',
    kinds: 'implied',
  });
}
