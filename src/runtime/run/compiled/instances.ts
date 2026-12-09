/**
 * Instances as closures (definition/tables/dictionaries.ts): what a direct call passes as its
 * callee's closure, a call through a slot calls, a type's `dispose` and a start's encoder run as.
 *
 * - **One closure per instance, per run,** made the first time code or a table asks for it and
 *   marked shared, as compiled code's constants are: code holds it, never counting or changing it.
 * - Compiled code makes its dictionaries' instances and items itself as it is instantiated
 *   (codegen/emit.ts), through `closureOf`, so a closure a table names is the one code holds.
 */

import type { InstanceReference } from '../../../definition/tables/instance-reference.ts';
import type { Value } from '../../../definition/values/values.ts';
import { memo } from '../../../foundation/structures/memo/index.ts';

export class Instances {
  readonly #closures = new Map<string, Value>();
  readonly #share: (value: Value) => void;

  /** Closures marked by `share` as they are made. */
  constructor(share: (value: Value) => void) {
    this.#share = share;
  }

  /** The closure the instance of entry `entry`, of `dictionary` where it is shared, runs as. */
  readonly closureOf = (entry: number, dictionary?: number): Value =>
    memo(this.#closures, `${entry}/${dictionary ?? ''}`, () => {
      const closure: Value =
        dictionary === undefined
          ? { kind: 'closure', function: entry, captures: [] }
          : { kind: 'closure', function: entry, captures: [], dictionary };
      this.#share(closure);
      return closure;
    });

  /** The closure `instance` runs as. */
  of({ function: entry, dictionary }: InstanceReference): Value {
    return this.closureOf(entry, dictionary);
  }
}
