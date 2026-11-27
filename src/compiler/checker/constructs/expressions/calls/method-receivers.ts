/**
 * A method call's receiver (§6.2), as the call reads it: what the member's name means on it, and
 * the argument it is given as. A receiver is read before what takes it is chosen, so one written of
 * literals alone is the one place a literal is read by how it is written (§4.3, B182's interim,
 * nowhere else): it is read open in the call's scope, its literals settling as the `self` chosen
 * says, as an argument's do, and looked up as its literals' bases, then as its literals where those
 * find nothing, so `1` finds a `self: Int - 0` alone. Where its bases find a member, only those
 * compete, so `1.m()` beside `m(self: Int)` and `m(self: Int - 0)` takes the first while `m(1)`
 * takes the second.
 */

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
import type { TypedProducer } from '../../../types/fitting/producer.ts';
import { widened } from '../../../types/parts/widening.ts';
import type { Type } from '../../../types/type/index.ts';
import { tupleType } from '../../../types/type/tuples.ts';
import { writtenLiteral } from '../../../types/written/written-literals.ts';
import { writtenArgument } from './call-arguments.ts';

/**
 * The receiver of the method call `link`, `x` of `x.f(…)`: the type it is looked up as (`receiver`),
 * the type it is given to the call as (`given`) and what `f` means on it. One written of literals
 * alone, never a link of a chain, is read open in the call's scope, as an argument is, its literals
 * settling as the `self` chosen says; it is looked up as its literals' bases, and as its literals
 * where those mean nothing by `f`, so `1` finds a `self: Int - 0`. Any other is read settled
 * (`chains.target`), looked up and given as it is.
 */
export function readReceiver(
  context: BodyContext,
  link: Call,
  access: MemberAccess,
): { readonly receiver: Type; readonly given: Type; readonly members: NamedMembers } {
  const named = (type: Type, variants?: Variants) =>
    membersOfAccess(context.checker, context.module, access, { type, variants });
  const literals = context.chains.continues(link) ? undefined : literalsWrittenAs(access.target);
  if (literals === undefined) {
    const target = context.chains.target(context, link);
    // A receiver its tests left some variants of its enum has their shared fields (proposal 19).
    const members = named(target, context.narrowing.variantsOf(access.target));
    // A variable narrowing narrowed is still its declared type's receiver where the narrowed one
    // names nothing (`self: &Box?`): passed whole, so nothing is known of it after (proposal 19).
    const stored = context.narrowing.narrowedFrom(access.target);
    const whole = stored === undefined || meansSomething(members) ? undefined : named(stored);
    if (stored === undefined || whole === undefined || !meansSomething(whole)) {
      return { receiver: target, given: target, members };
    }
    context.narrowing.passWhole(access.target);
    return { receiver: stored, given: stored, members: whole };
  }
  const given = context.expression(access.target);
  const bases = widened(literals, 'built', context.checker.typeRules);
  const members = named(bases);
  if (meansSomething(members)) {
    return { receiver: bases, given, members };
  }
  const literalMembers = named(literals);
  return meansSomething(literalMembers)
    ? { receiver: literals, given, members: literalMembers }
    : { receiver: bases, given, members };
}

/**
 * The receiver `receiver` as an argument of type `given`: one written as a scalar literal as a
 * literal argument is, matched as its literal (§4.3); any other as its type.
 */
export function receiverArgument(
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
 * undefined for anything else. B182's interim reads a receiver so; nothing else does (§4.3).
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
  receiver: TypedProducer,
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
