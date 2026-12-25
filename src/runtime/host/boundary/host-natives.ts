/**
 * The externs a host implements (§17.2, §17.3), as natives: a host writes each against JSON, by the
 * extern's key, and this module adapts it to the runtime's native seam. The program calls each
 * through a compiled wrapper (docs/arch/boundary.md), so the values crossing here are always the
 * json module's `Json`.
 *
 * - A host extern takes and gives JavaScript JSON values, what `JSON.parse` of the text gives but
 *   with every integer a `bigint` (definition/values/json-values.ts), so a host needs nothing of
 *   the runtime's value shapes.
 * - An extern returning a `Future` is live (proposal 8, Rule 9; the checker refuses any other), so
 *   only a live run calls one, which waits in memory: its wrapper passes it the run's pending
 *   future it awaits, which the host fills through the resolver it takes, `call.resolver()`, when
 *   it can; or, taking none, gives back a promise of the JSON, which fills it as it settles. A resolver
 *   taken is the future's one producer: a promise given back as well, as an `async` extern's is,
 *   resolves nothing, though its rejection panics while nothing resolved the future. Anything else
 *   it gives back is its result.
 * - A live resolver is one-shot: a second `resolve` is a bug, which panics the run however it
 *   stands, even in the step that finishes it, and `tryResolve` says whether it took the value, for
 *   races. Its `onCancel` callbacks are called once its future goes, or its run ends, before the code
 *   got a value, one it took included, which a host then takes back; after that it takes nothing; one registered later is called at once, and one that throws panics the run,
 *   never the host, the others still called.
 * - A resolver the host lets go of unresolved panics its run, naming the extern. No deterministic
 *   disposal reaches a host's objects, so the runtime learns it as JavaScript collects the resolver
 *   (`FinalizationRegistry`): maybe late, never wrongly, since each of its functions holds it. A
 *   live extern that gives back no promise and takes no resolver dropped it at once.
 * - A result JSON can't hold, or a promise that rejects, is a bug in the host, so it panics the run
 *   (§12), as a result of the wrong type does in the wrapper. Every such panic carries the trace
 *   of where the extern was called (runtime/natives/run-capabilities.ts `HostFilling`).
 * - One shape for every host (§17.3): an extern takes its arguments spread, as JavaScript calls
 *   any function, then what it is told about the call (`HostCall`), which a host needing no
 *   resolver or instance leaves off. So an `ista run --host` module's default export, an
 *   `istalang/live` start's externs and a host runtime's are the same objects, never adapted.
 *   The call's place is after the arguments, so a host function with an optional or rest last
 *   parameter receives it there, and a wrapper of externs passes it on as the last argument.
 *   Rejected: the arguments as one array before the call, which a `--host` module, spec §17.3's
 *   plain functions, would need adapting to; and the call as `this`, which arrow functions,
 *   how hosts are written, can't take.
 */

import { hasRole } from '../../../definition/tables/type-facts.ts';
import {
  JsonError,
  jsonOfPlain,
  jsonTypeOf,
  plainOfJson,
} from '../../../definition/values/json-values.ts';
import type { Value } from '../../../definition/values/values.ts';
import type { Native, NativeContext, Natives } from '../../natives/index.ts';
import { Panic } from '../../natives/panic.ts';
import type { HostFilling, WithEffects, WithFutures } from '../../natives/run-capabilities.ts';
import { Refusal } from '../../refusal.ts';

/** What a host extern is told about the call it runs. */
export interface HostCall {
  /** The instance or live run calling, as the host named it in `start`. */
  readonly instance: string;
  /** The identity of the program calling (§14 `runtime.version()`), whose externs a host binds. */
  readonly program: string;
  /**
   * The key of this call in an instance, the same when its segment runs again, which a host makes
   * its effect idempotent by, together with the extern and its arguments: a segment run again with
   * other answers from the host may make another call at the same key. None in a live run (§17.3).
   */
  readonly effect: string | undefined;
  /**
   * The resolver of the live future an extern returning a `Future` gives a live run, taken while
   * the extern runs; the same one each time.
   */
  readonly resolver: () => HostResolver;
}

/** A live future's resolver, as a host resolves it with JSON (proposal 8, Rule 9). */
export interface HostResolver {
  /** Resolves the future with `value`; a second time panics the run, after `onCancel` nothing. */
  readonly resolve: (value: unknown) => void;
  /**
   * Resolves the future with `value` unless it resolved or was cancelled; whether it took it. One it took may still go
   * unused, which `onCancel` tells.
   */
  readonly tryResolve: (value: unknown) => boolean;
  /** Has `callback` called once if the future goes, or its run ends, before the code gets its value. */
  readonly onCancel: (callback: () => void) => void;
}

/**
 * An extern a host implements, against JSON: the extern's arguments, then the `HostCall`. Each
 * host types its own parameters, which only the program's compiled extern guarantees, so a
 * function of any parameters fits.
 */
type HostExtern = (...arguments_: never[]) => unknown;

/** `extern` called as the runtime calls every host extern: its arguments, then the `HostCall`. */
export const callHostExtern = (
  extern: HostExtern,
  arguments_: readonly unknown[],
  call: HostCall,
): unknown => (extern as (...given: readonly unknown[]) => unknown)(...arguments_, call);

/** A host's externs, by key: `/pkg/purchase.chargeCard(String, Int)`, `/pkg/purchase.approvalDeadline`. */
export type HostExterns = Readonly<Record<string, HostExtern>>;

