/**
 * Trailing lambdas (§6.5): a lambda written after a call's head, which the call is given as its
 * last argument (`Call.trailing`). The text alone decides, so parsing never depends on what a name
 * means; whether the function takes one is the checker's to say.
 *
 * - Each form follows a head that may take one (`canTakeTrailing`): a camelCase name or member, its
 *   type arguments, or any postfix value operand, a call's result a second one calls
 *   (`g { a } { b }`), a struct literal's its `op_call` (`Panel{…} { … }`). Only on the head's line
 *   (`onOperandLine`), so an item on the next line of a list stays its own.
 * - `{`, the block form, at the postfix level: after a PascalCase name or path it is a struct
 *   literal instead (§5.2), so the last segment's case decides. Its braces are the lambda's, so a
 *   one-line block needs no `;`.
 * - `fn`, or a modifier heading one, the declared form: the language's lambda, at prefix `await`'s
 *   level, so an annotation's value before a declaration on its line never takes one, declaring at
 *   least one parameter, so a lambda taking none has the one spelling `{ … }`.
 * - A name, the short form, at prefix `await`'s level, so `await retry f(x)` awaits the whole: the
 *   one call written after the head, `g f(args)` being `g { f(args) }`. Its operand starts with a
 *   call of a camelCase name or member (`startsWithCall`), which is speculated, so `[a b]`, `[a 1]`
 *   and `[a b < c]` stay the plain parses they are. Its receiver and parenthesized arguments run
 *   later too, so a call, `await` or `?` among them, which would read as computed now, is refused.
 * - A head reads one expression, then its `:`, and says so where that ends in a trailing lambda
 *   (../parts/bodies/conditions.ts).
 */

import { casedAsType } from '../../../../foundation/language/names/naming.ts';
import { qualifiedPath } from '../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../syntax/expressions/calls/index.ts';
import { canTakeTrailing, isCamelHead } from '../../../syntax/expressions/calls/readings.ts';
import {
  type BlockLambda,
  blockLambda,
  type Lambda,
} from '../../../syntax/expressions/closures/lambdas.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import { operatorLevels } from '../../../syntax/expressions/operators/precedence.ts';
import { clauseWordsAfterOperand } from '../../../syntax/tokens/words/grammar-words.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { cutShort, lastName } from '../../../syntax/tree/node.ts';
import { bodyChildrenOf } from '../../../syntax/tree/traversal.ts';
import { parserDiagnostics } from '../../diagnostics.ts';
import type { Parser } from '../../parser.ts';
import { parseBlockBraces } from '../layout/index.ts';
import { onOperandLine } from '../layout/item-breaks.ts';
import { statementRules } from '../parts/bodies/blocks.ts';
import { headAhead } from '../parts/heads.ts';
import { namedTypeFrom } from '../parts/names.ts';
import { parseLambda } from './lambdas.ts';
import { parseStructLiteralBody } from './literals/struct-literals.ts';
import type { InfixParselet } from './parselet.ts';

/** `{` after an operand: a trailing lambda's block, or a struct literal after a type's name. */
export const braceParselet: InfixParselet = {
  level: 'postfix',
  parse(parser, left) {
    if (canTakeTrailing(left)) {
      return onOperandLine(parser, '{')
        ? withTrailing(parser, left, parseBlock(parser))
        : undefined;
    }
    // A name cut short, `Pair.{a}`, keeps the literal its braces would make (§3.1).
    const path = qualifiedPath(left);
    return path === undefined || !(casedAsType(lastName(path).text) || cutShort(path))
      ? undefined
      : parseStructLiteralBody(parser, namedTypeFrom(parser, path, []), parser.startOf(left));
  },
};

/** `g f(args)`: the short form, the one call after a head on its line. */
export const shortFormParselet: InfixParselet = {
  level: operatorLevels.shortForm,
  onOperandLine: true,
  parse(parser, left) {
    if (
      !(canTakeTrailing(left) && onOperandLine(parser, 'identifier')) ||
      clauseWordsAfterOperand.some((word) => parser.atWord(word))
    ) {
      return;
    }
    const operand = parseShortOperand(parser);
    if (operand === undefined) {
      return;
    }
    const { span } = operand;
    const statement = { kind: 'ExpressionStatement', span, expression: operand } as const;
    const body = { kind: 'Block', span, statements: [statement] } as const;
    return withTrailing(parser, left, blockLambda(span, 'short', body));
  },
};

