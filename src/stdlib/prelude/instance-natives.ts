/**
 * The prelude's natives over `Instance<T>` (spec §17.1): `spawn`, which starts one through the one
 * spawning seam every spawning native shares (runtime/natives/instance-capabilities.ts), and `result()`, a wait on the
 * instance's end, which the runtime resolves from the instance's last commit
 * (runtime/run/instances/end-watches.ts).
 */

import {
  functionKey,
  futureKey,
  knownTypeKey,
  type NativeKeys,
  parameterKey,
} from '../../definition/keys/native-keys.ts';
import { instanceNameOf } from '../../definition/values/instance-handles.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import type { WithInstances } from '../../runtime/natives/instance-capabilities.ts';
import { given } from '../values/arguments.ts';
import { declaredResult } from '../values/results.ts';

export const instanceNatives = (keys: NativeKeys): Natives<NativeContext & WithInstances> => ({
  [keys.of('spawn', functionKey([], futureKey(parameterKey('R'), 'ista'), 'ista'))]: fixed(
    ([entry], context) => context.instances.spawn(given(entry), declaredResult(context), {}),
  ),
  [keys.of('_ended', knownTypeKey(wellKnown.instance, parameterKey('T')))]: fixed(
    ([handle], context) => context.instances.ended(instanceNameOf(handle)),
  ),
});
