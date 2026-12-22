/**
 * The witnesses whose contexts are inferred, judged against their requirements (§6.1 "Fitting",
 * docs/work/done/inferred-contexts/design.md, "Two passes over a body"): conformance counts such a
 * witness as fitting (declared-witness.ts `unprovidedContextOf`), as solving its context reads its
 * body, which may need the conformance being decided. So each witness a body makes code call is
 * judged here once its body is checked, its context solved: one a call chooses, directly or through
 * the witnesses it passes, and one a value put into an `any` carries in, whichever call through it
 * runs it. A field it reads that its requirement's context doesn't give is 5101 where the body
 * chooses it, as conformance reports one written.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import { callsMadeWith } from '../../../surface/calls/call-walks.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import { callSubstitution } from '../../../surface/calls/witness-closing/index.ts';
import {
  conversionsOf,
  type PutWitness,
  witnessesPutIn,
} from '../../../types/fitting/any-conversions.ts';
import { contextUnfilled } from '../../../types/fitting/fit/conversions/contexts.ts';
import { substitute } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { metRequirements } from '../../../types/traits/met-requirements.ts';
import { requiredFunctionsOf } from '../../../types/traits/trait-record.ts';
import type { FieldMember, TraitBound, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { traitNameOf } from '../../../types/type/traits/trait.ts';
import { knownTypeOf } from '../../choosing/binding/signature-contexts.ts';
import { type Signature, signatureOf } from '../../choosing/choice.ts';
import { shortfallText, shortfallWording } from '../shortfalls/wording.ts';

/**
 * A requirement a witness meets where `site` makes code that may call it: `type` meets
 * `traitBound` through it.
 */
interface WitnessUse {
  readonly site: { readonly span: AnchoredSpan };
  readonly type: Type;
  readonly traitBound: TraitBound;
  readonly required: FunctionDeclaration;
  readonly witness: ResolvedCall;
}

/** Reports each witness `bodies`, all of `module`, make code call that is inferred and misfits. */
export function checkInferredWitnesses(
  checker: CheckerContext,
  module: ModuleId,
  bodies: readonly (CheckedBody | undefined)[],
): void {
  const checked = bodies.filter((body) => body !== undefined);
  for (const use of [...callUses(checker, checked), ...entryUses(checker, checked)]) {
    const field = inferredMisfit(checker, use);
    if (field !== undefined) {
      checker.report(module, misfitReport(checker, use, field));
    }
  }
}

/** The witnesses the calls `bodies` make choose, at any depth. */
function callUses(checker: CheckerContext, bodies: readonly CheckedBody[]): readonly WitnessUse[] {
  return bodies
    .flatMap((body) => body.madeCalls())
    .flatMap(({ site, call }) => usesMadeWith(checker, site, call));
}

/** The witnesses `call`, made at `site`, and every call its witnesses make choose. */
function usesMadeWith(
  checker: CheckerContext,
  site: WitnessUse['site'],
  call: ResolvedCall,
): readonly WitnessUse[] {
  return callsMadeWith(call).flatMap((made) =>
    metRequirements(checker, made.witnesses).map(({ parameter, traitBound, required, witness }) => {
      const type = callSubstitution(made).get(parameter) ?? errorType;
      return { site, type, traitBound, required, witness };
    }),
  );
}

/**
 * The witnesses each value `bodies` put into an `any` carries in (§8.3), which a call through it
 * may run, and those they choose in turn: conversions record none, so they are found as lowering
 * finds them (trait-objects.ts `memberWitnesses`).
 */
function entryUses(checker: CheckerContext, bodies: readonly CheckedBody[]): readonly WitnessUse[] {
  return bodies.flatMap((body) =>
    body.madeFits().flatMap(({ site, step: { from, to, fit } }) =>
      conversionsOf(checker, { from, into: to, fit }).flatMap((conversion) =>
        // One not named here, a type parameter's, is chosen by the call instantiating the body,
        // whose witnesses `callUses` judges.
        (witnessesPutIn(checker, conversion) ?? []).flatMap((put) =>
          putUses(checker, { site, type: conversion.member, put }),
        ),
      ),
    ),
  );
}

/** `put`, a witness `type` carries into an `any` at `site`, and those it chooses in turn. */
function putUses(
  checker: CheckerContext,
  { site, type, put }: Pick<WitnessUse, 'site' | 'type'> & { readonly put: PutWitness },
): readonly WitnessUse[] {
  const { traitBound, position, witness } = put;
  const required = requiredFunctionsOf(checker, traitBound.trait)[position];
  if (witness.kind !== 'call' || required === undefined) {
    return [];
  }
  return [
    { site, type, traitBound, required, witness: witness.call },
    ...usesMadeWith(checker, site, witness.call),
  ];
}

/** The first field `use`'s witness, inferred, reads that its requirement's context doesn't give. */
function inferredMisfit(
  checker: CheckerContext,
  { required, witness }: WitnessUse,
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

/** 5101 at `use`'s site, its witness reading `field` (the banner). */
function misfitReport(
  checker: CheckerContext,
  { site, type, traitBound, required }: WitnessUse,
  field: FieldMember,
) {
  const shortfall = {
    kind: 'unprovidedContext',
    name: required.name.text,
    field: field.name,
    type: field.type,
  } as const;
  const needs = shortfallText(shortfall, shortfallWording(checker, type), type);
  const trait = traitNameOf(traitBound.trait);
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
