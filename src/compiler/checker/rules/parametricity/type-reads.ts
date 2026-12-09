/**
 * What a type parameter's own condition and the types naming it read of it (§8.1): where a type
 * names it only where layout ignores it, an instance can take a stand-in for it and lay out every
 * value alike (parameter-reads.ts).
 *
 * - The parameter itself, a tuple's element, a function type's parameter or result, an anonymous
 *   struct's field: their layouts never read the type.
 * - A declared type's argument, when its own layout (its fields, its shared value's, its variants',
 *   an extern type's arguments) names it so in turn, and its declared parameter there is
 *   constrained by nothing, which an argument naming a stand-in could not meet.
 * - Never inside a union, whose variants are ordered by their members' types, an `any`, computed or
 *   recursive type, a meet or a difference, which an instance reduces by its argument (`T - None`
 *   at `T = Int` is `Int`), a function type's pack or mark, or an `Instance`, whose entry writes
 *   its outcome by type.
 * - A condition reads it where it differs by more than its argument's representation: witnesses
 *   and kinds are per type.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { type TypeBinder, typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { ParameterRead } from '../../surface/parameter-reads.ts';
import { guaranteedBy, holdingTypeOf } from '../../types/conditions/reading/guarantees.ts';
import { standsForOneMember } from '../../types/fitting/member-arguments.ts';
import { mentions } from '../../types/parts/type-parts.ts';
import { valuesBehind } from '../../types/properties/handles.ts';
import { foldValue, laidOutView } from '../../types/properties/value-walk.ts';
import type { NominalType, Type } from '../../types/type/index.ts';
import { wellKnownArguments } from '../../types/type/well-known.ts';

type ConditionReader = Pick<
  CheckerContext,
  'conditionOf' | 'fieldsOf' | 'sharedValueOf' | 'typeRules'
>;

type TypeReader = ConditionReader & Pick<CheckerContext, 'variantsOf' | 'wellKnownType'>;

/**
 * The parts of `type` naming `parameter` that its layout reads by, each once, at any depth of what
 * its layout reads (types/properties/value-walk.ts `laidOutView`); a type reached again inside its
 * own layout adds nothing to what the walk so far finds.
 */
export function layoutParts(
  checker: TypeReader,
  type: Type,
  parameter: TypeBinder,
): readonly Type[] {
  const parts = foldValue<readonly Type[]>(laidOutView(checker), type, {
    again: () => [],
    own: (part) =>
      mentions(part, parameter) && !namesOpaquely(checker, part, parameter) ? [part] : [],
    join: (first, second) => [...first, ...second],
    enters: (part) => mentions(part, parameter),
  });
  return [...new Set(parts)];
}

/**
 * Whether `part`, which names `parameter`, names it opaquely itself, apart from the parts its
 * layout reads (the banner).
 */
function namesOpaquely(checker: TypeReader, part: Type, parameter: TypeBinder): boolean {
  switch (part.kind) {
    case 'parameter':
      return part.declaration === parameter && part.memberOf === undefined;
    case 'tuple':
    case 'anonymous':
      return true;
    case 'function':
      return (
        (part.pack === undefined || !mentions(part.pack, parameter)) &&
        !mentions(part.mark, parameter)
      );
    case 'nominal':
      return (
        !atConstrained(checker, part, parameter) &&
        wellKnownArguments(checker, wellKnown.instance, part) === undefined
      );
    default:
      return false;
  }
}

/** Whether `type` names `parameter` in an argument its declared parameter constrains. */
function atConstrained(
  checker: ConditionReader,
  type: NominalType,
  parameter: TypeBinder,
): boolean {
  const declared = typeParametersOf(type.entity.declaration.typeParameters);
  return type.arguments.some((argument, position) => {
    const given = declared[position];
    return (
      mentions(argument, parameter) &&
      (given === undefined || conditionReads(checker, declared, given).length > 0)
    );
  });
}

/**
 * What `parameter`'s condition among `own`'s reads of it, where it differs by more than its
 * argument's representation: a pack, a member of a union (`in`), a trait bound, a shape, within a
 * struct type whose fields a body reads by name through it (proposal 22 Rule 3) or a shared struct
 * type it reads behind (decision 38), or another of `own`'s trait bounds naming it.
 */
export function conditionReads(
  checker: ConditionReader,
  own: readonly TypeBinder[],
  parameter: TypeBinder,
): readonly ParameterRead[] {
  const guaranteed = guaranteedBy(checker.conditionOf(parameter));
  const { traits, shape } = guaranteed;
  const holding = holdingTypeOf(guaranteed);
  const at = parameter;
  return [
    ...(parameter.isPack ? [{ kind: 'pack', at } as const] : []),
    ...(standsForOneMember(parameter, checker) ? [{ kind: 'oneMember', at } as const] : []),
    ...traits.map((bound) => ({ kind: 'bound', at, bound }) as const),
    ...(shape === undefined ? [] : [{ kind: 'shape', at } as const]),
    ...(holding !== undefined &&
    (checker.fieldsOf(holding) !== undefined || valuesBehind(checker, holding) !== undefined)
      ? [{ kind: 'field', at, type: holding } as const]
      : []),
    ...own.flatMap((other) =>
      guaranteedBy(checker.conditionOf(other))
        .traits.filter(({ arguments: types }) => types.some((type) => mentions(type, parameter)))
        .map((bound) => ({ kind: 'bound', at: other, bound }) as const),
    ),
  ];
}
