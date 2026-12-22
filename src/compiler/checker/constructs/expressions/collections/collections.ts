/**
 * Collection literals (§3.3, §19.2, §8.2): what array and map literals (literals.ts) share, and
 * literals of other declared types.
 *
 * - An array literal's elements, and a map literal's keys and values, each agree on one type as an
 *   `if`'s branches do (constructs/agreement/agreement.ts): the expected type's argument decides
 *   when there is one, otherwise the first item's type, which later items are expected to have. An
 *   empty `[]` or `[:]` therefore needs an expected type.
 * - A spread takes any iterable (constructs/loops/iteration.ts): its items join an array literal's
 *   elements, and in a map literal they must be `(key, value)` tuples. A spread of the very
 *   collection its literal builds, an array into an array literal or a map into a map literal of
 *   `Map`, is copied whole where its items need no converting, with no `iterate`; any other goes
 *   through its cursor, so a string spreads its characters, and a map into an array literal its
 *   entries.
 * - A literal is a map literal only with an entry or as `[:]` (the parser decides), so `[...m]`
 *   is an array of `m`'s entries. Where a `Map` is expected, `[]` is an empty map.
 * - Where another declared type `C` is expected, a map literal, and an empty `[]`, starts from
 *   `C`'s default, Default's witness, and assigns each entry with `op_setIndex`, as `c[k] = v` would
 *   (§3.3). Those are calls the language makes (resolution/applying/implicit.ts), which must run at
 *   once (resolution/calls/collection-functions.ts): Default's `default` gives its type, never a
 *   future. Keys and values are checked on their own there, since `op_setIndex` is chosen by their
 *   types.
 * - An expected `T?` guides a literal like an expected `T`; fitting it then wraps the value (§4.2).
 * - Passed to a call, a literal whose own items don't decide its type, or an empty one, has the
 *   type the call decides (§8.1), a generic one of the constraint scope it joins
 *   (joining-literals.ts, empty-collections.ts).
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type {
  ArrayLiteral,
  MapEntry,
  MapLiteral,
  Spread,
} from '../../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import type { Invalid } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { CollectionRecord } from '../../../contexts/body/unit-records.ts';
import type { Pass, Passes, PassTable } from '../../../contexts/passes/passes.ts';
import { bodySite } from '../../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { writeElement } from '../../../resolution/calls/collection-functions.ts';
import {
  declaresDefault,
  defaultWitness,
} from '../../../resolution/conformance/witnesses/default-witness.ts';
import type { CollectionForm } from '../../../surface/body/checked-iteration.ts';
import { collectionTarget } from '../../../types/fitting/expected/index.ts';
import { isExact } from '../../../types/fitting/fit/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isStructType } from '../../../types/traits/fields/struct-keys.ts';
import { isPack } from '../../../types/type/functions/function-types.ts';
import type { NominalType, Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import { arrayElement, arrayOf } from '../../../types/type/well-known.ts';
import { type Produced, producedBy, settleAgreement } from '../../agreement/agreement.ts';
import { spreadOf } from '../../declarations/layout/spreads.ts';
import { checkIterated, iteratedItem } from '../../loops/iteration.ts';

/** The form of each collection literal of one body, for lowering. */
export class CollectionForms implements CollectionRecord {
  readonly #forms: PassTable<ArrayLiteral | MapLiteral, CollectionForm>;

  constructor(passes: Passes) {
    this.#forms = passes.table();
  }

  record(literal: ArrayLiteral | MapLiteral, form: CollectionForm): void {
    this.#forms.set(literal, form);
  }

  of(literal: ArrayLiteral | MapLiteral, pass?: Pass): CollectionForm {
    return this.#forms.get(literal, pass) ?? (literal.kind === 'MapLiteral' ? 'map' : 'array');
  }
}

/**
 * The item type of the array `expected` is, seen through optionals around it, as it guides an
 * array literal or a comprehension; undefined when it isn't an array.
 */
export function expectedArrayItem(
  context: BodyContext,
  expected: Type | undefined,
): Type | undefined {
  const target = collectionTarget(context.checker, expected);
  return target?.kind === 'array' ? target.item : undefined;
}

/**
 * A map literal, or an empty `[]`, of the declared type `type`: its `default()`, then a
 * `op_setIndex` for each entry and for each item of each spread (§3.3).
 */
