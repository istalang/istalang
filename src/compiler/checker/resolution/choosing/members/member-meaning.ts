/**
 * What a member's name means through a receiver (§5.2, §6.2): one answer for a read (`x.f`), a call
 * (`x.f(…)`) and what tools list (lookup/members.ts). The functions are those ../candidates.ts
 * finds through the receiver, a call on a union through a trait only where the union meets it
 * (applying/trait-calls.ts), each kept where its `self` takes the receiver: with the type
 * parameters that decides meeting their constraints (`met`), or not (`unmet`), which a use finding
 * nothing else reports as their call would (receivers.ts `selfTaking`). Beside them, the keyed
 * indexes taking the receiver (keyed-indexes.ts), which serve the names their keys are (§10.2). A
 * read or a call looks up one name, a listing every one, from the same sources. A receiver of an
 * enum its tests left some variants alone has the fields all of those have, with one type (proposal
 * 19, Rule 3).
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { MemberAccess } from '../../../../syntax/expressions/access/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { Variants } from '../../../contexts/narrowing-facts.ts';
import { type FoundField, variantFieldOf } from '../../../surface/fields/checked-field.ts';
import { fieldOf } from '../../../types/traits/fields/field-reads.ts';
import type { Type } from '../../../types/type/index.ts';
import { metThroughTraits } from '../../applying/trait-calls.ts';
import {
  type Candidate,
  receiverCandidates,
  receiverMembers,
  topLevelCandidates,
} from '../candidates.ts';
import { type KeyedIndex, keyedIndexes, servesName } from './keyed-indexes.ts';
import { type LookedUpReceiver, selfTaking } from './receivers.ts';

/** The functions taking a receiver as `self`, by whether their constraints hold for it. */
export interface Taking {
  readonly met: readonly Candidate[];
  readonly unmet: readonly Candidate[];
}

/**
 * The methods, called `x.f(…)`, and the getters, read `x.f`, taking a receiver as `self`, and the
 * keyed indexes, read `x.k` for a key `k` (§10.2).
 */
export interface TakingMembers {
  readonly methods: Taking;
  readonly getters: Taking;
  readonly keyed: readonly KeyedIndex[];
}

/**
 * A receiver as a member's name is looked up on it: its type, as a producer, and the variants of an
 * enum its tests left it, whose shared fields it has where its type is that enum itself, and no
 * other (`fieldsSharedBy` finds no variant of a union): this is where Rule 3's "a value whose type
 * is the enum alone" holds, after a `?.` has unwrapped its receiver.
 */
export interface Receiver extends LookedUpReceiver {
  readonly variants?: Variants | undefined;
}

/**
 * What `x.name` may mean on a receiver: its field of the name, its methods and getters, and the
 * keyed indexes taking the name as a key.
 */
export interface NamedMembers extends TakingMembers {
  readonly field: FoundField | undefined;
}

/** Whether `members` holds anything a name may mean on a receiver. */
export function meansSomething({ field, methods, getters, keyed }: NamedMembers): boolean {
  return (
    field !== undefined ||
    [methods, getters].some(({ met, unmet }) => met.length + unmet.length > 0) ||
    keyed.length > 0
  );
}

/**
 * What `access`, `x.name` written in `module`, may mean on its target read as `type`, holding one
 * of `variants` where tests left it those: what a method call's receiver looks its member up by
 * (§6.2).
 */
export function membersOfAccess(
  checker: CheckerContext,
  module: ModuleId,
  access: MemberAccess,
  { type, variants, literal, scope }: Omit<Receiver, 'numeric'>,
): NamedMembers {
  const producer = checker.producerOf(module, access.target, type);
  const receiver = { ...producer, literal, scope, variants };
  return membersNamed(checker, module, access.member.text, receiver);
}

/** What `x.name` may mean on `receiver`, written in `module`. */
export function membersNamed(
  checker: CheckerContext,
  module: ModuleId,
  name: string,
  receiver: Receiver,
): NamedMembers {
  const { type, variants } = receiver;
  return {
    field:
      variants === undefined
        ? fieldOf(checker, type, name)
        : variantFieldOf(checker, type, { variants, name }),
    ...calledTaking(checker, topLevelCandidates(checker, module, name, [receiver.type]), receiver),
    keyed: keyedIndexes(checker, module, receiver.type).filter((each) =>
      servesName(checker, each, name),
    ),
  };
}

/**
 * Argument-dependent lookup uses the arguments’ static types (§13.1). Only fitting the receiver
 * to `self` also needs the numeric value it can construct (§3.4).
 */
export function methodsNamed(
  checker: CheckerContext,
  module: ModuleId,
  name: string,
  {
    receiver,
    argumentTypes,
  }: {
    readonly receiver: LookedUpReceiver;
    readonly argumentTypes: readonly (Type | undefined)[];
  },
): Taking {
  const candidates = topLevelCandidates(checker, module, name, [receiver.type, ...argumentTypes]);
  return calledTaking(checker, candidates, receiver).methods;
}

/**
 * The methods and the getters among `candidates`, wherever they were found, taking a receiver of
 * type `receiver`.
 */
export function membersAmong(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  receiver: LookedUpReceiver,
): Omit<TakingMembers, 'keyed'> {
  return calledTaking(checker, candidates, receiver);
}

/** Every method and getter of `receiver` seen from `module`, whatever its name. */
export function everyMember(
  checker: CheckerContext,
  module: ModuleId,
  receiver: LookedUpReceiver,
): TakingMembers {
  return {
    ...calledTaking(checker, receiverCandidates(checker, module, receiver.type), receiver),
    keyed: keyedIndexes(checker, module, receiver.type),
  };
}

/** The methods and getters among `candidates` taking a receiver of type `receiver`. */
function calledTaking(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  receiver: LookedUpReceiver,
): Omit<TakingMembers, 'keyed'> {
  const { methods, getters } = receiverMembers(metThroughTraits(checker, candidates));
  return {
    methods: taking(checker, methods, receiver),
    getters: taking(checker, getters, receiver),
  };
}

function taking(
  checker: CheckerContext,
  candidates: readonly Candidate[],
  receiver: LookedUpReceiver,
): Taking {
  const byTaking = Map.groupBy(
    candidates,
    (candidate) => selfTaking(checker, candidate, receiver) ?? 'none',
  );
  return { met: byTaking.get('met') ?? [], unmet: byTaking.get('unmet') ?? [] };
}
