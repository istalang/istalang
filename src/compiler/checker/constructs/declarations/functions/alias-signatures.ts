/** An alias matches by resolved types. Positional renaming aligns type parameters before bounds, marks or slots are compared. */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import { isMethod } from '../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { awaits } from '../../../../syntax/tokens/words/qualifiers.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { kindOfFunction } from '../../../types/marks/function-kinds.ts';
import {
  equalConstraintBounds,
  substituteStructConstraint,
} from '../../../types/parts/struct-constraint.ts';
import {
  type Substitution,
  substitute,
  substituteConstraint,
  substitutionFor,
} from '../../../types/parts/substitution.ts';
import { parameterType, type Type } from '../../../types/type/index.ts';

export function sameAliasSignature(
  checker: CheckerContext,
  alias: FunctionDeclaration,
  target: FunctionDeclaration,
): boolean {
  const own = typeParametersOf(alias.typeParameters);
  const theirs = typeParametersOf(target.typeParameters);
  if (
    own.length !== theirs.length ||
    alias.isGetter !== target.isGetter ||
    isMethod(alias) !== isMethod(target) ||
    awaits(alias.qualifiers) !== awaits(target.qualifiers) ||
    alias.qualifiers.send !== target.qualifiers.send
  ) {
    return false;
  }
  const rename = substitutionFor(theirs, own.map(parameterType));
  const same = (left: Type, right: Type) =>
    sameNormalForm(left, substitute(right, rename, checker.typeRules));
  const parameters = checker.parametersOf(alias);
  const targetParameters = checker.parametersOf(target);
  return (
    own.every((parameter, index) => {
      const other = theirs[index];
      return other !== undefined && sameBounds(checker, parameter, other, rename);
    }) &&
    parameters.length === targetParameters.length &&
    parameters.every((parameter, index) => {
      const other = targetParameters[index];
      return (
        other !== undefined &&
        parameter.reference === other.reference &&
        parameter.rest?.kind === other.rest?.kind &&
        same(parameter.type, other.type)
      );
    }) &&
    same(kindOfFunction(checker, alias), kindOfFunction(checker, target)) &&
    same(checker.resultOf(alias), checker.resultOf(target))
  );
}

function sameBounds(
  checker: CheckerContext,
  alias: TypeBinder,
  target: TypeBinder,
  rename: Substitution,
): boolean {
  const { typeRules } = checker;
  const own = checker.memberUnionOf(alias);
  const bound = checker.memberUnionOf(target);
  const sameMemberBound =
    own === undefined || bound === undefined
      ? own === bound
      : sameNormalForm(own, substitute(bound, rename, typeRules));
  if (alias.isPack !== target.isPack || !sameMemberBound) {
    return false;
  }
  return equalConstraintBounds(
    { traits: checker.constraintsOf(alias), structs: checker.structConstraintsOf(alias) },
    {
      traits: checker.constraintsOf(target).map((c) => substituteConstraint(c, rename, typeRules)),
      structs: checker
        .structConstraintsOf(target)
        .map((c) => substituteStructConstraint(c, rename, typeRules)),
    },
  );
}
