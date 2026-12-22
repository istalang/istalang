/**
 * Where a trailing lambda may stand (§6.5), read from syntax: what one may follow, and whether it
 * joins a call as its own. One rule, read alike by every phase.
 */

import { casedAsType } from '../../../../foundation/language/names/naming.ts';
import type { SyntaxNode } from '../../tree/index.ts';
import { isMissingName } from '../../tree/node.ts';
import type { Expression } from '../index.ts';
import type { Call } from './index.ts';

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

/** Whether a trailing lambda written after `node` is its own: a call taking none yet (§6.5). */
export function joinsTrailing(node: SyntaxNode): node is Call {
  return node.kind === 'Call' && (node as Call).trailing === undefined;
}
