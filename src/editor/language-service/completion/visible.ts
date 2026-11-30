/**
 * The names visible where the name being written starts (§7.1), every one or those a place keeps.
 *
 * The name's start is the cursor's (cursor.ts), which counts a name spelled as a keyword so far,
 * so `in‸` on the way to `index` sees the scope `index` would.
 */

import type { Entity } from '../../../compiler/binder/entities/index.ts';
import type { Candidate } from './candidate.ts';
import { type Cursor, writingStart } from './cursor.ts';

/** The names visible at `cursor`, those `keeps` alone when given. */
export function visibleNames(
  cursor: Cursor,
  keeps: (entity: Entity) => boolean = () => true,
): readonly Candidate[] {
  const { checker, module } = cursor;
  return [...checker.bindings.visibleAt(module, writingStart(cursor))].flatMap(
    ([named, entity]): Candidate[] =>
      keeps(entity) ? [{ name: named, subject: { kind: 'entity', entity } }] : [],
  );
}
