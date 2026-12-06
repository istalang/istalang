/**
 * A function type's qualifiers (proposal 8, Rule 4): its mark and sendability are type slots, each
 * a type within `Persistence` or a `Sendability` member, or a variable, `Fn`'s defaults where nothing writes them
 * (`fnDefaults`), and its text and key print the head's words for them (`modifiersOf`).
 *
 * `fnDefaults` restates the defaults the prelude's `Fn` declares, which a written `Fn<…>` takes as
 * any declaration's: the printer and function types sit beneath the program that declaration is
 * read from, so a test holds the two equal (function-qualifiers.test.ts).
 */

import {
  type Sendability,
  sendabilities,
} from '../../../../../foundation/language/well-known/marks.ts';
import type { Modifiers } from '../../../../syntax/tokens/words/modifiers.ts';
import type { FunctionQualifiers } from '../../../../syntax/tokens/words/qualifiers.ts';
import type { Checker } from '../../../check.ts';
import type { FunctionType, Type } from '../index.ts';
import { sendType } from '../mark-orders.ts';
import { kindType, persistenceOf, simpleKind } from './code-kinds.ts';

export const plainSend: Type = sendType('plain');

export const inertSend: Type = sendType('inert');

export const sendableSend: Type = sendType('sendable');

/** The kind and `Send` slots of a function type nothing writes them of: simple and plain. */
export const fnDefaults: Pick<FunctionType, 'mark' | 'send'> = {
  mark: simpleKind,
  send: plainSend,
};

/** The `Send` slot a head's `qualifiers` write: the member they name, else `Fn`'s default. */
export function sendSlotOf(qualifiers: FunctionQualifiers): Type {
  return qualifiers.send === undefined ? fnDefaults.send : sendType(qualifiers.send);
}

/** Which sendability the `Send` slot `send` holds; undefined for a variable. */
function sendabilityOf(send: Type): Sendability | undefined {
  return sendabilities.find((each) => send.kind === 'literal' && send.value === each);
}

/** Whether values of the function type `type` capture only sendable values (§6.4). */
export function isSendableFunction(type: FunctionType): boolean {
  return sendabilityOf(type.send) === 'sendable';
}

/**
 * The modifiers a head of `type` writes, which its text and key print: its sendability unless
 * plain, and its mark where it is one of the two kinds; a simple or variable mark, or a variable
 * `Send`, writes none.
 */
export function modifiersOf({ send, mark }: FunctionType): Modifiers {
  const sendability = sendabilityOf(send);
  return {
    send: sendability === 'plain' ? undefined : sendability,
    kind: persistenceOf(mark),
  };
}

/** The kind a head writes; undefined where it writes none. */
export function writtenKindOf(
  checker: Pick<Checker, 'wellKnownType'>,
  qualifiers: FunctionQualifiers,
): Type | undefined {
  return qualifiers.kind === undefined ? undefined : kindType(checker, qualifiers.kind);
}

/** The kind slot a head's `qualifiers` give a function type: the kind they write, else `Fn`'s default. */
export function kindSlotOf(
  checker: Pick<Checker, 'wellKnownType'>,
  qualifiers: FunctionQualifiers,
): Type {
  return writtenKindOf(checker, qualifiers) ?? fnDefaults.mark;
}
