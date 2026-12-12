/**
 * The ordinary summary covers any callback. A synchronous sink may also name the result of an
 * invocation in its summary. A caller knowing that callback can supply the result together with
 * the other inputs when the invocation commutes with everything preceding it on every path.
 * This contract ends at a synchronous sink's return. An async frame, a returned handle or a
 * caller-owned reference can outlive its temporary result; recursive groups and omitted-default
 * effects also keep the ordinary contract.
 */

import type { SignatureParameter } from '../../../check.ts';
import { type ParameterInvocation, sameInput } from '../input.ts';
import { type Summary, sameSummary } from './summary.ts';

export interface CallSummary extends Summary {
  readonly producer?: { readonly result: ParameterInvocation; readonly summary: Summary };
}

/** Tries the nullary parameters this body actually calls, using the original body and ordinary transfers. */
export function withProducer(
  summary: Summary,
  parameters: readonly SignatureParameter[],
  analyze: (input: ParameterInvocation) => {
    readonly summary: Summary;
    readonly suppliedInvocation?: boolean;
    readonly violations: readonly unknown[];
  },
): CallSummary {
  if (!summary.requirements.some(({ kind }) => kind === 'share')) {
    return summary;
  }
  const inputs = summary.calls.flatMap((input): readonly ParameterInvocation[] => {
    const type = input.kind === 'parameter' ? parameters[input.index]?.type : undefined;
    return input.kind === 'parameter' &&
      type?.kind === 'function' &&
      type.parameters.length === 0 &&
      type.pack === undefined
      ? [{ kind: 'invocation', of: { kind: 'parameter', index: input.index }, type: type.result }]
      : [];
  });
  for (const result of inputs) {
    const found = analyze(result);
    if (found.suppliedInvocation === true && found.violations.length === 0) {
      return { ...summary, producer: { result, summary: found.summary } };
    }
  }
  return summary;
}

export function sameCallSummary(first: CallSummary, second: CallSummary): boolean {
  const a = first.producer;
  const b = second.producer;
  return (
    sameSummary(first, second) &&
    (a === b ||
      (a !== undefined &&
        b !== undefined &&
        sameInput(a.result, b.result) &&
        sameSummary(a.summary, b.summary)))
  );
}
