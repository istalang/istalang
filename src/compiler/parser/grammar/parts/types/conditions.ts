/**
 * Conditions and type binders (§8.1, §8.2, §4.6; proposal 22, Rule 2): the one reader of what a
 * subject must meet and the one reader of a declared subject, whatever site writes them, so a rule
 * about either has one home. `parseCondition` alone builds a ConditionNode, `parseTypeBinder` alone a
 * TypeBinder.
 *
 * - One grammar at every site: parts joined by `and`, alternatives by `or` (`and` binds tighter, so
 *   the node is the disjunctive form as written). A part is `extends`, `within`, `in` or `exactly`
 *   and its operand, or a bare operand its site reads; an operand is a type, so `&` and `|` stay in
 *   it and the checker reads them part by part. A binder writes its condition after `:`, or starts it
 *   with a keyword; an entry after its field's `:`. `extends`, `within` and `exactly` are keywords
 *   only where a part starts, so a name may still be spelled so.
 * - The old spellings stay beside it until the migration removes them: `is A & B`, one `is` part per
 *   operand, and `in U is C`, reported as before; braces after `is` list a struct constraint's
 *   entries, `struct` alone being every struct.
 * - `is` binds loosest (§4.2), so its operands are a meet's parts, each kept as written, so the
 *   formatter prints it back: a parenthesized one, `(A & B)`, is a type, which the checker refuses
 *   where a trait must stand. A union of them, `T is A | B`, is reported once, as is one inside
 *   `any(…)`, which reads its traits here too, suggesting a union of `any`s.
 * - A mapped or a loop key takes `in U` alone (Rule 2: no condition beyond its `in`).
 * - A variance word is a keyword only before a parameter's name or `...`, so a parameter may still
 *   be named `gives`. Where one may stand is the checker's to judge; two are reported here, as they
 *   contradict each other whatever the declaration.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { Span } from '../../../../../foundation/text/span.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import { spreadOpener } from '../../../../syntax/expressions/collections.ts';
import type { ContextualWord } from '../../../../syntax/tokens/words/keywords.ts';
import {
  type VarianceMarker,
  varianceMarkers,
} from '../../../../syntax/tokens/words/type-words.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import { spanAcross } from '../../../../syntax/tree/positions.ts';
import type {
  ConditionNode,
  ConditionPartNode,
  ConditionRelation,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { continues, eatContinuing } from '../../layout/item-breaks.ts';

/** How a bare part's operand is read at its site: a type, unless the site says otherwise. */
export type BareOperand = (parser: Parser) => TypeNode;

/** The report of a union of operands at `span`, its members as written. */
export type UnionReport = (span: Span, members: readonly string[]) => Diagnostic;

/** The words starting a keyword part, each its relation. */
const relationWords = ['extends', 'within', 'exactly'] as const satisfies readonly ContextualWord[];

/**
 * The condition starting here, its bare operands read by `bareOperand`: alternatives joined by
 * `or`, each parts joined by `and`. A missing operand is a reported placeholder.
 */
export function parseCondition(
  parser: Parser,
  bareOperand: BareOperand = (each) => each.type(),
): ConditionNode {
  const { start } = parser.cursor.token.span;
  const alternatives = [parseConjunction(parser, bareOperand)];
  while (eatContinuing(parser, 'or') !== undefined) {
    alternatives.push(parseConjunction(parser, bareOperand));
  }
  const [first] = alternatives.flat();
  const from = first === undefined ? start : parser.startOf(first);
  return { kind: 'Condition', span: parser.spanFrom(from), alternatives };
}

/** Parts joined by `and`; the old `in U is C` joins its `is` with none, reported as before. */
function parseConjunction(parser: Parser, bareOperand: BareOperand): ConditionPartNode[] {
  const parts = parsePart(parser, bareOperand);
  for (;;) {
    if (eatContinuing(parser, 'and') !== undefined) {
      parts.push(...parsePart(parser, bareOperand));
    } else if (parser.cursor.at('is') && continues(parser) && parts.at(-1)?.relation === 'in') {
      const besides = parser.cursor.token.span.start;
      parts.push(...parseBounds(parser));
      parser.report(parserDiagnostics.memberParameterAlone(parser.textSpanFrom(besides)));
    } else {
      return parts;
    }
  }
}

