/**
 * A test build's copy causes (proposal 25B, rule 3): a write copying an `Array` or `Map` node other
 * holders share fails unless all of them but one came from `clone`; a production run checks none.
 */

import { describe, expect, it } from 'vitest';
import { arrayValue, structValue } from '../../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../../definition/values/equality.ts';
import { type CompositeValue, childValues } from '../../../../definition/values/values.ts';
import { Panic } from '../../../natives/panic.ts';
import { Lifetimes } from './index.ts';

/** Lifetimes of a test build, checking copies' causes, or of a production run. */
function lifetimes(checksCopyCauses = true): Lifetimes {
  return new Lifetimes(() => [], valueSemanticsOf([]), {
    copiesEveryWrite: false,
    checksCopyCauses,
  });
}

/** A fresh array, held once, as its builder's register holds it. */
function heldArray(run: Lifetimes): CompositeValue {
  const node = arrayValue([1n, 2n]);
  run.hold(node);
  return node;
}

describe('a write copying a shared array', () => {
  it('fails where no `clone` made its second holder', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    run.hold(xs);
    expect(() => run.owned(xs)).toThrow(Panic);
  });

  it('passes where `clone` made it, whichever holder writes', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    run.cloned(xs);
    expect(run.owned(xs)).not.toBe(xs);
  });

  it('fails where a third holder, no `clone`, shares it too', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    run.cloned(xs);
    run.hold(xs);
    expect(() => run.owned(xs)).toThrow(Panic);
  });

  it('counts a `clone` for nothing once what it shares has no other holder (rule 2)', () => {
    const run = lifetimes();
    const xs = heldArray(run);
    run.cloned(xs);
    run.letGo(xs);
    run.hold(xs);
    expect(() => run.owned(xs)).toThrow(Panic);
  });

  it('counts a `clone` of a value nothing else holds for nothing', () => {
    const run = lifetimes();
    const xs = arrayValue([1n]);
    run.cloned(xs);
    run.hold(xs);
    expect(() => run.owned(xs)).toThrow(Panic);
  });

  it('never fails in a production run, which records no cause', () => {
    const run = lifetimes(false);
    const xs = heldArray(run);
    run.hold(xs);
    expect(run.owned(xs)).not.toBe(xs);
    expect(run.copyCauses).toBeUndefined();
  });

  it('of a pinned array fails unless `clone` shares it', () => {
    const unmarked = lifetimes();
    const constant = arrayValue([1n]);
    unmarked.pin(constant);
    unmarked.hold(constant);
    expect(() => unmarked.owned(constant)).toThrow(Panic);
    const cloned = lifetimes();
    const shared = arrayValue([1n]);
    cloned.pin(shared);
    cloned.cloned(shared);
    expect(cloned.owned(shared)).not.toBe(shared);
  });

  it('is caught where a native gives an array something else still holds, as a cache', () => {
    const run = lifetimes();
    const cached = heldArray(run);
    const given = run.adopt(cached);
    expect(() => run.owned(given)).toThrow(Panic);
  });
});

describe('a copy of a node `clone` shared', () => {
  /** A struct holding an array, held once, then held again as `share` holds it. */
  function sharedOrder(run: Lifetimes, share: (order: CompositeValue) => void): CompositeValue {
    const order = structValue(0, [arrayValue([1n])]);
    run.adopt(order);
    share(order);
    return order;
  }

  const items = [{ kind: 'field', index: 0 }] as const;

  it('holds the parts it shares as `clone` did, so a write into one copies it', () => {
    const run = lifetimes();
    const order = sharedOrder(run, (each) => run.cloned(each));
    expect(run.opened(order, items).node).not.toBe(childValues(order)[0]);
  });

  it('of a struct shared with no `clone` fails at the first array a write opens in it', () => {
    const run = lifetimes();
    const order = sharedOrder(run, (each) => run.hold(each));
    expect(() => run.opened(order, items)).toThrow(Panic);
  });
});
