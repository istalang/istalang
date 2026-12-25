/**
 * A trait bound being met by a type at a use site (../conformance.ts), and what a search found for
 * one of its requirements comes to (`Met`): the witness meeting it, what the type lacks for it, or
 * a failure reported. Each judgment here is pure; finding a witness is the caller's
 * (../conformance.ts), handed in where a judgment needs one, so these sit beside conformance
 * without a cycle.
 *
 * - What a type lacks for a requirement is returned, never reported, so every reader derives from
 *   the one answer: the judgment reports the first a type lacks (`requirementWitnesses`), and the
 *   editor lists every one missing (lookup/missing-members.ts).
 * - `missing` is a requirement nothing is declared to meet, which declaring one would; `unfit` one
 *   whose declared witness or field fails it, which the author mends where it stands.
 *
 * A getter requirement is met by a field of its name the type has (`fieldOf`, which inference
 * proposing instantiations asks alike, met-instantiations/), of its type, or else by a getter giving
 * it (§8.2), chosen as a witness is and a witness of the trait bound as its functions' are. This is
 * the one place that decides which: code reading the field reads the `Witness`.
 */

import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { concerning, subjectOf } from '../../../contexts/diagnostic-about.ts';
import { type Failure, isFailure } from '../../../contexts/goals.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { ResolvedCall, Witness } from '../../../surface/calls/resolved-call.ts';
import type { RequiredField } from '../../../surface/fields/checked-field.ts';
import { resultFitBetween } from '../../../types/fitting/conversion-parts.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { fieldOf } from '../../../types/traits/fields/field-reads.ts';
import {
  getterResultFor,
  requiredFunctionsOf,
  witnessedRequirements,
} from '../../../types/traits/trait-record.ts';
import type { Shortfall } from '../../../types/type/conditions/shortfalls.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { isPrimitive } from '../../../types/type/primitives.ts';
import { traitNameOf, traitOriginOf } from '../../../types/type/traits/trait.ts';
import type {
  FunctionRequirement,
  GetterRequirement,
} from '../../../types/type/traits/trait-record.ts';
import { shortfallText, shortfallWording } from '../shortfalls/wording.ts';
import type { Search } from './search.ts';
import { endlessAt, endlessIn, type WitnessOutcome } from './witness-outcomes.ts';

/**
 * A trait bound being met by a type at a use site, `onValues` when only calls on its values
 * need it.
 */
export interface Meeting {
  readonly site: UseSite;
  readonly type: Type;
  readonly traitBound: TraitBound;
  readonly onValues?: boolean;
}

/** A function a trait requires, its trait's parameters and `Self` mapped by `substitution`. */
export interface RequiredFunction {
  readonly declaration: FunctionDeclaration;
  readonly substitution: Substitution;
}

/** `declaration`, a function `meeting`'s trait requires, with its position among them. */
export function requiredOf(meeting: Meeting, declaration: FunctionDeclaration) {
  return {
    declaration,
    member: requiredFunctionsOf(meeting.site.checker, meeting.traitBound.trait).indexOf(
      declaration,
    ),
  };
}

/**
 * Reports that the type lacks `missing` to meet the trait bound, or, where `missing` carries a
 * search that reached its depth bound, that `search` is endless.
 */
export function lacks(meeting: Meeting, search: Search, missing: Shortfall): Failure {
  const { site, type, traitBound } = meeting;
  if (endlessIn(missing) !== undefined) {
    return endlessAt(site, search, type, traitBound);
  }
  const trait = traitNameOf(traitBound.trait);
  // A converted trait has no declaration for hints to concern.
  const origin = traitOriginOf(traitBound.trait);
  const subject = origin === undefined ? undefined : subjectOf(origin, traitBound.arguments, type);
  const needs = shortfallText(missing, shortfallWording(site.checker, type), type);
  if (missing.kind === 'unconfined') {
    const { name, witness } = missing;
    const module = site.checker.moduleOf(witness);
    const related = [{ message: 'the witness, not declared confined', module, span: witness.span }];
    site.report((at) => ({
      ...checkerDiagnostics.unconfinedWitness(at, typeText(type), trait, name),
      related,
    }));
    return 'failed';
  }
  site.report((at) =>
    concerning(checkerDiagnostics.notConforming(at, typeText(type), trait, needs), { subject }),
  );
  return 'failed';
}

