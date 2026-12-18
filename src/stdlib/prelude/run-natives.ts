/**
 * The natives of the prelude's futures, resolvers and waits: each one call of a run primitive
 * (runtime/run/run-primitives.ts), which the run gives its natives as the `run` capability.
 */

import {
  functionKey,
  knownTypeKey,
  type NativeKeys,
  parameterKey,
} from '../../definition/keys/native-keys.ts';
import { elementsOf } from '../../definition/values/kinds.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { costs, fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import type { WithRun } from '../../runtime/natives/run-primitives.ts';
import { arrayOf, given } from '../values/arguments.ts';

const value = parameterKey('T');
const future = knownTypeKey(wellKnown.future, value, parameterKey('K'));
const call = knownTypeKey(wellKnown.call);
const action = functionKey([], 'Unit');

type RunNatives = Natives<NativeContext & WithRun>;

export const runNatives = (keys: NativeKeys): RunNatives => ({
  ...futureNatives(keys),
  ...callNatives(keys),
});

/** What futures, what waits on them and their settling stand on. */
const futureNatives = (keys: NativeKeys): RunNatives => {
  const waitersType = keys.type('_Waiters', value, parameterKey('K'));
  return {
    [keys.of('_settled', future)]: fixed(([settled], { run }) => run.settled(given(settled))),
    [keys.of('_valueOf', future)]: fixed(([settled], { run }) => run.valueOf(given(settled))),
    [keys.of('_followed', future)]: fixed(([followed], { run }) => run.followed(given(followed))),
    [keys.of('_cameToWait', future, functionKey([future], 'Bool'))]: fixed(
      ([waited, taken], { run }) => {
        run.cameToWait(given(waited), given(taken));
        return null;
      },
    ),
    [keys.of('_waitersOf', future)]: fixed(([waited], { run }) => {
      const waiters = run.waitersOf(given(waited));
      return arrayOf(waiters === undefined ? [] : [waiters]);
    }),
    [keys.of('_wait', future, waitersType, functionKey([value], 'Unit'), action, action)]: fixed(
      ([waited, kept, arrived, disposed, awaited], { run }) => {
        run.wait(given(waited), {
          waiters: given(kept),
          arrived: given(arrived),
          disposed: given(disposed),
          awaited: given(awaited),
        });
        return null;
      },
    ),
    [keys.of('_settleAll', knownTypeKey(wellKnown.array, future), value)]: costs(
      { walks: [0] },
      ([futures, settled], context) => {
        context.run.settleAll(elementsOf(futures), given(settled));
        return null;
      },
    ),
    [keys.of('_pendingFuture')]: fixed((_, { run }) => run.pendingFuture()),
    [keys.of('_settle', future, value)]: fixed(([settling, settled], { run }) => {
      run.settle(given(settling), given(settled));
      return null;
    }),
  };
};

/** What calls readied, parked and unparked stand on. */
const callNatives = (keys: NativeKeys): RunNatives => ({
  [keys.of('_later', action)]: fixed(([callback], { run }) => {
    run.later(given(callback));
    return null;
  }),
  [keys.of('_unpark', call, 'Int')]: fixed(([parked, position], { run }) => {
    run.unpark(given(parked), given(position));
    return null;
  }),
  [keys.of('_awaiting', call, action)]: fixed(([waiting, holding], { run }) => {
    run.awaiting(given(waiting), given(holding));
    return null;
  }),
  [keys.of('_waitEnded', call)]: fixed(([waiting], { run }) => {
    run.waitEnded(given(waiting));
    return null;
  }),
  [keys.of('_stayRunning', call)]: fixed(([running], { run }) => {
    run.stayRunning(given(running));
    return null;
  }),
});
