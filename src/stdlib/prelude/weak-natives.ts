/**
 * The natives of the prelude's weak references (spec §16): `WeakRef(x)`, `deref()` and
 * `disposed()`. What a weak reference is, and when its watchers resolve, are the runtime's
 * (runtime/run/holders/weak-references.ts).
 */

import { knownTypeKey, type NativeKeys, parameterKey } from '../../definition/keys/native-keys.ts';
import { conversionFunction } from '../../foundation/language/well-known/implicit-calls.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import type { WithWeakSide } from '../../runtime/natives/run-capabilities.ts';
import { given } from '../values/arguments.ts';

const referent = parameterKey('T');
const weakRef = knownTypeKey(wellKnown.weakRef, referent);

export const weakNatives = (keys: NativeKeys): Natives<NativeContext & WithWeakSide> => ({
  [keys.ofStatic(wellKnown.weakRef.name, conversionFunction, referent)]: fixed(([value], context) =>
    context.weak.reference(given(value)),
  ),
  [keys.of('_held', weakRef)]: fixed(
    ([weak], context) => context.weak.target(given(weak)) !== undefined,
  ),
  [keys.of('_referent', weakRef)]: fixed(
    ([weak], context) =>
      context.weak.target(given(weak)) ?? unreachable('A weak reference no one holds is read.'),
  ),
  [keys.of('disposed', weakRef)]: fixed(([weak], context) => context.weak.watch(given(weak))),
});
