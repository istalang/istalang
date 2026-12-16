/**
 * A type parameter's default, where it is declared (§8.1): resolved there, so what it misnames is
 * reported there, and held to the parameter's condition (proposal 22, Rule 2). A default naming
 * another parameter, or held to a condition naming one, is judged where an instantiation fills it,
 * as any type argument is (types/written/type-arguments.ts); only one standing alone is judged here.
 */

import type { GenericDeclaration, TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { memberUnionOf } from '../../../types/conditions/reading/guarantees.ts';
import { typesNamedBy } from '../../../types/conditions/reading/named-types.ts';
import { openKeysIn } from '../../../types/parts/type-parts.ts';
import type { Type } from '../../../types/type/index.ts';
import { checkWrittenKeys } from '../../../types/written/keys/key-types.ts';
import { checkFiniteBody } from '../layout/struct-rules.ts';

/** Checks `parameter`'s default, if it has one, where `declaration` declares it (the banner). */
export function checkDefault(
  checker: CheckerContext,
  declaration: GenericDeclaration,
  parameter: TypeBinder,
): void {
  const written = parameter.defaultType;
  if (written === undefined) {
    return;
  }
  const module = checker.moduleOf(declaration);
  checkFiniteBody(checker, parameter);
  const resolved = checker.resolveType(module, written);
  const condition = checker.conditionOf(parameter);
  checkWrittenKeys({ checker, module, report: (d) => checker.report(module, d) }, written, () =>
    memberUnionOf(condition),
  );
  const namesOthers = (type: Type) => openKeysIn(type).some((key) => key !== parameter);
  if (namesOthers(resolved) || typesNamedBy(condition).some(namesOthers)) {
    return;
  }
  checker.noteCheck(module, {
    kind: 'meets',
    at: written.span,
    parameter,
    typeArguments: new Map([[parameter, resolved]]),
  });
}
