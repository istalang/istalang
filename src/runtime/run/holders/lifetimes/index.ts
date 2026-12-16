/**
 * Holders, as compiled code keeps them (ir-first design, decision 5; docs/arch/definition.md,
 * "Holders"): lowering places every hold and let-go, so this module only counts and acts.
 *
 * - **One counted class.** Every heap value is counted but what lives behind a seam (a handle's
 *   state, a host's value): a run object on itself, a composite node on the node (node-counts.ts).
 *   A write changes a node in place only while it has one holder; else it copies it, the copy's
 *   parts held by the copy too. So one mechanism answers "may this write happen in place". A copy
 *   spends a unit of the step's fuel per part it copies (§14, *Budgets*).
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
 *   a run object made uncounted, its type reaching no disposable, is never counted.
 * - A value changed in place forgets what was derived from it (its hash, its depth, the JSON
 *   written of it and the host's object of that JSON), so derived data stays keyed by values that
 *   never change under it. A map's key table stays: the in-place writes of its entries keep it.
 * - **What a native gives** may be a value it built or a part of its arguments: its taker `adopt`s
 *   it. A node just built (held by none) is held once and holds each of its parts in turn; a node
 *   something holds already is held once more. What a native removed from a collection is handed
 *   to its call, and its result takes it over where it holds it, rather than holding it again.
 * - **A test's holder mode** (`HolderTestMode`) copies on every write, even a node with one
 *   holder, which value semantics can't tell apart; tells the test of each node a write copies; or
 *   has each commit audit every count (count-audit.ts).
 * - **A test build checks copies' causes** (copy-causes.ts): `cloned`, `clone`'s holder, is a copy
 *   of its own, so a write copying an `Array` or `Map` another holder shares fails.
 */

import { forgetDepth } from '../../../../definition/values/depth.ts';
import type { RuntimeValues } from '../../../../definition/values/equality.ts';
import { forgetPlainOf } from '../../../../definition/values/json-values.ts';
import { copied } from '../../../../definition/values/replacing.ts';
import {
  type CompositeValue,
  childValues,
  type Value,
  withChildValues,
} from '../../../../definition/values/values.ts';
import { pushAll } from '../../../../foundation/structures/collections/stack.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { panicOf } from '../../../natives/panic.ts';
import type { Fuel } from '../../executions/fuel.ts';
import { Reference, type Step } from '../../objects/reference.ts';
import type { RunObject } from '../../objects/run-object.ts';
import { partAt, replacedAt } from '../../objects/steps.ts';
import { checkCopyCause } from './copy-causes.ts';
import { Lends } from './lends.ts';
import { hasOneHolder, heldOnce, isFresh, isNode, pinned } from './node-counts.ts';
import { holdOnce, released } from './releases.ts';
import { WrittenJson } from './written-json.ts';

/** What disposing an object that lost its last holder does: its `dispose`, its stop, its contents. */
export type Disposer = (object: RunObject) => readonly Value[];

/**
 * What a test asks of a run's holders, beyond counting them: how its writes treat a node with one
 * holder, and what is checked of its counts and copies. Every run but a test's asks nothing.
 */
export interface HolderTestMode {
  /** Whether every write copies, even a node nothing else holds. */
  readonly copiesEveryWrite?: boolean;
  /** Told of each node a write copied, since something else held it or every write copies. */
  readonly copied?: (node: CompositeValue) => void;
  /** Whether each commit audits every count against what holds it (count-audit.ts). */
  readonly audits?: boolean;
  /** Whether a write copying a node other holders share fails unless `clone` made them (copy-causes.ts). */
  readonly checksCopyCauses?: boolean;
}

/**
 * How a part is written (`withPart`): whether the value it replaces is counted, so let go of, and
 * the length of the reference written through, whose path's running lends' holds don't count.
 */
export interface PartWrite {
  readonly counted: boolean;
  readonly lentAbove?: number;
}

export class Lifetimes {
  /** What the run wrote values as (written-json.ts), each `Json` pinned. */
  readonly written = new WrittenJson((json) => this.pin(json));
  /** The lends running now, whose holds a write through a reference may not count (lends.ts). */
  readonly lends: Lends;
  readonly #dispose: Disposer;
  readonly #values: RuntimeValues;
  /** The step's fuel (executions/fuel.ts), which a copy spends a unit of per part it copies. */
  /** Spends the fuel what it copies costs (§14, *Budgets*). */
  readonly #spend: Fuel['spend'];
  /** What the test running it asks of its holders, if one does. */
  readonly testMode: HolderTestMode;
  /** The objects that lost their last holder, waiting for the round collecting them. */
  #zeros: RunObject[] | undefined;
  /**
   * Where a let-go outside every round gathers what lost its last holder, empty between let-gos:
   * most let-gos dispose nothing, so they allocate nothing either.
   */
  readonly #idle: RunObject[] = [];
  /** Whether a disposal's panic stops none of the others (`disposingPastPanics`). */
  #passesPanics = false;

