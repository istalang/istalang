/**
 * Placeholders of a constraint scope (docs/work/done/variance-inference/i2-scope.md §3): a variable
 * no declaration introduces, standing for the type of an expression the scope checks once it knows
 * what is expected of it (../expressions/postponed.ts), or of what several producers agree on
 * (open-agreement.ts).
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { isExact } from '../../types/fitting/fit/index.ts';
import { numericEvidence } from '../../types/fitting/producer.ts';
import { Inference } from '../../types/inference/infer.ts';
import { callSite } from '../../types/inference/variables.ts';
import {
  type FieldExpectations,
  type Type,
  type Variable,
  variableOf,
  variableType,
} from '../../types/type/index.ts';
import { writtenLiteral } from '../../types/written/written-literals.ts';

/**
 * A variable of the current constraint scope standing for `node`'s type (i2-scope.md §3), with the
 * inference holding it, in the scope's system. It is its value's whole type, so it stands at the
 * top of it: what consumes the value never chooses it (settle.ts rule 2), and the value converts
 * where it goes, as a literal `3` goes into an `Int?`.
 */
export function placeholderOf(
  context: BodyContext,
  node: Expression,
): { readonly inference: Inference; readonly type: Type } {
  return openPlaceholder(context, { of: 'expression', node });
}

/** A contextual unknown whose partial field destinations survive generic argument inference. */
export function anonymousStructPlaceholder(
  context: BodyContext,
  node: Expression,
  fields: FieldExpectations,
): Type {
  return openPlaceholder(context, { of: 'fields', node, fields }).type;
}

function openPlaceholder(
  context: BodyContext,
  origin: Extract<Variable['origin'], { readonly node: Expression }>,
) {
  const placeholder = variableOf(origin);
  const inference = new Inference([placeholder], context.checker.fitting, undefined, {
    site: callSite(origin.node),
  });
  context.scopes.commit(inference);
  const declared = variableType(placeholder);
  inference.expect(declared, undefined);
  return { inference, type: inference.open(declared) };
}

/** A checked literal or known number in an open part keeps its producer evidence.
 * Record its construction, including any union tag, after the scope chooses the destination. */
export function freshPartOf(
  context: BodyContext,
  node: Expression,
  given: Type,
  expected: Type | undefined,
): Type | undefined {
  const { checker, scopes } = context;
  if (!scopes.isOpen || (expected !== undefined && !scopes.holds(expected))) {
    return undefined;
  }
  const literal = writtenLiteral(unparenthesized(node));
  const numeric = numericEvidence(checker.producerOf(context.module, node, given), checker.fitting);
  if (literal === undefined && numeric === undefined) {
    return undefined;
  }

  const { inference, type } = placeholderOf(context, node);
  inference.matchArgument(type, { type: given, numeric, literal });
  scopes.whenSolved((solve) => {
    const decided = solve(type);
    const actual = literal ?? given;
    const fit = checker.fitValue({ type: actual, numeric }, decided);
    if (fit !== undefined && !isExact(fit)) {
      context.fit(actual, decided, node);
    }
  });
  if (expected !== undefined) {
    inference.match(expected, type);
  }
  return type;
}
