/**
 * Holders, as compiled code keeps them (ir-first design, decision 5; docs/arch/definition.md,
 * "Holders"): lowering places every hold and let-go, so this module only counts and acts.
 *
 * - **Counted** values reach a disposable: each holder is counted, on the object itself for a run
 *   object and in a WeakMap for a composite, and what loses its last holder is disposed. Values
 *   losing it together go in rounds, the newest object first; what a disposed value held loses its
 *   holder only once that disposal is done, in the next round. A let-go during a round joins it
 *   rather than starting one of its own, but for one `apart` from it: code a disposal runs, a
 *   declared `dispose` or a `Deferred`'s function, whose let-gos are disposed as they happen, as a
 *   running call's are, so before its value is gone (§16), and a `select`'s losers before its
 *   winning case's body (§15.4).
 * - **A panic passed over** (a termination's, `disposingPastPanics`) lets go of what each frame it
 *   unwinds through held (`unwound`), as its compiled code catches it on the way out.
 * - **Disposal is final.** An object is marked disposed as its round takes it, before its `dispose`
 *   runs, and a hold on it counts nothing from then on: whatever reaches it later (a mock recording
 *   its `dispose` call, §18) neither brings it back nor disposes it again as it lets go.
 * - **Heap** values reach none: nothing is counted, but a value given a second holder is marked
 *   shared, for good. A write changes a value in place only while it is unique: counted once, or
 *   never shared. A shared value is copied, its parts then shared or held by the copy too.
 * - **Plain** values are neither: `hold` and `letGo` pass over anything that isn't an object.
 * - A value changed in place forgets what was derived from it (its hash, its map's table, its
 *   depth, the JSON written of it and the host's object of that JSON), so derived data stays
 *   keyed by values that never change under it. The JSON the run wrote values as is kept here
 *   (`written`), each held for good: shared, so no part of it changes in place.
 * - A native builds its result around values it borrowed, where compiled code moves each part in:
 *   its taker `adopt`s it, a composite of counted type it built holding each of its parts in turn.
 */

import { lifetimeOf } from '../../../definition/tables/type-facts.ts';
import type { TypeDefinition, TypeReference } from '../../../definition/tables/types.ts';
import { forgetDepth } from '../../../definition/values/depth.ts';
import type { RuntimeValues } from '../../../definition/values/equality.ts';
import { forgetPlainOf } from '../../../definition/values/json-values.ts';
import {
  type CompositeValue,
  childValues,
  isComposite,
  type Value,
} from '../../../definition/values/values.ts';
import { panicOf } from '../../natives/panic.ts';
import type { Step } from '../objects/reference.ts';
import { RunObject } from '../objects/run-object.ts';
import { WrittenJson } from './written-json.ts';

/** What disposing an object that lost its last holder does: its `dispose`, its stop, its contents. */
export type Disposer = (object: RunObject) => readonly Value[];

const composites = new Set(['tuple', 'struct', 'variant', 'array', 'map', 'closure']);

/** Whether `value` is a composite whose holders a count or a shared mark can follow. */
function isNode(value: Value | undefined): value is CompositeValue {
  return value !== undefined && isComposite(value) && composites.has(value.kind);
}

export class Lifetimes {
  readonly #counts = new WeakMap<object, number>();
  readonly #shared = new WeakSet<object>();
  /** What the run wrote values as (written-json.ts), each `Json` held for good. */
  readonly written = new WrittenJson((json) => this.share(json));
  readonly #dispose: Disposer;
  readonly #types: readonly TypeDefinition[];
  readonly #values: RuntimeValues;
  /** The objects that lost their last holder, waiting for the round collecting them. */
  #zeros: RunObject[] | undefined;
  /** Whether a disposal's panic stops none of the others (`disposingPastPanics`). */
  #passesPanics = false;

  constructor(dispose: Disposer, types: readonly TypeDefinition[], values: RuntimeValues) {
    this.#dispose = dispose;
    this.#types = types;
    this.#values = values;
  }

