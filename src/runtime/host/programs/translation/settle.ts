/**
 * What a translated snapshot leaves to the running program's code (index.ts), done as the instance
 * is read back, before anything of it resumes: each field its declaration computes, whatever order
 * they read each other in; a map's keys told apart again where their type lost a field; then what a
 * dropped field held is let go of, disposing it where nothing else holds it (§16).
 *
 * - **In a run of the instance's own,** read back as any is, so a default sees the fields and objects
 *   it reads as they are, and what it makes is the instance's. Its snapshot is then what the
 *   instance last committed, in the running program's terms.
 * - **Apart from every other instance** (`apartWorld`): what a default or a disposal asks of another
 *   panics, as nothing of it could be taken back if the load is refused after.
 * - **A panic refuses the load,** saying which type's field had it; the store keeps the older
 *   snapshot, so another program can still read it.
 */

import { mapValueOf } from '../../../../definition/values/kinds.ts';
import { copied } from '../../../../definition/values/replacing.ts';
import type { CompositeValue, Value } from '../../../../definition/values/values.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Panic, panicOf } from '../../../natives/panic.ts';
import { Refusal } from '../../../refusal.ts';
import type { World } from '../../../run/instances/world.ts';
import { Cell } from '../../../run/objects/cell.ts';
import type { Run } from '../../../run/run.ts';
import { invocationOf } from '../../instances/answering.ts';
import { type Snapshot, statusWith } from '../../instances/snapshot/format.ts';
import { restore } from '../../instances/snapshot/restore.ts';
import { snapshotOf } from '../../instances/snapshot/write.ts';
import type { Translated, Unfinished } from './translated.ts';

/**
 * `translated`'s snapshot with all it left to code done, in what `freshRun` gives, a fresh run of
 * its instance in `apartWorld`; the snapshot itself where it left nothing.
 */
export function settled(
  { snapshot, unfinished, rekeyed, released }: Translated,
  freshRun: () => Run,
): Snapshot {
  if (unfinished.size === 0 && rekeyed.length === 0 && released.length === 0) {
    return snapshot;
  }
  const run = freshRun();
  const reading = restore(run, snapshot, (_, host) =>
    invocationOf({ hears: () => false, ...(host === undefined ? {} : { host }) }, () => undefined),
  );
  const { instance } = snapshot;
  const completing = new Completing(run, instance);
  // Each deferred before any is computed, so whichever a default reads first is.
  const rows = [...unfinished].map(([id, row]) => completing.deferred(reading.named(id), row));
  for (const compute of rows) {
    compute();
  }
  for (const id of rekeyed) {
    requireDistinctKeys(run, instance, reading.named(id));
  }
  refusing(instance, 'disposing what a removed field held', () => {
    for (const id of released) {
      const object = reading.object(id) as unknown as Value;
      run.lifetimes.letGo(run.lifetimes.adopt(object));
    }
  });
  const { definition, crashEveryAwait, terminatesOnPanic, encoder } = snapshot;
  return snapshotOf(run, {
    definition,
    status: statusWith(snapshot.status, (value) => copied(reading.restored(value))),
    crashEveryAwait,
    terminatesOnPanic,
    ...(encoder === undefined ? {} : { encoder }),
  });
}

/**
 * Has each field a row misses computed as something first reads it, another row's default among
 * them, whatever holds which: reading one computes its row's. A row read while it is being computed
 * panics, as a context constant is read so (§7.1), rather than give what isn't there.
 */
class Completing {
  readonly #run: Run;
  readonly #instance: string;

  constructor(run: Run, instance: string) {
    this.#run = run;
    this.#instance = instance;
  }

  /**
   * Has what `row` says `value`, a struct or variant read back, misses computed as it is first
   * read; what computes it now, unless something read it before.
   */
  deferred(value: Value, row: Unfinished): () => void {
    const { fields } = value as Rows;
    let standing: 'missing' | 'computing' | 'computed' = 'missing';
    const compute = () => {
      if (standing === 'computing') {
        throw new Panic(`${row.of} is read while a default of it is computed.`);
      }
      if (standing === 'missing') {
        standing = 'computing';
        refusing(this.#instance, `a default of ${row.of}`, () => this.#computed(fields, row));
        standing = 'computed';
      }
    };
    for (const at of row.missing) {
      Object.defineProperty(fields, at, {
        configurable: true,
        enumerable: true,
        get: () => {
          compute();
          return fields[at];
        },
      });
    }
    return compute;
  }

  /** Computes the fields `row` says `fields` misses, each a plain one from then on. */
  #computed(fields: Value[], { missing, defaults }: Unfinished): void {
    const { lifetimes } = this.#run;
    // A parameter left out is computed by the entry, as a call's is (codegen's `given`).
    const given = defaults.fields.map(({ at }) => (missing.includes(at) ? undefined : fields[at]));
    const made = this.#run.callInstance(defaults.runs, given as readonly Value[]) as Value;
    const { fields: computed } = (made instanceof Cell ? made.value : made) as Rows;
    for (const at of missing) {
      const value = lifetimes.adopt(
        computed[at] === undefined
          ? unreachable('A fields entry gives every field.')
          : (computed[at] as Value),
      );
      const plain = { value, configurable: true, enumerable: true, writable: true };
      Object.defineProperty(fields, at, plain);
    }
    lifetimes.letGo(made);
  }
}

/** Refuses `map`, its keys' type having lost a field, where two of its keys are equal now. */
function requireDistinctKeys(run: Run, instance: string, map: Value): void {
  const { entries } = mapValueOf(map);
  if (run.values.mapOf(entries).entries.length < entries.length) {
    throw new Refusal(
      'untranslatable',
      `The instance '${instance}' can't be read back: a map of it would hold two equal keys, whose type lost the field telling them apart.`,
    );
  }
}

type Rows = Extract<CompositeValue, { readonly kind: 'struct' | 'variant' }>;

/** Runs `code`, a panic of it refusing to load `instance`, `doing` saying what panicked. */
function refusing(instance: string, doing: string, code: () => void): void {
  try {
    code();
  } catch (error) {
    const panic = panicOf(error);
    throw panic === undefined ? error : unread(instance, `${doing} panicked`, panic);
  }
}

function unread(instance: string, why: string, panic: Panic): Refusal {
  return new Refusal(
    'untranslatable',
    `The instance '${instance}' can't be read back: ${why}: ${panic.message}`,
    { cause: panic },
  );
}

const alone = (): never => {
  throw new Panic('An instance being read back reaches no other.');
};

/** The world of a run being settled: every other instance out of its reach. */
export const apartWorld: World = {
  spawn: alone,
  call: alone,
  open: alone,
  close: alone,
  served: alone,
  watchEnd: alone,
  runOf: () => undefined,
  callIn: alone,
  whenCommitted: alone,
};
