/**
 * The witnesses whose contexts are inferred, judged against their requirements (§6.1 "Fitting",
 * docs/work/inferred-contexts/design.md, "Two passes over a body"): conformance counts such a
 * witness as fitting (declared-witness.ts `unprovidedContextOf`), so each call choosing one,
 * directly or through the witnesses it passes, is judged here once its body is checked, its context
 * solved; a field it reads that its requirement's context doesn't give is 5101 at the call, as
 * conformance reports one written.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { callsMadeWith } from '../../../surface/calls/call-walks.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../../surface/calls/witness-closing/index.ts';
import { contextUnfilled } from '../../../types/fitting/fit/conversions/contexts.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { type MetRequirement, metRequirements } from '../../../types/traits/met-requirements.ts';
import type { FieldMember, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';
import { knownTypeOf } from '../../choosing/binding/signature-contexts.ts';
import { type Signature, signatureOf } from '../../choosing/choice.ts';
import { shortfallText, shortfallWording } from '../shortfalls/wording.ts';

/** Reports each call `bodies`, all of `module`, make choosing an inferred witness that misfits. */
export function checkInferredWitnesses(
  checker: CheckerContext,
  module: ModuleId,
  bodies: readonly (CheckedBody | undefined)[],
): void {
  for (const { site, call } of bodies.flatMap((body) => body?.madeCalls() ?? [])) {
    for (const made of callsMadeWith(call)) {
      for (const met of metRequirements(checker, made.witnesses)) {
        const field = inferredMisfit(checker, met);
        if (field !== undefined) {
          checker.report(module, misfitReport(checker, { site, made, met, field }));
        }
      }
    }
  }
}

/** The first field `met`'s witness, inferred, reads that its requirement's context doesn't give. */
function inferredMisfit(
  checker: CheckerContext,
  { required, witness }: MetRequirement,
): FieldMember | undefined {
  if (witness.kind !== 'function') {
    return undefined;
  }
  if (checker.declaredContextOf(witness.function)?.kind !== 'inferred') {
    return undefined;
  }
  const own = checker.contextParameterOf(witness.function)?.type;
  return unfilledByRequirement(checker, signatureOf(checker, required), witness, own)[0];
}

/** 5101 at `site`, its call `made` choosing `met`'s witness, which reads `field` (the banner). */
function misfitReport(
  checker: CheckerContext,
  {
    site,
    made,
    met,
    field,
  }: {
    readonly site: { readonly span: AnchoredSpan };
    readonly made: ResolvedCall;
    readonly met: MetRequirement;
    readonly field: FieldMember;
  },
) {
  const type = callSubstitution(made).get(met.parameter) ?? errorType;
  const shortfall = {
    kind: 'unprovidedContext',
    name: met.required.name.text,
    field: field.name,
    type: field.type,
  } as const;
  const needs = shortfallText(shortfall, shortfallWording(checker, type), type);
  const trait = traitNameOf(met.traitBound.trait);
  return checkerDiagnostics.notConforming(site.span, typeText(type), trait, needs);
}

/** The fields `own`, the context of `call`, a witness, holds that `required`'s doesn't fill. */
export function unfilledByRequirement(
  checker: CheckerContext,
  required: Pick<Signature, 'context'>,
  call: ResolvedCall,
  own: Type | undefined,
): readonly FieldMember[] {
  const needed = own && substitute(own, callSubstitution(call), checker.typeRules);
  const fits = (found: Type, wanted: Type) => checker.fitOf(found, wanted) !== undefined;
  return contextUnfilled(needed, knownTypeOf(required.context?.declared), fits) ?? [];
}
