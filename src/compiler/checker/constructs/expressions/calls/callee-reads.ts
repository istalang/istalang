/**
 * What a call reads before its arguments, by its callee (§6.1, §6.2, §6.4): a function value's type,
 * or for `x.f(…)` the receiver's and what `f` means on it, read once for the call
 * (calls.ts). A function named reads nothing first: its arguments choose it. A callee or receiver
 * written as a struct literal is read in the call's scope, so the call's inference settles its type
 * arguments (§8.1); any other part read first is read settled.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import { calledName } from '../../../../syntax/expressions/calls/readings.ts';
import { isMissingName } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { WrittenArgument } from '../../../resolution/calls/resolve/index.ts';
import { candidatesOf } from '../../../resolution/choosing/members/keyed-indexes.ts';
import { callClash, valuedMember } from '../../../resolution/choosing/members/member-clashes.ts';
import type { NamedMembers } from '../../../resolution/choosing/members/member-meaning.ts';
import type { LookedUpReceiver } from '../../../resolution/choosing/members/receivers.ts';
import type { Type } from '../../../types/type/index.ts';
import { accessOwner } from '../../../types/written/names/named-types.ts';
import { type CalledRead, readGetter, readKeyed } from '../access/getter-reads.ts';
import { readsThroughNamespace } from '../access/member-access.ts';
import { stops } from '../stopped-operations.ts';
import { joinsItsCall, readReceiver } from './method-receivers.ts';

function calleeRead(context: BodyContext, node: Call): CalleeRead {
  if (node.isOptional) {
    return { kind: 'value' };
  }
  const callee = calledName(node);
  switch (callee.kind) {
    case 'Identifier':
      return { kind: context.entityOf(callee)?.kind === 'variable' ? 'value' : 'named' };
    case 'MemberAccess':
      return isMissingName(callee.member) ||
        readsThroughNamespace(context, callee) ||
        context.entityOf(callee.member) !== undefined ||
        accessOwner(context, callee) !== undefined
        ? { kind: 'named' }
        : { kind: 'member', access: callee };
    default:
      return { kind: 'value' };
  }
}

/**
 * What a call reads before its arguments, by its callee: a function value (a variable, an
 * expression other than a name, an optional call's target, §6.4), a member of a receiver, read
 * first (§6.2), or nothing, for a function named: a missing name, a namespace's member, a type's
 * static function, a function or a variant.
 */
type CalleeRead =
  | { readonly kind: 'value' }
  | { readonly kind: 'member'; readonly access: MemberAccess }
  | { readonly kind: 'named' };

/**
 * What a call calls, when its type is known before its arguments (`calleeRead`): a function
 * value's type, or for `x.f(…)` the receiver's, read once here for the call, with what `f` means
 * on it and the type of the value its field holds or its getter gives, the getter read now as a
 * field is (§5.2), unless the receiver stops the call or `f` means two things, which the call
 * reports.
 */
export function calledValue(context: BodyContext, node: Call): CalledValue | undefined {
  const read = calleeRead(context, node);
  const callee = calledName(node);
  switch (read.kind) {
    case 'named':
      return undefined;
    case 'member': {
      const { access } = read;
      const { receiver, argument, members } = readReceiver(context, node, access);
      const clash = callClash(access.member, receiver.type, members);
      const reading = { link: node, access, receiver: receiver.type, expected: undefined };
      const reads = stops(receiver.type) || clash !== undefined ? undefined : valuedMember(members);
      return {
        type: calledMemberType(context, reading, members, reads),
        member: { receiver, argument, members, clash },
      };
    }
    default:
      if (node.isOptional) {
        return { type: context.chains.target(context, node) };
      }
      return {
        type:
          callee.kind === 'Identifier' || joinsItsCall(callee)
            ? context.expression(callee)
            : context.settled(callee),
      };
  }
}

/**
 * The type of what a call calls, when it is known before its arguments, and for `x.f(…)` what was
 * read then of its member.
 */
export interface CalledValue {
  readonly type: Type | undefined;
  readonly member?: MemberRead;
}

/** What `x.f(…)` reads before its arguments: the receiver's type, what `f` means on it, and why two. */
interface MemberRead {
  /** What the receiver is looked up as (method-receivers.ts `readReceiver`). */
  readonly receiver: LookedUpReceiver;
  /** The receiver as the call's argument (method-receivers.ts `readReceiver`). */
  readonly argument: WrittenArgument;
  readonly members: NamedMembers;
  readonly clash: Diagnostic<AnchoredSpan> | undefined;
}

/**
 * The type of what `x.f(…)` calls where `f` gives a value (`reads`): its field's, or what its getter
 * or keyed index gives, read now as a field is (§5.2, §10.2); undefined where nothing is read.
 */
function calledMemberType(
  context: BodyContext,
  read: CalledRead,
  { field, getters, keyed }: NamedMembers,
  reads: ReturnType<typeof valuedMember>,
): Type | undefined {
  switch (reads) {
    case 'getter':
      return readGetter(context, read, getters.met);
    case 'keyed':
      return readKeyed(context, read, candidatesOf(keyed));
    default:
      return field?.member.type;
  }
}
