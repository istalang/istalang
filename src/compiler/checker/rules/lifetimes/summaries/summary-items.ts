/**
 * The items a summary lists (summary.ts, design.md §5.3): the effects, result relations,
 * requirements, cycles and conversions a call applies, the openings, writes and invocations the
 * `nodes` grain sums up (proposal 25B, rule 5), and each one's identity. Each key is equal
 * exactly for items a summary tells alike, its types by spelling (a result taken over keeps every
 * node its types name), so a summary dedupes and orders its lists by them and the analysis
 * collecting a body's items dedupes by them too: one identity per item.
 */

import type { Conversion } from '../../../types/fitting/any-conversions.ts';
import { typeKeys } from '../../../types/identity/type-keys/index.ts';
import type { ArgumentTaking } from '../../../types/type/functions/argument-taking.ts';
import type { Type } from '../../../types/type/index.ts';
import { exactInputKey, type Input, type InvokedInput } from '../input.ts';

/**
 * A call making `from` reach `to`, or only what `to` reaches (`inside`); where it lands in `from`:
 * in its value, held directly as a field or a whole replacement holds it, or behind it, as an
 * unbounded value holds its items and a handle its state (`Landing`); and whether the callee
 * relates them by types alone, as code nobody sees in it may (`byTypes`,
 * ../analysis/state/reach-state/via.ts), which only handles' state can come to hold by.
 */
export interface Effect {
  readonly from: Input;
  readonly to: Input;
  readonly inside: boolean;
  readonly lands: Landing;
  readonly byTypes: boolean;
}

/** Where an effect's value lands in its holder (`Effect`). */
type Landing = 'in' | 'behind';

/**
 * How a call's result relates to one of its inputs: holds what it holds (`aliases`), reaches it,
 * is reached by it, shares with it, or was moved out of it (`movedFrom`, proposal 25B, rule 5): read
 * out of the input and removed from it with no wait between, so the input no longer holds it,
 * while what the caller took of it before the call still shares with it.
 */
export interface ResultRelation {
  readonly input: Input;
  readonly relation: 'reaches' | 'reachedBy' | 'aliases' | 'shares' | 'movedFrom';
  /**
   * Whether the value reached was read out of state: behind a handle the input is or holds, at any
   * depth, which a caller holding the result holds beside that state (proposal 25B, rule 2). An
   * input's type can't say it: a struct of a handle and an array gives its array's items too.
   */
  readonly ofState?: true;
}

/**
 * An unbounded node of type `type` a call may make writable (proposal 25B, rule 1), held or reached
 * by `input`: written into, passed by `&` or to a `mut` parameter.
 */
export interface Opening {
  readonly input: Input;
  readonly type: Type;
}

/**
 * A handle of type `type`, held or reached by `input`, whose state a call may write. One whose input
 * is rooted at no parameter is an ambient write.
 */
export interface Write {
  readonly input: Input;
  readonly type: Type;
}

/**
 * The place a `&` parameter, `place`, refers to, lent through an element or a handle to a call of
 * the function input `call` (proposal 25B, rule 7): by the function itself, or by a callee it passes
 * both to. Its caller, knowing the function passed, checks that function against the place.
 */
export interface LentToCall {
  readonly place: Input;
  readonly call: Input;
}

/**
 * The calls a function makes of its function input `of`, a function parameter or a witness, each
 * argument related to its inputs as `arguments` says: what a caller knowing the function passed,
 * or the witness its instantiation gives, substitutes at each call (proposal 25B, rule 5).
 */
export interface Invocation {
  readonly of: InvokedInput;
  readonly arguments: readonly InvokedArgument[];
  /** What a call of it gives, as the function calls it: the type of its invocation input. */
  readonly result: Type;
}

/**
 * A pair that must not hold when the function is called: `value` may not reach or be what
 * `holder` holds (`reach`), or the two may share nothing (`share`). Why it must not (`origin`)
 * says how a call breaking it is reported.
 */
export interface Requirement {
  readonly kind: 'reach' | 'share';
  /**
   * What the body does that the pair would break: writes `value` behind `holder` (`write`), or
   * relies on their separation where code it runs unseen reaches one (`separation`,
   * unseen/index.ts).
   */
  readonly origin: 'write' | 'separation';
  readonly holder: Input;
  readonly value: Input;
  readonly holderType: Type;
  /**
   * The type of what is written, which may be narrower than `value`'s: a pair its types can't
   * close is no cycle. Undefined where it has no recorded type: any value.
   */
  readonly valueType: Type | undefined;
  /**
   * Where the write lands when `holder` is a parameter taken by `&`: in the caller's place itself
   * (`r = v`, `xs.push(v)`), or behind a handle the value there holds (`r->next = v`). Any other
   * holder is a value whose handles the write lands behind.
   */
  readonly lands: 'place' | 'behind';
}

