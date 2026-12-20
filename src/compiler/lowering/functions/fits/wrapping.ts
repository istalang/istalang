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
import { handsOver } from '../../../checker/surface/declared/parameters.ts';
import { resultConversion } from '../../../checker/types/fitting/conversion-parts.ts';
import { awaitedOf } from '../../../checker/types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/call-instructions.ts';
import { calledContext, withContext } from '../../calls/contexts.ts';
import type { CodeContext, Lowering, TypedValue } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { SynthesizedCode } from '../../synthesized/index.ts';
import { languageSite } from '../../synthesized/sites.ts';
import {
  entryParametersOf,
  entryTakenApart,
  parameterTypeOf,
} from '../../tables/entry-parameters.ts';
import type { ConversionEntry } from '../../tables/instances/index.ts';
import { conversionName } from '../../tables/instances/instance-keys.ts';
import { noneOf } from '../../values/optionals.ts';
import { type FieldTaking, rebuiltAs } from '../../values/struct-values.ts';
import { entryModeOf } from '../modes.ts';
import { argumentPassed } from '../owned-parameters.ts';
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
  const taking = entryParametersOf(to);
  const code = new SynthesizedCode(lowering, at.span, {
    parameters: taking.map((parameter) => parameterTypeOf(tables.types, parameter)),
    owned: new Set(taking.flatMap(({ passing }, index) => (handsOver(passing) ? [index] : []))),
    captures: [tables.types.reference(from)],
    result: tables.types.reference(resolves ? resultFit.to : to.result),
    mode: entryModeOf(resolves, builtKindOf(checker, entry.to)),
  });
  const [original] = code.captures;
  if (original === undefined) {
    unreachable('A wrapped function captures the function it calls.');
  }
  // Where the wrapper's entry takes its context and each written parameter.
  const taken = entryTakenApart([...code.parameters.keys()], to.context !== undefined);
  const fill =
    from.context === undefined
      ? undefined
      : contextFill(
          code,
          taken.context === undefined ? undefined : code.parameters[taken.context],
          entry,
        );
  const passed = fittedArguments(code, { ...entry, positions: taken.written }, at.span);
  const called = withContext(code, { fill, span: at.span }, (laidOut) =>
    emitCall(
      code,
      { span: at.span, callee: { kind: 'value', register: original }, arguments: laidOut(passed) },
      tables.types.reference(from.result),
    ),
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
 * What a wrapper of type `to` passes on to the function of type `from` it wraps, as written, its
 * written parameters at `positions` of its entry: each of its written parameters fitted into what
 * `from` takes as the checker fits them, and handed over where `from` owns it (`mut`, `esc`) as a
 * value call hands it (../owned-parameters.ts), so the callee writes it in place; a `&` passed on
 * as it is, since it never converts.
 */
function fittedArguments(
  code: SynthesizedCode,
  {
    from,
    to,
    positions,
  }: {
    readonly from: FunctionType;
    readonly to: FunctionType;
    readonly positions: readonly number[];
  },
  span: AnchoredSpan,
): Argument[] {
  return to.parameters.map((slot, index): Argument => {
    const into = from.parameters[index];
    const position = positions[index];
    const value = position === undefined ? undefined : code.parameters[position];
    if (value === undefined || position === undefined) {
      return unreachable(`A wrapper takes no parameter ${index}.`);
    }
    if (into === undefined || slot.passing.kind === 'reference') {
      return code.passedOn(position);
    }
    const fitted = fittedIn(code, { register: value, type: slot.type }, into.type, span);
    return argumentPassed(
      code.code,
      { argument: { kind: 'value', register: fitted }, passing: into.passing },
      span,
    );
  });
}

/**
 * How a wrapper builds the context `from`, the function it wraps, takes (proposal 24): from its own,
 * `given` where it takes one, each field from the field of its name, fitted as the checker fits it,
 * a field only its own context holds dropped and one it lacks `none`
 * (checker/types/fitting/fit/conversions/contexts.ts); else every field `none`, as a call
 * providing nothing fills it.
 */
function contextFill(
  code: SynthesizedCode,
  given: Register | undefined,
  { from, to }: { readonly from: FunctionType; readonly to: FunctionType },
): () => Register {
  const needed = from.context ?? unreachable('A wrapped value taking no context needs none built.');
  const { span } = code;
  if (given === undefined || to.context === undefined) {
    return () => calledContext(code, needed, { span, caller: undefined });
  }
  const own = to.context;
  return () => contextRebuilt(code, { register: given, type: own }, needed, span);
}

/**
 * The context `needed` built of `given`, a struct (§6.1): each field from the field of its name,
 * fitted as the checker fits it, one `given` lacks `none` and one only `given` holds dropped. A wrap
 * builds the context its value needs so, and a struct spread fills a call's.
 */
export function contextRebuilt(
  code: CodeContext,
  given: TypedValue,
  needed: Type,
  span: AnchoredSpan,
): Register {
  const shape = needed.kind === 'anonymous' ? needed : unreachable('A context is a struct.');
  const taking = fittedOrNone(code, span);
  return rebuiltAs(code, given.register, { from: given.type, to: shape, taking }, span);
}

/** How a context is rebuilt of a struct, each field: fitted, or `none` where it lacks one. */
function fittedOrNone(code: CodeContext, span: AnchoredSpan): FieldTaking {
  return {
    read: (read, field) => fittedIn(code, read, field.type, span),
    lacking: (field) => noneOf(code, field.type, span),
  };
}

/**
 * The kind an entry built as a function of `type` waits in: that of the future it gives, which a
 * simple function type's mark doesn't say; its mark where it gives none.
 */
function builtKindOf(checker: LoweringChecker, type: FunctionType): Type {
  return awaitedOf(checker, type.result)?.mode ?? type.mark;
}
