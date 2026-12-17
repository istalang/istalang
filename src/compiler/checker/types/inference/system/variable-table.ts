/**
 * The variables a system holds (index.ts), beside their bounds: each one's call, the types given
 * some outright, those atop their own construct's result, and those a body's locals hold open for
 * their uses (proposal 21, Rule 3); and how one system's table takes on another's or hands back to
 * the one it began as a copy of. Its revision only grows, so beside the bounds'
 * (bounding/bounds/index.ts) it names the system's state.
 */

import type { OpenKey, Type } from '../../type/index.ts';
import type { CallVariables } from '../variables.ts';

export class VariableTable {
  /** Each variable's call: the variables it is one of. */
  readonly #calls = new Map<OpenKey, CallVariables>();
  /** The types given, by variable: written type arguments, and what a receiver gave. */
  readonly #given = new Map<OpenKey, Type>();
  /** The variables a body's locals hold open for their uses (`holdOpen`), as tables copy them. */
  readonly #heldOpen = new Set<OpenKey>();
  /** The variables taken on from a system lent to this one (`borrow`), whose own they stay. */
  readonly #borrowed = new Set<OpenKey>();
  /** The variables atop their own construct's result (`yieldsAtTop`), which rule 2 doesn't choose. */
  readonly #atTop = new Set<OpenKey>();
  /** Counts calls added, types given and tables adopted. */
  #revision = 0;

  get revision(): number {
    return this.#revision;
  }

  /** The types given, by variable. */
  get given(): ReadonlyMap<OpenKey, Type> {
    return this.#given;
  }

  /** The variables atop their own construct's result. */
  get atTop(): ReadonlySet<OpenKey> {
    return this.#atTop;
  }

  /** Adds a call's `variables`, those standing for its parameters `given` taken as given. */
  add(variables: CallVariables, given: ReadonlyMap<OpenKey, Type>): void {
    for (const variable of variables.variables) {
      this.#calls.set(variable, variables);
    }
    for (const [variable, type] of variables.byVariable(given)) {
      this.#given.set(variable, type);
    }
    this.#revision += 1;
  }

  /** Takes `type` as given for `variable` from here on, as a method's receiver gives it. */
  give(variable: OpenKey, type: Type): void {
    this.#given.set(variable, type);
    this.#revision += 1;
  }

  /** Whether `key` is one of the table's variables. */
  has(key: OpenKey): boolean {
    return this.#calls.has(key);
  }

  /** The call `variable` is one of the variables of. */
  callOf(variable: OpenKey): CallVariables | undefined {
    return this.#calls.get(variable);
  }

  /** The table's variables. */
  keys(): IterableIterator<OpenKey> {
    return this.#calls.keys();
  }

  /** Notes `variables` atop their own construct's result. */
  yieldsAtTop(variables: Iterable<OpenKey>): void {
    for (const variable of variables) {
      this.#atTop.add(variable);
    }
  }

  /** Notes `variables` as a body's locals hold them open for their uses. */
  holdOpen(variables: Iterable<OpenKey>): void {
    for (const variable of variables) {
      this.#heldOpen.add(variable);
    }
  }

  isHeldOpen(variable: OpenKey): boolean {
    return this.#heldOpen.has(variable);
  }

  /** Notes every variable so far as borrowed: the table's system was lent another's. */
  borrowAll(): void {
    for (const variable of this.#calls.keys()) {
      this.#borrowed.add(variable);
    }
  }

  /** Whether `variable` was borrowed: the table's system was lent the one it belongs to. */
  isBorrowed(variable: OpenKey): boolean {
    return this.#borrowed.has(variable);
  }

  /** Whether another system settles `variable`, so this one holds it open: a local's, or borrowed. */
  settledElsewhere(variable: OpenKey): boolean {
    return this.#heldOpen.has(variable) || this.#borrowed.has(variable);
  }

  /**
   * Takes on `other`'s variables, the types given them, and which stand atop, are held open or
   * borrowed.
   */
  adopt(other: VariableTable): void {
    this.holdOpen(other.#heldOpen);
    for (const variable of other.#borrowed) {
      this.#borrowed.add(variable);
    }
    for (const [variable, call] of other.#calls) {
      this.#calls.set(variable, call);
    }
    for (const [variable, type] of other.#given) {
      this.#given.set(variable, type);
    }
    this.yieldsAtTop(other.#atTop);
    this.#revision += 1;
  }

  /**
   * Hands `base` the calls of the variables of its own this table leaves `open`, which `base` then
   * holds open, and the types given `base`'s variables it hasn't, as `solved` makes them: `base`'s
   * variables after.
   */
  handBack(
    base: VariableTable,
    open: ReadonlySet<OpenKey>,
    solved: (type: Type) => Type,
  ): ReadonlySet<OpenKey> {
    for (const variable of open) {
      const call = this.#calls.get(variable);
      if (call !== undefined) {
        base.#calls.set(variable, call);
      }
    }
    base.#revision += 1;
    const held = new Set(base.#calls.keys());
    for (const variable of held) {
      const given = this.#given.get(variable);
      if (given !== undefined && !base.#given.has(variable)) {
        base.give(variable, solved(given));
      }
    }
    base.holdOpen(open);
    return held;
  }
}
