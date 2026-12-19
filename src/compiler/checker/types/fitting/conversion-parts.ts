/**
 * The semantic children of a selected conversion (§8.1). Lowering interprets them with concrete
 * declaration rows, constant evaluation picks the child its form holds, and lifetime analysis
 * visits every possible child in witness order. Child fits can be recursive, so a projection
 * describes just the current value.
 *
 * - A union's value converts as the member it holds: each member into the whole type.
 * - A struct's or an anonymous struct's value into an anonymous struct, field by field, by index in
 *   the one name order every struct lays its fields out in (types/type/fields/field-order.ts).
 * - A function, as the per-form table relates its parts: what the other takes into what it takes,
 *   but a `&`, passed on as it is; what it gives into what the other gives, or into the value of
 *   the future the other gives (§6.4).
 * - Tuples element by element; an array's items, a map's values; another nominal type's fields,
 *   every variant's for an enum, and none of a host's, whose JSON a wider type reads alike.
 * - A product, a tuple or an anonymous struct, whose part is a union splits by it (proposal 21,
 *   note 3): `(Int, String | Bool)` holds the values of `(Int, String) | (Int, Bool)`, two forms of
 *   one set only factoring would join, so a value of the first goes where the second is expected as
 *   each of its products does, told apart by the member its union part holds (`productSplitOf`). A
 *   nominal type's arguments never split it, its instances being no union of one another (Rule 4's
 *   variance), and a recursive type isn't read through, so splitting ends.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Checker } from '../../check.ts';
import { futuresOf, type ResultFit, resultFitOf } from '../type/functions/futures.ts';
import type {
  FieldMember,
  FunctionType,
  NominalType,
  StructValueType,
  Type,
  UnionType,
} from '../type/index.ts';
import { unfolded } from '../type/recursive-types.ts';
import { typeChildren, withTypeChildren } from '../type/type-children.ts';
import { wellKnownArguments } from '../type/well-known.ts';
import { pairedParts } from './fit/paired-parts.ts';

/** What pairing parts reads of the program. */
export type PartRules = Pick<Checker, 'fitOf' | 'fieldsOf' | 'variantsOf' | 'wellKnownType'>;

/** A source value and its selected destination, in conversion order. */
export interface PartPair {
  readonly from: Type;
  readonly to: Type;
}

interface ResultConversion extends PartPair {
  readonly kind: ResultFit['kind'];
}

interface FieldPair extends PartPair {
  readonly name: string;
}

/**
 * A function records its selected result adaptation. Record fields are read on demand: converting
 * a nominal to an anonymous struct changes its layout even when no child has been queried.
 */
export type ConversionParts =
  | { readonly kind: 'members'; readonly from: UnionType; readonly to: Type }
  | { readonly kind: 'tuple'; readonly parts: readonly PartPair[] }
  | {
      readonly kind: 'fields';
      readonly to: StructValueType;
      readonly fields: () => readonly FieldPair[];
    }
  | {
      readonly kind: 'variants';
      readonly to: NominalType;
      readonly variants: readonly {
        readonly name: string;
        readonly fields: readonly FieldPair[];
      }[];
    }
  | {
      readonly kind: 'array' | 'map';
      readonly from: NominalType;
      readonly to: NominalType;
      readonly item: PartPair;
    }
  | {
      readonly kind: 'function';
      readonly from: FunctionType;
      readonly to: FunctionType;
      readonly result: ResultConversion;
      readonly parts: readonly PartPair[];
    }
  | { readonly kind: 'opaque' }
  | { readonly kind: 'unresolved' };

/** The converted value's children, retaining the selector lowering or a constant uses to reach each one. */
export function conversionParts(rules: PartRules, given: Type, target: Type): ConversionParts {
  const from = unfolded(given);
  const to = unfolded(target);
  if (from.kind === 'union') {
    return { kind: 'members', from, to };
  }
  if (to.kind === 'anonymous') {
    return from.kind === 'anonymous' || from.kind === 'nominal'
      ? { kind: 'fields', to, fields: () => fieldPairs(rules.fieldsOf(from), to.fields) }
      : { kind: 'unresolved' };
  }
  if (from.kind === 'tuple' && to.kind === 'tuple') {
    return {
      kind: 'tuple',
      parts: (pairedParts(from, to) ?? []).map(({ first, second }) => ({
        from: first,
        to: second,
      })),
    };
  }
  if (from.kind === 'function' && to.kind === 'function') {
    return functionParts(rules, from, to);
  }
  return from.kind === 'nominal' && to.kind === 'nominal'
    ? nominalParts(rules, from, to)
    : { kind: 'unresolved' };
}

/** A function passes values back toward the source and gives the fitted result forward. */
function functionParts(rules: PartRules, from: FunctionType, to: FunctionType): ConversionParts {
  const result = resultConversion(rules, from.result, to.result);
  const parts = (pairedParts(from, to) ?? []).flatMap(
    ({ first, second, role, variance }): PartPair[] => {
      if (role === 'result') {
        return [result];
      }
      switch (variance.kind) {
        case 'covariant':
          return [{ from: first, to: second }];
        case 'contravariant':
          return [{ from: second, to: first }];
        default:
          return [];
      }
    },
  );
  return { kind: 'function', from, to, result, parts };
}

