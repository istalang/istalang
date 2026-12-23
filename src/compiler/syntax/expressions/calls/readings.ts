/**
 * Reading a call as the language means it: what it calls by name, its type arguments and
 * arguments. One rule, read alike by every phase.
 */

import type { SyntaxNode } from '../../tree/index.ts';
import type { Identifier, NodeOf } from '../../tree/node.ts';
import type { TypeNode } from '../../types/index.ts';
import { type MemberAccess, qualifiedPath } from '../access/index.ts';
import { type Expression, unparenthesized } from '../index.ts';
import type { Call, CallArgument } from './index.ts';

/**
 * What `node` calls by name, without the type arguments written after it, which are the call's
 * (§8.1): `f` of `f<Int>(x)`, and of `(f)(x)`, `P.make` of `(P.make)(x)`, as parentheses change
 * nothing about a name; whether a member so named is a value is `calledMember`'s. An optional
 * call's callee is a value, type arguments and all (§10.4).
 */
export function calledName(node: Call): Expression {
  const name = writtenName(node);
  const bare = unparenthesized(name);
  return qualifiedPath(bare) === undefined ? name : bare;
}

/**
 * The member `node` calls on what holds it, `x.f(…)`, a method or a value `f` gives; undefined for
 * one in parentheses, which where it names no function is a value read first (§6.4).
 */
export function calledMember(node: Call): MemberAccess | undefined {
  const name = writtenName(node);
  return name.kind === 'MemberAccess' ? name : undefined;
}

/** What `node` calls as written, without the type arguments after it (`calledName`). */
function writtenName({ callee, isOptional }: Call): Expression {
  return callee.kind === 'TypeApplication' && !isOptional ? callee.target : callee;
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
 * written, or by name (`calledName`); undefined when it is no callee.
 */
export function callOfCallee(node: SyntaxNode, holders: readonly SyntaxNode[]): Call | undefined {
  const call = holders.find(({ kind }) => kind !== 'TypeApplication' && kind !== 'Parenthesized');
  return call?.kind === 'Call' && (call.callee === node || calledName(call) === node)
    ? call
    : undefined;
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