  constructor(
    dispose: Disposer,
    values: RuntimeValues,
    spend: Fuel['spend'],
    testMode: HolderTestMode = {},
  ) {
    this.#dispose = dispose;
    this.#values = values;
    this.#spend = spend;
    this.testMode = testMode;
    this.lends = new Lends(this);
  }

  /** Another holder of `value`; none of a disposed object, which nothing brings back (§16). */
  readonly hold = holdOnce;

  /**
   * `clone`'s holder of `value`, given back: another holder of it, the cause of the copy a write
   * then pays; in a test build checking copies' causes, a copy of its own (copy-causes.ts).
   */
  readonly cloned = (value: Value | undefined): Value | undefined => {
    if (this.testMode.checksCopyCauses === true && value !== undefined) {
      return this.adopt(copied(value));
    }
    holdOnce(value);
    return value;
  };

  /**
   * Another holder of `value`, which was built here or given by a native or a snapshot: a node
   * built and held by none yet is held once and holds each of its parts in turn; anything held
   * already is held once more (`hold`). What a native removed from a collection is handed over to
   * it (`handedOver`): each it holds takes over the collection's holder instead, and the rest are
   * let go of, as nothing holds them now. Gives `value`.
   */
  adopt<Given extends Value | undefined>(value: Given, handedOver: readonly Value[] = []): Given {
    if (handedOver.length === 0) {
      this.#held(value, heldOnce, undefined);
      return value;
    }
    // Counted by value, once, so a walk over many parts with many removed stays linear.
    const untaken = new Map<Value, number>();
    for (const each of handedOver) {
      untaken.set(each, (untaken.get(each) ?? 0) + 1);
    }
    this.#held(value, heldOnce, untaken);
    this.letGo(...[...untaken].flatMap(([left, times]) => new Array(times).fill(left)));
    return value;
  }

  /**
   * Pins `value`: held for good, by a holder that never lets go of it, so it never changes in
   * place. What was built here and held by none yet (a constant, an instance's closure) is pinned
   * whole, since nothing lets go of any part of it either.
   */
  readonly pin = (value: Value | undefined): void => {
    if (isNode(value) && isFresh(value)) {
      this.#held(value, pinned, undefined);
    } else if (isNode(value)) {
      pinned(value);
    }
  };

