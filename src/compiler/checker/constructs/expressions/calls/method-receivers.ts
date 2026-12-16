/**
 * A method call's receiver (§6.2), as the call reads it: what the member's name means on it, and
 * the argument it is given as. Its methods are found by that argument as the call matches it, so a
 * receiver and its plain call choose alike: `1.m()` beside `m(self: Int)` and `m(self: Int - 0)`
 * takes the second, as `m(1)` does (§4.3). One written of literals, a scalar or a tuple, is looked
 * up alike: a `self` by value sees its literals, and a `&self` its bases, finding the method its
 * receiver is no place for.
 */

import { isOptionallyChained } from '../../../../syntax/expressions/access/chains.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { Call } from '../../../../syntax/expressions/calls/index.ts';
import type { Expression } from '../../../../syntax/expressions/index.ts';
import { unparenthesized } from '../../../../syntax/expressions/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import type { Variants } from '../../../contexts/narrowing-facts.ts';
import type { WrittenArgument } from '../../../resolution/calls/resolve/index.ts';
import type { Candidate } from '../../../resolution/choosing/candidates.ts';
import {
  meansSomething,
  membersOfAccess,
  methodsNamed,
  type NamedMembers,
} from '../../../resolution/choosing/members/member-meaning.ts';
import type { LookedUpReceiver } from '../../../resolution/choosing/members/receivers.ts';
import { widened } from '../../../types/parts/widening.ts';
import type { Type } from '../../../types/type/index.ts';
import { tupleType } from '../../../types/type/tuples.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { writtenArgument } from './call-arguments.ts';

/**
 * The receiver of the method call `link`, `x` of `x.f(…)`: what it is looked up as (`receiver`),
 * the argument it is given to the call as and what `f` means on it, found by that argument as the
 * call matches it. One written of literals alone, never a link of a chain, is read open in the
 * call's scope, as an argument is, its literals settling as the `self` chosen says, and looked up
 * as a literal argument is matched, a `self` by value seeing its literals and `&self` the value
 * they build, so `1.m()` chooses as `m(1)` does. A struct literal is read open too, and looked up
 * and given as its type (`joinsItsCall`). Any other is read settled (`chains.target`), looked up and
 * given as it is.
 */
export function readReceiver(
  context: BodyContext,
  link: Call,
  access: MemberAccess,
): {
  readonly receiver: LookedUpReceiver;
  readonly argument: WrittenArgument;
  readonly members: NamedMembers;
} {
  const named = (lookedUp: LookedUpReceiver, variants?: Variants) =>
    membersOfAccess(context.checker, context.module, access, { ...lookedUp, variants });
  const asGiven = (type: Type) => {
    const argument = receiverArgument(context, access.target, type);
    return { receiver: { type, numeric: argument.numeric }, argument };
  };
  const continues = isOptionallyChained(link);
  if (!continues && joinsItsCall(access.target)) {
    const type = context.expression(access.target);
    return { ...asGiven(type), members: named({ type }) };
  }
  const literals = continues ? undefined : literalsWrittenAs(access.target);
  if (literals === undefined) {
    const target = context.chains.target(context, link);
    // A receiver its tests left some variants of its enum has their shared fields (proposal 19).
    const members = named({ type: target }, context.narrowing.variantsOf(access.target));
    // A variable narrowing narrowed is still its declared type's receiver where the narrowed one
    // names nothing (`self: &Box?`): passed whole, so nothing is known of it after (proposal 19).
    const stored = context.narrowing.narrowedFrom(access.target);
    const whole =
      stored === undefined || meansSomething(members) ? undefined : named({ type: stored });
    if (stored === undefined || whole === undefined || !meansSomething(whole)) {
      return { ...asGiven(target), members };
    }
    context.narrowing.passWhole(access.target);
    return { ...asGiven(stored), members: whole };
  }
  const argument = receiverArgument(context, access.target, context.expression(access.target));
  const { numeric, literal } = argument;
  const receiver =
    literals.kind === 'tuple'
      ? { type: widened(literals, 'built', context.checker.typeRules), writtenTuple: literals }
      : { type: argument.type ?? literals, numeric, literal };
  return { receiver, argument, members: named(receiver) };
}

/**
 * Whether `receiver`, a method's or `op_call`'s (§6.2), is read open in its call's scope, as an
 * argument is, rather than settled before the call: a struct literal, whose written name finds its
 * methods, so its type arguments wait for what the call's arguments and expected type give it.
 * Not any call: its result may be a bare variable with no head to find members by (tracker Q246).
 */
export function joinsItsCall(receiver: Expression): boolean {
  const bare = unparenthesized(receiver);
  return bare.kind === 'StructLiteral' || bare.kind === 'NewStructLiteral';
}

/**
 * The receiver `receiver` as an argument of type `given`: one written as a scalar literal as a
 * literal argument is, matched as its literal (§4.3); any other as its type.
 */
function receiverArgument(
  context: BodyContext,
  receiver: Expression,
  given: Type,
): WrittenArgument {
  return writtenLiteral(unparenthesized(receiver)) === undefined
    ? {
        node: receiver,
        passing: 'receiver',
        type: given,
        numeric: context.checker.producerOf(context.module, receiver, given).numeric,
      }
    : { ...writtenArgument(context, receiver, undefined), passing: 'receiver' };
}

/**
 * The type of `node` written of literals alone, each its literal type: `(1, "a")` is a `(1, "a")`;
 * undefined for anything else.
 */
function literalsWrittenAs(node: Expression): Type | undefined {
  const bare = unparenthesized(node);
  if (bare.kind !== 'Tuple') {
    return writtenLiteral(bare);
  }
  const elements = bare.elements.map(literalsWrittenAs);
  return elements.length > 0 && elements.every((element) => element !== undefined)
    ? tupleType(elements as readonly Type[])
    : undefined;
}

/**
 * The methods named `name` a receiver of `receiverType` and the other arguments `written` find
 * (§13.1), which a member's meaning leaves aside, with the receiver's type as they were looked up
 * by: where none is, a receiver whose type a local's uses still decide has it settled first, as a
 * choice made now at `site` (proposal 21, Rule 2), so a report names what it settled to.
 */
export function methodsFor(
  context: BodyContext,
  name: string,
  receiver: LookedUpReceiver,
  call: { readonly written: readonly WrittenArgument[]; readonly node: Call },
): { readonly methods: readonly Candidate[]; readonly receiving: Type } {
  const argumentTypes = call.written.map(({ type }) => type);
  const named = (receiving: Type) => {
    const { met, unmet } = methodsNamed(context.checker, context.module, name, {
      receiver: { ...receiver, type: receiving },
      argumentTypes,
    });
    return { methods: [...met, ...unmet], receiving };
  };
  const found = named(receiver.type);
  return found.methods.length === 0 && context.locals.holdsOpen(receiver.type)
    ? named(context.locals.settledNow(receiver.type, call.node))
    : found;
}
