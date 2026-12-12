/**
 * A value made to fit where the checker found it fits (§4.1, checker/types/fitting/fit/index.ts):
 * converted once, into an `any` type, a struct's value rebuilt as its anonymous struct (§5.2), a
 * plain function made async, or between a one-element tuple and its element, or a literal taken as
 * its base, then put into a union where the fit says. The checker records the fit per value, so
 * this is the one place lowering acts on it, and no handler needs to know about conversions. A
 * value converted part by part (§8.1) is rebuilt by the entry of its pair of types where its layout
 * changes (parts.ts), each part fitted as the checker fits it.
 *
 * A function made async where an async function is expected (§6.4) is wrapped as any function
 * converted part by part is: a closure of the `wrapping` entry of its pair of types, capturing it,
 * whose result is fitted as a requirement's witness's is (`fittedResult`).
 */

import type { Argument } from '../../../../definition/instructions/calls.ts';
import type { Register } from '../../../../definition/operands.ts';
import type { FunctionId } from '../../../../definition/table-ids.ts';
import type { CodeFunction } from '../../../../definition/tables/functions.ts';
import type { TypeReference } from '../../../../definition/tables/types.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { numericForm, numericType } from '../../../checker/surface/declared/literal-forms.ts';
import { resultConversion } from '../../../checker/types/fitting/conversion-parts.ts';
import type { Fit } from '../../../checker/types/fitting/fit/index.ts';
import { unfolded } from '../../../checker/types/type/computed-types.ts';
import { awaitedOf } from '../../../checker/types/type/functions/futures.ts';
import type { FunctionType, StructValueType, Type } from '../../../checker/types/type/index.ts';
import { membersOf } from '../../../checker/types/type/index.ts';
import { baseOf } from '../../../checker/types/type/literals.ts';
import { singleElement, tupleType } from '../../../checker/types/type/tuples.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/emit-call.ts';
import type { CodeContext, FunctionContext, Lowering, TypedValue } from '../../context.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { SynthesizedCode } from '../../synthesized/index.ts';
import { languageSite } from '../../synthesized/sites.ts';
import { constantValue, emitConstant } from '../../tables/constants.ts';
import type { ConversionEntry } from '../../tables/instances/index.ts';
import { conversionName } from '../../tables/instances/instance-keys.ts';
import { tableKey } from '../../tables/keys/names.ts';
import { parameterTypeOf } from '../../tables/parameter-types.ts';
import { convertedIntoAny } from '../../values/into-any.ts';
import { intoUnion } from '../../values/members/index.ts';
import { rebuiltAs, tupleOf } from '../../values/struct-values.ts';
import { entryModeOf } from '../modes.ts';
import { changesLayout, convertedFuture, partRulesOf, type Rebuilding, rebuilt } from './parts.ts';
import { splitInto } from './split.ts';

/** `typed`, as the checker fitted it at `site`: converted, then put into a union. */
export function fittedValue(
  context: FunctionContext,
  typed: TypedValue,
  fit: Fit,
  site: NodeOf<string>,
): Register {
  return appliedFit(context, typed, fit, site.span);
}

/** `typed`, made to fit as `fit` says: converted, then put into a union. */
function appliedFit(
  context: CodeContext,
  typed: TypedValue,
  fit: Fit,
  span: AnchoredSpan,
): Register {
  const converted = convertedValue(context, typed, fit.conversion, span);
  return fit.into === undefined
    ? converted.register
    : intoUnion(
        context,
        { register: converted.register, type: fit.into.member ?? converted.type },
        fit.into.union,
        span,
      );
}

