/**
 * How a value's type fits the type a body expects of it (§4.1), reported where it doesn't: as too
 * large to decide where a question past its budget failed it (proposal 21, Rule 2), a closure by
 * what it captures where that is why (§6.4), as a trait it doesn't meet when an `any` type is
 * expected, as a field a shape's entry leaves open where the value meets the entry (proposal 22,
 * Rule 5: only `exactly` makes the field the entry's type), else as a misfit, which also says when
 * it converts into several members of a union.
 * What doesn't fit is a misfit, no conversion: its site records it, so nothing reads a conversion
 * of it and one mistake is reported once.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { bodySite, type UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { explainedFunctionValue } from '../../resolution/applying/misfits/function-value-misfits.ts';
import { meetsTraitAt } from '../../resolution/conformance/witnesses/root-goals.ts';
import type { RecordedFit, ValueSite } from '../../surface/body/checked-fit.ts';
import { isValueExpression } from '../../surface/body/checked-fit.ts';
import { guaranteedBy } from '../../types/conditions/reading/guarantees.ts';
import { matchConversion, misfitOf, producedAgainst } from '../../types/fitting/fit/index.ts';
import type { TypedProducer } from '../../types/fitting/producer.ts';
import { traitBoundOn } from '../../types/parts/substitution.ts';
import { traitBoundText, typeText, typeTextsTogether } from '../../types/text/type-text.ts';
import { entryConditionOf } from '../../types/traits/conditions/known.ts';
import type { AnyType, Type } from '../../types/type/index.ts';
import { keyName } from '../../types/type/literals.ts';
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
    !(isValueExpression(site) && explainedFunctionValue(context, site, found, { expected })) &&
    (expected.kind !== 'any' || !reportUnmet(bodySite(context, node, at), found, expected))
  ) {
    context.report(
      openEntryGiven(checker, producer, expected, at) ??
        misfitOf(checker.fitting, at, producer, expected),
    );
  }
}

/**
 * That a value fitting what a shape's entry asks of a field, `expected`, of a struct not known yet,
 * is given to the field, which is only some type within the entry's (the banner); undefined for
 * any other misfit.
 */
function openEntryGiven(
  checker: CheckerContext,
  producer: TypedProducer,
  expected: Type,
  at: AnchoredSpan,
): Diagnostic<AnchoredSpan> | undefined {
  const entry = expected.kind === 'field' ? keyName(expected.key) : undefined;
  const { within, exactly } = guaranteedBy(entryConditionOf(checker, expected));
  if (
    entry === undefined ||
    within === undefined ||
    exactly !== undefined ||
    checker.fitValue(producer, within) === undefined
  ) {
    return undefined;
  }
  const [field = '', found = '', bound = ''] = typeTextsTogether(
    [expected, producer.type, within],
    checker.fitting.packageOf,
  );
  return checkerDiagnostics.openEntryGiven(at, field, found, entry, bound);
}

/**
 * Reports at `site` the first trait bound of `target` that `found`, or a member of it, doesn't
 * meet; whether there was one. An `any` type meeting none is left to read as the misfit it is, a
 * type of traits it doesn't have; meeting several, none closer, it is as ambiguous as any type.
 */
function reportUnmet(site: UseSite, found: Type, target: AnyType): boolean {
  if (found.kind === 'union') {
    return found.members.some((member) => reportUnmet(site, member, target));
  }
  return target.traitBounds.some((traitBound) => {
    const own = traitBoundOn(traitBound, found, site.checker.typeRules);
    const met = site.checker.fitting.metInstantiation(found, own);
    switch (met.kind) {
      case 'met':
        return false;
      case 'several':
        site.report((at) =>
          checkerDiagnostics.severalInstantiations(
            at,
            typeText(found),
            met.fitting.map((bound) => traitBoundText(bound)),
            traitBoundText(own),
          ),
        );
        return true;
      default:
        return found.kind !== 'any' && !meetsTraitAt(site, found, own);
    }
  });
}
