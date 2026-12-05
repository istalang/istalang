/**
 * The hint at a call whose type parameter settled on its union bound for a literal (proposal 22,
 * Rule 4): `tag("draft")`, `fn tag<T: Status>(s: T)`, settles `T` on `Status`, since `"draft"`'s
 * base, `String`, is not within it, so the call forgets the literal; `T in Status` would keep it.
 * The call is correct, so this is a hint, never a warning (contract §7).
 *
 * Settling says which bound settled the parameter and over which lower bounds
 * (types/inference/settling/settle.ts `UpperChoice`): the hint is given where Rule 4 chose the
 * parameter's own condition over one literal it was given whole and nothing else, so `in` would
 * keep it; never where the type the call is to give chose the bound, nor where it is the literal.
 */

import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import type { UpperChoice } from '../../types/inference/settling/settle.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { LiteralType, ParameterKey, Type } from '../../types/type/index.ts';
import type { Application } from '../choosing/choice.ts';
import type { CallApplication } from './applied-call.ts';

/** Hints each type parameter of `application` that a literal settled on its union bound. */
export function hintLiteralsSettledOnBound(
  context: BodyContext,
  request: CallApplication,
  application: Application,
): void {
  const hinted = new Set<ParameterKey>();
  for (const [index, argument] of request.arguments.entries()) {
    const hint = hintAt(argument, application.slots.get(index)?.type, application);
    if (hint !== undefined && !hinted.has(hint.parameter)) {
      hinted.add(hint.parameter);
      context.report(hint.diagnostic);
    }
  }
}

/** The hint `argument`, filling a parameter of type `declared`, gives, and the parameter's key. */
function hintAt(
  { node, literal }: CallApplication['arguments'][number],
  declared: Type | undefined,
  { inference }: Application,
) {
  if (node === undefined || literal === undefined || declared?.kind !== 'parameter') {
    return;
  }
  const parameter = declared.declaration;
  const chosen = inference.upperChoices.get(parameter);
  if (chosen === undefined || !isOverLiteral(chosen, literal)) {
    return;
  }
  const texts = [typeText(declared), typeText(chosen.bound.type), typeText(literal)] as const;
  return { parameter, diagnostic: checkerDiagnostics.literalSettledOnBound(node.span, ...texts) };
}

/** Whether Rule 4 chose the parameter's own condition over `literal` alone, `in` keeping it. */
function isOverLiteral({ bound, over }: UpperChoice, literal: LiteralType): boolean {
  return (
    bound.source === 'own' &&
    !sameNormalForm(bound.type, literal) &&
    over.length > 0 &&
    over.every((lower) => lower.fresh && sameNormalForm(lower.type, literal))
  );
}
