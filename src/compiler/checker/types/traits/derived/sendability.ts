/**
 * What a value lets a function capturing it be (§6.4), and so which types are Sendable (§7.4) and
 * which are Inert, reaching no disposable at any depth (§8.4, §16): derived, never declared, save
 * that an extern type says which handle it is (§17.2). One fold over what a value holds
 * (properties/value-walk.ts) answers it once per type (`sendabilityOfValues`, kept by the checker),
 * and every reader takes that answer, the lifetime rule's relevance included, so none classifies
 * parts again.
 *
 * - A level is a `Send`, the set of what tethers a value to its instance (proposal 23, Rule 5;
 *   type/functions/function-qualifiers.ts), and a function of `Send` `S` may capture a value whose
 *   level is within `S`.
 * - A part's own level (`ownSendability`), apart from what it holds: a disposable's is `Captures`;
 *   a function's is its `Send`; a handle's whose identity stays in its instance or process is
 *   `Tethered` (§5.4, properties/handles.ts); a type known by its constraints is what they imply
 *   (../trait-implication.ts); anything else's is `Never`.
 * - A type's level is the union of its held parts': a struct, enum, tuple or extern value's by its
 *   parts (an extern value's type arguments, since it crosses as JSON), a sendable handle's by its
 *   type arguments. A recursive type is sendable unless something in its cycle isn't. A value of a
 *   meet is a value of each side, so its level is the sides' meet, and its relevance the least
 *   either's (proposal 21, Rule 6); a difference's are its `of`'s.
 * - A closure's `Send` is the union of its captures' (`capturedSend`), a captured `let` as the cell
 *   it lives in: a wrapper of a function of `S` beside an inert capture is `S | Tethered`.
 * - **Relevance** (static lifetimes, docs/work/done/static-lifetimes/design.md §5.1) is whether a
 *   value may reach a disposable, the most any part it holds says: a part inert itself says no; one
 *   known only per instantiation, a type parameter or a computed type its constraints don't make
 *   disposable, says it depends; any other says yes. A function whose `Send` is a variable says
 *   yes, whatever instantiations make it: conservative, as the rule is.
 *
 * Code is sendable only to another instance of the same program; whether a value can go to the host
 * is whether it has a codec (rules/boundary/json-forms.ts), which no function type has. A host type
 * a `dispose` makes disposable has one, yet isn't sendable: its values have an identity.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import type { CheckerContext, Relevance, ValueSendability } from '../../../contexts/context.ts';
import { meetOfAll, unionOf } from '../../algebra/index.ts';
import { isWithin } from '../../conditions/implication.ts';
import { isTethered } from '../../properties/handles.ts';
import { foldValue, heldView } from '../../properties/value-walk.ts';
import { isOpaque } from '../../type/computed/computed-types.ts';
import { sendableSend, sendType } from '../../type/functions/function-qualifiers.ts';
import type { Type } from '../../type/index.ts';
import { knownTraitsOf } from '../conditions/known.ts';
import { impliedSendability } from '../trait-implication.ts';
import { isDisposable } from './disposable.ts';

/** Whether values of `type` may leave an instance for another. */
export function isSendable(checker: CheckerContext, type: Type): boolean {
  return isCapturableBy(checker, type, sendableSend);
}

/**
 * Whether a function of `Send` `send` may capture values of `type`: no part it holds needs more.
 */
export function isCapturableBy(checker: CheckerContext, type: Type, send: Type): boolean {
  return letsCapture(checker, checker.sendabilityOf(type), send);
}

/** Whether values of `sendability` let a function of `Send` `send` capture them. */
export function letsCapture(
  checker: Pick<CheckerContext, 'typeRules'>,
  sendability: ValueSendability,
  send: Type,
): boolean {
  return isWithin(sendability.level, send, checker.typeRules);
}

/** The least `Send` of a function whose values capture values of `types` (the banner). */
export function capturedSend(checker: CheckerContext, types: readonly Type[]): Type {
  return unionOf(
    types.map((type) => checker.sendabilityOf(type).level),
    checker.typeRules,
  );
}

/** Whether values of `type` may reach a disposable, at any depth. */
export function relevanceOf(checker: CheckerContext, type: Type): Relevance {
  return checker.sendabilityOf(type).relevance;
}

const relevanceOrder: Readonly<Record<Relevance, number>> = { no: 0, depends: 1, yes: 2 };

