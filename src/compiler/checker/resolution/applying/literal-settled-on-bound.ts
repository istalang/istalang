/**
 * The hint at a call whose type parameter settled on its union bound for a literal (proposal 22,
 * Rule 4): `tag("draft")`, `fn tag<T: Status>(s: T)`, settles `T` on `Status`, since `"draft"`'s
 * base, `String`, is not within it, so the call forgets the literal; `T in Status` would keep it.
 * The call is correct, so this is a hint, never a warning (contract §7). It is given only where
 * `in` would keep one literal: every argument mentioning the parameter is that literal, given for
 * the parameter whole; never where the type the call is to give chose the bound.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { openTypeBoundOf, unionStoodFor } from '../../types/conditions/reading/open-bounds.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import { openKeysIn } from '../../types/parts/type-parts.ts';
import { typeText } from '../../types/text/type-text.ts';
import type { LiteralType, ParameterKey, Type } from '../../types/type/index.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import type { Application } from '../choosing/choice.ts';
import type { CallApplication } from './applied-call.ts';

/** An argument as the hint reads it: what it is given as, and the parameter type it fills. */
interface Given {
  readonly node?: Expression | undefined;
  readonly literal?: LiteralType | undefined;
  /** The type of the parameter it fills, as declared, and as the call instantiated it. */
  readonly declared: Type | undefined;
  readonly settled: Type | undefined;
}

/** Hints each type parameter of `application` that a literal settled on its union bound. */
export function hintLiteralsSettledOnBound(
  context: BodyContext,
  request: CallApplication,
  application: Application,
  filled: readonly (Type | undefined)[],
): void {
  if (request.expected !== undefined) {
    return;
  }
  const given = request.arguments.map(
    ({ node, literal }, index): Given => ({
      node,
      literal,
      declared: application.slots.get(index)?.type,
      settled: filled[index],
    }),
  );
  const hinted = new Set<ParameterKey>();
  for (const argument of given) {
    const hint = hintAt(argument, given, context.checker.typeRules);
    if (hint !== undefined && !hinted.has(hint.parameter)) {
      hinted.add(hint.parameter);
      context.report(hint.diagnostic);
    }
  }
}

/** The hint `argument` gives, if a literal settling its parameter on a union bound, and which. */
function hintAt(argument: Given, given: readonly Given[], rules: TypeRules) {
  const { node, literal, declared, settled } = argument;
  if (node === undefined || literal === undefined || declared?.kind !== 'parameter') {
    return;
  }
  const bound = openTypeBoundOf(declared, rules);
  if (
    bound?.kind !== 'union' ||
    settled === undefined ||
    !sameNormalForm(settled, bound) ||
    unionStoodFor(declared, rules) !== undefined
  ) {
    return;
  }
  const parameter = declared.declaration;
  // `in` keeps a literal only where nothing else the parameter is given says otherwise.
  const onlyThisLiteral = given.every(
    (other) =>
      other.declared === undefined ||
      !openKeysIn(other.declared).includes(parameter) ||
      (other.declared.kind === 'parameter' &&
        other.declared.declaration === parameter &&
        other.literal !== undefined &&
        sameNormalForm(other.literal, literal)),
  );
  if (!onlyThisLiteral) {
    return;
  }
  const texts = [typeText(declared), typeText(bound), typeText(literal)] as const;
  return {
    parameter,
    diagnostic: checkerDiagnostics.literalSettledOnBound(node.span, ...texts),
  };
}
