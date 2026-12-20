/**
 * The fields a literal of a struct spreading `...S` (§5.2) gives `S`, which follow the struct's own
 * in the literal's shape, each `S["name"]`, so its items are checked, fitted, reported missing and
 * recorded as the struct's own are (index.ts, items.ts). Where `S` is decided before the items
 * (written, expected or a leading spread's), they are its fields, or, while those aren't known, the
 * ones the items name that it has; else the items naming none of the struct's own fields give it,
 * the struct of their names typed by their values (../named-items.ts), each value then read as
 * checked.
 */

import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { isDeclaredStruct } from '../../../../../syntax/declarations/structs.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type {
  FieldInitializer,
  FieldsLiteral,
} from '../../../../../syntax/expressions/structs/index.ts';
import { itemName } from '../../../../../syntax/expressions/structs/index.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { itemField } from '../../../../surface/fields/struct-items.ts';
import type { Inference } from '../../../../types/inference/infer.ts';
import { openKeysIn } from '../../../../types/parts/type-parts.ts';
import { anonymousStructType } from '../../../../types/type/fields/anonymous-structs.ts';
import type { FieldMember, Type } from '../../../../types/type/index.ts';
import { literalType } from '../../../../types/type/literals.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';
import { namedItemsStruct } from '../named-items.ts';
import type { LiteralShape } from './items.ts';

/** The fields of a literal's spread, and the values typed already while giving it. */
export interface SpreadFields {
  readonly fields: readonly FieldMember[];
  readonly checked: ReadonlySet<Expression>;
}

/** What a literal of a struct spreading a type is checked with: its items' inference, and its leading spread's type. */
interface SpreadLiteral {
  readonly node: FieldsLiteral;
  readonly shape: LiteralShape;
  readonly inference: Inference;
  readonly spreadType: Type | undefined;
}

/** The fields `node`, a literal of `shape`, gives its spread, after `inference` saw its written or spread type. */
export function spreadFieldsOf(
  context: BodyContext,
  { node, shape, inference, spreadType }: SpreadLiteral,
): SpreadFields {
  const { spread } = shape;
  if (spread === undefined) {
    return { fields: [], checked: new Set() };
  }
  const named = firstNamed(node, shape.fields);
  const decided = inference.settledIn(spread);
  // A leading spread's value has every field the literal builds, the struct's own and its spread's.
  const isDecided =
    !context.scopes.holds(decided) &&
    openKeysIn(decided).every((parameter) => !inference.isUnknown(parameter));
  const giving = isDecided ? decided : spreadType;
  if (giving !== undefined) {
    const { typeRules, fieldNamesOf } = context.checker;
    const own = shape.fields.map((field) => field.name);
    const names =
      fieldNamesOf(giving)?.filter((name) => giving === decided || !own.includes(name)) ??
      named
        .map((item) => item.name.text)
        .filter((name) => typeRules.fieldType(giving, literalType(name)) !== undefined);
    return {
      fields: names.map((name) => spreadField(context.checker.typeRules, spread, name)),
      checked: new Set(),
    };
  }
  const built = namedItemsStruct(context, named, undefined, node.items.length);
  const owner =
    shape.owner !== undefined && isDeclaredStruct(shape.owner)
      ? shape.owner
      : unreachable('Only a struct declaration spreads a type.');
  // Built at the struct, as no relation reads where an anonymous struct was written.
  const fields = built.items.map((each) => each.field);
  inference.match(spread, anonymousStructType(owner, fields));
  return {
    fields: built.items.map(({ name }) => spreadField(context.checker.typeRules, spread, name)),
    checked: new Set(built.items.map(({ source }) => source.value)),
  };
}

/** The items of `node` naming none of `fields`, the first of each name, which a spread takes. */
function firstNamed(node: FieldsLiteral, fields: readonly FieldMember[]): FieldInitializer[] {
  const named: FieldInitializer[] = [];
  for (const item of node.items) {
    if (
      item.kind === 'FieldInitializer' &&
      itemField(itemName(item), fields) < 0 &&
      !named.some((each) => each.name.text === item.name.text)
    ) {
      named.push(item);
    }
  }
  return named;
}

/**
 * The field `name` of the spread `spread` gives, as declared: its type where `spread` is known
 * (`...Point`), else `S["name"]`, which the literal's type arguments settle.
 */
function spreadField(rules: TypeRules, spread: Type, name: string): FieldMember {
  const key = literalType(name);
  return { name, type: rules.fieldType(spread, key) ?? { kind: 'field', of: spread, key } };
}
