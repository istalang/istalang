/**
 * What crosses between a held function's caller and its holder (§18), as between a host and the
 * code calling its extern (§17.3): a host value as its host's JSON, arriving as the caller's
 * resource for that JSON (`Resources.of`), which the caller alone disposes (§16); any other value as
 * it is within one instance, and between two only a sendable one, copied by whoever receives it, so
 * neither shares a composite with the other (§17.1).
 */

import { isResourceType } from '../../../../definition/tables/type-facts.ts';
import { externValue } from '../../../../definition/values/builders.ts';
import { replacingParts } from '../../../../definition/values/replacing.ts';
import type { ExternValue, Value } from '../../../../definition/values/values.ts';
import { Panic } from '../../../natives/panic.ts';
import { Resource } from '../../objects/resource.ts';
import { RunObject } from '../../objects/run-object.ts';
import type { Run } from '../../run.ts';

/** `value`, given by the holder, as it arrives in `caller`: each host value in it the caller's own. */
export function arrived(caller: Run, value: Value, within: boolean): Value {
  return crossing(value, within, (part) =>
    isResourceType(caller.tables.types, part.type)
      ? (caller.resources.of(part.type, part.payload, () => caller.newId()) as unknown as Value)
      : part,
  );
}

/** `value` as it crosses, rebuilt: its host values as their host's JSON (`crossing`). */
export function crossed(value: Value, within: boolean): Value {
  return crossing(value, within, (part) => part);
}

/**
 * `value` crossing between a caller and the holder, rebuilt: each host value in it, as its host's
 * JSON, made what `hosted` makes it; any other handle kept `within` one instance, else refused (§18).
 */
function crossing(value: Value, within: boolean, hosted: (part: ExternValue) => Value): Value {
  return replacingParts(value, (part) => {
    if (part instanceof Resource) {
      return hosted(externValue(part.type, part.payload));
    }
    if (part instanceof RunObject) {
      if (within) {
        return part as unknown as Value;
      }
      throw new Panic(
        'A function another instance holds takes and gives only sendable values (§18).',
      );
    }
    return part.kind === 'extern' ? hosted(part) : undefined;
  });
}