type HostContext = NativeContext & WithFutures & WithEffects;

/** Fails the wait of each resolver its host let go of unresolved. */
const dropped = new FinalizationRegistry<() => void>((fail) => {
  fail();
});

/**
 * `natives`, the runtime's own, with the externs `host` implements beside them, which every runtime
 * binds a program's externs to; a Refusal for a key `natives` has, such as `/std/time.now()`, which the
 * host would replace.
 */
export function withHost(natives: Natives, host: HostExterns): Natives {
  const shadowed = Object.keys(host).filter((key) => Object.hasOwn(natives, key));
  if (shadowed.length > 0) {
    throw new Refusal(
      'reservedName',
      `The runtime implements ${shadowed.join(', ')} itself, so a host can't.`,
    );
  }
  return { ...natives, ...hostNatives(host) };
}

/** `host` as natives, by the same keys. */
function hostNatives(host: HostExterns): Natives<HostContext> {
  return Object.fromEntries(Object.entries(host).map(([key, extern]) => [key, hostNative(extern)]));
}

function hostNative(extern: HostExtern): Native<HostContext> {
  return (values, context) => {
    const shape = jsonTypeOf(context.types);
    const read = (plain: unknown) => jsonOfPlain(plain, shape);
    const filled = fillsFuture(context)
      ? context.futures.filling(values.at(-1) ?? null)
      : undefined;
    const passed = filled === undefined ? values : values.slice(0, -1);
    let taken: HostResolver | undefined;
    let running = true;
    const call: HostCall = {
      instance: context.instance,
      program: context.version,
      effect: context.effects.key(),
      resolver: () => {
        if (!running || filled === undefined) {
          throw new Panic(`The host's ${context.name} took a resolver for no future of its call.`);
        }
        taken ??= hostResolverOf(filled, read, context.name);
        return taken;
      },
    };
    let given: unknown;
    try {
      given = callHostExtern(
        extern,
        passed.map((value) => plainOfJson(value, shape)),
        call,
      );
    } finally {
      running = false;
    }
    if (filled === undefined) {
      return fitting(given, read);
    }
    if (given instanceof Promise) {
      given.then(
        (plain: unknown) => {
          if (taken === undefined) {
            fillWith(filled, plain, read);
          }
        },
        (reason: unknown) => {
          const why = reason instanceof Error ? reason.message : String(reason);
          filled.fail(new Panic(`The host's ${context.name} rejected: ${why}`, { cause: reason }));
        },
      );
    } else if (taken === undefined) {
      throw new Panic(
        `The host's ${context.name} gave no promise and took no resolver, though it returns a Future.`,
      );
    }
    return null;
  };
}

/**
 * Whether the extern called fills a future: its wrapper passes it last, the pending future of the
 * run's it awaits (lowering/synthesized/boundary/host-externs.ts).
 */
function fillsFuture({ signature, types }: NativeContext): boolean {
  const last = signature.parameters.at(-1);
  return last?.kind === 'named' && !hasRole(types, last.type, 'json');
}

/** `filled` as the host resolves it, with JSON `read` reads, for the extern `name`. */
function hostResolverOf(
  filled: HostFilling,
  read: (plain: unknown) => Value,
  name: string,
): HostResolver {
  const host = new JsonResolver(filled, read, name);
  dropped.register(host, failWhenDropped(filled, name));
  return host;
}

/**
 * A host future's resolver as its host holds it, taking JSON. Each of its functions holds the
 * whole, so a host keeping only `resolve` keeps it from being collected as dropped.
 */
class JsonResolver implements HostResolver {
  readonly #filled: HostFilling;
  readonly #read: (plain: unknown) => Value;
  readonly #name: string;

  constructor(filled: HostFilling, read: (plain: unknown) => Value, name: string) {
    this.#filled = filled;
    this.#read = read;
    this.#name = name;
  }

  readonly resolve = (value: unknown): void => {
    if (this.#filled.state() === 'resolved') {
      this.#filled.misused(new Panic(`The host's ${this.#name} resolved its future twice.`));
      return;
    }
    fillWith(this.#filled, value, this.#read);
  };

  readonly tryResolve = (value: unknown): boolean => fillWith(this.#filled, value, this.#read);

  readonly onCancel = (callback: () => void): void => {
    this.#filled.onCancel(callback);
  };
}

/**
 * What fails `filled` once its host let go of it. It is made here, apart from the host's resolver,
 * since a closure sharing that one's scope would keep it alive and never let it go.
 */
function failWhenDropped(filled: HostFilling, name: string): () => void {
  return () => {
    filled.fail(new Panic(`The host's ${name} dropped its resolver unresolved.`));
  };
}

/**
 * Fills `filled` with `plain` as `read` reads it, or fails it when JSON can't hold it; whether it
 * took the value.
 */
function fillWith(filled: HostFilling, plain: unknown, read: (plain: unknown) => Value): boolean {
  let value: Value;
  try {
    value = fitting(plain, read);
  } catch (error) {
    if (!(error instanceof Panic)) {
      throw error;
    }
    filled.fail(error);
    return false;
  }
  return filled.fill(value);
}

/** What the host gave, `read` as a value; a panic when JSON can't hold it. */
function fitting(given: unknown, read: (plain: unknown) => Value): Value {
  try {
    return read(given);
  } catch (error) {
    if (error instanceof JsonError) {
      throw new Panic(`The host gave what JSON can't hold: ${error.message}`, { cause: error });
    }
    throw error;
  }
}
