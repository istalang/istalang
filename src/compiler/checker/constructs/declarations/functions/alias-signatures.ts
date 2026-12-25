/** An alias matches by resolved types. Positional renaming aligns type parameters before bounds, marks or slots are compared. */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import { isMethod } from '../../../../syntax/declarations/function-roles.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { awaits } from '../../../../syntax/tokens/words/qualifiers.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { substituteCondition } from '../../../types/conditions/condition/index.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { markOfFunction } from '../../../types/marks/function-marks.ts';
import { type Substitution, substitute } from '../../../types/parts/substitution.ts';
import { substitutionFor } from '../../../types/parts/substitution-building.ts';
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
        parameter.passing === other.passing &&
        parameter.rest?.kind === other.rest?.kind &&
        same(parameter.type, other.type)
      );
    }) &&
    same(markOfFunction(checker, alias), markOfFunction(checker, target)) &&
    same(checker.resultOf(alias), checker.resultOf(target))
  );
}

function sameBounds(
  checker: CheckerContext,
  alias: TypeBinder,
  target: TypeBinder,
  rename: Substitution,
): boolean {
  const renamed = substituteCondition(checker.conditionOf(target), rename, checker.typeRules);
  return alias.isPack === target.isPack && checker.conditionOf(alias).key === renamed.key;
}
