/**
 * A function type's qualifiers (proposal 23, Rules 1 and 5): its kind and `Send` are type slots,
 * sets the slot's declared bound holds, `Fn`'s defaults where nothing writes them (`isFnDefault`),
 * and its text and key print the head's words for them (`modifiersOf`).
 *
 * A `Send` is the set of what tethers the function's values to their instance, within the
 * prelude's `Captures = Tethered | Disposing`: `Never` for `sendable`, `Tethered` for `inert`,
 * `Captures` for plain. Like kinds (code-kinds.ts), they are built from the prelude's declarations
 * (`sendType`), and recognized by their names, so the printer, which has no program, reads them
 * too. Any other set (a variable, `S | Tethered`, `Disposing` alone) is written `Fn<…>`.
 *
 * `simpleKind` and `defaultSendability` restate the defaults the prelude's `Fn` declares, which a
 * written `Fn<…>` takes as any declaration's; heads and `isFnDefault` read only them, and a test
 * holds them equal to the declaration (function-qualifiers.test.ts).
 */

import { wellKnown } from '../../../../../foundation/language/well-known/index.ts';
import {
  captureClasses,
  type Sendability,
} from '../../../../../foundation/language/well-known/marks.ts';
import type { Modifiers } from '../../../../syntax/tokens/words/modifiers.ts';
import { awaits, type FunctionQualifiers } from '../../../../syntax/tokens/words/qualifiers.ts';
import type { Checker } from '../../../check.ts';
import { type FunctionType, membersOf, type Type } from '../index.ts';
import { isPrimitive, neverType } from '../primitives.ts';
import type { TypeRules } from '../type-rules.ts';
import { hasPreludeName } from '../well-known.ts';
import { isSimpleKind, kindType, persistenceOf, simpleKind } from './code-kinds.ts';
import { awaitedOf } from './futures.ts';

/** `Fn`'s default `Send` (the banner): plain. */
const defaultSendability = 'plain' satisfies Sendability;

/** A sendable function's `Send`, which no program is needed to build: `Never`. */
export const sendableSend: Type = neverType;

/** The `Send` the head word `sendability` names. */
export function sendType(
  rules: Pick<TypeRules, 'wellKnownBareType'>,
  sendability: Sendability,
): Type {
  switch (sendability) {
    case 'sendable':
      return sendableSend;
    case 'inert':
      return rules.wellKnownBareType(wellKnown.tethered);
    default:
      return rules.wellKnownBareType(wellKnown.captures);
  }
}

/** The `Send` slot a head's `qualifiers` write: the set its word names, else `Fn`'s default. */
export function sendSlotOf(
  rules: Pick<TypeRules, 'wellKnownBareType'>,
  qualifiers: FunctionQualifiers,
): Type {
  return sendType(rules, qualifiers.send ?? defaultSendability);
}

/** Which head word's set the `Send` slot `send` is; undefined for any other set (the banner). */
export function sendabilityOf(send: Type): Sendability | undefined {
  if (isPrimitive(send, 'Never')) {
    return 'sendable';
  }
  if (hasPreludeName(send, wellKnown.tethered)) {
    return 'inert';
  }
  const members = membersOf(send);
  return members.length === captureClasses.length &&
    captureClasses.every((each) =>
      members.some((member) => hasPreludeName(member, wellKnown[each])),
    )
    ? 'plain'
    : undefined;
}

/** Whether `slot`, a function type's kind or `Send`, is `Fn`'s default there: simple, plain. */
export function isFnDefault(role: 'mark' | 'send', slot: Type): boolean {
  return role === 'mark' ? isSimpleKind(slot) : sendabilityOf(slot) === defaultSendability;
}

/**
 * The modifiers a head of `type` writes, which its text and key print: its sendability unless
 * plain, and its mark where it is one of the two kinds; a simple or variable mark, or a `Send` no
 * word names, writes none.
 */
export function modifiersOf({ send, mark }: FunctionType): Modifiers {
  const sendability = sendabilityOf(send);
  return {
    send: sendability === defaultSendability ? undefined : sendability,
    kind: persistenceOf(mark),
  };
}

/** The kind a head writes; undefined where it writes none. */
export function writtenKindOf(
  rules: Pick<TypeRules, 'wellKnownBareType'>,
  qualifiers: FunctionQualifiers,
): Type | undefined {
  return qualifiers.kind === undefined ? undefined : kindType(rules, qualifiers.kind);
}

/** The kind slot a head's `qualifiers` give a function type: the kind they write, else `Fn`'s default. */
export function kindSlotOf(
  rules: Pick<TypeRules, 'wellKnownBareType'>,
  qualifiers: FunctionQualifiers,
): Type {
  return writtenKindOf(rules, qualifiers) ?? simpleKind;
}

/**
 * What the body of a function of `qualifiers` whose call gives `given` produces: `given` itself,
 * or, for an async one, the value of the future it is.
 */
export function bodyValueOf(
  checker: Pick<Checker, 'wellKnownType'>,
  qualifiers: FunctionQualifiers,
  given: Type,
): Type {
  return awaits(qualifiers) ? (awaitedOf(checker, given)?.value ?? given) : given;
}
