/**
 * The entry a function value converted to a wider function type runs (§6.4, §8.1): one per pair of
 * function types (../../tables/instances/index.ts `ConversionEntry`), capturing the value it wraps,
 * whose closures index.ts makes and a constant holds (../../tables/constants.ts). It is marked
 * `wrapping`, so what the value wraps is seen through it (runtime/run/start-keys.ts).
 */

import type { Argument } from '../../../../definition/instructions/calls.ts';
import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { resultConversion } from '../../../checker/types/fitting/conversion-parts.ts';
import { awaitedOf } from '../../../checker/types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/emit-call.ts';
import type { Lowering } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { SynthesizedCode } from '../../synthesized/index.ts';
import { languageSite } from '../../synthesized/sites.ts';
import type { ConversionEntry } from '../../tables/instances/index.ts';
import { conversionName } from '../../tables/instances/instance-keys.ts';
import { parameterTypeOf } from '../../tables/parameter-types.ts';
import { entryModeOf } from '../modes.ts';
import { fittedIn, fittedResult } from './index.ts';

/**
 * The wrapper adapts values around its captured call (§6.4): what it takes fitted into what the
 * function takes, and what that gives into what the wrapper gives (`fittedResult`), a plain result
 * resolving the wrapper's own future as an async entry's value. A start runs the original
 * function (§18).
 */
export function wrappingEntry(
  lowering: Lowering,
  entry: Extract<ConversionEntry, { readonly kind: 'wrapping' }>,
): CodeFunction {
  const { checker, tables } = lowering;
  const { from, to } = entry;
  const at = languageSite(lowering);
  const resultFit = resultConversion(checker, from.result, to.result);
  const resolves = resultFit.kind === 'resolved';
  const code = new SynthesizedCode(lowering, at.span, {
    parameters: to.parameters.map((parameter) => parameterTypeOf(tables.types, parameter)),
    captures: [tables.types.reference(from)],
    result: tables.types.reference(resolves ? resultFit.to : to.result),
    mode: entryModeOf(resolves, builtKindOf(checker, entry.to)),
  });
  const [original] = code.captures;
  if (original === undefined) {
    unreachable('A wrapped function captures the function it calls.');
  }
  const passed = fittedArguments(code, entry, at.span);
  const called = emitCall(
    code,
    { span: at.span, callee: { kind: 'value', register: original }, arguments: passed },
    tables.types.reference(from.result),
  );
  const given = { register: called, type: from.result };
  code.return(
    resolves
      ? fittedIn(code, given, resultFit.to, at.span)
      : fittedResult(code, given, to.result, at.span),
  );
  const header = tables.headerAt(conversionName(checker, entry), at.module, at.span);
  return { ...code.entry(header), wrapping: true };
}

/**
 * What a wrapper of type `to` passes on to the function of type `from` it wraps: each of its
 * parameters fitted into what `from` takes as the checker fits them, a `&` passed on as it is,
 * since it never converts.
 */
function fittedArguments(
  code: SynthesizedCode,
  { from, to }: { readonly from: FunctionType; readonly to: FunctionType },
  span: AnchoredSpan,
): Argument[] {
  return code.parameters.map((value, index) => {
    const given = to.parameters[index];
    const taken = from.parameters[index];
    if (given === undefined || taken === undefined || given.passing.kind === 'reference') {
      return code.passedOn(index);
    }
    return {
      kind: 'value',
      register: fittedIn(code, { register: value, type: given.type }, taken.type, span),
    };
  });
}

/**
 * The kind an entry built as a function of `type` waits in: that of the future it gives, which a
 * simple function type's mark doesn't say; its mark where it gives none.
 */
function builtKindOf(checker: LoweringChecker, type: FunctionType): Type {
  return awaitedOf(checker, type.result)?.mode ?? type.mark;
}
