/**
 * The `log` module's natives (log.ista): `write`, which adds a record to its segment's log
 * (runtime/natives/run-capabilities.ts `NativeLogs`), its level as a host reads it and its fields as the JSON a host
 * reads (§17.3).
 */

import { knownTypeKey, type NativeKeys } from '../../definition/keys/native-keys.ts';
import { jsonTypeOf, plainOfJson } from '../../definition/values/json-values.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import type { LogLevel } from '../../runtime/instance-state.ts';
import { fixed } from '../../runtime/natives/costs.ts';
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
  [keys.of('write', keys.type('Level'), 'String', knownTypeKey(wellKnown.json))]: fixed(
    ([level, message, fields], context) => {
      context.logs.write({
        level: variantEntry(context, level, levels),
        message: text(message),
        fields: plainOfJson(given(fields), jsonTypeOf(context.types)),
      });
      return null;
    },
  ),
});
