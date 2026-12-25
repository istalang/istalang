/**
 * A test's host (§18): a test has no host but its mocks, so every extern of a test's Definition the
 * runtime's natives lack gets a native here. One no mock replaces panics the instance calling it,
 * except a host type's `dispose`, which does nothing: a test has nothing of its host's to release.
 *
 * A type's `dispose` is its extern's wrapper, a code entry (definition/tables/functions.ts), and
 * what would panic is the native that wrapper calls: the extern entry lowered from the same
 * declaration, which is how the two are told to be one function. Rejected: reading the native out
 * of the wrapper's instructions, which would hold this to how a wrapper is written.
 */

import { instanceEntry } from '../../definition/tables/dictionaries.ts';
import type { FunctionDefinition } from '../../definition/tables/functions.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { disposeOf, isResourceType } from '../../definition/tables/type-facts.ts';
import { jsonOfPlain, jsonTypeOf } from '../../definition/values/json-values.ts';
import type { Native, Natives } from '../natives/index.ts';
import { Panic } from '../natives/panic.ts';

/** A native for each extern of `definition` that `natives` lack (the banner). */
export function unmockedExterns(definition: Definition, natives: Natives): Natives {
  const { types, functions } = definition;
  const releasing = new Set(
    types.flatMap((_, type) => {
      const dispose = isResourceType(types, type) ? disposeOf(types, type) : undefined;
      const wrapper =
        dispose === undefined
          ? undefined
          : functions[instanceEntry(definition.dictionaries, dispose)];
      return wrapper === undefined ? [] : [declarationOf(wrapper)];
    }),
  );
  // What a host's function returning nothing gives its wrapper: JSON's null, read as a Unit.
  const nothing: Native = () => jsonOfPlain(null, jsonTypeOf(types));
  return Object.fromEntries(
    functions.flatMap((entry) => {
      if (entry.kind !== 'extern' || Object.hasOwn(natives, entry.key)) {
        return [];
      }
      return [[entry.key, releasing.has(declarationOf(entry)) ? nothing : unmocked(entry.name)]];
    }),
  );
}

/** Where `entry` was declared, which every entry lowered from one declaration shares. */
function declarationOf({ module, span }: FunctionDefinition): string {
  return `${module}:${span.start}:${span.end}`;
}

/** The native of the extern `name` in a test no mock replaced: calling it panics. */
function unmocked(name: string): Native {
  return () => {
    throw new Panic(`No mock replaces ${name}, which a test's host would implement.`);
  };
}
