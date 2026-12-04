/**
 * What a condition guarantees of its subject (types/type/conditions/conditions.ts), read without
 * building one: the questions every reader asks, below the algebra, so what reads a declared bound
 * there asks the same answers its constructor (../condition/index.ts) folds.
 */

import { sameConstraint, sameNormalForm } from '../../identity/identity.ts';
import type { Condition, Conjunction, Shape } from '../../type/conditions/conditions.ts';
import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';

/**
 * What every subject meeting `condition` meets under each alternative alike. A shape is kept for a
 * single alternative only: the fields several shapes guarantee together is no shape's spelling.
 */
export function guaranteedBy(condition: Condition): Conjunction {
  const [first, ...others] = condition.alternatives;
  if (first === undefined) {
    return emptyConjunction;
  }
  if (others.length === 0) {
    return first;
  }
  const shared = (pick: (each: Conjunction) => Type | undefined) => {
    const type = pick(first);
    return type !== undefined &&
      others.every((each) => {
        const other = pick(each);
        return other !== undefined && sameNormalForm(other, type);
      })
      ? type
      : undefined;
  };
  return {
    memberOf: shared((each) => each.memberOf),
    within: shared((each) => each.within),
    exactly: shared((each) => each.exactly),
    traits: first.traits.filter((trait) =>
      others.every((each) => each.traits.some((other) => sameConstraint(other, trait))),
    ),
    variables: [],
  };
}

/** The union every subject meeting `condition` is one member of; undefined where none is asked. */
export function memberUnionOf(condition: Condition): Type | undefined {
  return guaranteedBy(condition).memberOf;
}

/**
 * Whether a subject meeting `condition` may be a union, which a type `match` distributes (§4.6):
 * not one member of a union, and not a struct a shape asks for.
 */
export function admitsUnion(condition: Condition): boolean {
  const { memberOf, shape } = guaranteedBy(condition);
  return memberOf === undefined && shape === undefined;
}

/** The condition `shape`'s `field` must meet; undefined for a field it names none of. */
export function entryOf(shape: Shape, field: string): Condition | undefined {
  return shape.entries.find((entry) => entry.field === field)?.condition;
}

/**
 * The type whose values are every subject meeting `conjunction`: the type it must be, else the type
 * it is within (Rule 3), so what holds of that type's values holds of the subject; else undefined.
 */
export function holdingTypeOf({ exactly, within }: Conjunction): Type | undefined {
  return exactly ?? within;
}

/**
 * Whether `shape`'s other fields are of the error type, a mistake reported (`[_]: Undeclared`, or a
 * bound needing itself): it then establishes every field, each the error type, which says nothing
 * more.
 */
export function isMistaken(shape: Shape): boolean {
  if (shape.others === undefined) {
    return false;
  }
  return holdingTypeOf(guaranteedBy(shape.others))?.kind === 'error';
}

/**
 * The union `type` itself stands for one member of (§8.1): a member parameter's, the one it carries
 * or its declared one, its variable's, an associated type's its bound makes one stand so; undefined
 * for any other type, a meet or a difference over one among them included, none being one member
 * itself.
 */
export function unionStoodFor(
  type: Type,
  rules: Pick<TypeRules, 'knownBoundsOf'>,
): Type | undefined {
  return type.kind === 'parameter' || type.kind === 'variable' || type.kind === 'associated'
    ? memberUnionOf(rules.knownBoundsOf(type))
    : undefined;
}

/** Every type `condition` names, at any depth: its relations' types and its traits' arguments. */
export function typesNamedBy(condition: Condition): readonly Type[] {
  return [
    ...condition.alternatives.flatMap((each) => [
      ...[each.memberOf, each.within, each.exactly].filter((type) => type !== undefined),
      ...each.traits.flatMap((trait) => trait.arguments),
      ...(each.shape === undefined ? [] : typesNamedByShape(each.shape)),
      ...each.variables.flatMap((variable) => typesNamedBy(variable.condition)),
    ]),
  ];
}

function typesNamedByShape(shape: Shape): readonly Type[] {
  return [
    ...shape.entries.flatMap((entry) => typesNamedBy(entry.condition)),
    ...(shape.others === undefined ? [] : typesNamedBy(shape.others)),
  ];
}

/**
 * The type every subject meeting `condition` is below: the type it must be, else the union it is
 * one member of, else the type it is within, else an `any` of its traits; undefined where none.
 */
export function upperBoundOf(condition: Condition): Type | undefined {
  const { exactly, memberOf, within, traits } = guaranteedBy(condition);
  return (
    exactly ??
    memberOf ??
    within ??
    (traits.length === 0 ? undefined : { kind: 'any', constraints: traits })
  );
}

export const emptyConjunction: Conjunction = { traits: [], variables: [] };
