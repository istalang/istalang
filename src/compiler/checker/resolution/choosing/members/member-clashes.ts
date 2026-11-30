/**
 * One meaning per name on a type (§5.2): what a read or a call finds of a name on its receiver
 * (member-meaning.ts), told apart where it is two. A getter beside a field, or beside a method
 * taking the receiver, is two meanings, and so is any member beside a keyed index taking the name;
 * a read reads a field whatever methods share its name, while a call of the name could call
 * either. A use reports it (constructs/expressions/access/); a getter or a method declared for a
 * concrete receiver beside a field, a getter or a method of its name is reported where it is
 * declared too (constructs/declarations/functions/members/member-names.ts).
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import type { NamedMembers } from './member-meaning.ts';

/**
 * What gives `x.name` a value to read: the field, else a getter, else a keyed index; none for
 * methods alone.
 */
export function valuedMember({
  field,
  getters,
  keyed,
}: NamedMembers): 'field' | 'getter' | 'keyed' | undefined {
  if (field !== undefined) {
    return 'field';
  }
  if (getters.met.length > 0) {
    return 'getter';
  }
  return keyed.length > 0 ? 'keyed' : undefined;
}

/** What `x.name` names among the members of its receiver: a field, a getter or a method taking it. */
function memberKind({
  field,
  getters,
  methods,
}: NamedMembers): 'field' | 'getter' | 'method' | undefined {
  if (field !== undefined) {
    return 'field';
  }
  if (getters.met.length > 0) {
    return 'getter';
  }
  return methods.met.length > 0 ? 'method' : undefined;
}

/**
 * Why reading `x.name` means two things on its receiver (§5.2): a field and a getter, any member
 * and a keyed index taking the name, or a getter beside a method taking the receiver; a read reads
 * a field whatever methods share its name.
 */
export function readClash(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  const clash =
    fieldBesideGetter(name, receiver, members) ?? keyedBesideMember(name, receiver, members);
  return clash ?? (members.field === undefined ? besideMethod(name, receiver, members) : undefined);
}

/**
 * Why calling `x.name(…)` means two things on its receiver: a field and a getter, any member and a
 * keyed index taking the name, or a field or a getter beside a method taking the receiver, which
 * the call could call as well (§5.2, §6.2).
 */
export function callClash(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  return (
    fieldBesideGetter(name, receiver, members) ??
    keyedBesideMember(name, receiver, members) ??
    besideMethod(name, receiver, members)
  );
}

/** Why a getter of `name` taking the receiver stands beside its field or a method of the name. */
export function getterClash(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  return fieldBesideGetter(name, receiver, members) ?? besideMethod(name, receiver, members);
}

/**
 * Why a method of `name` taking the receiver stands beside its field, which a call of the name
 * could call as well (§5.2); a getter beside one is `getterClash`'s.
 */
export function fieldBesideMethod(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  return members.field === undefined ? undefined : besideMethod(name, receiver, members);
}

/** Why a keyed index taking `name` stands beside a member of the name (§5.2, §10.2). */
function keyedBesideMember(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  if (members.keyed.length === 0) {
    return undefined;
  }
  const member = memberKind(members);
  return member === undefined
    ? undefined
    : checkerDiagnostics.keyedOrMember(name.span, typeText(receiver), name.text, member);
}

function fieldBesideGetter(
  name: Identifier,
  receiver: Type,
  { field, getters }: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  return field !== undefined && getters.met.length > 0
    ? checkerDiagnostics.fieldOrGetter(name.span, typeText(receiver), name.text)
    : undefined;
}

/**
 * Why the field or getter `members` give `x.name` stands beside a method of the name taking the
 * receiver; a keyed index beside one is `keyedBesideMember`'s.
 */
function besideMethod(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  const valued = valuedMember(members);
  const beside = valued !== undefined && valued !== 'keyed' && members.methods.met.length > 0;
  return beside
    ? checkerDiagnostics.fieldOrMethod(name.span, typeText(receiver), name.text, valued)
    : undefined;
}