function convertedValue(
  context: CodeContext,
  typed: TypedValue,
  conversion: Fit['conversion'],
  span: AnchoredSpan,
): TypedValue {
  switch (conversion.kind) {
    case 'none':
      return typed;
    case 'numeric': {
      const type = numericType(conversion.value);
      const value = constantValue(context.tables, numericForm(conversion.value));
      return { type, register: emitConstant(context, value, type, span) };
    }
    case 'any': {
      const { to } = conversion;
      const value = convertedIntoAny(
        context,
        { value: typed.register, from: typed.type, to },
        span,
      );
      return { register: value, type: to };
    }
    case 'async': {
      const { to } = conversion;
      const from = functionTypeOf(typed.type);
      return { register: wrappedClosure(context, typed.register, { from, to }, span), type: to };
    }
    case 'anonymousStruct': {
      const { to } = conversion;
      const from = structTypeOf(typed.type);
      return { register: rebuiltAs(context, typed.register, { from, to }, span), type: to };
    }
    case 'tupled':
      return {
        register: tupleOf(context, [typed.register], span),
        type: tupleType([typed.type]),
      };
    case 'base':
      return asBase(context, typed, span);
    case 'untupled': {
      const element = singleElement(typed.type);
      if (element === undefined) {
        unreachable('Only a one-element tuple is untupled.');
      }
      const reference = context.tables.types.reference(element);
      return {
        register: context.code.tupleItem(typed.register, 0, reference, span),
        type: element,
      };
    }
    case 'parts': {
      const { to } = conversion;
      return { register: partsConverted(context, typed, to, span), type: to };
    }
    case 'split': {
      const { to } = conversion;
      return { register: convertingCall(context, typed, to, span), type: to };
    }
    case 'undecided':
      return unreachable('Lowering reads an instance, which fits its own types (`fitsAt`).');
    default: {
      const unhandled: never = conversion;
      return unhandled;
    }
  }
}

/**
 * A value of a literal type, or of a union of literals, as their base (§4.3): a lone literal is its
 * base's value already; a union's is the literal its variant states (`literalOf`).
 */
function asBase(context: CodeContext, typed: TypedValue, span: AnchoredSpan): TypedValue {
  const type = baseOfAll(typed.type);
  if (unfolded(typed.type).kind !== 'union') {
    return { register: typed.register, type };
  }
  const register = context.code.allocate(context.tables.types.reference(type));
  context.code.emit({ kind: 'literalOf', span, dst: register, src: typed.register });
  return { register, type };
}
/**
 * `typed` converted part by part into `to` (§8.1) where that changes its layout, by the entry of
 * the pair: a function's wraps it, any other's rebuilds it.
 */
function partsConverted(
  context: CodeContext,
  typed: TypedValue,
  to: Type,
  span: AnchoredSpan,
): Register {
  if (!changesLayout(partRulesOf(context), typed.type, to)) {
    return typed.register;
  }
  const from = unfolded(typed.type);
  const target = unfolded(to);
  if (from.kind === 'function' && target.kind === 'function') {
    return wrappedClosure(context, typed.register, { from, to: target }, span);
  }
  return convertingCall(context, typed, to, span);
}

/** `typed` made a value of `to` by the entry converting their pair (`convertingEntry`). */
function convertingCall(
  context: CodeContext,
  typed: TypedValue,
  to: Type,
  span: AnchoredSpan,
): Register {
  const { tables } = context;
  const entry = tables.index({ kind: 'converting', from: typed.type, to });
  return emitCall(
    context,
    { span, callee: entry, arguments: [typed.register] },
    tables.types.reference(to),
  );
}

/** `value`, a function of type `from`, wrapped as one of `to`: a closure of their wrapping entry. */
function wrappedClosure(
  context: CodeContext,
  value: Register,
  { from, to }: { readonly from: FunctionType; readonly to: FunctionType },
  span: AnchoredSpan,
): Register {
  const entry = context.tables.index({ kind: 'wrapping', from, to });
  return closureOf(context, { entry, captures: [value] }, context.tables.types.reference(to), span);
}

/** A closure of `entry`, of `type`, capturing `captures`. */
function closureOf(
  context: CodeContext,
  { entry, captures }: { readonly entry: FunctionId; readonly captures: readonly Register[] },
  type: TypeReference,
  span: AnchoredSpan,
): Register {
  const { code } = context;
  const dst = code.allocate(type);
  const taken = captures.map((capture) => code.take(capture, span));
  code.emit({
    kind: 'closure',
    span,
    dst,
    instance: { kind: 'entry', function: entry },
    captures: taken,
  });
  return dst;
}

/** `typed` made to fit `to`, as the checker fits the two types, its code pointing at `span`. */
export function fittedIn(
  code: CodeContext,
  typed: TypedValue,
  to: Type,
  span: AnchoredSpan,
): Register {
  const fit =
    code.checker.fitValue(typed, to) ??
    unreachable(`A part converted into ${tableKey(code.checker, to)} fits it.`);
  return appliedFit(code, typed, fit, span);
}

