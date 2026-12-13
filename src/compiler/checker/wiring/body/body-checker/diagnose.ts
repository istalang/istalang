/**
 * Use diagnostics run after inference commits its targets, so trial overloads and abandoned
 * conversions cannot warn. A use is judged where the source selects a declaration, even when
 * the language made the call or the function value will be invoked later.
 */

import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { hintAliasSpellings, noteFunctionUses } from '../../../rules/annotations/uses.ts';
import { checkDisposeUses } from '../../../rules/disposal/disposal.ts';
import { checkDropped } from '../../../rules/disposal/dropped.ts';
import type { FlowRoot } from '../../../rules/flow/build/index.ts';
import { checkTestingCalls } from '../../../rules/testing/index.ts';
import type { CheckedBody } from '../../../surface/body/checked-body.ts';
import type { BodyUnits } from '../facts/recorded-body.ts';

export function diagnoseBody(
  context: BodyContext & Pick<BodyUnits, 'calls' | 'valueCalls'>,
  body: CheckedBody,
  roots: readonly FlowRoot[],
): void {
  const calls = context.calls.entries();
  const named = [...calls, ...context.calls.valueEntries()];
  checkDisposeUses(context, named, checkTestingCalls(context, calls));
  const made = body.madeCalls();
  noteFunctionUses(context, made, context.valueCalls.localUses());
  hintAliasSpellings(context, made);
  for (const { root } of roots) {
    checkDropped(context, body.flowOf(root, context.checker));
  }
}
