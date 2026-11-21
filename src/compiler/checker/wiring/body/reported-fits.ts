/**
 * How a value's type fits the type a body expects of it (§4.1), reported where it doesn't: as too
 * large to decide where a question past its budget failed it (proposal 21, Rule 2), a closure by
 * what it captures where that is why (§6.4), as a trait it doesn't meet when an `any` type is
 * expected, else as a misfit, which also says when it converts into several members of a union.
 * What doesn't fit then counts as fitting as it is, so one mistake is reported once.
 */

import type { Expression } from '../../../syntax/expressions/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body-context.ts';
import { bodySite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { explainedCaptures } from '../../resolution/calls/captured-sends.ts';
import { reportUnmet } from '../../resolution/conformance/trait-objects.ts';
import type { ValueSite } from '../../surface/checked-body.ts';
import { watchingBudget } from '../../types/algebra/questions.ts';
import { exactFit, type Fit, misfitOf } from '../../types/fitting/fit/index.ts';
import type { Type } from '../../types/type/index.ts';

/** Where a misfit is reported: its span, and the value it is of, where one is. */
interface MisfitPlace {
  readonly at: AnchoredSpan;
  readonly site?: ValueSite | undefined;
}

/** How `found` fits `expected`; as it is after reporting at `place` why not. */
export function reportedFit(
  context: BodyContext,
  given: Type,
  into: Type,
  place: MisfitPlace,
): Fit {
  const { checker } = context;
  // Fitted now, what a local's uses still decide of either is bounded by it and settled (Rule 3).
  const { found, place: expected } = context.scopes.writtenInto(given, into);
  const { result: fit, ranOut } = watchingBudget(() => checker.fitOf(found, expected));
  if (fit !== undefined) {
    return fit;
  }
  const { at, site } = place;
  if (ranOut) {
    context.report(checkerDiagnostics.questionTooLarge(at, 'Whether this value fits'));
    return exactFit;
  }
  if (isExpression(site) && explainedCaptures(context, site, expected)) {
    return exactFit;
  }
  if (expected.kind !== 'any' || !reportUnmet(bodySite(context, at), found, expected)) {
    context.report(misfitOf(checker.fitting, at, found, expected));
  }
  return exactFit;
}

/** Whether `site` is a value written as an expression, which a closure may be. */
function isExpression(site: ValueSite | undefined): site is Expression {
  return (
    site !== undefined && site.kind !== 'Return' && site.kind !== 'Block' && site.kind !== 'Spread'
  );
}
