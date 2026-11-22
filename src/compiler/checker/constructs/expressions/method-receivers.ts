/**
 * A method call's receiver (§6.2), as the call reads it: what the member's name means on it, and
 * the argument it is given as. One written of literals alone is given as a written argument, its
 * literals fresh, settling as the `self` chosen says, as the plain call's would (§4.3); it is looked
 * up as its literals only where its checked type means nothing by the name, so `1` finds a
 * `self: Int - 0` alone. Where its checked type finds a member, only those compete, so `1.m()`
 * beside `m(self: Int)` and `m(self: Int - 0)` takes the first while `m(1)` takes the second
 * (B182).
 */

import type { Expression, MemberAccess } from '../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../contexts/body-context.ts';
import type { WrittenArgument } from '../../resolution/calls/resolve/index.ts';
import {
  meansSomething,
  membersNamed,
  type NamedMembers,
} from '../../resolution/choosing/member-meaning.ts';
import type { Type } from '../../types/type/index.ts';
import { isWrittenOfLiterals, literalsWrittenAs } from '../../types/written/written-literals.ts';
import { writtenArgument } from './call-arguments.ts';

/**
 * What `x.f` may mean, `x` read as its checked type `target`; one written of literals alone, as its
 * literals where `target` means nothing by `f` (§4.3), so `1` finds a `self: Int - 0`.
 */
export function receiverMembers(
  context: BodyContext,
  access: MemberAccess,
  target: Type,
): { readonly receiver: Type; readonly members: NamedMembers } {
  const named = (type: Type) =>
    membersNamed(context.checker, context.module, access.member.text, type);
  const members = named(target);
  const literals = literalsWrittenAs(access.target);
  if (literals === undefined || meansSomething(members)) {
    return { receiver: target, members };
  }
  const literalMembers = named(literals);
  return meansSomething(literalMembers)
    ? { receiver: literals, members: literalMembers }
    : { receiver: target, members };
}

/**
 * The receiver `receiver` as an argument of type `type`: one written of literals alone as a written
 * argument is, its literals matched fresh, settling as the `self` chosen says, as the plain call's
 * would (§4.3, §6.2).
 */
export function receiverArgument(
  context: BodyContext,
  receiver: Expression,
  type: Type,
): WrittenArgument {
  return isWrittenOfLiterals(receiver)
    ? { ...writtenArgument(context, receiver, undefined), passing: 'receiver' }
    : { node: receiver, passing: 'receiver', type };
}
