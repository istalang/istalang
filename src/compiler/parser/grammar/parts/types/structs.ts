/**
 * Pieces every struct construct shares: the `struct` keyword, which must open braces, and field
 * declarations. Struct types, struct literals and struct patterns all start with the keyword, and
 * struct types and struct declarations list fields the same way (§5.2); an enum variant declares
 * its fields as they do, but in parentheses, as a function's parameters (§5.3).
 *
 * A field whose type is left for the next lines is the indented sugar for an anonymous struct
 * (§5.2): `data:` over indented fields means `data: { … }`, so it becomes the same Fields node.
 * An anonymous struct type's field is an entry whose condition is its type, one bare operand.
 *
 * An anonymous struct type's entry may map a union's keys to fields, `[F in keyof(S)]: T` (§5.2),
 * where `F` is a member type binder of the union, so it is read as one. How many a type holds
 * is the checker's to judge, as a struct's repeated field names are.
 *
 * A variant's fields are a function's parameters (§5.3), so only they may end in a rest, `...`,
 * and each takes its type on its line, never an indented block of fields.
 *
 * Only a struct's or a variant's declaration gives its fields defaults (§5.2); a default anywhere
 * else is read, so recovery goes on past it, then reported and left out of the tree. So is an entry
 * only a shape has (`[_]: T`, `name is C`): a type gives each field a type (§8.1).
 */

import { isUnnamed } from '../../../../../foundation/language/names/naming.ts';
import type { DeclaredField } from '../../../../syntax/declarations/fields.ts';
import { spreadOpener } from '../../../../syntax/expressions/collections.ts';
import type { Invalid, Missing } from '../../../../syntax/tree/node.ts';
import type { FieldEntry, FieldsNode } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { FieldDeclaration, MappedField } from '../../../../syntax/types/structs.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { attachAnnotations } from '../../layout/annotations.ts';
import { parseBody } from '../../layout/bodies.ts';
import { type ItemRules, parseItemEntries } from '../../layout/index.ts';
import { type Enclosed, parseEnclosed } from '../../layout/lists.ts';
import { nested } from '../../nesting.ts';
import { type BinderSite, parseCondition, parseShapeEntry, parseTypeBinder } from './conditions.ts';

/**
 * What `parseBraced` parses after an optional `struct`, which must be followed by `{`: a missing
 * brace is reported, and the Missing node stands for the whole.
 */
export function afterStructKeyword<Body>(parser: Parser, parseBraced: () => Body): Body | Missing {
  const { cursor } = parser;
  if (cursor.eat('struct') !== undefined && !cursor.at('{')) {
    return parser.missing("'{' after 'struct'");
  }
  return parseBraced();
}

/** `name: Type`, or `name:` over an indented block of fields: a field with no default. */
export function parseField(parser: Parser): FieldDeclaration {
  const { span, name, type, defaultValue } = parseDeclaredField(parser, structFieldType);
  if (defaultValue !== undefined) {
    parser.report(parserDiagnostics.misplacedFieldDefault(parser.textSpanOf(defaultValue.span)));
  }
  return { kind: 'FieldDeclaration', span, name, type: type ?? parser.placeholder() };
}

/**
 * A struct's or a variant's field: `name: Type`, `name: Type = default` or `name = default`, its
 * type after the `:` read by `parseType`, given where the field starts.
 */
function parseDeclaredField(
  parser: Parser,
  parseType: (parser: Parser, start: number) => TypeNode,
): DeclaredField {
  const name = parser.identifier('a field name');
  const start = parser.startOf(name);
  const field = { kind: 'DeclaredField', isRest: false, name } as const;
  if (parser.cursor.eat('=') !== undefined) {
    const defaultValue = parser.value(start);
    return { ...field, span: parser.spanFrom(start), type: undefined, defaultValue };
  }
  if (parser.expect(':') === undefined) {
    return { ...field, span: name.span, type: parser.placeholder(), defaultValue: undefined };
  }
  const type = parseType(parser, start);
  const defaultValue = parser.cursor.eat('=') === undefined ? undefined : parser.value(start);
  return { ...field, span: parser.spanFrom(start), type, defaultValue };
}

/** A struct's field's type: on its line, or an indented block of fields below it (§5.2). */
function structFieldType(parser: Parser, start: number): TypeNode {
  return parser.cursor.at('lineBreak') ? parseFieldBlock(parser, start) : parser.type();
}

/** A variant's field's type, on its line, as a parameter's is (§6.1). */
function variantFieldType(parser: Parser): TypeNode {
  return parser.type();
}