/** What a meeting's type lacks for one requirement, `missing` or `unfit` (the banner). */
type Lacking =
  | { readonly kind: 'missing'; readonly shortfall: Shortfall }
  | { readonly kind: 'unfit'; readonly shortfall: Shortfall };

/** What a meeting's type has for one requirement (the banner). */
export type Met = Witness | Lacking | Failure;

/** How a meeting's type meets one requirement a witness meets, a function or a getter. */
export type RequirementMeeting = (requirement: FunctionRequirement | GetterRequirement) => Met;

/**
 * The witness of each requirement of `meeting`'s trait, at its position in the trait's record, as
 * `meet` finds it; for the first it lacks, the failure reported, `search`'s.
 */
export function requirementWitnesses(
  meeting: Meeting,
  search: Search,
  meet: RequirementMeeting,
): readonly Witness[] | Failure {
  const record = meeting.site.checker.traitRecordOf(meeting.traitBound.trait);
  const witnesses: Witness[] = [];
  for (const requirement of witnessedRequirements(record)) {
    const met = meet(requirement);
    if (isFailure(met)) {
      return met;
    }
    if (met.kind === 'missing' || met.kind === 'unfit') {
      return lacks(meeting, search, met.shortfall);
    }
    witnesses.push(met);
  }
  return witnesses;
}

/**
 * How `meeting`'s type meets `getter` (§8.2): by a field it has of the required type, read as its
 * type reads it, or else by the getter `getterOf` finds. A value of `Never` never exists, so it
 * has every field, none ever read.
 */
export function getterRequirementWitness(
  meeting: Meeting,
  search: Search,
  getter: GetterRequirement,
  getterOf: (required: RequiredField) => WitnessOutcome,
): Met {
  const { site, type, traitBound } = meeting;
  const { checker } = site;
  const { name } = getter;
  if (isPrimitive(type, 'Never')) {
    return { kind: 'field', field: name };
  }
  const result = getterResultFor(checker, traitBound, getter, type);
  const shortfall: Shortfall = { kind: 'noGetter', name, type: result };
  const held = fieldOf(checker, type, name, traitBound);
  if (held !== undefined) {
    return resultFitBetween(checker, held.member.type, result) === undefined
      ? { kind: 'unfit', shortfall }
      : { kind: 'field', field: name };
  }
  return metBy(meeting, search, getterOf({ traitBound, getter }), {
    name,
    unmet: () => ({ kind: 'missing', shortfall }),
  });
}

/** The witness making `call`; a failure as it is. */
export function callWitness(call: ResolvedCall | Failure): Witness | Failure {
  return isFailure(call) ? call : { kind: 'call', call };
}

/**
 * What `witness`, found for the requirement `name` of `meeting`'s trait, meets it with: its call,
 * or, where no function is declared for it, `unmet`'s; else what the type lacks, or the failure
 * reported.
 */
export function metBy(
  meeting: Meeting,
  search: Search,
  witness: WitnessOutcome,
  { name, unmet }: { readonly name: string; readonly unmet: () => Met },
): Met {
  const { site, type, traitBound } = meeting;
  const unfit = (shortfall: Shortfall): Lacking => ({ kind: 'unfit', shortfall });
  switch (witness.kind) {
    case 'call':
      return callWitness(witness.call);
    case 'none':
      return unmet();
    case 'ambiguous':
      return unfit({ kind: 'manyFunctions', name, bound: traitBound });
    case 'unconfined':
      return unfit({ kind: 'unconfined', name, bound: traitBound, witness: witness.witness });
    case 'unprovidedContext': {
      const { field } = witness;
      return unfit({ kind: 'unprovidedContext', name, field: field.name, type: field.type });
    }
    case 'wrongResult':
      return unfit({ kind: 'wrongResult', name, wanted: witness.required, given: witness.given });
    case 'endless':
      return endlessAt(site, search, type, traitBound);
    case 'failed':
      return 'failed';
    default: {
      const unhandled: never = witness;
      return unhandled;
    }
  }
}