  /** Another holder of `value`; none of a disposed object, which nothing brings back (§16). */
  readonly hold = (value: Value | undefined): void => {
    if (value instanceof RunObject) {
      if (!value.disposed) {
        value.count += 1;
      }
    } else if (isNode(value)) {
      this.#counts.set(value, (this.#counts.get(value) ?? 0) + 1);
    }
  };

  /**
   * Another holder of `value`, of `type`, which a native gave: a composite of counted type with no
   * count yet is one it built, counted once and holding each of its parts; any other part is held,
   * or shared where it is an in-place value.
   */
  adopt(value: Value | undefined, type: TypeReference): void {
    const pending: [Value | undefined, TypeReference][] = [[value, type]];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const [part, partType] = next;
      const lifetime = lifetimeOf(this.#types, partType);
      if (lifetime === 'inPlace') {
        this.share(part);
      } else if (lifetime === 'counted' && isNode(part) && !this.#counts.has(part)) {
        this.#counts.set(part, 1);
        pending.push(...typedParts(this.#types, part, partType));
      } else if (lifetime === 'counted') {
        this.hold(part);
      }
    }
  }

  /** Another holder of `value`, of `type`: counted, or marked shared where it is in place. */
  keep(value: Value | undefined, type: TypeReference): void {
    const lifetime = lifetimeOf(this.#types, type);
    if (lifetime === 'counted') {
      this.hold(value);
    } else if (lifetime === 'inPlace') {
      this.share(value);
    }
  }

  /** Marks `value`, an in-place value, as having another holder. */
  readonly share = (value: Value | undefined): void => {
    if (isNode(value)) {
      this.#shared.add(value);
    }
  };

  /**
   * One holder fewer of each of `values`, let go of together; disposes what loses its last one, in
   * rounds, so values losing it at one block exit go newest first.
   */
  readonly letGo = (...values: (Value | undefined)[]): void => {
    const outermost = this.#zeros === undefined;
    const zeros = this.#zeros ?? [];
    this.#zeros = zeros;
    for (const value of values) {
      this.#release(value, zeros);
    }
    if (outermost) {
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

  /** Whether `node` has one holder: changing it in place changes no other's value. */
  isUnique(node: Value): boolean {
    if (node instanceof RunObject || !isNode(node)) {
      return true;
    }
    const count = this.#counts.get(node);
    return (count === undefined || count <= 1) && !this.#shared.has(node);
  }

  /**
   * Another holder of `value`, read back from a snapshot: an object is held once more; a composite,
   * which comes back held by this holder alone, is counted once and holds each of its parts in turn.
   */
  adoptRestored(value: Value | undefined): void {
    const pending: (Value | undefined)[] = [value];
    for (let next = pending.pop(); pending.length > 0 || next !== undefined; next = pending.pop()) {
      if (isNode(next) && !this.#counts.has(next)) {
        this.#counts.set(next, 1);
        pending.push(...childValues(next));
      } else {
        this.hold(next);
      }
    }
  }

  /**
   * `node` as its writer may change it: itself when unique; else a copy, whose parts its original
   * shares, the writer letting go of the original for it.
   */
  owned(node: CompositeValue): CompositeValue {
    if (this.isUnique(node)) {
      this.#values.forget(node);
      forgetDepth(node);
      forgetPlainOf(node);
      this.written.forget(node);
      return node;
    }
    const copy = copiedNode(node, this.#values);
    for (const child of childValues(copy)) {
      if (isNode(child) && this.#counts.has(child)) {
        this.hold(child);
      } else if (child instanceof RunObject) {
        if (child.count > 0) {
          this.hold(child);
        }
      } else {
        this.share(child);
      }
    }
    if (this.#counts.has(node)) {
      this.#counts.set(copy, 1);
      this.letGo(node);
    }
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
    for (const [part, position] of path) {
      const children = (node as unknown as Record<string, Value[]>)[part] ?? [];
      const next = this.owned(children[position] as CompositeValue);
      children[position] = next;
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
    const [part, position] = last;
    const children = (node as unknown as Record<string, Value[]>)[part] ?? [];
    const replaced = children[position] ?? null;
    children[position] = value;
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

  /** Lets go of `value` into `zeros`: a counted composite losing its last holder lets go of its parts. */
  #release(first: Value | undefined, zeros: RunObject[]): void {
    const pending: (Value | undefined)[] = [first];
    for (
      let value = pending.pop();
      pending.length > 0 || value !== undefined;
      value = pending.pop()
    ) {
      if (value instanceof RunObject) {
        releaseObject(value, zeros);
      } else if (isNode(value)) {
        pending.push(...this.#releasedNode(value));
      }
    }
  }

  /** Lets go of the composite `node`; the parts it held, should that be its last holder. */
  #releasedNode(node: CompositeValue): readonly Value[] {
    const count = this.#counts.get(node);
    if (count === undefined) {
      return [];
    }
    this.#counts.set(node, count - 1);
    return count === 1 ? childValues(node) : [];
  }

  /** Disposes `zeros` in rounds, newest first, what each held losing it in the round after. */
  #collect(zeros: RunObject[]): void {
    while (zeros.length > 0) {
      const round = zeros.splice(0).sort((first, second) => second.object - first.object);
      const released: Value[] = [];
      for (const object of round) {
        object.disposed = object.endsWithDisposal;
        released.push(...this.#dispose(object));
      }
      for (const value of released) {
        this.#release(value, zeros);
      }
    }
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

/** The parts of `node`, of `type`, each with its type; a closure's captures, untyped, are held as functions are. */
function typedParts(
  types: readonly TypeDefinition[],
  node: CompositeValue,
  type: TypeReference,
): [Value, TypeReference][] {
  const function_: TypeReference = {
    kind: 'function',
    parameters: [],
    result: { kind: 'primitive', name: 'Unit' },
  };
  const of = (values: readonly Value[], typeAt: (at: number) => TypeReference | undefined) =>
    values.map((value, at): [Value, TypeReference] => [value, typeAt(at) ?? function_]);
  if (type.kind === 'tuple' && node.kind === 'tuple') {
    return of(node.elements, (at) => type.elements[at]);
  }
  const entry = type.kind === 'named' ? types[type.type] : undefined;
  switch (entry?.kind) {
    case 'alias':
      return typedParts(types, node, entry.type);
    case 'struct':
      return node.kind === 'struct' ? of(node.fields, (at) => entry.fields[at]?.type) : [];
    case 'enum':
      return node.kind === 'variant'
        ? of(node.fields, (at) => entry.variants[node.variant]?.fields[at]?.type)
        : [];
    case 'extern':
      return node.kind === 'array' || node.kind === 'map'
        ? of(childValues(node), (at) => itemTypeOf(types, type, at))
        : [];
    default:
      return of(childValues(node), () => undefined);
  }
}

/**
 * The type of item `at` of a collection of `type`, an array's or a map's, taking its items in turn:
 * an array's elements, or a map's keys and values alternately.
 */
function itemTypeOf(
  types: readonly TypeDefinition[],
  type: TypeReference,
  at: number,
): TypeReference | undefined {
  const entry = type.kind === 'named' ? types[type.type] : undefined;
  if (entry?.kind === 'alias') {
    return itemTypeOf(types, entry.type, at);
  }
  return entry?.kind === 'extern' ? entry.arguments[at % entry.arguments.length] : undefined;
}

/** A shallow copy of `node`, its parts in a list of their own. */
function copiedNode(node: CompositeValue, values: RuntimeValues): CompositeValue {
  switch (node.kind) {
    case 'tuple':
    case 'array':
      return { ...node, elements: [...node.elements] };
    case 'struct':
    case 'variant':
      return { ...node, fields: [...node.fields] };
    case 'map':
      return values.copiedMap(node);
    case 'closure':
      return { ...node, captures: [...node.captures] };
    default:
      return node;
  }
}
