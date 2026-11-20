/**
 * What follows `is` (§8.1, §8.2), and what `any(…)` holds (§8.3): a trait, as a type names it, or a
 * struct constraint, several joined by `&`, one reader for both. Type parameters, a trait's
 * associated types and a struct constraint's entries all take constraints this way. `is` binds
 * loosest (§4.2), so what follows it is a meet, whose parts are the constraints, each read as a
 * meet's part is: `T is A & B` constrains `T` by both, and so does `T is (A & B)`. They stay a list,
 * not one type, since a struct constraint is no type. A union of them, `T is A | B`, is reported
 * once as no constraint, inside `any(…)` suggesting a union of `any`s.
 *
 * A struct constraint is read only here, so it never stands where a type does; `struct { … }` in a
 * type is the shape it spells (§5.2), and an entry only a constraint has (`[_]`, `name is C`) met
 * there is read with `parseConstraintEntry`, then reported. After `any` it is reported too
 * (`traitOnly`), since `any` takes traits alone.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { isUnnamed } from '../../../../foundation/language/naming.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import {
  type ConstraintNode,
  type EntryField,
  type FieldEntry,
  type StructConstraint,
  type TypeNode,
  unparenthesizedType,
} from '../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import { type ItemRules, parseItemEntries } from '../../layout/index.ts';
import { atPostfix, continues, eatContinuing } from '../../layout/item-breaks.ts';
import type { Parser } from '../../parser.ts';

/** The report of a union of constraints at `span`, its members as written. */
type UnionReport = (span: Span, members: readonly string[]) => Diagnostic;

/** `A & B` after `is`: each constraint `&` joins, at least one. */
export function parseConstraints(parser: Parser): ConstraintNode[] {
  return parseJoined(parser, (span) => parserDiagnostics.unionAfterIs(span));
}

/** The traits `any(…)` holds, joined by `&` as after `is`: `A & B` in `any(A & B)`. */
export function parseTraitsOfAny(parser: Parser): TypeNode[] {
  const unionOf: UnionReport = (span, members) =>
    parserDiagnostics.unionInsideAny(span, members.map((member) => `any(${member})`).join(' | '));
  return parseJoined(parser, unionOf).map((constraint) => traitOnly(parser, constraint));
}

/**
 * `constraint` where `any` takes it, which takes traits alone: a struct constraint is reported once,
 * and a placeholder, which nothing reports again, stands for it.
 */
export function traitOnly(parser: Parser, constraint: ConstraintNode): TypeNode {
  if (constraint.kind !== 'StructConstraint') {
    return constraint;
  }
  parser.report(parserDiagnostics.structConstraintAfterAny(parser.textSpanOf(constraint.span)));
  return parser.placeholder();
}

/**
 * Constraints joined by `&`, at least one; a union of them is reported by `unionOf` once, and a
 * placeholder stands for it.
 */
function parseJoined(parser: Parser, unionOf: UnionReport): ConstraintNode[] {
  const { start } = parser.cursor.token.span;
  const constraints = parseMeet(parser, unionOf);
  if (!(continues(parser) && parser.cursor.at('|'))) {
    return constraints;
  }
  const members = [parser.textOf({ span: parser.textSpanFrom(start) })];
  while (eatContinuing(parser, '|') !== undefined) {
    const member = parser.cursor.token.span.start;
    parseMeet(parser, unionOf);
    members.push(parser.textOf({ span: parser.textSpanFrom(member) }));
  }
  parser.report(unionOf(parser.textSpanFrom(start), members));
  return [parser.placeholder()];
}

/** Constraints `&` joins, a parenthesized meet giving its parts. */
function parseMeet(parser: Parser, unionOf: UnionReport): ConstraintNode[] {
  const constraints = [...parsePart(parser, unionOf)];
  while (eatContinuing(parser, '&') !== undefined) {
    constraints.push(...parsePart(parser, unionOf));
  }
  return constraints;
}

/**
 * The constraints one part of a meet writes: a struct constraint at `struct`, else a type below the
 * meet's level, a parenthesized meet giving its parts and a parenthesized union reported.
 */
function parsePart(parser: Parser, unionOf: UnionReport): readonly ConstraintNode[] {
  if (parser.cursor.at('struct')) {
    return [parseStructConstraint(parser)];
  }
  const type = parser.type('difference');
  const inner = unparenthesizedType(type);
  if (inner.kind === 'MeetType') {
    return inner.parts;
  }
  if (inner.kind !== 'UnionType') {
    return [type];
  }
  const members = inner.members.map((member) => parser.textOfNode(member));
  parser.report(unionOf(parser.textSpanOf(type.span), members));
  return [parser.placeholder()];
}

/** `struct`, or `struct { title: String, [_] is FormNode }`, at `struct`. */
export function parseStructConstraint(parser: Parser): StructConstraint {
  const { start } = parser.cursor.advance().span;
  const entries = atPostfix(parser, '{') ? parseItemEntries(parser, '{', entryRules).value : [];
  return { kind: 'StructConstraint', span: parser.spanFrom(start), entries };
}

const entryRules: ItemRules<FieldEntry> = {
  parseItem: parseConstraintEntry,
  separator: ',',
  annotate: undefined,
};

/** `name: Type`, `name is C`, `[_]: Type` or `[_] is C`. */
export function parseConstraintEntry(parser: Parser): FieldEntry {
  const field = parseEntryField(parser);
  const start = parser.startOf(field);
  if (parser.cursor.eat('is') !== undefined) {
    const constraints = parseConstraints(parser);
    return { kind: 'FieldConstraintEntry', span: parser.spanFrom(start), field, constraints };
  }
  const type = parser.expect(':') === undefined ? parser.placeholder() : parser.type();
  return { kind: 'FieldTypeEntry', span: parser.spanFrom(start), field, type };
}

/** A field's name, or `[_]` for every other field. */
function parseEntryField(parser: Parser): EntryField {
  const { cursor } = parser;
  const open = cursor.at('[') ? cursor.advance() : undefined;
  if (open === undefined) {
    return parser.identifier('a field name');
  }
  const underscore = parser.identifier("'_'");
  if (!isUnnamed(underscore.text)) {
    parser.reportExpected("'_'");
  }
  parser.expect(']');
  return { kind: 'OtherFields', span: parser.spanFrom(open.span.start) };
}
