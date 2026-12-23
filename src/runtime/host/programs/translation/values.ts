/**
 * The values of a snapshot in the running program's terms (index.ts): each laid out as its type is
 * now, by what plan.ts finds, with what is gathered on the way: the objects and nodes they reach,
 * what the running program has no counterpart of, and what only its code can finish.
 *
 * - **An object is translated once, however often it is named,** by whoever drains `pending`; a
 *   node as it is first named, so one nothing names any more is dropped.
 * - **A field to compute** (§5.2) makes its row a node of its own, the field empty meanwhile, so
 *   what completes it (settle.ts) finds the one value every holder shares.
 * - **A struct a shared struct's cell holds** is laid out by the shared struct's row: its own type
 *   is an anonymous one, whose key its fields alone make, so it changes as they do. Laid out anew,
 *   it is written in place, as nothing else it could share a node with is laid out so.
 * - Recursive: a persisted value nests only so deep (definition/values/depth.ts).
 */

import type { ClosureTarget } from '../../../../definition/references.ts';
import {
  type InstanceReference,
  instanceRunning,
} from '../../../../definition/tables/instance-reference.ts';
import {
  closureValue,
  externValue,
  handleTo,
  mapValue,
  structValue,
  variantValue,
} from '../../../../definition/values/builders.ts';
import {
  type ClosureOf,
  type CompositeValue,
  childValues,
  isComposite,
  type Value,
  withChildValues,
} from '../../../../definition/values/values.ts';
import type { MapOf } from '../../../../foundation/language/values/index.ts';
import { pushAll } from '../../../../foundation/structures/collections/stack.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Refusal } from '../../../refusal.ts';
import type { PersistedObject } from '../../instances/snapshot/format.ts';
import type { FieldPlan, InstancePlan, LegendPlan, RowPlan } from './plan.ts';
import type { Unfinished } from './translated.ts';
import { Unmapped } from './unmapped.ts';

export class ValueTranslation {
  readonly plan: LegendPlan;
  /** The snapshot's objects as the older program wrote them, by id. */
  readonly older: ReadonlyMap<number, PersistedObject>;
  /** The weak references whose `disposed()` was asked for, by their targets, kept with those. */
  readonly #watching: ReadonlyMap<number, number>;
  /** What the running program has no counterpart of. */
  readonly missing = new Set<string>();
  /** The objects reached and still to translate. */
  readonly pending: PersistedObject[] = [];
  /** The nodes reached, translated, by id. */
  readonly nodes = new Map<number, Value>();
  /** The nodes with fields still to compute, by id. */
  readonly unfinished = new Map<number, Unfinished>();
  /** The nodes that are maps whose keys' type lost a field. */
  readonly rekeyed: number[] = [];
  /** The objects a dropped field held that disposing must see. */
  readonly released = new Set<number>();
  readonly #reached = new Set<number>();
  /** How many rows translated so far lost a field, and the nodes holding one, by id. */
  #lost = 0;
  readonly #losing = new Set<number>();
  #lastId: number;

