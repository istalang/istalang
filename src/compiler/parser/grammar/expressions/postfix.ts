/**
 * Postfix parselets (§10.3, tightest level): calls, indexing, member access, `->`, `?`, `!`, and
 * type arguments. A `{` after a name is a struct literal or a trailing lambda (trailing-lambdas.ts).
 *
 * A call's argument is a value, a spread, or `name: value` naming its parameter (§6.1); only a
 * name directly followed by `:` names one, since nothing else in an argument list starts so.
 *
 * `name<…>` is ambiguous with a comparison, in an expression and in a pattern alike, and both read
 * it by one rule (`parseNameTypeArguments`, reached from patterns through the parser). It is read as
 * type arguments only when the bracket contents parse as types whose names are all cased as types'
 * (§4.1), as no variable's is, and what follows can't go on with a comparison (`endsTypeArguments`,
 * §8.1): so `f(a < b, c > d)` and `f(a < B, C > d)` compare, `xs.map(Result.Ok<Int, String>)`
 * passes a value, `f<T>(x)` calls it, and `x is P < y` compares. Literal types are types, so
 * `a < 1 > (b)` is a call; a comparison that looks like type arguments needs parentheses,
 * `(a < B) > c`. Only the type arguments are parsed speculatively, failing on any error but a name
 * cut short (`speculateCutShort`): `echo<String.>("hi")`, while it is typed, keeps the reading and
 * reports itself, judged by what is written of it, while `a<[B]>(d)`, no type, compares. The call
 * or literal after them is parsed for real, so errors there are reported rather than turning the
 * whole thing back into a comparison.
 *
 * Type arguments attach only to a name or a member of anything, `make().typed<Int>()` as
 * `s.typed<Int>()`, and a struct literal's `{` after them only to a qualified name (§3.1) cased as a
 * type's. Nothing else can stand before them, so the parser never needs to know what a name means.
 *
 * `x->f` is `(*x).f` (§10.2), so it is read as that: a member access on a `Dereference` of `x`.
 * `x?->f` reads through an optional the same way, as a link of an optional chain (§10.4).
 *
 * After `.` or `->`, a number names a tuple element (§4.5). The scanner reads the `0.1` of
 * `t.0.1` as one float, so that token is split back into its two elements here.
 */

import { casedAsType } from '../../../../foundation/language/names/naming.ts';
import type { Dereference, Index } from '../../../syntax/expressions/access/index.ts';
import { qualifiedPath } from '../../../syntax/expressions/access/index.ts';
import { isPlace } from '../../../syntax/expressions/access/places.ts';
import { misplacedArgument } from '../../../syntax/expressions/calls/arguments.ts';
import type { Call, CallArgument } from '../../../syntax/expressions/calls/index.ts';
import { spreadOpener } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { type Identifier, isWrittenName, lastName } from '../../../syntax/tree/node.ts';
import { fieldChildrenOf } from '../../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { atPostfix, breakSeparatesItems } from '../layout/item-breaks.ts';
import { parseDelimited, parseEnclosed } from '../layout/lists.ts';
import { namedTypeFrom } from '../parts/names.ts';
import { parseStructLiteralBody } from './literals/struct-literals.ts';
import { parseReference } from './operators/prefix.ts';
import type { InfixParselet } from './parselet.ts';
import { parseSpread } from './spreads.ts';
import { startsDeclaredTrailing } from './trailing-lambdas.ts';

/**
 * `name<…>`, before its call's `(` or as a value, or `name<…>{…}`; undefined when the `<` is a
 * comparison.
 */
export function parseTypeApplication(
  parser: Parser,
  left: Expression,
  canFollowRegex: (parser: Parser) => boolean,
): Expression | undefined {
  return appliedName(parser, left, () => parseNameTypeArguments(parser, canFollowRegex));
}

/** `<…>` after a name, at the `<`, by the banner's rule; undefined when the `<` compares. */
export function parseNameTypeArguments(
  parser: Parser,
  canFollowRegex: (parser: Parser) => boolean,
): readonly TypeNode[] | undefined {
  return parser.speculateCutShort(() => {
    const parsed = parser.typeArguments();
    return namesTypesOnly(parsed) && endsTypeArguments(parser, canFollowRegex) ? parsed : undefined;
  });
}

/**
 * `name<…>` or `name<…>{…}` where a `<` after a name is never a comparison, whatever follows its
 * `>`: an annotation's (§5.5), which may stand before its item on one line, `@Tag<Int> fn f()`;
 * undefined after anything but a name, or with no `<` on its line.
 */
