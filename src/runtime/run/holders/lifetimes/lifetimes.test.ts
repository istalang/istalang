/**
 * Disposal ends what it disposes for good (§16), but for the handles the run gives out again: a
 * call's (`_Call`) and a weak reference, whose last holder letting go ends nothing. Every heap value
 * is counted (proposal 25B, rule 3): a node just built is held by none, a native's result is adopted
 * by what holds it already, a pinned node never changes in place, and a write copies a node only
 * where another holder holds it, or always where a test says every write copies.
 */

import { describe, expect, it } from 'vitest';
import type { TypeReference } from '../../../../definition/tables/types.ts';
import { arrayValue, holdersOf, tupleValue } from '../../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../../definition/values/equality.ts';
import type { CompositeValue, Value } from '../../../../definition/values/values.ts';
import { Instance } from '../../instances/instances.ts';
import { Cell } from '../../objects/cell.ts';
import { Execution } from '../../objects/execution.ts';
import type { RunObject } from '../../objects/run-object.ts';
import { WeakReference } from '../../objects/weak-reference.ts';
import { Lifetimes, type Writes } from './index.ts';

/** `object` held, let go of and held again, under lifetimes disposing nothing of its own. */
function heldAgain(object: RunObject): RunObject {
  const lifetimes = new Lifetimes(() => [], [], valueSemanticsOf([]));
  lifetimes.hold(object);
  lifetimes.letGo(object);
  lifetimes.hold(object);
  return object;
}

describe('an object losing its last holder', () => {
  it('is disposed for good, held by nothing after', () => {
    expect(heldAgain(new Cell(1, null, false))).toMatchObject({ disposed: true, count: 0 });
  });

  it.each([
    ['a call', () => new Execution(1, 2, new Instance('i', true))],
    ['a weak reference', () => new WeakReference(1, new Cell(2, null, false))],
  ])("is, as %s's handle, held again as the run gives it out again", (_, made) => {
    expect(heldAgain(made())).toMatchObject({ disposed: false, count: 1 });
  });
});

/** Lifetimes over no types, disposing nothing of their own, writing as `writes` says. */
function lifetimesWriting(writes?: Writes): Lifetimes {
  return new Lifetimes(() => [], [], valueSemanticsOf([]), writes);
}

/** The type of an array of tuples, which `adopt` reads its parts' types off. */
const tuples: TypeReference = { kind: 'tuple', elements: [] };

describe('a node', () => {
  it("just built is held by none, and its builder's hold makes one", () => {
    const lifetimes = lifetimesWriting();
    const node = arrayValue([1n]);
    expect(holdersOf(node)).toBe(0);
    lifetimes.hold(node);
    expect(lifetimes.changesInPlace(node)).toBe(true);
    lifetimes.hold(node);
    expect(lifetimes.changesInPlace(node)).toBe(false);
  });

  it('a native built is adopted with its parts, and one it took from an argument held once more', () => {
    const lifetimes = lifetimesWriting();
    const argumentPart = tupleValue([1n]);
    lifetimes.hold(argumentPart);
    const built = tupleValue([tupleValue([2n]), argumentPart]);
    lifetimes.adopt(built, tuples);
    expect(holdersOf(built)).toBe(1);
    expect(holdersOf(built.elements[0] as CompositeValue)).toBe(1);
    expect(holdersOf(argumentPart)).toBe(2);
  });

  it("a native removed takes the collection's holder over, rather than being held again", () => {
    const lifetimes = lifetimesWriting();
    const popped = tupleValue([1n]);
    lifetimes.hold(popped);
    const handedOver: Value[] = [popped];
    lifetimes.adopt(popped, tuples, handedOver);
    expect(holdersOf(popped)).toBe(1);
    expect(handedOver).toEqual([]);
  });

  it('losing its last holder releases its parts', () => {
    const lifetimes = lifetimesWriting();
    const part = tupleValue([1n]);
    lifetimes.hold(part);
    lifetimes.hold(part);
    const whole = tupleValue([part]);
    lifetimes.hold(whole);
    lifetimes.letGo(whole);
    expect(holdersOf(part)).toBe(1);
  });

  it('pinned, built here, is held for good whole, and a write copies it', () => {
    const lifetimes = lifetimesWriting();
    const inner = arrayValue([1n]);
    const constant = tupleValue([inner]);
    lifetimes.pin(constant);
    lifetimes.letGo(constant);
    lifetimes.letGo(inner);
    expect(lifetimes.changesInPlace(constant)).toBe(false);
    expect(lifetimes.changesInPlace(inner)).toBe(false);
    expect(lifetimes.owned(constant)).not.toBe(constant);
  });
});

describe('a write', () => {
  it('changes a node one holder holds in place, and copies one two hold, telling of the copy', () => {
    const copied: CompositeValue[] = [];
    const lifetimes = lifetimesWriting({
      copiesEveryWrite: false,
      copied: (node) => copied.push(node),
    });
    const alone = arrayValue([1n]);
    lifetimes.hold(alone);
    expect(lifetimes.owned(alone)).toBe(alone);
    const shared = arrayValue([2n]);
    lifetimes.hold(shared);
    lifetimes.hold(shared);
    const copy = lifetimes.owned(shared);
    expect(copy).not.toBe(shared);
    expect([holdersOf(copy), holdersOf(shared)]).toEqual([1, 1]);
    expect(copied).toEqual([shared]);
  });

  it('copies even a node one holder holds where every write copies', () => {
    const lifetimes = lifetimesWriting({ copiesEveryWrite: true });
    const part = arrayValue([1n]);
    lifetimes.hold(part);
    const alone = tupleValue([part]);
    lifetimes.hold(alone);
    const copy = lifetimes.owned(alone);
    expect(copy).not.toBe(alone);
    expect(copy).toEqual(alone);
    expect(holdersOf(part)).toBe(1);
  });
});
