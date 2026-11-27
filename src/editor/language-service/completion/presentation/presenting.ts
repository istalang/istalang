/**
 * What every subject's presenter works from and says (present.ts): the request, read once, and
 * an item's own part of the list, before the list ranks it.
 */

import type { Type } from '../../../../compiler/checker/types/type/index.ts';
import type { TokenKind } from '../../../../compiler/syntax/tokens/index.ts';
import { codeTokensOf } from '../../reading/tokens.ts';
import type { Cursor } from '../cursor.ts';
import { expectedTypeAt } from '../expected.ts';
import type { Place, PlaceKind } from '../place.ts';
import type { Completion, RankGroup } from './item.ts';

/** A request as presenters read it. */
export interface Presenting {
  readonly cursor: Cursor;
  readonly place: Place;
  /** Whether the place writes a value or a pattern, which a call or a struct's braces may open. */
  readonly writesValue: boolean;
  /**
   * The kind of the token after the name being written on its line, which may open its call or
   * braces.
   */
  readonly follows: TokenKind | undefined;
  /** The type expected of what is written at the place (../expected.ts). */
  readonly expected: Type | undefined;
}

/** What a presenter says of one item: everything but its name and its place in the list. */
export interface Shown extends Omit<Completion, 'name' | 'rank' | 'preselect'> {
  /** Where a name a scope offers comes from. */
  readonly group?: RankGroup;
  /** Its order within its group; absent counts as 0. */
  readonly priority?: number;
  /** Its place among kin its declaration orders (`Rank.order`). */
  readonly order?: number;
  /**
   * The types of the values accepting it writes: a variable's, a call's result, a variant's enum.
   */
  readonly gives?: readonly Type[];
}

const valuePlaces: ReadonlySet<PlaceKind> = new Set<PlaceKind>([
  'grammar',
  'callArgument',
  'member',
  'literalField',
  'pattern',
  'annotation',
]);

/** The request at `cursor` in `place`, as presenters read it. */
export function presentingAt(cursor: Cursor, place: Place): Presenting {
  const end = cursor.name?.span.end ?? cursor.offset;
  const next = codeTokensOf(cursor.tree).find(({ span }) => span.start >= end);
  const onLine =
    next !== undefined && !cursor.tree.source.text.slice(end, next.span.start).includes('\n');
  return {
    cursor,
    place,
    writesValue: valuePlaces.has(place.kind),
    follows: onLine ? next.kind : undefined,
    expected: expectedTypeAt(cursor, place),
  };
}

/**
 * Whether a value of `found` fits the type expected at the place. An erroneous type fits nothing,
 * and `Never`, which fits everywhere, tells nothing about where it belongs.
 */
export function fitsExpected({ cursor, expected }: Presenting, found: Type): boolean {
  return (
    expected !== undefined &&
    expected.kind !== 'error' &&
    found.kind !== 'error' &&
    !(found.kind === 'primitive' && found.name === 'Never') &&
    cursor.checker.fitOf(found, expected) !== undefined
  );
}

/** An item's documentation, where the docstring is there. */
export function documented(doc: string | undefined): Pick<Shown, 'documentation'> {
  return doc === undefined ? {} : { documentation: doc };
}
