/**
 * A run's fuel (fuel.ts): within a budget nothing happens; past it the step panics with the budget's
 * message; a refill starts the step over; and without a budget it never runs out.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { outOfFuelMessage } from '../../../foundation/language/failure-messages.ts';
import { Fuel } from './fuel.ts';
import { OutOfFuel } from './out-of-fuel.ts';

describe('fuel', () => {
  it('panics exactly once what a step spent passes its budget', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        fc.array(fc.integer({ min: 0, max: 100 }), { maxLength: 40 }),
        (limit, spends) => {
          const totals = spends.map((_, at) => spends.slice(0, at + 1).reduce((a, b) => a + b, 0));
          const fuel = new Fuel(limit);
          let panicked: { readonly at: number; readonly error: unknown } | undefined;
          for (const [at, units] of spends.entries()) {
            try {
              fuel.spend(units);
            } catch (error) {
              panicked = { at, error };
              break;
            }
          }
          const over = totals.findIndex((total) => total > limit);
          expect(panicked?.at ?? -1).toBe(over);
          expect(panicked?.error ?? new OutOfFuel()).toEqual(new OutOfFuel());
        },
      ),
    );
  });

  it('starts a step over at a refill', () => {
    const fuel = new Fuel(10);
    fuel.spend(10);
    fuel.refill();
    expect(() => fuel.spend(10)).not.toThrow();
    expect(() => fuel.spend(1)).toThrow(outOfFuelMessage);
  });

  it('never runs out without a budget', () => {
    const fuel = new Fuel(undefined);
    for (let spent = 0; spent < 5; spent += 1) {
      fuel.spend(2 ** 31);
    }
    expect(fuel.left).toBeGreaterThan(0);
  });
});
