/**
 * The items of a literal of a struct spreading `...S` (§5.2) that name none of its own fields:
 * each gives a field of `S`. Where `S` is decided before the items (written, or a leading spread's),
 * each is checked as that field and a name `S` lacks is reported; else they give `S`, the struct of
 * their names typed by their values (../named-items.ts), matched as a type argument is. Either way
 * each is given as the field `S["name"]`, which the literal's type arguments settle, so it is fitted
 * and recorded as the struct's own fields are (index.ts).
 */

import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { isDeclaredStruct } from '../../../../../syntax/declarations/structs.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type {
  FieldInitializer,
  FieldsLiteral,
} from '../../../../../syntax/expressions/structs/index.ts';
import { itemName, itemValue } from '../../../../../syntax/expressions/structs/index.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { itemField } from '../../../../surface/fields/struct-items.ts';
import { openKeysIn } from '../../../../types/parts/type-parts.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { anonymousStructType } from '../../../../types/type/fields/anonymous-structs.ts';
import type { FieldMember, Type } from '../../../../types/type/index.ts';
import { literalType } from '../../../../types/type/literals.ts';
import { namedItemsStruct } from '../named-items.ts';
import { checkRefused, type LiteralItems, literalName } from './items.ts';

/** The items of `node` that name none of `fields`, which a spread takes; none without one. */
export function spreadItemsOf(
  node: FieldsLiteral,
  fields: readonly FieldMember[],
  spread: Type | undefined,
): readonly FieldInitializer[] {
  return spread === undefined
    ? []
    : node.items.filter(
        (item): item is FieldInitializer =>
          item.kind === 'FieldInitializer' && itemField(itemName(item), fields) < 0,
      );
}

/** The field `name` of the spread `spread` gives, as declared: `S["name"]`. */
function spreadField(spread: Type, name: string): FieldMember {
  return { name, type: { kind: 'field', of: spread, key: literalType(name) } };
}

/** A value an item gives the field `name` of a spread, and its type. */
interface SpreadValue {
  readonly name: string;
  readonly value: Expression;
  readonly type: Type;
}

/**
 * Checks `spreadItems`, the items `items`' literal gives its spread `spread`, adding each to the
 * given fields after the shape's own; the fields they give, in that order.
 */
export function checkSpreadItems(
  context: BodyContext,
  items: LiteralItems,
  spread: Type,
  spreadItems: readonly FieldInitializer[],
): readonly FieldMember[] {
  const { inference, shape, given } = items;
  const decided = inference.settledIn(spread);
  const isDecided = openKeysIn(decided).every((parameter) => !inference.isUnknown(parameter));
  const known = isDecided ? context.checker.fieldsOf(decided) : undefined;
  const values =
    known === undefined
      ? inferredValues(context, items, spread, spreadItems)
      : decidedValues(context, items, known, spreadItems);
  return values.map(({ name, value, type }, index) => {
    const field = spreadField(spread, name);
    given.set(shape.fields.length + index, {
      node: value,
      type,
      declared: field.type,
      isLiteral: false,
    });
    return field;
  });
}

/** The values `spreadItems` give a spread not decided yet, which they give: their struct (§5.2). */
function inferredValues(
  context: BodyContext,
  items: LiteralItems,
  spread: Type,
  spreadItems: readonly FieldInitializer[],
): readonly SpreadValue[] {
  const { inference, node, shape } = items;
  const built = namedItemsStruct(context, spreadItems, undefined, node.items.length);
  items.fits &&= built.fits;
  const owner =
    shape.owner !== undefined && isDeclaredStruct(shape.owner)
      ? shape.owner
      : unreachable('Only a struct declaration spreads a type.');
  // Built at the struct, as no relation reads where an anonymous struct was written.
  const fields = built.items.map((each) => each.field);
  inference.match(spread, anonymousStructType(owner, fields));
  return built.items.map(({ name, field, source }) => ({
    name,
    value: source.value,
    type: field.type,
  }));
}

/**
 * The values `spreadItems` give the `known` fields of a spread decided before them, each checked as
 * its field; one naming no field, or one given already, is reported.
 */
function decidedValues(
  context: BodyContext,
  items: LiteralItems,
  known: readonly FieldMember[],
  spreadItems: readonly FieldInitializer[],
): readonly SpreadValue[] {
  const { node, shape } = items;
  const values: SpreadValue[] = [];
  for (const item of spreadItems) {
    const name = item.name.text;
    const value = itemValue(item);
    const field = known.find((each) => each.name === name);
    const repeated = values.some((each) => each.name === name);
    if (field !== undefined && !repeated) {
      values.push({ name, value, type: context.expression(value, field.type) });
    } else {
      context.report(
        field === undefined
          ? checkerDiagnostics.unknownField(item.name.span, literalName(node, shape), name)
          : checkerDiagnostics.repeatedField(item.name.span, name),
      );
      checkRefused(context, value);
      items.fits = false;
    }
  }
  return values;
}

/**
 * Reports each field of `spread`, as the literal's type arguments settled it, that a literal
 * without a leading spread leaves out: `S` decided before the items, they must give it whole.
 */
export function reportMissingSpread(
  context: BodyContext,
  { node }: LiteralItems,
  { spread, given, type }: { spread: Type; given: readonly FieldMember[]; type: Type },
): void {
  const at = node.type?.span ?? node.span;
  for (const field of context.checker.fieldsOf(spread) ?? []) {
    if (!given.some((each) => each.name === field.name)) {
      context.report(checkerDiagnostics.missingField(at, typeText(type), field.name));
    }
  }
}
