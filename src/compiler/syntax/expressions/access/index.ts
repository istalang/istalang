/**
 * Access nodes: reaching into a value by member, index, unwrap or dereference (§10.2–§10.4),
 * and a qualified name read back from member accesses.
 */

import type { Identifier, NodeOf, QualifiedName } from '../../tree/node.ts';
import type { Expression } from '../index.ts';

/** `a.b`, or `a?.b` when `isOptional`. */
export interface MemberAccess extends NodeOf<'MemberAccess'> {
  readonly target: Expression;
  readonly isOptional: boolean;
  readonly member: Identifier;
}

/** `a[i]`, and slicing when the index is a range; `a?.[i]` when `isOptional`. */
export interface Index extends NodeOf<'Index'> {
  readonly target: Expression;
  readonly isOptional: boolean;
  readonly index: Expression;
}

/** Postfix `!` on an optional: its value, or a panic on `none`. */
export interface Unwrap extends NodeOf<'Unwrap'> {
  readonly operand: Expression;
}

/**
 * `*x`: the value behind the shared struct `x` (§10.2). `x->f` is `(*x).f`, so the parser reads it
 * as a field of a `Dereference` spanning `x->`, written with the operator `->`; `?->` is the same
 * link reading through an optional (§10.4), so it `isOptional`, as `?.` makes a member access. A
 * prefix `*` is no link, so it never is.
 */
export interface Dereference extends NodeOf<'Dereference'> {
  readonly operator: '*' | '->';
  readonly operand: Expression;
  readonly isOptional: boolean;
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
