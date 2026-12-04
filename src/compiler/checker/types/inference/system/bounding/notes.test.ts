/**
 * A probe that fails leaves nothing behind (B124): rolling the store back past a mark undoes the
 * notes matching made beside the bounds as it undoes the bounds, whatever was made before the mark.
 * At a call, a union member tried and refused leaves no note: neither a `Never` to fall back to nor
 * a value of several members to report.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { reported } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import type { OpenKey, Type } from '../../../type/index.ts';
import { intType, stringType } from '../../../type/primitives.ts';
import { store, variable } from './bounds/bounds.test-kit.ts';
import type { BoundStore } from './bounds/index.ts';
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
        bounds.add(key, {
          role: 'lower',
          bound: { type, fresh: false, isAnonymousStruct: false, source: 'match', by: undefined },
        }),
  ),
  fc.tuple(anyVariable, anyType).map(
    ([key, type]): Change =>
      (bounds) =>
        bounds.add(key, { role: 'upper', bound: { type, source: 'match', by: undefined } }),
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

describe('a union member tried and refused at a call', () => {
  const pair = 'struct Pair<A, B> { a: A, b: B }\n';

  it('leaves no value of several members to report (no 5130)', () => {
    // `Pair<T, Int>` takes `"a" | "b"` for `T` before its `Int` refuses the `String`; only
    // `Pair<String, String>` takes the argument, which binds nothing, so `T` is found from nothing.
    const text = `${pair}fn pick<T in "a" | "b">(x: Pair<T, Int> | Pair<String, String>) -> Int: 1
fn f(p: Pair<"a" | "b", String>) -> Int: pick(p)`;
    expect(reported(text)).toEqual({
      codes: [checkerDiagnostics.cannotInfer.code],
      spanTexts: ['pick(p)'],
    });
  });
});
