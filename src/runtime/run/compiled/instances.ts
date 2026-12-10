/**
 * Instances as closures (definition/tables/dictionaries.ts): what a direct call passes as its
 * callee's closure, a call through a slot calls, a type's `dispose` and a start's encoder run as.
 *
 * - **One closure per instance, per run,** made the first time code or a table asks for it and
 *   marked shared, as compiled code's constants are: code holds it, never counting or changing it.
 * - Compiled code makes its dictionaries' instances itself as it is instantiated (codegen/emit.ts,
 *   `ofDictionaries`), so a closure a table names is the one code holds; a dictionary names its
 *   entry there, and nowhere else.
 */

import type { FunctionId } from '../../../definition/table-ids.ts';
import type { InstanceReference } from '../../../definition/tables/instance-reference.ts';
import { closureValue } from '../../../definition/values/builders.ts';
import type { Value } from '../../../definition/values/values.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';

export class Instances {
  readonly #entries = new Map<FunctionId, Value>();
  #dictionaries: readonly Value[] = [];
  readonly #share: (value: Value) => void;

  /** Closures marked by `share` as they are made. */
  constructor(share: (value: Value) => void) {
    this.#share = share;
  }

  /** The closure entry `entry`, which no instances share, runs as. */
  readonly ofEntry = (entry: FunctionId): Value =>
    memo(this.#entries, entry, () => this.#shared(closureValue(entry, [])));

  /** The closures of the dictionaries' instances, by dictionary, each of the entry `entries` gives. */
  readonly ofDictionaries = (entries: readonly FunctionId[]): readonly Value[] => {
    this.#dictionaries = entries.map((entry, dictionary) =>
      this.#shared(closureValue(entry, [], dictionary)),
    );
    return this.#dictionaries;
  };

  /** The closure `instance` runs as. */
  of(instance: InstanceReference): Value {
    return instance.kind === 'entry'
      ? this.ofEntry(instance.function)
      : (this.#dictionaries[instance.dictionary] ??
          unreachable(`No dictionary ${String(instance.dictionary)} instantiated.`));
  }

  #shared(closure: Value): Value {
    this.#share(closure);
    return closure;
  }
}
