/**
 * What compile time computes values as (constant-form.ts), and how the walk (index.ts) reports a
 * part of an initializer: computed, refused, failed in a call it makes, or already in error. The implicit conversions compile
 * time makes are here too (§4.1): taken into or out of a one-element tuple (§4.5), a struct's value
 * rebuilt as its anonymous struct, its fields in the anonymous struct's name order (§5.2), a value
 * put into a union as one of its members, as a `Json` literal is at any depth, and a value
 * converted part by part (§8.1), each part as the checker fits it, as lowering converts a value
 * (lowering/functions/fits/). A function value made async or converted part by part stays a
 * function value, of the pair of types (constant-form.ts `ConstantCode`), which lowering wraps where
 * the conversion changes its layout. A value put into an `any` type is held as the run holds it
 * (`heldForm`). A union widened member by member needs the runtime, so it is refused. A recursive
 * union's members are flattened into a union holding it (§4.6), so every member a form names is its
 * union's own.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { FitStep } from '../../surface/body/checked-fit.ts';
import type { ConstantFailure } from '../../surface/declared/constants/constant-evaluator.ts';
import {
  type ConstantForm,
  formSemantics,
} from '../../surface/declared/constants/constant-form.ts';
import { numericForm } from '../../surface/declared/constants/literal-forms.ts';
import { laidOutElementsOf } from '../../types/algebra/layout.ts';
import {
  type ConversionParts,
  conversionParts,
  type PartPair,
  type PartRules,
} from '../../types/fitting/conversion-parts.ts';
import type { Fit } from '../../types/fitting/fit/index.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import type { AnyType, FunctionType, Type } from '../../types/type/index.ts';
import { baseOf } from '../../types/type/literals.ts';
import { unfolded } from '../../types/type/recursive-types.ts';
import { tupleType } from '../../types/type/tuples.ts';

/**
 * Why a call of a function a constant may make is refused before it runs (calls.ts): no evaluator
 * was given, its module is read as data, its result is a value only an instance holds, or its type
 * arguments are known only per instantiation.
 */
export type CallRefusal =
  | { readonly kind: 'unevaluated' }
  | { readonly kind: 'dataModule' }
  | { readonly kind: 'instanceResult'; readonly type: Type }
  | { readonly kind: 'openInstance' };

/**
 * How computing a part of an initializer went: computed; refused, as no value compile time
 * computes, or as a call refused before it runs (`why`); failed, a call it ran computing none (the
 * evaluator's `ConstantFailure`); or already in error.
 */
export type Outcome =
  | { readonly kind: 'computed'; readonly form: ConstantForm }
  | { readonly kind: 'refused'; readonly part: NodeOf<string>; readonly why?: CallRefusal }
  | { readonly kind: 'failed'; readonly part: NodeOf<string>; readonly failure: ConstantFailure }
  | { readonly kind: 'unknown' };

export const unknown: Outcome = { kind: 'unknown' };

export function computed(form: ConstantForm): Outcome {
  return { kind: 'computed', form };
}

export function refused(
  part: NodeOf<string>,
  why?: CallRefusal,
): Extract<Outcome, { readonly kind: 'refused' }> {
  return why === undefined ? { kind: 'refused', part } : { kind: 'refused', part, why };
}

/** What converting a form reads of the checker. */
type Forming = PartRules & Pick<CheckerContext, 'typeRules'>;

/**
 * `form` converted by each of `steps` in turn, as the view computing reads the body fits it
 * (`CheckedBody.fitsAt`); undefined where one is a fit only the runtime makes.
 */
export function fittedBy(
  form: ConstantForm,
  steps: readonly FitStep[],
  checker: Forming,
): ConstantForm | undefined {
  return steps.reduce<ConstantForm | undefined>(
    (current, { from, fit }) => current && fittedForm(current, from, fit, checker),
    form,
  );
}

