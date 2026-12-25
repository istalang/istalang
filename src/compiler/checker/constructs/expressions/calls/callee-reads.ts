/**
 * What a call reads before its arguments, by its callee (§6.1, §6.2, §6.4): a function value's type,
 * or for `x.f(…)` the receiver's and what `f` means on it, read once for the call
 * (calls.ts). A function named reads nothing first: its arguments choose it. A callee or receiver
 * is read in the call's scope, as an argument is, so the call's inference settles its type
 * arguments (§6.2, §8.1), settled first only where its open type can't answer what the call asks.
 */

import type { Diagnostic } from '../../../../../foundation/diagnostics/diagnostic.ts';
import { namesImplicitParameter } from '../../../../binder/entities/implicit-parameters.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import type { VariableEntity } from '../../../../binder/entities/variables.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import { calledMember, calledName } from '../../../../syntax/expressions/calls/readings.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { type Identifier, isMissingName } from '../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { WrittenArgument } from '../../../resolution/calls/resolve/index.ts';
import { candidatesOf } from '../../../resolution/choosing/members/keyed-indexes.ts';
import { callClash, valuedMember } from '../../../resolution/choosing/members/member-clashes.ts';
import type { NamedMembers } from '../../../resolution/choosing/members/member-meaning.ts';
import type { LookedUpReceiver } from '../../../resolution/choosing/members/receivers.ts';
import type { Type } from '../../../types/type/index.ts';
import { accessOwner } from '../../../types/written/names/named-types.ts';
import { implicitParameterMeant } from '../../closures/blocks.ts';
import { type CalledRead, readGetter, readKeyed } from '../access/getter-reads.ts';
import { readsThroughNamespace } from '../access/member-access.ts';
import { stops } from '../stopped-operations.ts';
import { readReceiver } from './method-receivers.ts';

/**
 * What `node` reads before its arguments, by its callee, read once here for the call: a function
 * value's type (a variable, plain or through a namespace, an expression other than a name, an
 * optional call's target, §6.4); for `x.f(…)` the receiver, what `f` means on it and the type of
 * the value its field holds or its getter gives, the getter read now as a field is (§5.2), unless
 * the receiver stops the call or `f` means two things, which the call reports; or nothing, for a
 * function named, in parentheses or not (`(P.make)()`): a missing name, a namespace's member, a
 * type's static function, a function or a variant.
 */
export function calleeRead(context: BodyContext, node: Call): CalleeRead {
  if (node.isOptional) {
    return { kind: 'value', type: context.chains.target(context, node) };
  }
  const callee = calledName(node);
  switch (callee.kind) {
    case 'Identifier':
      return namedRead(context, node, callee, calledEntity(context, callee));
    case 'MemberAccess': {
      const entity = context.entityOf(callee.member);
      if (
        entity !== undefined ||
        isMissingName(callee.member) ||
        readsThroughNamespace(context, callee) ||
        accessOwner(context, callee) !== undefined
      ) {
        return namedRead(context, node, callee, entity);
      }
      return calledMember(node) === undefined
        ? { kind: 'value', type: calledValue(context, callee, node) }
        : memberRead(context, node, callee);
    }
    default:
      return { kind: 'value', type: calledValue(context, callee, node) };
  }
}

/**
 * What the callee `name` is bound to: as a use of it is, so an `it` a block binds is that block's
 * parameter (§6.5), a variable whose value the call reads, chosen where the name is then checked.
 */
function calledEntity(context: BodyContext, name: Identifier): Entity | undefined {
  return namesImplicitParameter(name)
    ? implicitParameterMeant(context, name)
    : context.entityOf(name);
}

/**
 * The type of `callee`, an expression other than a name, read open in its call's scope, as an
 * argument is (§6.2, §8.1): `bag()([1])` gives `bag` its `T` as `op_call(bag(), [1])` does.
 */
function calledValue(context: BodyContext, callee: Expression, site: Call): Type {
  return callable(context, context.expression(callee), site);
}

/**
 * `type`, that of a value `site` calls, settled first (`Scopes.choosing`) where it can't be called
 * open: a function type's, rather than a head finding its `op_call`.
 */
function callable(context: BodyContext, type: Type, site: Call): Type {
  return context.scopes.choosing(type, site, (open) => open.kind === 'nominal');
}

/**
 * What `site` reads first of `callee`, a name bound to `entity`: a variable's value, else nothing.
 */
function namedRead(
  context: BodyContext,
  site: Call,
  callee: Identifier | MemberAccess,
  entity: Entity | undefined,
): CalleeRead {
  return entity?.kind === 'variable'
    ? { kind: 'value', type: calledValue(context, callee, site) }
    : { kind: 'named', callee, entity };
}

function memberRead(context: BodyContext, node: Call, access: MemberAccess): CalleeRead {
  const { receiver, argument, members } = readReceiver(context, node, access);
  const clash = callClash(access.member, receiver.type, members);
  const reading = { link: node, access, receiver: receiver.type, expected: undefined };
  const reads = stops(receiver.type) || clash !== undefined ? undefined : valuedMember(members);
  const type = calledMemberType(context, reading, members, reads);
  return {
    kind: 'member',
    access,
    type: type === undefined ? undefined : callable(context, type, node),
    receiver,
    argument,
    members,
    clash,
  };
}

/** What a call reads before its arguments, by its callee (`calleeRead`). */
export type CalleeRead = ValueRead | MemberRead | NamedRead;

/** A function value, whose type is read before the arguments. */
interface ValueRead {
  readonly kind: 'value';
  readonly type: Type;
}

/** What `x.f(…)` reads before its arguments: the receiver, what `f` means on it, and why two. */
export interface MemberRead {
  readonly kind: 'member';
  readonly access: MemberAccess;
  /** The type of the value `f` gives where it is a field, a getter or a keyed index. */
  readonly type: Type | undefined;
  /** What the receiver is looked up as (method-receivers.ts `readReceiver`). */
  readonly receiver: LookedUpReceiver;
  /** The receiver as the call's argument (method-receivers.ts `readReceiver`). */
  readonly argument: WrittenArgument;
  readonly members: NamedMembers;
  readonly clash: Diagnostic<AnchoredSpan> | undefined;
}

/** A function named, read by its arguments: `entity` is never a variable, read as a value. */
interface NamedRead {
  readonly kind: 'named';
  readonly callee: Identifier | MemberAccess;
  readonly entity: NamedEntity | undefined;
}

/** What a function named binds to: anything but a variable, whose value is read first. */
export type NamedEntity = Exclude<Entity, VariableEntity>;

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
