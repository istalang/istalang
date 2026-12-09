/**
 * A Definition's dictionaries (definition/tables/dictionaries.ts) as compiled code reads them: each
 * slot's item in the form an instruction takes it, and each instance a closure.
 *
 * - **Made per run, once,** as the run shares its constants: an instance's closure and a constant
 *   item are values code holds, so each run marks them shared, never counting or changing one.
 * - **Instances are closures** (`closureOf`), one per dictionary, carrying it, or per entry with no
 *   dictionary: what a direct call passes as its callee's closure, a call through a slot calls, a
 *   type's `dispose` (`disposer`) and a start's encoder run as.
 * - **Dictionaries refer to each other in cycles**, so every instance's closure is made before any
 *   item names one.
 */

import type { Dictionary, InstanceReference } from '../../../definition/tables/dictionaries.ts';
import type { Definition } from '../../../definition/tables/index.ts';
import { disposeOf } from '../../../definition/tables/type-facts.ts';
import type { Value } from '../../../definition/values/values.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';

/** A slot's item as code reads it: an index, a switch's order, a value, or an instance's closure. */
type Item = number | readonly number[] | Value;

export class Dictionaries {
  /** Each dictionary's items, by slot: what `d[slot]` reads in a shared entry's code. */
  readonly items: readonly (readonly Item[])[];
  /** Each dictionary's instance, as a closure carrying it. */
  readonly instances: readonly Value[];
  readonly #plain = new Map<number, Value>();
  readonly #share: (value: Value) => void;
  readonly #definition: Pick<Definition, 'dictionaries' | 'types'>;

  /** Of `definition`, its constants read as `constants`, each value made marked by `share`. */
  constructor(
    definition: Pick<Definition, 'dictionaries' | 'types'>,
    constants: readonly Value[],
    share: (value: Value) => void,
  ) {
    this.#share = share;
    this.#definition = definition;
    this.instances = definition.dictionaries.map((dictionary, at) =>
      this.#made({ kind: 'closure', function: dictionary.function, captures: [], dictionary: at }),
    );
    this.items = definition.dictionaries.map((dictionary) => itemsOf(dictionary, constants, this));
  }

  /** The closure `instance` runs as. */
  closureOf(instance: InstanceReference): Value {
    const { function: entry, dictionary } = instance;
    if (dictionary === undefined) {
      return memo(this.#plain, entry, () =>
        this.#made({ kind: 'closure', function: entry, captures: [] }),
      );
    }
    return this.instances[dictionary] ?? unreachable(`No dictionary ${String(dictionary)}.`);
  }

  /** The closure of the `dispose` type entry `type` declares, which its values run as they go. */
  readonly disposer = (type: number): Value | undefined => {
    const dispose = disposeOf(this.#definition.types, type);
    return dispose === undefined ? undefined : this.closureOf(dispose);
  };

  #made(closure: Value): Value {
    this.#share(closure);
    return closure;
  }
}

function itemsOf(
  { items }: Dictionary,
  constants: readonly Value[],
  dictionaries: Dictionaries,
): readonly Item[] {
  return items.map((item): Item => {
    switch (item.kind) {
      case 'type':
        return item.type;
      case 'variant':
        return item.variant;
      case 'targets':
        return item.targets;
      case 'constant':
        return constants[item.constant] ?? unreachable(`No constant ${String(item.constant)}.`);
      case 'instance':
        return dictionaries.closureOf(item);
      default: {
        const unhandled: never = item;
        return unhandled;
      }
    }
  });
}
