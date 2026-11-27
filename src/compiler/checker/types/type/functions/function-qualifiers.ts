/**
 * A function type's qualifiers (proposal 8, Rule 4): its mark and sendability are type slots, each
 * a `Mark` or `Sendability` member or a variable, `"simple"` and `"plain"` where its head writes
 * none (`sendOf`), and its text and key print the head's words for them (`modifiersOf`).
 */

import {
  type Sendability,
  sendabilities,
} from '../../../../../foundation/language/well-known/marks.ts';
import type { Modifiers } from '../../../../syntax/tokens/words/modifiers.ts';
import type { FunctionQualifiers } from '../../../../syntax/tokens/words/qualifiers.ts';
import type { FunctionType, Type } from '../index.ts';
import { persistenceOf, sendType } from '../mark-orders.ts';

export const plainSend: Type = sendType('plain');

export const inertSend: Type = sendType('inert');

export const sendableSend: Type = sendType('sendable');

/** The `Send` slot a head's `qualifiers` write: the member they name, or `plain` for none. */
export function sendOf(qualifiers: FunctionQualifiers): Type {
  return qualifiers.send === undefined ? plainSend : sendType(qualifiers.send);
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