/** One part, or the old `is A & B`, one part per operand. */
function parsePart(parser: Parser, bareOperand: BareOperand): ConditionPartNode[] {
  if (parser.cursor.at('is')) {
    return parseBounds(parser);
  }
  const relation = relationAt(parser);
  if (relation === undefined) {
    const operand = bareOperand(parser);
    return [{ kind: 'ConditionPart', span: operand.span, relation: undefined, operand }];
  }
  const { start } = parser.cursor.advance().span;
  const operand = parser.type();
  return [{ kind: 'ConditionPart', span: parser.spanFrom(start), relation, operand }];
}

/** The keyword part's relation starting here; undefined where none does. */
function relationAt(parser: Parser): ConditionRelation | undefined {
  if (parser.cursor.at('in')) {
    return 'in';
  }
  return relationWords.find((word) => parser.atWord(word));
}

/** Whether a keyword part in a new spelling starts here: a relation's word. */
export function atRelationWord(parser: Parser): boolean {
  return relationAt(parser) !== undefined;
}

/** Whether a keyword part, or the old `is`, starts here. */
function atKeywordPart(parser: Parser): boolean {
  return parser.cursor.at('is') || relationAt(parser) !== undefined;
}

/** `in U`: a key's part; a missing `in` is reported. */
function parseMemberPart(parser: Parser): ConditionPartNode {
  const word = parser.expect('in');
  const operand = parser.type();
  const start = word === undefined ? parser.startOf(operand) : word.span.start;
  return { kind: 'ConditionPart', span: parser.spanFrom(start), relation: 'in', operand };
}

/** The old `is A & B`, one `is` part per operand. */
function parseBounds(parser: Parser): ConditionPartNode[] {
  const word = parser.cursor.advance();
  const operands = parseJoined(parser, (span) => parserDiagnostics.unionAfterIs(span));
  return operands.map((operand, index): ConditionPartNode => {
    const span = index === 0 ? spanAcross(parser.anchor(word.span), operand.span) : operand.span;
    return { kind: 'ConditionPart', span, relation: 'is', operand };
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

/**
 * One operand after `is`: a struct constraint at `struct`, `struct` alone being every struct, else a
 * type below the meet's level.
 */
function parseBoundOperand(parser: Parser): TypeNode {
  const { cursor } = parser;
  if (cursor.at('struct') && cursor.kindAt(1) !== '{') {
    const { span } = cursor.advance();
    return { kind: 'Fields', span: parser.anchor(span), isStruct: true, entries: [] };
  }
  return parser.type('difference');
}

/**
 * What a site lets its binders write beside a name and a condition: `named` says what a missing
 * name is; only a type parameter takes a variance, `...` and a default.
 */
export interface BinderSite {
  readonly named: string;
  readonly isParameter: boolean;
  /** A key's binder takes `in U` alone; every other a condition. */
  readonly isKey: boolean;
  /** Whether a bare condition may follow a `:`; a case's whole `infer` leaves it to the case. */
  readonly takesColon: boolean;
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
  const condition = parseBinderCondition(parser, site);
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
 * A binder's condition, after `:` or starting with a keyword; undefined where none is written. A
 * `:` that is a clause of the construct holding the binder (a type `match` case's) is that clause.
 */
function parseBinderCondition(parser: Parser, site: BinderSite): ConditionNode | undefined {
  if (site.isKey) {
    const part = parseMemberPart(parser);
    return { kind: 'Condition', span: part.span, alternatives: [[part]] };
  }
  if (site.takesColon && !parser.cursor.atFollowingClause && parser.cursor.eat(':') !== undefined) {
    return parseCondition(parser);
  }
  return atKeywordPart(parser) ? parseCondition(parser) : undefined;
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
