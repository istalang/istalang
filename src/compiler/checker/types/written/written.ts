/**
 * Where a type is written (§4.2): the checker resolving it, and its module. Inside the passes of a
 * loop over a type's keys (§11.2) it is also the pass: the loop's key is bound there
 * (contexts/passes/ passes.ts), so a written type depending on it resolves as that pass reads it,
 * from its leaves up, never resolved first with the key unbound; what it gets wrong is reported in
 * the pass, which reports a mistake several passes make once, and each node it resolves is recorded
 * there for tools.
 *
 * What is read through a mistake already reported says nothing more (`boundReported`): through the
 * error type, or a bound that needs itself to be known (§8.1, §8.2), reported once where it is
 * declared (5137), while every other mistake its declaration holds is still reported. Such an
 * associated type's bound stands for members of the error type (`memberOf`), the bound a union of
 * no known members gives too; a parameter's struct bound stands for one whose every field is the
 * error type (`reportedStructBound`), as `[_]: Undeclared` resolves to, a mistake reported too.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { Substitution } from '../parts/substitution.ts';
import type { StructConstraintModel } from '../type/fields/struct-constraint-model.ts';
import { type Type, typeParameterOf } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';

/** Where a type is written: the checker resolving it, its module, and the pass, if any. */
export interface Written {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly pass?: PassResolution | undefined;
}

/** A pass resolving written types (the banner): what it binds, reports and records. */
export interface PassResolution {
  readonly binds: Substitution;
  readonly report: (diagnostic: Diagnostic<AnchoredSpan>) => void;
  readonly record: (node: TypeNode, type: Type) => void;
}

/** Reports `diagnostic` where `written` is resolved: in its pass, or else in its module. */
export function reportWritten(written: Written, diagnostic: Diagnostic<AnchoredSpan>): void {
  if (written.pass === undefined) {
    written.checker.report(written.module, diagnostic);
  } else {
    written.pass.report(diagnostic);
  }
}

/** What a parameter's struct bound that needs itself to be known stands for, once reported. */
export const reportedStructBound: StructConstraintModel = {
  named: [],
  others: { kind: 'type', type: errorType },
};

/** Whether what is read through `type` was explained already: it is a mistake, or bounded by one. */
export function boundReported(checker: CheckerContext, type: Type): boolean {
  if (type.kind === 'error') {
    return true;
  }
  if (type.kind === 'associated') {
    return checker.typeRules.memberUnionOf(type)?.kind === 'error';
  }
  const parameter = typeParameterOf(type);
  return (
    parameter !== undefined &&
    checker
      .structConstraintsOf(parameter)
      .some(({ others }) => others?.kind === 'type' && others.type.kind === 'error')
  );
}
