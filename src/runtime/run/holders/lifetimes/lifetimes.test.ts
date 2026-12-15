/**
 * Disposal ends what it disposes for good (§16). A run object's holders are counted only where it
 * was made counted: a call's handle (`_Call`) and a weak reference never are. Every heap value
 * is counted (proposal 25B, rule 3): a node just built is held by none, a native's result is adopted
 * by what holds it already, a pinned node never changes in place, and a write copies a node only
 * where another holder holds it, or always where a test says every write copies, spending fuel by
 * the parts it copies.
 */

import { describe, expect, it } from 'vitest';
import { arrayValue, holdersOf, tupleValue } from '../../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../../definition/values/equality.ts';
import type { CompositeValue } from '../../../../definition/values/values.ts';
import { unlimitedFuel } from '../../executions/fuel.test-kit.ts';
import { Instance } from '../../instances/instances.ts';
import { Cell } from '../../objects/cell.ts';
import { Execution } from '../../objects/execution.ts';
import type { RunObject } from '../../objects/run-object.ts';
import { WeakReference } from '../../objects/weak-reference.ts';
import { type HolderTestMode, Lifetimes } from './index.ts';

/** How a cell of a plain value, itself plain, counts. */
const plainCell = { valueCounted: false, counted: false };

/** `object` held, let go of and held again, under lifetimes disposing nothing of its own. */
function heldAgain(object: RunObject): RunObject {
  const lifetimes = new Lifetimes(() => [], valueSemanticsOf([]), unlimitedFuel.spend);
  lifetimes.hold(object);
  lifetimes.letGo(object);
  lifetimes.hold(object);
  return object;
}

describe('an object losing its last holder', () => {
  it('is disposed for good, held by nothing after', () => {
    const counted = { valueCounted: false, counted: true };
    const cell = heldAgain(new Cell(1, null, counted));
    expect([cell.disposed, holdersOf(cell)]).toEqual([true, 0]);
  });

  it.each([
    ['a call', () => new Execution(1, 2, new Instance('i', true))],
    ['a weak reference', () => new WeakReference(1, new Cell(2, null, plainCell))],
  ])("is, as %s's handle, never counted, so never disposed by holders", (_, made) => {
    const object = heldAgain(made());
    expect([object.disposed, holdersOf(object)]).toEqual([false, 0]);
  });
});

/** Lifetimes over no types, disposing nothing of their own, in the holder test mode `testMode`. */
function lifetimesIn(testMode?: HolderTestMode): Lifetimes {
  return new Lifetimes(() => [], valueSemanticsOf([]), unlimitedFuel.spend, testMode);
}

describe('a node', () => {
  it("just built is held by none, and its builder's hold makes one", () => {
    const lifetimes = lifetimesIn();
    const node = arrayValue([1n]);
    expect(holdersOf(node)).toBe(0);
    lifetimes.hold(node);
    expect(lifetimes.changesInPlace(node)).toBe(true);
    lifetimes.hold(node);
    expect(lifetimes.changesInPlace(node)).toBe(false);
  });

  it('a native built is adopted with its parts, and one it took from an argument held once more', () => {
    const lifetimes = lifetimesIn();
    const argumentPart = tupleValue([1n]);
    lifetimes.hold(argumentPart);
    const built = tupleValue([tupleValue([2n]), argumentPart]);
    lifetimes.adopt(built);
    expect(holdersOf(built)).toBe(1);
    expect(holdersOf(built.elements[0] as CompositeValue)).toBe(1);
    expect(holdersOf(argumentPart)).toBe(2);
  });

  it("a native removed takes the collection's holder over where given, and is let go of where not", () => {
    const lifetimes = lifetimesIn();
    const popped = tupleValue([1n]);
    const dropped = tupleValue([2n]);
    for (const removed of [popped, popped, dropped]) {
      lifetimes.hold(removed);
    }
    const given = tupleValue([popped]);
    lifetimes.adopt(given, [popped, dropped, popped]);
    expect([holdersOf(given), holdersOf(popped), holdersOf(dropped)]).toEqual([1, 1, 0]);
  });

  it('losing its last holder releases its parts', () => {
    const lifetimes = lifetimesIn();
    const part = tupleValue([1n]);
    lifetimes.hold(part);
    lifetimes.hold(part);
    const whole = tupleValue([part]);
    lifetimes.hold(whole);
    lifetimes.letGo(whole);
    expect(holdersOf(part)).toBe(1);
  });

  it('pinned, built here, is held for good whole, and a write copies it', () => {
    const lifetimes = lifetimesIn();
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
    const lifetimes = lifetimesIn({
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
    const lifetimes = lifetimesIn({ copiesEveryWrite: true });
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

describe('a write copying a node', () => {
  it("spends a unit of the step's fuel per part it copies, and none where it changes in place", () => {
    const spent: number[] = [];
    const spend = (units: number) => {
      spent.push(units);
    };
    const lifetimes = new Lifetimes(() => [], valueSemanticsOf([]), spend);
    const node = arrayValue([1n, 2n, 3n]);
    lifetimes.hold(node);
    lifetimes.owned(node);
    lifetimes.hold(node);
    lifetimes.owned(node);
    expect(spent).toEqual([3]);
  });
});