/** Collections convert the value argument; other declarations convert their stored fields. */
function nominalParts(rules: PartRules, from: NominalType, to: NominalType): ConversionParts {
  for (const kind of ['array', 'map'] as const) {
    const args = wellKnownArguments(rules, wellKnown[kind], from);
    if (args !== undefined) {
      const item = args.at(-1) ?? unreachable('A collection declares its value parameter.');
      const into = to.arguments.at(-1) ?? unreachable('A collection converts to another instance.');
      return { kind, from, to, item: { from: item, to: into } };
    }
  }
  const fields = rules.fieldsOf(from);
  if (fields !== undefined) {
    return { kind: 'fields', to, fields: () => fieldPairs(fields, rules.fieldsOf(to)) };
  }
  const variants = rules.variantsOf(from);
  if (variants !== undefined) {
    const targets = rules.variantsOf(to) ?? [];
    return {
      kind: 'variants',
      to,
      variants: variants.map(({ name, fields: own }, index) => ({
        name,
        fields: fieldPairs(own, targets[index]?.fields),
      })),
    };
  }
  return { kind: 'opaque' };
}

/** Fields of one selected declaration or variant, paired in its layout order. */
function fieldPairs(
  from: readonly FieldMember[] | undefined,
  to: readonly FieldMember[] | undefined,
): readonly FieldPair[] {
  if (from === undefined || to === undefined || from.length !== to.length) {
    return unreachable('A selected field conversion has two complete rows of the same length.');
  }
  return from.map((field, index) => {
    const target = to[index];
    if (target?.name !== field.name) {
      return unreachable('A converted field has the same selector in both rows.');
    }
    return { name: field.name, from: field.type, to: target.type };
  });
}

/** Every child conversion in witness order, including all alternatives of a union or enum. */
export function partPairs(parts: ConversionParts): readonly PartPair[] {
  switch (parts.kind) {
    case 'members':
      return parts.from.members.map((from) => ({ from, to: parts.to }));
    case 'tuple':
    case 'function':
      return parts.parts;
    case 'fields':
      return parts.fields();
    case 'variants':
      return parts.variants.flatMap((variant) => variant.fields);
    case 'array':
    case 'map':
      return [parts.item];
    case 'opaque':
    case 'unresolved':
      return [];
    default: {
      const unhandled: never = parts;
      return unhandled;
    }
  }
}

/**
 * How a function's result `given` fits where one giving `expected` is, as the checker fits values
 * (§6.4): as it is, made a future already resolved, or followed into a future of a wider value.
 * Undefined where it doesn't fit.
 */
export function resultFitBetween(
  rules: Pick<Checker, 'fitOf' | 'wellKnownType'>,
  given: Type,
  expected: Type,
): ResultFit | undefined {
  const fits = (value: Type, place: Type) => rules.fitOf(value, place) !== undefined;
  return resultFitOf(given, expected, fits, futuresOf(rules));
}

/** How a function's result `from`, which the checker found fits, fits where `to` is expected. */
export function resultConversion(
  rules: Pick<Checker, 'fitOf' | 'wellKnownType'>,
  from: Type,
  to: Type,
): ResultConversion {
  const fit =
    resultFitBetween(rules, from, to) ??
    unreachable('A function converted part by part gives what fits.');
  return fit.kind === 'value'
    ? { kind: fit.kind, from, to }
    : { kind: fit.kind, from: fit.value, to: fit.into };
}

/** Where a product's first union part is, a position per product read through, and that union. */
interface ProductSplit {
  readonly path: readonly number[];
  readonly union: UnionType;
}

/** The first union part of `type`, a product, as `ProductSplit` says; undefined where it has none. */
export function productSplitOf(type: Type): ProductSplit | undefined {
  if (type.kind !== 'tuple' && type.kind !== 'anonymous') {
    return undefined;
  }
  for (const [index, part] of typeChildren(type).entries()) {
    if (part.kind === 'union') {
      return { path: [index], union: part };
    }
    const inner = productSplitOf(part);
    if (inner !== undefined) {
      return { path: [index, ...inner.path], union: inner.union };
    }
  }
  return undefined;
}

/** `type`, a product, with its part at `path` replaced by `part`. */
export function withPartAt(type: Type, path: readonly number[], part: Type): Type {
  const [index, ...inner] = path;
  if (index === undefined) {
    return part;
  }
  const parts = typeChildren(type);
  const replaced = parts.map((each, at) => (at === index ? withPartAt(each, inner, part) : each));
  return withTypeChildren(type, replaced);
}

/** The products `type` splits into by its first union part, one per member; undefined for none. */
export function splitProducts(type: Type): readonly Type[] | undefined {
  const split = productSplitOf(type);
  return split?.union.members.map((member) => withPartAt(type, split.path, member));
}
