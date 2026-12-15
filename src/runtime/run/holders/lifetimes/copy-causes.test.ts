/**
 * A test build's copy causes (proposal 25B, rule 3): its `clone` gives a copy of its own, handles
 * still shared, so a write copying an `Array` or `Map` another holder shares fails, whichever
 * holder writes; a production run's `clone` shares, and checks nothing.
 */

import { describe, expect, it } from 'vitest';
import {
  arrayValue,
  holdersOf,
  structValue,
  tupleValue,
} from '../../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../../definition/values/equality.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
} from '../../../../definition/values/values.ts';
import { Panic } from '../../../natives/panic.ts';
import { unlimitedFuel } from '../../executions/fuel.test-kit.ts';
import { Cell } from '../../objects/cell.ts';
import type { RunObject } from '../../objects/run-object.ts';
import { Lifetimes } from './index.ts';

/** Lifetimes of a test build, checking copies' causes, or of a production run, noting disposals. */
function lifetimes(checksCopyCauses = true, disposed: RunObject[] = []): Lifetimes {
  return new Lifetimes(
    (object) => {
      disposed.push(object);
      return [];
    },
    valueSemanticsOf([]),
    unlimitedFuel.spend,
    { checksCopyCauses },
  );
}

/** A fresh array, held once, as its builder's register holds it. */
function heldArray(run: Lifetimes): CompositeValue {
  const node = arrayValue([1n, 2n]);
  run.hold(node);
  return node;
}

/** `clone`'s holder of `value`, as compiled code reads it. */
function cloneOf(run: Lifetimes, value: Value): CompositeValue {
  return run.cloned(value) as CompositeValue;
}

describe("a test build's `clone`", () => {
  it("gives a copy of its own, so its writes and the original holder's change each in place", () => {
    const run = lifetimes();
    const xs = heldArray(run);
    const ys = cloneOf(run, xs);
    expect(ys).not.toBe(xs);
    expect(ys).toEqual(xs);
    expect(run.owned(ys)).toBe(ys);
    expect(run.owned(xs)).toBe(xs);
  });

  it('copies the nodes inside, so a write into a part changes it in place', () => {
    const run = lifetimes();
    const order = run.adopt(structValue(0, [arrayValue([1n])]));
    const copy = cloneOf(run, order);
    const items = [{ kind: 'field', index: 0 }] as const;
    expect(run.opened(copy, items).node).toBe(childValues(copy)[0]);
    expect(childValues(copy)[0]).not.toBe(childValues(order)[0]);
  });

  it('shares a handle, which stays until the copy lets go of it too', () => {
    const disposed: RunObject[] = [];
    const run = lifetimes(true, disposed);
    const cell = new Cell(1, null, { valueCounted: false, counted: true });
    const xs = run.adopt(tupleValue([cell]));
    const ys = cloneOf(run, xs);
    expect(childValues(ys)[0]).toBe(cell);
    expect(holdersOf(cell)).toBe(2);
    run.letGo(xs);
    expect(disposed).toEqual([]);
    run.letGo(ys);
    expect(disposed).toEqual([cell]);
  });

  it('of a pinned array is an array of its own, which writes in place', () => {
    const run = lifetimes();
    const constant = arrayValue([1n]);
    run.pin(constant);
    const ys = cloneOf(run, constant);
    expect(run.owned(ys)).toBe(ys);
  });
});

describe('a write copying a shared array, in a test build', () => {
  it('fails where its holder shares it with no `clone`', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    run.hold(xs);
    expect(() => run.owned(xs)).toThrow(Panic);
  });

  it('passes through a `clone` taken beside another plain holder: `a = xs; b = clone(xs)`', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    run.hold(xs);
    const b = cloneOf(run, xs);
    expect(run.owned(b)).toBe(b);
  });

  it('fails through a plain holder taken beside a `clone`: `ys = clone(xs); zs = xs`', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    cloneOf(run, xs);
    run.hold(xs);
    expect(() => run.owned(xs)).toThrow(Panic);
  });

  it('fails through a plain holder of the `clone` itself, once what it shared is gone', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    const ys = cloneOf(run, xs);
    run.letGo(xs);
    run.hold(ys);
    expect(() => run.owned(ys)).toThrow(Panic);
  });

  it('of a pinned array fails', () => {
    const run = lifetimes();
    const constant = arrayValue([1n]);
    run.pin(constant);
    expect(() => run.owned(constant)).toThrow(Panic);
  });

  it('is caught where a native gives an array something else still holds, as a cache', () => {
    const run = lifetimes();
    const cached = heldArray(run);
    const given = run.adopt(cached);
    expect(() => run.owned(given)).toThrow(Panic);
  });

  it('passes where every write copies, as a node with one holder copies for no other', () => {
    const run = new Lifetimes(() => [], valueSemanticsOf([]), unlimitedFuel.spend, {
      checksCopyCauses: true,
      copiesEveryWrite: true,
    });
    const xs = heldArray(run);
    expect(run.owned(xs)).not.toBe(xs);
  });
});

describe("a production run's `clone`", () => {
  it('shares the value, and a write copying it checks nothing', () => {
    const run = lifetimes(false);
    const xs = heldArray(run);
    expect(run.cloned(xs)).toBe(xs);
    run.hold(xs);
    expect(run.owned(xs)).not.toBe(xs);
  });
});