export function checkDeclaredLiteral(
  context: BodyContext,
  node: ArrayLiteral | MapLiteral,
  type: NominalType,
): Type {
  context.collections.record(node, 'declared');
  const failure = () => checkerDiagnostics.mapLiteralType(node.span, typeText(type));
  // With no default declared the literal says what it needs; one declared that doesn't meet
  // Default is reported by conformance, which says why.
  const declared = declaresDefault(context.checker, type);
  const made = declared ? defaultWitness(bodySite(context, node), type) : undefined;
  if (made !== undefined) {
    context.implicit.record(node, 'default', made);
  } else if (!declared) {
    context.report(failure());
  }
  for (const entry of node.kind === 'MapLiteral' ? node.entries : []) {
    insertEntry(context, entry, type, made === undefined ? undefined : failure);
  }
  return made === undefined ? errorType : type;
}

/**
 * The `op_setIndex` that assigns `entry` of a literal of `type`, or its spread's items; only the
 * entry is checked when the literal has no value to assign it to (`failure` undefined).
 */
function insertEntry(
  context: BodyContext,
  entry: MapEntry | Spread | Invalid,
  type: NominalType,
  failure: (() => Diagnostic<AnchoredSpan>) | undefined,
): void {
  if (entry.kind === 'Invalid') {
    return;
  }
  const [key, value] =
    entry.kind === 'MapEntry'
      ? [context.expression(entry.key), context.expression(entry.value)]
      : pairOf(context, entry, checkIterated(context, entry, entry.expression));
  if (failure !== undefined) {
    writeElement(context, {
      node: entry,
      role: 'insert',
      container: type,
      key,
      element: value,
      failure,
    });
  }
}

/**
 * Whether a spread of a value of `type` fills a context, as a struct of the context's fields: an
 * anonymous struct, a type parameter's of known keys, or a struct spreading one's (`Using<S>`).
 * A declared struct of fields of its own, a `Range`, spreads its items as any iterable does.
 */
function fillsContext(context: BodyContext, type: Type): boolean {
  if (type.kind === 'nominal') {
    return isStructType(type) && spreadOf(context.checker, type) !== undefined;
  }
  return type.kind === 'anonymous' || context.checker.typeRules.keysOf(type, []) !== undefined;
}

/**
 * What a call's spread passes (§6.1, §8.1), the one place deciding it, by the type of what it
 * spreads: a pack's value is the pack, which fills a rest of that pack; a struct of fields named
 * by no declaration of its own (`fillsContext`) is passed whole, which fills a context
 * (binding.ts); anything else gives its items, which a rest parameter collects.
 */
export function spreadArgumentType(
  context: BodyContext,
  spread: Spread,
  item: Type | undefined,
): { readonly type: Type; readonly spreadsStruct: boolean } {
  const expected = item === undefined ? undefined : arrayOf(context.checker, item);
  const type = context.expression(spread.expression, expected);
  if (isPack(type)) {
    return { type, spreadsStruct: false };
  }
  // A literal's type its call may still be inferring is read as a choice made now reads it.
  const read = context.scopes.choosing(type, spread.expression);
  if (fillsContext(context, read)) {
    return { type: read, spreadsStruct: true };
  }
  return { type: itemsOf(context, spread, type, item), spreadsStruct: false };
}

/**
 * The type of the items a spread of a value of `type` gives: an array's elements, copied whole
 * unless they need converting to the `item`s expected, or what iterating gives.
 */
export function itemsOf(context: BodyContext, spread: Spread, type: Type, item?: Type): Type {
  const element = arrayElement(context.checker, type);
  const fit =
    element === undefined || item === undefined ? undefined : context.checker.fitOf(element, item);
  if (element === undefined || (fit !== undefined && !isExact(fit))) {
    return iteratedItem(context, spread, spread.expression, type) ?? errorType;
  }
  context.iterations.record(spread, { kind: 'copied', item: element });
  return element;
}

export function producedValue(
  context: BodyContext,
  node: Expression,
  expected: Type | undefined,
): Produced {
  return producedBy(context, node, context.expression(node, expected));
}

/** What a literal's `part`s agree on, reporting those that don't fit it. */
export function agreeOn(
  context: BodyContext,
  produced: readonly Produced[],
  expected: Type | undefined,
  part: 'element' | 'key' | 'value',
): Type | undefined {
  return settleAgreement(context, produced, expected, (span: AnchoredSpan, decided, found) =>
    checkerDiagnostics.itemTypes(span, part, typeText(decided), typeText(found)),
  );
}

/** The key and value types of a map spread's `item`, which must be a `(key, value)` tuple. */
export function pairOf(
  context: BodyContext,
  spread: Spread,
  item: Type | undefined,
): readonly [Type, Type] {
  const [key, value] = item?.kind === 'tuple' && item.elements.length === 2 ? item.elements : [];
  if (item !== undefined && (key === undefined || value === undefined)) {
    context.report(checkerDiagnostics.mapSpreadItems(spread.expression.span, typeText(item)));
  }
  return [key ?? errorType, value ?? errorType];
}
