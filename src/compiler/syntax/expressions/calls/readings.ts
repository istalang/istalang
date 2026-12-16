/**
 * Reading a call as the language means it: what it calls by name, its type arguments and
 * arguments, and what may take a trailing lambda. One rule, read alike by every phase.
 */

import { casedAsType } from '../../../../foundation/language/names/naming.ts';
import type { SyntaxNode } from '../../tree/index.ts';
import { type Identifier, isMissingName, type NodeOf } from '../../tree/node.ts';
import type { TypeNode } from '../../types/index.ts';
import type { Expression } from '../index.ts';
import type { Call, CallArgument } from './index.ts';

/**
 * What `node` calls by name, without the type arguments written after it, which are the call's
 * (§8.1): `f` of `f<Int>(x)`. An optional call's callee is a value, type arguments and all (§10.4).
 */
export function calledName(node: Call): Expression {
  const { callee } = node;
  return callee.kind === 'TypeApplication' && !node.isOptional ? callee.target : callee;
}

/** The name spelling the function `node` calls: a bare name, or a member's; undefined for any other callee. */
export function calleeNameOf(node: Call): Identifier | undefined {
  const callee = calledName(node);
  const name = callee.kind === 'MemberAccess' ? callee.member : callee;
  return name.kind === 'Identifier' ? name : undefined;
}

/** The type arguments `node` gives the function it calls (`calledName`), if any. */
export function callTypeArguments(node: Call): readonly TypeNode[] | undefined {
  const { callee } = node;
  return callee.kind === 'TypeApplication' && !node.isOptional ? callee.typeArguments : undefined;
}

/**
 * The arguments `node` passes: those in its parentheses, then its trailing lambda (§6.5), if any,
 * which is the argument for the function's last parameter.
 */
export function writtenArgumentsOf(node: Call): readonly CallArgument[] {
  return node.trailing === undefined ? node.arguments : [...node.arguments, node.trailing];
}

/**
 * The call `node` is the callee of, among `holders`, the nodes holding it innermost first: as
 * written, or by name before type arguments that are the call's (`calledName`); undefined when it
 * is no callee.
 */
export function callOfCallee(node: SyntaxNode, holders: readonly SyntaxNode[]): Call | undefined {
  const [holder, ...outer] = holders;
  if (holder?.kind === 'TypeApplication' && holder.target === node) {
    const [call] = outer;
    return call?.kind === 'Call' && calledName(call) === node ? call : undefined;
  }
  return holder?.kind === 'Call' && holder.callee === node ? holder : undefined;
}

/**
 * Whether `node` ends in the short form of a trailing lambda, `g f(x)` (§6.5): after a head taking
 * none, likely a list missing its comma, `[a b(c)]`.
 */
export function endsInShortForm(node: NodeOf<string>): boolean {
  return node.kind === 'Call' && (node as Call).trailing?.form === 'short';
}

/** Whether `node` is a call ending in a trailing lambda, its last argument (§6.5). */
export function endsInTrailingLambda(node: NodeOf<string>): boolean {
  return node.kind === 'Call' && (node as Call).trailing !== undefined;
}

/**
 * Whether `expression` is a head a trailing lambda may follow (§6.5): a camelCase name, a member
 * named so of anything, or either given type arguments. After a PascalCase one, a `{` opens a
 * struct literal instead (§5.2): the last segment's case decides; a name cut short is neither.
 */
export function isCamelHead(expression: SyntaxNode): boolean {
  switch (expression.kind) {
    case 'Identifier':
      return !(isMissingName(expression) || casedAsType(expression.text));
    case 'MemberAccess':
      return isCamelHead(expression.member);
    case 'TypeApplication':
      return isCamelHead(expression.target);
    default:
      return false;
  }
}

/**
 * The postfix value operands a trailing lambda may follow (§6.5) besides a camelCase head: each a
 * complete value after which a `{` on its line had no other meaning. A PascalCase name or path is
 * absent, since a `{` after it builds a struct (§5.2).
 */
const postfixHeads: ReadonlySet<SyntaxNode['kind']> = new Set<Expression['kind']>([
  'Call',
  'StructLiteral',
  'NewStructLiteral',
  'Index',
  'Parenthesized',
  'TupleElement',
  'Unwrap',
  'Propagate',
]);

/**
 * Whether a trailing lambda may follow `node` (§6.5): a camelCase head, or any postfix value operand,
 * a call included, which one without a trailing lambda takes, and one with one calls the function
 * it gives.
 */
export function canTakeTrailing(node: SyntaxNode): boolean {
  return postfixHeads.has(node.kind) || isCamelHead(node);
}

/**
 * Whether `node`'s empty `()` may be left out before its trailing lambda, `head { … }` reading the
 * same as `head() { … }`: a head that takes one, unless a call taking none yet, which would take
 * the lambda itself (`f()() { … }`); never an optional call's.
 */
export function readsWithoutParentheses(node: Call): boolean {
  const { callee } = node;
  return (
    !node.isOptional &&
    node.arguments.length === 0 &&
    canTakeTrailing(callee) &&
    !joinsTrailing(callee)
  );
}

/** Whether a trailing lambda written after `node` is its own: a call taking none yet (§6.5). */
export function joinsTrailing(node: SyntaxNode): node is Call {
  return node.kind === 'Call' && (node as Call).trailing === undefined;
}
