/**
 * The `strings` module's natives (strings.ista): the string methods that are JavaScript's or
 * Unicode's own, and the searching and cutting by UTF-16 offset the module's code is written over.
 *
 * Positions and lengths count code points, as a string's indexing does, while JavaScript counts
 * UTF-16 units: `indexOf` and `slice` work on the UTF-16 text and convert positions at their edge
 * (foundation/text/code-points.ts). Where JavaScript would split a code point, as an empty search
 * does, they step over code points instead.
 *
 * Case mapping is Unicode's default, never a locale's, and graphemes are segmented by the root
 * locale, so the machine's locale never changes a result; the Unicode tables are the Node build's,
 * so a segment re-run on a newer Node may map a newly assigned code point differently. A string
 * longer than JavaScript can hold is a limit the program ran into, so building one panics (§12),
 * as the run makes every such limit do (runtime/natives/panic.ts `panicOf`).
 *
 * Each native declares what it costs (§14, *Budgets*; runtime/natives/costs.ts): the whole string
 * where it counts code points or maps every one, what it cuts out, and for `_find`, which spends
 * for itself, only what it searched from the offset to the match.
 */

import { knownTypeKey, type NativeKeys } from '../../definition/keys/native-keys.ts';
import { wellKnown } from '../../foundation/language/well-known/index.ts';
import {
  codePointCount,
  codePointPositions,
  codePointSlice,
  utf16Offset,
} from '../../foundation/text/code-points.ts';
import { costs, fixed } from '../../runtime/natives/costs.ts';
import type { NativeContext, Natives } from '../../runtime/natives/index.ts';
import { sliceBounds } from '../positions.ts';
import { arrayOf, int, optionalInt, text } from '../values/arguments.ts';

import { stringNatives } from './sequence.ts';

const optionalIntKey = knownTypeKey(wellKnown.optional, 'Int');

let segmenter: Intl.Segmenter | undefined;

/** The grapheme segmenter, built on first use: building one costs milliseconds every run would pay. */
function graphemeSegmenter(): Intl.Segmenter {
  segmenter ??= new Intl.Segmenter('und', { granularity: 'grapheme' });
  return segmenter;
}

export const stringsNatives = (keys: NativeKeys): Natives<NativeContext> => ({
  ...stringNatives(keys),
  [keys.of('indexOf', 'String', 'String', 'Int')]: costs({ walks: [0] }, ([s, search, from]) => {
    const whole = text(s);
    const found = whole.indexOf(text(search), utf16Offset(whole, Number(int(from))));
    return found < 0 ? -1n : BigInt(codePointPositions(whole)(found));
  }),
  [keys.of('slice', 'String', 'Int', optionalIntKey)]: costs(
    { walks: [0] },
    ([s, start, end], context) => {
      const whole = text(s);
      const bounds = sliceBounds(codePointCount(whole), int(start), optionalInt(context, end));
      return codePointSlice(whole, bounds.start, bounds.end);
    },
  ),
  [keys.of('trim', 'String')]: costs({ walks: [0] }, ([s]) => text(s).trim()),
  [keys.of('trimStart', 'String')]: costs({ walks: [0] }, ([s]) => text(s).trimStart()),
  [keys.of('trimEnd', 'String')]: costs({ walks: [0] }, ([s]) => text(s).trimEnd()),
  [keys.of('toUpperCase', 'String')]: costs({ walks: [0] }, ([s]) => text(s).toUpperCase()),
  [keys.of('toLowerCase', 'String')]: costs({ walks: [0] }, ([s]) => text(s).toLowerCase()),
  [keys.of('graphemes', 'String')]: costs({ walks: [0] }, ([s]) =>
    arrayOf([...graphemeSegmenter().segment(text(s))].map(({ segment }) => segment)),
  ),
  [keys.of('utf16Length', 'String')]: fixed(([s]) => BigInt(text(s).length)),
  [keys.of('_find', 'String', 'String', 'Int')]: costs(
    { spendsItself: true },
    ([s, search, offset], context) => {
      const whole = text(s);
      const start = Number(int(offset));
      const found = whole.indexOf(text(search), start);
      context.spend(Math.max(0, (found < 0 ? whole.length : found + text(search).length) - start));
      return BigInt(found);
    },
  ),
  [keys.of('_between', 'String', 'Int', 'Int')]: costs({ makes: true }, ([s, start, end]) =>
    text(s).slice(Number(int(start)), Number(int(end))),
  ),
});
