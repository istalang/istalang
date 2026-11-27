/**
 * What each argument of a call still being written is expected to be (§8.1), for tools to read
 * (editor completion): a call short of an argument takes nothing, so nothing fits its arguments,
 * yet each written one expects what its parameter will be once the call is whole.
 *
 * - Only a call with one candidate expects anything: with several, which one is meant waits for
 *   the arguments.
 * - Arguments bind as a call binds them (../../choosing/binding/binding.ts), but a parameter no
 *   argument gives yet is left out, as while the call is written (`bindWrittenSoFar`). Inference
 *   runs as for the whole call: the arguments with types of their own are matched, and the type the
 *   call is expected to give advises, so `Rejected(‸` as a `Verdict<Color>` expects a `Color`. An
 *   argument whose parameter's type is still open expects nothing.
 */

import { endsInTrailingLambda } from '../../../../syntax/expressions/calls/readings.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { bodySite } from '../../../contexts/use-site.ts';
import { Inference } from '../../../types/inference/infer.ts';
import { mentionsAnyVariable } from '../../../types/inference/variables.ts';
import type { CallApplication } from '../../applying/applied-call.ts';
import { matchArgumentType, writtenFor } from '../../choosing/binding/applicability.ts';
import {
  argumentSlotsOf,
  bindingInputs,
  bindWrittenSoFar,
  isBinding,
} from '../../choosing/binding/binding.ts';
import { candidateSignature } from '../../choosing/choice.ts';
import { settlingAt } from '../../conformance/conformance.ts';

/** Records, for each argument of `request` written so far, the type its parameter will be. */
export function expectWrittenArguments(context: BodyContext, request: CallApplication): void {
  const [candidate, ...others] = request.candidates;
  if (candidate === undefined || others.length > 0) {
    return;
  }
  const { checker } = context;
  const signature = candidateSignature(checker, candidate);
  const callArguments = request.arguments;
  const binding = bindWrittenSoFar(
    signature.parameters,
    ...bindingInputs(callArguments, endsInTrailingLambda(request.node)),
  );
  if (!isBinding(binding)) {
    return;
  }
  const inference = new Inference(
    signature.typeParameters,
    checker.fitting,
    writtenFor(signature, request.typeArguments),
  );
  const slots = argumentSlotsOf(signature.parameters, binding);
  const matching = { inference, equal: inference.matchExactly.bind(inference) };
  for (const [index, argument] of callArguments.entries()) {
    const slot = slots.get(index);
    if (slot !== undefined && argument.type?.kind !== 'error') {
      matchArgumentType(slot, argument, matching);
    }
  }
  inference.expect(signature.result(), request.expected);
  const settling = settlingAt(bodySite(context, request.node, request.span), signature);
  for (const [index, { node }] of request.arguments.entries()) {
    const slot = slots.get(index);
    const expected = slot === undefined ? undefined : inference.guided(slot.type, settling);
    if (node !== undefined && expected !== undefined && !mentionsAnyVariable(expected)) {
      context.expectAt(node, expected);
    }
  }
}
