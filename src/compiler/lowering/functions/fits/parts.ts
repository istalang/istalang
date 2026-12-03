/**
 * A value converted part by part (§8.1), as lowering derives it from the two types an
 * instantiation made, never from steps the checker recorded: the checker says only what a value
 * converts into (checker/types/fitting/fit/).
 *
 * - Only a conversion changing how the value is laid out rebuilds it (`changesLayout`): a part
 *   going into a union becomes a variant of it, so `Array<Int>` into `Array<Int?>` wraps each item;
 *   a literal taken as its base is its base's value already, so `Box<"s">` into `Box<String>` is
 *   the value as it is. Its declaration stays, and that is all `==` and a map's keys compare of it
 *   besides its parts (definition/values/equality.ts).
 * - An array's items are converted by the prelude's `map`, a map's values by `_mapValues`, each
 *   given a function converting one, as a future given by a function widened is by `_converted`
 *   (`convertedFuture`), so the future stays the call's own; a struct's, a variant's, a tuple's and
 *   an anonymous struct's fields one by one; a union's value as the member it holds; a function by
 *   wrapping it in one converting what it takes and gives. A host's value is its payload's JSON,
 *   which a wider type reads alike, so it stays as it is.
 * - Each pair of types is converted by one entry (../../tables/instances/index.ts,
 *   `ConversionEntry`), which the caller passes in (`Rebuilding`), so a recursive type's value
 *   converts by its entry calling itself.
 */

import type { Register } from '../../../../definition/operands.ts';
import { partConversionFunctions } from '../../../../foundation/language/well-known/implicit-calls.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import {
  type ConversionParts,
  conversionParts,
  type PartPair,
  type PartRules,
  partPairs,
} from '../../../checker/types/fitting/conversion-parts.ts';
import type { Fit } from '../../../checker/types/fitting/fit/index.ts';
import { sameNormalForm } from '../../../checker/types/identity/identity.ts';
import { UnfoldingPairs } from '../../../checker/types/identity/unfolding-pairs.ts';
import { awaitedOf } from '../../../checker/types/type/functions/futures.ts';
import type { FunctionType, Type } from '../../../checker/types/type/index.ts';
import { membersOf } from '../../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { emitCall } from '../../calls/emit-call.ts';
import type { CodeContext, Lowering, TypedValue } from '../../context.ts';
import { rootInstance } from '../../tables/instances/index.ts';
import { eachMember } from '../../values/members/index.ts';
import { construct, tupleOf } from '../../values/struct-values.ts';
import { buildVariant } from '../../values/variant-values.ts';

/** What rebuilding a value reads of the conversion it is part of. */
export interface Rebuilding {
  readonly span: AnchoredSpan;
  /** A part made to fit `to`, as the checker fits it. */
  readonly converted: (part: TypedValue, to: Type) => Register;
  /** A function value converting a value of `from` into `to`: a collection's items' converter. */
  readonly converter: (from: Type, to: Type) => Register;
  /** A function value of type `from` wrapped as one of type `to`. */
  readonly wrapped: (value: Register, from: FunctionType, to: FunctionType) => Register;
}

/**
 * What pairing parts reads (conversion-parts.ts): fitting, and the fields and variants of declared
 * types as lowering reads them, concrete (../../declared-types.ts).
 */
export function partRulesOf({ checker, tables }: Lowering): PartRules {
  return {
    fitOf: checker.fitOf,
    wellKnownType: (declaration, typeArguments) =>
      checker.wellKnownType(declaration, typeArguments),
    fieldsOf: tables.declared.fieldsOf,
    variantsOf: tables.declared.variantsOf,
  };
}

/**
 * Whether making a value of `from` fit `to` changes how it is laid out, so it must be built again;
 * a pair met again while it is asked holds nothing new.
 */
export function changesLayout(
  rules: PartRules,
  from: Type,
  to: Type,
  relating = new UnfoldingPairs(),
): boolean {
  if (sameNormalForm(from, to)) {
    return false;
  }
  const fit = rules.fitOf(from, to) ?? unreachable('A conversion is between types that fit.');
  return fitChangesLayout(rules, from, fit, relating);
}

function fitChangesLayout(
  rules: PartRules,
  from: Type,
  fit: Fit,
  relating: UnfoldingPairs,
): boolean {
  const { conversion } = fit;
  if (fit.into !== undefined) {
    return true;
  }
  switch (conversion.kind) {
    case 'none':
      return false;
    case 'base':
      // A union of literals is a tag; a literal alone is its base's value already.
      return membersOf(from).length > 1;
    case 'parts':
      return relating.relate(from, conversion.to, false, (value, place) => {
        const parts = conversionParts(rules, value, place);
        return (
          parts.kind === 'members' ||
          (parts.kind === 'fields' &&
            value.kind !== 'anonymous' &&
            parts.to.kind === 'anonymous') ||
          (parts.kind === 'function' && parts.result.kind === 'resolved') ||
          partPairs(parts).some((pair) => changesLayout(rules, pair.from, pair.to, relating))
        );
      });
    default:
      return true;
  }
}

