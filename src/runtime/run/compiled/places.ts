/**
 * Places (§7.3) as compiled code reads and writes them: a root, a register's value, a cell or a
 * reference, and a path of steps below it (../objects/steps.ts). Codegen knows each place's root
 * kind, so it calls the helper of that kind and nothing branches on it here.
 *
 * - Writing one changes each value along the path in place where it is unique, else in a copy that
 *   takes its place (holders/lifetimes/index.ts `withPart`): a register's root is the new value
 *   given back, a cell's is changed inside the cell. A write through a reference doesn't count the
 *   running lends' holds above its slot (holders/lifetimes/lends.ts).
 * - A reference is a cell and a path into its value, so a place rooted at a register has none to
 *   refer into: lowering gives a `&` of a local its own cell.
 * - **A lend** (proposal 25B, rule 7) is a reference to an element: it finds its element first,
 *   then opens its path and holds the containers on it below the lend it was made from; every
 *   access through it, and its end, panic where a missed write broke it (holders/lifetimes/
 *   lends.ts). A reference made from a lent one checks the same lend.
 * - **Writing through a reference** has one home here (`storeReference`, `opened`, which natives
 *   change through): the lend checked, and the running lends' holds above its place not counted.
 */

import type { RuntimeValues } from '../../../definition/values/equality.ts';
import type { CompositeValue, Value } from '../../../definition/values/values.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { Lifetimes } from '../holders/lifetimes/index.ts';
import type { Cell } from '../objects/cell.ts';
import { Reference, type Step } from '../objects/reference.ts';
import { partAt } from '../objects/steps.ts';

/** What a place is rooted at. */
type PlaceRoot = 'register' | 'cell' | 'reference';

/** The helpers compiled code reads and writes places with, over the run's lifetimes. */
export class Places {
  readonly #lifetimes: Lifetimes;
  readonly #values: RuntimeValues;

  constructor(lifetimes: Lifetimes, values: RuntimeValues) {
    this.#lifetimes = lifetimes;
    this.#values = values;
  }

  /**
   * Panics where `reference` is lent and its place changed under it, before anything reads or
   * writes through it (holders/lifetimes/lends.ts).
   */
  readonly checked = (reference: Reference): void => {
    if (reference.lend !== undefined) {
      this.#lifetimes.lends.check(reference.lend);
    }
  };

  /** The value at a reference's place, as a native taking it by `&` reads it. */
  readonly deref = (reference: Reference): Value => {
    this.checked(reference);
    return this.#valueAt(reference.cell.value, reference.path);
  };

  /** The value at `path` in the place a root of `kind` in `root` reaches. */
  readonly load = (kind: PlaceRoot, root: Value, path: readonly Step[]): Value => {
    switch (kind) {
      case 'register':
        return this.#valueAt(root, path);
      case 'cell':
        return this.#valueAt((root as unknown as Cell).value, path);
      case 'reference': {
        const reference = root as unknown as Reference;
        return this.#valueAt(this.deref(reference), path);
      }
      default: {
        const unhandled: never = kind;
        return unhandled;
      }
    }
  };

  /** `root`, a register's value, with `value` moved into its part at `path`: the root's new value. */
  readonly storeRegister = (
    root: Value,
    path: readonly Step[],
    value: Value,
    counted: boolean,
  ): Value => this.#lifetimes.withPart(root, path, value, { counted });

  /** Moves `value` into the part at `path` of `cell`'s value. */
  readonly storeCell = (
    cell: Cell,
    path: readonly Step[],
    value: Value,
    counted: boolean,
  ): void => {
    cell.value = this.#lifetimes.withPart(cell.value, path, value, { counted });
  };

  /** Moves `value` into the part at `path` of the place `reference` refers to. */
  readonly storeReference = (
    reference: Reference,
    path: readonly Step[],
    value: Value,
    counted: boolean,
  ): void => {
    this.checked(reference);
    const { cell } = reference;
    cell.value = this.#lifetimes.withPart(cell.value, [...reference.path, ...path], value, {
      counted,
      lentAbove: reference.path.length,
    });
  };

  /**
   * The value at `reference`'s place made its writer's to change, as a native taking it by `&`
   * changes it: every value on the way opened from its cell down (`Lifetimes.opened`), the running
   * lends' holds above its place not counted.
   */
  readonly opened = (reference: Reference): CompositeValue => {
    this.checked(reference);
    const { cell, path } = reference;
    const { root, node } = this.#lifetimes.opened(cell.value, path, path.length);
    cell.value = root;
    return node;
  };

  /** A reference to the place at `path` of a cell or of another reference's place. */
  readonly reference = (kind: PlaceRoot, root: Value, path: readonly Step[]): Reference => {
    const { cell, path: base, lend } = this.#base(kind, root);
    return new Reference(cell, [...base, ...path], lend);
  };

  /**
   * A reference lent to a call, to the element at `path` of a cell or of another reference's
   * place: its path opened down to the slot, which must stand there, and every container on it
   * held until `endLend`.
   */
  readonly lend = (kind: PlaceRoot, root: Value, path: readonly Step[]): Reference => {
    const { cell, path: base, lend: outer } = this.#base(kind, root);
    const whole = [...base, ...path];
    this.#valueAt(cell.value, whole);
    // The checker approved the lend, so its opening, like a write through it, counts no running
    // lend's hold on its containers: a sibling lend of the same call shares them.
    const containers = this.#lifetimes.openedAlong(cell.value, whole.slice(0, -1), whole.length);
    cell.value = containers[0] ?? null;
    const held = containers.slice(outer?.reach ?? 0);
    return new Reference(cell, whole, this.#lifetimes.lends.begin(held, outer));
  };

  /** Ends the lend of `reference`, panicking where its place changed under it, and lets go of its holds. */
  readonly endLend = (reference: Reference): void => {
    this.#lifetimes.lends.end(reference.lend ?? unreachable('A lend ends a reference never lent.'));
  };

  /** What a place rooted at `root`, a cell or a reference, starts from: a cell, a path into it and the lend it checks. */
  #base(kind: PlaceRoot, root: Value): Pick<Reference, 'cell' | 'path' | 'lend'> {
    if (kind === 'cell') {
      return { cell: root as unknown as Cell, path: [], lend: undefined };
    }
    if (kind === 'reference') {
      const outer = root as unknown as Reference;
      this.checked(outer);
      return outer;
    }
    return unreachable('A place rooted at a register has no cell to refer into.');
  }

  #valueAt(root: Value, path: readonly Step[]): Value {
    let value = root;
    for (const step of path) {
      value = partAt(value, step, this.#values);
    }
    return value;
  }
}
