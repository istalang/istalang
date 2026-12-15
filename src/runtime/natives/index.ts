/**
 * The `Natives` seam: the host's and the runtime's implementations of extern functions, bound by
 * key when a Definition loads (docs/arch/definition.md, "Externs"). The app's composition root
 * assembles the table: the std modules' natives, the host's externs, test mocks.
 *
 * A native takes its arguments as values and returns one; an argument the extern takes by `&` it
 * changes by writing it back through its context. It signals a bug in the program, such as a
 * division by zero, by throwing a `Panic` (§12, panic.ts), and JSON from the host that doesn't fit
 * (§17.4) by throwing a `Refusal` (runtime/refusal.ts), which fails the host's call so nothing it
 * ran commits; anything else it throws is a bug in the native itself and propagates.
 *
 * Natives the runtime backs need the running instance, so each call also receives a context: the
 * extern being called, its declared result and type arguments, and the Definition's types (for
 * building typed values), what `now()` reads (§14), and capabilities, one per part of the instance
 * a native reaches: the futures the runtime creates for an extern that returns one (§17.2), its
 * waits and language resolvers and its slots (§15.1), its weak references and its resources (§16),
 * its random source and its log (§19.2), its instances and a live run's contexts (§17.1), what a
 * test reaches (§18), the JSON it wrote values as (§17.4), and the run's own primitives the
 * prelude's futures, resolvers and waits stand on. Every capability has one shape, a member of the
 * context (run-capabilities.ts, instance-capabilities.ts), and the runtime builds them once per
 * segment. A native states the capabilities it uses and never holds the context beyond its call.
 */

import type { TypeId } from '../../definition/table-ids.ts';
import type { ExternSignature } from '../../definition/tables/extern-signature.ts';
import type { RunType } from '../../definition/tables/types.ts';
import type { RuntimeValues } from '../../definition/values/equality.ts';
import type { Value } from '../../definition/values/values.ts';
import type { WithContexts, WithInstances, WithTesting } from './instance-capabilities.ts';
import type {
  WithEffects,
  WithEncodings,
  WithFutures,
  WithLogs,
  WithRandom,
  WithResources,
  WithStarts,
  WithWeakSide,
} from './run-capabilities.ts';
import type { WithRun } from './run-primitives.ts';

/** Base context every native gets: the call, and the segment it runs in. */
export interface NativeContext {
  /** The extern called, by its declared name. */
  readonly name: string;
  /**
   * The type entry the extern's declared result names (a struct, an enum, `Shared` or `Future`);
   * undefined for any other result, and for a code entry a function bound in its slot replaced.
   */
  readonly resultType: TypeId | undefined;
  /**
   * The extern's signature as its instance has it: what each parameter and its result are, so a
   * native of a generic extern knows which instance it runs for (`/std/json._written<T>`).
   */
  readonly signature: ExternSignature;
  /** The program's types as a run reads them, which the extern's types index. */
  readonly types: readonly RunType[];
  /** `==` and map keys over the program's values (§19.3, §10.2), its maps' tables kept. */
  readonly values: Pick<RuntimeValues, 'entryPosition' | 'entryValue'>;
  /** The instance whose code called the native, as its host names it (§17.1). */
  readonly instance: string;
  /** The content hash of the Definition the instance runs, fixed for its life (§14). */
  readonly version: string;
  /**
   * Milliseconds since the Unix epoch, as `now()` reads them (§14): when the segment started, in an
   * instance, so a segment run again reads the same; the clock, in a live run (proposal 8).
   */
  readonly now: () => bigint;
  /**
   * The changes the native makes to the value of argument `position`, which the extern takes by `&`
   * (§7.3): each in place when nothing else holds it, else in a copy that takes its place
   * (run/holders/lifetimes/index.ts).
   */
  readonly changes: (position: number) => ValueChanges;
  /**
   * Spends `units` of the step's fuel (§14, *Budgets*) for the native's own work, one per element it
   * walks or makes beyond the unit its call costs; out of fuel, the step panics.
   */
  readonly spend: (units: number) => void;
  /** Where every running frame is, innermost first, as an `Error`'s `trace` reads (§12). */
  readonly trace: () => string;
  /**
   * The trace of the code a default gives its value to (§5.2): `trace` without the innermost
   * frame when its entry gives a default.
   */
  readonly callerTrace: () => string;
}

/** Every capability: what the runtime gives each native. */
export type NativeCapabilities = WithFutures &
  WithWeakSide &
  WithResources &
  WithRandom &
  WithEffects &
  WithLogs &
  WithInstances &
  WithTesting &
  WithContexts &
  WithEncodings &
  WithStarts &
  WithRun;

export type FullNativeContext = NativeContext & NativeCapabilities;

/**
 * A native needing `Context`. The runtime calls every native with the full context, so a native
 * or a table of them states only the capabilities it uses and still joins the runtime's.
 */
export type Native<Context = FullNativeContext> = (
  argumentValues: readonly Value[],
  context: Context,
) => Value;

/** A table of natives needing `Context`, by key. */
export type Natives<Context = FullNativeContext> = Readonly<Record<string, Native<Context>>>;

/**
 * The changes a native makes to the array or map it takes by `&`, as `NativeContext.changes` gives
 * them.
 */
export interface ValueChanges {
  readonly push: (items: readonly Value[]) => void;
  /** Removes the last element; it, or undefined for an empty array. */
  readonly pop: () => Value | undefined;
  /** Replaces `count` elements from `start` with `items`. */
  readonly splice: (start: number, count: number, items: readonly Value[]) => void;
  /** Sets `key` to `value`: a key the map holds keeps its place, a new one goes last. */
  readonly setEntry: (key: Value, value: Value) => void;
  /** Deletes `key`'s entry; whether the map had one. */
  readonly deleteEntry: (key: Value) => boolean;
}