export function parseCommittedTypeApplication(
  parser: Parser,
  left: Expression,
): Expression | undefined {
  return atPostfix(parser, '<')
    ? appliedName(parser, left, () => parser.typeArguments())
    : undefined;
}

/**
 * `left`, a name or a member, given the type arguments `parse` reads, and the struct literal's body
 * after them if one follows; undefined for another `left`, or where `parse` reads none.
 */
function appliedName(
  parser: Parser,
  left: Expression,
  parse: () => readonly TypeNode[] | undefined,
): Expression | undefined {
  if (left.kind !== 'Identifier' && left.kind !== 'MemberAccess') {
    return undefined;
  }
  const typeArguments = parse();
  if (typeArguments === undefined) {
    return undefined;
  }
  const path = qualifiedPath(left);
  if (path !== undefined && atPostfix(parser, '{') && casedAsType(lastName(path).text)) {
    return parseStructLiteralBody(
      parser,
      namedTypeFrom(parser, path, typeArguments),
      parser.startOf(left),
    );
  }
  const span = parser.spanFrom(parser.startOf(left));
  return { kind: 'TypeApplication', span, target: left, typeArguments };
}

/**
 * Whether every name `types` write a type by is cased as a type's, as no variable's is. A
 * `keyof(…)` is a type whatever it names, since `keyof` is reserved (§8.1).
 */
function namesTypesOnly(types: readonly SyntaxNode[]): boolean {
  return types.every(
    (type) =>
      type.kind === 'KeyofType' ||
      (typeNamesOf(type).every(({ text }) => casedAsType(text)) &&
        namesTypesOnly(fieldChildrenOf(type))),
  );
}

/**
 * The names `node` itself writes a type by: a named type's, past a namespace qualifying it
 * (`time.Duration`), and an associated type's (`T.Data`). A name cut short is judged by what is
 * written of it: `String.` by `String`, `time.` by `time`.
 */
function typeNamesOf(node: SyntaxNode): readonly Identifier[] {
  switch (node.kind) {
    case 'NamedType': {
      const [first, ...qualified] = node.path.filter(isWrittenName);
      if (first === undefined) {
        return [];
      }
      return qualified.length > 0 ? qualified : [first];
    }
    case 'MemberType':
      return isWrittenName(node.name) ? [node.name] : typeNamesOf(node.owner);
    default:
      return [];
  }
}

/**
 * Whether what follows type arguments just parsed ends them, rather than going on with a
 * comparison: a clause of what holds them (a case's `if`), a `(` or `{` on their line, their call
 * or struct literal, or a trailing `fn`; the next item of a list broken over lines (§2.1); or a
 * token no expression starts with, `)`, `,` or the line's end among them, but not what is left of a
 * `>>` or `>=` whose `>` closed them.
 */
function endsTypeArguments(parser: Parser, canFollowRegex: (parser: Parser) => boolean): boolean {
  if (
    parser.cursor.atFollowingClause ||
    atPostfix(parser, '(') ||
    atPostfix(parser, '{') ||
    startsDeclaredTrailing(parser) ||
    breakSeparatesItems(parser)
  ) {
    return true;
  }
  const { cursor } = parser;
  if (cursor.provisionalSlash()) {
    const mark = cursor.mark();
    if (!cursor.readRegex(true)) {
      return true;
    }
    cursor.advance();
    const compares = canFollowRegex(parser);
    cursor.reset(mark);
    return !compares;
  }
  return !(parser.startsExpression() || cursor.atRestAfterAngle);
}

function parseCall(parser: Parser, callee: Expression, isOptional: boolean): Call {
  const { items } = parseDelimited(parser, '(', () => parseArgument(parser));
  const span = parser.spanFrom(parser.startOf(callee));
  const misplaced = misplacedArgument(items);
  if (misplaced !== undefined && misplaced.kind !== 'Invalid') {
    parser.report(parserDiagnostics.positionalAfterNamed(parser.textSpanOf(misplaced.span)));
  }
  return { kind: 'Call', span, callee, isOptional, arguments: items, trailing: undefined };
}

/** An argument: a spread, a value named by its parameter, or a value. */
function parseArgument(parser: Parser): CallArgument {
  const { cursor } = parser;
  if (cursor.at(spreadOpener)) {
    return parseSpread(parser);
  }
  if (cursor.at('identifier') && cursor.kindAt(1) === ':') {
    const name = parser.identifier('a parameter name');
    cursor.advance();
    const value = parseArgumentValue(parser);
    return { kind: 'NamedArgument', span: parser.spanFrom(parser.startOf(name)), name, value };
  }
  return parseArgumentValue(parser);
}