  /**
   * Another holder of `value`, the one walk of adopting and pinning: a node built here and held by
   * none yet counted as `mark` says, and each of its parts, held by it, in turn; anything held
   * already held once more; a value `handedOver` still counts taking over the holder it had, one
   * count fewer (`adopt`).
   */
  #held(
    value: Value | undefined,
    mark: (node: CompositeValue) => void,
    handedOver: Map<Value, number> | undefined,
  ): void {
    const pending: (Value | undefined)[] = [value];
    for (let next = pending.pop(); pending.length > 0 || next !== undefined; next = pending.pop()) {
      const handed = next === undefined ? undefined : handedOver?.get(next);
      if (handed !== undefined) {
        if (handed === 1) {
          handedOver?.delete(next as Value);
        } else {
          handedOver?.set(next as Value, handed - 1);
        }
      } else if (isNode(next) && isFresh(next)) {
        mark(next);
        pushAll(pending, childValues(next));
      } else {
        this.hold(next);
      }
    }
  }

  /**
   * One holder fewer of each of `values`, let go of together; disposes what loses its last one, in
   * rounds, so values losing it at one block exit go newest first.
   */
  readonly letGo = (...values: (Value | undefined)[]): void => {
    const zeros = this.#zeros ?? this.#idle;
    for (const value of values) {
      released(value, zeros);
    }
    if (zeros === this.#idle && zeros.length > 0) {
      const round = zeros.splice(0);
      this.#zeros = round;
      try {
        this.#collect(round);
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
   * passed over, ending the lends among them unchecked: a termination disposes everything (§12).
   * Any other panic freezes the instance as it stood, letting go of nothing.
   */
  readonly unwound = (error: unknown, ...values: (Value | undefined)[]): void => {
    if (this.passesPanics && panicOf(error) !== undefined) {
      this.lends.unwound(
        values.flatMap((value) =>
          value instanceof Reference && value.lend !== undefined ? [value.lend] : [],
        ),
      );
      this.letGo(...values);
    }
  };

  /**
   * Whether a write may change `node` in place: it has one holder, so no other's value changes, and
   * writes don't all copy.
   */
  changesInPlace(node: Value, lent = 0): boolean {
    return this.testMode.copiesEveryWrite !== true && (!isNode(node) || hasOneHolder(node, lent));
  }

  /**
   * `node` as its writer may change it: itself when it has one holder, not counting `lent` holds of
   * the running lends (lends.ts); else a copy, whose parts its original shares, the writer's
   * holder, and those lends', moving from the original to the copy.
   */
  owned(node: CompositeValue, lent = 0): CompositeValue {
    if (this.changesInPlace(node, lent)) {
      this.#values.forget(node);
      forgetDepth(node);
      forgetPlainOf(node);
      this.written.forget(node);
      return node;
    }
    if (this.testMode.checksCopyCauses === true) {
      checkCopyCause(node, lent);
    }
    this.testMode.copied?.(node);
    this.#spend(childValues(node).length);
    const copy =
      node.kind === 'map' ? this.#values.copiedMap(node) : withChildValues(node, childValues(node));
    for (const child of childValues(copy)) {
      this.hold(child);
    }
    heldOnce(copy);
    this.letGo(node);
    if (lent > 0) {
      this.lends.movedTo(node, copy);
      for (let moved = 0; moved < lent; moved += 1) {
        this.hold(copy);
        this.letGo(node);
      }
    } else {
      this.lends.broke(node);
    }
    return copy;
  }

  /**
   * `root` with each value along `path` made its writer's to change (`owned`), from the root down,
   * since a value is unique only while everything above it is: the root its holder takes, and the
   * value at the path's end. A write through a reference whose path is `lentAbove` steps long
   * doesn't count the running lends' holds on the nodes above its slot (lends.ts).
   */
  opened(
    root: Value,
    path: readonly Step[],
    lentAbove = 0,
  ): { readonly root: CompositeValue; readonly node: CompositeValue } {
    const nodes = this.openedAlong(root, path, lentAbove);
    return {
      root: nodes[0] ?? unreachable('A path opens its root.'),
      node: nodes.at(-1) ?? unreachable('A path opens its root.'),
    };
  }

  /** Each node `opened` makes its writer's, from the root down to the one at the path's end. */
  openedAlong(root: Value, path: readonly Step[], lentAbove = 0): readonly CompositeValue[] {
    const lentOn = (stepped: Value, depth: number) =>
      depth < lentAbove ? this.lends.holdsOn(stepped) : 0;
    let node = this.owned(root as CompositeValue, lentOn(root, 0));
    const nodes = [node];
    for (const [depth, step] of path.entries()) {
      const part = partAt(node, step, this.#values);
      const next = this.owned(part as CompositeValue, lentOn(part, depth + 1));
      if (next !== part) {
        replacedAt(node, step, next, this.#values);
      }
      nodes.push(next);
      node = next;
    }
    return nodes;
  }

  /**
   * `root` with the value at `path` replaced by `value`, moved in, each value along the path
   * changed in place where unique (`opened`, through a reference `lentAbove` steps long); the value
   * replaced let go of when `counted`.
   */
  withPart(root: Value, path: readonly Step[], value: Value, written: PartWrite): Value {
    const last = path.at(-1);
    if (last === undefined) {
      this.#replaced(root, written.counted);
      return value;
    }
    const { root: own, node } = this.opened(root, path.slice(0, -1), written.lentAbove);
    this.#replaced(replacedAt(node, last, value, this.#values), written.counted);
    return own;
  }

  /** `replaced`, a value a write took out of its place: a lend holding it broken, let go of when `counted`. */
  #replaced(replaced: Value, counted: boolean): void {
    this.lends.broke(replaced);
    if (counted) {
      this.letGo(replaced);
    }
  }

  /** Disposes `zeros` in rounds, newest first, what each held losing it in the round after. */
  #collect(zeros: RunObject[]): void {
    while (zeros.length > 0) {
      const round = zeros.splice(0).sort((first, second) => second.object - first.object);
      const releasedByRound: Value[] = [];
      for (const object of round) {
        object.disposed = true;
        releasedByRound.push(...this.#dispose(object));
      }
      for (const value of releasedByRound) {
        released(value, zeros);
      }
    }
  }
}
