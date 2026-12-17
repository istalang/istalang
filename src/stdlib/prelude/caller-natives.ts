/**
 * The prelude's natives over `Caller` (§6.1): its text, a caller's key as the compiler writes it
 * (definition/keys/digests.ts), and reading one back, which takes only that form, so a key read is
 * one some build could have passed.
 */

import { isSpellingDigest } from '../../definition/keys/digests.ts';
import type { NativeKeys } from '../../definition/keys/native-keys.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import { costs, fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { arrayOf, text, textPayloadOf } from '../values/arguments.ts';
import { itemExtern } from '../values/results.ts';

export const callerNatives = (keys: NativeKeys): Natives<NativeContext> => {
  const { name } = wellKnown.caller;
  return {
    [keys.of('toString', keys.type(name))]: fixed(([caller]) => textPayloadOf(caller)),
    [keys.ofStatic(name, '_read', 'String')]: costs({ walks: [0] }, ([source], context) => {
      const read = text(source);
      return arrayOf(isSpellingDigest(read) ? [itemExtern(context, read)] : []);
    }),
  };
};
