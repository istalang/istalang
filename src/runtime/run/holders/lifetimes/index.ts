/**
 * Holders, as compiled code keeps them (ir-first design, decision 5; docs/arch/definition.md,
 * "Holders"): lowering places every hold and let-go, so this module only counts and acts.
 *
 * - **One counted class.** Every heap value is counted but what lives behind a seam (a handle's
 *   state, a host's value): a run object on itself, a composite node on the node (node-counts.ts).
 *   A write changes a node in place only while it has one holder; else it copies it, the copy's
 *   parts held by the copy too. So one mechanism answers "may this write happen in place".
 * - **What loses its last holder** lets go of what it held: a run object is disposed, a node
 *   releases its parts. Objects losing it together go in rounds, the newest first; what a disposed
 *   object held loses its holder only once that disposal is done, in the next round. A let-go
 *   during a round joins it rather than starting one of its own, but for one `apart` from it: code
 *   a disposal runs, a declared `dispose` or a `Deferred`'s function, whose let-gos are disposed as
 *   they happen, as a running call's are, so before its value is gone (§16), and a `select`'s losers
 *   before its winning case's body (§15.4).
 * - **A panic passed over** (a termination's, `disposingPastPanics`) lets go of what each frame it
 *   unwinds through held (`unwound`), as its compiled code catches it on the way out.
 * - **Disposal is final.** An object is marked disposed as its round takes it, before its `dispose`
 *   runs, and a hold on it counts nothing from then on: whatever reaches it later (a mock recording
 *   its `dispose` call, §18) neither brings it back nor disposes it again as it lets go.
 * - **Pinned holders** never let go: the constant pool, the instances' closures, the JSON the run
 *   wrote values as (`written`). A pinned node is never changed in place.
 * - **Plain** values are neither: `hold` and `letGo` pass over anything that isn't an object, and
 *   a run object whose type reaches no disposable is never counted.
 * - A value changed in place forgets what was derived from it (its hash, its map's table, its
 *   depth, the JSON written of it and the host's object of that JSON), so derived data stays
 *   keyed by values that never change under it.
 * - **What a native gives** may be a value it built or a part of its arguments: its taker `adopt`s
 *   it. A node just built (held by none) is held once and holds each of its parts in turn; a node
 *   something holds already is held once more. What a native removed from a collection is handed
 *   to its call, and its result takes it over where it holds it, rather than holding it again.
 * - **Copying on every write**, a test's mode (`Writes`), copies even a node with one holder, which
 *   value semantics can't tell apart; a test may be told of each node a write copies.
 */

import { lifetimeOf } from '../../../../definition/tables/type-facts.ts';
import type { RunType, TypeReference } from '../../../../definition/tables/types.ts';
import { forgetDepth } from '../../../../definition/values/depth.ts';
import type { RuntimeValues } from '../../../../definition/values/equality.ts';
import { forgetPlainOf } from '../../../../definition/values/json-values.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
  withChildValues,
} from '../../../../definition/values/values.ts';
import { pushAll } from '../../../../foundation/structures/stack.ts';
import { panicOf } from '../../../natives/panic.ts';
import { partsAlong, type Step } from '../../objects/reference.ts';
import { RunObject } from '../../objects/run-object.ts';
import {
  hasOneHolder,
  heldFirst,
  heldOnce,
  isCountedObject,
  isFresh,
  isNode,
  pinned,
  releasedParts,
} from './node-counts.ts';
import { itemTypeOf, typedParts } from './typed-parts.ts';
import { WrittenJson } from './written-json.ts';

/** What disposing an object that lost its last holder does: its `dispose`, its stop, its contents. */
export type Disposer = (object: RunObject) => readonly Value[];

/** How a run's writes treat a node with one holder (`Lifetimes`), which only a test chooses. */
export interface Writes {
  /** Whether every write copies, even a node nothing else holds. */
  readonly copiesEveryWrite: boolean;
  /** Told of each node a write copied, since something else held it or every write copies. */
  readonly copied?: (node: CompositeValue) => void;
  /** Whether each commit audits every count against what holds it (count-audit.ts). */
  readonly audits?: boolean;
}

/** Writes in place where a node has one holder, as every run but a test's does. */
const inPlaceWrites: Writes = { copiesEveryWrite: false };

export class Lifetimes {
  /** What the run wrote values as (written-json.ts), each `Json` pinned. */
  readonly written = new WrittenJson((json) => this.pin(json));
  readonly #dispose: Disposer;
  readonly #types: readonly RunType[];
  readonly #values: RuntimeValues;
  /** How its writes treat a node with one holder, and whether its commits audit counts. */
  readonly writes: Writes;
  /** The objects that lost their last holder, waiting for the round collecting them. */
  #zeros: RunObject[] | undefined;
  /** Whether a disposal's panic stops none of the others (`disposingPastPanics`). */
  #passesPanics = false;