/** Emits one level of a conversion. The checker supplies selectors, and lowering assigns their offsets. */
export function rebuilt(
  context: CodeContext,
  value: TypedValue,
  to: Type,
  how: Rebuilding,
): Register {
  const parts = conversionParts(partRulesOf(context), value.type, to);
  const { register } = value;
  const { code, tables } = context;
  switch (parts.kind) {
    case 'members':
      return eachMember(
        context,
        { register, type: parts.from },
        { result: to, span: how.span },
        (member) => how.converted(member, parts.to),
      );
    case 'function':
      return how.wrapped(register, parts.from, parts.to);
    case 'fields': {
      const fields = parts.fields().map((field, index) => {
        const read = code.structField(
          register,
          index,
          tables.types.reference(field.from),
          how.span,
        );
        return [field.name, convertedRegister(how, read, field)] as const;
      });
      return construct(context, parts.to, new Map(fields), how.span);
    }
    case 'tuple': {
      const elements = parts.parts.map((part, index) =>
        convertedRegister(
          how,
          code.tupleItem(register, index, tables.types.reference(part.from), how.span),
          part,
        ),
      );
      return tupleOf(context, elements, how.span);
    }
    case 'variants':
      return rebuiltVariant(context, register, parts, how);
    case 'array':
    case 'map':
      return preludeConversion(context, {
        name: parts.kind === 'map' ? partConversionFunctions.values : partConversionFunctions.items,
        typeArguments: [...parts.from.arguments, parts.item.to],
        arguments: [register, how.converter(parts.item.from, parts.item.to)],
        result: parts.to,
        span: how.span,
      });
    case 'opaque':
      return register;
    case 'unresolved':
      return unreachable('A concrete conversion has a value form to rebuild.');
    default: {
      const unhandled: never = parts;
      return unhandled;
    }
  }
}

/** Converts the register read at a field or tuple slot according to its selected type pair. */
function convertedRegister(how: Rebuilding, register: Register, pair: PartPair): Register {
  return how.converted({ register, type: pair.from }, pair.to);
}

/**
 * `future`, of a future of `value`, where `type`, a future of `into` of its kind, is expected, as a
 * function widened gives it (§6.4): itself where its value keeps its layout, else the prelude's
 * `_converted` of it, given the converter of its value.
 */
export function convertedFuture(
  context: CodeContext,
  future: Register,
  { value, into, type }: { readonly value: Type; readonly into: Type; readonly type: Type },
  how: Rebuilding,
): Register {
  const { checker } = context;
  if (!changesLayout(partRulesOf(context), value, into)) {
    return future;
  }
  const mode = awaitedOf(checker, type)?.mode ?? unreachable('A widened future has a kind.');
  return preludeConversion(context, {
    name: partConversionFunctions.futureValue,
    typeArguments: [value, into, mode],
    arguments: [future, how.converter(value, into)],
    result: type,
    span: how.span,
  });
}

/** What the prelude's conversion function `name` gives of `arguments`, as `result`. */
function preludeConversion(
  context: CodeContext,
  conversion: {
    readonly name: string;
    readonly typeArguments: readonly Type[];
    readonly arguments: readonly Register[];
    readonly result: Type;
    readonly span: AnchoredSpan;
  },
): Register {
  const { checker, tables } = context;
  const { name, span } = conversion;
  const declaration =
    checker.languageFunctions('prelude', name)[0] ??
    unreachable(`The prelude declares no '${name}'.`);
  const instance = rootInstance(checker, declaration, conversion.typeArguments);
  return emitCall(
    context,
    { span, callee: tables.index({ kind: 'instance', instance }), arguments: conversion.arguments },
    tables.types.reference(conversion.result),
  );
}

/** An enum value visits only its selected variant; the other arms of the switch keep their written order. */
function rebuiltVariant(
  context: CodeContext,
  register: Register,
  parts: Extract<ConversionParts, { kind: 'variants' }>,
  how: Rebuilding,
): Register {
  const { code, tables } = context;
  const { span } = how;
  const result = code.allocate(tables.types.reference(parts.to));
  const labels = parts.variants.map(() => code.newLabel());
  const end = code.newLabel();
  code.switch(register, labels, span);
  parts.variants.forEach((variant, index) => {
    code.place(labels[index] ?? unreachable('Each variant has its label.'));
    const fields = variant.fields.map((field, position) => {
      const read = code.variantField(
        register,
        { variant: index, field: position },
        tables.types.reference(field.from),
        span,
      );
      return convertedRegister(how, read, field);
    });
    buildVariant(context, { type: parts.to, name: variant.name, fields }, span, result);
    code.jump(end, span);
  });
  code.place(end);
  return result;
}
