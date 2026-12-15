/**
 * The strings module’s natives for strings as sequences (§19.3, §10.2, §8.4). A string is a sequence of
 * code points, as in Python, so its length, indexing, slicing and iteration all count code points
 * and never split one; the runtime holds it as a JavaScript string, whose iterator gives code
 * points. Its cursor steps by UTF-16 offset instead (`_characterAt`), so each step reads one code
 * point where it starts.
 *
 * Counting code points walks the whole string, so what does spends fuel by its UTF-16 units first
 * (runtime/natives/spending.ts, §14 *Budgets*).
 */

import { knownTypeKey, type NativeKeys } from '../../definition/keys/native-keys.ts';
import { tupleValue } from '../../definition/values/builders.ts';
import { operatorFunctions } from '../../foundation/language/well-known/implicit-calls.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import {
  codePointAtPosition,
  codePointCount,
  codePointSlice,
  codePointsAt,
} from '../../foundation/text/code-points.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { checkedIndex } from '../../runtime/natives/indexing.ts';
import { spending } from '../../runtime/natives/spending.ts';
import { selectionOf } from '../positions.ts';
import { rangeOf } from '../ranges.ts';
import { int, text } from '../values/arguments.ts';

const range = knownTypeKey(wellKnown.range);
const what = 'a string';

export const stringNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  [keys.of('length', 'String')]: ([s], context) =>
    BigInt(codePointCount(spending(context, text(s)))),
  [keys.of('includes', 'String', 'String')]: ([s, search], context) =>
    spending(context, text(s)).includes(text(search)),
  [keys.of(operatorFunctions.index, 'String', 'Int')]: ([s, index], context) => {
    const whole = spending(context, text(s));
    return codePointAtPosition(whole, checkedIndex(int(index), codePointCount(whole), what));
  },
  [keys.of(operatorFunctions.index, 'String', range)]: ([s, span], context) => {
    const whole = spending(context, text(s));
    const selection = selectionOf(rangeOf(context, span), codePointCount(whole));
    return selection.kind === 'span'
      ? codePointSlice(whole, selection.start, selection.end)
      : selection.positions.map(codePointsAt(whole)).join('');
  },
  [keys.of('_characterAt', 'String', 'Int')]: ([s, offset]) => {
    const start = Number(int(offset));
    const point = text(s).codePointAt(start);
    const character = point === undefined ? '' : String.fromCodePoint(point);
    return tupleValue([character, BigInt(start + character.length)]);
  },
});
