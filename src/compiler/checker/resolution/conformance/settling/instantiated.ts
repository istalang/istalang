/**
 * A chosen function instantiated (§8.1): its type parameters settled, then every trait bound on
 * them met. How they settle and the goals the bounds are asked of are passed in by conformance
 * (../conformance.ts): a call's at the root, a witness's within the search it is nested in, so this
 * knows nothing of either search.
 */

import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { declaredFunctionName } from '../../../../syntax/declarations/field-defaults.ts';
import { type Failure, isFailure } from '../../../contexts/goals.ts';
import type { UseSite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { Witness, Witnesses } from '../../../surface/calls/resolved-call.ts';
import { type Completion, completeInference } from '../../../types/inference/complete.ts';
import type { Settling } from '../../../types/inference/settling/settle.ts';
import { substitutionFor } from '../../../types/parts/substitution.ts';
import type { Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import type { Application, Signature } from '../../choosing/choice.ts';
import type { ChosenInstantiation } from '../../chosen-instantiation.ts';
import { argumentWitnesses, parameterBounds } from '../parameter-bounds.ts';
import { type ArgumentGoals, rootGoalsAt } from '../witnesses/root-goals.ts';

/**
 * `application` instantiated: its type parameters settled by `settling`, then their bounds met
 * through `goals`; the failure after reporting it at `site`.
 */
export function instantiated(
  site: UseSite,
  application: Application,
  { settling, goals }: { readonly settling: Settling; readonly goals: ArgumentGoals },
): ChosenInstantiation | Failure {
  const { signature, inference } = application;
  const { declaration, typeParameters } = signature;
  const completion = completeInference(site.checker, typeParameters, inference, settling);
  if (completion.kind === 'open') {
    const parameter = completion.parameter.name.text;
    const name = declaredFunctionName(declaration);
    site.report((at) => checkerDiagnostics.cannotInfer(at, name, parameter));
    return 'failed';
  }
  const { typeArguments, substitution } = completion;
  const witnesses = witnessesOf(goals, typeParameters, completion);
  return isFailure(witnesses) ? witnesses : { typeArguments, substitution, witnesses };
}

/** The witnesses of every trait bound on `parameters`, given their arguments, asked of `goals`. */
function witnessesOf(
  goals: ArgumentGoals,
  parameters: readonly TypeBinder[],
  { typeArguments, substitution }: Extract<Completion, { kind: 'complete' }>,
): Witnesses | Failure {
  const witnesses = new Map<TypeBinder, readonly (readonly Witness[])[]>();
  for (const [index, parameter] of parameters.entries()) {
    const argument = typeArguments[index] ?? errorType;
    const bounds = parameterBounds(goals.site.checker, parameter, substitution);
    const met = argumentWitnesses(argument, bounds, goals);
    if (isFailure(met)) {
      return met;
    }
    witnesses.set(parameter, met);
  }
  return witnesses;
}

/**
 * Judges the conditions on `signature`'s type parameters again at `typeArguments`, which a body's
 * locals' uses settled after the call was instantiated holding them open (proposal 21, Rule 3): a
 * mark no use bounds settles as the calling code's kind (§9.2), so `const timer =
 * time.delay(1s)` in simple code is 5613, as `_ = time.delay(1s)` is. It reports what fails at
 * `site` and keeps nothing: a type argument the locals held is no trait's, which chooses its
 * witnesses now (`Settling.chosenNow`), so the instantiation's witnesses stand.
 */
export function judgeSettledConditions(
  site: UseSite,
  signature: Pick<Signature, 'typeParameters'>,
  typeArguments: readonly Type[],
): void {
  const { typeParameters } = signature;
  witnessesOf(rootGoalsAt(site), typeParameters, {
    kind: 'complete',
    typeArguments,
    substitution: substitutionFor(typeParameters, typeArguments),
  });
}