/** `F in U` inside a mapped entry's brackets: a member type binder of `U` (§8.1). */
const mappedKey: BinderSite = { named: 'a type parameter', isParameter: false, spelling: 'member' };

/** `[F in U]: T`, at the `[`: a mapped entry of an anonymous struct type (§5.2). */
function parseMappedField(parser: Parser): MappedField {
  const { start } = parser.cursor.token.span;
  const parameter = parseEnclosed(parser, '[', () => parseTypeBinder(parser, mappedKey)).value;
  parser.expect(':');
  const type = parser.type();
  return { kind: 'MappedField', span: parser.spanFrom(start), parameter, type };
}

/**
 * An anonymous struct type's field: `name: Type`, or `name:` over an indented block of fields; a
 * default is reported, as `parseField` does.
 */
function parseTypeField(parser: Parser): FieldEntry {
  const field = parser.identifier('a field name');
  const start = parser.startOf(field);
  const condition = parseCondition(parser, { bare: () => parseFieldTypeAfter(parser, start) });
  if (parser.cursor.eat('=') !== undefined) {
    const defaultValue = parser.value(start);
    parser.report(parserDiagnostics.misplacedFieldDefault(parser.textSpanOf(defaultValue.span)));
  }
  return { kind: 'FieldEntry', span: parser.spanFrom(start), field, condition };
}

/** A field's `: Type` after its name; none before `=`, whose default is reported. */
function parseFieldTypeAfter(parser: Parser, start: number): TypeNode {
  if (parser.cursor.at('=') || parser.expect(':') === undefined) {
    return parser.placeholder();
  }
  return structFieldType(parser, start);
}

/** An anonymous struct type's entry: a field, or a mapped entry, at its `[`. */
function parseFieldEntry(parser: Parser): FieldEntry | MappedField | Invalid {
  if (startsShapeEntry(parser)) {
    return parseMisplacedShapeEntry(parser);
  }
  return parser.cursor.at('[') ? parseMappedField(parser) : parseTypeField(parser);
}

/** Whether the next entry is one only a shape has: `[_] …` or `name is C` (§8.1). */
function startsShapeEntry(parser: Parser): boolean {
  const { cursor } = parser;
  if (cursor.at('[')) {
    return cursor.kindAt(2) === ']' && isUnnamed(parser.textOf(cursor.peek(1)));
  }
  return cursor.at('identifier') && cursor.kindAt(1) === 'is';
}

/**
 * A shape's entry where a type's field stands: read whole, so recovery goes on past it, then
 * reported once and left out of the tree, as a misplaced default is.
 */
function parseMisplacedShapeEntry(parser: Parser): Invalid {
  const entry = parseShapeEntry(parser);
  parser.report(parserDiagnostics.constraintEntryInType(parser.textSpanOf(entry.span)));
  return { kind: 'Invalid', span: entry.span };
}

/** Fields nest through their indented blocks, so each descends a level (nesting.ts). */
const fieldRules: ItemRules<FieldsNode['entries'][number]> = {
  parseItem: (parser) => nested(parser, () => parseFieldEntry(parser)),
  separator: ',',
  annotate: attachAnnotations,
};

/** The fields of a struct's declaration, which may have defaults. */
export const declaredFieldRules: ItemRules<DeclaredField> = {
  parseItem: (parser) => nested(parser, () => parseDeclaredField(parser, structFieldType)),
  separator: ',',
  annotate: attachAnnotations,
};

/** A variant's field: a declared field, or the rest, `...children: Array<Node>` (§5.3). */
function parseVariantField(parser: Parser): DeclaredField {
  const rest = parser.cursor.eat(spreadOpener);
  const field = parseDeclaredField(parser, variantFieldType);
  return rest === undefined
    ? field
    : { ...field, isRest: true, span: parser.spanFrom(rest.span.start) };
}

/** The fields of a variant's declaration, read as a function's parameters are (§5.3). */
export const variantFieldRules: ItemRules<DeclaredField> = {
  parseItem: (parser) => nested(parser, () => parseVariantField(parser)),
  separator: ',',
  annotate: attachAnnotations,
};

/** `{ a: A, b: B }`, the fields separated by `,` or line breaks; the cursor must be at the `{`. */
export function parseFieldEntries(parser: Parser): Enclosed<FieldsNode['entries']> {
  return parseItemEntries(parser, '{', fieldRules);
}

function parseFieldBlock(parser: Parser, headerStart: number): FieldsNode {
  const { items, span } = parseBody(parser, fieldRules, headerStart);
  return { kind: 'Fields', span, isStruct: false, entries: items };
}