/** Whether `first` says less than `second`. */
export function lessRelevant(first: Relevance, second: Relevance): boolean {
  return relevanceOrder[first] < relevanceOrder[second];
}

/** The more of two relevances. */
export function moreRelevant(first: Relevance, second: Relevance): Relevance {
  return lessRelevant(first, second) ? second : first;
}

/** The less of two relevances. */
function lessOf(first: Relevance, second: Relevance): Relevance {
  return lessRelevant(first, second) ? first : second;
}

/** What a part held nowhere says: the least level, reaching nothing. */
const holdsNothing: ValueSendability = { level: sendableSend, relevance: 'no' };

/**
 * What values of `type` let a capturing function be, and whether they reach a disposable, folded
 * over every part they hold (the banner), each part `takenAsNothing` takes as holding nothing; the
 * checker keeps it per type (`sendabilityOf`), taking no part so.
 */
export function sendabilityOfValues(
  checker: CheckerContext,
  type: Type,
  takenAsNothing: (part: Type) => boolean = () => false,
): ValueSendability {
  return foldValue<ValueSendability>(heldView(checker), type, {
    again: () => holdsNothing,
    own: (part) =>
      takenAsNothing(part)
        ? holdsNothing
        : { level: ownSendability(checker, part), relevance: ownRelevance(checker, part) },
    join: (first, second) => ({
      level: unionOf([first.level, second.level], checker.typeRules),
      relevance: moreRelevant(first.relevance, second.relevance),
    }),
    meet: (sides) => ({
      level: meetOfAll(
        sides.map(({ level }) => level),
        checker.typeRules,
      ),
      relevance: sides.map(({ relevance }) => relevance).reduce(lessOf, 'yes'),
    }),
    settled: ({ level, relevance }) =>
      relevance === 'yes' &&
      isWithin(sendType(checker.typeRules, 'plain'), level, checker.typeRules),
  });
}

/** What `part` itself says of reaching a disposable, apart from what it holds (the banner). */
export function ownRelevance(checker: CheckerContext, part: Type): Relevance {
  if (
    isWithin(ownSendability(checker, part), sendType(checker.typeRules, 'inert'), checker.typeRules)
  ) {
    return 'no';
  }
  return isOpaque(part) && !isDisposable(checker, part) ? 'depends' : 'yes';
}

/** A part whose constraints say what a value of it lets a capturing function be. */
const constrainedSendability = (checker: CheckerContext, part: Type): Type =>
  impliedSendability(checker, knownTraitsOf(checker, part));

/** `level`, but `Captures` for a part disposable itself. */
const unlessDisposable =
  <P extends Type>(level: (checker: CheckerContext, part: P) => Type) =>
  (checker: CheckerContext, part: P): Type =>
    isDisposable(checker, part) ? sendType(checker.typeRules, 'plain') : level(checker, part);

/** A part a function capturing it may be sendable for, whatever it holds. */
const alwaysSendable = (): Type => sendableSend;

/**
 * The least `Send` a value of each kind of part lets a function capturing it be (`ownSendability`).
 */
const ownSendabilities: Handlers<CheckerContext, Type, [], Type> = {
  function: (_, part) => part.send,
  parameter: unlessDisposable(constrainedSendability),
  variable: unlessDisposable(constrainedSendability),
  associated: unlessDisposable(constrainedSendability),
  field: unlessDisposable(constrainedSendability),
  any: unlessDisposable(constrainedSendability),
  match: constrainedSendability,
  nominal: unlessDisposable((checker, part) =>
    isTethered(part.entity.declaration) ? sendType(checker.typeRules, 'inert') : sendableSend,
  ),
  primitive: alwaysSendable,
  literal: alwaysSendable,
  anonymous: alwaysSendable,
  tuple: alwaysSendable,
  union: alwaysSendable,
  // A meet's and a difference's values are their sides' (the banner), which say all there is.
  meet: alwaysSendable,
  difference: alwaysSendable,
  keys: alwaysSendable,
  mapped: alwaysSendable,
  recursive: alwaysSendable,
  error: alwaysSendable,
};

/** The least `Send` a value of `part` lets a function capturing it be, apart from what it holds. */
function ownSendability(checker: CheckerContext, part: Type): Type {
  return handlerOf(ownSendabilities, part)(checker, part);
}
