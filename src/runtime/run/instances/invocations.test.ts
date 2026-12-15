/**
 * A call into an instance holds what its call gave until it is answered (§16, §17.1): any invocation
 * but the root lets go of it once told, while the root's answer keeps it to finish the instance with.
 */

import { describe, expect, it } from 'vitest';
import { addHolders, holdersOf } from '../../../definition/values/builders.ts';
import { valueSemanticsOf } from '../../../definition/values/equality.ts';
import type { Value } from '../../../definition/values/values.ts';
import { unlimitedFuel } from '../executions/fuel.test-kit.ts';
import { Lifetimes } from '../holders/lifetimes/index.ts';
import { Future } from '../objects/future.ts';
import type { RunObject } from '../objects/run-object.ts';
import { Instance } from './instances.ts';
import { type Invocation, Invocations } from './invocations.ts';

/** Invocations of a context, a settled call's future held once, and what its lifetimes disposed. */
function answering(root: boolean) {
  const disposed: RunObject[] = [];
  const lifetimes = new Lifetimes(
    (object) => {
      disposed.push(object);
      return [];
    },
    valueSemanticsOf([]),
    unlimitedFuel.spend,
  );
  const invocations = new Invocations(new Instance('c', true), lifetimes);
  const future = new Future(1);
  addHolders(future, 1);
  future.settled = true;
  future.value = 42n;
  const answered: Value[] = [];
  const invocation: Invocation = {
    answer: (end) => {
      if (end.kind === 'returned') {
        answered.push(end.value);
      }
    },
    root,
    hears: () => true,
  };
  invocations.attach(future, invocation);
  return { future, answered, disposed };
}

describe('an invocation answered', () => {
  it('lets go of the future its call gave, once told what it gave', () => {
    const { future, answered, disposed } = answering(false);
    expect(answered).toEqual([42n]);
    expect(holdersOf(future)).toBe(0);
    expect(disposed).toEqual([future]);
  });

  it("leaves the root's future to its answer, which finishes the instance with it", () => {
    const { future, disposed } = answering(true);
    expect(holdersOf(future)).toBe(1);
    expect(disposed).toEqual([]);
  });
});
