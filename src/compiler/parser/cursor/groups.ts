/**
 * Where a bracket group ends, for recovery skipping it whole (index.ts `skipGroup`). Inside the
 * group line breaks don't count, as in the group's own region, and skipping stops early at a
 * closer of an enclosing region; a group no closer matches ends where its region would
 * (../../syntax/tokens/lexical/brackets.ts). It loops rather than recursing, so no depth of nesting
 * can exhaust the stack.
 */

import type { Token, TokenKind } from '../../syntax/tokens/index.ts';
import { bracketClosers } from '../../syntax/tokens/lexical/brackets.ts';
import { bracketRegion, entered, type Region } from './regions.ts';

/** What skipping reads of the stream around the group, from the cursor. */
export interface GroupReading {
  readonly tokenAt: (index: number) => Token;
  /** Where the bracket opened at `opener` ends if no closer matches it. */
  readonly unclosedEnd: (opener: number) => number | undefined;
  /** Whether `kind` closes the region the group stands in, or one enclosing it. */
  readonly closesAny: (kind: TokenKind) => boolean;
  /** The region the group stands in. */
  readonly region: Region;
}

/**
 * The index past the group whose opener is at `opener`, or of what skipping stopped at: the end,
 * or a closer of a region enclosing the group.
 */
export function groupEnd(reading: GroupReading, opener: number): number {
  const pending: Region[] = [];
  let index = opener;
  do {
    const { kind } = reading.tokenAt(index);
    const closer = bracketClosers.get(kind);
    if (closer !== undefined) {
      const own = bracketRegion(index, closer, reading.unclosedEnd(index));
      pending.push(entered(own, pending.at(-1) ?? reading.region));
    } else if (pending.some((group) => group.closer === kind)) {
      pending.splice(pending.findLastIndex((group) => group.closer === kind));
    } else if (kind === 'end' || reading.closesAny(kind)) {
      return index;
    }
    index += 1;
    while (pending.length > 0 && isPastEnd(reading.tokenAt(index), pending.at(-1))) {
      pending.pop();
    }
  } while (pending.length > 0);
  return index;
}

/** Whether `token` stands at or past where a bracket no closer matches ends `region`. */
export function isPastEnd(token: Token, region: Region | undefined): boolean {
  return region?.until !== undefined && token.span.start >= region.until;
}
