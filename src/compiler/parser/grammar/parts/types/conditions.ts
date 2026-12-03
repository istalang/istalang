/**
 * Conditions and type binders (§8.1, §8.2, §4.6): the one reader of what a subject must meet and
 * the one reader of a declared subject, whatever site writes them, so a rule about either has one
 * home. `parseCondition` alone builds a ConditionNode, `parseTypeBinder` alone a TypeBinder.
 *
 * - Each site still writes its condition as it does today (`ConditionSpelling`): a binder `in U`,
 *   `is A & B`, or both, reported once over the bounds; `infer T` only `is`; a mapped or loop key
 *   only `in`; a shape's field `: T` or `is A & B`; and a field's or a case's type a bare operand,
 *   which its site reads. `is A & B` gives one `extends` part per operand.
 * - `is` binds loosest (§4.2), so its operands are a meet's parts, each kept as written, so the
 *   formatter prints it back: a parenthesized one, `(A & B)`, is a type, which the checker refuses
 *   where a trait must stand. A union of them, `T is A | B`, is reported once, as is one inside
 *   `any(…)`, which reads its traits here too, suggesting a union of `any`s.
 * - `struct` braces in a condition list a shape's entries (`[_]`, `name is C`); in a type the same
 *   braces list a struct type's (grammar/parts/types/structs.ts). Whether braces are a shape is
 *   derived from their site (`fieldsKindOf`), so both read into one node.
 * - A variance word is a keyword only before a parameter's name or `...`, so a parameter may still
 *   be named `gives`. Where one may stand is the checker's to judge; two are reported here, as they
 *   contradict each other whatever the declaration.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { isUnnamed } from '../../../../../foundation/language/names/naming.ts';
import type { Span } from '../../../../../foundation/text/span.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { spreadOpener } from '../../../../syntax/expressions/collections.ts';
import {
  type VarianceMarker,
  varianceMarkers,
} from '../../../../syntax/tokens/words/type-words.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { spanAcross } from '../../../../syntax/tree/positions.ts';
import type {
  ConditionNode,
  ConditionPartNode,
  FieldEntry,
  FieldsNode,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { type ItemRules, parseItemEntries } from '../../layout/index.ts';
import { atPostfix, continues, eatContinuing } from '../../layout/item-breaks.ts';

/**
 * How a site writes its condition today, until one spelling serves every site: after a type
 * parameter's or an associated type's name (`binder`), after `infer T` (`bounds`), after a mapped
 * or loop key (`member`), after a shape's field (`entry`), or as one bare operand its site reads.
 */
export type ConditionSpelling =
  | 'binder'
  | 'bounds'
  | 'member'
  | 'entry'
  | { readonly bare: (parser: Parser) => TypeNode };

/** The report of a union of operands at `span`, its members as written. */
export type UnionReport = (span: Span, members: readonly string[]) => Diagnostic;

/** The condition `spelling` writes, at its start; a missing operand is a reported placeholder. */
export function parseCondition(parser: Parser, spelling: ConditionSpelling): ConditionNode {
  const { start } = parser.cursor.token.span;
  const parts = conditionParts(parser, spelling);
  const [first] = parts;
  const from = first === undefined ? start : parser.startOf(first);
  return { kind: 'Condition', span: parser.spanFrom(from), alternatives: [parts] };
}

function conditionParts(parser: Parser, spelling: ConditionSpelling): ConditionPartNode[] {
  const { cursor } = parser;
  switch (spelling) {
    case 'binder': {
      const member = cursor.at('in') ? [parseMemberPart(parser)] : [];
      const besides = cursor.token.span.start;
      const bounds = parseBounds(parser);
      if (member.length > 0 && bounds.length > 0) {
        parser.report(parserDiagnostics.memberParameterAlone(parser.textSpanFrom(besides)));
      }
      return [...member, ...bounds];
    }
    case 'bounds':
      return parseBounds(parser);
    case 'member':
      return [parseMemberPart(parser)];
    case 'entry':
      if (cursor.at('is')) {
        return parseBounds(parser);
      }
      return [
        barePart(parser, () =>
          parser.expect(':') === undefined ? parser.placeholder() : parser.type(),
        ),
      ];
    default:
      return [barePart(parser, spelling.bare)];
  }
}

/** Whether a binder's condition of `spelling` starts here, which a binder may leave out. */
function atBinderCondition(parser: Parser, spelling: BinderSite['spelling']): boolean {
  const { cursor } = parser;
  return spelling === 'member' || cursor.at('is') || (spelling === 'binder' && cursor.at('in'));
}

/** `in U`: a member bound's part; a missing `in` is reported. */
function parseMemberPart(parser: Parser): ConditionPartNode {
  const word = parser.expect('in');
  const operand = parser.type();
  const start = word === undefined ? parser.startOf(operand) : word.span.start;
  return { kind: 'ConditionPart', span: parser.spanFrom(start), relation: 'in', operand };
}