/**
 * A cycle a function's writes close whatever values its inputs are, for each instantiation to
 * decide (design.md §5.3): one only where a value of a type of `through` may reach or be a
 * `holder` (`reach`), or share with one (`share`), and a value of each of `sources`, what the
 * value written came from, may too; holding a disposable where `deciding` may reach one.
 */
export interface TypedCycle {
  readonly holder: Type;
  readonly through: readonly Type[];
  readonly sources: readonly Type[];
  readonly kind: Requirement['kind'];
  readonly deciding: Type;
}

/** `cycle`, each of its types mapped by `map`. */
export function mappedCycle(cycle: TypedCycle, map: (type: Type) => Type): TypedCycle {
  return {
    holder: map(cycle.holder),
    through: cycle.through.map(map),
    sources: cycle.sources.map(map),
    kind: cycle.kind,
    deciding: map(cycle.deciding),
  };
}

const spelled = typeKeys.spelledKey;

/** The identity of an effect. */
export const effectKey = (effect: Effect) =>
  `${exactInputKey(effect.from)} ${exactInputKey(effect.to)} ${effect.inside} ${effect.lands} ${effect.byTypes}`;
/** The identity of a result's relation to an input. */
export const relationKey = (relation: ResultRelation) =>
  `${exactInputKey(relation.input)} ${relation.relation}${relation.ofState ? ' ofState' : ''}`;
/** What two requirements alike but for the type of what is written share. */
export const requirementPlaceKey = (requirement: Requirement) =>
  [
    requirement.kind,
    requirement.origin,
    requirement.lands,
    exactInputKey(requirement.holder),
    exactInputKey(requirement.value),
    spelled(requirement.holderType),
  ].join(' ');
/** The identity of a requirement. */
export const requirementKey = (requirement: Requirement) =>
  `${requirementPlaceKey(requirement)} ${requirement.valueType === undefined ? '' : spelled(requirement.valueType)}`;
/** The identity of a cycle an instantiation decides. */
export const cycleKey = (cycle: TypedCycle) =>
  [cycle.kind, spelled(cycle.holder), spelled(cycle.deciding)]
    .concat(cycle.through.map(spelled), '|', cycle.sources.map(spelled))
    .join(' ');
/** The identity of an opening or a write. */
export const nodeItemKey = (item: Opening | Write) =>
  `${exactInputKey(item.input)} ${spelled(item.type)}`;
/** The identity of a place lent to a call. */
export const lentToCallKey = ({ place, call }: LentToCall) =>
  `${exactInputKey(place)} ${exactInputKey(call)}`;
/** The identity of a conversion an instantiation names witnesses for. */
export const conversionKey = (conversion: Conversion) =>
  `${spelled(conversion.to)} ${spelled(conversion.member)}`;

/**
 * A value a call gives, its result or what a future it gives settles with: how it relates to each
 * of the call's inputs, what any watching handle may give among them, and whether its parts may
 * reach each other (a tuple of a handle and what it holds). `parts`, by key (`Nodes.partKey`: `#1`,
 * `.left`), says how each part relates, where whatever the call does gives a value made of those
 * parts apart (proposal 25B, S1); the whole's relations hold what each part's do. `items`, at the
 * `nodes` grain, says how what the value holds behind its node relates (an array's items), where
 * that is more than the whole's relations say: an input's state holding them while the whole only
 * shares with it.
 */
export interface GivenValue {
  readonly relations: readonly ResultRelation[];
  readonly reachesItself: boolean;
  readonly parts?: ReadonlyMap<string, GivenValue>;
  readonly items?: GivenValue;
}

/**
 * An argument of a function input's calls: how it relates to the inputs, and how the input takes
 * it, by its type's parameters (`undefined` where no parameter says): what the unseen code standing
 * for it may keep (calls/unseen-given.ts), a claim callers trust (§6.1, §6.4).
 */
export interface InvokedArgument extends GivenValue {
  readonly taking: ArgumentTaking;
}

/** A value related to no input: a call's fresh, or one that gives nothing a disposable. */
export const unrelatedValue: GivenValue = { relations: [], reachesItself: false };