/** An argument's value; `&` is allowed only on a whole value (§7.3), and passes a place. */
function parseArgumentValue(parser: Parser): Expression {
  const { cursor } = parser;
  if (!cursor.at('&')) {
    return parser.expression();
  }
  const reference = parseReference(parser);
  const argument = parser.continueExpression(reference);
  if (argument !== reference) {
    parser.report(parserDiagnostics.misplacedReference(parser.textSpanOf(reference.span)));
  } else if (!isPlace(reference.expression)) {
    parser.report(
      parserDiagnostics.referenceNotPlace(parser.textSpanOf(reference.expression.span)),
    );
  }
  return argument;
}

export const callParselet: InfixParselet = {
  level: 'postfix',
  parse: (parser, left) => parseCall(parser, left, false),
};

export const indexParselet: InfixParselet = {
  level: 'postfix',
  parse: (parser, left) => parseIndex(parser, left, false),
};

/** `a[i]`, or `a?.[i]` after its `?.`, at the `[`. */
function parseIndex(parser: Parser, target: Expression, isOptional: boolean): Index {
  const index = parseEnclosed(parser, '[', () => parser.expression()).value;
  return {
    kind: 'Index',
    span: parser.spanFrom(parser.startOf(target)),
    target,
    isOptional,
    index,
  };
}

export const memberParselet: InfixParselet = {
  level: 'postfix',
  parse(parser, left) {
    parser.cursor.advance();
    return parseMember(parser, left, false);
  },
};

/** `a?.b`, `f?.(…)` calling the function inside an optional, or `a?.[i]` indexing one. */
export const optionalParselet: InfixParselet = {
  level: 'postfix',
  parse(parser, left) {
    parser.cursor.advance();
    if (parser.cursor.at('(')) {
      return parseCall(parser, left, true);
    }
    return parser.cursor.at('[') ? parseIndex(parser, left, true) : parseMember(parser, left, true);
  },
};

/** `x->f`, or `x?->f` when `isOptional`: a member of the value behind `x`. */
export function arrowParselet(isOptional: boolean): InfixParselet {
  return {
    level: 'postfix',
    parse(parser, left) {
      parser.cursor.advance();
      const operand: Dereference = {
        kind: 'Dereference',
        span: parser.spanFrom(parser.startOf(left)),
        operator: '->',
        operand: left,
        isOptional,
      };
      return parseMember(parser, operand, false);
    },
  };
}

/** The member or tuple element of `target` named after its `.`, `?.` or `->`. */
function parseMember(parser: Parser, target: Expression, isOptional: boolean): Expression {
  const { kind } = parser.cursor;
  if (kind === 'integer' || kind === 'float') {
    return parseTupleElements(parser, target, isOptional);
  }
  const member = parser.identifier('a member name');
  const span = parser.spanFrom(parser.startOf(target));
  return { kind: 'MemberAccess', span, target, isOptional, member };
}

/** Decimal positions only: `t.0`, `t.12`, and `t.0.1` read as one token. */
const tupleElementText = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))?$/u;

/** The tuple element (or two, from a float token) after a `.` or `?.`, at the number. */
function parseTupleElements(parser: Parser, left: Expression, isOptional: boolean): Expression {
  const token = parser.cursor.advance();
  const text = parser.textOf(token);
  if (!tupleElementText.test(text)) {
    parser.report(parserDiagnostics.invalidTupleElement(token.span, text));
    return { kind: 'Invalid', span: parser.spanFrom(parser.startOf(left)) };
  }
  const [first, second] = text.split('.');
  const firstEnd = token.span.start + (first?.length ?? 0);
  const outer: Expression = {
    kind: 'TupleElement',
    span: parser.anchor({ start: parser.startOf(left), end: firstEnd }),
    target: left,
    isOptional,
    element: Number(first),
  };
  if (second === undefined) {
    return outer;
  }
  const span = parser.spanFrom(parser.startOf(left));
  return {
    kind: 'TupleElement',
    span,
    target: outer,
    isOptional: false,
    element: Number(second),
  };
}

export const propagateParselet: InfixParselet = {
  level: 'postfix',
  parse(parser, left) {
    parser.cursor.advance();
    return { kind: 'Propagate', span: parser.spanFrom(parser.startOf(left)), operand: left };
  },
};

export const unwrapParselet: InfixParselet = {
  level: 'postfix',
  parse(parser, left) {
    parser.cursor.advance();
    return { kind: 'Unwrap', span: parser.spanFrom(parser.startOf(left)), operand: left };
  },
};
