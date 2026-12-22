/**
 * The cap on what paid models may cost the whole task, over every run: a ledger on disk
 * (`.runs/ledger.jsonl`), read before each request.
 *
 * - **A request's worst case is booked before it is sent,** and replaced by its real cost once known. So
 *   requests in flight count against each other, and one whose cost was never learnt, because the process
 *   died, counts in full.
 * - Booking is one synchronous read and append, so requests of one process never interleave in it. Two
 *   processes might, so paid runs go one at a time.
 */

import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

const entrySchema = z.object({ id: z.string(), at: z.string(), dollars: z.number().nonnegative() });

export interface Ledger {
  /** What was spent and is booked, in dollars. */
  readonly total: () => number;
  /** Books `worst` dollars; throws, booking nothing, where that would pass the cap. */
  readonly book: (worst: number) => Booking;
}

export interface Booking {
  /** Replaces what was booked by what the request cost. */
  readonly settle: (dollars: number) => void;
}

/** A request that wasn't sent, since its worst case would pass the cap. */
export class CapReached extends Error {}

const decimals = 4;

/** `dollars` as text: a request costs a fraction of a cent. */
export function dollarsOf(dollars: number): string {
  return `$${dollars.toFixed(decimals)}`;
}

/** The ledger kept in the file at `path`, for spending up to `cap` dollars. */
export function ledgerAt(path: string, cap: number): Ledger {
  const append = (id: string, dollars: number) => {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${JSON.stringify({ id, at: new Date().toISOString(), dollars })}\n`);
  };
  const total = () => {
    const lines = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
    // An id's last entry stands: its cost, once known, for what was booked.
    const costs = new Map(
      lines.map((line) => {
        const { id, dollars } = entrySchema.parse(JSON.parse(line));
        return [id, dollars] as const;
      }),
    );
    return [...costs.values()].reduce((sum, dollars) => sum + dollars, 0);
  };
  return {
    total,
    book: (worst) => {
      const spent = total();
      if (spent + worst >= cap) {
        throw new CapReached(
          `A request that may cost ${dollarsOf(worst)} would pass the cap of ${dollarsOf(cap)}: ${dollarsOf(spent)} is spent or booked.`,
        );
      }
      const id = randomUUID();
      append(id, worst);
      return { settle: (dollars) => append(id, dollars) };
    },
  };
}
