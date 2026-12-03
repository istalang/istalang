/**
 * What follows `is` (§8.1, §8.2), and what `any(…)` holds (§8.3): a trait, as a type names it, or a
 * struct constraint, several joined by `&`, one reader for both. Type parameters, a trait's
 * associated types and a struct constraint's entries all take constraints this way. `is` binds
 * loosest (§4.2), so what follows it is a meet, whose parts are the constraints, each read as a
 * meet's part is: `T is A & B` constrains `T` by both. They stay a list, not one type, since a
 * struct constraint is no type. Each is kept as written, so the formatter prints it back: a
 * parenthesized one, `(A & B)`, is a type, which the checker refuses where a trait must stand, as
 * no type is a meet of traits. A union of them, `T is A | B`, is reported once as no constraint,
 * inside `any(…)` suggesting a union of `any`s.
 *
 * `any(…)` itself is read here too (`parseCalledAnyType`), which the type grammar reads.
 *
 * A struct constraint is read only here, so it never stands where a type does; `struct { … }` in a
 * type is the anonymous struct it spells (§5.2), and an entry only a constraint has (`[_]`, `name
 * is C`) met there is read with `parseConstraintEntry`, then reported. After `any` it is reported
 * too (`traitOnly`), since `any` takes traits alone.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { isUnnamed } from '../../../../../foundation/language/names/naming.ts';
import type { Span } from '../../../../../foundation/text/span.ts';
import type {
  AnyType,
  ConstraintNode,
  EntryField,
  FieldEntry,
  StructConstraint,
} from '../../../../syntax/types/constraints.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { type ItemRules, parseItemEntries } from '../../layout/index.ts';
import { atPostfix, continues, eatContinuing } from '../../layout/item-breaks.ts';
import { parseOperands } from './operands.ts';

/** The report of a union of constraints at `span`, its members as written. */
type UnionReport = (span: Span, members: readonly string[]) => Diagnostic;

/** `A & B` after `is`: each constraint `&` joins, at least one. */
export function parseConstraints(parser: Parser): ConstraintNode[] {
  return parseJoined(parser, (span) => parserDiagnostics.unionAfterIs(span));
}

/** The traits `any(…)` holds, joined by `&` as after `is`: `A & B` in `any(A & B)`. */
function parseTraitsOfAny(parser: Parser): TypeNode[] {
  const unionOf: UnionReport = (span, members) =>
    parserDiagnostics.unionInsideAny(span, members.map((member) => `any(${member})`).join(' | '));
  return parseJoined(parser, unionOf).map((constraint) => traitOnly(parser, constraint));
}

/**
 * `constraint` where `any` takes it, which takes traits alone: a struct constraint is reported
 * once, and a placeholder, which nothing reports again, stands for it.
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
  const constraints = parseMeet(parser);
  if (!(continues(parser) && parser.cursor.at('|'))) {
    return constraints;
  }
  const members = [parser.textOf({ span: parser.textSpanFrom(start) })];
  while (eatContinuing(parser, '|') !== undefined) {
    const member = parser.cursor.token.span.start;
    parseMeet(parser);
    members.push(parser.textOf({ span: parser.textSpanFrom(member) }));
  }
  parser.report(unionOf(parser.textSpanFrom(start), members));
  return [parser.placeholder()];
}

/** Constraints `&` joins, each as written. */
function parseMeet(parser: Parser): ConstraintNode[] {
  const constraints = [parseConstraint(parser)];
  while (eatContinuing(parser, '&') !== undefined) {
    constraints.push(parseConstraint(parser));
  }
  return constraints;
}

/** One constraint: a struct constraint at `struct`, else a type below the meet's level. */
function parseConstraint(parser: Parser): ConstraintNode {
  return parser.cursor.at('struct') ? parseStructConstraint(parser) : parser.type('difference');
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

/**
 * `any(X)` or `any(A & B)`, at `any`: the traits its one operand joins by `&`, read as constraints
 * after `is` are. `any(A, B)` is reported, and read as `any(A & B)`.
 */
export function parseCalledAnyType(parser: Parser): AnyType {
  const { start } = parser.cursor.advance().span;
  const operands = parseOperands(
    parser,
    start,
    () => parseTraitsOfAny(parser),
    (given) => {
      const written = given.flat().map((trait) => parser.textOfNode(trait));
      return `any(${written.length === 0 ? 'X' : written.join(' & ')})`;
    },
  );
  const traits = operands.flat();
  return {
    kind: 'AnyType',
    span: parser.spanFrom(start),
    form: 'call',
    traits: traits.length === 0 ? [parser.placeholder()] : traits,
  };
}
