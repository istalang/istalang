/**
 * How a value's type fits the type a body expects of it (§4.1), reported where it doesn't: as too
 * large to decide where a question past its budget failed it (proposal 21, Rule 2), a closure by
 * what it captures where that is why (§6.4), as a trait it doesn't meet when an `any` type is
 * expected, else as a misfit, which also says when it converts into several members of a union.
 * What doesn't fit is a misfit, no conversion: its site records it, so nothing reads a conversion
 * of it and one mistake is reported once.
 */

import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import { bodySite, type UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { explainedCaptures } from '../../resolution/applying/captured-sends.ts';
import { meetsTraitAt } from '../../resolution/conformance/witnesses/root-goals.ts';
import type { RecordedFit, ValueSite } from '../../surface/body/checked-fit.ts';
import { isValueExpression } from '../../surface/body/checked-fit.ts';
import { matchConversion, misfitOf, producedAgainst } from '../../types/fitting/fit/index.ts';
import type { TypedProducer } from '../../types/fitting/producer.ts';
import { constraintOn } from '../../types/parts/substitution.ts';
import { constraintText, typeText } from '../../types/text/type-text.ts';
import type { AnyType, Type } from '../../types/type/index.ts';
import { budgetHolding } from '../../types/type/type-rules.ts';

/**
 * Where a misfit is reported: its span, the value it is of, where one is, and the node the fit is
 * made for, which a choice made now on its types names.
 */
interface MisfitPlace {
  readonly at: AnchoredSpan;
  readonly site?: ValueSite | undefined;
  readonly node: NodeOf<string>;
}

/** How `found` fits `expected`; a misfit after reporting at `place` why it doesn't. */
export function reportedFit(
  context: BodyContext,
  producer: TypedProducer,
  expected: Type,
  place: MisfitPlace,
): RecordedFit {
  const { checker } = context;
  const found = producedAgainst(producer, expected, checker.fitting);
  const fit = checker.fitValue(producer, expected);
  if (fit !== undefined) {
    return { from: found, to: expected, fit };
  }
  reportMisfit(context, producer, expected, place);
  return 'misfit';
}

function reportMisfit(
  context: BodyContext,
  producer: TypedProducer,
  expected: Type,
  place: MisfitPlace,
): void {
  const { checker } = context;
  const { type: found } = producer;
  const { at, site, node } = place;
  if (matchConversion(producer, expected, budgetHolding(checker.fitting)) !== undefined) {
    context.report(checkerDiagnostics.questionTooLarge(at, 'Whether this value fits'));
  } else if (
    !(isValueExpression(site) && explainedCaptures(context, site, expected)) &&
    (expected.kind !== 'any' || !reportUnmet(bodySite(context, node, at), found, expected))
  ) {
    context.report(misfitOf(checker.fitting, at, producer, expected));
  }
}

/**
 * Reports at `site` the first constraint of `target` that `found`, or a member of it, doesn't meet;
 * whether there was one. An `any` type meeting none is left to read as the misfit it is, a type of
 * traits it doesn't have; meeting several, none closer, it is as ambiguous as any type.
 */
function reportUnmet(site: UseSite, found: Type, target: AnyType): boolean {
  if (found.kind === 'union') {
    return found.members.some((member) => reportUnmet(site, member, target));
  }
  return target.constraints.some((constraint) => {
    const own = constraintOn(constraint, found, site.checker.typeRules);
    const met = site.checker.fitting.metInstantiation(found, own);
    switch (met.kind) {
      case 'met':
        return false;
      case 'several':
        site.report((at) =>
          checkerDiagnostics.severalInstantiations(
            at,
            typeText(found),
            met.fitting.map(constraintText),
            constraintText(own),
          ),
        );
        return true;
      default:
        return found.kind !== 'any' && !meetsTraitAt(site, found, own);
    }
  });
}
