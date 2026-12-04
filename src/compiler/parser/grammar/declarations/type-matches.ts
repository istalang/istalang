/**
 * What an alias or an associated type stands for (§5.2, §4.6): a type, or a type `match`, whose
 * cases follow layout as a `match` expression's do (grammar/layout/bodies.ts).
 *
 * - A case's pattern is `_`, or a condition of one bare operand: shape braces at `struct` (never
 *   the anonymous struct `struct { … }` spells, which `{ … }` writes in a case), or a type, which
 *   may hold `infer` anywhere.
 * - A case's type stands after its `:`, on the same line or indented below, as one body item:
 *   a second type there is reported, since a case gives one type.
 */

import { isUnnamed } from '../../../../foundation/language/names/naming.ts';
import type { AliasBody } from '../../../syntax/declarations/type-declarations.ts';
import type { WildcardPattern } from '../../../syntax/patterns/index.ts';
import type { Invalid } from '../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { TypeCase, TypeMatch } from '../../../syntax/types/type-matches.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { parseBody } from '../layout/bodies.ts';
import type { ItemRules } from '../layout/index.ts';
import { parseCase } from '../parts/bodies/cases.ts';
import { atRelationWord, parseCondition } from '../parts/types/conditions.ts';
import { parseBraces } from '../parts/types/structs.ts';

/** The body after an alias's or associated type's `=`: a type `match` at `match`, else a type. */
export function parseAliasBody(parser: Parser): AliasBody {
  return parser.cursor.at('match') ? parseTypeMatch(parser) : parser.type();
}

/** `match D:` and its cases, at `match`. */
function parseTypeMatch(parser: Parser): TypeMatch {
  const { start } = parser.cursor.advance().span;
  const subject = parser.type();
  parser.expect(':');
  const { items: cases } = parseBody(parser, typeCaseRules, start);
  return { kind: 'TypeMatch', span: parser.spanFrom(start), subject, cases };
}

/** `case P: T`. */
function parseTypeCase(parser: Parser): TypeCase | Invalid {
  return parseCase(parser, (start) => {
    const pattern = parseCasePattern(parser);
    parser.expect(':');
    const { items } = parseBody(parser, caseTypeRules, start);
    const [first, ...more] = items;
    const [second] = more;
    if (second !== undefined) {
      parser.report(parserDiagnostics.severalCaseTypes(parser.textSpanOf(second.span)));
    }
    const type: TypeNode = first ?? parser.missing('a type');
    return { kind: 'TypeCase', span: parser.spanFrom(start), pattern, type };
  });
}

/**
 * `_`, or a condition: shape braces at `struct`, or a type. `_` before a keyword names the subject
 * the keyword's part tests, so `case _ extends C:` is `case extends C:` (proposal 22, Rule 3).
 */
function parseCasePattern(parser: Parser): TypeCase['pattern'] {
  const { cursor } = parser;
  if (cursor.at('identifier') && isUnnamed(parser.textOf(cursor.token))) {
    const underscore = cursor.advance().span;
    if (atRelationWord(parser)) {
      return parseCaseCondition(parser);
    }
    const wildcard: WildcardPattern = { kind: 'WildcardPattern', span: parser.anchor(underscore) };
    return wildcard;
  }
  return parseCaseCondition(parser);
}

function parseCaseCondition(parser: Parser): TypeCase['pattern'] {
  return parser.cursor.beforeClause(':', () => parseCondition(parser, parseCaseOperand));
}

/** A case's bare operand: the old struct constraint at `struct`, `struct` alone every struct; else a type. */
function parseCaseOperand(parser: Parser): TypeNode {
  return parser.cursor.at('struct') ? parseBraces(parser, { bareStruct: true }) : parser.type();
}

const typeCaseRules: ItemRules<TypeCase> = {
  parseItem: parseTypeCase,
  separator: 'lineBreak',
  annotate: undefined,
};

const caseTypeRules: ItemRules<TypeNode> = {
  parseItem: (parser) => parser.type(),
  separator: 'lineBreak',
  annotate: undefined,
};
