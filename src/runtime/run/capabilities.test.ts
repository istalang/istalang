/**
 * A runtime live code opens (capabilities.ts `contextsOf`): a resource whose payload is JSON as every
 * payload is, every integer a bigint (definition/values/on-disk.ts `externPayload`), naming the
 * runtime its world opened by number.
 */

import { describe, expect, it } from 'vitest';
import { exactIntegers } from '../../definition/formats/codec.ts';
import type { Value } from '../../definition/values/values.ts';
import { ManualClock } from '../clock.ts';
import { capabilitiesOf } from './capabilities.ts';
import { Resources } from './holders/resources.ts';
import type { World } from './instances/world.ts';
import type { Resource } from './objects/resource.ts';
import type { Run } from './run.ts';

/** A run whose world opens runtime `number`, recording what each `served` asks of it. */
function openingRun(number: number) {
  const served: number[] = [];
  let ids = 0;
  const world: Pick<World, 'open' | 'close' | 'served'> = {
    open: (opener, opened, made) => {
      opened.value = made(opener, number);
    },
    close: () => undefined,
    served: (_waiter, runtime) => {
      served.push(runtime);
    },
  };
  const newId = () => {
    ids += 1;
    return ids;
  };
  const resources = new Resources(newId);
  const run = { newId, world, resources, lifetimes: { written: {} } } as unknown as Run;
  return { run, served };
}

describe('a runtime opened', () => {
  it('holds its number as an exact JSON payload, and is served by that number', () => {
    const { run, served } = openingRun(7);
    const { contexts } = capabilitiesOf(run, { clock: new ManualClock(), log: () => undefined });
    const opened = contexts.open(null, 0) as unknown as { readonly value: Value };
    const { payload } = opened.value as unknown as Resource;
    expect(payload).toEqual(exactIntegers(payload));
    contexts.served(opened.value, 0);
    expect(served).toEqual([7]);
  });
});
