/**
 * The `runtime` module's natives (runtime.ista): the instance's name and version, read from the
 * call's context; which start of the program a function value is; the spawn behind `isolate`, an instance a panic terminates at once (§17.1); and
 * the host's store, the runtimes over it and calls into their contexts, a live run's
 * (runtime/run/capabilities.ts).
 */

import {
  functionKey,
  futureKey,
  knownTypeKey,
  type NativeKeys,
  parameterKey,
} from '../../definition/keys/native-keys.ts';
import { fieldValueOf } from '../../definition/values/declared-values.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { fixed } from '../../runtime/natives/costs.ts';
import type { Native, NativeContext, Natives } from '../../runtime/natives/index.ts';
import type {
  CallMaker,
  WithContexts,
  WithInstances,
} from '../../runtime/natives/instance-capabilities.ts';
import { Panic } from '../../runtime/natives/panic.ts';
import type { WithStarts } from '../../runtime/natives/run-capabilities.ts';
import { arrayOf, given, int, text } from '../values/arguments.ts';
import { declaredResult, resultTypeArgument } from '../values/results.ts';

export const runtimeNatives = (
  keys: NativeKeys,
): Natives<NativeContext & WithInstances & WithContexts & WithStarts> => ({
  [keys.of('id')]: fixed((_arguments, context) => context.instance),
  [keys.of('version')]: fixed((_arguments, context) => context.version),
  [keys.of('_keyOf', parameterKey('F'))]: fixed(([f], context) =>
    arrayOf([context.starts.keyOf(given(f))].filter((key) => key !== undefined)),
  ),
  [keys.of('_raise', knownTypeKey(wellKnown.error))]: fixed(([error], context) => {
    const field = (name: string) => text(fieldValueOf(context.types, error, name));
    throw new Panic(field('message'), { trace: field('trace') });
  }),
  [keys.of('_isolated', functionKey([], futureKey(parameterKey('T'), 'ista'), 'ista'))]: fixed(
    ([entry], context) =>
      context.instances.spawn(given(entry), declaredResult(context), { terminatesOnPanic: true }),
  ),
  [keys.of('hostStore')]: fixed((_arguments, context) =>
    context.contexts.hostStore(declaredResult(context)),
  ),
  [keys.ofStatic('_Runtime', 'open', keys.type('Store'))]: fixed(([store], context) =>
    context.contexts.open(given(store), resultTypeArgument(context, 0)),
  ),
  [contextCallKey(keys, '_called')]: fixed(contextCall('program')),
  [contextCallKey(keys, '_jobCalled')]: fixed(contextCall('jobs')),
  [keys.of('_served', keys.type('_Runtime'), 'Int')]: fixed(([runtime, known], context) =>
    context.contexts.served(given(runtime), Number(int(known))),
  ),
  [keys.of('_jobServer')]: fixed((_arguments, context) =>
    arrayOf([context.contexts.jobServer()].filter((server) => server !== undefined)),
  ),
});

/** The key of `name`, a call into a context of a runtime: the program's, or its job loop's. */
function contextCallKey(keys: NativeKeys, name: string): string {
  const called = functionKey([], futureKey(parameterKey('R'), 'ista'), 'ista');
  return keys.of(name, keys.type('_Runtime'), 'String', called);
}

/** The native of a call into a context that `maker` makes. */
function contextCall(maker: CallMaker): Native<NativeContext & WithContexts> {
  return ([runtime, key, entry], context) =>
    context.contexts.call(given(runtime), { key: text(key), call: given(entry), maker });
}
