/**
 * The corpus sweep: every subject (swept.ts) compiled once, every check (checks.ts) run over what
 * that compile gave, a test per subject and check.
 *
 * - It runs in slices, one per `slice-<n>.sweep.test.ts` beside this module (test/slices.ts), a
 *   batch's subjects dealt to one slice together, which compiles the batch once for them all.
 *   Recording runs every subject in the first slice: each file recorded has one writer.
 * - A subject's checks run one after another, on a visit of it (swept.ts `visitOf`) that goes once
 *   they are done, so what they derived of it once, its compile first, goes with it.
 * - A slice ends by showing each check held of something there, and in each batch it holds, so a
 *   check gone vacuous fails rather than passing, and a check skipping programs (a sample, a
 *   predicate) keeps each batch, a conformance chapter, among those it holds: a batch whose every
 *   test of a check was skipped holds nothing of it. A test a check skips shows skipped, with its
 *   reason.
 * - A conformance file opting out of a mode (`#@ modes: -<check> (<reason>)`) has no test of that
 *   check, a chapter's suites leaving it out (`sweptFor`), so its reason, a filed bug's id most
 *   often, stands where the check would.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { memo } from '../../src/foundation/structures/memo/index.ts';
import type { Batched } from '../golden/subjects.ts';
import { sliceOf } from '../slices.ts';
import { slowTestTimeout } from '../timeouts.ts';
import { checks } from './checks.ts';
import {
  type Held,
  optedOut,
  recording,
  type Skipped,
  type Swept,
  sweptFor,
  sweptSubjects,
  visitOf,
} from './swept.ts';

type Handler = (context: undefined, swept: Swept) => Held | Skipped | Promise<Held | Skipped>;

/** What one check did in a slice: the subjects it ran on or skipped, and how much it held of them. */
interface Tally {
  registered: number;
  ran: number;
  skipped: number;
  held: number;
}

/** Registers the tests of the slice `file` (its `import.meta.url`) runs. */
export function sweepSlice(file: string): void {
  const unknown = sweptSubjects.flatMap(({ subject }) =>
    [...optedOut(subject.name)]
      .filter((mode) => !(mode in checks))
      .map((mode) => `${subject.name}: ${mode}`),
  );
  if (unknown.length > 0) {
    throw new Error(`Modes opted out of name no check: ${unknown.join(', ')}`);
  }
  const tallies = new Map(
    Object.keys(checks).map((kind) => [kind, { registered: 0, ran: 0, skipped: 0, held: 0 }]),
  );
  /** Each check's tally over each batch the slice holds, by batch and check. */
  const batchTallies = new Map<string, Tally>();
  for (const swept of subjectsOf(file)) {
    describeSubject(swept, (kind) => [
      tallies.get(kind) as Tally,
      ...batchTallyNames(swept).map((batch) =>
        memo(batchTallies, `${batch}: ${kind}`, () => ({
          registered: 0,
          ran: 0,
          skipped: 0,
          held: 0,
        })),
      ),
    ]);
  }

  it('holds each check it ran of something', () => {
    expect(vacuousIn(tallies)).toEqual([]);
  });

  it('holds each check it ran of something in each batch', () => {
    expect(vacuousIn(batchTallies)).toEqual([]);
  });

  afterAll(() => {
    if (recording) {
      for (const [kind, { record }] of Object.entries(checks)) {
        const { registered, ran } = tallies.get(kind) as Tally;
        if (ran > 0) {
          record?.(ran === registered);
        }
      }
    }
  });
}

/** The tallies of `tallies`, by what they count, that ran or skipped something and held nothing. */
function vacuousIn(tallies: ReadonlyMap<string, Tally>): readonly string[] {
  return [...tallies]
    .filter(([, { ran, skipped, held }]) => ran + skipped > 0 && held === 0)
    .map(([name]) => name);
}

/** The batch `swept` compiles in, as its tallies name it; none for a subject alone. */
function batchTallyNames(swept: Swept): readonly string[] {
  const batched = batchedOf(swept);
  return batched === undefined ? [] : [`${swept.group} ${batched.name}`];
}

/** Where `swept` compiles in a batch; undefined for a subject compiled alone. */
function batchedOf(swept: Swept): Batched | undefined {
  return swept.kind === 'stating' || swept.kind === 'example' ? swept.subject.batched : undefined;
}

/**
 * Registers a test per check of `swept`, each run on one visit of it, counted in each tally
 * `talliesOf` gives for its check.
 */
function describeSubject(swept: Swept, talliesOf: (kind: string) => readonly Tally[]): void {
  const skipped = optedOut(swept.subject.name);
  const held = Object.entries(checks).flatMap(([kind, check]) => {
    const handler = skipped.has(kind)
      ? undefined
      : (check.holds[swept.kind] as Handler | undefined);
    return handler === undefined ? [] : [{ kind, handler }];
  });
  // A subject every check it would take opted out of has no test to hold, and vitest refuses an
  // empty describe.
  if (held.length === 0) {
    return;
  }
  describe(`${swept.group} ${swept.subject.name}`, () => {
    /** The subject as its checks see it, while they run (`visitOf`). */
    const visiting: { current?: Swept | undefined } = {};
    beforeAll(() => {
      visiting.current = visitOf(swept);
    });
    afterAll(() => {
      visiting.current = undefined;
    });
    for (const { kind, handler } of held) {
      const counting = talliesOf(kind);
      for (const tally of counting) {
        tally.registered += 1;
      }
      // biome-ignore lint/suspicious/useExpect: each check asserts what it holds (checks/).
      it(kind, { timeout: slowTestTimeout }, async (context) => {
        const holding = await handler(undefined, sweptFor(visiting.current as Swept, kind));
        if (typeof holding !== 'number') {
          for (const tally of counting) {
            tally.skipped += 1;
          }
          return context.skip(holding.skipped);
        }
        for (const tally of counting) {
          tally.ran += 1;
          tally.held += holding;
        }
      });
    }
  });
}

/** The subjects of the slice `file`: its share of them, or all of them first when recording. */
function subjectsOf(file: string): readonly Swept[] {
  const slice = sliceOf(file);
  if (recording) {
    return slice.index === 0 ? sweptSubjects : [];
  }
  return slice.of([...Map.groupBy(sweptSubjects, dealtWith).values()]).flat();
}

/** What `swept` is dealt to a slice with: its batch, so a batch compiles in one slice; or itself. */
function dealtWith(swept: Swept): unknown {
  return batchedOf(swept)?.batch ?? swept;
}
