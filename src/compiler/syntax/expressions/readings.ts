/**
 * Reading expression nodes as the language means them: what a struct literal's item gives, a
 * qualified name written as member accesses, an expression without its parentheses, what a call
 * calls by name and the type arguments and arguments it gives it, what may take a trailing lambda,
 * and the cases a `match` or a `select` holds without the ones the parser refused. The nodes
 * themselves are in index.ts and calls.ts, which these reads build on.
 */

import { casedAsType } from '../../../foundation/language/naming.ts';
import type { SyntaxNode } from '../tree/index.ts';
import { type Identifier, isMissingName, type NodeOf, type QualifiedName } from '../tree/node.ts';
import type { TypeNode } from '../types/index.ts';
import type { Call, CallArgument } from './calls.ts';
import type { Expression, FieldItem, Match, MatchCase, Select, SelectCase } from './index.ts';

/** The expression an item gives its field: its value, or for the shorthand, its own name. */
export function itemValue(item: FieldItem): Expression {
  return item.kind === 'FieldInitializer' ? (item.value ?? item.name) : item.value;
}

/** The field an item names; undefined for a positional item, which gives a struct's one field. */
export function itemName(item: FieldItem): Identifier | undefined {
  return item.kind === 'FieldInitializer' ? item.name : undefined;
}

/**
 * The names of a qualified name such as `m.Pair`, or undefined for any other expression. Until a
 * `{` or `<…>` follows, a qualified name parses as member accesses; this reads it back as the
 * names alone, whose spans the type or binder path keeps.
 */
export function qualifiedPath(expression: Expression): QualifiedName | undefined {
  const members: Identifier[] = [];
  let current: Expression = expression;
  while (current.kind === 'MemberAccess' && !current.isOptional) {
    members.unshift(current.member);
    current = current.target;
  }
  return current.kind === 'Identifier' ? [current, ...members] : undefined;
}

/** The written type head of a bare, applied, or initialized annotation (§5.5). */
export function annotationPath(value: Expression): QualifiedName | undefined {
  if (value.kind === 'StructLiteral') {
    return value.type?.path;
  }
  return qualifiedPath(value.kind === 'TypeApplication' ? value.target : value);
}

/**
 * What `node` calls by name, without the type arguments written after it, which are the call's
 * (§8.1): `f` of `f<Int>(x)`. An optional call's callee is a value, type arguments and all (§10.4).
 */
export function calledName(node: Call): Expression {
  const { callee } = node;
  return callee.kind === 'TypeApplication' && !node.isOptional ? callee.target : callee;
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
export function isCamelHead(expression: Expression): boolean {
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
 * Whether a trailing lambda may follow `expression` (§6.5): a camelCase head, or any call, which
 * one without a trailing lambda takes, and one with one calls the function it gives.
 */
export function canTakeTrailing(expression: Expression): boolean {
  return expression.kind === 'Call' || isCamelHead(expression);
}

/** `node` without the parentheses written around it, which change nothing about it. */
export function unparenthesized(node: Expression): Expression {
  return node.kind === 'Parenthesized' ? unparenthesized(node.expression) : node;
}

/** A `match`'s cases, without the invalid ones the parser reported. */
export function casesOf(node: Match): readonly MatchCase[] {
  return node.cases.filter((each) => each.kind === 'MatchCase');
}

/** A `select`'s cases, without the invalid ones the parser reported. */
export function selectCasesOf(node: Select): readonly SelectCase[] {
  return node.cases.filter((each) => each.kind === 'SelectCase');
}

/**
 * Whether `node` is a literal of items naming no type: a tuple, an array or map literal, a
 * `struct{…}` or an indented value naming no type, maybe parenthesized. Its type is its items',
 * so it converts as they do (§3.3); a literal naming its type is that type.
 */
export function isItemsLiteral(node: Expression): boolean {
  switch (node.kind) {
    case 'Tuple':
    case 'ArrayLiteral':
    case 'MapLiteral':
      return true;
    case 'StructLiteral':
    case 'IndentedValue':
      return node.type === undefined;
    case 'Parenthesized':
      return isItemsLiteral(node.expression);
    default:
      return false;
  }
}