  constructor(
    dispose: Disposer,
    types: readonly RunType[],
    values: RuntimeValues,
    writes: Writes = inPlaceWrites,
  ) {
    this.#dispose = dispose;
    this.#types = types;
    this.#values = values;
    this.writes = writes;
  }

  /** Another holder of `value`; none of a disposed object, which nothing brings back (§16). */
  readonly hold = holdOnce;

  /**
   * Another holder of `value`, of `type`, which a native gave: a node just built is held once and
   * holds each of its parts in turn, any other node once more, a run object when its type is
   * counted. A value in `handedOver`, which the native removed from a collection, takes over the
   * collection's holder instead, and leaves the list.
   */
  adopt(value: Value | undefined, type: TypeReference, handedOver: Value[] = []): void {
    const pending: [Value | undefined, TypeReference][] = [[value, type]];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const [part, partType] = next;
      const handed = handedOver.indexOf(part as Value);
      if (handed >= 0) {
        handedOver.splice(handed, 1);
      } else if (isNode(part) && isFresh(part)) {
        heldFirst(part);
        pushAll(pending, typedParts(this.#types, part, partType));
      } else if (isNode(part) || lifetimeOf(this.#types, partType) === 'counted') {
        this.hold(part);
      }
    }
  }

  /** Another holder of `value`, of `type`, when values of its type are counted. */
  keep(value: Value | undefined, type: TypeReference): void {
    if (lifetimeOf(this.#types, type) === 'counted') {
      this.hold(value);
    }
  }

  /**
   * Pins `value`: held for good, by a holder that never lets go of it, so it never changes in
   * place. What was built here and held by none yet (a constant, an instance's closure) is pinned
   * whole, since nothing lets go of any part of it either; a part something holds already is held
   * once more, by the part pinned around it.
   */
  readonly pin = (value: Value | undefined): void => {
    if (!isNode(value)) {
      return;
    }
    const pending: Value[] = isFresh(value) ? [...childValues(value)] : [];
    pinned(value);
    for (let next = pending.pop(); pending.length > 0 || next !== undefined; next = pending.pop()) {
      if (isNode(next) && isFresh(next)) {
        pushAll(pending, childValues(next));
        pinned(next);
      } else if (next instanceof RunObject ? isCountedObject(next) : isNode(next)) {
        this.hold(next);
      }
    }
  };

  /**
   * Another holder of `value`, built here of nodes held by none and of values something holds:
   * each node just built is held once and holds its parts in turn, anything else is held once more;
   * a run object only where `counts` says its holders are counted. Gives `value` back.
   */
  adoptBuilt<Given extends Value | undefined>(
    value: Given,
    counts: (object: RunObject) => boolean = isCountedObject,
  ): Given {
    const pending: (Value | undefined)[] = [value];
    for (let next = pending.pop(); pending.length > 0 || next !== undefined; next = pending.pop()) {
      if (next instanceof RunObject) {
        if (counts(next)) {
          this.hold(next);
        }
      } else if (isNode(next) && isFresh(next)) {
        heldFirst(next);
        pushAll(pending, childValues(next));
      } else if (isNode(next)) {
        heldOnce(next);
      }
    }
    return value;
  }

  /**
   * One holder fewer of each of `values`, let go of together; disposes what loses its last one, in
   * rounds, so values losing it at one block exit go newest first.
   */
  readonly letGo = (...values: (Value | undefined)[]): void => {
    const round = this.#zeros;
    if (round !== undefined) {
      for (const value of values) {
        released(value, round);
      }
      return;
    }
    const zeros: RunObject[] = [];
    for (const value of values) {
      released(value, zeros);
    }
    if (zeros.length > 0) {
      this.#zeros = zeros;
      try {
        this.#collect(zeros);
      } finally {
        this.#zeros = undefined;
      }
    }
  };

  /** Runs `cleanup`, whose let-gos are each collected at once, in rounds of their own. */
  apart(cleanup: () => void): void {
    const outer = this.#zeros;
    this.#zeros = undefined;
    try {
      cleanup();
    } finally {
      this.#zeros = outer;
    }
  }

  /**
   * Runs `release`, a disposal panicking within it stopping none of the others: terminating an
   * instance disposes everything it holds (§12).
   */
  disposingPastPanics(release: () => void): void {
    this.#passesPanics = true;
    try {
      release();
    } finally {
      this.#passesPanics = false;
    }
  }

  /** Whether a disposal's panic is passed over now, its disposal going on (§12). */
  get passesPanics(): boolean {
    return this.#passesPanics;
  }

  /**
   * Lets go of `values`, what a frame held as `error` unwinds through it, where its panic is
   * passed over: a termination disposes everything (§12). Any other panic freezes the instance
   * as it stood, letting go of nothing.
   */
  readonly unwound = (error: unknown, ...values: (Value | undefined)[]): void => {
    if (this.passesPanics && panicOf(error) !== undefined) {
      this.letGo(...values);
    }
  };

  /**
   * Whether a write may change `node` in place: it has one holder, so no other's value changes, and
   * writes don't all copy.
   */
  changesInPlace(node: Value): boolean {
    return !this.writes.copiesEveryWrite && (!isNode(node) || hasOneHolder(node));
  }

  /**
   * `node` as its writer may change it: itself when it has one holder; else a copy, whose parts
   * its original shares, the writer's holder moving from the original to the copy.
   */
  owned(node: CompositeValue): CompositeValue {
    if (this.changesInPlace(node)) {
      this.#values.forget(node);
      forgetDepth(node);
      forgetPlainOf(node);
      this.written.forget(node);
      return node;
    }
    this.writes.copied?.(node);
    const copy =
      node.kind === 'map' ? this.#values.copiedMap(node) : withChildValues(node, childValues(node));
    for (const child of childValues(copy)) {
      if (child instanceof RunObject ? isCountedObject(child) : isNode(child)) {
        this.hold(child);
      }
    }
    heldFirst(copy);
    this.letGo(node);
    return copy;
  }

  /**
   * `root` with each value along `path` made its writer's to change (`owned`), from the root down,
   * since a value is unique only while everything above it is: the root its holder takes, and the
   * value at the path's end.
   */
  opened(
    root: Value,
    path: readonly Step[],
  ): { readonly root: CompositeValue; readonly node: CompositeValue } {
    const own = this.owned(root as CompositeValue);
    let node = own;
    for (const step of path) {
      const children = partsAlong(node, step);
      const next = this.owned(children[step.index] as CompositeValue);
      children[step.index] = next;
      node = next;
    }
    return { root: own, node };
  }

  /**
   * `root` with the value at `path` replaced by `value`, moved in, each value along the path
   * changed in place where unique (`opened`); the value replaced let go of when `counted`.
   */
  withPart(root: Value, path: readonly Step[], value: Value, counted: boolean): Value {
    const last = path.at(-1);
    if (last === undefined) {
      if (counted) {
        this.letGo(root);
      }
      return value;
    }
    const { root: own, node } = this.opened(root, path.slice(0, -1));
    const children = partsAlong(node, last);
    const replaced = children[last.index] ?? null;
    children[last.index] = value;
    if (counted) {
      this.letGo(replaced);
    }
    return own;
  }

  /**
   * Another holder of each of `items`, which a native puts into a collection of `type`: each kept
   * by its own type (`keep`), an array's element type, a map's key and value types in turn.
   */
  keepItems(items: readonly Value[], type: TypeReference): void {
    items.forEach((item, at) => {
      const itemType = itemTypeOf(this.#types, type, at);
      if (itemType !== undefined) {
        this.keep(item, itemType);
      }
    });
  }

  /** Disposes `zeros` in rounds, newest first, what each held losing it in the round after. */
  #collect(zeros: RunObject[]): void {
    while (zeros.length > 0) {
      const round = zeros.splice(0).sort((first, second) => second.object - first.object);
      const releasedByRound: Value[] = [];
      for (const object of round) {
        object.disposed = object.endsWithDisposal;
        releasedByRound.push(...this.#dispose(object));
      }
      for (const value of releasedByRound) {
        released(value, zeros);
      }
    }
  }
}

/** Lets go of `value` into `zeros`: a node losing its last holder lets go of its parts. */
function released(first: Value | undefined, zeros: RunObject[]): void {
  if (first instanceof RunObject) {
    releaseObject(first, zeros);
    return;
  }
  // Most let-gos leave their node held by another: no walk, nothing allocated.
  const parts = isNode(first) ? releasedParts(first) : [];
  if (parts.length === 0) {
    return;
  }
  const pending: Value[] = [];
  pushParts(pending, parts);
  for (let value = pending.pop(); value !== undefined; value = pending.pop()) {
    if (value instanceof RunObject) {
      releaseObject(value, zeros);
    } else if (isNode(value)) {
      pushParts(pending, releasedParts(value));
    }
  }
}

/** Pushes the composite ones of `parts`: a primitive part has no holders to let go of. */
function pushParts(pending: Value[], parts: readonly Value[]): void {
  for (const part of parts) {
    if (typeof part === 'object' && part !== null) {
      pending.push(part);
    }
  }
}

/** Another holder of `value`; none of a disposed object, which nothing brings back (§16). */
function holdOnce(value: Value | undefined): void {
  if (value instanceof RunObject) {
    if (!value.disposed) {
      value.count += 1;
    }
  } else if (isNode(value)) {
    heldOnce(value);
  }
}

/** Lets go of `object`, a counted one into `zeros` once it loses its last holder. */
function releaseObject(object: RunObject, zeros: RunObject[]): void {
  if (object.count > 0) {
    object.count -= 1;
    if (object.count === 0) {
      zeros.push(object);
    }
  }
}