  /** `objects`' values, read by `plan`; a node made here takes an id past theirs and `serial`. */
  constructor(objects: readonly PersistedObject[], serial: number, plan: LegendPlan) {
    this.plan = plan;
    this.older = new Map(objects.map((each) => [each.id, each]));
    this.#watching = new Map(
      objects.flatMap((each) =>
        each.kind === 'weakReference' &&
        each.target !== undefined &&
        each.whenDisposed !== undefined
          ? [[each.target, each.id]]
          : [],
      ),
    );
    this.#lastId = objects.reduce((last, { id }) => Math.max(last, id), serial);
  }

  /** `planned`, unless the running program has none, which the refusal then names. */
  found<Planned>(planned: Planned | Unmapped): Planned | undefined {
    if (planned instanceof Unmapped) {
      this.missing.add(planned.what);
      return undefined;
    }
    return planned;
  }

  instance(target: ClosureTarget): InstancePlan | undefined {
    return this.found(this.plan.instance(target));
  }

  reference(reference: InstanceReference): InstanceReference {
    const target =
      reference.kind === 'entry'
        ? { function: reference.function }
        : this.plan.targetOf(reference.dictionary);
    const planned = this.instance(target);
    return planned === undefined
      ? reference
      : instanceRunning(planned.runs.function, planned.runs.dictionary);
  }

  type(type: number): number {
    return this.found(this.plan.type(type)) ?? type;
  }

  /** Object `id`, translated too. */
  readonly object = (id: number): number => {
    const object = this.older.get(id);
    if (object === undefined) {
      throw new Refusal('snapshotMismatch', `The snapshot names no object ${String(id)}.`);
    }
    if (!this.#reached.has(id)) {
      this.#reached.add(id);
      this.pending.push(object);
      const watching = this.#watching.get(id);
      if (watching !== undefined) {
        this.object(watching);
      }
    }
    return id;
  };

  /** `value` in the running program's terms. */
  readonly value = (value: Value): Value => {
    if (!isComposite(value)) {
      return value;
    }
    switch (value.kind) {
      case 'struct':
        return this.#laidOut(this.plan.row(value.type, 0), value.fields, (fields) =>
          structValue(this.type(value.type), fields),
        );
      case 'variant':
        return this.#laidOut(
          this.plan.row(value.type, value.variant),
          value.fields,
          (fields, { row }) => variantValue(this.type(value.type), row, fields),
        );
      case 'closure':
        return this.#closure(value);
      case 'extern':
        return externValue(this.type(value.type), value.payload);
      case 'handle':
        return handleTo(this.#named(value.object));
      case 'map':
        return this.#map(value);
      default:
        return withChildValues(value, childValues(value).map(this.value));
    }
  };

  /** What a cell of the older shared struct `type` holds, `value`, by its declaration now. */
  sharedValue(type: number, value: Value): Value {
    const plan = this.plan.row(type, 0);
    if (!(plan instanceof Unmapped) && plan.unchanged) {
      return this.value(value);
    }
    const struct = this.whole(value);
    if (struct?.kind !== 'struct') {
      throw new Refusal('snapshotMismatch', "The snapshot's shared struct holds no struct.");
    }
    return this.#laidOut(plan, struct.fields, (fields) =>
      structValue(this.found(this.plan.sharedValue(type)) ?? struct.type, fields),
    );
  }

  /** The composite the older `value` is, or names as a node. */
  whole(value: Value | undefined): CompositeValue | undefined {
    if (value === undefined || !isComposite(value)) {
      return undefined;
    }
    const node = value.kind === 'handle' ? this.older.get(value.object) : undefined;
    return node?.kind === 'node' ? this.whole(node.value) : value;
  }

  /** Notes what `values`, which the running program keeps no more, hold that disposing must see. */
  leave(values: readonly Value[]): void {
    const pending = [...values];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
      const whole = this.whole(next);
      if (whole?.kind === 'handle') {
        this.#release(whole.object);
      } else if (whole !== undefined) {
        pushAll(pending, childValues(whole));
      }
    }
  }

  /** Notes that object `id` lost a holder; a shared struct's that nothing disposes just goes. */
  #release(id: number): void {
    const object = this.older.get(id);
    const plain =
      object?.kind === 'cell' &&
      object.shared !== undefined &&
      !this.plan.disposable(object.shared);
    if (!plain) {
      this.released.add(this.object(id));
    }
  }

  /** What a handle names: a node every value naming it shares, or a run object. */
  #named(id: number): number {
    const node = this.older.get(id);
    if (node?.kind !== 'node') {
      return this.object(id);
    }
    if (!this.nodes.has(id)) {
      const before = this.#lost;
      this.nodes.set(id, this.value(node.value));
      if (this.#lost > before) {
        this.#losing.add(id);
      }
    } else if (this.#losing.has(id)) {
      this.#lost += 1;
    }
    return id;
  }

  /** `map` translated: a node of its own, for its keys to be told apart again, if they lost any. */
  #map({ entries }: MapOf<Value>): Value {
    const before = this.#lost;
    const keys = entries.map(([key]) => this.value(key));
    const lost = this.#lost > before;
    const map = mapValue(entries.map(([, value], at) => [keys[at] ?? null, this.value(value)]));
    if (!lost) {
      return map;
    }
    const id = this.#node(map);
    this.rekeyed.push(id);
    return handleTo(id);
  }

  /** The id of a new node holding `value`. */
  #node(value: Value): number {
    this.#lastId += 1;
    this.nodes.set(this.#lastId, value);
    return this.#lastId;
  }

  #closure(closure: ClosureOf<Value>): Value {
    const plan = this.instance(closure);
    if (plan === undefined) {
      return closure;
    }
    this.leave(plan.left.map((from) => partAt(closure.captures, from)));
    const captures = plan.captures.map((from) => this.value(partAt(closure.captures, from)));
    return closureValue(plan.runs.function, captures, 0, plan.runs.dictionary);
  }

  /** The older row of `fields`, laid out as `planned` says and `built`. */
  #laidOut(
    planned: RowPlan | Unmapped,
    given: readonly Value[],
    built: (fields: Value[], plan: RowPlan) => Value,
  ): Value {
    const plan = this.found(planned);
    if (plan === undefined) {
      return null;
    }
    this.leave(plan.left.map((from) => partAt(given, from)));
    this.#lost += plan.left.length;
    const value = built(
      plan.fields.map((field) => this.#field(field, given)),
      plan,
    );
    const missing = plan.fields.flatMap(({ kind }, at) => (kind === 'default' ? [at] : []));
    if (missing.length === 0) {
      return value;
    }
    const id = this.#node(value);
    const defaults = plan.defaults ?? unreachable('A default is of a row computing it.');
    this.unfinished.set(id, { missing, defaults, of: plan.name });
    return handleTo(id);
  }

  #field(field: FieldPlan, given: readonly Value[]): Value {
    switch (field.kind) {
      case 'field':
        return this.value(partAt(given, field.from));
      case 'none':
        return variantValue(field.type, field.variant, []);
      case 'default':
        return null;
      default: {
        const unhandled: never = field;
        return unhandled;
      }
    }
  }
}

function partAt(parts: readonly Value[], at: number): Value {
  const part = parts[at];
  if (part === undefined) {
    throw new Refusal('snapshotMismatch', 'The snapshot holds a value missing a part.');
  }
  return part;
}