/** One part with no relation written, its operand read by `parseOperand`. */
function barePart(parser: Parser, parseOperand: (parser: Parser) => TypeNode): ConditionPartNode {
  const operand = parseOperand(parser);
  return { kind: 'ConditionPart', span: operand.span, relation: undefined, operand };
}

/** `is A & B`, one `extends` part per operand; none where no `is` stands. */
function parseBounds(parser: Parser): ConditionPartNode[] {
  const word = parser.cursor.eat('is');
  if (word === undefined) {
    return [];
  }
  const operands = parseJoined(parser, (span) => parserDiagnostics.unionAfterIs(span));
  return operands.map((operand, index): ConditionPartNode => {
    const span = index === 0 ? spanAcross(parser.anchor(word.span), operand.span) : operand.span;
    return { kind: 'ConditionPart', span, relation: 'extends', operand };
  });
}

/**
 * Operands joined by `&`, at least one; a union of them is reported by `unionOf` once, and a
 * placeholder stands for it.
 */
export function parseJoined(parser: Parser, unionOf: UnionReport): TypeNode[] {
  const { start } = parser.cursor.token.span;
  const operands = parseMeet(parser);
  if (!(continues(parser) && parser.cursor.at('|'))) {
    return operands;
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

/** Operands `&` joins, each as written. */
function parseMeet(parser: Parser): TypeNode[] {
  const operands = [parseBoundOperand(parser)];
  while (eatContinuing(parser, '&') !== undefined) {
    operands.push(parseBoundOperand(parser));
  }
  return operands;
}

/** One operand after `is`: shape braces at `struct`, else a type below the meet's level. */
function parseBoundOperand(parser: Parser): TypeNode {
  return parser.cursor.at('struct') ? parseShapeBraces(parser) : parser.type('difference');
}

/** `struct`, or `struct { title: String, [_] is FormNode }`, at `struct`, in a condition. */
export function parseShapeBraces(parser: Parser): FieldsNode {
  const { start } = parser.cursor.advance().span;
  const entries = atPostfix(parser, '{') ? parseItemEntries(parser, '{', entryRules).value : [];
  return { kind: 'Fields', span: parser.spanFrom(start), isStruct: true, entries };
}

const entryRules: ItemRules<FieldEntry> = {
  parseItem: parseShapeEntry,
  separator: ',',
  annotate: undefined,
};

/** `name: Type`, `name is C`, `[_]: Type` or `[_] is C`: a shape's entry. */
export function parseShapeEntry(parser: Parser): FieldEntry {
  const field = parseEntryField(parser);
  const start = parser.startOf(field);
  const condition = parseCondition(parser, 'entry');
  return { kind: 'FieldEntry', span: parser.spanFrom(start), field, condition };
}

/** A field's name, or `[_]` for every other field. */
function parseEntryField(parser: Parser): FieldEntry['field'] {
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
 * What a site lets its binders write beside a name and a condition: `named` says what a missing
 * name is; only a type parameter takes a variance, `...` and a default.
 */
export interface BinderSite {
  readonly named: string;
  readonly isParameter: boolean;
  readonly spelling: 'binder' | 'bounds' | 'member';
}

/**
 * A type binder at its start, or after `written`, its name already read as its site's head (an
 * associated type's, a loop's key).
 */
export function parseTypeBinder(
  parser: Parser,
  site: BinderSite,
  written?: Identifier,
): TypeBinder {
  const { cursor } = parser;
  const opening = cursor.token.span.start;
  const variance = site.isParameter ? eatVariance(parser) : undefined;
  if (variance !== undefined && eatVariance(parser) !== undefined) {
    parser.report(parserDiagnostics.twoVariances(parser.textSpanFrom(opening)));
  }
  const pack = site.isParameter ? cursor.eat(spreadOpener) : undefined;
  const name = written ?? parser.identifier(site.named);
  const start = variance === undefined ? (pack?.span.start ?? parser.startOf(name)) : opening;
  const condition = atBinderCondition(parser, site.spelling)
    ? parseCondition(parser, site.spelling)
    : undefined;
  const defaultType = site.isParameter && cursor.eat('=') !== undefined ? parser.type() : undefined;
  return {
    kind: 'TypeBinder',
    span: parser.spanFrom(start),
    variance,
    isPack: pack !== undefined,
    name,
    condition,
    defaultType,
  };
}

/**
 * `gives` or `takes` before a parameter's name or `...`, eaten; undefined when none stands there.
 */
function eatVariance(parser: Parser): VarianceMarker | undefined {
  const { cursor } = parser;
  const before = cursor.kindAt(1);
  const marker = varianceMarkers.find((word) => parser.atWord(word));
  if (marker === undefined || (before !== 'identifier' && before !== spreadOpener)) {
    return undefined;
  }
  cursor.advance();
  return marker;
}
