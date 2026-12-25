/**
 * The capabilities a native reaches the running instance through, one per part of it: its futures
 * and host fillings (§17.2), weak references and resources (§16), random source and log (§19.2),
 * the JSON it wrote values as (§17.4), and which start of its program a function value is
 * (§19.2); the run's own primitives are run-primitives.ts's.
 */

import type { TypeId } from '../../definition/table-ids.ts';
import type { TypeReference } from '../../definition/tables/types.ts';
import type { Value } from '../../definition/values/values.ts';
import type { LogRecord } from '../instance-state.ts';
import type { Panic } from './panic.ts';

/** The futures the runtime makes for an extern returning one (§17.2). */
interface NativeFutures {
  /** A future that resolves at `at`, in milliseconds since the Unix epoch (`time.at`). */
  readonly timer: (at: bigint) => Value;
  /** How a host fills `future`, the pending future its extern's call gives (§17.2). */
  readonly filling: (future: Value) => HostFilling;
}

/**
 * How a host fills the future its extern gives: once, with its value, which arrives as a turn of
 * its own; or by failing it, which panics the run; unless the future was disposed first, or
 * its run ended, which cancels it, a value filled that the run hasn't taken included, and calls the host's `onCancel` callbacks. Every panic it makes carries the trace of
 * where the extern was called.
 */
export interface HostFilling {
  /** Fills the future with `value`, unless it was filled or cancelled; whether it took it. */
  readonly fill: (value: Value) => boolean;
  /** Fails the future with `panic` unless it was filled or cancelled: its run panics. */
  readonly fail: (panic: Panic) => void;
  /** Panics its run with `panic` however the future stands: whoever fills it misused it. */
  readonly misused: (panic: Panic) => void;
  /** Has `callback` called once the future is cancelled, at once if it was; a throw is a misuse. */
  readonly onCancel: (callback: () => void) => void;
  readonly state: () => ResolverState;
}

/** Whether a resolver waits for its value, took one or failed, or lost its future first. */
type ResolverState = 'pending' | 'resolved' | 'cancelled';

/**
 * The running instance's weak references (§16). A referent is a handle to a disposable, and each
 * has one weak reference, which holds nothing.
 */
interface NativeWeakSide {
  /** The weak reference to `referent`. */
  readonly reference: (referent: Value) => Value;
  /** A handle to what `weak` refers to, until it is disposed. */
  readonly target: (weak: Value) => Value | undefined;
  /** A future that resolves when the referent of `weak` is disposed, already resolved once it was. */
  readonly watch: (weak: Value) => Value;
}

/**
 * The running instance's resources (§16): values of a host type a `dispose` makes disposable, each
 * an object holding its host's JSON, `payload`, made as the value arrives from the host.
 */
interface NativeResources {
  /** A new resource of the host type entry `type`, holding `payload`; a handle to it. */
  readonly create: (type: TypeId, payload: unknown) => Value;
  /** What the resource `handle` points at holds. */
  readonly payloadOf: (handle: Value) => unknown;
}

/** The running instance's random source (§19.2 `random`, ../random-draws.ts). */
interface NativeRandom {
  /** The next draw, 32 bytes; a segment that runs again draws the same ones (§14). */
  readonly draw: () => Uint8Array;
}

/** The effects the host makes for the running instance (§17.3). */
interface NativeEffects {
  /**
   * The key of the next one: the instance's name and the next number of its sequence, as a draw
   * takes, so a segment run again keys its calls alike; none in a live run, which nothing runs again.
   */
  readonly key: () => string | undefined;
}

/**
 * The running instance's log (§19.2 `log`): a record joins its segment's, stamped with the instance
 * and the segment's start time, and reaches the host only once the segment commits.
 */
interface NativeLogs {
  readonly write: (entry: Omit<LogRecord, 'instance' | 'time'>) => void;
}

/**
 * The JSON the running instance wrote values as (runtime/run/holders/lifetimes/written-json.ts),
 * which `json.encode` gives again for a value written as the same type and unchanged since. A test
 * world keeps none.
 */
export interface NativeEncodings {
  /** The `Json` `value` was written as, a `type`; undefined if it wasn't, or isn't kept. */
  readonly of: (value: Value, type: TypeReference) => Value | undefined;
  /** Keeps `json` as what `value` was written as, a `type`. */
  readonly remember: (value: Value, type: TypeReference, json: Value) => void;
}

export interface WithFutures {
  readonly futures: NativeFutures;
}
export interface WithWeakSide {
  readonly weak: NativeWeakSide;
}
export interface WithResources {
  readonly resources: NativeResources;
}
export interface WithRandom {
  readonly random: NativeRandom;
}
export interface WithEffects {
  readonly effects: NativeEffects;
}
export interface WithLogs {
  readonly logs: NativeLogs;
}
export interface WithEncodings {
  readonly encodings: NativeEncodings;
}

/** Which start of the running program a function value is (../run/start-keys.ts). */
interface NativeStarts {
  /** The key of the start `value` is; undefined for a value that is none. */
  readonly keyOf: (value: Value) => string | undefined;
}

export interface WithStarts {
  readonly starts: NativeStarts;
}
