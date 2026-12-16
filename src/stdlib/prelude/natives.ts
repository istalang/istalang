/**
 * The prelude's natives: what the runtime runs for the prelude's extern functions, by the key
 * `externKey` gives their declarations (prelude.ista declares them; docs/arch/definition.md,
 * "Externs").
 *
 * - `_trace()` runs as `Error`'s `trace` default, in the entry a literal leaving the field out
 *   calls (§5.2), so it takes its caller's trace, without that entry's frame: an `Error`'s trace
 *   starts where it is built.
 */

import type { NativeKeys } from '../../definition/keys/native-keys.ts';
import { fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import type { WithInstances } from '../../runtime/natives/instance-capabilities.ts';
import { Panic } from '../../runtime/natives/panic.ts';
import type { WithWeakSide } from '../../runtime/natives/run-capabilities.ts';
import type { WithRun } from '../../runtime/natives/run-primitives.ts';
import { text } from '../values/arguments.ts';
import { arrayNatives } from './arrays.ts';
import { callerNatives } from './caller-natives.ts';
import { instanceNatives } from './instance-natives.ts';
import { mapNatives } from './maps.ts';
import { rangeNatives } from './range-natives.ts';
import { runNatives } from './run-natives.ts';
import { weakNatives } from './weak-natives.ts';

export const preludeNatives = (
  keys: NativeKeys,
): Natives<NativeContext & WithWeakSide & WithInstances & WithRun> => ({
  ...arrayNatives(keys),
  ...callerNatives(keys),
  ...instanceNatives(keys),
  ...mapNatives(keys),
  ...rangeNatives(keys),
  ...runNatives(keys),
  ...weakNatives(keys),
  [keys.of('panic', 'String')]: fixed(([message]) => {
    throw new Panic(text(message));
  }),
  [keys.of('_trace')]: fixed((_, context) => context.callerTrace()),
});
