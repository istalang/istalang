/**
 * Struct patterns (§11.3, §4.5): the fields a struct pattern takes, by the struct's own fields or,
 * of a struct whose fields aren't known yet, by name, and its rest.
 *
 * - A struct whose fields aren't known yet, a type parameter with a struct constraint or a computed
 *   struct over one (§8.1), gives a pattern the fields its constraints name, each typed as they
 *   say, and reached by its name, as every struct's field is (`StructStep`). Any other field is
 *   unknown to the pattern, as to a field read.
 * - A rest is the mapped struct type of the keys the pattern leaves, each to its field's type:
 *   `{ [F in keyof(S) - "title"]: S[F] }`. Built through the program's type rules, it is the
 *   shape of those fields for a struct whose fields are known, and opaque until an instantiation
 *   makes them known otherwise, so field loops, comprehensions and keys take it as any other.
 */

import type { RestPattern, StructPattern } from '../../../../../syntax/patterns.ts';
import type { FieldTarget } from '../../../../../syntax/statements/targets.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body-context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { PartBinding } from '../../../../surface/checked-pattern.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { type FieldMember, keyParameter, type Type } from '../../../../types/type/index.ts';
import { literalType } from '../../../../types/type/primitives.ts';
import type { TypeRules } from '../../../../types/type/type-rules.ts';
import { guardShape } from '../../exhaustiveness/shape-forms.ts';
import { structFieldStep, structParts, takenApart, type ValuePart } from '../parts.ts';
import type { Refusing } from '../refusals.ts';
import { type HeadedPart, headedTake, shapedTake, type Take } from '../takes.ts';
import { partTaken, type Reporting, type Taking, takeStructFields } from '../taking.ts';

/**
 * Whether a pattern takes `type` apart by its fields' names: a struct whose fields aren't known.
 */
function isStructNotKnown(context: BodyContext, type: Type): boolean {
  return (
    type.kind !== 'error' &&
    context.checker.fieldsOf(type) === undefined &&
    context.checker.typeRules.keysOf(type, []).kind !== 'error'
  );
}

/**
 * Takes the fields `items` name of `part`, a struct whose fields aren't known yet, each by its name
 * (a pattern's items always name theirs); an item naming a field its constraints don't is reported.
 * Matches whatever its items do: anything when they all do, else it guards, as no shape can list
 * fields it doesn't know; a field two items take guards, as for a known struct (../taking.ts).
 */
function takeFieldsByName<Target>(
  taking: Taking<Target>,
  items: readonly (FieldTarget<Target> & { readonly name: Identifier })[],
  { part, head }: HeadedPart,
): Take {
  const names = new Set<string>();
  let takenTwice = false;
  const parts = items.map(({ name, target }) => {
    takenTwice ||= names.has(name.text);
    names.add(name.text);
    const type = fieldTypeNamed(taking, part, name);
    const path = [...part.path, structFieldStep(part, name.text)];
    return partTaken(taking, target, { type, path });
  });
  return takenTwice
    ? shapedTake(guardShape)
    : headedTake(taking.context.checker.typeRules, { head, parts, shaped: () => guardShape });
}

/** The type of the field `name` names in `part`'s struct; reported and the error type when none. */
function fieldTypeNamed(taking: Reporting, part: ValuePart, name: Identifier): Type {
  const { context } = taking;
  const type = context.checker.typeRules.fieldType(part.type, literalType(name.text));
  if (type.kind === 'error') {
    taking.report(checkerDiagnostics.unknownField(name.span, typeText(part.type), name.text));
  } else {
    context.recordField(name, { name: name.text, type });
  }
  return type;
}

/**
 * What `pattern`'s rest binds of `part`, a struct of which its items name some fields: the struct
 * of the others (`restType`), built anew from them by name. No rest, or `..._`, binds nothing.
 */
function restBinding(
  rules: TypeRules,
  pattern: StructPattern,
  part: ValuePart,
): PartBinding | undefined {
  const { rest } = pattern;
  if (rest === undefined || rest.target.kind !== 'Identifier') {
    return undefined;
  }
  const named = pattern.fields.flatMap((item) =>
    item.kind === 'Invalid' ? [] : [item.field.text],
  );
  const type = restType(rules, part.type, named, rest);
  const path = [...part.path, { kind: 'fieldRest', from: part.type, to: type } as const];
  return { name: rest.target, type, path };
}

/**
 * The struct of the fields of `of` but those `named` names, written at `rest`: the mapped type of
 * its keys left, each to its field's type (§11.3); the error type when `of` is no struct, which
 * was reported where the pattern took it apart.
 */
function restType(rules: TypeRules, of: Type, named: readonly string[], rest: RestPattern): Type {
  const keys = rules.keysOf(of, named);
  if (keys.kind === 'error') {
    return keys;
  }
  const value = rules.fieldType(of, keyParameter(rest, keys));
  return rules.mappedType({ origin: rest, named: [], parameter: rest, keys, value });
}

/**
 * A struct pattern: a struct value's, which always matches, taken apart as `takenApart` says; one
 * naming a variant never reaches it (`refusedBraces`).
 */
export function takeStruct(
  walk: Refusing,
  node: StructPattern,
  { part: whole, head }: HeadedPart,
): Take {
  const part = takenApart(whole);
  const items = node.fields.flatMap((item) =>
    item.kind === 'Invalid' ? [] : [{ name: item.field, span: item.span, target: item }],
  );
  const take =
    node.type === undefined && isStructNotKnown(walk.context, part.type)
      ? takeFieldsByName(walk, items, { part, head })
      : takeStructFields(walk, items, namedFields(walk, node, part), { part, head });
  const rest = restBinding(walk.context.checker.typeRules, node, part);
  if (rest !== undefined) {
    walk.bindings.push(rest);
  }
  return take;
}

/** The fields of the struct `node` takes apart, recorded for what tools offer (`structParts`). */
function namedFields(
  walk: Refusing,
  node: StructPattern,
  part: ValuePart,
): readonly FieldMember[] | undefined {
  const fields = structParts(walk, node.type, part.type, node.span);
  if (fields !== undefined) {
    walk.context.patterns.recordFields(node, fields);
  }
  return fields;
}