/** How a value is rebuilt inside a conversion's entry, each part fitted as the checker fits it. */
function rebuildingIn(code: CodeContext, span: AnchoredSpan): Rebuilding {
  const { tables } = code;
  return {
    span,
    converted: (part, to) => fittedIn(code, part, to, span),
    converter: (from, to) =>
      closureOf(
        code,
        { entry: tables.index({ kind: 'converting', from, to }), captures: [] },
        {
          kind: 'function',
          // As a plain `fn` type's value may (§7.4): it is passed where one is expected.
          disposable: true,
          parameters: [tables.types.reference(from)],
          result: tables.types.reference(to),
        },
        span,
      ),
    wrapped: (value, from, to) => wrappedClosure(code, value, { from, to }, span),
  };
}

/** The fit of a value of `from` where `to` is expected, which the checker found before. */
function fitBetween(context: Pick<CodeContext, 'checker'>, from: Type, to: Type): Fit {
  return (
    context.checker.fitOf(from, to) ??
    unreachable(`A part converted into ${tableKey(context.checker, to)} fits it.`)
  );
}

/**
 * The entry making a value of `entry.from` fit `entry.to` as the checker fits them; its own pair
 * converting part by part is rebuilt here, as converting it by this entry would call itself.
 */
export function convertingEntry(
  lowering: Lowering,
  entry: Extract<ConversionEntry, { readonly kind: 'converting' }>,
): CodeFunction {
  const { checker, tables } = lowering;
  const { from, to } = entry;
  const at = languageSite(lowering);
  const code = new SynthesizedCode(lowering, at.span, {
    parameters: [tables.types.reference(from)],
    result: tables.types.reference(to),
    mode: 'simple',
  });
  const [value] = code.parameters;
  if (value === undefined) {
    unreachable('A conversion takes the value it converts.');
  }
  code.return(convertedInEntry(code, { register: value, type: from }, to, at.span));
  return code.entry(tables.headerAt(conversionName(checker, entry), at.module, at.span));
}

/**
 * `typed` made to fit `to` inside the entry converting their pair, which converting it by that
 * entry would call again: a product split by its union part, or rebuilt part by part, here.
 */
function convertedInEntry(
  code: SynthesizedCode,
  typed: TypedValue,
  to: Type,
  span: AnchoredSpan,
): Register {
  const fit = fitBetween(code, typed.type, to);
  const { conversion } = fit;
  const how = rebuildingIn(code, span);
  if (conversion.kind === 'split') {
    return splitInto(code, typed, conversion.to, how);
  }
  return conversion.kind === 'parts' && fit.into === undefined
    ? rebuilt(code, typed, to, how)
    : appliedFit(code, typed, fit, span);
}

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
 * `typed`, what a function's call gave, made what one giving `to` gives where that function fits
 * (§6.4): converted as a value, or followed into a future of a wider value. A requirement's witness
 * gives it so (proposal 22, Rule 1), as a wrapper does. A plain result made a future is an async
 * entry's to return, a wrapper's or a dispatch's (synthesized/trait-objects.ts), never converted.
 */
export function fittedResult(
  code: CodeContext,
  typed: TypedValue,
  to: Type,
  span: AnchoredSpan,
): Register {
  const fit = resultConversion(code.checker, typed.type, to);
  switch (fit.kind) {
    case 'value':
      return fittedIn(code, typed, to, span);
    case 'awaited':
      return convertedFuture(
        code,
        typed.register,
        { value: fit.from, into: fit.to, type: to },
        rebuildingIn(code, span),
      );
    case 'resolved':
      return unreachable('Only an async entry returning a plain result makes its future.');
    default: {
      const unhandled: never = fit.kind;
      return unhandled;
    }
  }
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

/** `type`, whose value the checker converted into an anonymous struct, so a nominal struct. */
function structTypeOf(type: Type): StructValueType {
  if (type.kind !== 'nominal' && type.kind !== 'anonymous') {
    unreachable(
      `Only a struct's value converts into an anonymous struct, not a ${type.kind} type's.`,
    );
  }
  return type;
}

/** `type`, which the checker made async to fit, so a function type. */
function functionTypeOf(type: Type): FunctionType {
  if (type.kind !== 'function') {
    unreachable(`Only a function is made async, not a ${type.kind} type.`);
  }
  return type;
}

/**
 * The kind an entry built as a function of `type` waits in: that of the future it gives, which a
 * simple function type's mark doesn't say; its mark where it gives none.
 */
function builtKindOf(checker: LoweringChecker, type: FunctionType): Type {
  return awaitedOf(checker, type.result)?.mode ?? type.mark;
}

/** The base a literal type, or a union of literals of one base, is taken as. */
function baseOfAll(type: Type): Type {
  const [first] = membersOf(type);
  return first === undefined ? unreachable('A union has members.') : baseOf(first);
}
