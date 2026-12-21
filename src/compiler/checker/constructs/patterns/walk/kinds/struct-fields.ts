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
 *   The fields known stand in it as written fields, keeping their declarations for navigation.
 */

import type { RestPattern } from '../../../../../syntax/patterns/index.ts';
import type { StructPattern } from '../../../../../syntax/patterns/structs.ts';
import type { FieldTarget } from '../../../../../syntax/statements/targets.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { declaredFieldAtKey } from '../../../../surface/fields/checked-field.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import { withoutKeys } from '../../../../types/traits/fields/struct-keys.ts';
import { type FieldMember, keyParameter, type Type } from '../../../../types/type/index.ts';
import { literalType } from '../../../../types/type/literals.ts';
import { errorType } from '../../../../types/type/primitives.ts';
import { keyedFieldType, knownKeys } from '../../../../types/type/type-rules.ts';
import { guardShape } from '../../exhaustiveness/shape-forms.ts';
import type { Refusing } from '../outcomes/refusals.ts';
import type { HeadName } from '../taking/covers.ts';
import { isStructHead, structFieldStep, structParts } from '../taking/element-parts.ts';
import { takenApart, type ValuePart } from '../taking/parts.ts';
import { byHead, type KindTake, shapedTake } from '../taking/takes.ts';
import { partTaken, type Reporting, type Taking, takeStructFields } from '../taking/taking.ts';

/**
 * Whether a pattern takes `type` apart by its fields' names: a struct whose fields aren't known.
 */
function isStructNotKnown(context: BodyContext, type: Type): boolean {
  const { checker } = context;
  return (
    checker.fieldNamesOf(type) === undefined &&
    knownKeys(checker.typeRules.keysOf(type)) !== undefined
  );
}

/**
 * Takes the fields `items` name of `part`, a struct whose fields aren't known yet, each by its name
 * (a pattern's items always name theirs); an item naming a field its constraints don't is reported.
 * Matches whatever its items do: anything when they all do, else it guards, as no shape can list
 * fields it doesn't know; a field two items take guards, as for a known struct
 * (../taking/taking.ts).
 */
function takeFieldsByName<Target>(
  taking: Taking<Target>,
  items: readonly (FieldTarget<Target> & { readonly name: Identifier })[],
  part: ValuePart,
): KindTake {
  const names = new Set<string>();
  let takenTwice = false;
  const parts = items.map(({ name, target }) => {
    takenTwice ||= names.has(name.text);
    names.add(name.text);
    const type = fieldTypeNamed(taking, part, name);
    const path = [...part.path, structFieldStep(part, name.text)];
    return partTaken(taking, target, { type, path });
  });
  return takenTwice ? shapedTake(guardShape) : byHead(() => guardShape, parts);
}

/** The type of the field `name` names in `part`'s struct; reported and the error type when none. */
function fieldTypeNamed(taking: Reporting, part: ValuePart, name: Identifier): Type {
  const { context } = taking;
  const type = context.checker.typeRules.fieldType(part.type, literalType(name.text));
  if (type === undefined) {
    taking.report(checkerDiagnostics.unknownField(name.span, typeText(part.type), name.text));
    return errorType;
  }
  if (type.kind !== 'error') {
    context.recordField(name, {
      ...declaredFieldAtKey(context.checker, part.type, name.text),
      name: name.text,
      type,
    });
  }
  return type;
}

/**
 * The struct of the fields of `of` but those `named` names, written at `rest`: the mapped type of
 * its keys left, each to its field's type (§11.3); the error type when `of` is no struct, which
 * was reported where the pattern took it apart. The fields `of` is known to have stand written
 * in it, so each keeps its declaration (a key's read reduces before the mapping could see it).
 */
function restType(
  checker: CheckerContext,
  of: Type,
  named: readonly string[],
  rest: RestPattern,
): Type {
  const rules = checker.typeRules;
  const fields = (checker.fieldsOf(of) ?? []).filter((field) => !named.includes(field.name));
  const without = [...named, ...fields.map((field) => field.name)];
  const all = knownKeys(rules.keysOf(of));
  const keys = all && withoutKeys(rules, all, without);
  if (keys === undefined) {
    return errorType;
  }
  const value = keyedFieldType(rules, of, keyParameter(rest, keys));
  return rules.mappedType({
    origin: rest,
    named: fields,
    parameter: rest,
    keys,
    value,
    keySources: [of],
  });
}

/**
 * A struct pattern: a struct value's, which always matches, taken apart as `takenApart` says; one
 * naming a variant never reaches it (`refusedBraces`).
 */
export function takeStruct(
  walk: Refusing,
  node: StructPattern,
  whole: ValuePart,
  name: HeadName | undefined,
): KindTake {
  const part = takenApart(whole);
  const items = node.fields.flatMap((item) =>
    item.kind === 'Invalid' ? [] : [{ name: item.field, span: item.span, target: item }],
  );
  // A struct whose fields aren't known yet, a type parameter's or one spreading one (§5.2), is
  // taken apart by its fields' names, its head, if written, naming its own struct.
  const byName =
    isStructNotKnown(walk.context, part.type) &&
    (node.type === undefined || isStructHead(walk, name, part.type, node.span));
  const take = byName
    ? takeFieldsByName(walk, items, part)
    : takeStructFields(walk, items, namedFields(walk, node, part, name), part);
  const { rest } = node;
  if (rest !== undefined) {
    const type = restType(
      walk.context.checker,
      part.type,
      items.map((item) => item.name.text),
      rest,
    );
    walk.bind(rest.target, {
      type,
      path: [...part.path, { kind: 'fieldRest', from: part.type, to: type }],
    });
  }
  return take;
}

/** The fields of the struct `node` takes apart, recorded for what tools offer (`structParts`). */
function namedFields(
  walk: Refusing,
  node: StructPattern,
  part: ValuePart,
  name: HeadName | undefined,
): readonly FieldMember[] | undefined {
  const fields = structParts(walk, name, part.type, node.span);
  if (fields !== undefined) {
    walk.context.patterns.recordFields(node, fields);
  }
  return fields;
}
