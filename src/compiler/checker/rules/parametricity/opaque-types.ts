/**
 * Where a type names a type parameter only where layout ignores it (§8.1): what lets an instance
 * take a stand-in for it and lay out every value alike (opaque-parameters.ts).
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
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { guaranteedBy, holdingTypeOf } from '../../types/conditions/reading/guarantees.ts';
import { standsForOneMember } from '../../types/fitting/member-arguments.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { valuesBehind } from '../../types/properties/handles.ts';
import { foldValue, laidOutView } from '../../types/properties/value-walk.ts';
import type { NominalType, ParameterKey, Type } from '../../types/type/index.ts';
import { wellKnownArguments } from '../../types/type/well-known.ts';

export type TypeReader = Pick<
  CheckerContext,
  'conditionOf' | 'fieldsOf' | 'sharedValueOf' | 'typeRules' | 'variantsOf' | 'wellKnownType'
>;

/**
 * Whether `type` names `parameter` only where layout ignores it, at any depth of what its layout
 * reads (types/properties/value-walk.ts `laidOutView`): a type reached again inside its own layout
 * adds nothing to what the walk so far finds.
 */
export function opaquelyNamed(checker: TypeReader, type: Type, parameter: TypeBinder): boolean {
  return foldValue<boolean>(laidOutView(checker), type, {
    again: () => true,
    own: (part) => !names(part, parameter) || namesOpaquely(checker, part, parameter),
    join: (first, second) => first && second,
    enters: (part) => names(part, parameter),
    settled: (opaque) => !opaque,
  });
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
        (part.pack === undefined || !names(part.pack, parameter)) && !names(part.mark, parameter)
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
function atConstrained(checker: TypeReader, type: NominalType, parameter: TypeBinder): boolean {
  const declared = typeParametersOf(type.entity.declaration.typeParameters);
  return type.arguments.some((argument, position) => {
    const given = declared[position];
    return (
      names(argument, parameter) && (given === undefined || isConstrained(checker, declared, given))
    );
  });
}

/**
 * Whether `parameter`, one of `own`, differs by more than its argument's representation: it is
 * constrained, within a struct type whose fields a body reads by name through it (proposal 22
 * Rule 3) or a shared struct type it reads behind (decision 38), a mark's (`in`) or a pack, or
 * another of `own`'s constraints names it.
 */
export function isConstrained(
  checker: Pick<CheckerContext, 'conditionOf' | 'fieldsOf' | 'sharedValueOf' | 'typeRules'>,
  own: readonly TypeBinder[],
  parameter: TypeBinder,
): boolean {
  const guaranteed = guaranteedBy(checker.conditionOf(parameter));
  const { traits, shape } = guaranteed;
  const holding = holdingTypeOf(guaranteed);
  return (
    parameter.isPack ||
    standsForOneMember(parameter, checker) ||
    traits.length > 0 ||
    shape !== undefined ||
    (holding !== undefined &&
      (checker.fieldsOf(holding) !== undefined || valuesBehind(checker, holding) !== undefined)) ||
    own.some((other) =>
      guaranteedBy(checker.conditionOf(other)).traits.some(({ arguments: types }) =>
        types.some((type) => names(type, parameter)),
      ),
    )
  );
}

/** Whether `type` names `parameter`. */
export function names(type: Type, parameter: ParameterKey): boolean {
  return openKeysIn(type).includes(parameter);
}