/** `form`, a value of `from`, made to fit as `fit` says; undefined for a fit only the runtime makes. */
function fittedForm(
  form: ConstantForm,
  from: Type,
  { conversion, into }: Fit,
  checker: Forming,
): ConstantForm | undefined {
  const converted = convertedForm({ form, from }, conversion, checker);
  if (into === undefined || converted === undefined) {
    return converted;
  }
  const { union, member } = into;
  return union.kind === 'union' && member !== undefined
    ? { kind: 'member', holder: union, member, value: converted }
    : undefined;
}

/** A form, and the type it is a value of. */
interface TypedForm {
  readonly form: ConstantForm;
  readonly from: Type;
}

/** `form` converted as `conversion` says; undefined for a conversion only the runtime makes. */
function convertedForm(
  { form, from }: TypedForm,
  conversion: Fit['conversion'],
  checker: Forming,
): ConstantForm | undefined {
  switch (conversion.kind) {
    case 'numeric':
      return numericForm(conversion.value);
    case 'none':
      return form;
    case 'base':
      // A union of literals' value is its member's literal, which is its base's value already.
      return form.kind === 'member' ? form.value : form;
    case 'tupled':
      return { kind: 'tuple', elements: [form] };
    case 'untupled': {
      const [element] = form.kind === 'tuple' && form.elements.length === 1 ? form.elements : [];
      return element ?? unreachable('Only a one-element tuple is untupled.');
    }
    case 'anonymousStruct': {
      if (form.kind !== 'struct') {
        return unreachable("Only a struct's value converts into its anonymous struct.");
      }
      // A struct and its anonymous struct lay out the same fields in one order (field-order.ts).
      return { kind: 'struct', type: conversion.to, fields: form.fields };
    }
    case 'parts':
      return partsForm({ form, from }, conversion.to, checker);
    case 'async':
    case 'context':
      return convertedFunction({ form, from }, conversion.to);
    case 'any':
      return heldForm({ form, from }, conversion.to);
    case 'split':
      return undefined;
    case 'undecided':
      return unreachable('Computing reads an instance, which fits its own types (`fitsAt`).');
    default: {
      const unhandled: never = conversion;
      return unhandled;
    }
  }
}

/**
 * `form` as the value the `any` type `holder` holds (§8.3), the one place that decides what it holds,
 * as the run does (lowering/values/into-any.ts): another `any` type's value its held value, a
 * union's the value of its member, any other its own, a literal's as its base's (§4.3).
 */
function heldForm({ form, from }: TypedForm, holder: AnyType): ConstantForm {
  switch (form.kind) {
    case 'any':
      return { ...form, holder };
    case 'member':
      return heldForm({ form: form.value, from: form.member }, holder);
    default:
      return { kind: 'any', holder, member: baseOf(from), value: form };
  }
}

/**
 * `form` converted part by part into `to` (§8.1): a union's value as the member it holds, an
 * array's items, a map's values, a tuple's elements and a struct's fields each as the checker fits
 * it, and a function value as one of the type it is converted to; undefined where a part needs the
 * runtime.
 */
