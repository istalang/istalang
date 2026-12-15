/**
 * The `log` module's natives (log.ista): `write`, which adds a record to its segment's log
 * (runtime/natives/run-capabilities.ts `NativeLogs`), its level as a host reads it and its fields as
 * the JSON a host reads (§17.3). It walks its message and its fields whole, so it costs fuel by
 * their size (runtime/natives/costs.ts): the message's UTF-16 units, declared, and a unit per part
 * of the fields and per UTF-16 unit of their texts, which it spends as it has read them.
 */

import { knownTypeKey, type NativeKeys } from '../../definition/keys/native-keys.ts';
import { jsonTypeOf, plainOfJson } from '../../definition/values/json-values.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import type { LogLevel } from '../../runtime/instance-state.ts';
import { costs } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import type { WithLogs } from '../../runtime/natives/run-capabilities.ts';
import { given, text, variantEntry } from '../values/arguments.ts';

// biome-ignore-start lint/style/useNamingConvention: the keys are the enum's variant names.
/** Each `log.Level` variant's level, by its declared name. */
const levels = {
  Debug: 'debug',
  Info: 'info',
  Warn: 'warn',
  Error: 'error',
} as const satisfies Record<string, LogLevel>;
// biome-ignore-end lint/style/useNamingConvention: the keys are the enum's variant names.

export const logNatives = (keys: NativeKeys): Natives<NativeContext & WithLogs> => ({
  [keys.of('write', keys.type('Level'), 'String', knownTypeKey(wellKnown.json))]: costs(
    { walks: [1], spentBy: 'native' },
    ([level, message, fields], context) => {
      const plain = plainOfJson(given(fields), jsonTypeOf(context.types));
      context.spend(plainSize(plain));
      context.logs.write({
        level: variantEntry(context, level, levels),
        message: text(message),
        fields: plain,
      });
      return null;
    },
  ),
});

/** The parts of plain JSON, each array, object, entry and primitive a unit, and its texts' units. */
function plainSize(plain: unknown): number {
  let size = 0;
  const pending: unknown[] = [plain];
  while (pending.length > 0) {
    const part = pending.pop();
    size += 1;
    if (typeof part === 'string') {
      size += part.length;
    } else if (Array.isArray(part)) {
      for (const item of part) {
        pending.push(item);
      }
    } else if (typeof part === 'object' && part !== null) {
      for (const [key, value] of Object.entries(part)) {
        size += key.length;
        pending.push(value);
      }
    }
  }
  return size;
}
