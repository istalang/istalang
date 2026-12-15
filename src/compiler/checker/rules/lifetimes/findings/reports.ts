/**
 * How a lifetime finding is reported (design.md §7): where the cycle closes, naming what holds it;
 * a call's or a witness's, with the function whose write would close it as a related location,
 * since the summaries the finding came from hold no positions.
 *
 * - **One report per site, kind and cycle path,** its holder type (`cyclePathOf`), by which a
 *   call judges whether the cycle is relevant: the separations a call breaks on two types are two
 *   reports. A separation beside a write at the same site and holder type is the write's cycle,
 *   which the write's report covers.
 * - **A summary's share on a holder covers one on its parts** (summaries/summary.ts) where the two
 *   are one cycle: on one cycle path, or separations, whose holder type is their holder's own
 *   (analysis/unseen/), so the whole's holds the part's and is relevant wherever it is.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { Parameter } from '../../../../syntax/expressions/closures/parameters.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { typeKeys } from '../../../types/identity/type-keys.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import { type Input, rootInput } from '../input.ts';
import type { Violation } from './finding.ts';

/** The cycle path a finding whose holder is a `holderType` closes (the banner). */
export function cyclePathOf(holderType: Type): string {
  return typeKeys.typeKey(holderType);
}

/** Which of one declaration's `violations` are reported. */
export function reportedViolations(violations: readonly Violation[]): readonly Violation[] {
  const bySite = Map.groupBy(violations, ({ site }) => site);
  return [...bySite.values()].flatMap((atSite) => {
    const reported = new Map<string, Violation>();
    for (const violation of atSite) {
      const kind = violation.kind === 'separation' ? 'call' : violation.kind;
      const key = `${kind}:${cyclePathOf(violation.holderType)}`;
      if (!(violation.kind === 'separation' && reported.get(key)?.kind === 'call')) {
        reported.set(key, violation);
      }
    }
    return [...reported.values()];
  });
}

/** The diagnostic reporting `violation`. */
export function diagnosticOf(
  checker: Pick<CheckerContext, 'moduleOf'>,
  violation: Violation,
): Diagnostic<AnchoredSpan, ModuleId> {
  const { site, holderType, callee } = violation;
  const holder = typeText(holderType);
  const related =
    callee === undefined
      ? []
      : [
          {
            message: `'${callee.name.text}' is declared here.`,
            module: checker.moduleOf(callee),
            span: callee.name.span,
          },
        ];
  switch (violation.kind) {
    case 'write':
      return checkerDiagnostics.cycleWrite(site.span, holder);
    case 'call':
      return { ...checkerDiagnostics.cycleCall(site.span, callee?.name.text, holder), related };
    case 'separation': {
      const { reached, apart } = violation.separated;
      const parameters = [reached, apart].map((input) => parameterOf(callee, input));
      const [reachedName, apartName] = parameters.map((parameter) => parameter?.name?.text);
      return {
        ...checkerDiagnostics.cycleSeparation(site.span, callee?.name.text, holder, {
          reached: reachedName,
          apart: apartName,
          // A plain function value may hold anything (§16); one typed `sendable` or `inert` says
          // it shares nothing, the one-word remedy a generic library has (§6.4).
          plainFunctions: parameters.flatMap((parameter) =>
            parameter?.name !== undefined &&
            parameter.type?.kind === 'FunctionType' &&
            parameter.type.qualifiers.send === undefined
              ? [parameter.name.text]
              : [],
          ),
        }),
        related,
      };
    }
    case 'instance':
      return { ...checkerDiagnostics.cycleInstance(site.span, callee?.name.text, holder), related };
    case 'closure':
      return checkerDiagnostics.cycleEscaping(site.span, holder);
    case 'witness':
      return {
        ...checkerDiagnostics.cycleWitness(site.span, callee?.name.text, holder),
        related,
      };
    default: {
      const unhandled: never = violation;
      return unhandled;
    }
  }
}

/** `callee`'s parameter that `input` is, or is a part of, where it is a written one. */
function parameterOf(callee: FunctionDeclaration | undefined, input: Input): Parameter | undefined {
  const root = rootInput(input);
  const parameter = root.kind === 'parameter' ? callee?.parameters[root.index] : undefined;
  return parameter?.kind === 'Parameter' ? parameter : undefined;
}
