/**
 * A probe that fails leaves nothing behind (B124): rolling the store back past a mark undoes the
 * notes matching made beside the bounds as it undoes the bounds, whatever was made before the mark.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { OpenKey, Type } from '../type/index.ts';
import { intType, stringType } from '../type/primitives.ts';
import { store, variable } from './bounds.test-kit.ts';
import type { BoundStore } from './bounds.ts';
import { MatchNotes } from './notes.ts';

const variables = [variable('T'), variable('U'), variable('V')];
const anyVariable = fc.constantFrom(...variables);
const anyType = fc.constantFrom<Type>(intType, stringType);

/** One change a match may make to a store and its notes. */
type Change = (bounds: BoundStore, notes: MatchNotes) => void;

const anyChange: fc.Arbitrary<Change> = fc.oneof(
  fc.tuple(anyVariable, anyType).map(
    ([key, type]): Change =>
      (bounds) =>
        bounds.addLower(key, { type, fresh: false, isShape: false, advice: false, by: undefined }),
  ),
  fc.tuple(anyVariable, anyType).map(
    ([key, type]): Change =>
      (bounds) =>
        bounds.addUpper(key, { type, advice: false, by: undefined }),
  ),
  fc.tuple(anyVariable, anyVariable).map(
    ([lower, upper]): Change =>
      (bounds) =>
        bounds.relate(lower, upper),
  ),
  anyVariable.map(
    (key): Change =>
      (_, notes) =>
        notes.conflict(key),
  ),
  anyVariable.map(
    (key): Change =>
      (_, notes) =>
        notes.metNever(key),
  ),
  anyVariable.map(
    (key): Change =>
      (_, notes) =>
        notes.metError(key),
  ),
  fc.tuple(anyVariable, anyType).map(
    ([key, type]): Change =>
      (_, notes) =>
        notes.severalMembersGiven(key, type),
  ),
);

/** What can be read of `bounds` and `notes` for each variable. */
function stateOf(bounds: BoundStore, notes: MatchNotes): unknown {
  const read = (key: OpenKey) => ({
    bounds: bounds.of(key),
    related: bounds.relatedOf(key),
    conflict: notes.conflicts.has(key),
    several: notes.severalMembers.get(key),
    fallback: notes.fallbackOf(key),
  });
  return variables.map(read);
}

describe('notes on the undo log', () => {
  it('roll back with the bounds past a mark, whatever came before it', () => {
    fc.assert(
      fc.property(fc.array(anyChange), fc.array(anyChange), (before, probe) => {
        const bounds = store();
        const notes = new MatchNotes((undo) => bounds.logged(undo));
        for (const change of before) {
          change(bounds, notes);
        }
        const kept = stateOf(bounds, notes);
        const mark = bounds.mark();
        for (const change of probe) {
          change(bounds, notes);
        }
        bounds.rollback(mark);
        expect(stateOf(bounds, notes)).toEqual(kept);
      }),
    );
  });
});