function partsForm(
  { form, from }: TypedForm,
  to: Type,
  checker: Forming,
): ConstantForm | undefined {
  switch (form.kind) {
    case 'member':
      return fittedPart(form.value, { from: form.member, to: unfolded(to) }, checker);
    case 'tuple': {
      // A declared tuple can exclude a value; the constant's slots follow its layout.
      const value = laidOutElementsOf(from, checker.typeRules);
      const target = laidOutElementsOf(to, checker.typeRules);
      if (value === undefined || target === undefined) {
        return undefined;
      }
      const parts = conversionParts(checker, tupleType(value), tupleType(target));
      if (parts.kind !== 'tuple') {
        return undefined;
      }
      const elements = allFitted(form.elements, (element, index) =>
        fittedPart(element, parts.parts[index], checker),
      );
      return elements && { kind: 'tuple', elements };
    }
    case 'struct':
    case 'variant':
      return recordForm(form, conversionParts(checker, form.type, to), checker);
    case 'array':
    case 'map':
      return collectionForm(form, conversionParts(checker, from, to), checker);
    case 'function': {
      const target = unfolded(to);
      return target.kind === 'function' ? convertedFunction({ form, from }, target) : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * A function value of `from` taken as one of `to`, which runs it (`ConstantCode`): the value itself
 * where the two types are one, so a value has one form whatever names it.
 */
export function convertedFunction(
  { form, from }: TypedForm,
  to: FunctionType,
): ConstantForm | undefined {
  const source = unfolded(from);
  if (form.kind !== 'function' || source.kind !== 'function') {
    return undefined;
  }
  return sameNormalForm(source, to)
    ? form
    : { kind: 'function', code: { kind: 'converted', from: source, to, value: form } };
}

/**
 * A nominal or structural value fits field by field. An enum needs the row of its own variant.
 */
function recordForm(
  form: Extract<ConstantForm, { kind: 'struct' | 'variant' }>,
  parts: ConversionParts,
  checker: Forming,
): ConstantForm | undefined {
  const converted = (pairs: readonly PartPair[]) =>
    allFitted(form.fields, (field, index) => fittedPart(field, pairs[index], checker));
  if (form.kind === 'struct' && parts.kind === 'fields') {
    const fields = converted(parts.fields());
    return fields && { kind: 'struct', type: parts.to, fields };
  }
  if (form.kind === 'variant' && parts.kind === 'variants') {
    const variant = parts.variants.find(({ name }) => name === form.name);
    const fields = variant && converted(variant.fields);
    return fields && { kind: 'variant', type: parts.to, name: form.name, fields };
  }
  return undefined;
}

/** A collection repeats one child conversion for every item or map value, preserving keys. */
function collectionForm(
  form: Extract<ConstantForm, { kind: 'array' | 'map' }>,
  parts: ConversionParts,
  checker: Forming,
): ConstantForm | undefined {
  if (form.kind === 'array' && parts.kind === 'array') {
    const elements = allFitted(form.elements, (element) =>
      fittedPart(element, parts.item, checker),
    );
    return elements && { kind: 'array', elements };
  }
  if (form.kind !== 'map' || parts.kind !== 'map') {
    return undefined;
  }
  const entries = allFitted(form.entries, ([key, value]) => {
    const fitted = fittedPart(value, parts.item, checker);
    return fitted && ([key, fitted] as const);
  });
  return entries && formSemantics.mapOf(entries);
}

/** A product or collection stops at the first child whose conversion requires the runtime. */
function allFitted<T>(
  values: readonly T[],
  convert: (value: T, index: number) => T | undefined,
): readonly T[] | undefined {
  const fitted: T[] = [];
  for (const [index, value] of values.entries()) {
    const part = convert(value, index);
    if (part === undefined) {
      return undefined;
    }
    fitted.push(part);
  }
  return fitted;
}

/** The selected child supplies both ends of the fit; an unavailable child has no constant form. */
function fittedPart(
  form: ConstantForm,
  pair: PartPair | undefined,
  checker: Forming,
): ConstantForm | undefined {
  if (pair === undefined) {
    return undefined;
  }
  const fit = checker.fitOf(pair.from, pair.to);
  return fit === undefined ? undefined : fittedForm(form, pair.from, fit, checker);
}

/**
 * The items a spread of `form`, an array or a map, gives: its elements, or its entries as tuples.
 */
export function itemsOf(form: ConstantForm): readonly ConstantForm[] {
  switch (form.kind) {
    case 'array':
      return form.elements;
    case 'map':
      return form.entries.map(([key, value]) => ({ kind: 'tuple', elements: [key, value] }));
    default:
      return [];
  }
}

/** The key and value of a `(key, value)` tuple, a map literal's item. */
export function pairOf(item: ConstantForm): (readonly [ConstantForm, ConstantForm])[] {
  const [key, value] = item.kind === 'tuple' ? item.elements : [];
  return key === undefined || value === undefined ? [] : [[key, value]];
}
