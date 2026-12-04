/**
 * Conditions and type binders (§8.1, §8.2, §4.6; proposal 22, Rule 2): the one reader of what a
 * subject must meet and the one reader of a declared subject, whatever site writes them, so a rule
 * about either has one home. `parseCondition` alone builds a ConditionNode, `parseTypeBinder` alone a
 * TypeBinder.
 *
 * - One grammar at every site: terms joined by `and`, alternatives by `or` (`and` binds tighter).
 *   A part is `extends`, `within`, `in` or `exactly` and its operand, or a bare operand its site
 *   reads; an operand is a type, so `&` and `|` stay in it and the checker reads them part by part.
 *   Parentheses around a condition group it (`parseGroupTerm`); around a type they are the type's,
 *   so `(A | B)?` and `(A, B)` stay types: a term opening with `(` is read as a type first, and as
 *   a group only where no type is written. A binder writes its condition after `:`, or starts it
 *   with a keyword; an entry after its field's `:`. `extends`, `within` and `exactly` are keywords
 *   only where a part starts, so a name may still be spelled so.
 * - The removed `is` (`T is C`, `S in U is C`, `infer V is C`, an entry's `name is C`) is reported
 *   where a part starts or joins one, and what follows read as a bare part, so one mistake costs one
 *   diagnostic and the tree holds what the new spelling would.
 * - `any(…)` reads its traits here too (`parseJoined`): a meet's parts, each kept as written, so the
 *   formatter prints them back; a union of them is reported once, suggesting a union of `any`s.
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
  conditionRelations,
  type VarianceMarker,
  varianceMarkers,
} from '../../../../syntax/tokens/words/type-words.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type {
  ConditionGroup,
  ConditionNode,
  ConditionPartNode,
  ConditionRelation,
  ConditionTerm,
} from '../../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../../diagnostics.ts';
import type { Parser } from '../../../parser.ts';
import { continues, eatContinuing } from '../../layout/item-breaks.ts';
import { parseDelimited } from '../../layout/lists.ts';

/** How a bare part's operand is read at its site: a type, unless the site says otherwise. */
export type BareOperand = (parser: Parser) => TypeNode;

/** The report of a union of operands at `span`, its members as written. */
export type UnionReport = (span: Span, members: readonly string[]) => Diagnostic;

/** The contextual words starting a keyword part, each its relation; `in` is a keyword's token. */
const relationWords = conditionRelations.filter(
  (word): word is Exclude<ConditionRelation, 'in'> => word !== 'in',
) satisfies readonly ContextualWord[];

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

/**
 * A condition where a type stands, a nested position's or a keyword's: its one bare operand's own
 * type, so `Array<Int>` keeps its node, else a condition's node, where it may stand the checker's.
 */
export function parseConditionType(parser: Parser): TypeNode {
  const condition = parseCondition(parser);
  const [[only, ...terms] = [], ...alternatives] = condition.alternatives;
  return only?.kind === 'ConditionPart' &&
    only.relation === undefined &&
    terms.length === 0 &&
    alternatives.length === 0
    ? only.operand
    : { kind: 'ConditionType', span: condition.span, condition };
}

/** Terms joined by `and`, or by the removed `is`, reported (`eatRemovedIs`). */
function parseConjunction(parser: Parser, bareOperand: BareOperand): ConditionTerm[] {
  const terms = [parseTerm(parser, bareOperand)];
  while (
    eatContinuing(parser, 'and') !== undefined ||
    (continues(parser) && eatRemovedIs(parser))
  ) {
    terms.push(parseTerm(parser, bareOperand));
  }
  return terms;
}

/**
 * A part, or a parenthesized condition where `(` opens no type (the banner); a keyword condition
 * alone in parentheses is a group, though a type position takes one (`(within Int, exactly String)`).
 */
function parseTerm(parser: Parser, bareOperand: BareOperand): ConditionTerm {
  if (!parser.cursor.at('(')) {
    return parsePart(parser, bareOperand);
  }
  return (
    parser.speculate(() => {
      const part = parsePart(parser, bareOperand);
      return isGroupedCondition(part.operand) ? undefined : part;
    }) ??
    parseGroupTerm(parser, bareOperand) ??
    parsePart(parser, bareOperand)
  );
}

/** Whether `operand` is a keyword condition alone in parentheses, which a term reads as a group. */
function isGroupedCondition(operand: TypeNode): boolean {
  return operand.kind === 'ParenthesizedType' && operand.inner.kind === 'ConditionType';
}

/** `( condition )` as a group; nothing consumed where it isn't one condition in parentheses. */
function parseGroupTerm(parser: Parser, bareOperand: BareOperand): ConditionGroup | undefined {
  return parser.speculate(() => {
    const { items, separated, span } = parseDelimited(parser, '(', () =>
      parseCondition(parser, bareOperand),
    );
    const [condition, ...others] = items;
    return condition?.kind === 'Condition' && others.length === 0 && !separated
      ? { kind: 'ConditionGroup', span, condition }
      : undefined;
  });
}

/** One part: a relation's word and its operand, or a bare operand, after a removed `is`. */
function parsePart(parser: Parser, bareOperand: BareOperand): ConditionPartNode {
  eatRemovedIs(parser);
  const relation = relationAt(parser);
  if (relation === undefined) {
    const operand = bareOperand(parser);
    return { kind: 'ConditionPart', span: operand.span, relation: undefined, operand };
  }
  const { start } = parser.cursor.advance().span;
  const operand = parser.type();
  return { kind: 'ConditionPart', span: parser.spanFrom(start), relation, operand };
}

/** Whether the removed `is` stands here, eaten and reported. */
function eatRemovedIs(parser: Parser): boolean {
  const word = parser.cursor.eat('is');
  if (word !== undefined) {
    parser.report(parserDiagnostics.removedIsCondition(word.span));
  }
  return word !== undefined;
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

/** Whether a keyword part, or the removed `is`, starts here. */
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

/** Operands `&` joins, each as written, below the meet's level. */
function parseMeet(parser: Parser): TypeNode[] {
  const operands = [parser.type('difference')];
  while (eatContinuing(parser, '&') !== undefined) {
    operands.push(parser.type('difference'));
  }
  return operands;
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
