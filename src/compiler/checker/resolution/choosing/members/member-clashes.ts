/**
 * One meaning per name on a type (§5.2): what a read or a call finds of a name on its receiver
 * (member-meaning.ts), told apart where it is two. A getter beside a field, or beside a method
 * taking the receiver, is two meanings, and so is any member beside a keyed index taking the name;
 * a read reads a field whatever methods share its name, while a call of the name could call
 * either. A use reports it (constructs/expressions/access/); a getter or a method declared for a
 * concrete receiver beside a field, a getter or a method of its name is reported where it is
 * declared too (constructs/declarations/functions/members/member-names.ts). A tool asks it by
 * name kinds alone (`readClashOf`, `callClashOf`): the lookup lists the names a value's reads and
 * calls clash on (lookup/members.ts), which completion offers none of.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { Identifier } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { typeText } from '../../../types/text/type-text.ts';
import type { Type } from '../../../types/type/index.ts';
import type { NamedMembers } from './member-meaning.ts';

/**
 * What a name stands for on a receiver, as its clashes read it: a field, a getter or a method
 * taking the receiver, a keyed index taking the name.
 */
export interface NameKinds {
  readonly field: boolean;
  readonly getter: boolean;
  readonly method: boolean;
  readonly keyed: boolean;
}

/**
 * Which of §5.2's clashes a use of a name meets: a field beside a getter, any member beside a keyed
 * index taking the name, or a field or getter beside a method taking the receiver.
 */
export type NameClash =
  | { readonly kind: 'fieldOrGetter' }
  | { readonly kind: 'keyedOrMember'; readonly member: 'field' | 'getter' | 'method' }
  | { readonly kind: 'fieldOrMethod'; readonly valued: 'field' | 'getter' };

/** The clash reading `x.name` meets: a read reads a field whatever methods share its name. */
export function readClashOf(kinds: NameKinds): NameClash | undefined {
  return (
    fieldBesideGetter(kinds) ??
    keyedBesideMember(kinds) ??
    (kinds.field ? undefined : besideMethod(kinds))
  );
}

/**
 * The clash calling `x.name(…)` meets, a field or a getter beside a method taking the receiver
 * among them, which the call could call as well (§5.2, §6.2).
 */
export function callClashOf(kinds: NameKinds): NameClash | undefined {
  return fieldBesideGetter(kinds) ?? keyedBesideMember(kinds) ?? besideMethod(kinds);
}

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

/** Why reading `x.name` means two things on its receiver (`readClashOf`). */
export function readClash(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  return reported(name, receiver, readClashOf(kindsOf(members)));
}

/** Why calling `x.name(…)` means two things on its receiver (`callClashOf`). */
export function callClash(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  return reported(name, receiver, callClashOf(kindsOf(members)));
}

/** Why a getter of `name` taking the receiver stands beside its field or a method of the name. */
export function getterClash(
  name: Identifier,
  receiver: Type,
  members: NamedMembers,
): Diagnostic<AnchoredSpan> | undefined {
  const kinds = kindsOf(members);
  return reported(name, receiver, fieldBesideGetter(kinds) ?? besideMethod(kinds));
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
  const kinds = kindsOf(members);
  return kinds.field ? reported(name, receiver, besideMethod(kinds)) : undefined;
}

/** What `members` give a name, as its clashes read it: only methods and getters met count. */
function kindsOf({ field, getters, methods, keyed }: NamedMembers): NameKinds {
  return {
    field: field !== undefined,
    getter: getters.met.length > 0,
    method: methods.met.length > 0,
    keyed: keyed.length > 0,
  };
}

/** `clash`, met by `name` on a value of `receiver`, as its diagnostic. */
function reported(
  name: Identifier,
  receiver: Type,
  clash: NameClash | undefined,
): Diagnostic<AnchoredSpan> | undefined {
  const type = typeText(receiver);
  switch (clash?.kind) {
    case 'fieldOrGetter':
      return checkerDiagnostics.fieldOrGetter(name.span, type, name.text);
    case 'keyedOrMember':
      return checkerDiagnostics.keyedOrMember(name.span, type, name.text, clash.member);
    case 'fieldOrMethod':
      return checkerDiagnostics.fieldOrMethod(name.span, type, name.text, clash.valued);
    default:
      return undefined;
  }
}

function fieldBesideGetter({ field, getter }: NameKinds): NameClash | undefined {
  return field && getter ? { kind: 'fieldOrGetter' } : undefined;
}

/** A keyed index taking the name beside a member of it (§5.2, §10.2). */
function keyedBesideMember(kinds: NameKinds): NameClash | undefined {
  const member = kinds.keyed ? firstOf(kinds, ['field', 'getter', 'method']) : undefined;
  return member === undefined ? undefined : { kind: 'keyedOrMember', member };
}

/**
 * The field or getter a name gives `x.name` beside a method of it taking the receiver; a keyed
 * index beside one is `keyedBesideMember`'s.
 */
function besideMethod(kinds: NameKinds): NameClash | undefined {
  const valued = firstOf(kinds, ['field', 'getter']);
  return valued !== undefined && kinds.method ? { kind: 'fieldOrMethod', valued } : undefined;
}

/** The first of `order`, a field read before a getter before a method, that a name stands for. */
function firstOf<Kind extends 'field' | 'getter' | 'method'>(
  kinds: NameKinds,
  order: readonly Kind[],
): Kind | undefined {
  return order.find((kind) => kinds[kind]);
}
