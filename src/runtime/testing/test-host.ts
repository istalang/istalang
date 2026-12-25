/**
 * A test's host (§18): a test has no host but its mocks, so every extern of a test's Definition the
 * runtime's natives lack gets a native here. One no mock replaces panics the instance calling it,
 * except a host type's `dispose`, which does nothing: a test has nothing of its host's to release.
 *
 * A type's `dispose` is its extern's wrapper, a code entry, and what would panic is the native that
 * wrapper calls (docs/arch/boundary.md): the externs the wrapper refers to, found by the walk that
 * finds every reference of a Definition (definition/references.ts). Rejected:
 * - the entries' `body` (definition/tables/functions.ts), which lowering sets on neither: a native
 *   joining its wrappers' family would also join the classes folding makes of a family;
 * - a link of its own in the Definition, a format change for what only a test's host asks;
 * - the two entries' spans, which are where a trace points, no statement of what calls what.
 */

import { referencesIn } from '../../definition/references.ts';
import { instanceEntry } from '../../definition/tables/dictionaries.ts';
import { codeFunction } from '../../definition/tables/functions.ts';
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
      return wrapper?.kind === 'code'
        ? referencesIn(codeFunction, wrapper, ['function']).map(({ id }) => id)
        : [];
    }),
  );
  // What a host's function returning nothing gives its wrapper: JSON's null, read as a Unit.
  const nothing: Native = () => jsonOfPlain(null, jsonTypeOf(types));
  return Object.fromEntries(
    functions.flatMap((entry, index) => {
      if (entry.kind !== 'extern' || Object.hasOwn(natives, entry.key)) {
        return [];
      }
      return [[entry.key, releasing.has(index) ? nothing : unmocked(entry.name)]];
    }),
  );
}

/** The native of the extern `name` in a test no mock replaced: calling it panics. */
function unmocked(name: string): Native {
  return () => {
    throw new Panic(`No mock replaces ${name}, which a test's host would implement.`);
  };
}
