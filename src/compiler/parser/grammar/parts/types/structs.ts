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
 * else is read, so recovery goes on past it, then reported and left out of the tree. An entry only
 * a shape has (`[_]: T`, `name: within C`) is read wherever braces stand: whether they are a shape
 * is their site's to say, so the checker refuses it in a struct type.
 */

import { isUnnamed } from '../../../../../foundation/language/names/naming.ts';
import type { DeclaredField, FieldSpread } from '../../../../syntax/declarations/fields.ts';
import { spreadOpener } from '../../../../syntax/expressions/collections.ts';
import type { Missing } from '../../../../syntax/tree/node.ts';
import type { ConditionNode, FieldEntry, FieldsNode } from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { FieldDeclaration, MappedField } from '../../../../syntax/types/structs.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { attachAnnotations } from '../../layout/annotations.ts';
import { parseBody } from '../../layout/bodies.ts';
import { type ItemRules, parseItemEntries } from '../../layout/index.ts';
import { parseEnclosed } from '../../layout/lists.ts';
import { nested } from '../../nesting.ts';
import { keySite, parseCondition, parseTypeBinder } from './conditions.ts';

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

/** `[F in U]: T`, at the `[`: a mapped entry of an anonymous struct type (§5.2). */
function parseMappedField(parser: Parser): MappedField {
  const { start } = parser.cursor.token.span;
  const parameter = parseEnclosed(parser, '[', () => parseTypeBinder(parser, keySite)).value;
  parser.expect(':');
  const type = parser.type();
  return { kind: 'MappedField', span: parser.spanFrom(start), parameter, type };
}

/**
 * One entry in braces, whatever they stand for: `name: C`, `name:` over an indented block of
 * fields, `[_]: C`, the removed `name is C`, reported (grammar/parts/types/conditions.ts), or a
 * mapped entry at its `[`. Which entries
 * a struct type takes is the checker's to judge, by what its site makes the braces. A default is
 * read, then reported.
 */
function parseFieldEntry(parser: Parser): FieldEntry | MappedField {
  if (parser.cursor.at('[') && !atOtherFields(parser)) {
    return parseMappedField(parser);
  }
  const field = parseEntryField(parser);
  const start = parser.startOf(field);
  const condition = parser.cursor.at('is')
    ? parseCondition(parser)
    : parseEntryCondition(parser, start);
  if (parser.cursor.eat('=') !== undefined) {
    const defaultValue = parser.value(start);
    parser.report(parserDiagnostics.misplacedFieldDefault(parser.textSpanOf(defaultValue.span)));
  }
  return { kind: 'FieldEntry', span: parser.spanFrom(start), field, condition };
}

/** Whether `[_]` starts here. */
function atOtherFields(parser: Parser): boolean {
  const { cursor } = parser;
  return cursor.kindAt(2) === ']' && isUnnamed(parser.textOf(cursor.peek(1)));
}

/** A field's name, or `[_]` for every other field. */
function parseEntryField(parser: Parser): FieldEntry['field'] {
  const open = parser.cursor.at('[') ? parser.cursor.advance() : undefined;
  if (open === undefined) {
    return parser.identifier('a field name');
  }
  parser.identifier("'_'");
  parser.expect(']');
  return { kind: 'OtherFields', span: parser.spanFrom(open.span.start) };
}

/**
 * An entry's condition after its `:`, which belongs to the field, as `case` does to a case: a bare
 * operand an indented block of fields below it where the line ends; a placeholder where no `:`
 * stands, or a default in its place, which is reported.
 */
function parseEntryCondition(parser: Parser, start: number): ConditionNode {
  if (parser.cursor.at('=') || parser.expect(':') === undefined) {
    return parseCondition(parser, (each) => each.placeholder());
  }
  return parseCondition(parser, (each) => structFieldType(each, start));
}

/** Fields nest through their indented blocks, so each descends a level (nesting.ts). */
export const fieldRules: ItemRules<FieldsNode['entries'][number]> = {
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

/**
 * A struct declaration's members: its fields, and `...S`, spreading a struct type's fields among
 * them (§5.2); the checker judges `S`.
 */
export const structFieldRules: ItemRules<DeclaredField | FieldSpread> = {
  parseItem: (parser) => {
    const spread = parser.cursor.eat(spreadOpener);
    return spread === undefined
      ? declaredFieldRules.parseItem(parser)
      : { kind: 'FieldSpread', type: parser.type(), span: parser.spanFrom(spread.span.start) };
  },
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

/**
 * Braces at `struct` or `{`, the fields separated by `,` or line breaks. The removed `struct` alone,
 * once every struct, is reported and read as the `{}` it is now spelled.
 */
export function parseBraces(parser: Parser): FieldsNode | Missing {
  const { start } = parser.cursor.token.span;
  const isStruct = parser.cursor.at('struct');
  if (isStruct && parser.cursor.kindAt(1) !== '{') {
    const word = parser.cursor.advance();
    parser.report(parserDiagnostics.removedBareStruct(word.span));
    return { kind: 'Fields', span: parser.spanFrom(start), isStruct: false, entries: [] };
  }
  return afterStructKeyword(parser, () => {
    const { value } = parseItemEntries(parser, '{', fieldRules);
    return { kind: 'Fields', span: parser.spanFrom(start), isStruct, entries: value };
  });
}

function parseFieldBlock(parser: Parser, headerStart: number): FieldsNode {
  const { items, span } = parseBody(parser, fieldRules, headerStart);
  return { kind: 'Fields', span, isStruct: false, entries: items };
}