/**
 * `g fn(x): …`, the declared form after `left`; undefined, with nothing consumed, where no lambda's
 * head follows a head that may take one on its line.
 */
export function parseDeclaredTrailing(parser: Parser, left: Expression): Expression | undefined {
  if (!(canTakeTrailing(left) && startsDeclaredTrailing(parser))) {
    return undefined;
  }
  const lambda = parseLambda(parser);
  if (lambda.parameters.length === 0) {
    parser.report(parserDiagnostics.trailingFnWithoutParameters(parser.textSpanOf(lambda.span)));
  }
  return withTrailing(parser, left, lambda);
}

/** Whether a lambda's head, `fn` or a modifier heading one, comes next on the operand's line. */
export function startsDeclaredTrailing(parser: Parser): boolean {
  const { token } = parser.cursor;
  return token.kind !== 'lineBreak' && !token.firstOnLine && headAhead(parser)?.keyword === 'fn';
}

/** `left` given `lambda` as its trailing lambda: its own where it is a call taking none yet. */
function withTrailing(parser: Parser, left: Expression, lambda: Lambda): Call {
  const span = parser.spanFrom(parser.startOf(left));
  return left.kind === 'Call' && left.trailing === undefined
    ? { ...left, span, trailing: lambda }
    : { kind: 'Call', span, callee: left, isOptional: false, arguments: [], trailing: lambda };
}

/** A block in braces, at its `{`. */
function parseBlock(parser: Parser): BlockLambda {
  const { value, span } = parseBlockBraces(parser, statementRules);
  return blockLambda(span, 'braces', { kind: 'Block', span, statements: value.items });
}

/**
 * The short form's call, at the name starting it; undefined, with nothing consumed, where what
 * follows starts with no call. Speculated, and parsed again for its errors where it does.
 */
function parseShortOperand(parser: Parser): Expression | undefined {
  let starts = false;
  const parse = () => parser.expression(operatorLevels.shortForm);
  const operand =
    parser.speculate(() => {
      const parsed = parse();
      starts = startsWithCall(parsed);
      return starts ? parsed : undefined;
    }) ?? (starts ? parse() : undefined);
  if (operand === undefined) {
    return undefined;
  }
  // The operand ends at its call: `retry f(x).y` would read `.y` now, so it takes braces too.
  const [refused] =
    operand.kind === 'Call'
      ? [operand.callee, ...operand.arguments].flatMap(computedNow)
      : [operand];
  if (refused !== undefined) {
    parser.report(parserDiagnostics.shortFormOneCall(parser.textSpanOf(refused.span)));
  }
  return operand;
}

/**
 * Whether `operand` starts with a call of a camelCase name or member (§6.5): its leftmost chain of
 * names, members, indexes and struct literals ends in one.
 */
function startsWithCall(operand: Expression): boolean {
  const call = leftmostCall(operand);
  return call !== undefined && isCamelHead(call.callee);
}

/** The operand a postfix chain's link works on; undefined at its start. */
function leftOperand(node: Expression): Expression | undefined {
  switch (node.kind) {
    case 'Call':
      return node.callee;
    case 'MemberAccess':
    case 'Index':
    case 'TupleElement':
    case 'TypeApplication':
      return node.target;
    case 'Dereference':
    case 'Propagate':
    case 'Unwrap':
      return node.operand;
    default:
      return undefined;
  }
}

/** The first call along `node`'s leftmost chain, if any. */
function leftmostCall(node: Expression): Call | undefined {
  const left = leftOperand(node);
  const inner = left === undefined ? undefined : leftmostCall(left);
  return inner ?? (node.kind === 'Call' ? node : undefined);
}

/** What in `node` would compute something where it is written: a call, an `await`, a `?`. */
function computedNow(node: SyntaxNode): readonly SyntaxNode[] {
  if (
    node.kind === 'Call' ||
    node.kind === 'Await' ||
    node.kind === 'Propagate' ||
    (node.kind === 'Select' && node.awaits)
  ) {
    return [node];
  }
  return bodyChildrenOf(node).flatMap(computedNow);
}
