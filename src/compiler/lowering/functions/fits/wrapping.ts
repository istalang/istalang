/**
 * The entry a function value converted to a wider function type runs (§6.4, §8.1): one per pair of
 * function types (../../tables/instances/index.ts `ConversionEntry`), capturing the value it wraps,
 * whose closures index.ts makes and a constant holds (../../tables/constants.ts). It is marked
 * `wrapping`, so what the value wraps is seen through it (runtime/run/start-keys.ts).
 */

import type { Argument } from '../../../../definition/instructions/calls.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { resultConversion } from '../../../checker/types/fitting/conversion-parts.ts';
import { awaitedOf } from '../../../checker/types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/call-instructions.ts';
import { contextFieldsIn, contextOf } from '../../calls/contexts.ts';
import type { CodeContext, Lowering, TypedValue } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { SynthesizedCode } from '../../synthesized/index.ts';
import { languageSite } from '../../synthesized/sites.ts';
import { entryParametersOf, inEntryOrder, parameterTypeOf } from '../../tables/entry-parameters.ts';
import type { ConversionEntry } from '../../tables/instances/index.ts';
import { conversionName } from '../../tables/instances/instance-keys.ts';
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
    parameters: entryParametersOf(to).map((parameter) => parameterTypeOf(tables.types, parameter)),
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
 * What a wrapper of type `to` passes on to the function of type `from` it wraps, in its entry's
 * order (tables/entry-parameters.ts): the context `from` takes, rebuilt from the wrapper's own
 * (calls/contexts.ts), then each of its parameters fitted into what `from` takes as the checker
 * fits them, a `&` passed on as it is, since it never converts.
 */
function fittedArguments(
  code: SynthesizedCode,
  { from, to }: { readonly from: FunctionType; readonly to: FunctionType },
  span: AnchoredSpan,
): Argument[] {
  // The wrapper's parameters in the checker's order, numbered `to`'s written ones then its
  // context, found where its entry takes each.
  const numbers = [...to.parameters.keys(), to.parameters.length];
  const inEntry = inEntryOrder(numbers, to.context === undefined ? -1 : to.parameters.length);
  const taken = (number: number) =>
    code.parameters[inEntry.indexOf(number)] ?? unreachable(`A wrapper takes no ${number}.`);
  const given =
    to.context === undefined
      ? undefined
      : { register: taken(to.parameters.length), type: to.context };
  const written = to.parameters.map((slot, index): Argument => {
    const into = from.parameters[index];
    if (into === undefined || slot.passing.kind === 'reference') {
      return code.passedOn(inEntry.indexOf(index));
    }
    return {
      kind: 'value',
      register: fittedIn(code, { register: taken(index), type: slot.type }, into.type, span),
    };
  });
  if (from.context === undefined) {
    return written;
  }
  const context: Argument = {
    kind: 'value',
    register: rebuiltContext(code, given, from.context, span),
  };
  return [...inEntryOrder([...written, context], written.length)];
}

/**
 * The context of type `type` a wrapped value takes, built from `given`, its wrapper's own, if its
 * wrapper takes one: each field from the field of its name, fitted as the checker fits it, a
 * field only the wrapper's context holds dropped (checker/types/fitting/fit/conversions/contexts.ts).
 */
function rebuiltContext(
  context: CodeContext,
  given: TypedValue | undefined,
  type: Type,
  span: AnchoredSpan,
): Register {
  const fields = given === undefined ? [] : contextFieldsIn(context, given.type);
  return contextOf(context, type, span, (field) => {
    const position = fields.findIndex((each) => each.name === field.name);
    const found = fields[position];
    if (found === undefined || given === undefined) {
      return;
    }
    const reference = context.tables.types.reference(found.type);
    const read = context.code.structField(given.register, position, reference, span);
    return fittedIn(context, { register: read, type: found.type }, field.type, span);
  });
}

/**
 * The kind an entry built as a function of `type` waits in: that of the future it gives, which a
 * simple function type's mark doesn't say; its mark where it gives none.
 */
function builtKindOf(checker: LoweringChecker, type: FunctionType): Type {
  return awaitedOf(checker, type.result)?.mode ?? type.mark;
}
