/**
 * Reporting a variable nothing decides (proposal 21, Rule 3; §8.1): one a choice made now or a
 * body's settling leaves open is the error asking for what decides it, at what made it, whether
 * a local's uses or a scope's call left it so (open-locals.ts, settle-now.ts): at an empty literal,
 * its type to be written (5300); at a call, its type arguments (5100).
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { parentOf } from '../../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { sitedVariable } from '../../../types/inference/variables.ts';
import type { OpenKey, ParameterKey } from '../../../types/type/index.ts';

/** What a body reports a variable through. */
export interface VariableReporting {
  readonly report: (diagnostic: Diagnostic<AnchoredSpan, ModuleId>) => void;
  /** The module the body is in, which an earlier use named by a report is in too. */
  readonly module: ModuleId;
  /** The name of the declaration that introduces `parameter`, as a message names it. */
  readonly ownerNameOf: (parameter: ParameterKey) => string;
}

/** How a body in `module` reports a variable, through `checker`. */
export function variableReportingOf(
  checker: Pick<CheckerContext, 'report' | 'moduleOf' | 'inputs'>,
  module: ModuleId,
): VariableReporting {
  return {
    report: (diagnostic) => checker.report(module, diagnostic),
    module,
    ownerNameOf: (parameter) => declaringNameOf(checker, parameter),
  };
}

/**
 * Reports `variable` as nothing decides it: at its literal, whose type is to be written (5300); at
 * a call, whose type arguments are (5100).
 */
export function reportUndecided(reporting: VariableReporting, variable: OpenKey): void {
  const sited = sitedVariable(variable);
  if (sited === undefined) {
    return;
  }
  const { node, standing } = sited;
  const { report, ownerNameOf } = reporting;
  if (node.kind === 'ArrayLiteral' || node.kind === 'MapLiteral') {
    const literal = node.kind === 'ArrayLiteral' ? '[]' : '[:]';
    report(checkerDiagnostics.emptyCollection(node.span, literal));
    return;
  }
  const name = 'name' in standing ? standing.name.text : standing.kind;
  report(checkerDiagnostics.cannotInfer(node.span, ownerNameOf(standing), name));
}

/** The name of the declaration introducing `parameter`, as a message names it; else its own. */
function declaringNameOf(
  checker: Pick<CheckerContext, 'moduleOf' | 'inputs'>,
  parameter: ParameterKey,
): string {
  if (parameter.kind !== 'TypeBinder') {
    return 'name' in parameter ? parameter.name.text : parameter.kind;
  }
  const owner = parentOf(checker.inputs.treeOf(checker.moduleOf(parameter)), parameter);
  return owner !== undefined && 'name' in owner && owner.name?.kind === 'Identifier'
    ? owner.name.text
    : parameter.name.text;
}
