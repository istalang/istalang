/**
 * A revision's tables and inputs by name (index.ts): a later revision finds what an earlier one
 * read by the name it was made under, so a name is held once.
 */

import { unreachable } from '../../unreachable.ts';

/** The value `registry`, a revision's tables or inputs, holds by `name`. */
export function named<Value>(registry: ReadonlyMap<string, Value>, name: string): Value {
  return registry.get(name) ?? unreachable(`No table or input is named ${name}.`);
}

/** Adds `value` to `registry`, a revision's tables or inputs, by a `name` it holds nothing by. */
export function register<Value>(registry: Map<string, Value>, name: string, value: Value): void {
  if (registry.has(name)) {
    unreachable(`Two tables or inputs of one revision are named ${name}.`);
  }
  registry.set(name, value);
}
